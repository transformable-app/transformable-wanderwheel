export interface SeoIssue {
  severity: 'critical' | 'warning' | 'info'
  type: string
  message: string
  suggestion: string
}

export interface SeoAnalysisInput {
  statusCode: number
  titleTag: string
  titleLength: number
  metaDescription: string
  metaDescriptionLength: number
  indexable: boolean
  viewportMeta: boolean
  https: boolean
  h1Count: number
  wordCount: number
  imageCount: number
  imagesMissingAlt: number
  brokenLinks: string[]
  ogTitle: string
  ogDescription: string
  ogImage: string
  hasSchemaOrg: boolean
  cls: number
  lcp: string
  inp: string
  tbt: string
  performanceScore: number
  canonicalUrl?: string
  pageUrl?: string
  robotsMeta?: string
  schemaTypes?: string[]
  twitterCard?: string
  redirectChain?: string[]
}

export function generateIssues(input: SeoAnalysisInput): SeoIssue[] {
  const issues: SeoIssue[] = []

  if (input.statusCode >= 400) {
    issues.push({
      severity: 'critical',
      type: 'http-error',
      message: `Page returned HTTP ${input.statusCode}`,
      suggestion: 'Fix the server error or ensure the page is accessible.',
    })
  }

  if (input.statusCode >= 300 && input.statusCode < 400) {
    issues.push({
      severity: 'warning',
      type: 'redirect',
      message: `Page redirects (HTTP ${input.statusCode})`,
      suggestion: 'Update links to point to the final destination URL directly.',
    })
  }

  if (!input.indexable) {
    issues.push({
      severity: 'critical',
      type: 'noindex',
      message: 'Page is marked as noindex',
      suggestion: 'Remove the noindex directive if this page should be searchable.',
    })
  }

  if (input.indexable && !input.canonicalUrl) {
    issues.push({
      severity: 'warning',
      type: 'missing-canonical',
      message: 'Page has no canonical URL',
      suggestion: 'Render an absolute canonical URL for indexable pages.',
    })
  } else if (input.canonicalUrl && !/^https?:\/\//i.test(input.canonicalUrl)) {
    issues.push({
      severity: 'warning',
      type: 'invalid-canonical',
      message: 'Canonical URL is not absolute',
      suggestion: 'Use an absolute HTTPS canonical URL.',
    })
  }

  if (!input.titleTag) {
    issues.push({
      severity: 'critical',
      type: 'missing-title',
      message: 'Page has no title tag',
      suggestion: 'Add a descriptive <title> tag between 10-60 characters.',
    })
  } else if (input.titleLength > 60) {
    issues.push({
      severity: 'warning',
      type: 'title-too-long',
      message: `Title tag is ${input.titleLength} characters (recommended: 50-60)`,
      suggestion: 'Shorten the title tag to fit within search engine display limits.',
    })
  } else if (input.titleLength < 10) {
    issues.push({
      severity: 'warning',
      type: 'title-too-short',
      message: `Title tag is only ${input.titleLength} characters`,
      suggestion: 'Expand the title tag to better describe the page content.',
    })
  }

  if (!input.metaDescription) {
    issues.push({
      severity: 'warning',
      type: 'missing-meta-description',
      message: 'Page has no meta description',
      suggestion: 'Add a compelling meta description between 120-160 characters.',
    })
  } else if (input.metaDescriptionLength > 160) {
    issues.push({
      severity: 'warning',
      type: 'meta-description-too-long',
      message: `Meta description is ${input.metaDescriptionLength} characters (recommended: 120-160)`,
      suggestion: 'Shorten the meta description to avoid truncation in search results.',
    })
  } else if (input.metaDescriptionLength < 50 && input.metaDescription.length > 0) {
    issues.push({
      severity: 'warning',
      type: 'meta-description-too-short',
      message: `Meta description is only ${input.metaDescriptionLength} characters`,
      suggestion: 'Expand the meta description to provide more context about the page.',
    })
  }

  if (input.h1Count === 0) {
    issues.push({
      severity: 'critical',
      type: 'missing-h1',
      message: 'Page has no H1 heading',
      suggestion: 'Add a single H1 heading that describes the page content.',
    })
  } else if (input.h1Count > 1) {
    issues.push({
      severity: 'warning',
      type: 'multiple-h1',
      message: `Page has ${input.h1Count} H1 headings (recommended: 1)`,
      suggestion: 'Use a single H1 per page. Use H2-H6 for subsections.',
    })
  }

  if (!input.viewportMeta) {
    issues.push({
      severity: 'critical',
      type: 'missing-viewport',
      message: 'Page is missing viewport meta tag',
      suggestion: 'Add <meta name="viewport" content="width=device-width, initial-scale=1">.',
    })
  }

  if (!input.https) {
    issues.push({
      severity: 'warning',
      type: 'not-https',
      message: 'Page is not served over HTTPS',
      suggestion: 'Enable HTTPS to improve security and search ranking.',
    })
  }

  if (!input.ogTitle) {
    issues.push({
      severity: 'info',
      type: 'missing-og-title',
      message: 'Missing og:title tag',
      suggestion: 'Add an Open Graph title for better social media sharing.',
    })
  }

  if (!input.ogDescription) {
    issues.push({
      severity: 'info',
      type: 'missing-og-description',
      message: 'Missing og:description tag',
      suggestion: 'Add an Open Graph description for better social media sharing.',
    })
  }

  if (!input.ogImage) {
    issues.push({
      severity: 'info',
      type: 'missing-og-image',
      message: 'Missing og:image tag',
      suggestion: 'Add a 1200x630px og:image for rich social media previews.',
    })
  }

  if (!input.hasSchemaOrg) {
    issues.push({
      severity: 'info',
      type: 'missing-schema-org',
      message: 'No structured data (JSON-LD) detected',
      suggestion: 'Add schema.org markup to help search engines understand your content.',
    })
  }

  if (input.hasSchemaOrg && (!input.schemaTypes || input.schemaTypes.length === 0)) {
    issues.push({
      severity: 'warning',
      type: 'schema-without-type',
      message: 'Structured data was detected but no schema type could be identified',
      suggestion: 'Validate the JSON-LD graph and expose an explicit @type.',
    })
  }

  if (!input.twitterCard) {
    issues.push({
      severity: 'info',
      type: 'missing-twitter-card',
      message: 'Missing Twitter/X card metadata',
      suggestion: 'Add twitter:card and matching social metadata for reliable link previews.',
    })
  }

  if (input.redirectChain && input.redirectChain.length > 1) {
    issues.push({
      severity: 'warning',
      type: 'redirect-chain',
      message: `Page passed through ${input.redirectChain.length - 1} redirect${input.redirectChain.length === 2 ? '' : 's'}`,
      suggestion: 'Update sitemap and internal links to the final URL.',
    })
  }

  if (input.brokenLinks.length > 0) {
    issues.push({
      severity: 'warning',
      type: 'broken-links',
      message: `${input.brokenLinks.length} broken link(s) found`,
      suggestion: 'Fix or remove broken links to improve user experience and crawl efficiency.',
    })
  }

  if (input.wordCount < 300) {
    issues.push({
      severity: 'warning',
      type: 'thin-content',
      message: `Page has only ${input.wordCount} words`,
      suggestion: 'Add more comprehensive content to improve search visibility.',
    })
  }

  if (input.imagesMissingAlt > 0) {
    issues.push({
      severity: 'warning',
      type: 'missing-alt-text',
      message: `${input.imagesMissingAlt} image(s) missing alt text`,
      suggestion: 'Add descriptive alt text to all images for accessibility and SEO.',
    })
  }

  if (input.cls > 0.25) {
    issues.push({
      severity: 'critical',
      type: 'cls-high',
      message: `Cumulative Layout Shift is ${input.cls} (threshold: 0.25)`,
      suggestion: 'Reserve space for images, videos, and dynamic content to prevent layout shifts.',
    })
  }

  if (input.lcp) {
    const lcpMs = parseDurationToMs(input.lcp)
    if (lcpMs && lcpMs > 2500) {
      issues.push({
        severity: 'critical',
        type: 'lcp-slow',
        message: `Largest Contentful Paint is ${input.lcp} (threshold: 2.5s)`,
        suggestion: 'Optimize the largest contentful element: compress images, use CDN, reduce server response time.',
      })
    } else if (lcpMs && lcpMs > 1500) {
      issues.push({
        severity: 'warning',
        type: 'lcp-moderate',
        message: `Largest Contentful Paint is ${input.lcp} (threshold: 1.5s)`,
        suggestion: 'Improve LCP by optimizing the main content element loading.',
      })
    }
  }

  if (input.inp) {
    const inpMs = parseDurationToMs(input.inp)
    if (inpMs && inpMs > 200) {
      issues.push({
        severity: 'critical',
        type: 'inp-high',
        message: `Interaction to Next Paint is ${input.inp} (threshold: 200ms)`,
        suggestion: 'Reduce JavaScript execution time and minimize main-thread work.',
      })
    } else if (inpMs && inpMs > 100) {
      issues.push({
        severity: 'warning',
        type: 'inp-moderate',
        message: `Interaction to Next Paint is ${input.inp} (threshold: 100ms)`,
        suggestion: 'Improve interactivity by reducing long tasks on the main thread.',
      })
    }
  }

  if (input.tbt) {
    const tbtMs = parseDurationToMs(input.tbt)
    if (tbtMs && tbtMs > 600) {
      issues.push({
        severity: 'critical',
        type: 'tbt-high',
        message: `Total Blocking Time is ${input.tbt} (threshold: 600ms)`,
        suggestion: 'Break up long JavaScript tasks and defer non-critical code.',
      })
    } else if (tbtMs && tbtMs > 200) {
      issues.push({
        severity: 'warning',
        type: 'tbt-moderate',
        message: `Total Blocking Time is ${input.tbt} (threshold: 200ms)`,
        suggestion: 'Reduce main-thread blocking time by optimizing JavaScript.',
      })
    }
  }

  if (input.performanceScore > 0 && input.performanceScore < 50) {
    issues.push({
      severity: 'critical',
      type: 'performance-poor',
      message: `Performance score is ${Math.round(input.performanceScore)}/100`,
      suggestion: 'Significantly improve page performance: optimize images, reduce JavaScript, leverage caching.',
    })
  } else if (input.performanceScore > 0 && input.performanceScore < 90) {
    issues.push({
      severity: 'warning',
      type: 'performance-below-target',
      message: `Performance score is ${Math.round(input.performanceScore)}/100 (target: 90+)`,
      suggestion: 'Review Lighthouse recommendations to improve the performance score.',
    })
  }

  return issues
}

function parseDurationToMs(duration: string): number | null {
  if (!duration) return null

  const msMatch = duration.match(/([\d.]+)\s*ms/)
  if (msMatch) return parseFloat(msMatch[1])

  const sMatch = duration.match(/([\d.]+)\s*s/)
  if (sMatch) return parseFloat(sMatch[1]) * 1000

  const raw = parseFloat(duration.replace(/[^0-9.]/g, ''))
  if (!isNaN(raw)) {
    if (raw < 100) return raw * 1000
    return raw
  }

  return null
}
