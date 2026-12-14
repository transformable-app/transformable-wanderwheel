import { execFile as execFileCallback } from 'node:child_process'
import { promisify } from 'node:util'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import type { PayloadRequest, TaskConfig } from 'payload'
import { resolveAIModelAPIKey } from '@/lib/aiModelCredentials'
import { getMediaStaticDir } from '@/utilities/mediaStorage'

const execFile = promisify(execFileCallback)
const payloadAPI = (req: PayloadRequest): any => req.payload
const idOf = (value: unknown): string => typeof value === 'object' && value !== null && 'id' in value ? String((value as { id: unknown }).id) : String(value ?? '')
const mediaPath = (filename: string): string => path.join(getMediaStaticDir(), path.basename(filename))
const endpointURL = (baseURL: string, endpointPath: string): string => {
  const base = new URL(baseURL)
  if (!['https:', 'http:'].includes(base.protocol) || base.username || base.password) throw new Error('AI model base URL must be HTTP(S) and cannot contain credentials.')
  if (/^https?:\/\//i.test(endpointPath)) throw new Error('Configure endpoint paths without a full URL.')
  const pathname = endpointPath.startsWith('/') ? endpointPath : `/${endpointPath}`
  const basePath = base.pathname.replace(/\/+$/, '')
  base.pathname = pathname.startsWith('/v1/') ? pathname : `${basePath}${pathname}`.replace(/\/{2,}/g, '/')
  base.search = ''
  base.hash = ''
  return base.toString()
}
const responseText = (value: unknown): string | undefined => {
  if (typeof value === 'string') return value.trim()
  if (Array.isArray(value)) return value.map((part) => typeof part === 'object' && part && 'text' in part ? String(part.text || '') : '').join('\n').trim()
  return undefined
}
const parseJSONBody = (response: { choices?: Array<{ message?: { content?: unknown } }> }): string => {
  const content = responseText(response.choices?.[0]?.message?.content)
  if (!content) throw new Error('AI response did not contain message text.')
  return content
}
const ffprobeDuration = async (filename: string): Promise<number> => {
  const result = await execFile(process.env.FFPROBE_PATH || 'ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=noprint_wrappers=1:nokey=1', filename], { timeout: 30_000, maxBuffer: 100_000 })
  const duration = Number(result.stdout.trim())
  if (!Number.isFinite(duration) || duration <= 0) throw new Error('Could not measure generated audio duration.')
  return duration
}
const setNarrationFailure = async (req: PayloadRequest, narrationID: string, error: unknown) => {
  const message = error instanceof Error ? error.message.slice(0, 2000) : 'Narration job failed.'
  await req.payload.update({ collection: 'video-narrations', id: narrationID, data: { status: 'failed', error: message, completedAt: new Date().toISOString() }, overrideAccess: true, req }).catch(() => undefined)
  req.payload.logger.error({ msg: `Video narration failed for ${narrationID}.`, err: error })
}

