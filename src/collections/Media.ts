import { APIError, type CollectionConfig } from 'payload'

import {
  FixedToolbarFeature,
  InlineToolbarFeature,
  lexicalEditor,
} from '@payloadcms/richtext-lexical'

import { anyone } from '../access/anyone'
import { authenticated } from '../access/authenticated'
import {
  adminAuthenticatedAndNotPostsManager,
  userHasCustomerRole,
  userHasPostsManagerRole,
} from '../access/contentManagerRestrictions'
import { MEDIA_UPGRADE_MESSAGE } from '@/lib/wanderwheel/mediaLimits'
import {
  customerCanUpload,
  customerMediaUploadEndpoint,
  isPreparedCustomerUpload,
  prepareCustomerMedia,
  recordMediaDetails,
} from '../endpoints/customerMediaUpload'
import { getMediaStaticDir } from '../utilities/mediaStorage'
import { checkCustomerUpload } from '../utilities/mediaUploadValidation'

const serverOwned = { create: () => false, update: () => false }
const internal = { ...serverOwned, read: () => false }

export const Media: CollectionConfig = {
  slug: 'media',
  folders: true,
  endpoints: [customerMediaUploadEndpoint],
  admin: {
    hidden: ({ user }) => Boolean(user && userHasPostsManagerRole(user)),
  },
  access: {
    admin: adminAuthenticatedAndNotPostsManager,
    create: async (args) => {
      const { user, file, method, routeParams } = args.req
      // Permission probes must return a boolean without throwing upload errors.
      const deny = (status: number, message: string) => {
        if (method === 'POST' && routeParams?.collection === 'media') {
          throw new APIError(message, status)
        }
        return false
      }
      if (!user) return deny(401, 'Sign in again to upload media.')
      if (!userHasCustomerRole(user)) return authenticated(args)

      if (!(await customerCanUpload(args.req))) return deny(402, MEDIA_UPGRADE_MESSAGE)
      if (!file?.data?.length) {
        return deny(400, 'No media was received. Select a photo or video again.')
      }
      if (isPreparedCustomerUpload(file)) return true
      const check = await checkCustomerUpload(file.data)
      return check.ok ? true : deny(check.status, check.message)
    },
    delete: authenticated,
    read: anyone,
    update: authenticated,
  },
  hooks: {
    beforeOperation: [prepareCustomerMedia],
    beforeChange: [recordMediaDetails],
  },
  fields: [
    {
      name: 'alt',
      type: 'text',
      //required: true,
    },
    {
      name: 'caption',
      type: 'richText',
      editor: lexicalEditor({
        features: ({ rootFeatures }) => {
          return [...rootFeatures, FixedToolbarFeature(), InlineToolbarFeature()]
        },
      }),
    },
    {
      name: 'mediaKind',
      type: 'select',
      access: serverOwned,
      options: [
        { label: 'Image', value: 'image' },
        { label: 'Video', value: 'video' },
      ],
      admin: {
        position: 'sidebar',
        readOnly: true,
      },
    },
    {
      name: 'durationSeconds',
      type: 'number',
      access: serverOwned,
      admin: {
        position: 'sidebar',
        readOnly: true,
        condition: (data) => data?.mediaKind === 'video',
      },
    },
    {
      name: 'processingStatus',
      type: 'select',
      access: serverOwned,
      index: true,
      options: ['pending', 'processing', 'ready', 'failed'],
      admin: {
        position: 'sidebar',
        readOnly: true,
        condition: (data) => Boolean(data?.processingStatus),
      },
    },
    {
      name: 'processingError',
      type: 'text',
      access: serverOwned,
      admin: {
        position: 'sidebar',
        readOnly: true,
        condition: (data) => Boolean(data?.processingError),
      },
    },
    { name: 'processingAttempts', type: 'number', access: internal, admin: { hidden: true } },
    { name: 'processingClaim', type: 'text', access: internal, admin: { hidden: true } },
    { name: 'processingStartedAt', type: 'date', access: internal, admin: { hidden: true } },
    { name: 'processingRetryAt', type: 'date', access: internal, admin: { hidden: true } },
    {
      name: 'uploadedBy',
      type: 'relationship',
      relationTo: 'users',
      access: {
        ...serverOwned,
        // Media is publicly readable; keep uploader IDs out of public responses.
        read: ({ req }) => Boolean(req.user) && !userHasCustomerRole(req.user),
      },
      admin: {
        position: 'sidebar',
        readOnly: true,
      },
      index: true,
    },
    {
      name: 'sourceUrl',
      type: 'text',
      admin: {
        description: 'Original remote URL used when this media item was imported.',
        position: 'sidebar',
      },
      index: true,
    },
  ],
  upload: {
    // Upload to the public/media directory in Next.js making them publicly accessible even outside of Payload
    staticDir: getMediaStaticDir(),
    adminThumbnail: 'thumbnail',
    focalPoint: true,
    imageSizes: [
      {
        name: 'thumbnail',
        width: 300,
      },
      {
        name: 'square',
        width: 500,
        height: 500,
      },
      {
        name: 'small',
        width: 600,
      },
      {
        name: 'medium',
        width: 900,
      },
      {
        name: 'large',
        width: 1400,
      },
      {
        name: 'xlarge',
        width: 1920,
      },
      {
        name: 'og',
        width: 1200,
        height: 630,
        crop: 'center',
      },
    ],
  },
}
