import type { CollectionSlug, Payload, PayloadRequest } from 'payload'

import { contactForm as contactFormData } from './contact-form'
import { contact as contactPageData } from './contact-page'
import { home } from './home'
import { image1 } from './image-1'
import { image2 } from './image-2'
import { image3 } from './image-3'
import { imageHero1 } from './image-hero-1'
import { post1 } from './post-1'
import { post2 } from './post-2'
import { post3 } from './post-3'
import { styleguidePage } from './styleguide-page'

const collectionsToClear: CollectionSlug[] = [
  'pages',
  'posts',
  'media',
  'forms',
  'form-submissions',
  'search',
  'redirects',
]

const DEMO_AUTHOR_EMAILS = ['demo-author@payloadcms.com', 'demo-author@example.com'] as const

async function fetchFileByURL(url: string): Promise<{
  name: string
  data: Buffer
  mimetype: string
  size: number
}> {
  const res = await fetch(url, { credentials: 'include', method: 'GET' })

  if (!res.ok) {
    throw new Error(`Failed to fetch file from ${url}, status: ${res.status}`)
  }

  const data = await res.arrayBuffer()

  return {
    name: url.split('/').pop() || `file-${Date.now()}`,
    data: Buffer.from(data),
    mimetype: `image/${url.split('.').pop()}`,
    size: data.byteLength,
  }
}

async function ensureCustomerRole(payload: Payload, req: PayloadRequest): Promise<void> {
  const existing = await payload.find({
    collection: 'roles',
    depth: 0,
    limit: 1,
    overrideAccess: true,
    req,
    where: { name: { equals: 'Customer' } },
  })

  if (existing.docs[0]) return

  await payload.create({
    collection: 'roles',
    data: { name: 'Customer' },
    overrideAccess: true,
    req,
  })
}

