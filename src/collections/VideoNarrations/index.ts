import type { CollectionConfig, Endpoint } from 'payload'
import { APIError } from 'payload'
import { adminOnly } from '@/access/adminOnly'

const generateScriptEndpoint: Endpoint = {
  path: '/:id/generate-script',
  method: 'post',
  handler: async (req) => {
    if (!adminOnly({ req })) throw new APIError('Unauthorized', 401)
    const id = String(req.routeParams?.id || '')
    const narration = await req.payload.findByID({ collection: 'video-narrations', id, depth: 0, overrideAccess: true, req })
    if (Array.isArray(narration.segments) && narration.segments.length) throw new APIError('This narration already has segments. Create a new narration to generate a different script.', 409)
    const script = typeof narration.scriptModel === 'object' ? narration.scriptModel : await req.payload.findByID({ collection: 'ai-models', id: String(narration.scriptModel), depth: 0, overrideAccess: true, req })
    if (!script.enabled || !script.supportsText) throw new APIError('Select an enabled text model.', 400)
    const snapshot = {
      scriptModelIDSnapshot: script.modelID,
      scriptBaseURLSnapshot: script.baseURL,
      scriptEndpointPathSnapshot: script.endpointPath || '/chat/completions',
      scriptModelSupportsStructuredOutputSnapshot: Boolean(script.supportsStructuredOutput),
    }
    await req.payload.update({ collection: 'video-narrations', id, data: snapshot, overrideAccess: true, req })
    await req.payload.update({ collection: 'video-narrations', id, data: { status: 'script-queued', error: null }, overrideAccess: true, req })
    const job = await req.payload.jobs.queue({ task: 'generateNarrationScript', input: { narrationID: id }, overrideAccess: true, req })
    await req.payload.update({ collection: 'video-narrations', id, data: { jobID: String(job.id) }, overrideAccess: true, req })
    return Response.json({ ok: true, jobID: job.id })
  },
}

const generateAudioEndpoint: Endpoint = {
  path: '/:id/generate-audio',
  method: 'post',
  handler: async (req) => {
    if (!adminOnly({ req })) throw new APIError('Unauthorized', 401)
    const id = String(req.routeParams?.id || '')
    const narration = await req.payload.findByID({ collection: 'video-narrations', id, depth: 1, overrideAccess: true, req })
    if (!['script-review', 'audio-review', 'completed', 'failed'].includes(narration.status || '')) throw new APIError('Review the script before generating its audio.', 409)
    const speech = typeof narration.speechModel === 'object' ? narration.speechModel : await req.payload.findByID({ collection: 'ai-models', id: String(narration.speechModel), depth: 0, overrideAccess: true, req })
    if (!speech.enabled || !speech.supportsSpeech) throw new APIError('Select an enabled speech model.', 400)
    const snapshot = {
      speechModelIDSnapshot: speech.modelID,
      speechBaseURLSnapshot: speech.baseURL,
      speechEndpointPathSnapshot: speech.endpointPath || '/audio/speech',
      speechModelSupportsInstructionsSnapshot: Boolean(speech.supportsSpeechInstructions),
    }
    await req.payload.update({ collection: 'video-narrations', id, data: { ...snapshot, status: 'audio-queued', assembledAudio: null, renderedVideo: null, error: null }, overrideAccess: true, req })
    const job = await req.payload.jobs.queue({ task: 'generateNarrationAudio', input: { narrationID: id }, overrideAccess: true, req })
    await req.payload.update({ collection: 'video-narrations', id, data: { jobID: String(job.id) }, overrideAccess: true, req })
    return Response.json({ ok: true, jobID: job.id })
  },
}

