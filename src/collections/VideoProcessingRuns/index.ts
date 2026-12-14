import type { CollectionConfig, Endpoint } from 'payload'
import { APIError } from 'payload'
import { adminOnly } from '@/access/adminOnly'
import { resolveAIModelAPIKey } from '@/lib/aiModelCredentials'

const processEndpoint: Endpoint = {
  path: '/:id/process',
  method: 'post',
  handler: async (req) => {
    if (!adminOnly({ req })) throw new APIError('Unauthorized', 401)
    const id = typeof req.routeParams?.id === 'string' ? req.routeParams.id : ''
    if (!id) throw new APIError('Missing processing run ID', 400)
    const run = await req.payload.findByID({ collection: 'video-processing-runs', id, depth: 0, overrideAccess: true, req })
    if (run.status === 'queued' || run.status === 'running') throw new APIError('This video is already processing', 409)
    if (run.status === 'completed') throw new APIError('This run is already complete. Create a new run to extract different frames.', 409)
    const settingsSnapshot = run.settingsSnapshot || {
      intervalSeconds: run.intervalSeconds,
      maxFrames: run.maxFrames,
      fontSize: run.fontSize,
    }
    await req.payload.update({ collection: 'video-processing-runs', id, data: { status: 'queued', settingsSnapshot, error: null, startedAt: null, completedAt: null, extractedFrames: 0 }, overrideAccess: true, req })
    const job = await req.payload.jobs.queue({ task: 'processVideo', input: { runID: id }, overrideAccess: true, req })
    await req.payload.update({ collection: 'video-processing-runs', id, data: { jobID: String(job.id) }, overrideAccess: true, req })
    return Response.json({ ok: true, jobID: job.id })
  },
}

const analyzeFramesEndpoint: Endpoint = {
  path: '/:id/analyze-frames',
  method: 'post',
  handler: async (req) => {
    if (!adminOnly({ req })) throw new APIError('Unauthorized', 401)
    const id = typeof req.routeParams?.id === 'string' ? req.routeParams.id : ''
    if (!id) throw new APIError('Missing processing run ID', 400)
    const run = await req.payload.findByID({ collection: 'video-processing-runs', id, depth: 0, overrideAccess: true, req })
    if (run.status !== 'completed') throw new APIError('Process the video before analyzing its frames.', 409)

    const frames = await req.payload.find({
      collection: 'video-frames',
      where: { processingRun: { equals: id } },
      limit: 10000,
      pagination: false,
      depth: 0,
      overrideAccess: true,
      req,
    })
    if (!frames.docs.length) throw new APIError('This run has no extracted frames to analyze.', 409)

    const models = await req.payload.find({
      collection: 'ai-models',
      where: { and: [{ enabled: { equals: true } }, { supportsVision: { equals: true } }] },
      limit: 100,
      pagination: false,
      overrideAccess: true,
      req,
    })
    const model = models.docs.find((item) => item.isDefault) || models.docs[0]
    if (!model) throw new APIError('Configure an enabled vision model first.', 400)
    try {
      resolveAIModelAPIKey(model.apiKeyEncrypted || model.apiKey, model.apiKeyEnvVar)
    } catch (error) {
      const reason = error instanceof Error ? error.message : 'No usable API key is configured.'
      throw new APIError(`Selected vision model "${model.name}" cannot authenticate: ${reason}`, 400)
    }

    const analyses = await req.payload.find({
      collection: 'frame-analyses',
      where: { frame: { in: frames.docs.map((frame) => String(frame.id)) } },
      limit: 10000,
      pagination: false,
      depth: 0,
      overrideAccess: true,
      req,
    })
    const analysesByFrame = new Map<string, typeof analyses.docs>()
    for (const analysis of analyses.docs) {
      const frameID = typeof analysis.frame === 'object' ? String(analysis.frame.id) : String(analysis.frame)
      analysesByFrame.set(frameID, [...(analysesByFrame.get(frameID) || []), analysis])
    }

    let queued = 0
    let skipped = 0
    for (const frame of frames.docs) {
      const existing = analysesByFrame.get(String(frame.id)) || []
      if (existing.some((analysis) => ['queued', 'running', 'completed'].includes(String(analysis.status)))) {
        skipped++
        continue
      }

      const failedAnalysis = existing.find((analysis) => analysis.status === 'failed')
      const analysis = failedAnalysis
        ? await req.payload.update({
            collection: 'frame-analyses',
            id: failedAnalysis.id,
            data: {
              model: String(model.id),
              prompt: model.defaultPrompt || 'Describe this video frame. Return a concise description and any visible text.',
              status: 'queued',
              error: null,
              response: null,
              structuredResult: null,
              modelIDSnapshot: model.modelID,
              baseURLSnapshot: model.baseURL,
            },
            overrideAccess: true,
            req,
          })
        : await req.payload.create({
            collection: 'frame-analyses',
            data: {
              name: `Analysis — ${frame.timestampLabel}`,
              frame: String(frame.id),
              model: String(model.id),
              prompt: model.defaultPrompt || 'Describe this video frame. Return a concise description and any visible text.',
              status: 'queued',
              modelIDSnapshot: model.modelID,
              baseURLSnapshot: model.baseURL,
            },
            overrideAccess: true,
            req,
          })
      const job = await req.payload.jobs.queue({ task: 'analyzeVideoFrame', input: { analysisID: String(analysis.id) }, overrideAccess: true, req })
      await req.payload.update({ collection: 'frame-analyses', id: analysis.id, data: { jobID: String(job.id) }, overrideAccess: true, req })
      queued++
    }

    return Response.json({ ok: true, queued, skipped, total: frames.docs.length })
  },
}

