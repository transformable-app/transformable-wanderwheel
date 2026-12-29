import { execFile as execFileCallback } from 'node:child_process'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { promisify } from 'node:util'
import { APIError } from 'payload'
import sharp from 'sharp'

import {
  CUSTOMER_MAX_VIDEO_SECONDS,
  isVideoTooLong,
  VIDEO_DURATION_MESSAGE,
} from '@/lib/wanderwheel/mediaLimits'

const execFile = promisify(execFileCallback)

const MAX_LONG_EDGE = 1920
const MAX_SHORT_EDGE = 1080
// Force the MP4/MOV demuxer and forbid network or external file references.
const INPUT_GUARDS = ['-protocol_whitelist', 'file', '-f', 'mov', '-enable_drefs', '0']

type Stream = {
  index: number
  codec_type?: string
  codec_name?: string
  pix_fmt?: string
  width?: number
  height?: number
  duration?: string
  avg_frame_rate?: string
  disposition?: { attached_pic?: number }
  side_data_list?: { rotation?: number }[]
}

export type ProcessedVideo = {
  data: Buffer
  width: number
  height: number
  seconds: number
  poster: { data: Buffer; width: number; height: number }
}

const unreadable = () =>
  new APIError('The server could not read this video. Try an MP4 or MOV.', 422)

async function run(tool: 'ffmpeg' | 'ffprobe', args: string[], timeout: number) {
  const binary =
    tool === 'ffmpeg' ? process.env.FFMPEG_PATH || 'ffmpeg' : process.env.FFPROBE_PATH || 'ffprobe'
  try {
    return await execFile(binary, args, { timeout, killSignal: 'SIGKILL', maxBuffer: 4_000_000 })
  } catch (error) {
    const failure = error as NodeJS.ErrnoException & { killed?: boolean; signal?: string }
    if (failure.killed || failure.signal)
      throw new APIError('Video processing was interrupted.', 504, null, true)
    if (failure.code === 'ENOENT')
      throw new APIError(
        'Video uploads are unavailable right now. Try again later.',
        503,
        null,
        true,
      )
    throw unreadable()
  }
}

async function probe(file: string) {
  const { stdout } = await run(
    'ffprobe',
    ['-v', 'error', ...INPUT_GUARDS, '-show_streams', '-show_format', '-of', 'json', '-i', file],
    20_000,
  )
  const info = JSON.parse(stdout) as { streams?: Stream[]; format?: { duration?: string } }
  const streams = info.streams ?? []
  const video = streams.find((s) => s.codec_type === 'video' && !s.disposition?.attached_pic)
  const audioStreams = streams.filter((s) => s.codec_type === 'audio')
  const audio = audioStreams.find((s) => s.codec_name === 'aac') ?? audioStreams[0]
  if (!video?.width || !video.height) throw unreadable()
  const seconds = Math.max(
    ...[info.format?.duration, video.duration].map(Number).filter(Number.isFinite),
    0,
  )
  if (seconds <= 0) throw unreadable()
  const rotation = video.side_data_list?.find((side) => side.rotation)?.rotation ?? 0
  const turned = Math.abs(rotation) % 180 === 90
  return {
    video,
    audio,
    seconds,
    width: turned ? video.height : video.width,
    height: turned ? video.width : video.height,
  }
}

/** Checks a video before it is accepted, so invalid uploads fail immediately. */
export async function inspectCustomerVideo(input: Buffer) {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'wanderwheel-probe-'))
  try {
    const source = path.join(dir, 'source')
    await writeFile(source, input)
    const { seconds, width, height } = await probe(source)
    if (isVideoTooLong(seconds)) throw new APIError(VIDEO_DURATION_MESSAGE, 422)
    return { seconds: Math.round(seconds * 10) / 10, width, height }
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}

function frameRate(value?: string) {
  const [num, den] = (value ?? '').split('/').map(Number)
  return den ? num / den : 0
}

/** Converts an uploaded MP4 or MOV into an H.264/AAC MP4 with a JPEG poster. */
export async function processCustomerVideo(input: Buffer | string): Promise<ProcessedVideo> {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'wanderwheel-video-'))
  try {
    const source = typeof input === 'string' ? input : path.join(dir, 'source')
    const output = path.join(dir, 'output.mp4')
    const frame = path.join(dir, 'poster.jpg')
    if (typeof input !== 'string') await writeFile(source, input)

    const original = await probe(source)
    if (isVideoTooLong(original.seconds)) throw new APIError(VIDEO_DURATION_MESSAGE, 422)

    const longEdge = Math.max(original.width, original.height)
    const shortEdge = Math.min(original.width, original.height)
    const scale = Math.min(1, MAX_LONG_EDGE / longEdge, MAX_SHORT_EDGE / shortEdge)
    const copyVideo =
      original.video.codec_name === 'h264' &&
      ['yuv420p', 'yuvj420p'].includes(original.video.pix_fmt ?? '') &&
      scale === 1
    const even = (value: number) => Math.max(2, Math.round((value * scale) / 2) * 2)
    const videoArgs = copyVideo
      ? ['-c:v', 'copy']
      : [
          '-vf',
          `scale=${even(original.width)}:${even(original.height)},setsar=1` +
            (frameRate(original.video.avg_frame_rate) > 60 ? ',fps=30' : ''),
          '-c:v',
          'libx264',
          '-preset',
          'veryfast',
          '-crf',
          '23',
          '-maxrate',
          '8M',
          '-bufsize',
          '16M',
          '-pix_fmt',
          'yuv420p',
        ]
    const audioArgs = !original.audio
      ? []
      : [
          '-map',
          `0:${original.audio.index}`,
          ...(original.audio.codec_name === 'aac'
            ? ['-c:a', 'copy']
            : ['-c:a', 'aac', '-b:a', '128k', '-ac', '2']),
        ]

    await run(
      'ffmpeg',
      [
        '-hide_banner',
        '-loglevel',
        'error',
        '-nostdin',
        '-y',
        ...INPUT_GUARDS,
        '-i',
        source,
        '-map',
        `0:${original.video.index}`,
        ...videoArgs,
        ...audioArgs,
        // Drop location and device metadata from customer recordings.
        '-map_metadata',
        '-1',
        '-map_chapters',
        '-1',
        '-t',
        String(CUSTOMER_MAX_VIDEO_SECONDS + 1),
        '-movflags',
        '+faststart',
        output,
      ],
      180_000,
    )

    const result = await probe(output)
    await run(
      'ffmpeg',
      [
        '-hide_banner',
        '-loglevel',
        'error',
        '-nostdin',
        '-y',
        '-ss',
        String(Math.min(1, result.seconds / 4)),
        ...INPUT_GUARDS,
        '-i',
        output,
        '-frames:v',
        '1',
        '-vf',
        "scale='min(640,iw)':-2",
        '-q:v',
        '3',
        frame,
      ],
      20_000,
    )
    const poster = await readFile(frame).catch(() => {
      throw unreadable()
    })
    const { width = 0, height = 0 } = await sharp(poster).metadata()
    return {
      data: await readFile(output),
      width: result.width,
      height: result.height,
      seconds: Math.round(result.seconds * 10) / 10,
      poster: { data: poster, width, height },
    }
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}