const assembleEndpoint: Endpoint = {
  path: '/:id/assemble-audio',
  method: 'post',
  handler: async (req) => {
    if (!adminOnly({ req })) throw new APIError('Unauthorized', 401)
    const id = String(req.routeParams?.id || '')
    const narration = await req.payload.findByID({ collection: 'video-narrations', id, depth: 1, overrideAccess: true, req })
    if (!['audio-review', 'completed'].includes(narration.status || '')) throw new APIError('Generate and review the segment audio before assembling narration.', 409)
    const segments = Array.isArray(narration.segments) ? narration.segments as any[] : []
    if (!segments.length || segments.some((segment) => segment.status !== 'ready' || segment.timingStatus !== 'fits' || !segment.generatedAudio)) {
      throw new APIError('Generate audio for every segment and resolve timing issues before assembling narration.', 409)
    }
    await req.payload.update({ collection: 'video-narrations', id, data: { status: 'assembling', renderedVideo: null, error: null }, overrideAccess: true, req })
    const job = await req.payload.jobs.queue({ task: 'assembleNarrationAudio', input: { narrationID: id }, overrideAccess: true, req })
    await req.payload.update({ collection: 'video-narrations', id, data: { jobID: String(job.id) }, overrideAccess: true, req })
    return Response.json({ ok: true, jobID: job.id })
  },
}

const renderVideoEndpoint: Endpoint = {
  path: '/:id/render-video',
  method: 'post',
  handler: async (req) => {
    if (!adminOnly({ req })) throw new APIError('Unauthorized', 401)
    const id = String(req.routeParams?.id || '')
    const narration = await req.payload.findByID({ collection: 'video-narrations', id, depth: 0, overrideAccess: true, req })
    if (!narration.assembledAudio) throw new APIError('Assemble the narration audio before rendering a video.', 409)
    await req.payload.update({ collection: 'video-narrations', id, data: { status: 'rendering', error: null }, overrideAccess: true, req })
    const job = await req.payload.jobs.queue({ task: 'renderNarratedVideo', input: { narrationID: id }, overrideAccess: true, req })
    await req.payload.update({ collection: 'video-narrations', id, data: { jobID: String(job.id) }, overrideAccess: true, req })
    return Response.json({ ok: true, jobID: job.id })
  },
}

