import { randomUUID } from 'node:crypto'
import { rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { APIError, type Payload, type TaskConfig, type Where } from 'payload'

import type { Media } from '@/payload-types'
import { processCustomerVideo } from '@/utilities/customerVideo'
import { getMediaStaticDir } from '@/utilities/mediaStorage'

export const JOURNAL_VIDEO_QUEUE = 'journal-videos'
const TASK_SLUG = 'processJournalVideos'
const MAX_ATTEMPTS = 3
const RETRY_DELAY_MS = 60_000
// One conversion is capped at about four minutes by the FFmpeg timeouts.
const STUCK_AFTER_MS = 10 * 60_000
// Stop claiming new videos after this, so a live job finishes well before it looks stuck.
const RUN_BUDGET_MS = 5 * 60_000
const STUCK_JOB_AFTER_MS = 15 * 60_000
const WATCHDOG_INTERVAL_MS = 60_000
const FAILED_MESSAGE = 'This video could not be processed. Delete it and upload it again.'

/** The video worker runs unless background jobs are explicitly turned off on this instance. */
export function journalVideoWorkerEnabled() {
  const setting = process.env.PAYLOAD_JOBS_AUTORUN
  if (setting === 'true') return true
  if (setting === 'false') return false
  return !process.env.VITEST && process.env.NODE_ENV !== 'test'
}

const iso = (ms = Date.now()) => new Date(ms).toISOString()
const fileURL = (filename: string) => `/api/media/file/${encodeURIComponent(filename)}`
const storedPath = (filename: string) => path.join(getMediaStaticDir(), path.basename(filename))

const dueVideos = (): Where => ({
  and: [
    { processingStatus: { equals: 'pending' } },
    { processingRetryAt: { less_than_equal: iso() } },
  ],
})

async function hasDueVideos(payload: Payload) {
  const { totalDocs } = await payload.db.count({ collection: 'media', where: dueVideos() })
  return totalDocs > 0
}

/** Atomic compare-and-set, so two workers cannot own the same video. */
async function transition(payload: Payload, where: Where[], data: Record<string, unknown>) {
  return (await payload.db.updateOne({
    collection: 'media',
    where: { and: where },
    data,
  })) as unknown as Media | null
}

const owned = (id: string, claim: string): Where[] => [
  { id: { equals: id } },
  { processingStatus: { equals: 'processing' } },
  { processingClaim: { equals: claim } },
]

function afterFailure(attempts: number, permanentMessage?: string) {
  if (permanentMessage || attempts >= MAX_ATTEMPTS)
    return {
      processingStatus: 'failed',
      processingError: permanentMessage || FAILED_MESSAGE,
      processingClaim: null,
      processingRetryAt: null,
    }
  return {
    processingStatus: 'pending',
    processingClaim: null,
    processingRetryAt: iso(Date.now() + RETRY_DELAY_MS * attempts),
  }
}

async function processOne(payload: Payload, candidate: Media) {
  const id = String(candidate.id)
  const claim = randomUUID()
  const attempts = (candidate.processingAttempts ?? 0) + 1
  const doc = await transition(payload, [{ id: { equals: id } }, dueVideos()], {
    processingStatus: 'processing',
    processingClaim: claim,
    processingStartedAt: iso(),
    processingAttempts: attempts,
    processingRetryAt: null,
  })
  if (!doc) return 'skipped'

  const written: string[] = []
  const discard = () => Promise.all(written.map((file) => rm(file, { force: true })))
  try {
    if (!doc.filename) throw new APIError(FAILED_MESSAGE, 422)
    const source = storedPath(doc.filename)
    const video = await processCustomerVideo(source)
    const stem = `${path.basename(doc.filename, path.extname(doc.filename))}-${claim.slice(0, 8)}`
    const filename = `${stem}.mp4`
    const poster = `${stem}-poster.jpg`
    written.push(storedPath(filename), storedPath(poster))
    await writeFile(storedPath(filename), video.data)
    await writeFile(storedPath(poster), video.poster.data)

    const saved = await transition(payload, owned(id, claim), {
      filename,
      url: fileURL(filename),
      mimeType: 'video/mp4',
      filesize: video.data.length,
      width: video.width,
      height: video.height,
      durationSeconds: video.seconds,
      sizes: {
        thumbnail: {
          filename: poster,
          url: fileURL(poster),
          mimeType: 'image/jpeg',
          filesize: video.poster.data.length,
          width: video.poster.width,
          height: video.poster.height,
        },
      },
      processingStatus: 'ready',
      processingError: null,
      processingClaim: null,
    })
    if (!saved) {
      // Deleted or reclaimed while converting.
      await discard()
      return 'skipped'
    }
    written.length = 0
    await rm(source, { force: true }).catch(() => {})
    return 'ready'
  } catch (error) {
    await discard().catch(() => {})
    const permanent = error instanceof APIError && error.status === 422 ? error.message : undefined
    if (!permanent) payload.logger.error({ err: error, msg: `Journal video ${id} failed` })
    const next = afterFailure(attempts, permanent)
    await transition(payload, owned(id, claim), next)
    return next.processingStatus === 'failed' ? 'failed' : 'retrying'
  }
}

type RunResult = { ready: number; failed: number; retrying: number; skipped: number }

const activeRuns = new WeakMap<Payload, Promise<RunResult>>()

/** Converts due videos one at a time. Overlapping calls in this process share one run. */
export function processPendingJournalVideos(payload: Payload): Promise<RunResult> {
  const active = activeRuns.get(payload)
  if (active) return active
  const run = (async () => {
    const result: RunResult = { ready: 0, failed: 0, retrying: 0, skipped: 0 }
    const deadline = Date.now() + RUN_BUDGET_MS
    while (Date.now() < deadline) {
      const { docs } = await payload.db.find<Media>({
        collection: 'media',
        where: dueVideos(),
        sort: 'createdAt',
        limit: 1,
        pagination: false,
      })
      if (!docs[0]) break
      const outcome = await processOne(payload, docs[0])
      result[outcome]++
      if (result.skipped >= 20) break
    }
    return result
  })().finally(() => activeRuns.delete(payload))
  activeRuns.set(payload, run)
  return run
}

/** Releases videos and jobs abandoned by a crashed or restarted worker. */
export async function recoverStuckJournalVideos(payload: Payload) {
  await payload.jobs.cancel({
    queue: JOURNAL_VIDEO_QUEUE,
    overrideAccess: true,
    where: {
      and: [
        { processing: { equals: true } },
        { updatedAt: { less_than: iso(Date.now() - STUCK_JOB_AFTER_MS) } },
      ],
    },
  })
  const { docs } = await payload.db.find<Media>({
    collection: 'media',
    where: {
      and: [
        { processingStatus: { equals: 'processing' } },
        { processingStartedAt: { less_than: iso(Date.now() - STUCK_AFTER_MS) } },
      ],
    },
    limit: 50,
    pagination: false,
  })
  let recovered = 0
  for (const doc of docs) {
    const next = afterFailure(doc.processingAttempts ?? 1)
    const saved = await transition(payload, owned(String(doc.id), doc.processingClaim ?? ''), {
      ...next,
      processingRetryAt: next.processingStatus === 'pending' ? iso() : null,
    })
    if (saved) recovered++
  }
  return recovered
}

export const processJournalVideosTask: TaskConfig<{ input: object; output: RunResult }> = {
  slug: TASK_SLUG,
  label: 'Process journal videos',
  schedule: [
    {
      cron: '* * * * *',
      queue: JOURNAL_VIDEO_QUEUE,
      hooks: {
        // Only queue a job when a video is waiting.
        beforeSchedule: async (args) => {
          if (!(await hasDueVideos(args.req.payload)))
            return { input: {}, shouldSchedule: false, waitUntil: args.queueable.waitUntil }
          const result = await args.defaultBeforeSchedule(args)
          return { ...result, waitUntil: undefined }
        },
      },
    },
  ],
  handler: async ({ req }) => ({ output: await processPendingJournalVideos(req.payload) }),
}

const kicks = new WeakMap<Payload, { again: boolean }>()

/** Starts a background job now instead of waiting for the next scheduled run. */
export function startJournalVideoProcessing(payload: Payload) {
  if (!journalVideoWorkerEnabled()) return
  const running = kicks.get(payload)
  if (running) {
    running.again = true
    return
  }
  const state = { again: true }
  kicks.set(payload, state)
  void (async () => {
    try {
      while (state.again) {
        state.again = false
        if (!(await hasDueVideos(payload))) continue
        const job = await payload.jobs.queue({
          task: TASK_SLUG,
          queue: JOURNAL_VIDEO_QUEUE,
          input: {},
          overrideAccess: true,
        })
        await payload.jobs.runByID({ id: job.id, overrideAccess: true, silent: { info: true } })
      }
    } catch (err) {
      // The scheduled task picks up anything left pending.
      payload.logger.error({ err, msg: 'Could not start journal video processing' })
    } finally {
      kicks.delete(payload)
    }
  })()
}

const watchdogs = new WeakSet<Payload>()

/** Runs outside the job queue, so it still works when a job is stuck. */
export function startJournalVideoWatchdog(payload: Payload) {
  if (
    watchdogs.has(payload) ||
    !journalVideoWorkerEnabled() ||
    process.env.NEXT_PHASE === 'phase-production-build' ||
    process.env.npm_lifecycle_event === 'build'
  )
    return
  watchdogs.add(payload)
  let checking = false
  const check = async () => {
    if (checking) return
    checking = true
    try {
      const recovered = await recoverStuckJournalVideos(payload)
      if (recovered) payload.logger.warn(`Recovered ${recovered} stuck journal videos`)
      startJournalVideoProcessing(payload)
    } catch (err) {
      payload.logger.error({ err, msg: 'Failed to recover stuck journal videos' })
    } finally {
      checking = false
    }
  }
  const timer = setInterval(() => void check(), WATCHDOG_INTERVAL_MS)
  timer.unref()
  void check()

  const destroy = payload.destroy.bind(payload)
  payload.destroy = async () => {
    clearInterval(timer)
    watchdogs.delete(payload)
    await destroy()
  }
}
