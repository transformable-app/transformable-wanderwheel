import { mcpPlugin } from '@payloadcms/plugin-mcp'
import { userHasCustomerRole } from '@/access/contentManagerRestrictions'
import { mcpCollections } from './mcpCapabilities'

export const profileMCPPlugin = mcpPlugin({
  userCollection: 'users',
  collections: Object.fromEntries(mcpCollections.map((slug) => [slug, { enabled: true }])),
  overrideApiKeyCollection: (collection) => ({
    ...collection,
    admin: {
      ...collection.admin,
      group: 'System',
    },
    // Preserve the plugin's owner queries and immutable user relationship.
    access: {
      ...collection.access,
      admin: ({ req }) => req.user?.collection === 'users' && !userHasCustomerRole(req.user),
      create: ({ req }) => req.user?.collection === 'users' && !userHasCustomerRole(req.user),
    },
    // Copy existing keys only through Payload's access-checked, no-store reveal endpoint.
    auth: { disableLocalStrategy: true, useAPIKey: { reveal: true } },
    labels: { singular: 'MCP API Key', plural: 'MCP API Keys' },
  }),
})