// Next.js revalidation warnings while seeding without a full server are normal and can be ignored.
export const seed = async ({
  payload,
  req,
}: {
  payload: Payload
  req: PayloadRequest
}): Promise<void> => {
  payload.logger.info('Seeding database...')

  await ensureCustomerRole(payload, req)

  payload.logger.info('— Clearing globals (nav + media refs)...')

  await Promise.all([
    payload.updateGlobal({
      slug: 'admin-settings',
      data: { adminIcon: null, loginLogo: null },
      depth: 0,
      context: { disableRevalidate: true },
      req,
    }),
    payload.updateGlobal({
      slug: 'header',
      data: {
        appleTouchIcon: null,
        favicon: null,
        logo: null,
        navItems: [],
      },
      depth: 0,
      context: { disableRevalidate: true },
      req,
    }),
    payload.updateGlobal({
      slug: 'footer',
      data: {
        logo: null,
        navItems: [],
        socialIcons: [],
      },
      depth: 0,
      context: { disableRevalidate: true },
      req,
    }),
  ])

  payload.logger.info('— Clearing collections...')

  await Promise.all(
    collectionsToClear.map((collection) => payload.db.deleteMany({ collection, req, where: {} })),
  )

  await Promise.all(
    collectionsToClear
      .filter((collection) => Boolean(payload.collections[collection]?.config.versions))
      .map((collection) => payload.db.deleteVersions({ collection, req, where: {} })),
  )

  payload.logger.info('— Removing previous demo author users...')

  await payload.delete({
    collection: 'users',
    depth: 0,
    overrideAccess: true,
    req,
    where: {
      or: DEMO_AUTHOR_EMAILS.map((email) => ({ email: { equals: email } })),
    },
  })

  payload.logger.info('— Seeding media and demo author...')

  const [image1Buffer, image2Buffer, image3Buffer, hero1Buffer] = await Promise.all([
    fetchFileByURL(
      'https://raw.githubusercontent.com/payloadcms/payload/refs/heads/main/templates/website/src/endpoints/seed/image-post1.webp',
    ),
    fetchFileByURL(
      'https://raw.githubusercontent.com/payloadcms/payload/refs/heads/main/templates/website/src/endpoints/seed/image-post2.webp',
    ),
    fetchFileByURL(
      'https://raw.githubusercontent.com/payloadcms/payload/refs/heads/main/templates/website/src/endpoints/seed/image-post3.webp',
    ),
    fetchFileByURL(
      'https://raw.githubusercontent.com/payloadcms/payload/refs/heads/main/templates/website/src/endpoints/seed/image-hero1.webp',
    ),
  ])

  // Do not run these `create` calls in parallel: they share `req`, and Payload stores the
  // upload on `req.file` — concurrent creates race and trigger MissingFile ("No files were uploaded").
  const demoAuthor = await payload.create({
    collection: 'users',
    data: {
      email: DEMO_AUTHOR_EMAILS[0],
      name: 'Demo Author',
      password: 'password',
    },
    req,
  })

  const image1Doc = await payload.create({
    collection: 'media',
    data: image1,
    file: image1Buffer,
    req,
  })

  const image2Doc = await payload.create({
    collection: 'media',
    data: image2,
    file: image2Buffer,
    req,
  })

  const image3Doc = await payload.create({
    collection: 'media',
    data: image3,
    file: image3Buffer,
    req,
  })

  const imageHomeDoc = await payload.create({
    collection: 'media',
    data: imageHero1,
    file: hero1Buffer,
    req,
  })

  payload.logger.info('— Seeding posts...')

  const post1Doc = await payload.create({
    collection: 'posts',
    context: { disableRevalidate: true },
    data: post1({ author: demoAuthor, blockImage: image2Doc, heroImage: image1Doc }),
    depth: 0,
    req,
  })

  const post2Doc = await payload.create({
    collection: 'posts',
    context: { disableRevalidate: true },
    data: post2({ author: demoAuthor, blockImage: image3Doc, heroImage: image2Doc }),
    depth: 0,
    req,
  })

  const post3Doc = await payload.create({
    collection: 'posts',
    context: { disableRevalidate: true },
    data: post3({ author: demoAuthor, blockImage: image1Doc, heroImage: image3Doc }),
    depth: 0,
    req,
  })

  await payload.update({
    id: post1Doc.id,
    collection: 'posts',
    data: { relatedPosts: [post2Doc.id, post3Doc.id] },
    req,
  })
  await payload.update({
    id: post2Doc.id,
    collection: 'posts',
    data: { relatedPosts: [post1Doc.id, post3Doc.id] },
    req,
  })
  await payload.update({
    id: post3Doc.id,
    collection: 'posts',
    data: { relatedPosts: [post1Doc.id, post2Doc.id] },
    req,
  })

  payload.logger.info('— Seeding contact form and pages...')

  const contactForm = await payload.create({
    collection: 'forms',
    data: contactFormData,
    depth: 0,
    req,
  })

  const contactPage = await payload.create({
    collection: 'pages',
    context: { disableRevalidate: true },
    data: contactPageData({ contactForm }),
    depth: 0,
    req,
  })

  await payload.create({
    collection: 'pages',
    context: { disableRevalidate: true },
    data: home({ heroImage: imageHomeDoc, metaImage: image2Doc }),
    depth: 0,
    req,
  })

  await payload.create({
    collection: 'pages',
    context: { disableRevalidate: true },
    data: styleguidePage({
      contactForm,
      heroSliderMedia: imageHomeDoc,
      media1: image1Doc,
      media2: image2Doc,
      media3: image3Doc,
      metaImage: image2Doc,
    }),
    depth: 0,
    req,
  })

  payload.logger.info('— Seeding globals (nav)...')

  await Promise.all([
    payload.updateGlobal({
      slug: 'header',
      context: { disableRevalidate: true },
      data: {
        navItems: [
          {
            link: {
              type: 'custom',
              label: 'Posts',
              url: '/posts',
            },
          },
          {
            link: {
              type: 'custom',
              label: 'Style guide',
              url: '/styleguide',
            },
          },
          {
            link: {
              type: 'reference',
              label: 'Contact',
              reference: {
                relationTo: 'pages',
                value: contactPage.id,
              },
            },
          },
        ],
      },
      req,
    }),
    payload.updateGlobal({
      slug: 'footer',
      context: { disableRevalidate: true },
      data: {
        navItems: [
          {
            link: {
              type: 'custom',
              label: 'Admin',
              url: '/admin',
            },
          },
          {
            link: {
              type: 'custom',
              label: 'Posts',
              url: '/posts',
            },
          },
          {
            link: {
              type: 'custom',
              label: 'Style guide',
              newTab: false,
              url: '/styleguide',
            },
          },
        ],
      },
      req,
    }),
  ])

  payload.logger.info('Seeded database successfully!')
}