const createNarrationEndpoint: Endpoint = {
  path: '/:id/create-narration',
  method: 'post',
  handler: async (req) => {
    if (!adminOnly({ req })) throw new APIError('Unauthorized', 401)
    const runID = typeof req.routeParams?.id === 'string' ? req.routeParams.id : ''
    if (!runID) throw new APIError('Missing processing run ID', 400)
    const run = await req.payload.findByID({ collection: 'video-processing-runs', id: runID, depth: 0, overrideAccess: true, req })
    if (run.status !== 'completed') throw new APIError('Process the video before creating narration.', 409)
    const models = await req.payload.find({ collection: 'ai-models', where: { enabled: { equals: true } }, limit: 100, pagination: false, overrideAccess: true, req })
    const scriptModel = models.docs.find((model) => model.supportsText && model.isDefault) || models.docs.find((model) => model.supportsText)
    const speechModel = models.docs.find((model) => model.supportsSpeech && model.isDefault) || models.docs.find((model) => model.supportsSpeech)
    if (!scriptModel || !speechModel) throw new APIError('Configure enabled text and speech models in AI Models first.', 400)
    const narration = await req.payload.create({
      collection: 'video-narrations',
      data: {
        name: `${run.name} narration`,
        processingRun: runID,
        scriptModel: String(scriptModel.id),
        speechModel: String(speechModel.id),
        scriptPrompt: 'Create concise, natural narration based on the video frames and their analyses. Leave pauses between visual events. Return timed segments that fit within the video duration.',
        language: 'English',
        voice: speechModel.defaultVoice || 'alloy',
        speechInstructions: speechModel.defaultSpeechInstructions || '',
        sourceDurationSeconds: Number(run.durationSeconds || 0),
        status: 'draft',
        speechModelSupportsInstructionsSnapshot: Boolean(speechModel.supportsSpeechInstructions),
      },
      draft: false,
      overrideAccess: true,
      req,
    })
    return Response.json({ ok: true, narrationID: narration.id })
  },
}

export const VideoProcessingRuns: CollectionConfig = {
  slug: 'video-processing-runs',
  access: { admin: adminOnly, create: adminOnly, delete: adminOnly, read: adminOnly, update: adminOnly },
  admin: {
    group: 'Tools',
    useAsTitle: 'name',
    defaultColumns: ['name', 'sourceVideo', 'status', 'extractedFrames', 'createdAt'],
    components: { edit: { beforeDocumentControls: ['@/app/(payload)/components/VideoTools/ProcessVideoButton#ProcessVideoButton', '@/app/(payload)/components/VideoTools/AnalyzeFramesButton#AnalyzeFramesButton', '@/app/(payload)/components/VideoTools/CreateNarrationButton#CreateNarrationButton'] } },
  },
  endpoints: [processEndpoint, analyzeFramesEndpoint, createNarrationEndpoint],
  fields: [
    { name: 'name', type: 'text', required: true },
    { name: 'sourceVideo', type: 'relationship', relationTo: 'media', required: true, filterOptions: { mimeType: { contains: 'video/' } } },
    { name: 'intervalSeconds', type: 'number', defaultValue: 5, min: 0.25, max: 3600, required: true },
    { name: 'maxFrames', type: 'number', defaultValue: 500, min: 1, max: 5000, required: true },
    { name: 'fontSize', type: 'number', defaultValue: 28, min: 10, max: 120, required: true },
    { name: 'settingsSnapshot', type: 'json', admin: { readOnly: true } },
    { name: 'status', type: 'select', options: ['draft', 'queued', 'running', 'completed', 'failed'], defaultValue: 'draft', admin: { readOnly: true, position: 'sidebar' } },
    { name: 'jobID', type: 'text', admin: { readOnly: true, position: 'sidebar' } },
    { name: 'durationSeconds', type: 'number', admin: { readOnly: true } },
    { name: 'extractedFrames', type: 'number', defaultValue: 0, admin: { readOnly: true } },
    { name: 'startedAt', type: 'date', admin: { readOnly: true } },
    { name: 'completedAt', type: 'date', admin: { readOnly: true } },
    { name: 'error', type: 'textarea', admin: { readOnly: true } },
  ],
}