export const generateNarrationScriptTask: TaskConfig<{ input: { narrationID: string }; output: { narrationID: string; segments: number } }> = {
  slug: 'generateNarrationScript',
  label: 'Generate video narration script',
  inputSchema: [{ name: 'narrationID', type: 'text', required: true }],
  handler: async ({ input, req }) => {
    const payload = payloadAPI(req)
    const narrationID = input.narrationID
    try {
      const narration = await payload.findByID({ collection: 'video-narrations', id: narrationID, depth: 1, overrideAccess: true, req })
      const scriptModel = await payload.findByID({ collection: 'ai-models', id: idOf(narration.scriptModel), depth: 0, overrideAccess: true, req })
      if (!scriptModel.enabled || !scriptModel.supportsText) throw new Error('Select an enabled text model.')
      const processingRun = typeof narration.processingRun === 'object' ? narration.processingRun : await payload.findByID({ collection: 'video-processing-runs', id: idOf(narration.processingRun), depth: 0, overrideAccess: true, req })
      const frames = await payload.find({ collection: 'video-frames', where: { processingRun: { equals: String(processingRun.id) } }, sort: 'timestampSeconds', limit: 250, pagination: false, depth: 0, overrideAccess: true, req })
      if (!frames.docs.length) throw new Error('The processing run has no extracted frames.')
      const frameIDs = frames.docs.map((frame: any) => String(frame.id))
      const analyses = await payload.find({ collection: 'frame-analyses', where: { and: [{ frame: { in: frameIDs } }, { status: { equals: 'completed' } }] }, limit: 500, pagination: false, depth: 1, overrideAccess: true, req })
      const analysisByFrame = new Map<string, string[]>()
      for (const analysis of analyses.docs as any[]) {
        const frameID = idOf(analysis.frame)
        const current = analysisByFrame.get(frameID) || []
        current.push(String(analysis.response || ''))
        analysisByFrame.set(frameID, current)
      }
      const references = (frames.docs as any[]).map((frame) => {
        const notes = analysisByFrame.get(String(frame.id)) || []
        return `[${frame.timestampLabel}] ${notes.join(' ')}`.trim()
      }).join('\n')
      const content: Array<Record<string, unknown>> = [{
        type: 'text',
        text: JSON.stringify({ durationSeconds: narration.sourceDurationSeconds, language: narration.language, instruction: narration.scriptPrompt, timestampedFrameNotes: references }),
      }]
      if (scriptModel.supportsVision) {
        const selectedFrames = (frames.docs as any[]).filter((_, index) => index % Math.max(1, Math.ceil(frames.docs.length / 12)) === 0).slice(0, 12)
        for (const frame of selectedFrames) {
          content.push({ type: 'text', text: `Frame at ${frame.timestampLabel}.` })
          const fullFrame = await payload.findByID({ collection: 'video-frames', id: String(frame.id), depth: 1, overrideAccess: true, req })
          const media = fullFrame.media && typeof fullFrame.media === 'object' ? fullFrame.media : await payload.findByID({ collection: 'media', id: idOf(fullFrame.media), depth: 0, overrideAccess: true, req })
          const image = await readFile(mediaPath(String(media.filename)))
          content.push({ type: 'image_url', image_url: { url: `data:${media.mimeType || 'image/jpeg'};base64,${image.toString('base64')}`, detail: 'low' } })
        }
      }
      const schema = {
        type: 'object',
        properties: {
          title: { type: 'string' },
          summary: { type: 'string' },
          segments: { type: 'array', items: { type: 'object', properties: { startSeconds: { type: 'number' }, endSeconds: { type: 'number' }, text: { type: 'string' } }, required: ['startSeconds', 'endSeconds', 'text'], additionalProperties: false } },
        },
        required: ['title', 'summary', 'segments'],
        additionalProperties: false,
      }
      const apiKey = resolveAIModelAPIKey(scriptModel.apiKeyEncrypted || scriptModel.apiKey, scriptModel.apiKeyEnvVar)
      const endpointPath = String(narration.scriptEndpointPathSnapshot || scriptModel.endpointPath || '/chat/completions')
      const endpoint = endpointURL(String(narration.scriptBaseURLSnapshot || scriptModel.baseURL), endpointPath)
      await payload.update({ collection: 'video-narrations', id: narrationID, data: { status: 'script-generating', startedAt: new Date().toISOString(), error: null }, overrideAccess: true, req })
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'content-type': 'application/json', ...(apiKey ? { authorization: `Bearer ${apiKey}` } : {}) },
        signal: AbortSignal.timeout(120_000),
        body: JSON.stringify({
          model: narration.scriptModelIDSnapshot || scriptModel.modelID,
          messages: [
            { role: 'system', content: 'Write concise spoken narration for a video. Use only details supported by the supplied timestamped frame notes. Return nonoverlapping segments within the video duration. Leave intentional gaps where narration is not needed. Every spoken segment must be 4096 characters or fewer.' },
            { role: 'user', content: [
              ...content,
              { type: 'text', text: 'Return title, summary, and ordered segments with numeric startSeconds and endSeconds plus spoken text.' },
            ] },
          ],
          ...(narration.scriptModelSupportsStructuredOutputSnapshot ? { response_format: { type: 'json_schema', json_schema: { name: 'video_narration', strict: true, schema } } } : {}),
        }),
      })
      const raw = await response.text()
      if (!response.ok) throw new Error(`Script model returned ${response.status}: ${raw.slice(0, 800)}`)
      const result = JSON.parse(raw) as { choices?: Array<{ message?: { content?: unknown } }> }
      const scriptText = parseJSONBody(result)
      const script = JSON.parse(scriptText) as { title?: string; summary?: string; segments?: Array<{ startSeconds: number; endSeconds: number; text: string }> }
      if (!Array.isArray(script.segments) || script.segments.length === 0 || script.segments.length > 250) throw new Error('The generated script must contain between 1 and 250 segments.')
      let previousEnd = 0
      const validatedSegments = script.segments.map((segment, index) => {
        const start = Number(segment.startSeconds)
        const end = Number(segment.endSeconds)
        const text = String(segment.text || '').trim()
        if (!Number.isFinite(start) || !Number.isFinite(end) || start < previousEnd || end <= start || end > Number(narration.sourceDurationSeconds) || !text || text.length > 4096) {
          throw new Error(`Generated segment ${index + 1} has invalid timing or text length.`)
        }
        const prepared = { start, end, text, silenceBefore: Math.max(0, start - previousEnd) }
        previousEnd = end
        return prepared
      })
      const segments = validatedSegments.map(({ start, end, text, silenceBefore }, index) => ({
        name: `Segment ${String(index + 1).padStart(3, '0')}`,
        sequence: index + 1,
        startSeconds: start,
        endSeconds: end,
        availableDurationSeconds: end - start,
        text,
        silenceBeforeSeconds: silenceBefore,
        silenceAfterSeconds: 0,
        status: 'draft',
        timingStatus: 'pending',
      }))
      await payload.update({ collection: 'video-narrations', id: narrationID, data: { name: String(script.title || narration.name), generatedScript: script, segments, status: 'script-review', completedAt: new Date().toISOString() }, overrideAccess: true, req })
      return { output: { narrationID, segments: script.segments.length } }
    } catch (error) {
      await setNarrationFailure(req, narrationID, error)
      return { output: { narrationID, segments: 0 } }
    }
  },
}

