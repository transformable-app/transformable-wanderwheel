import type { Block, Field } from 'payload'

import { businessInfoContentFields } from './businessInfoFields'
import {
  businessHoursLayoutOptions,
  businessInfoLayoutOptions,
  businessMapLayoutOptions,
  businessPhotosLayoutOptions,
  businessPopularTimesLayoutOptions,
  businessQALayoutOptions,
  businessReviewsLayoutOptions,
  businessServicesLayoutOptions,
} from './layoutOptions'
import { blockPresentationFields } from '@/fields/blockPresentationFields'
import type { BlockLayoutOptions } from '@/fields/blockLayout'
import { defaultLexical } from '@/fields/defaultLexical'

const syncFields: Field[] = [
  {
    name: 'profile',
    type: 'relationship',
    relationTo: 'business-profiles',
    required: true,
  },
  {
    name: 'lastSyncedAt',
    type: 'date',
    admin: {
      date: {
        pickerAppearance: 'dayAndTime',
      },
      readOnly: true,
    },
  },
]

const itemFields: Field[] = [
  {
    name: 'label',
    type: 'text',
    required: true,
  },
  {
    name: 'value',
    type: 'text',
  },
  {
    name: 'description',
    type: 'textarea',
  },
  {
    name: 'url',
    type: 'text',
  },
  {
    name: 'image',
    type: 'upload',
    relationTo: 'media',
  },
  {
    name: 'imageUrl',
    type: 'text',
    admin: {
      readOnly: true,
    },
  },
]

const reviewItemFields: Field[] = [
  ...itemFields.slice(0, 3),
  {
    name: 'show',
    type: 'checkbox',
    label: 'Show on page',
    defaultValue: true,
  },
  ...itemFields.slice(3),
  {
    name: 'reviewKey',
    type: 'text',
    admin: {
      hidden: true,
      readOnly: true,
    },
  },
]

/** Menus, services, amenities: show toggles + stable keys for sync merge */
const serviceItemFields: Field[] = [
  ...itemFields.slice(0, 3),
  {
    name: 'show',
    type: 'checkbox',
    label: 'Show on page',
    defaultValue: true,
  },
  ...itemFields.slice(3),
  {
    name: 'serviceTab',
    type: 'select',
    options: [
      { label: 'Menu', value: 'menu' },
      { label: 'Service', value: 'service' },
      { label: 'Amenity', value: 'amenity' },
    ],
    admin: {
      hidden: true,
      readOnly: true,
    },
  },
  {
    name: 'serviceItemKey',
    type: 'text',
    admin: {
      hidden: true,
      readOnly: true,
    },
  },
]

const photoItemFields: Field[] = [
  ...itemFields.slice(0, 3),
  {
    name: 'show',
    type: 'checkbox',
    label: 'Show on page',
    defaultValue: true,
  },
  ...itemFields.slice(3),
  {
    name: 'photoKey',
    type: 'text',
    admin: {
      hidden: true,
      readOnly: true,
    },
  },
]

const summaryRichTextField: Field = {
  name: 'summary',
  type: 'richText',
  editor: defaultLexical,
  label: 'Summary',
  admin: {
    description: 'Optional introduction below the heading. Leave empty to hide.',
  },
}

const presentationFields = (layoutOptions: BlockLayoutOptions): Field[] =>
  blockPresentationFields(layoutOptions)

const createBusinessProfileBlock = ({
  interfaceName,
  label,
  layoutOptions,
  slug,
}: {
  interfaceName: string
  label: string
  layoutOptions: BlockLayoutOptions
  slug:
    | 'businessHours'
    | 'businessMap'
    | 'businessPopularTimes'
    | 'businessQA'
}): Block => ({
  slug,
  interfaceName,
  fields: [
    {
      name: 'sync',
      type: 'group',
      admin: {
        description: 'Metadata used by scheduled profile sync jobs to update this block safely.',
      },
      fields: syncFields,
    },
    {
      name: 'heading',
      type: 'text',
      required: true,
    },
    summaryRichTextField,
    {
      name: 'items',
      type: 'array',
      admin: {
        description: 'Synced rows for this profile section. The sync job owns these values.',
        initCollapsed: true,
      },
      fields: itemFields,
    },
    {
      name: 'rawSection',
      type: 'json',
      admin: {
        description: 'Normalized source data for troubleshooting and future renderer upgrades.',
        readOnly: true,
      },
    },
    ...presentationFields(layoutOptions),
  ],
  labels: {
    plural: label,
    singular: label,
  },
})

export const BusinessInfoBlock: Block = {
  slug: 'businessInfo',
  interfaceName: 'BusinessInfoBlock',
  fields: [
    {
      name: 'sync',
      type: 'group',
      admin: {
        description: 'Metadata used by scheduled profile sync jobs to update this block safely.',
      },
      fields: syncFields,
    },
    {
      name: 'heading',
      type: 'text',
      required: true,
    },
    {
      name: 'aboutBusiness',
      type: 'richText',
      editor: defaultLexical,
      label: 'About Business',
      admin: {
        description: 'Synced from Google. Hidden on the page when empty.',
      },
    },
    ...businessInfoContentFields,
    {
      name: 'rawSection',
      type: 'json',
      admin: {
        description: 'Normalized source data for troubleshooting and future renderer upgrades.',
        readOnly: true,
      },
    },
    ...presentationFields(businessInfoLayoutOptions),
  ],
  labels: {
    plural: 'Business Info',
    singular: 'Business Info',
  },
}

