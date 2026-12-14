import type { Field } from 'payload'

/** Keys synced into the business info block; order is display order on the page. */
export const BUSINESS_INFO_ROW_KEYS = [
  'name',
  'categories',
  'rating',
  'priceLevel',
  'owner',
  'phone',
  'website',
  'menu',
  'appointments',
  'address',
  'city',
  'region',
  'postalCode',
  'plusCode',
  'openNow',
  'currentPopularity',
  'typicalVisit',
] as const

export type BusinessInfoRowKey = (typeof BUSINESS_INFO_ROW_KEYS)[number]

export const BUSINESS_INFO_LINK_ROWS: ReadonlySet<BusinessInfoRowKey> = new Set([
  'website',
  'menu',
  'appointments',
])

export const businessInfoRowLabels: Record<BusinessInfoRowKey, string> = {
  name: 'Name',
  categories: 'Categories',
  rating: 'Rating',
  priceLevel: 'Price level',
  owner: 'Owner',
  phone: 'Phone',
  website: 'Website',
  menu: 'Menu',
  appointments: 'Appointments',
  address: 'Address',
  city: 'City',
  region: 'Region',
  postalCode: 'Postal code',
  plusCode: 'Plus code',
  openNow: 'Open now',
  currentPopularity: 'Current popularity',
  typicalVisit: 'Typical visit',
}

const textRow = (name: BusinessInfoRowKey, label: string): Field => ({
  name,
  type: 'group',
  label,
  fields: [
    {
      name: 'show',
      type: 'checkbox',
      label: 'Show on page',
      defaultValue: true,
    },
    {
      name: 'value',
      type: 'text',
      admin: {
        readOnly: true,
      },
    },
  ],
})

const linkRow = (name: BusinessInfoRowKey, label: string): Field => ({
  name,
  type: 'group',
  label,
  fields: [
    {
      name: 'show',
      type: 'checkbox',
      label: 'Show on page',
      defaultValue: true,
    },
    {
      name: 'url',
      type: 'text',
      admin: {
        readOnly: true,
      },
    },
    {
      name: 'linkText',
      type: 'text',
      admin: {
        readOnly: true,
      },
    },
  ],
})

export const businessInfoContentFields: Field[] = [
  ...BUSINESS_INFO_ROW_KEYS.map((key) =>
    BUSINESS_INFO_LINK_ROWS.has(key) ? linkRow(key, businessInfoRowLabels[key]) : textRow(key, businessInfoRowLabels[key]),
  ),
]
