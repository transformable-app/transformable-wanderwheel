import { execFile as execFileCallback } from 'node:child_process'
import { promisify } from 'node:util'
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import type { PayloadRequest, TaskConfig } from 'payload'
import { resolveAIModelAPIKey } from '@/lib/aiModelCredentials'
import { getMediaStaticDir } from '@/utilities/mediaStorage'

const execFile = promisify(execFileCallback)
const payloadAPI = (req: PayloadRequest): any => req.payload
const idOf = (value: unknown): string => typeof value === 'object' && value !== null && 'id' in value ? String((value as { id: unknown }).id) : String(value ?? '')
const timestampLabel = (seconds: number): string => {
  const milliseconds = Math.round(seconds * 1000)
  const hours = Math.floor(milliseconds / 3_600_000)
  const minutes = Math.floor((milliseconds % 3_600_000) / 60_000)
  const remainingSeconds = Math.floor((milliseconds % 60_000) / 1000)
  const remainder = milliseconds % 1000
  return [hours, minutes, remainingSeconds].map((part) => String(part).padStart(2, '0')).join(':') + '.' + String(remainder).padStart(3, '0')
}

export const processVideoTask: TaskConfig<{ input: { runID: string }; output: { runID: string; extractedFrames?: number; durationSeconds?: number; status?: string } }> = {
  slug: 'processVideo',
  label: 'Extract timestamped video frames',
  inputSchema: [{ name: 'runID', type: 'text', required: true }],
  handler: async ({ input, req }) => {
    const payload = payloadAPI(req)
    const runID = String(input.runID)
    const tempDir = await mkdtemp(path.join(os.tmpdir(), 'payload-video-'))
    try {
      const run = await payload.findByID({ collection: 'video-processing-runs', id: runID, depth: 1, overrideAccess: true, req })
      const source = run.sourceVideo && typeof run.sourceVideo === 'object' ? run.sourceVideo : await payload.findByID({ collection: 'media', id: idOf(run.sourceVideo), depth: 0, overrideAccess: true, req })
      if (!source.filename || !String(source.mimeType || '').startsWith('video/')) throw new Error('Select a video file from Media before processing.')
      const sourcePath = path.join(getMediaStaticDir(), path.basename(source.filename))
      const probe = await execFile(process.env.FFPROBE_PATH || 'ffprobe', ['-v', 'error', '-show_entries', 'format=duration:stream=codec_type,width,height', '-of', 'json', sourcePath], { timeout: 30_000, maxBuffer: 2_000_000 })
      const metadata = JSON.parse(probe.stdout) as { format?: { duration?: string }; streams?: Array<{ codec_type?: string; width?: number; height?: number }> }
      const duration = Number(metadata.format?.duration || 0)
      if (!Number.isFinite(duration) || duration <= 0) throw new Error('Could not read a valid video duration.')
      const settings = run.settingsSnapshot && typeof run.settingsSnapshot === 'object' ? run.settingsSnapshot : run
      const interval = Math.max(0.25, Math.min(3600, Number(settings.intervalSeconds) || 5))
      const maxFrames = Math.max(1, Math.min(5000, Math.floor(Number(settings.maxFrames) || 500)))
      const fontSize = Math.max(10, Math.min(120, Math.floor(Number(settings.fontSize) || 28)))
      await payload.update({ collection: 'video-processing-runs', id: runID, data: { status: 'running', startedAt: new Date().toISOString(), durationSeconds: duration, error: null }, overrideAccess: true, req })
      const outputPattern = path.join(tempDir, 'frame-%06d.jpg')
      const filter = `fps=1/${interval},setpts=PTS-STARTPTS,drawtext=text=%{pts\\:hms}:x=24:y=24:fontcolor=white:fontsize=${fontSize}:box=1:boxcolor=black@0.65:boxborderw=8`
      await execFile(process.env.FFMPEG_PATH || 'ffmpeg', ['-hide_banner', '-loglevel', 'error', '-i', sourcePath, '-map', '0:v:0', '-vf', filter, '-frames:v', String(maxFrames), '-q:v', '2', '-start_number', '0', outputPattern], { timeout: Math.max(120_000, Math.min(3_600_000, duration * 20_000)), maxBuffer: 4_000_000 })
      const names = (await readdir(tempDir)).filter((name) => /^frame-\d{6}\.jpg$/.test(name)).sort()
      const prior = await payload.find({ collection: 'video-frames', where: { processingRun: { equals: runID } }, limit: 10000, pagination: false, depth: 0, overrideAccess: true, req })
      const indexed = new Set(prior.docs.map((frame: any) => Number(frame.frameIndex)))
      for (let index = 0; index < names.length; index++) {
        if (indexed.has(index)) continue
        const seconds = index * interval
        const label = timestampLabel(seconds)
        const filename = `video-${runID}-frame-${String(index + 1).padStart(6, '0')}.jpg`
        const bytes = await readFile(path.join(tempDir, names[index]))
        const media = await payload.create({
          collection: 'media',
          data: { alt: `Video frame at ${label}`, caption: undefined },
          file: { data: bytes, mimetype: 'image/jpeg', name: filename, size: bytes.byteLength },
          overrideAccess: true,
          req,
        })
        await payload.create({
          collection: 'video-frames',
          data: { name: `${run.name} — ${label}`, processingRun: runID, media: String(media.id), frameIndex: index, timestampSeconds: seconds, timestampLabel: label },
          overrideAccess: true,
          req,
        })
        if (index % 10 === 0 || index === names.length - 1) {
          await payload.update({ collection: 'video-processing-runs', id: runID, data: { extractedFrames: index + 1 }, overrideAccess: true, req })
        }
      }
      await payload.update({ collection: 'video-processing-runs', id: runID, data: { status: 'completed', extractedFrames: names.length, completedAt: new Date().toISOString() }, overrideAccess: true, req })
      return { output: { runID, extractedFrames: names.length, durationSeconds: duration } }
    } catch (error) {
      const message = error instanceof Error ? error.message.slice(0, 2000) : 'Video processing failed.'
      await payload.update({ collection: 'video-processing-runs', id: runID, data: { status: 'failed', error: message, completedAt: new Date().toISOString() }, overrideAccess: true, req }).catch(() => undefined)
      req.payload.logger.error({ msg: `Video processing failed for run ${runID}.`, err: error })
      return { output: { runID, status: 'failed' } }
    } finally {
      await rm(tempDir, { recursive: true, force: true })
    }
  },
}

