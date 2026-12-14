import type { TaskConfig } from 'payload'

import { isLinkCheckUrlIgnored } from '@/lib/seo/linkCheckIgnores'
import { checkLinks } from '@/lib/seo/linkChecker'

type LinkCheckInput = {
  checkID: string
  triggeredBy?: 'api' | 'deploy-hook' | 'manual' | 'scheduled'
  triggeredByUser?: string
}

type LinkCheckOutput = {
  brokenCount: number
  checkedCount: number
  passed: boolean
  runID: string
  warningCount: number
}

type LinkCheckDocument = {
  id: string
  enabled?: boolean | null
  headers?: { key?: string | null; value?: string | null }[] | null
  options?: {
    allowInsecureCerts?: boolean | null
    checkCss?: boolean | null
    checkFragments?: boolean | null
    cleanUrls?: boolean | null
    concurrency?: number | null
    directoryListing?: boolean | null
    markdown?: boolean | null
    recurse?: boolean | null
    redirects?: 'allow' | 'error' | 'warn' | null
    requireHttps?: 'error' | 'off' | 'warn' | null
    retry?: boolean | null
    retryErrors?: boolean | null
    retryErrorsCount?: number | null
    retryErrorsJitter?: number | null
    timeout?: number | null
    userAgent?: string | null
  } | null
  skipPatterns?: { pattern?: string | null }[] | null
  statusCodeRules?: { action?: 'error' | 'ok' | 'skip' | 'warn' | null; codePattern?: string | null }[] | null
  ignoredUrls?: { url?: string | null }[] | null
  targets?: { target?: string | null }[] | null
  urlRewrites?: { pattern?: string | null; replacement?: string | null }[] | null
}

const getTargets = (check: LinkCheckDocument): string[] => {
  return (
    check.targets
      ?.map((target) => target.target?.trim())
      .filter((target): target is string => Boolean(target)) ?? []
  )
}

const buildHeaders = (check: LinkCheckDocument): Record<string, string> | undefined => {
  const headers = Object.fromEntries(
    check.headers
      ?.map((header) => [header.key?.trim(), header.value ?? ''])
      .filter((header): header is [string, string] => Boolean(header[0])) ?? [],
  )

  return Object.keys(headers).length > 0 ? headers : undefined
}