export const BusinessHoursBlock = createBusinessProfileBlock({
  interfaceName: 'BusinessHoursBlock',
  label: 'Business Hours',
  layoutOptions: businessHoursLayoutOptions,
  slug: 'businessHours',
})

export const BusinessPopularTimesBlock = createBusinessProfileBlock({
  interfaceName: 'BusinessPopularTimesBlock',
  label: 'Business Popular Times',
  layoutOptions: businessPopularTimesLayoutOptions,
  slug: 'businessPopularTimes',
})

export const BusinessPhotosBlock: Block = {
  slug: 'businessPhotos',
  interfaceName: 'BusinessPhotosBlock',
  fields: [
    {
      name: 'sync',
      type: 'group',
      admin: {
        description: 'Metadata used by scheduled profile sync jobs to update this block safely.',
      },
      fields: syncFields,
    },
    {
      name: 'heading',
      type: 'text',
      required: true,
    },
    summaryRichTextField,
    {
      name: 'maxPhotosToScrape',
      type: 'number',
      label: 'Max photos to scrape',
      defaultValue: 12,
      min: 1,
      max: 200,
      admin: {
        description:
          'During sync, only this many images are scraped from Google for this page. Lower values are faster. Leave as set or adjust before re-sync.',
      },
    },
    {
      name: 'items',
      type: 'array',
      admin: {
        description:
          'Synced photos. Uncheck to hide a photo on the public page; sync refreshes URLs and captions by stable key.',
        initCollapsed: true,
      },
      fields: photoItemFields,
    },
    {
      name: 'rawSection',
      type: 'json',
      admin: {
        description: 'Normalized source data for troubleshooting and future renderer upgrades.',
        readOnly: true,
      },
    },
    ...presentationFields(businessPhotosLayoutOptions),
  ],
  labels: {
    plural: 'Business Photos',
    singular: 'Business Photos',
  },
}

export const BusinessReviewsBlock: Block = {
  slug: 'businessReviews',
  interfaceName: 'BusinessReviewsBlock',
  fields: [
    {
      name: 'sync',
      type: 'group',
      admin: {
        description: 'Metadata used by scheduled profile sync jobs to update this block safely.',
      },
      fields: syncFields,
    },
    {
      name: 'heading',
      type: 'text',
      required: true,
    },
    summaryRichTextField,
    {
      name: 'minimumRating',
      type: 'number',
      defaultValue: 4,
      label: 'Minimum star rating to include on sync',
      min: 1,
      max: 5,
      admin: {
        description:
          'During profile sync, only reviews at or above this star count are written to the items below. Change this and re-sync to refresh the list.',
      },
    },
    {
      name: 'items',
      type: 'array',
      admin: {
        description: 'Synced from the business profile. Toggle visibility per review; sync refreshes text and ratings.',
        initCollapsed: true,
      },
      fields: reviewItemFields,
    },
    {
      name: 'rawSection',
      type: 'json',
      admin: {
        description: 'Normalized source data for troubleshooting and future renderer upgrades.',
        readOnly: true,
      },
    },
    ...presentationFields(businessReviewsLayoutOptions),
  ],
  labels: {
    plural: 'Business Reviews',
    singular: 'Business Reviews',
  },
}

export const BusinessServicesBlock: Block = {
  slug: 'businessServices',
  interfaceName: 'BusinessServicesBlock',
  fields: [
    {
      name: 'sync',
      type: 'group',
      admin: {
        description: 'Metadata used by scheduled profile sync jobs to update this block safely.',
      },
      fields: syncFields,
    },
    {
      name: 'heading',
      type: 'text',
      required: true,
    },
    summaryRichTextField,
    {
      name: 'items',
      type: 'array',
      admin: {
        description:
          'Menus, services, and amenities from the business profile. Toggle visibility per row; sync refreshes copy and links.',
        initCollapsed: true,
      },
      fields: serviceItemFields,
    },
    {
      name: 'rawSection',
      type: 'json',
      admin: {
        description: 'Normalized source data for troubleshooting and future renderer upgrades.',
        readOnly: true,
      },
    },
    ...presentationFields(businessServicesLayoutOptions),
  ],
  labels: {
    plural: 'Business Services',
    singular: 'Business Services',
  },
}

export const BusinessQABlock = createBusinessProfileBlock({
  interfaceName: 'BusinessQABlock',
  label: 'Business Q&A',
  layoutOptions: businessQALayoutOptions,
  slug: 'businessQA',
})

export const BusinessMapBlock = createBusinessProfileBlock({
  interfaceName: 'BusinessMapBlock',
  label: 'Business Map',
  layoutOptions: businessMapLayoutOptions,
  slug: 'businessMap',
})

export const businessProfileBlocks = [
  BusinessInfoBlock,
  BusinessHoursBlock,
  BusinessPopularTimesBlock,
  BusinessPhotosBlock,
  BusinessReviewsBlock,
  BusinessServicesBlock,
  BusinessQABlock,
  BusinessMapBlock,
]
