import type { CollectionConfig, Endpoint } from 'payload'
import { APIError } from 'payload'
import { adminOnly } from '@/access/adminOnly'
import { resolveAIModelAPIKey } from '@/lib/aiModelCredentials'

const analyzeEndpoint: Endpoint = {
  path: '/:id/analyze',
  method: 'post',
  handler: async (req) => {
    if (!adminOnly({ req })) throw new APIError('Unauthorized', 401)
    const id = typeof req.routeParams?.id === 'string' ? req.routeParams.id : ''
    if (!id) throw new APIError('Missing frame ID', 400)
    const frame = await req.payload.findByID({ collection: 'video-frames', id, depth: 0, overrideAccess: true, req })
    const models = await req.payload.find({ collection: 'ai-models', where: { and: [{ enabled: { equals: true } }, { supportsVision: { equals: true } }] }, limit: 100, pagination: false, overrideAccess: true, req })
    const model = models.docs.find((item) => item.isDefault) || models.docs[0]
    if (!model) throw new APIError('Configure an enabled vision model first', 400)
    try {
      resolveAIModelAPIKey(model.apiKeyEncrypted || model.apiKey, model.apiKeyEnvVar)
    } catch (error) {
      const reason = error instanceof Error ? error.message : 'No usable API key is configured.'
      throw new APIError(`Selected vision model "${model.name}" cannot authenticate: ${reason}`, 400)
    }
    const analysis = await req.payload.create({
      collection: 'frame-analyses',
      data: {
        name: `Analysis — ${frame.timestampLabel}`,
        frame: id,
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
    return Response.json({ ok: true, analysisID: analysis.id, jobID: job.id })
  },
}

export const VideoFrames: CollectionConfig = {
  slug: 'video-frames',
  access: { admin: adminOnly, create: adminOnly, delete: adminOnly, read: adminOnly, update: adminOnly },
  admin: {
    group: 'Tools',
    useAsTitle: 'name',
    defaultColumns: ['name', 'processingRun', 'timestampSeconds', 'media'],
    components: { edit: { beforeDocumentControls: ['@/app/(payload)/components/VideoTools/AnalyzeFrameButton#AnalyzeFrameButton'] } },
  },
  endpoints: [analyzeEndpoint],
  fields: [
    { name: 'name', type: 'text', required: true },
    { name: 'processingRun', type: 'relationship', relationTo: 'video-processing-runs', required: true, index: true },
    { name: 'media', type: 'relationship', relationTo: 'media', required: true },
    { name: 'frameIndex', type: 'number', required: true },
    { name: 'timestampSeconds', type: 'number', required: true, index: true },
    { name: 'timestampLabel', type: 'text', required: true },
  ],
}
