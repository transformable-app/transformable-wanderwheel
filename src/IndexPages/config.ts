import type { Field, GlobalConfig } from 'payload'
import { pageLayoutBlocks } from '@/blocks/pageLayoutBlocks'

import { AccordionBlock } from '@/blocks/AccordionBlock/config'
import { Archive } from '@/blocks/ArchiveBlock/config'
import { CallToAction } from '@/blocks/CallToAction/config'
import { CardGridBlock } from '@/blocks/CardGridBlock/config'
import { CarouselBlock } from '@/blocks/CarouselBlock/config'
import { ColumnsBlock } from '@/blocks/ColumnsBlock/config'
import { Content } from '@/blocks/Content/config'
import { DittofeedTrackBlock } from '@/blocks/DittofeedTrackBlock/config'
import { EmbedBlock } from '@/blocks/EmbedBlock/config'
import { FAQBlock } from '@/blocks/FAQBlock/config'
import { FeaturesBlock } from '@/blocks/FeaturesBlock/config'
import { FormBlock } from '@/blocks/Form/config'
import { GalleryBlock } from '@/blocks/GalleryBlock/config'
import { LogosBlock } from '@/blocks/LogosBlock/config'
import { MediaBlock } from '@/blocks/MediaBlock/config'
import { PricingBlock } from '@/blocks/PricingBlock/config'
import { QuoteBlock } from '@/blocks/QuoteBlock/config'
import { StatsBlock } from '@/blocks/StatsBlock/config'
import { TabsBlock } from '@/blocks/TabsBlock/config'
import { TeamBlock } from '@/blocks/TeamBlock/config'
import { TestimonialsBlock } from '@/blocks/TestimonialsBlock/config'
import { TimelineBlock } from '@/blocks/TimelineBlock/config'
import { VideoBlock } from '@/blocks/VideoBlock/config'
import { VideosBlock } from '@/blocks/VideosBlock/config'
import {
  authenticatedAndNotContentManager,
  publicReadUnlessContentManager,
  userHasRestrictedManagerRole,
} from '@/access/contentManagerRestrictions'
import { linkGroup } from '@/fields/linkGroup'
import { revalidateIndexPages } from './hooks/revalidateIndexPages'

import {
  MetaDescriptionField,
  MetaImageField,
  MetaTitleField,
  OverviewField,
  PreviewField,
} from '@payloadcms/plugin-seo/fields'
import {
  FixedToolbarFeature,
  HeadingFeature,
  InlineToolbarFeature,
  lexicalEditor,
} from '@payloadcms/richtext-lexical'

const richTextEditor = lexicalEditor({
  features: ({ rootFeatures }) => [
    ...rootFeatures,
    HeadingFeature({ enabledHeadingSizes: ['h1', 'h2', 'h3', 'h4'] }),
    FixedToolbarFeature(),
    InlineToolbarFeature(),
  ],
})

const indexHeroSliderField = (name: string): Field => ({
  name,
  type: 'group',
  label: 'Hero Slider',
  admin: {
    description:
      'Used in place of the default title on index pages when at least one slide is configured.',
  },
  fields: [
    {
      name: 'slides',
      type: 'array',
      label: 'Slides',
      labels: { singular: 'Slide', plural: 'Slides' },
      minRows: 1,
      fields: [
        {
          name: 'richText',
          type: 'richText',
          editor: richTextEditor,
          label: 'Content',
        },
        linkGroup({
          overrides: { maxRows: 2 },
        }),
        {
          name: 'media',
          type: 'upload',
          relationTo: 'media',
          label: 'Background',
          required: true,
          admin: { description: 'Background image for this slide.' },
        },
        {
          name: 'logo',
          type: 'upload',
          relationTo: 'media',
          label: 'Logo',
          admin: { description: 'Logo shown on the right side of the slide.' },
        },
      ],
    },
    {
      name: 'showNavigation',
      type: 'checkbox',
      label: 'Show navigation arrows',
      defaultValue: true,
    },
    {
      name: 'autoPlay',
      type: 'checkbox',
      label: 'Auto-advance slides',
      defaultValue: true,
    },
    {
      name: 'autoplayDelay',
      type: 'number',
      label: 'Autoplay delay (ms)',
      defaultValue: 5000,
      admin: {
        condition: (_, siblingData) => siblingData?.autoPlay === true,
      },
      min: 2000,
      max: 15000,
    },
  ],
})

export const IndexPages: GlobalConfig = {
  slug: 'index-pages',
  admin: {
    hidden: ({ user }) => Boolean(user && userHasRestrictedManagerRole(user)),
  },
  access: {
    read: publicReadUnlessContentManager,
    update: authenticatedAndNotContentManager,
  },
  fields: [
    {
      type: 'tabs',
      tabs: [
        {
          label: 'Posts',
          fields: [
            {
              name: 'postsTitle',
              type: 'text',
              admin: {
                description: 'Page title displayed on the posts index page. Defaults to "Posts" if not set.',
              },
            },
            indexHeroSliderField('postsHero'),
            {
              name: 'postsHeaderImage',
              type: 'upload',
              relationTo: 'media',
              admin: {
                description: 'Header image displayed above the posts index page content.',
              },
            },
            {
              name: 'postsContent',
              type: 'richText',
              admin: {
                description: 'Content displayed above the posts list.',
              },
            },
            {
              name: 'postsBlocks',
              type: 'blocks',
              blocks: pageLayoutBlocks,
              admin: {
                description: 'Blocks displayed above the posts list.',
                initCollapsed: true,
              },
            },
            {
              name: 'postsMeta',
              label: 'SEO',
              type: 'group',
              fields: [
                OverviewField({
                  titlePath: 'postsMeta.title',
                  descriptionPath: 'postsMeta.description',
                  imagePath: 'postsMeta.image',
                }),
                MetaTitleField({
                  hasGenerateFn: true,
                }),
                MetaImageField({
                  relationTo: 'media',
                }),
                MetaDescriptionField({}),
                PreviewField({
                  hasGenerateFn: true,
                  titlePath: 'postsMeta.title',
                  descriptionPath: 'postsMeta.description',
                }),
              ],
            },
          ],
        },
      ],
    },
  ],
  hooks: {
    afterChange: [revalidateIndexPages],
  },
}
