import type { PayloadRequest } from 'payload'

const JOBS_COLLECTION = 'payload-jobs'
const DEFAULT_STALE_RUN_MS = 10 * 60 * 1000

const INTERRUPTED_ERROR = {
  message: 'Run interrupted (server restarted or job timed out)',
}

const SUPERSEDED_ERROR = {
  message: 'Run superseded by a new scan',
}

export type RecoverStaleJobStateResult = {
  recoveredJobs: number
  recoveredLinkChecks: number
  recoveredLinkRuns: number
  recoveredSeoReports: number
  recoveredSeoRuns: number
}

const getStaleRunMs = (): number => {
  const fromEnv = process.env.PAYLOAD_STALE_JOB_MS
  if (!fromEnv) return DEFAULT_STALE_RUN_MS

  const parsed = Number(fromEnv)
  return !Number.isNaN(parsed) && parsed > 0 ? parsed : DEFAULT_STALE_RUN_MS
}

const serializeError = (error: unknown) =>
  error instanceof Error
    ? { message: error.message, name: error.name, stack: error.stack }
    : { message: String(error) }

const isTimestampStale = (value: string | undefined | null, staleMs: number): boolean => {
  if (!value) return true

  return Date.now() - new Date(value).getTime() > staleMs
}

const isRunAbandoned = (run: {
  failedScans?: number | null
  startedAt?: string | null
  successfulScans?: number | null
}): boolean => {
  if (!run.startedAt) return false

  const scannedCount = (run.successfulScans ?? 0) + (run.failedScans ?? 0)
  if (scannedCount > 0) return false

  return isTimestampStale(run.startedAt, getStaleRunMs())
}

const isSeoRunStale = (
  run:
    | {
        failedScans?: number | null
        startedAt?: string | null
        successfulScans?: number | null
        updatedAt?: string | null
      }
    | undefined,
  staleMs: number,
): boolean => {
  if (!run) return true

  return isTimestampStale(run.updatedAt, staleMs) || isRunAbandoned(run)
}

const getJobInputId = (input: unknown, key: string): string | undefined => {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return undefined

  const value = (input as Record<string, unknown>)[key]
  return typeof value === 'string' ? value : undefined
}

const markSeoReportErrored = async ({
  error,
  finishedAt,
  reportId,
  req,
  runId,
}: {
  error: { message: string; name?: string; stack?: string }
  finishedAt: Date
  reportId: string
  req: PayloadRequest
  runId?: string
}) => {
  await req.payload.update({
    collection: 'seo-reports',
    id: reportId,
    data: {
      lastRunAt: finishedAt.toISOString(),
      lastStatus: 'errored',
      ...(runId ? { lastRun: runId } : {}),
    },
    overrideAccess: true,
    req,
  })

  if (runId) {
    await req.payload.update({
      collection: 'seo-report-runs',
      id: runId,
      data: {
        error,
        finishedAt: finishedAt.toISOString(),
        status: 'errored',
      },
      overrideAccess: true,
      req,
    })
  }
}

export const recoverInterruptedSeoRunsForReport = async ({
  excludeRunId,
  reason = SUPERSEDED_ERROR,
  reportId,
  req,
}: {
  excludeRunId?: string
  reason?: { message: string }
  reportId: string
  req: PayloadRequest
}): Promise<number> => {
  const finishedAt = new Date()
  const { docs } = await req.payload.find({
    collection: 'seo-report-runs',
    depth: 0,
    limit: 100,
    overrideAccess: true,
    pagination: false,
    req,
    where: {
      and: [
        { report: { equals: reportId } },
        { status: { equals: 'running' } },
        ...(excludeRunId ? [{ id: { not_equals: excludeRunId } }] : []),
      ],
    },
  })

  for (const run of docs) {
    await req.payload.update({
      collection: 'seo-report-runs',
      id: run.id,
      data: {
        error: reason,
        finishedAt: finishedAt.toISOString(),
        status: 'errored',
      },
      overrideAccess: true,
      req,
    })
  }

  return docs.length
}

