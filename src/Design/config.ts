import type { GlobalConfig } from 'payload'

import {
  authenticatedAndNotContentManager,
  publicReadUnlessContentManager,
  userHasRestrictedManagerRole,
} from '@/access/contentManagerRestrictions'
import { createColorField } from '@/utilities/colorValueValidation'

import { revalidateDesign } from './hooks/revalidateDesign'

const colorField = (name: string, label: string, defaultValue: string) =>
  createColorField(name, label, defaultValue)

const fontOptions = [
  { label: 'Anton', value: 'anton' },
  { label: 'Arial', value: 'arial' },
  { label: 'Courier New', value: 'courierNew' },
  { label: 'Geist Mono', value: 'geistMono' },
  { label: 'Geist Sans', value: 'geistSans' },
  { label: 'Georgia', value: 'georgia' },
  { label: 'Helvetica', value: 'helvetica' },
  { label: 'Inter', value: 'inter' },
  { label: 'Roboto', value: 'roboto' },
  { label: 'System sans', value: 'systemSans' },
  { label: 'System serif', value: 'systemSerif' },
  { label: 'Times New Roman', value: 'timesNewRoman' },
  { label: 'Trebuchet MS', value: 'trebuchet' },
  { label: 'Verdana', value: 'verdana' },
]

export const Design: GlobalConfig = {
  slug: 'design',
  label: 'Design',
  admin: {
    description: 'Frontend theme colors and font choices.',
    group: 'System',
    hidden: ({ user }) => Boolean(user && userHasRestrictedManagerRole(user)),
  },
  access: {
    read: publicReadUnlessContentManager,
    update: authenticatedAndNotContentManager,
  },
  hooks: {
    afterChange: [revalidateDesign],
  },
  fields: [
    {
      type: 'collapsible',
      label: 'Light theme colors',
      admin: {
        initCollapsed: false,
        description: 'Core frontend color tokens for the default light theme.',
      },
      fields: [
        colorField('background', 'Background', '#fff5d0'),
        colorField('foreground', 'Foreground', '222.2 84% 4.9%'),
        colorField('card', 'Card', '#fff9e6'),
        colorField('cardForeground', 'Card foreground', '222.2 84% 4.9%'),
        colorField('primary', 'Primary', '222.2 47.4% 11.2%'),
        colorField('primaryForeground', 'Primary foreground', '210 40% 98%'),
        colorField('secondary', 'Secondary', '210 40% 96.1%'),
        colorField('secondaryForeground', 'Secondary foreground', '222.2 47.4% 11.2%'),
        colorField('muted', 'Muted', '210 40% 96.1%'),
        colorField('mutedForeground', 'Muted foreground', '215.4 16.3% 46.9%'),
        colorField('accent', 'Accent', '210 40% 96.1%'),
        colorField('accentForeground', 'Accent foreground', '222.2 47.4% 11.2%'),
        colorField('border', 'Border', '240 6% 80%'),
        colorField('input', 'Input', '214.3 31.8% 91.4%'),
        colorField('ring', 'Ring', '222.2 84% 4.9%'),
      ],
    },
    {
      type: 'collapsible',
      label: 'Dark theme colors',
      admin: {
        initCollapsed: true,
        description: 'Overrides used when the frontend is in dark mode.',
      },
      fields: [
        colorField('darkBackground', 'Background', '46 90% 8%'),
        colorField('darkForeground', 'Foreground', '43 33% 96%'),
        colorField('darkCard', 'Card', '0 0% 4%'),
        colorField('darkCardForeground', 'Card foreground', '210 40% 98%'),
        colorField('darkPrimary', 'Primary', '210 40% 98%'),
        colorField('darkPrimaryForeground', 'Primary foreground', '222.2 47.4% 11.2%'),
        colorField('darkSecondary', 'Secondary', '217.2 32.6% 17.5%'),
        colorField('darkSecondaryForeground', 'Secondary foreground', '210 40% 98%'),
        colorField('darkMuted', 'Muted', '217.2 32.6% 17.5%'),
        colorField('darkMutedForeground', 'Muted foreground', '215 20.2% 65.1%'),
        colorField('darkAccent', 'Accent', '217.2 32.6% 17.5%'),
        colorField('darkAccentForeground', 'Accent foreground', '210 40% 98%'),
        colorField('darkBorder', 'Border', '0 0% 15%'),
        colorField('darkInput', 'Input', '217.2 32.6% 17.5%'),
        colorField('darkRing', 'Ring', '212.7 26.8% 83.9%'),
      ],
    },
    {
      type: 'collapsible',
      label: 'Typography',
      admin: {
        initCollapsed: false,
        description: 'Choose from fonts already bundled by the frontend.',
      },
      fields: [
        {
          name: 'bodyFont',
          label: 'Body font',
          type: 'select',
          defaultValue: 'geistSans',
          options: fontOptions,
        },
        {
          name: 'headingFont',
          label: 'Heading font',
          type: 'select',
          defaultValue: 'anton',
          options: fontOptions,
        },
        {
          name: 'accentFont',
          label: 'Accent font',
          type: 'select',
          defaultValue: 'inter',
          options: fontOptions,
        },
      ],
    },
    {
      type: 'collapsible',
      label: 'Header colors',
      admin: {
        initCollapsed: false,
        description: 'Frontend header and navigation color tokens.',
      },
      fields: [
        colorField('headerBackground', 'Header background', '#fe8735'),
        colorField('headerForeground', 'Header foreground', '#ffffff'),
        colorField('headerLink', 'Header link', '#fff5d0'),
        colorField('headerLinkHover', 'Header link hover', '#fff5d0'),
        colorField('headerAccent', 'Header accent strip', '#fe8735'),
      ],
    },
    {
      type: 'collapsible',
      label: 'Block colors',
      admin: {
        initCollapsed: false,
        description: 'Shared frontend block colors for cards, CTA sections, tabs, and accents.',
      },
      fields: [
        colorField('blockSurface', 'Block surface', '#EFDDB7'),
        colorField('blockSurfaceForeground', 'Block surface foreground', '#1E1A0F'),
        colorField('blockCardBackground', 'Block card background', '#F9600B'),
        colorField('blockCardForeground', 'Block card foreground', '#ffffff'),
        colorField('blockAccent', 'Block accent', '#F9600B'),
        colorField('blockAccentForeground', 'Block accent foreground', '#FFF5D0'),
        colorField('blockBorder', 'Block border', '#c8b38a'),
        colorField('blockTabActive', 'Tab active background', '#ff5a00'),
        colorField('blockTabInactive', 'Tab inactive background', '#221900'),
        colorField('blockTabForeground', 'Tab foreground', '#f2e8cd'),
        colorField('blockStepOrange', 'Process step orange', '#E85D04'),
        colorField('blockStepTeal', 'Process step teal', '#0D9488'),
        colorField('blockStepGreen', 'Process step green', '#4D7C0F'),
      ],
    },
    {
      type: 'collapsible',
      label: 'Dark block colors',
      admin: {
        initCollapsed: true,
        description: 'Dark-mode overrides for shared frontend block colors.',
      },
      fields: [
        colorField('darkBlockSurface', 'Block surface', '#281d02'),
        colorField('darkBlockSurfaceForeground', 'Block surface foreground', '#fff5d0'),
        colorField('darkBlockBorder', 'Block border', '#3d3520'),
      ],
    },
  ],
}
