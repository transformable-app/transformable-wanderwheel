import type { ZodType } from 'zod'

export class GeminiError extends Error {
  constructor(
    message: string,
    public status = 503,
  ) {
    super(message)
  }
}

export const getGeminiApiKey = (): string => process.env.GEMINI_API_KEY?.trim() || ''

export const hasGeminiApiKey = (): boolean => Boolean(getGeminiApiKey())

export const getGeminiModel = (): string =>
  process.env.GEMINI_MODEL?.trim() || 'gemini-2.5-flash-lite'

export type GeminiStructuredOptions<T> = {
  system?: string
  prompt: string
  schema?: Record<string, unknown>
  zodSchema?: ZodType<T>
  useSearchGrounding?: boolean
  maxOutputTokens?: number
  signal?: AbortSignal
}

function extractJsonText(text: string): string {
  const trimmed = text.trim()
  const fenceMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)\s*```/)
  if (fenceMatch?.[1]) {
    return fenceMatch[1].trim()
  }
  return trimmed
}

export async function generateStructuredJson<T>({
  system,
  prompt,
  schema,
  zodSchema,
  useSearchGrounding = false,
  maxOutputTokens = 2048,
  signal,
}: GeminiStructuredOptions<T>): Promise<T> {
  const apiKey = getGeminiApiKey()
  if (!apiKey) {
    throw new GeminiError('Gemini API is not configured.', 503)
  }

  const model = getGeminiModel()
  const url = new URL(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
  )

  const bodyPayload: Record<string, unknown> = {
    contents: [{ role: 'user', parts: [{ text: prompt }] }],
    generationConfig: {
      temperature: 0.2,
      maxOutputTokens,
      ...(useSearchGrounding && /^gemini-3[.\d]*-flash/.test(model)
        ? { thinkingConfig: { thinkingLevel: 'LOW' } }
        : {}),
      ...(useSearchGrounding
        ? {}
        : {
            responseMimeType: 'application/json',
            ...(schema ? { responseSchema: schema } : {}),
          }),
    },
  }

  if (system) {
    bodyPayload.systemInstruction = {
      parts: [{ text: system }],
    }
  }

  if (useSearchGrounding) {
    bodyPayload.tools = [{ googleSearch: {} }]
  }

  let response: Response
  try {
    response = await fetch(url.toString(), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey,
      },
      body: JSON.stringify(bodyPayload),
      signal: signal || AbortSignal.timeout(30_000),
    })
  } catch (err) {
    if (signal?.aborted) throw err
    throw new GeminiError('Failed to communicate with Gemini API.', 503)
  }

  if (!response.ok) {
    const raw = await response.text().catch(() => '')
    throw new GeminiError(`Gemini API error (${response.status}): ${raw.slice(0, 300)}`, 503)
  }

  let data: any
  try {
    data = await response.json()
  } catch {
    throw new GeminiError('Invalid JSON response from Gemini API.', 503)
  }

  const candidate = data.candidates?.[0]
  const parts: { text?: string; thought?: boolean }[] = candidate?.content?.parts ?? []
  const partText = parts
    .filter((part) => !part.thought && typeof part.text === 'string')
    .map((part) => part.text)
    .join('')
  if (typeof partText !== 'string' || !partText.trim()) {
    throw new GeminiError('Gemini did not return text content.', 502)
  }

  const cleaned = extractJsonText(partText)
  let parsed: unknown
  try {
    parsed = JSON.parse(cleaned)
  } catch {
    throw new GeminiError('Gemini response could not be parsed as JSON.', 502)
  }

  if (zodSchema) {
    const validated = zodSchema.safeParse(parsed)
    if (!validated.success) {
      throw new GeminiError('Gemini response did not match expected schema.', 502)
    }
    return validated.data
  }

  return parsed as T
}