const recoverStaleSeoScanJob = async ({
  job,
  req,
  result,
  staleRunMs,
}: {
  job: {
    id: string
    input?: unknown
    updatedAt?: string
  }
  req: PayloadRequest
  result: RecoverStaleJobStateResult
  staleRunMs: number
}): Promise<void> => {
  const reportId = getJobInputId(job.input, 'reportID')
  if (!reportId) {
    if (isTimestampStale(job.updatedAt, staleRunMs)) {
      await req.payload.update({
        collection: JOBS_COLLECTION,
        id: job.id,
        data: {
          error: INTERRUPTED_ERROR,
          hasError: true,
          processing: false,
        },
        overrideAccess: true,
        req,
      })
      result.recoveredJobs++
    }

    return
  }

  const { docs: runs } = await req.payload.find({
    collection: 'seo-report-runs',
    depth: 0,
    limit: 1,
    overrideAccess: true,
    req,
    sort: '-updatedAt',
    where: {
      and: [{ report: { equals: reportId } }, { status: { equals: 'running' } }],
    },
  })

  const activeRun = runs[0]
  const runIsStale = isSeoRunStale(activeRun, staleRunMs)

  if (!runIsStale) return

  await req.payload.update({
    collection: JOBS_COLLECTION,
    id: job.id,
    data: {
      error: INTERRUPTED_ERROR,
      hasError: true,
      processing: false,
    },
    overrideAccess: true,
    req,
  })
  result.recoveredJobs++

  const finishedAt = new Date()

  if (activeRun) {
    await req.payload.update({
      collection: 'seo-report-runs',
      id: activeRun.id,
      data: {
        error: INTERRUPTED_ERROR,
        finishedAt: finishedAt.toISOString(),
        status: 'errored',
      },
      overrideAccess: true,
      req,
    })
    result.recoveredSeoRuns++
  }

  const report = await req.payload.findByID({
    collection: 'seo-reports',
    depth: 0,
    id: reportId,
    overrideAccess: true,
    req,
  })

  if (report.lastStatus === 'running' || report.lastStatus === 'queued') {
    await req.payload.update({
      collection: 'seo-reports',
      id: reportId,
      data: {
        lastRunAt: finishedAt.toISOString(),
        lastStatus: 'errored',
      },
      overrideAccess: true,
      req,
    })
    result.recoveredSeoReports++
  }
}

const recoverStaleLinkCheckJob = async ({
  job,
  req,
  result,
  staleRunMs,
}: {
  job: {
    id: string
    input?: unknown
    updatedAt?: string
  }
  req: PayloadRequest
  result: RecoverStaleJobStateResult
  staleRunMs: number
}): Promise<void> => {
  const checkId = getJobInputId(job.input, 'checkID')
  if (!checkId) {
    if (isTimestampStale(job.updatedAt, staleRunMs)) {
      await req.payload.update({
        collection: JOBS_COLLECTION,
        id: job.id,
        data: {
          error: INTERRUPTED_ERROR,
          hasError: true,
          processing: false,
        },
        overrideAccess: true,
        req,
      })
      result.recoveredJobs++
    }

    return
  }

  const { docs: runs } = await req.payload.find({
    collection: 'link-check-runs',
    depth: 0,
    limit: 1,
    overrideAccess: true,
    req,
    sort: '-updatedAt',
    where: {
      and: [{ check: { equals: checkId } }, { status: { equals: 'running' } }],
    },
  })

  const activeRun = runs[0]
  const runIsStale = !activeRun || isTimestampStale(activeRun.updatedAt, staleRunMs)

  if (!runIsStale) return

  await req.payload.update({
    collection: JOBS_COLLECTION,
    id: job.id,
    data: {
      error: INTERRUPTED_ERROR,
      hasError: true,
      processing: false,
    },
    overrideAccess: true,
    req,
  })
  result.recoveredJobs++

  const finishedAt = new Date()

  if (activeRun) {
    await req.payload.update({
      collection: 'link-check-runs',
      id: activeRun.id,
      data: {
        error: INTERRUPTED_ERROR,
        finishedAt: finishedAt.toISOString(),
        status: 'errored',
      },
      overrideAccess: true,
      req,
    })
    result.recoveredLinkRuns++
  }

  const check = await req.payload.findByID({
    collection: 'link-checks',
    depth: 0,
    id: checkId,
    overrideAccess: true,
    req,
  })

  if (check.lastStatus === 'running' || check.lastStatus === 'queued') {
    await req.payload.update({
      collection: 'link-checks',
      id: checkId,
      data: {
        lastRunAt: finishedAt.toISOString(),
        lastStatus: 'errored',
      },
      overrideAccess: true,
      req,
    })
    result.recoveredLinkChecks++
  }
}