export const VideoNarrations: CollectionConfig = {
  slug: 'video-narrations',
  access: { admin: adminOnly, create: adminOnly, delete: adminOnly, read: adminOnly, update: adminOnly },
  admin: {
    group: 'Tools',
    useAsTitle: 'name',
    defaultColumns: ['name', 'status', 'sourceDurationSeconds', 'assembledAudio', 'updatedAt'],
    components: { edit: { beforeDocumentControls: ['@/app/(payload)/components/VideoTools/NarrationControls#NarrationControls'] } },
  },
  endpoints: [generateScriptEndpoint, generateAudioEndpoint, assembleEndpoint, renderVideoEndpoint],
  hooks: {
    beforeChange: [({ data, originalDoc }) => {
      if (!data || !Array.isArray(data.segments)) return data
      const originalRows = (originalDoc?.segments || []) as any[]
      const originalSegments = new Map(originalRows.map((segment) => [String(segment.id), segment]))
      const editedSegmentIDs = new Set<string>()
      const hasOrderEdits = data.segments.some((segment: any, index: number) => String(segment.id) !== String(originalRows[index]?.id))
      const segments = (data.segments as any[]).map((segment, index) => {
        const original = originalSegments.get(String(segment.id))
        const hasContentEdits = Boolean(original && ['text', 'startSeconds', 'endSeconds'].some((field) => segment[field] !== original[field]))
        if (hasContentEdits || hasOrderEdits) editedSegmentIDs.add(String(segment.id))
        return {
          ...segment,
          sequence: index + 1,
          availableDurationSeconds: Math.max(0, Number(segment.endSeconds) - Number(segment.startSeconds)),
          ...(hasContentEdits || hasOrderEdits ? { status: 'draft', timingStatus: 'pending', generatedAudio: null, spokenDurationSeconds: null, silenceAfterSeconds: 0, error: null } : {}),
        }
      })
      const hasEdits = editedSegmentIDs.size > 0
      return {
        ...data,
        segments,
        ...(hasEdits ? { status: 'script-review', assembledAudio: null, renderedVideo: null } : {}),
      }
    }],
  },
  fields: [
    { name: 'name', type: 'text', required: true },
    { name: 'processingRun', type: 'relationship', relationTo: 'video-processing-runs', required: true },
    { name: 'scriptModel', type: 'relationship', relationTo: 'ai-models', required: true },
    { name: 'speechModel', type: 'relationship', relationTo: 'ai-models', required: true },
    { name: 'scriptPrompt', type: 'textarea', required: true },
    { name: 'language', type: 'text', defaultValue: 'English', required: true },
    { name: 'voice', type: 'text', defaultValue: 'alloy', required: true },
    { name: 'speechInstructions', type: 'textarea' },
    { name: 'sourceDurationSeconds', type: 'number', required: true, admin: { readOnly: true } },
    { name: 'scriptModelIDSnapshot', type: 'text', admin: { readOnly: true } },
    { name: 'scriptBaseURLSnapshot', type: 'text', admin: { readOnly: true } },
    { name: 'scriptEndpointPathSnapshot', type: 'text', admin: { readOnly: true } },
    { name: 'speechModelIDSnapshot', type: 'text', admin: { readOnly: true } },
    { name: 'speechBaseURLSnapshot', type: 'text', admin: { readOnly: true } },
    { name: 'speechEndpointPathSnapshot', type: 'text', admin: { readOnly: true } },
    { name: 'scriptModelSupportsStructuredOutputSnapshot', type: 'checkbox', admin: { readOnly: true } },
    { name: 'speechModelSupportsInstructionsSnapshot', type: 'checkbox', admin: { readOnly: true } },
    { name: 'status', type: 'select', options: ['draft', 'script-queued', 'script-generating', 'script-review', 'audio-queued', 'audio-generating', 'audio-review', 'assembling', 'completed', 'rendering', 'failed'], defaultValue: 'draft', admin: { position: 'sidebar', readOnly: true } },
    { name: 'jobID', type: 'text', admin: { position: 'sidebar', readOnly: true } },
    { name: 'generatedScript', type: 'json', admin: { readOnly: true } },
    {
      name: 'segments',
      type: 'array',
      label: 'Narration Segments',
      admin: { initCollapsed: true, description: 'Edit segment text and frame-based timing. Drag or move rows to change script order.' },
      fields: [
        { name: 'name', type: 'text', required: true, admin: { readOnly: true } },
        { name: 'sequence', type: 'number', required: true, admin: { readOnly: true } },
        { name: 'startSeconds', type: 'number', required: true, min: 0 },
        { name: 'endSeconds', type: 'number', required: true, min: 0 },
        { name: 'availableDurationSeconds', type: 'number', admin: { readOnly: true } },
        { name: 'text', type: 'textarea', required: true },
        { name: 'timingEstimate', type: 'ui', admin: { components: { Field: '@/app/(payload)/components/VideoTools/SegmentTimingEstimate#SegmentTimingEstimate' } } },
        { name: 'status', type: 'select', options: ['draft', 'generating', 'ready', 'needs-review', 'failed'], defaultValue: 'draft', admin: { readOnly: true } },
        { name: 'timingStatus', type: 'select', options: ['pending', 'fits', 'too-long', 'needs-review'], defaultValue: 'pending', admin: { readOnly: true } },
        { name: 'generatedAudio', type: 'relationship', relationTo: 'media', admin: { readOnly: true } },
        { name: 'spokenDurationSeconds', type: 'number', admin: { readOnly: true } },
        { name: 'silenceBeforeSeconds', type: 'number', admin: { readOnly: true } },
        { name: 'silenceAfterSeconds', type: 'number', admin: { readOnly: true } },
        { name: 'speechModelIDSnapshot', type: 'text', admin: { readOnly: true } },
        { name: 'voiceSnapshot', type: 'text', admin: { readOnly: true } },
        { name: 'instructionsSnapshot', type: 'textarea', admin: { readOnly: true } },
        { name: 'error', type: 'textarea', admin: { readOnly: true } },
      ],
    },
    { name: 'assembledAudio', type: 'relationship', relationTo: 'media', admin: { readOnly: true } },
    { name: 'renderedVideo', type: 'relationship', relationTo: 'media', admin: { readOnly: true } },
    { name: 'audioMixMode', type: 'select', options: [{ label: 'Replace original audio', value: 'replace' }, { label: 'Mix with original audio', value: 'mix' }], defaultValue: 'replace' },
    { name: 'originalAudioVolume', type: 'number', defaultValue: 0.25, min: 0, max: 2 },
    { name: 'narrationVolume', type: 'number', defaultValue: 1, min: 0, max: 2 },
    { name: 'startedAt', type: 'date', admin: { readOnly: true } },
    { name: 'completedAt', type: 'date', admin: { readOnly: true } },
    { name: 'error', type: 'textarea', admin: { readOnly: true } },
  ],
}
