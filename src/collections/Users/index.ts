import type {
  CollectionBeforeChangeHook,
  CollectionConfig,
  TextFieldSingleValidation,
} from 'payload'
import { adminOnly } from '@/access/adminOnly'

import {
  authenticatedAndNotContentManager,
  userHasCustomerRole,
  userHasRestrictedManagerRole,
  usersReadExcludingContentManager,
} from '../../access/contentManagerRestrictions'
import { defaultLexical } from '@/fields/defaultLexical'

const socialPlatformOptions = [
  { label: 'Website', value: 'website' },
  { label: 'Instagram', value: 'instagram' },
  { label: 'Facebook', value: 'facebook' },
  { label: 'X / Twitter', value: 'x' },
  { label: 'LinkedIn', value: 'linkedin' },
  { label: 'YouTube', value: 'youtube' },
  { label: 'TikTok', value: 'tiktok' },
  { label: 'GitHub', value: 'github' },
  { label: 'Other', value: 'other' },
] satisfies { label: string; value: string }[]

const urlValidation: TextFieldSingleValidation = (value: string | null | undefined) => {
  if (!value) return true

  try {
    const parsed = new URL(String(value))
    return ['http:', 'https:'].includes(parsed.protocol) || 'Enter a valid URL'
  } catch {
    return 'Enter a valid URL'
  }
}

const getRoleID = (value: unknown): string | null => {
  if (typeof value === 'string') return value
  if (value && typeof value === 'object' && 'id' in value) {
    const idValue = (value as { id?: unknown }).id
    if (typeof idValue === 'string') return idValue
  }

  return null
}

const assignAdminRoleToFirstUser: CollectionBeforeChangeHook = async ({ data, operation, req }) => {
  if (operation !== 'create') return data

  const { totalDocs } = await req.payload.count({
    collection: 'users',
    overrideAccess: true,
    req,
  })
  if (totalDocs > 0) return data
  if (req.context.wanderwheelSignup) throw new Error('Initialize the administrator first.')

  const { docs } = await req.payload.find({
    collection: 'roles',
    depth: 0,
    limit: 1,
    overrideAccess: true,
    req,
    where: { name: { equals: 'Admin' } },
  })
  const adminRole =
    docs[0] ??
    (await req.payload.create({
      collection: 'roles',
      data: { name: 'Admin' },
      overrideAccess: true,
      req,
    }))

  const roleValues: unknown[] = Array.isArray(data.roles) ? data.roles : []
  const roleIDs = roleValues.map(getRoleID).filter((id): id is string => id !== null)
  data.roles = [...new Set([...roleIDs, adminRole.id])]

  return data
}