export const runLinkCheckTask: TaskConfig<{
  input: LinkCheckInput
  output: LinkCheckOutput
}> = {
  slug: 'runLinkCheck',
  label: 'Run Link Check',
  inputSchema: [
    {
      name: 'checkID',
      type: 'text',
      required: true,
    },
    {
      name: 'triggeredBy',
      type: 'select',
      options: ['manual', 'scheduled', 'deploy-hook', 'api'],
    },
    {
      name: 'triggeredByUser',
      type: 'text',
    },
  ],
  outputSchema: [
    {
      name: 'runID',
      type: 'text',
      required: true,
    },
    {
      name: 'passed',
      type: 'checkbox',
      required: true,
    },
    {
      name: 'checkedCount',
      type: 'number',
      required: true,
    },
    {
      name: 'brokenCount',
      type: 'number',
      required: true,
    },
    {
      name: 'warningCount',
      type: 'number',
      required: true,
    },
  ],
  retries: 0,
  handler: async ({ input, req }) => {
    const payload = req.payload as any

    const check = (await payload.findByID({
      collection: 'link-checks',
      id: input.checkID,
      depth: 0,
      overrideAccess: true,
      req,
    })) as LinkCheckDocument

    if (!check.enabled) {
      throw new Error('Link check is disabled')
    }

    const targets = getTargets(check)
    if (targets.length === 0) {
      throw new Error('Link check must include at least one target')
    }

    const startedAt = new Date()

    const run = await payload.create({
      collection: 'link-check-runs',
      data: {
        check: check.id,
        optionsSnapshot: check.options,
        startedAt: startedAt.toISOString(),
        status: 'running',
        targetSnapshot: targets,
        triggeredBy: input.triggeredBy ?? 'manual',
        triggeredByUser: input.triggeredByUser,
      },
      overrideAccess: true,
      req,
    })

    await payload.update({
      collection: 'link-checks',
      id: check.id,
      data: {
        lastRun: run.id,
        lastRunAt: startedAt.toISOString(),
        lastStatus: 'running',
      },
      overrideAccess: true,
      req,
    })

    try {
      const linkResult = await checkLinks({
        urls: targets,
        concurrency: check.options?.concurrency ?? 1,
        timeout: check.options?.timeout ?? 5000,
        retryErrors: check.options?.retryErrors ?? true,
        retryErrorsCount: check.options?.retryErrorsCount ?? 2,
        retryErrorsJitter: check.options?.retryErrorsJitter ?? 2000,
        linksToSkip: check.skipPatterns
          ?.map((skipPattern) => skipPattern.pattern?.trim())
          .filter((pattern): pattern is string => Boolean(pattern)),
        headers: buildHeaders(check),
        urlRewriteExpressions: check.urlRewrites
          ?.map((rewrite) => {
            if (!rewrite.pattern || !rewrite.replacement) return null
            return {
              pattern: new RegExp(rewrite.pattern),
              replacement: rewrite.replacement,
            }
          })
          .filter((rewrite): rewrite is NonNullable<typeof rewrite> => Boolean(rewrite)),
        statusCodes: Object.fromEntries(
          check.statusCodeRules
            ?.map((rule) => [rule.codePattern?.trim(), rule.action])
            .filter((rule): rule is [string, 'error' | 'ok' | 'skip' | 'warn'] =>
              Boolean(rule[0] && rule[1]),
            ) ?? [],
        ),
        checkFragments: check.options?.checkFragments ?? undefined,
        checkCss: check.options?.checkCss ?? undefined,
        cleanUrls: check.options?.cleanUrls ?? undefined,
        directoryListing: check.options?.directoryListing ?? undefined,
        markdown: check.options?.markdown ?? undefined,
        recurse: check.options?.recurse ?? false,
        redirects: check.options?.redirects ?? undefined,
        requireHttps: check.options?.requireHttps ?? undefined,
        userAgent: check.options?.userAgent ?? undefined,
        allowInsecureCerts: check.options?.allowInsecureCerts ?? undefined,
      })

      const finishedAt = new Date()
      const problemLinks = linkResult.links.filter((link) => link.state === 'BROKEN')
      const results = problemLinks.map((link) => ({
        failureReason: link.failureReason,
        ignored: isLinkCheckUrlIgnored(link.url, check.ignoredUrls),
        parent: link.parent,
        state: link.state,
        status: link.status,
        url: link.url,
      }))
      const activeBrokenCount = results.filter((result) => !result.ignored).length
      const summary = {
        passed: activeBrokenCount === 0,
        checkedCount: linkResult.checkedCount,
        okCount: linkResult.okCount,
        brokenCount: activeBrokenCount,
        skippedCount: linkResult.skippedCount,
        warningCount: linkResult.warningCount,
      }
      const lastStatus = summary.passed ? 'passed' : 'failed'

      await payload.update({
        collection: 'link-check-runs',
        id: run.id,
        context: { skipIgnoredSync: true },
        data: {
          ...summary,
          durationMs: finishedAt.getTime() - startedAt.getTime(),
          finishedAt: finishedAt.toISOString(),
          results,
          status: lastStatus,
          warnings: linkResult.warnings,
        },
        overrideAccess: true,
        req,
      })

      await payload.update({
        collection: 'link-checks',
        id: check.id,
        data: {
          lastBrokenCount: summary.brokenCount,
          lastCheckedCount: summary.checkedCount,
          lastRun: run.id,
          lastRunAt: finishedAt.toISOString(),
          lastStatus,
          lastWarningCount: summary.warningCount,
        },
        overrideAccess: true,
        req,
      })

      return {
        output: {
          brokenCount: summary.brokenCount,
          checkedCount: summary.checkedCount,
          passed: summary.passed,
          runID: run.id,
          warningCount: summary.warningCount,
        },
      }
    } catch (error) {
      const finishedAt = new Date()
      const serializedError =
        error instanceof Error
          ? { message: error.message, name: error.name, stack: error.stack }
          : { message: String(error) }

      await payload.update({
        collection: 'link-check-runs',
        id: run.id,
        context: { skipIgnoredSync: true },
        data: {
          durationMs: finishedAt.getTime() - startedAt.getTime(),
          error: serializedError,
          finishedAt: finishedAt.toISOString(),
          status: 'errored',
        },
        overrideAccess: true,
        req,
      })

      await payload.update({
        collection: 'link-checks',
        id: check.id,
        data: {
          lastRun: run.id,
          lastRunAt: finishedAt.toISOString(),
          lastStatus: 'errored',
        },
        overrideAccess: true,
        req,
      })

      throw error
    }
  },
}
