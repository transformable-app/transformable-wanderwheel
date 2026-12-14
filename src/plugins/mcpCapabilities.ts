// Shared by the official MCP plugin registration and the profile controls.
export const mcpCollections = ['pages', 'media'] as const
export const mcpOperations = ['find', 'create', 'update', 'delete'] as const
export type MCPOperation = (typeof mcpOperations)[number]
export type MCPCapabilities = Record<(typeof mcpCollections)[number], Record<MCPOperation, boolean>>

export const emptyMCPCapabilities = (): MCPCapabilities => ({
  pages: { find: false, create: false, update: false, delete: false },
  media: { find: false, create: false, update: false, delete: false },
})