export const generateNarrationAudioTask: TaskConfig<{ input: { narrationID: string; segmentID?: string }; output: { narrationID: string; generated: number; needsReview: number; failed: number } }> = {
  slug: 'generateNarrationAudio',
  label: 'Generate narration speech',
  inputSchema: [{ name: 'narrationID', type: 'text', required: true }, { name: 'segmentID', type: 'text' }],
  handler: async ({ input, req }) => {
    const payload = payloadAPI(req)
    const narrationID = input.narrationID
    const tempDir = await mkdtemp(path.join(os.tmpdir(), 'payload-tts-'))
    let generated = 0
    let needsReview = 0
    let failed = 0
    try {
      const narration = await payload.findByID({ collection: 'video-narrations', id: narrationID, depth: 1, overrideAccess: true, req })
      const speechModel = await payload.findByID({ collection: 'ai-models', id: idOf(narration.speechModel), depth: 0, overrideAccess: true, req })
      if (!speechModel.enabled || !speechModel.supportsSpeech) throw new Error('Select an enabled speech model.')
      const segmentRows = Array.isArray(narration.segments) ? narration.segments as any[] : []
      if (!segmentRows.length) throw new Error('Generate a timed script before generating audio.')
      const segments = input.segmentID ? segmentRows.filter((segment) => String(segment.id) === input.segmentID) : segmentRows
      if (!segments.length) throw new Error('The selected narration segment no longer exists.')
      const updateSegment = async (segmentID: string, patch: Record<string, unknown>) => {
        const next = segmentRows.map((segment) => String(segment.id) === segmentID ? { ...segment, ...patch } : segment)
        const writeRows = next.map((segment) => ({ ...segment, generatedAudio: segment.generatedAudio ? idOf(segment.generatedAudio) : null }))
        await payload.update({ collection: 'video-narrations', id: narrationID, data: { segments: writeRows }, overrideAccess: true, req })
        segmentRows.splice(0, segmentRows.length, ...next)
      }
      const apiKey = resolveAIModelAPIKey(speechModel.apiKeyEncrypted || speechModel.apiKey, speechModel.apiKeyEnvVar)
      const voice = String(narration.voice || speechModel.defaultVoice || 'alloy')
      const allowedVoices = Array.isArray(speechModel.supportedVoices) ? speechModel.supportedVoices.map(String) : []
      if (allowedVoices.length && !allowedVoices.includes(voice)) throw new Error(`Voice ${voice} is not configured as supported by the speech model.`)
      const audioFormats = Array.isArray(speechModel.supportedAudioFormats) ? speechModel.supportedAudioFormats.map(String) : ['wav']
      const responseFormat = audioFormats.includes('wav') || !audioFormats.length ? 'wav' : audioFormats[0]
      const endpoint = endpointURL(String(narration.speechBaseURLSnapshot || speechModel.baseURL), String(narration.speechEndpointPathSnapshot || speechModel.endpointPath || '/audio/speech'))
      await payload.update({ collection: 'video-narrations', id: narrationID, data: { status: 'audio-generating', startedAt: new Date().toISOString(), error: null }, overrideAccess: true, req })
      let priorEnd = 0
      const priorByID = new Map<string, number>()
      for (const row of segmentRows) { priorByID.set(String(row.id), priorEnd); priorEnd = Math.max(priorEnd, Number(row.endSeconds)) }
      for (let index = 0; index < segments.length; index++) {
        const segment: any = segments[index]
        const text = String(segment.text || '').trim()
        const available = Number(segment.endSeconds) - Number(segment.startSeconds)
        if (!text || text.length > 4096 || !Number.isFinite(available) || available <= 0) {
          await updateSegment(String(segment.id), { status: 'failed', timingStatus: 'needs-review', error: 'Segment text or timing is invalid.' })
          failed++
          continue
        }
        try {
          await updateSegment(String(segment.id), { status: 'generating', error: null })
          const body = {
            model: narration.speechModelIDSnapshot || speechModel.modelID,
            voice,
            input: text,
            response_format: responseFormat,
            ...(narration.speechModelSupportsInstructionsSnapshot && narration.speechInstructions ? { instructions: narration.speechInstructions } : {}),
          }
          const response = await fetch(endpoint, {
            method: 'POST',
            headers: { 'content-type': 'application/json', ...(apiKey ? { authorization: `Bearer ${apiKey}` } : {}) },
            signal: AbortSignal.timeout(120_000),
            body: JSON.stringify(body),
          })
          if (!response.ok) throw new Error(`Speech endpoint returned ${response.status}: ${(await response.text()).slice(0, 800)}`)
          let audio = Buffer.from(await response.arrayBuffer())
          if (!audio.byteLength) throw new Error('Speech endpoint returned an empty audio file.')
          const rawPath = path.join(tempDir, `speech-${index}.${responseFormat}`)
          await writeFile(rawPath, audio)
          let wavPath = rawPath
          if (responseFormat !== 'wav') {
            wavPath = path.join(tempDir, `speech-normalized-${index}.wav`)
            await execFile(process.env.FFMPEG_PATH || 'ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-i', rawPath, '-ar', '24000', '-ac', '2', '-c:a', 'pcm_s16le', wavPath], { timeout: 120_000, maxBuffer: 1_000_000 })
            audio = await readFile(wavPath)
          }
          const spokenDuration = await ffprobeDuration(wavPath)
          const timingStatus = spokenDuration > available ? 'too-long' : 'fits'
          const envExt = 'wav'
          const media = await payload.create({
            collection: 'media',
            data: { alt: `Narration audio: ${segment.name}` },
            file: { data: audio, mimetype: 'audio/wav', name: `narration-${narrationID}-segment-${segment.sequence}-${Date.now()}.${envExt}`, size: audio.byteLength },
            overrideAccess: true,
            req,
          })
          const segmentStatus = timingStatus === 'too-long' ? 'needs-review' : 'ready'
          await updateSegment(String(segment.id), {
              status: segmentStatus,
              timingStatus: timingStatus === 'too-long' ? 'needs-review' : timingStatus,
              generatedAudio: String(media.id),
              spokenDurationSeconds: spokenDuration,
              silenceBeforeSeconds: Math.max(0, Number(segment.startSeconds) - Number(priorByID.get(String(segment.id)) || 0)),
              silenceAfterSeconds: timingStatus === 'too-long' ? 0 : Math.max(0, available - spokenDuration),
              speechModelIDSnapshot: narration.speechModelIDSnapshot || speechModel.modelID,
              voiceSnapshot: voice,
              instructionsSnapshot: narration.speechInstructions || '',
              error: timingStatus === 'too-long' ? `This segment's speech is ${spokenDuration.toFixed(2)} seconds, longer than its ${available.toFixed(2)} second frame-based window. Shorten the text or adjust the segment timing, then regenerate its audio.` : null,
          })
          if (timingStatus === 'too-long') needsReview++
          else generated++
        } catch (error) {
          failed++
          await updateSegment(String(segment.id), { status: 'failed', error: error instanceof Error ? error.message.slice(0, 1600) : 'Speech generation failed.' })
        }
      }
      const status = failed ? 'failed' : 'audio-review'
      await payload.update({ collection: 'video-narrations', id: narrationID, data: { status, error: failed ? `${failed} segment(s) failed audio generation.` : null }, overrideAccess: true, req })
      return { output: { narrationID, generated, needsReview, failed } }
    } catch (error) {
      await setNarrationFailure(req, narrationID, error)
      return { output: { narrationID, generated, needsReview, failed: failed + 1 } }
    } finally {
      await rm(tempDir, { recursive: true, force: true })
    }
  },
}

