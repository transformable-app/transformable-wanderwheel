import { formBuilderPlugin } from '@payloadcms/plugin-form-builder'
import { redirectsPlugin } from '@payloadcms/plugin-redirects'
import { seoPlugin } from '@payloadcms/plugin-seo'
import { searchPlugin } from '@payloadcms/plugin-search'
import { Plugin } from 'payload'
import { normalizeRedirectLinks } from '@/hooks/normalizeRedirectLinks'
import { revalidateRedirects } from '@/hooks/revalidateRedirects'
import { GenerateTitle, GenerateURL } from '@payloadcms/plugin-seo/types'
import { FixedToolbarFeature, HeadingFeature, lexicalEditor } from '@payloadcms/richtext-lexical'
import { searchFields } from '@/search/fieldOverrides'
import { beforeSyncWithSearch } from '@/search/beforeSync'
import { recaptchaField } from '@/forms/fields/recaptcha'
import { sendDittofeedFormSubmission } from '@/hooks/sendDittofeedFormSubmission'
import { formSubmissionExportEndpoints } from '@/endpoints/formSubmissionExports'
import { verifyRecaptchaSubmission } from '@/hooks/verifyRecaptchaSubmission'
import { nodesUICompanionPlugin } from '../../packages/nodesui-companion-plugin/src/index'
import { profileMCPPlugin } from './mcp'
import {
  adminAuthenticatedAndNotPostsManager,
  authenticatedAndNotPostsManager,
  userHasPostsManagerRole,
} from '@/access/contentManagerRestrictions'

import { Page, Post } from '@/payload-types'
import { getSiteMetadata } from '@/utilities/getSiteMetadata'
import { getServerSideURL } from '@/utilities/getURL'

const generateTitle: GenerateTitle<Post | Page> = async ({ doc }) => {
  const { siteName } = await getSiteMetadata()

  return doc?.title || siteName
}

const generateURL: GenerateURL<Post | Page> = ({ doc }) => {
  const url = getServerSideURL()

  return doc?.slug ? `${url}/${doc.slug}` : url
}

