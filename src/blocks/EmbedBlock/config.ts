import type { Block } from 'payload'

import { embedLayoutOptions } from '@/blocks/layoutOptions'
import { blockPresentationFields } from '@/fields/blockPresentationFields'

export const EmbedBlock: Block = {
  slug: 'embed',
  interfaceName: 'EmbedBlock',
  labels: {
    singular: 'Embed Block',
    plural: 'Embed Blocks',
  },
  fields: [
    {
      name: 'title',
      type: 'text',
    },
    {
      name: 'embedType',
      type: 'select',
      defaultValue: 'iframeUrl',
      options: [
        {
          label: 'Iframe URL',
          value: 'iframeUrl',
        },
        {
          label: 'Iframe Embed Code',
          value: 'iframeCode',
        },
        {
          label: 'Custom HTML + CSS',
          value: 'customHtml',
        },
      ],
      required: true,
    },
    {
      name: 'iframeUrl',
      type: 'text',
      label: 'Iframe URL',
      admin: {
        condition: (_, siblingData) => siblingData?.embedType === 'iframeUrl',
        description: 'Paste a trusted https:// embed URL.',
      },
      validate: (
        value: unknown,
        { siblingData }: { siblingData?: { embedType?: string | null } },
      ) => {
        if (siblingData?.embedType !== 'iframeUrl') return true
        if (!value) return 'Iframe URL is required'

        try {
          const parsed = new URL(String(value))

          return ['http:', 'https:'].includes(parsed.protocol)
            ? true
            : 'Enter a valid http(s) URL'
        } catch {
          return 'Enter a valid URL'
        }
      },
    },
    {
      name: 'iframeCode',
      type: 'code',
      admin: {
        language: 'html',
        condition: (_, siblingData) => siblingData?.embedType === 'iframeCode',
        description: 'Paste a full iframe embed snippet. Only the iframe tag is used.',
      },
      validate: (
        value: unknown,
        { siblingData }: { siblingData?: { embedType?: string | null } },
      ) => {
        if (siblingData?.embedType !== 'iframeCode') return true

        return value ? true : 'Iframe embed code is required'
      },
    },
    {
      name: 'html',
      type: 'code',
      admin: {
        language: 'html',
        condition: (_, siblingData) => siblingData?.embedType === 'customHtml',
        description: 'HTML rendered inside a sandboxed iframe.',
      },
      validate: (
        value: unknown,
        { siblingData }: { siblingData?: { embedType?: string | null } },
      ) => {
        if (siblingData?.embedType !== 'customHtml') return true

        return value ? true : 'Custom HTML is required'
      },
    },
    {
      name: 'css',
      type: 'code',
      admin: {
        language: 'css',
        condition: (_, siblingData) => siblingData?.embedType === 'customHtml',
        description: 'Optional CSS scoped to the custom HTML iframe.',
      },
    },
    {
      name: 'allowFullScreen',
      type: 'checkbox',
      defaultValue: true,
    },
    {
      name: 'allowTransparency',
      type: 'checkbox',
      defaultValue: true,
      admin: {
        description: 'Only applies to custom HTML + CSS embeds.',
      },
    },
    ...blockPresentationFields(embedLayoutOptions),
  ],
}