export const assembleNarrationAudioTask: TaskConfig<{ input: { narrationID: string }; output: { narrationID: string; mediaID?: string; status: string } }> = {
  slug: 'assembleNarrationAudio',
  label: 'Assemble timed narration audio',
  inputSchema: [{ name: 'narrationID', type: 'text', required: true }],
  handler: async ({ input, req }) => {
    const payload = payloadAPI(req)
    const narrationID = input.narrationID
    const tempDir = await mkdtemp(path.join(os.tmpdir(), 'payload-narration-'))
    try {
      const narration = await payload.findByID({ collection: 'video-narrations', id: narrationID, depth: 1, overrideAccess: true, req })
      const run = typeof narration.processingRun === 'object' ? narration.processingRun : await payload.findByID({ collection: 'video-processing-runs', id: idOf(narration.processingRun), depth: 0, overrideAccess: true, req })
      const duration = Number(narration.sourceDurationSeconds || run.durationSeconds)
      const segments = Array.isArray(narration.segments) ? [...narration.segments as any[]].sort((a, b) => Number(a.startSeconds) - Number(b.startSeconds)) : []
      if (!segments.length) throw new Error('Generate a timed script before assembling audio.')
      let cursor = 0
      let clipIndex = 0
      const concatFiles: string[] = []
      const addSilence = async (silenceSeconds: number) => {
        if (silenceSeconds <= 0.001) return
        const silencePath = path.join(tempDir, `silence-${clipIndex++}.wav`)
        await execFile(process.env.FFMPEG_PATH || 'ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'anullsrc=r=24000:cl=stereo', '-t', silenceSeconds.toFixed(4), '-c:a', 'pcm_s16le', silencePath], { timeout: 30_000, maxBuffer: 500_000 })
        concatFiles.push(silencePath)
      }
      for (const segment of segments) {
        const start = Number(segment.startSeconds)
        const end = Number(segment.endSeconds)
        const window = end - start
        const audio = segment.generatedAudio && typeof segment.generatedAudio === 'object' ? segment.generatedAudio : null
        if (start < cursor - 0.01 || end <= start || end > duration + 0.01) throw new Error(`Segment ${segment.sequence} overlaps or exceeds the video duration.`)
        if (segment.status !== 'ready' || segment.timingStatus !== 'fits' || !audio?.filename) throw new Error(`Segment ${segment.sequence} needs audio or timing review.`)
        await addSilence(start - cursor)
        const sourceAudioPath = mediaPath(audio.filename)
        const normalizedPath = path.join(tempDir, `segment-${clipIndex++}.wav`)
        await execFile(process.env.FFMPEG_PATH || 'ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-i', sourceAudioPath, '-af', `apad,atrim=duration=${window.toFixed(4)}`, '-ar', '24000', '-ac', '2', '-c:a', 'pcm_s16le', normalizedPath], { timeout: 120_000, maxBuffer: 1_000_000 })
        concatFiles.push(normalizedPath)
        cursor = end
      }
      await addSilence(duration - cursor)
      if (!concatFiles.length) throw new Error('No audio or silence segments were available to assemble.')
      const listPath = path.join(tempDir, 'concat.txt')
      await writeFile(listPath, concatFiles.map((file) => `file '${file}'`).join('\n'), 'utf8')
      const outputPath = path.join(tempDir, 'narration.wav')
      await execFile(process.env.FFMPEG_PATH || 'ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', listPath, '-af', `apad,atrim=duration=${duration.toFixed(4)}`, '-ar', '24000', '-ac', '2', '-c:a', 'pcm_s16le', '-t', duration.toFixed(4), outputPath], { timeout: 600_000, maxBuffer: 2_000_000 })
      const bytes = await readFile(outputPath)
      const media = await payload.create({ collection: 'media', data: { alt: `Narration: ${narration.name}` }, file: { data: bytes, mimetype: 'audio/wav', name: `video-narration-${narrationID}-${Date.now()}.wav`, size: bytes.byteLength }, overrideAccess: true, req })
      const actualDuration = await ffprobeDuration(outputPath)
      await payload.update({ collection: 'video-narrations', id: narrationID, data: { assembledAudio: String(media.id), status: 'completed', sourceDurationSeconds: duration, completedAt: new Date().toISOString(), error: Math.abs(actualDuration - duration) > 0.05 ? 'Rendered audio duration differs from the source by more than 50 ms.' : null }, overrideAccess: true, req })
      return { output: { narrationID, mediaID: String(media.id), status: 'completed' } }
    } catch (error) {
      await setNarrationFailure(req, narrationID, error)
      return { output: { narrationID, status: 'failed' } }
    } finally {
      await rm(tempDir, { recursive: true, force: true })
    }
  },
}

