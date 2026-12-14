import type { CollectionConfig } from 'payload'

import {
  adminAuthenticatedAndNotPostsManager,
  userHasPostsManagerRole,
} from '../../access/contentManagerRestrictions'
import { authenticated } from '../../access/authenticated'
import { pageReadAccess } from '../../access/pageReadAccess'
import { pageLayoutBlocks } from '../../blocks/pageLayoutBlocks'
import { AccordionBlock } from '../../blocks/AccordionBlock/config'
import { Archive } from '../../blocks/ArchiveBlock/config'
import { Banner } from '../../blocks/Banner/config'
import { businessProfileBlocks } from '../../blocks/BusinessProfileBlocks/config'
import { CallToAction } from '../../blocks/CallToAction/config'
import { CardGridBlock } from '../../blocks/CardGridBlock/config'
import { CarouselBlock } from '../../blocks/CarouselBlock/config'
import { Code } from '../../blocks/Code/config'
import { ColumnsBlock } from '../../blocks/ColumnsBlock/config'
import { Content } from '../../blocks/Content/config'
import { DittofeedTrackBlock } from '../../blocks/DittofeedTrackBlock/config'
import { EmbedBlock } from '../../blocks/EmbedBlock/config'
import { FAQBlock } from '../../blocks/FAQBlock/config'
import { FeaturesBlock } from '../../blocks/FeaturesBlock/config'
import { FormBlock } from '../../blocks/Form/config'
import { GalleryBlock } from '../../blocks/GalleryBlock/config'
import { HighlightsBlock } from '../../blocks/HighlightsBlock/config'
import { HeroSliderBlock as HeroSliderBlockConfig } from '../../blocks/HeroSliderBlock/config'
import { LogosBlock as LogosBlockConfig } from '../../blocks/LogosBlock/config'
import { MediaBlock } from '../../blocks/MediaBlock/config'
import { NumbersBlock as NumbersBlockConfig } from '../../blocks/NumbersBlock/config'
import { ProcessBlock as ProcessBlockConfig } from '../../blocks/ProcessBlock/config'
import { ReportingBlock } from '../../blocks/ReportingBlock/config'
import { PricingBlock } from '../../blocks/PricingBlock/config'
import { QuoteBlock } from '../../blocks/QuoteBlock/config'
import { StatsBlock } from '../../blocks/StatsBlock/config'
import { TabsBlock } from '../../blocks/TabsBlock/config'
import { TeamBlock } from '../../blocks/TeamBlock/config'
import { TestimonialsBlock } from '../../blocks/TestimonialsBlock/config'
import { TimelineBlock } from '../../blocks/TimelineBlock/config'
import { VideoBlock } from '../../blocks/VideoBlock/config'
import { VideosBlock } from '../../blocks/VideosBlock/config'
import { hero } from '@/heros/config'
import { slugField } from 'payload'
import { populatePublishedAt } from '../../hooks/populatePublishedAt'
import { generatePreviewPath } from '../../utilities/generatePreviewPath'
import {
  advancePageRevision,
  beginPageRevisionRead,
  handlePageRevisionError,
  sendPageRevision,
} from './hooks/pageRevision'
import { revalidateDelete, revalidatePage } from './hooks/revalidatePage'
import { validateSeoOnPublish } from '@/hooks/validateSeoOnPublish'
import { pageHistory, pageRevision } from './pageRevisionState'

import {
  MetaDescriptionField,
  MetaImageField,
  MetaTitleField,
  OverviewField,
  PreviewField,
} from '@payloadcms/plugin-seo/fields'

export const Pages: CollectionConfig<'pages'> = {
  slug: 'pages',
  access: {
    admin: adminAuthenticatedAndNotPostsManager,
    create: authenticated,
    delete: authenticated,
    read: pageReadAccess,
    update: authenticated,
  },
  // This config controls what's populated by default when a page is referenced
  // https://payloadcms.com/docs/queries/select#defaultpopulate-collection-config-property
  // Type safe if the collection slug generic is passed to `CollectionConfig` - `CollectionConfig<'pages'>
  defaultPopulate: {
    title: true,
    slug: true,
  },
  admin: {
    defaultColumns: ['title', 'slug', 'updatedAt'],
    hidden: ({ user }) => Boolean(user && userHasPostsManagerRole(user)),
    livePreview: {
      url: ({ data, req }) =>
        generatePreviewPath({
          slug: data?.slug,
          collection: 'pages',
          req,
        }),
    },
    preview: (data, { req }) =>
      generatePreviewPath({
        slug: data?.slug as string,
        collection: 'pages',
        req,
      }),
    useAsTitle: 'title',
  },
  fields: [
    {
      name: pageRevision,
      type: 'text',
      hidden: true,
      access: { create: () => false, read: () => false, update: () => false },
    },
    {
      name: pageHistory,
      type: 'text',
      hasMany: true,
      hidden: true,
      access: { create: () => false, read: () => false, update: () => false },
    },
    {
      name: 'title',
      type: 'text',
      required: true,
    },
    {
      type: 'tabs',
      tabs: [
        {
          fields: [hero],
          label: 'Hero',
        },
        {
          fields: [
            {
              name: 'layout',
              type: 'blocks',
              blocks: [...pageLayoutBlocks, ...businessProfileBlocks],
              required: true,
              admin: {
                initCollapsed: true,
              },
            },
          ],
          label: 'Content',
        },
        {
          name: 'meta',
          label: 'SEO',
          fields: [
            OverviewField({
              titlePath: 'meta.title',
              descriptionPath: 'meta.description',
              imagePath: 'meta.image',
            }),
            MetaTitleField({
              hasGenerateFn: true,
            }),
            MetaImageField({
              relationTo: 'media',
            }),

            MetaDescriptionField({}),
            PreviewField({
              // if the `generateUrl` function is configured
              hasGenerateFn: true,

              // field paths to match the target field for data
              titlePath: 'meta.title',
              descriptionPath: 'meta.description',
            }),
          ],
        },
      ],
    },
    {
      name: 'publishedAt',
      type: 'date',
      admin: {
        position: 'sidebar',
      },
    },
    slugField(),
    {
      name: 'roles',
      type: 'relationship',
      relationTo: 'roles',
      hasMany: true,
      admin: {
        position: 'sidebar',
        description: 'Leave empty for a public page. Otherwise, visitors need one of these roles.',
      },
    },
  ],
  hooks: {
    afterChange: [revalidatePage],
    afterError: [handlePageRevisionError],
    afterOperation: [sendPageRevision],
    beforeChange: [advancePageRevision, validateSeoOnPublish, populatePublishedAt],
    beforeOperation: [beginPageRevisionRead],
    afterDelete: [revalidateDelete],
  },
  versions: {
    drafts: {
      autosave: {
        interval: 100, // We set this interval for optimal live preview
      },
      schedulePublish: true,
    },
    maxPerDoc: 50,
  },
}
