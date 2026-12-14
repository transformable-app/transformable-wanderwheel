import type { Block } from 'payload'

type ValidatePDFArgs = {
  req?: {
    payload?: {
      findByID?: (args: {
        collection: 'media'
        depth?: number
        id: string | number
        overrideAccess?: boolean
      }) => Promise<unknown>
    }
  }
}

const isPDFMedia = (media: unknown) => {
  return (
    media &&
    typeof media === 'object' &&
    'mimeType' in media &&
    (media as { mimeType?: unknown }).mimeType === 'application/pdf'
  )
}

const validatePDFUpload = async (value: unknown, { req }: ValidatePDFArgs) => {
  if (!value) return 'PDF file is required.'
  if (isPDFMedia(value)) return true

  if ((typeof value === 'string' || typeof value === 'number') && req?.payload?.findByID) {
    const media = await req.payload.findByID({
      collection: 'media',
      depth: 0,
      id: value,
      overrideAccess: false,
    })

    return isPDFMedia(media) ? true : 'Selected media must be a PDF file.'
  }

  return 'Selected media must be a PDF file.'
}

export const PDFViewerBlock: Block = {
  slug: 'pdfViewer',
  interfaceName: 'PDFViewerBlock',
  fields: [
    {
      name: 'pdf',
      type: 'upload',
      relationTo: 'media',
      required: true,
      validate: validatePDFUpload,
      admin: {
        description: 'Select a PDF from the media library.',
      },
    },
    {
      name: 'title',
      type: 'text',
      label: 'Title',
    },
    {
      name: 'description',
      type: 'textarea',
      label: 'Description',
    },
    {
      name: 'height',
      type: 'select',
      label: 'Viewer Height',
      defaultValue: 'medium',
      options: [
        {
          label: 'Small',
          value: 'small',
        },
        {
          label: 'Medium',
          value: 'medium',
        },
        {
          label: 'Large',
          value: 'large',
        },
      ],
    },
    {
      name: 'width',
      type: 'select',
      label: 'Width',
      defaultValue: 'content',
      options: [
        {
          label: 'Content Width',
          value: 'content',
        },
        {
          label: 'Full Width',
          value: 'full',
        },
      ],
    },
    {
      name: 'showDownloadLink',
      type: 'checkbox',
      label: 'Show download link',
      defaultValue: true,
    },
  ],
  labels: {
    plural: 'PDF Viewers',
    singular: 'PDF Viewer',
  },
}
