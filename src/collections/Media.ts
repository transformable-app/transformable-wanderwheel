import { APIError, type CollectionConfig } from 'payload'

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
      const { user, file, method, routeParams } = args.req
      // Permission probes must return a boolean without throwing upload errors.
      const deny = (status: number, message: string) => {
        if (method === 'POST' && routeParams?.collection === 'media') {
          throw new APIError(message, status)
        }
        return false
      }
      if (!user) return deny(401, 'Sign in again to upload photos.')
      if (!userHasCustomerRole(user)) return authenticated(args)
      if (!file?.data?.length) return deny(400, 'No photo was received. Select the photo again.')

      // Verify the bytes independently of the client-provided filename and MIME type.
      try {
        const { format } = await sharp(file.data).metadata()
        if (['jpeg', 'png', 'webp', 'heif', 'gif', 'avif'].includes(format)) return true
      } catch {
        return deny(422, 'The server could not read this photo. Try a JPEG or PNG.')
      }
      return deny(415, 'Unsupported photo format. Try a JPEG or PNG.')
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
