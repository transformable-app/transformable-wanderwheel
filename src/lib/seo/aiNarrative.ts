import type { SeoEvaluation } from './evaluation'

export type AiNarrative = {
  overview: string
  fixes: Array<{ id: string; title: string; rationale: string }>
  easyWins: Array<{ id: string; title: string; rationale: string }>
  generatedAt: string
  model: string
}

const outputShape = {
  type: 'object',
  properties: {
    overview: { type: 'string' },
    fixes: { type: 'array', items: { type: 'object', properties: { id: { type: 'string' }, title: { type: 'string' }, rationale: { type: 'string' } }, required: ['id', 'title', 'rationale'], additionalProperties: false } },
    easyWins: { type: 'array', items: { type: 'object', properties: { id: { type: 'string' }, title: { type: 'string' }, rationale: { type: 'string' } }, required: ['id', 'title', 'rationale'], additionalProperties: false } },
  },
  required: ['overview', 'fixes', 'easyWins'],
  additionalProperties: false,
}

export async function generateAiNarrative(evaluation: SeoEvaluation, options?: { enabled?: boolean; model?: string }): Promise<AiNarrative | null> {
  if (options?.enabled !== true || !process.env.SEO_AI_API_KEY || !process.env.SEO_AI_BASE_URL) return null
  const model = options.model || process.env.SEO_AI_MODEL || 'gpt-5-mini'
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), Number(process.env.SEO_AI_TIMEOUT_MS || 10000))
  try {
    const endpoint = `${process.env.SEO_AI_BASE_URL.replace(/\/$/, '')}/chat/completions`
    const request = (format: object) => fetch(endpoint, {
      method: 'POST', signal: controller.signal,
      headers: { authorization: `Bearer ${process.env.SEO_AI_API_KEY}`, 'content-type': 'application/json' },
      body: JSON.stringify({ model, temperature: 0.2, messages: [
        { role: 'system', content: 'You summarize SEO audit findings. Use only supplied IDs and facts. Be concise and practical.' },
        { role: 'user', content: JSON.stringify({ evaluation, instruction: 'Return a short overview and explain the supplied fixes and easy wins. Do not add items.' }) },
      ], response_format: format }),
    })
    let response = await request({ type: 'json_schema', json_schema: { name: 'seo_summary', strict: true, schema: outputShape } })
    if (!response.ok) response = await request({ type: 'json_object' })
    if (!response.ok) return null
    const data = await response.json() as { choices?: Array<{ message?: { content?: string } }> }
    const content = data.choices?.[0]?.message?.content
    if (!content) return null
    const parsed = JSON.parse(content) as Omit<AiNarrative, 'generatedAt' | 'model'>
    const allowed = new Map([...evaluation.fixes, ...evaluation.easyWins].map((item) => [item.id, item]))
    const clean = (items: typeof parsed.fixes, source: SeoEvaluation['fixes']) => items.filter((item) => allowed.has(item.id) && source.some((candidate) => candidate.id === item.id)).slice(0, 3)
    return { overview: String(parsed.overview || evaluation.statusLabel), fixes: clean(Array.isArray(parsed.fixes) ? parsed.fixes : [], evaluation.fixes), easyWins: clean(Array.isArray(parsed.easyWins) ? parsed.easyWins : [], evaluation.easyWins), generatedAt: new Date().toISOString(), model }
  } catch { return null } finally { clearTimeout(timeout) }
}