export const plugins: Plugin[] = [
  profileMCPPlugin,
  nodesUICompanionPlugin({
    writableCollections: ['pages', 'media'],
  }),
  redirectsPlugin({
    collections: ['pages', 'posts'],
    overrides: {
      access: {
        admin: adminAuthenticatedAndNotPostsManager,
        create: authenticatedAndNotPostsManager,
        update: authenticatedAndNotPostsManager,
        delete: authenticatedAndNotPostsManager,
      },
      admin: {
        hidden: ({ user }) => Boolean(user && userHasPostsManagerRole(user)),
        listSearchableFields: ['from', 'to.url', 'id'],
      },
      // @ts-expect-error - This is a valid override, mapped fields don't resolve to the same type
      fields: ({ defaultFields }) => {
        return defaultFields.map((field) => {
          if ('name' in field && field.name === 'from') {
            return {
              ...field,
              admin: {
                description:
                  'Use a site path or full URL. Redirect changes take effect immediately.',
              },
            }
          }
          return field
        })
      },
      hooks: {
        beforeValidate: [normalizeRedirectLinks],
        afterChange: [revalidateRedirects],
        afterDelete: [revalidateRedirects],
      },
    },
  }),
  seoPlugin({
    generateTitle,
    generateURL,
  }),
  formBuilderPlugin({
    fields: {
      payment: false,
      recaptcha: recaptchaField,
    },
    formOverrides: {
      access: {
        admin: adminAuthenticatedAndNotPostsManager,
      },
      admin: {
        hidden: ({ user }) => Boolean(user && userHasPostsManagerRole(user)),
      },
      fields: ({ defaultFields }) => {
        const fields = defaultFields.map((field) => {
          if ('name' in field && field.name === 'confirmationMessage') {
            return {
              ...field,
              editor: lexicalEditor({
                features: ({ rootFeatures }) => {
                  return [
                    ...rootFeatures,
                    FixedToolbarFeature(),
                    HeadingFeature({ enabledHeadingSizes: ['h1', 'h2', 'h3', 'h4'] }),
                  ]
                },
              }),
            }
          }
          return field
        })

        return [
          ...fields,
          {
            type: 'collapsible',
            label: 'Dittofeed',
            admin: {
              description: 'Optional Dittofeed event tracking for this form.',
              initCollapsed: true,
            },
            fields: [
              {
                name: 'dittofeed',
                type: 'group',
                fields: [
                  {
                    name: 'enabled',
                    type: 'checkbox',
                    label: 'Send submissions to Dittofeed',
                  },
                  {
                    name: 'eventName',
                    type: 'text',
                    defaultValue: 'Form Submitted',
                    admin: {
                      condition: (_, siblingData) => Boolean(siblingData?.enabled),
                    },
                    label: 'Track event name',
                  },
                  {
                    name: 'userIdField',
                    type: 'text',
                    admin: {
                      condition: (_, siblingData) => Boolean(siblingData?.enabled),
                      description:
                        'Optional form field name to use as the Dittofeed userId. If blank, email field is used when available.',
                    },
                    label: 'User ID field name',
                  },
                  {
                    name: 'emailField',
                    type: 'text',
                    admin: {
                      condition: (_, siblingData) => Boolean(siblingData?.enabled),
                    },
                    label: 'Email field name',
                  },
                  {
                    name: 'nameField',
                    type: 'text',
                    admin: {
                      condition: (_, siblingData) => Boolean(siblingData?.enabled),
                    },
                    label: 'Name field name',
                  },
                  {
                    name: 'includeAllFieldsAsProperties',
                    type: 'checkbox',
                    admin: {
                      condition: (_, siblingData) => Boolean(siblingData?.enabled),
                    },
                    defaultValue: true,
                    label: 'Include all submitted fields as event properties',
                  },
                  {
                    name: 'propertyFields',
                    type: 'array',
                    admin: {
                      condition: (_, siblingData) =>
                        Boolean(siblingData?.enabled) &&
                        siblingData?.includeAllFieldsAsProperties === false,
                      description: 'Specific form field names to include as event properties.',
                      initCollapsed: true,
                    },
                    fields: [
                      {
                        name: 'field',
                        type: 'text',
                        required: true,
                      },
                    ],
                    label: 'Property fields',
                  },
                  {
                    name: 'excludeFields',
                    type: 'text',
                    admin: {
                      condition: (_, siblingData) => Boolean(siblingData?.enabled),
                      description:
                        'Comma-separated field names to exclude from properties. reCAPTCHA fields are always excluded.',
                    },
                    label: 'Excluded field names',
                  },
                ],
              },
            ],
          },
        ]
      },
    },
    formSubmissionOverrides: {
      endpoints: formSubmissionExportEndpoints,
      access: {
        admin: adminAuthenticatedAndNotPostsManager,
      },
      admin: {
        hidden: ({ user }) => Boolean(user && userHasPostsManagerRole(user)),
        components: {
          beforeListTable: ['@/components/Admin/FormSubmissionCSVExport'],
          edit: {
            beforeDocumentControls: ['@/components/Admin/FormSubmissionPDFExport'],
          },
        },
      },
      hooks: {
        afterChange: [sendDittofeedFormSubmission],
        beforeChange: [verifyRecaptchaSubmission],
      },
    },
  }),
  searchPlugin({
    collections: ['posts'],
    beforeSync: beforeSyncWithSearch,
    searchOverrides: {
      access: {
        admin: adminAuthenticatedAndNotPostsManager,
      },
      admin: {
        hidden: ({ user }) => Boolean(user && userHasPostsManagerRole(user)),
      },
      fields: ({ defaultFields }) => {
        return [...defaultFields, ...searchFields]
      },
    },
  }),
]
