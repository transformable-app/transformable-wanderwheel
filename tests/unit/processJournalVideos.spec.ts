// @vitest-environment node
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { APIError, type Payload, type Where } from 'payload'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  journalVideoWorkerEnabled,
  processJournalVideosTask,
  processPendingJournalVideos,
  recoverStuckJournalVideos,
  startJournalVideoProcessing,
} from '@/jobs/processJournalVideos'
import { processCustomerVideo } from '@/utilities/customerVideo'

vi.mock('@/utilities/customerVideo', () => ({ processCustomerVideo: vi.fn() }))
const convert = vi.mocked(processCustomerVideo)

type Doc = Record<string, any> // eslint-disable-line @typescript-eslint/no-explicit-any

function matches(doc: Doc, where: Where): boolean {
  return Object.entries(where).every(([key, cond]) => {
    if (key === 'and') return (cond as Where[]).every((w) => matches(doc, w))
    const c = cond as Record<string, string>
    if ('equals' in c) return doc[key] === c.equals
    if ('less_than' in c) return doc[key] < c.less_than
    if ('less_than_equal' in c) return doc[key] != null && doc[key] <= c.less_than_equal
    throw new Error('Unsupported condition ' + key)
  })
}

const converted = {
  data: Buffer.from('converted'),
  width: 320,
  height: 240,
  seconds: 5,
  poster: { data: Buffer.from('poster'), width: 320, height: 240 },
}

let dir: string
let docs: Doc[]
let payload: Payload

beforeEach(() => {
  dir = mkdtempSync(path.join(os.tmpdir(), 'ww-jobs-'))
  vi.stubEnv('PAYLOAD_MEDIA_DIR', dir)
  writeFileSync(path.join(dir, 'clip.mov'), 'original')
  docs = [
    {
      id: 'v1',
      filename: 'clip.mov',
      processingStatus: 'pending',
      processingAttempts: 0,
      processingRetryAt: new Date(0).toISOString(),
    },
  ]
  const find = (where: Where) => docs.filter((doc) => matches(doc, where))
  payload = {
    logger: { error: vi.fn(), warn: vi.fn() },
    db: {
      find: async ({ where }: { where: Where }) => ({ docs: find(where).map((d) => ({ ...d })) }),
      count: async ({ where }: { where: Where }) => ({ totalDocs: find(where).length }),
      updateOne: async ({ where, data }: { where: Where; data: Doc }) => {
        const doc = find(where)[0]
        return doc ? { ...Object.assign(doc, data) } : null
      },
    },
    jobs: {
      cancel: vi.fn(async () => {}),
      queue: vi.fn(async () => ({ id: 'job' })),
      runByID: vi.fn(async () => processPendingJournalVideos(payload)),
    },
  } as unknown as Payload
  convert.mockReset().mockResolvedValue(converted)
})

afterEach(() => {
  vi.unstubAllEnvs()
  rmSync(dir, { recursive: true, force: true })
})

describe('journal video processing', () => {
  it('replaces the original with the converted video and poster', async () => {
    const [first, second] = await Promise.all([
      processPendingJournalVideos(payload),
      processPendingJournalVideos(payload),
    ])
    expect(first.ready).toBe(1)
    expect(second).toBe(first)
    expect(convert).toHaveBeenCalledOnce()
    expect(docs[0]).toMatchObject({
      processingStatus: 'ready',
      mimeType: 'video/mp4',
      durationSeconds: 5,
    })
    expect(readdirSync(dir).sort()).toEqual(
      [docs[0].filename, docs[0].sizes.thumbnail.filename].sort(),
    )
  })

  it('fails unreadable videos at once and retries transient errors', async () => {
    convert.mockRejectedValueOnce(new Error('disk'))
    expect((await processPendingJournalVideos(payload)).retrying).toBe(1)
    expect(docs[0].processingStatus).toBe('pending')
    expect((await processPendingJournalVideos(payload)).ready).toBe(0)

    docs[0].processingRetryAt = new Date(0).toISOString()
    convert.mockRejectedValueOnce(new APIError('Unreadable', 422))
    expect((await processPendingJournalVideos(payload)).failed).toBe(1)
    expect(docs[0]).toMatchObject({ processingStatus: 'failed', processingError: 'Unreadable' })
  })

  it('discards output when the video is deleted during conversion', async () => {
    convert.mockImplementationOnce(async () => {
      docs.length = 0
      rmSync(path.join(dir, 'clip.mov'))
      return converted
    })
    expect((await processPendingJournalVideos(payload)).skipped).toBe(1)
    expect(readdirSync(dir)).toEqual([])
  })

  it('recovers stuck videos and gives up after three attempts', async () => {
    const stuck = {
      processingStatus: 'processing',
      processingClaim: 'old',
      processingStartedAt: new Date(Date.now() - 11 * 60_000).toISOString(),
      processingRetryAt: null,
    }
    Object.assign(docs[0], stuck, { processingAttempts: 1 })
    docs.push({ id: 'v2', ...stuck, processingAttempts: 3 })
    docs.push({ id: 'v3', ...stuck, processingStartedAt: new Date().toISOString() })
    expect(await recoverStuckJournalVideos(payload)).toBe(2)
    expect(docs.map((doc) => doc.processingStatus)).toEqual(['pending', 'failed', 'processing'])
    expect(payload.jobs.cancel).toHaveBeenCalledOnce()
  })

  it('starts a job immediately and schedules only when work is waiting', async () => {
    vi.stubEnv('PAYLOAD_JOBS_AUTORUN', 'false')
    startJournalVideoProcessing(payload)
    expect(payload.jobs.queue).not.toHaveBeenCalled()

    vi.stubEnv('PAYLOAD_JOBS_AUTORUN', '')
    expect(journalVideoWorkerEnabled()).toBe(false)
    vi.stubEnv('PAYLOAD_JOBS_AUTORUN', 'true')
    const before = processJournalVideosTask.schedule![0].hooks!.beforeSchedule!
    const args = {
      req: { payload },
      queueable: { waitUntil: new Date() },
      defaultBeforeSchedule: async () => ({ shouldSchedule: true }),
    } as never
    expect((await before(args)).shouldSchedule).toBe(true)

    startJournalVideoProcessing(payload)
    await vi.waitFor(() => expect(docs[0].processingStatus).toBe('ready'))
    expect(payload.jobs.runByID).toHaveBeenCalledOnce()
    expect((await before(args)).shouldSchedule).toBe(false)
  })
})
