import { execFileSync, spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'

function box(type: string, ...parts: Buffer[]) {
  const payload = Buffer.concat(parts)
  const header = Buffer.alloc(8)
  header.writeUInt32BE(8 + payload.length, 0)
  header.write(type, 4, 'latin1')
  return Buffer.concat([header, payload])
}

/** A structurally valid MP4 container with no decodable frames. */
export function videoContainer(seconds: number, brand = 'isom', handler = 'vide') {
  const mvhd = Buffer.alloc(100)
  mvhd.writeUInt32BE(1000, 12)
  mvhd.writeUInt32BE(Math.round(seconds * 1000), 16)
  const hdlr = Buffer.alloc(24)
  hdlr.write(handler, 8, 'latin1')
  return Buffer.concat([
    box('ftyp', Buffer.from(brand, 'latin1'), Buffer.alloc(4)),
    box('moov', box('mvhd', mvhd), box('trak', box('mdia', box('hdlr', hdlr)))),
  ])
}

export const hasFfmpeg =
  spawnSync(process.env.FFMPEG_PATH || 'ffmpeg', ['-version']).status === 0 &&
  spawnSync(process.env.FFPROBE_PATH || 'ffprobe', ['-version']).status === 0

export function realVideo(codec: 'libx264' | 'libx265' = 'libx265', seconds = 1) {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'ww-fixture-'))
  const file = path.join(dir, 'clip.mov')
  try {
    execFileSync(process.env.FFMPEG_PATH || 'ffmpeg', [
      '-loglevel',
      'error',
      '-f',
      'lavfi',
      '-i',
      `testsrc=size=320x240:rate=10:duration=${seconds}`,
      '-f',
      'lavfi',
      '-i',
      `sine=duration=${seconds}`,
      '-c:v',
      codec,
      '-pix_fmt',
      'yuv420p',
      '-c:a',
      'pcm_s16le',
      '-metadata',
      'location=+41.8781-087.6298/',
      file,
    ])
    return readFileSync(file)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}