export const Users: CollectionConfig = {
  slug: 'users',
  access: {
    admin: ({ req }) => Boolean(req.user) && !userHasCustomerRole(req.user),
    create: authenticatedAndNotContentManager,
    delete: authenticatedAndNotContentManager,
    read: usersReadExcludingContentManager,
    update: usersReadExcludingContentManager,
  },
  admin: {
    defaultColumns: ['name', 'email'],
    useAsTitle: 'name',
    hidden: ({ user }) => Boolean(user && userHasRestrictedManagerRole(user)),
  },
  auth: {
    useAPIKey: true,
    tokenExpiration: 7 * 24 * 60 * 60,
  },
  hooks: {
    beforeValidate: [
      ({ req, operation, data }) => {
        if (operation === 'update' && userHasCustomerRole(req.user)) {
          for (const field of Object.keys(data ?? {}))
            if (
              ![
                'name',
                'email',
                'password',
                'profileImage',
                'profileContent',
                'socialLinks',
              ].includes(field)
            )
              delete data?.[field]
        }
        return data
      },
    ],
    beforeChange: [
      assignAdminRoleToFirstUser,
      async ({ data, originalDoc, req }) => {
        const nextData = data ?? {}
        const roleValues = Array.isArray(nextData.roles)
          ? nextData.roles
          : Array.isArray(originalDoc?.roles)
            ? originalDoc.roles
            : []
        const roleIDs = roleValues
          .map(getRoleID)
          .filter((id: string | null): id is string => Boolean(id))

        if (roleIDs.length === 0) {
          nextData.roleNames = []
          return nextData
        }

        const { docs } = await req.payload.find({
          collection: 'roles',
          depth: 0,
          limit: roleIDs.length,
          overrideAccess: true,
          req,
          where: {
            id: {
              in: roleIDs,
            },
          },
        })

        nextData.roleNames = docs
          .map((role) => role.name)
          .filter((name): name is string => typeof name === 'string')

        return nextData
      },
    ],
  },
  fields: [
    {
      name: 'name',
      type: 'text',
    },
    {
      name: 'roles',
      type: 'relationship',
      relationTo: 'roles',
      hasMany: true,
      saveToJWT: true,
      admin: {
        description: 'Assign one or more roles to this user.',
      },
    },
    {
      name: 'seoReportSubscriptions',
      type: 'array',
      label: 'SEO report email subscriptions',
      access: {
        read: ({ req }) => Boolean(adminOnly({ req })),
        update: ({ req }) => Boolean(adminOnly({ req })),
      },
      admin: {
        description: 'Select reports this user receives by email after a scan completes.',
        initCollapsed: true,
      },
      fields: [
        { name: 'enabled', type: 'checkbox', defaultValue: true, label: 'Send report email' },
        { name: 'report', type: 'relationship', relationTo: 'seo-reports', required: true },
        {
          name: 'reportPage',
          type: 'relationship',
          relationTo: 'pages',
          admin: { description: 'Optional page link. The recipient must have an allowed role.' },
        },
      ],
    },
    {
      name: 'roleNames',
      type: 'text',
      hasMany: true,
      saveToJWT: true,
      admin: {
        hidden: true,
        readOnly: true,
      },
    },
    {
      name: 'freeTripsCreated',
      type: 'number',
      admin: { hidden: true },
      access: { create: () => false, update: () => false, read: () => false },
    },
    {
      name: 'freeTripReservation',
      type: 'date',
      admin: { hidden: true },
      access: { create: () => false, update: () => false, read: () => false },
    },
    {
      name: 'freeAiPromptsUsed',
      type: 'number',
      admin: { hidden: true },
      access: { create: () => false, update: () => false, read: () => false },
    },
    {
      name: 'revenuecatId',
      type: 'text',
      index: true,
      access: {
        create: ({ req }) => Boolean(adminOnly({ req })),
        read: ({ req, doc }) =>
          Boolean(adminOnly({ req }) || (req.user && req.user.id === doc?.id)),
        update: ({ req }) => Boolean(adminOnly({ req })),
      },
    },
    {
      name: 'entitlements',
      type: 'group',
      access: {
        create: ({ req }) => Boolean(adminOnly({ req })),
        read: ({ req, doc }) =>
          Boolean(adminOnly({ req }) || (req.user && req.user.id === doc?.id)),
        update: ({ req }) => Boolean(adminOnly({ req })),
      },
      fields: [
        {
          name: 'tier',
          type: 'select',
          defaultValue: 'free',
          options: ['free', 'pro', 'lifetime'],
        },
        {
          name: 'expiresAt',
          type: 'date',
        },
        {
          name: 'source',
          type: 'select',
          options: ['revenuecat', 'stripe', 'manual'],
        },
      ],
    },
    {
      name: 'profileImage',
      type: 'upload',
      relationTo: 'media',
      admin: {
        description: 'Upload a profile image for this user.',
      },
    },
    {
      name: 'profileContent',
      type: 'richText',
      editor: defaultLexical,
      admin: {
        description: 'Rich profile content shown alongside this user.',
      },
    },
    {
      name: 'socialLinks',
      type: 'array',
      label: 'Social links',
      admin: {
        description: 'Add public-facing social links for this user profile.',
      },
      fields: [
        {
          type: 'row',
          fields: [
            {
              name: 'platform',
              type: 'select',
              options: socialPlatformOptions,
              required: true,
              admin: {
                width: '50%',
              },
            },
            {
              name: 'label',
              type: 'text',
              admin: {
                description: 'Optional custom label for display.',
                width: '50%',
              },
            },
          ],
        },
        {
          type: 'row',
          fields: [
            {
              name: 'url',
              type: 'text',
              required: true,
              validate: urlValidation,
              admin: {
                width: '75%',
              },
            },
            {
              name: 'newTab',
              type: 'checkbox',
              label: 'Open in new tab',
              defaultValue: true,
              admin: {
                width: '25%',
              },
            },
          ],
        },
      ],
    },
    {
      name: 'mcpAPIKeys',
      type: 'ui',
      admin: {
        components: { Field: '@/components/Admin/MCPAPIKeys' },
      },
    },
  ],
  timestamps: true,
}