export const renderNarratedVideoTask: TaskConfig<{ input: { narrationID: string }; output: { narrationID: string; mediaID?: string; status: string } }> = {
  slug: 'renderNarratedVideo',
  label: 'Render video with narration audio',
  inputSchema: [{ name: 'narrationID', type: 'text', required: true }],
  handler: async ({ input, req }) => {
    const payload = payloadAPI(req)
    const narrationID = input.narrationID
    const tempDir = await mkdtemp(path.join(os.tmpdir(), 'payload-video-render-'))
    try {
      const narration = await payload.findByID({ collection: 'video-narrations', id: narrationID, depth: 1, overrideAccess: true, req })
      if (!narration.assembledAudio || typeof narration.assembledAudio !== 'object') throw new Error('Assemble the narration audio first.')
      const run = typeof narration.processingRun === 'object' ? narration.processingRun : await payload.findByID({ collection: 'video-processing-runs', id: idOf(narration.processingRun), depth: 1, overrideAccess: true, req })
      const source = run.sourceVideo && typeof run.sourceVideo === 'object' ? run.sourceVideo : await payload.findByID({ collection: 'media', id: idOf(run.sourceVideo), depth: 0, overrideAccess: true, req })
      const videoPath = mediaPath(String(source.filename))
      const narrationPath = mediaPath(String(narration.assembledAudio.filename))
      const audioProbe = await execFile(process.env.FFPROBE_PATH || 'ffprobe', ['-v', 'error', '-select_streams', 'a', '-show_entries', 'stream=index', '-of', 'csv=p=0', videoPath], { timeout: 30_000, maxBuffer: 100_000 })
      const hasOriginalAudio = Boolean(audioProbe.stdout.trim())
      const outputPath = path.join(tempDir, 'narrated-video.mp4')
      const duration = Number(narration.sourceDurationSeconds || run.durationSeconds)
      const args = ['-hide_banner', '-loglevel', 'error', '-y', '-i', videoPath, '-i', narrationPath, '-map', '0:v:0']
      if (narration.audioMixMode === 'mix' && hasOriginalAudio) {
        const originalVolume = Math.max(0, Math.min(2, Number(narration.originalAudioVolume ?? 0.25)))
        const narrationVolume = Math.max(0, Math.min(2, Number(narration.narrationVolume ?? 1)))
        args.push('-filter_complex', `[0:a:0]volume=${originalVolume}[original];[1:a:0]volume=${narrationVolume}[narration];[original][narration]amix=inputs=2:duration=longest:dropout_transition=0,apad,atrim=duration=${duration.toFixed(4)}[audio]`, '-map', '[audio]')
      } else {
        args.push('-map', '1:a:0')
      }
      args.push('-c:v', 'libx264', '-preset', 'veryfast', '-crf', '22', '-c:a', 'aac', '-b:a', '192k', '-t', duration.toFixed(4), '-movflags', '+faststart', outputPath)
      await execFile(process.env.FFMPEG_PATH || 'ffmpeg', args, { timeout: 3_600_000, maxBuffer: 4_000_000 })
      const bytes = await readFile(outputPath)
      const media = await payload.create({ collection: 'media', data: { alt: `Narrated video: ${narration.name}` }, file: { data: bytes, mimetype: 'video/mp4', name: `narrated-video-${narrationID}-${Date.now()}.mp4`, size: bytes.byteLength }, overrideAccess: true, req })
      await payload.update({ collection: 'video-narrations', id: narrationID, data: { renderedVideo: String(media.id), status: 'completed', completedAt: new Date().toISOString(), error: null }, overrideAccess: true, req })
      return { output: { narrationID, mediaID: String(media.id), status: 'completed' } }
    } catch (error) {
      await setNarrationFailure(req, narrationID, error)
      return { output: { narrationID, status: 'failed' } }
    } finally {
      await rm(tempDir, { recursive: true, force: true })
    }
  },
}