const reconcileOrphanedSeoReports = async ({
  req,
  result,
  staleRunMs,
}: {
  req: PayloadRequest
  result: RecoverStaleJobStateResult
  staleRunMs: number
}): Promise<void> => {
  const { docs: reports } = await req.payload.find({
    collection: 'seo-reports',
    depth: 0,
    limit: 100,
    overrideAccess: true,
    pagination: false,
    req,
    where: {
      lastStatus: {
        in: ['running', 'queued'],
      },
    },
  })

  const { docs: processingJobs } = await req.payload.find({
    collection: JOBS_COLLECTION,
    depth: 0,
    limit: 100,
    overrideAccess: true,
    pagination: false,
    req,
    where: {
      and: [{ processing: { equals: true } }, { taskSlug: { equals: 'runSeoScan' } }],
    },
  })

  const activeReportIds = new Set(
    processingJobs
      .map((job) => getJobInputId(job.input, 'reportID'))
      .filter((reportId): reportId is string => Boolean(reportId)),
  )

  for (const report of reports) {
    if (activeReportIds.has(report.id)) continue

    const { docs: runs } = await req.payload.find({
      collection: 'seo-report-runs',
      depth: 0,
      limit: 1,
      overrideAccess: true,
      req,
      sort: '-updatedAt',
      where: {
        and: [{ report: { equals: report.id } }, { status: { equals: 'running' } }],
      },
    })

    const activeRun = runs[0]
    if (activeRun && !isSeoRunStale(activeRun, staleRunMs)) continue

    const finishedAt = new Date()

    if (activeRun) {
      await req.payload.update({
        collection: 'seo-report-runs',
        id: activeRun.id,
        data: {
          error: INTERRUPTED_ERROR,
          finishedAt: finishedAt.toISOString(),
          status: 'errored',
        },
        overrideAccess: true,
        req,
      })
      result.recoveredSeoRuns++
    }

    await req.payload.update({
      collection: 'seo-reports',
      id: report.id,
      data: {
        lastRunAt: finishedAt.toISOString(),
        lastStatus: 'errored',
      },
      overrideAccess: true,
      req,
    })
    result.recoveredSeoReports++
  }
}

export const recoverStaleJobState = async ({
  req,
  staleRunMs = getStaleRunMs(),
}: {
  req: PayloadRequest
  staleRunMs?: number
}): Promise<RecoverStaleJobStateResult> => {
  const result: RecoverStaleJobStateResult = {
    recoveredJobs: 0,
    recoveredLinkChecks: 0,
    recoveredLinkRuns: 0,
    recoveredSeoReports: 0,
    recoveredSeoRuns: 0,
  }

  const { docs: processingJobs } = await req.payload.find({
    collection: JOBS_COLLECTION,
    depth: 0,
    limit: 100,
    overrideAccess: true,
    pagination: false,
    req,
    where: {
      processing: {
        equals: true,
      },
    },
  })

  for (const job of processingJobs) {
    if (job.taskSlug === 'runSeoScan') {
      await recoverStaleSeoScanJob({ job, req, result, staleRunMs })
      continue
    }

    if (job.taskSlug === 'runLinkCheck') {
      await recoverStaleLinkCheckJob({ job, req, result, staleRunMs })
      continue
    }

    if (isTimestampStale(job.updatedAt, staleRunMs)) {
      await req.payload.update({
        collection: JOBS_COLLECTION,
        id: job.id,
        data: {
          error: INTERRUPTED_ERROR,
          hasError: true,
          processing: false,
        },
        overrideAccess: true,
        req,
      })
      result.recoveredJobs++
    }
  }

  await reconcileOrphanedSeoReports({ req, result, staleRunMs })

  return result
}

export const failSeoScanBeforeRun = async ({
  error,
  reportId,
  req,
}: {
  error: unknown
  reportId: string
  req: PayloadRequest
}) => {
  await markSeoReportErrored({
    error: serializeError(error),
    finishedAt: new Date(),
    reportId,
    req,
  })
}
