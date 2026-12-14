import type { BlockLayoutOptions } from '@/fields/blockLayout'

export const businessInfoLayoutOptions: BlockLayoutOptions = {
  defaultVariant: 'cards',
  variants: [
    { label: 'Cards', value: 'cards' },
    { label: 'List', value: 'list' },
    { label: 'Compact', value: 'compact' },
  ],
}

export const businessHoursLayoutOptions: BlockLayoutOptions = {
  defaultVariant: 'split',
  variants: [
    { label: 'Split', value: 'split' },
    { label: 'Stacked', value: 'stacked' },
    { label: 'Compact', value: 'compact' },
  ],
}

export const businessMapLayoutOptions: BlockLayoutOptions = {
  defaultVariant: 'stacked',
  variants: [
    { label: 'Stacked', value: 'stacked' },
    { label: 'Side by side', value: 'sideBySide' },
    { label: 'Map only', value: 'mapOnly' },
  ],
}

export const businessPhotosLayoutOptions: BlockLayoutOptions = {
  defaultVariant: 'grid',
  variants: [
    { label: 'Grid', value: 'grid' },
    { label: 'Two column', value: 'twoColumn' },
    { label: 'Masonry', value: 'masonry' },
    { label: 'Carousel', value: 'carousel' },
  ],
  extraFields: [
    {
      name: 'columns',
      type: 'select',
      label: 'Grid columns',
      defaultValue: '4',
      options: [
        { label: '2 columns', value: '2' },
        { label: '3 columns', value: '3' },
        { label: '4 columns', value: '4' },
      ],
      admin: {
        condition: (_, siblingData) =>
          siblingData?.variant === 'grid' || siblingData?.variant === 'twoColumn',
      },
    },
  ],
}

export const businessPopularTimesLayoutOptions: BlockLayoutOptions = {
  defaultVariant: 'chart',
  variants: [
    { label: 'Chart', value: 'chart' },
    { label: 'Summary only', value: 'summaryOnly' },
    { label: 'Day tabs', value: 'dayTabs' },
  ],
}

export const businessQALayoutOptions: BlockLayoutOptions = {
  defaultVariant: 'cards',
  variants: [
    { label: 'Cards', value: 'cards' },
    { label: 'Accordion', value: 'accordion' },
    { label: 'Two column', value: 'twoColumn' },
  ],
}

export const businessReviewsLayoutOptions: BlockLayoutOptions = {
  defaultVariant: 'split',
  variants: [
    { label: 'Split', value: 'split' },
    { label: 'List', value: 'list' },
    { label: 'Carousel', value: 'carousel' },
  ],
}

export const businessServicesLayoutOptions: BlockLayoutOptions = {
  defaultVariant: 'tabs',
  variants: [
    { label: 'Tabs', value: 'tabs' },
    { label: 'Stacked', value: 'stacked' },
    { label: 'Accordion', value: 'accordion' },
  ],
}
