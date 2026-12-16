import type { GlobalConfig } from 'payload'

import { adminOnly } from '@/access/adminOnly'
import { checkRole } from '@/access/utilities'

export const JellyfinSettings: GlobalConfig = {
  slug: 'jellyfin-settings',
  label: 'Jellyfin Settings',
  admin: {
    description: 'Configure self-hosted Jellyfin servers and API keys for Finamp / CarPlay Trip Soundtrack.',
    group: 'System',
    hidden: ({ user }) => !checkRole(['Admin'], user),
  },
  access: {
    read: adminOnly,
    update: adminOnly,
  },
  fields: [
    {
      name: 'enabled',
      type: 'checkbox',
      defaultValue: false,
      label: 'Enable Jellyfin Now Playing',
      admin: {
        description:
          'When enabled, Wanderwheel queries configured Jellyfin servers for active Finamp playback during stop check-ins and ride logging.',
      },
    },
    {
      name: 'servers',
      type: 'array',
      label: 'Jellyfin Servers',
      admin: {
        description: 'Add one or more Jellyfin servers. API keys are stored server-side and never sent to mobile clients.',
      },
      fields: [
        {
          name: 'label',
          type: 'text',
          required: true,
          admin: {
            description: 'Friendly name, e.g. "Home Jellyfin" or "Van NAS".',
          },
        },
        {
          name: 'baseUrl',
          type: 'text',
          required: true,
          admin: {
            description: 'Base URL of the Jellyfin server, e.g. https://jellyfin.example.com',
          },
        },
        {
          name: 'apiKey',
          type: 'text',
          required: true,
          admin: {
            description: 'Jellyfin API key (Dashboard -> API Keys). Kept private on the server.',
          },
        },
        {
          name: 'jellyfinUserId',
          type: 'text',
          admin: {
            description: 'Optional Jellyfin User ID to filter sessions to a specific user.',
          },
        },
        {
          name: 'clientFilter',
          type: 'text',
          defaultValue: 'Finamp',
          admin: {
            description:
              'Comma-separated client names to match (e.g. "Finamp"). Leave blank to match any active audio session.',
          },
        },
      ],
    },
  ],
}
