import type { CollectionConfig } from 'payload'

import { adminOnly } from '@/access/adminOnly'

export const ActivityLog: CollectionConfig = {
  slug: 'activity-log',
  access: {
    admin: ({ req }) => Boolean(adminOnly({ req })),
    create: () => false,
    delete: () => false,
    read: ({ req }) => Boolean(adminOnly({ req })),
    update: () => false,
  },
  admin: {
    defaultColumns: ['occurredAt', 'event', 'actorEmail', 'target', 'outcome', 'source'],
    group: 'System',
    useAsTitle: 'event',
  },
  fields: [
    { name: 'occurredAt', type: 'date', required: true, index: true },
    { name: 'event', type: 'text', required: true, index: true },
    { name: 'outcome', type: 'select', defaultValue: 'success', options: ['success', 'failure'], required: true, index: true },
    { name: 'source', type: 'select', defaultValue: 'payload', options: ['payload', 'admin', 'api', 'job', 'system'], required: true, index: true },
    { name: 'actor', type: 'relationship', relationTo: 'users', index: true },
    { name: 'actorEmail', type: 'email', admin: { readOnly: true }, index: true },
    { name: 'targetCollection', type: 'text', index: true },
    { name: 'targetId', type: 'text', index: true },
    { name: 'targetLabel', type: 'text' },
    { name: 'requestMethod', type: 'text' },
    { name: 'requestPath', type: 'text' },
    { name: 'ip', type: 'text', index: true },
    { name: 'userAgent', type: 'text' },
    { name: 'error', type: 'text' },
    { name: 'metadata', type: 'json' },
  ],
  timestamps: true,
}
