import type { CollectionConfig } from 'payload'
import { adminOnly } from '@/access/adminOnly'

export const SeoOpportunities: CollectionConfig<'seo-opportunities'> = {
  slug: 'seo-opportunities',
  labels: { singular: 'SEO Opportunity', plural: 'SEO Opportunities' },
  access: { admin: ({ req }) => Boolean(adminOnly({ req })), create: adminOnly, delete: adminOnly, read: adminOnly, update: adminOnly },
  admin: {
    group: 'System',
    defaultColumns: ['severity', 'type', 'status', 'url', 'createdAt'],
    useAsTitle: 'url',
  },
  fields: [
    { name: 'run', type: 'relationship', relationTo: 'seo-report-runs', required: true, index: true },
    { name: 'url', type: 'text', required: true, index: true },
    { name: 'sourceDocument', type: 'relationship', relationTo: ['pages', 'posts'], index: true },
    { name: 'type', type: 'select', required: true, options: ['orphaned', 'metadata', 'canonical', 'schema', 'social', 'performance', 'freshness'], index: true },
    { name: 'severity', type: 'select', required: true, options: ['critical', 'warning', 'info'], index: true },
    { name: 'status', type: 'select', defaultValue: 'open', required: true, options: ['open', 'acknowledged', 'resolved'], index: true },
    { name: 'summary', type: 'text', required: true },
    { name: 'recommendation', type: 'textarea' },
    { name: 'fingerprint', type: 'text', required: true, index: true },
    { name: 'evidence', type: 'json' },
  ],
}
