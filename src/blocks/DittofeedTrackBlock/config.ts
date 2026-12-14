import type { Block } from 'payload'

export const DittofeedTrackBlock: Block = {
  slug: 'dittofeedTrack',
  interfaceName: 'DittofeedTrackBlock',
  fields: [
    {
      name: 'enabled',
      type: 'checkbox',
      defaultValue: true,
      label: 'Enable tracking event',
    },
    {
      name: 'eventName',
      type: 'text',
      defaultValue: 'Viewed Content Block',
      required: true,
    },
    {
      name: 'fireOncePerSession',
      type: 'checkbox',
      defaultValue: true,
      label: 'Fire once per browser session',
    },
    {
      name: 'requireConsent',
      type: 'checkbox',
      label: 'Require local tracking consent flag',
    },
    {
      name: 'properties',
      type: 'array',
      admin: {
        description: 'Optional static properties sent with the event.',
        initCollapsed: true,
      },
      fields: [
        {
          name: 'key',
          type: 'text',
          required: true,
        },
        {
          name: 'value',
          type: 'text',
          required: true,
        },
      ],
      label: 'Properties',
    },
  ],
  graphQL: {
    singularName: 'DittofeedTrackBlock',
  },
  labels: {
    plural: 'Dittofeed Track Blocks',
    singular: 'Dittofeed Track Block',
  },
}
