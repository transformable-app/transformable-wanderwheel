import type { Field } from 'payload'

import type { BlockLayoutOptions } from '@/fields/blockLayout'

export const defaultBlockLayoutOptions: BlockLayoutOptions = {
  defaultVariant: 'default',
  variants: [{ label: 'Default', value: 'default' }],
}

export const gridListLayoutOptions: BlockLayoutOptions = {
  defaultVariant: 'grid',
  variants: [
    { label: 'Grid', value: 'grid' },
    { label: 'List', value: 'list' },
  ],
}

export const columnsField = (
  defaultValue = '3',
  condition?: (variant: string) => boolean,
): Field => ({
  name: 'columns',
  type: 'select',
  label: 'Columns',
  defaultValue,
  options: [
    { label: '2 columns', value: '2' },
    { label: '3 columns', value: '3' },
    { label: '4 columns', value: '4' },
  ],
  admin: condition
    ? {
        condition: (_, siblingData) => condition(String(siblingData?.variant ?? 'grid')),
      }
    : undefined,
})

export const gapField: Field = {
  name: 'gap',
  type: 'select',
  label: 'Gap',
  defaultValue: 'md',
  options: [
    { label: 'Small', value: 'sm' },
    { label: 'Medium', value: 'md' },
    { label: 'Large', value: 'lg' },
  ],
}

export const aspectRatioField: Field = {
  name: 'aspectRatio',
  type: 'select',
  label: 'Aspect ratio',
  defaultValue: 'auto',
  options: [
    { label: 'Auto', value: 'auto' },
    { label: '16:9', value: '16:9' },
    { label: '4:3', value: '4:3' },
    { label: '1:1', value: '1:1' },
    { label: '21:9', value: '21:9' },
  ],
}

export const accordionLayoutOptions: BlockLayoutOptions = defaultBlockLayoutOptions
export const archiveLayoutOptions: BlockLayoutOptions = defaultBlockLayoutOptions
export const callToActionLayoutOptions: BlockLayoutOptions = defaultBlockLayoutOptions
export const carouselLayoutOptions: BlockLayoutOptions = defaultBlockLayoutOptions
export const codeLayoutOptions: BlockLayoutOptions = defaultBlockLayoutOptions
export const contentLayoutOptions: BlockLayoutOptions = defaultBlockLayoutOptions
export const embedLayoutOptions: BlockLayoutOptions = {
  defaultVariant: 'default',
  variants: [{ label: 'Default', value: 'default' }],
  extraFields: [aspectRatioField],
}
export const faqLayoutOptions: BlockLayoutOptions = defaultBlockLayoutOptions
export const formLayoutOptions: BlockLayoutOptions = defaultBlockLayoutOptions
export const heroSliderLayoutOptions: BlockLayoutOptions = defaultBlockLayoutOptions
export const highlightsLayoutOptions: BlockLayoutOptions = defaultBlockLayoutOptions
export const logosLayoutOptions: BlockLayoutOptions = defaultBlockLayoutOptions
export const mediaBlockLayoutOptions: BlockLayoutOptions = defaultBlockLayoutOptions
export const numbersLayoutOptions: BlockLayoutOptions = defaultBlockLayoutOptions
export const processLayoutOptions: BlockLayoutOptions = defaultBlockLayoutOptions
export const tabsLayoutOptions: BlockLayoutOptions = defaultBlockLayoutOptions
export const timelineLayoutOptions: BlockLayoutOptions = defaultBlockLayoutOptions

export const bannerLayoutOptions: BlockLayoutOptions = {
  defaultVariant: 'info',
  variants: [
    { label: 'Info', value: 'info' },
    { label: 'Warning', value: 'warning' },
    { label: 'Error', value: 'error' },
    { label: 'Success', value: 'success' },
  ],
}

export const quoteLayoutOptions: BlockLayoutOptions = {
  defaultVariant: 'default',
  variants: [
    { label: 'Default', value: 'default' },
    { label: 'Large', value: 'large' },
    { label: 'Minimal', value: 'minimal' },
  ],
}

export const featuresLayoutOptions: BlockLayoutOptions = {
  ...gridListLayoutOptions,
  extraFields: [columnsField('3', (variant) => variant === 'grid')],
}

export const teamLayoutOptions: BlockLayoutOptions = {
  ...gridListLayoutOptions,
  extraFields: [columnsField('3', (variant) => variant === 'grid')],
}

export const cardGridLayoutOptions: BlockLayoutOptions = {
  defaultVariant: 'grid',
  variants: [{ label: 'Grid', value: 'grid' }],
  extraFields: [columnsField('3'), gapField],
}

export const columnsLayoutOptions: BlockLayoutOptions = {
  defaultVariant: 'columns',
  variants: [{ label: 'Columns', value: 'columns' }],
  extraFields: [columnsField('2'), gapField],
}

export const galleryLayoutOptions: BlockLayoutOptions = {
  defaultVariant: 'grid',
  variants: [{ label: 'Grid', value: 'grid' }],
  extraFields: [columnsField('3'), gapField, aspectRatioField],
}

export const statsLayoutOptions: BlockLayoutOptions = {
  defaultVariant: 'grid',
  variants: [{ label: 'Grid', value: 'grid' }],
  extraFields: [columnsField('3'), gapField],
}

export const pricingLayoutOptions: BlockLayoutOptions = {
  defaultVariant: 'grid',
  variants: [{ label: 'Grid', value: 'grid' }],
  extraFields: [columnsField('3')],
}

export const videosLayoutOptions: BlockLayoutOptions = {
  defaultVariant: 'grid',
  variants: [{ label: 'Grid', value: 'grid' }],
  extraFields: [columnsField('3'), aspectRatioField],
}

export const videoLayoutOptions: BlockLayoutOptions = {
  defaultVariant: 'default',
  variants: [{ label: 'Default', value: 'default' }],
  extraFields: [aspectRatioField],
}

export const testimonialsLayoutOptions: BlockLayoutOptions = {
  defaultVariant: 'single',
  variants: [
    { label: 'Single', value: 'single' },
    { label: 'Carousel', value: 'carousel' },
  ],
}

export {
  businessHoursLayoutOptions,
  businessInfoLayoutOptions,
  businessMapLayoutOptions,
  businessPhotosLayoutOptions,
  businessPopularTimesLayoutOptions,
  businessQALayoutOptions,
  businessReviewsLayoutOptions,
  businessServicesLayoutOptions,
} from '@/blocks/BusinessProfileBlocks/layoutOptions'
