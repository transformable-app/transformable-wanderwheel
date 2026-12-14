import type { CollectionConfig } from 'payload'
import { adminOnly } from '@/access/adminOnly'

export const FrameAnalyses: CollectionConfig = {
  slug: 'frame-analyses',
  access: { admin: adminOnly, create: adminOnly, delete: adminOnly, read: adminOnly, update: adminOnly },
  admin: { group: 'Tools', useAsTitle: 'name', defaultColumns: ['name', 'model', 'status', 'createdAt'] },
  fields: [
    { name: 'name', type: 'text', required: true },
    { name: 'frame', type: 'relationship', relationTo: 'video-frames', required: true, index: true },
    { name: 'model', type: 'relationship', relationTo: 'ai-models', required: true },
    { name: 'prompt', type: 'textarea', required: true },
    { name: 'status', type: 'select', options: ['queued', 'running', 'completed', 'failed'], defaultValue: 'queued', admin: { position: 'sidebar' } },
    { name: 'jobID', type: 'text', admin: { readOnly: true, position: 'sidebar' } },
    { name: 'response', type: 'textarea', admin: { readOnly: true } },
    { name: 'structuredResult', type: 'json', admin: { readOnly: true } },
    { name: 'modelIDSnapshot', type: 'text', admin: { readOnly: true } },
    { name: 'baseURLSnapshot', type: 'text', admin: { readOnly: true } },
    { name: 'completedAt', type: 'date', admin: { readOnly: true } },
    { name: 'error', type: 'textarea', admin: { readOnly: true } },
  ],
}