export const analyzeVideoFrameTask: TaskConfig<{ input: { analysisID: string }; output: { analysisID: string; status: string } }> = {
  slug: 'analyzeVideoFrame',
  label: 'Analyze video frame',
  inputSchema: [{ name: 'analysisID', type: 'text', required: true }],
  handler: async ({ input, req }) => {
    const payload = payloadAPI(req)
    const analysisID = String(input.analysisID)
    try {
      const analysis = await payload.findByID({ collection: 'frame-analyses', id: analysisID, depth: 2, overrideAccess: true, req })
      const model = await payload.findByID({ collection: 'ai-models', id: idOf(analysis.model), depth: 0, overrideAccess: true, req })
      const frame = analysis.frame && typeof analysis.frame === 'object' ? analysis.frame : await payload.findByID({ collection: 'video-frames', id: idOf(analysis.frame), depth: 1, overrideAccess: true, req })
      const media = frame.media && typeof frame.media === 'object' ? frame.media : await payload.findByID({ collection: 'media', id: idOf(frame.media), depth: 0, overrideAccess: true, req })
      if (!model.enabled || !model.supportsVision) throw new Error('The selected AI model is disabled or does not support vision.')
      const modelID = String(analysis.modelIDSnapshot || model.modelID)
      const apiKey = resolveAIModelAPIKey(model.apiKeyEncrypted || model.apiKey, model.apiKeyEnvVar)
      const baseURL = new URL(String(analysis.baseURLSnapshot || model.baseURL))
      if (!['https:', 'http:'].includes(baseURL.protocol) || baseURL.username || baseURL.password) throw new Error('AI model base URL must be an HTTP(S) URL without embedded credentials.')
      const mediaPath = path.join(getMediaStaticDir(), path.basename(String(media.filename)))
      const image = await readFile(mediaPath)
      const endpoint = `${baseURL.href.replace(/\/+$/, '').replace(/\/v1$/i, '')}/v1/chat/completions`
      await payload.update({ collection: 'frame-analyses', id: analysisID, data: { status: 'running', error: null }, overrideAccess: true, req })
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'content-type': 'application/json', Authorization: `Bearer ${apiKey}` },
        redirect: 'manual',
        signal: AbortSignal.timeout(90_000),
        body: JSON.stringify({ model: modelID, messages: [
          { role: 'system', content: 'Analyze the supplied video frame. Follow the user prompt and be concise. Do not claim details that cannot be seen.' },
          { role: 'user', content: [
            { type: 'text', text: `Timestamp: ${frame.timestampLabel}.\n\n${analysis.prompt}` },
            { type: 'image_url', image_url: { url: `data:${media.mimeType || 'image/jpeg'};base64,${image.toString('base64')}`, detail: 'high' } },
          ] },
        ] }),
      })
      if (response.status >= 300 && response.status < 400) {
        throw new Error(`AI endpoint redirected the request (HTTP ${response.status}); check the AI Model base URL. Redirects are stopped because they can drop the API key.`)
      }
      const raw = await response.text()
      if (!response.ok) throw new Error(`AI endpoint returned ${response.status} for model "${model.name}" at ${baseURL.origin}: ${raw.slice(0, 800)}`)
      const result = JSON.parse(raw) as { choices?: Array<{ message?: { content?: string | Array<{ type?: string; text?: string }> } }> }
      const content = result.choices?.[0]?.message?.content
      const answer = Array.isArray(content) ? content.map((part) => part.text || '').join('\n').trim() : content?.trim()
      if (!answer) throw new Error('AI response did not contain message text.')
      let structuredResult: unknown
      try { structuredResult = JSON.parse(answer) } catch { structuredResult = undefined }
      await payload.update({ collection: 'frame-analyses', id: analysisID, data: { status: 'completed', response: answer, ...(structuredResult === undefined ? {} : { structuredResult }), completedAt: new Date().toISOString() }, overrideAccess: true, req })
      return { output: { analysisID, status: 'completed' } }
    } catch (error) {
      const message = error instanceof Error ? error.message.slice(0, 2000) : 'Frame analysis failed.'
      await payload.update({ collection: 'frame-analyses', id: analysisID, data: { status: 'failed', error: message, completedAt: new Date().toISOString() }, overrideAccess: true, req }).catch(() => undefined)
      req.payload.logger.error({ msg: `Frame analysis failed for ${analysisID}.`, err: error })
      return { output: { analysisID, status: 'failed' } }
    }
  },
}
