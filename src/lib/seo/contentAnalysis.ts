export type ContentAnalysisIssue = {
  severity: 'problem' | 'improvement' | 'good'
  code: string
  message: string
}

export type ContentAnalysisInput = {
  title?: string | null
  slug?: string | null
  metaTitle?: string | null
  metaDescription?: string | null
  focusKeyphrase?: string | null
  relatedKeyphrases?: string[]
  text?: string | null
  headings?: string[]
  imageAlts?: string[]
  internalLinkCount?: number
  externalLinkCount?: number
  language?: 'en' | 'none'
}

const normalize = (value: string | null | undefined) =>
  (value ?? '').toLocaleLowerCase().replace(/[^\p{L}\p{N}\s-]/gu, ' ').replace(/\s+/g, ' ').trim()

const countWords = (value: string) => value.split(/\s+/).filter(Boolean).length

const containsPhrase = (haystack: string, phrase: string) => normalize(haystack).includes(normalize(phrase))

export const analyzeContent = (input: ContentAnalysisInput): ContentAnalysisIssue[] => {
  const title = input.title?.trim() ?? ''
  const metaTitle = input.metaTitle?.trim() ?? ''
  const description = input.metaDescription?.trim() ?? ''
  const text = input.text?.trim() ?? ''
  const phrase = input.focusKeyphrase?.trim() ?? ''
  const words = countWords(text)
  const sentences = text.split(/[.!?]+/).map((part) => part.trim()).filter(Boolean)
  const longSentences = input.language === 'none' ? 0 : sentences.filter((sentence) => countWords(sentence) > 25).length
  const headings = input.headings ?? []
  const imageAlts = input.imageAlts ?? []
  const issues: ContentAnalysisIssue[] = []

  if (!phrase) {
    issues.push({ severity: 'improvement', code: 'missing-keyphrase', message: 'Add a focus keyphrase to enable topic checks.' })
  } else {
    if (containsPhrase(title, phrase) || containsPhrase(metaTitle, phrase)) issues.push({ severity: 'good', code: 'keyphrase-title', message: 'The focus keyphrase appears in the title.' })
    else issues.push({ severity: 'problem', code: 'keyphrase-title', message: 'Use the focus keyphrase in the page title or SEO title.' })
    if (containsPhrase(text.slice(0, 400), phrase)) issues.push({ severity: 'good', code: 'keyphrase-intro', message: 'The focus keyphrase appears near the beginning of the content.' })
    else issues.push({ severity: 'improvement', code: 'keyphrase-intro', message: 'Consider introducing the focus keyphrase in the opening paragraph.' })
    if (containsPhrase(input.slug ?? '', phrase)) issues.push({ severity: 'good', code: 'keyphrase-slug', message: 'The focus keyphrase appears in the URL slug.' })
    else issues.push({ severity: 'improvement', code: 'keyphrase-slug', message: 'Consider including the focus keyphrase in the slug.' })
  }

  for (const related of input.relatedKeyphrases ?? []) {
    if (related && containsPhrase(text, related)) issues.push({ severity: 'good', code: `related-keyphrase-${normalize(related)}`, message: `A related keyphrase appears in the content: ${related}.` })
    else if (related) issues.push({ severity: 'improvement', code: `related-keyphrase-${normalize(related)}`, message: `Consider using the related keyphrase in the content: ${related}.` })
  }

  if (!title && !metaTitle) issues.push({ severity: 'problem', code: 'missing-title', message: 'Add a title before publishing this document.' })
  else if ((metaTitle || title).length > 60) issues.push({ severity: 'improvement', code: 'title-length', message: 'The SEO title is longer than 60 characters and may be truncated.' })
  else issues.push({ severity: 'good', code: 'title-length', message: 'A search title is present and within the recommended length.' })

  if (!description) issues.push({ severity: 'problem', code: 'missing-description', message: 'Add a meta description for search and social previews.' })
  else if (description.length > 160) issues.push({ severity: 'improvement', code: 'description-length', message: 'The meta description is longer than 160 characters.' })
  else issues.push({ severity: 'good', code: 'description-length', message: 'A meta description is present.' })

  if (headings.length === 0) issues.push({ severity: 'improvement', code: 'missing-headings', message: 'Use headings to structure longer content.' })
  if (words > 0 && words < 300) issues.push({ severity: 'improvement', code: 'thin-content', message: `This content contains about ${words} words; add depth where the topic requires it.` })
  if (longSentences > 0) issues.push({ severity: 'improvement', code: 'long-sentences', message: `${longSentences} sentence${longSentences === 1 ? '' : 's'} exceed 25 words.` })
  if (input.internalLinkCount === 0) issues.push({ severity: 'improvement', code: 'internal-links', message: 'Add a relevant internal link to strengthen site structure.' })
  if (imageAlts.some((alt) => !alt.trim())) issues.push({ severity: 'problem', code: 'missing-alt', message: 'Add descriptive alt text to meaningful images.' })
  if (input.externalLinkCount && input.externalLinkCount > 0) issues.push({ severity: 'good', code: 'external-links', message: 'External references are present where useful.' })

  return issues
}

export const extractLexicalText = (value: unknown): { text: string; headings: string[]; imageAlts: string[] } => {
  const text: string[] = []
  const headings: string[] = []
  const imageAlts: string[] = []
  const visit = (node: any) => {
    if (!node || typeof node !== 'object') return
    if (typeof node.text === 'string') text.push(node.text)
    if (typeof node.tag === 'string' && /^h[1-6]$/i.test(node.tag)) {
      const headingText = typeof node.text === 'string' ? node.text : Array.isArray(node.children) ? node.children.map((child: any) => child?.text || '').join('') : ''
      if (headingText) headings.push(headingText)
    }
    if ((node.type === 'upload' || node.type === 'image') && typeof node.alt === 'string') imageAlts.push(node.alt)
    if (node.root) visit(node.root)
    if (Array.isArray(node.children)) node.children.forEach(visit)
    if (Array.isArray(node.fields)) node.fields.forEach(visit)
    if (Array.isArray(node.blocks)) node.blocks.forEach(visit)
    if (Array.isArray(node.items)) node.items.forEach(visit)
  }
  visit(value)
  return { text: text.join(' ').replace(/\s+/g, ' ').trim(), headings, imageAlts }
}
