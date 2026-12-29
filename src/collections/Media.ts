import type { CollectionConfig } from 'payload'

import {
  FixedToolbarFeature,
  InlineToolbarFeature,
  lexicalEditor,
} from '@payloadcms/richtext-lexical'

import sharp from 'sharp'

import { anyone } from '../access/anyone'
import { authenticated } from '../access/authenticated'
import {
  adminAuthenticatedAndNotPostsManager,
  userHasCustomerRole,
  userHasPostsManagerRole,
} from '../access/contentManagerRestrictions'
import { getMediaStaticDir } from '../utilities/mediaStorage'

export const Media: CollectionConfig = {
  slug: 'media',
  folders: true,
  admin: {
    hidden: ({ user }) => Boolean(user && userHasPostsManagerRole(user)),
  },
  access: {
    admin: adminAuthenticatedAndNotPostsManager,
    create: async (args) => {
      const { user, file } = args.req
      if (!userHasCustomerRole(user)) return authenticated(args)

      // Journal photos use the same public media endpoint as CMS uploads.
      // Verify the bytes because the client controls the MIME type and filename.
      if (!file?.data?.length) return false
      try {
        const { format } = await sharp(file.data).metadata()
        return ['jpeg', 'png', 'webp', 'heif', 'gif', 'avif'].includes(format)
      } catch {
        return false
      }
    },
    delete: authenticated,
    read: anyone,
    update: authenticated,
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
