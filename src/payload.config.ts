import { tripSlug } from '@/lib/wanderwheel/tripSlug'
import { deleteJournalEntries } from './endpoints/deleteJournalEntries'
import { runDiscovery } from './endpoints/runDiscovery'
import { mobileEndpoints } from './endpoints/wanderwheel'
import { wanderwheelCollections } from './collections/Wanderwheel'
import { mongooseAdapter } from '@payloadcms/db-mongodb'
import { nodemailerAdapter } from '@payloadcms/email-nodemailer'
import sharp from 'sharp'
import path from 'path'
import { buildConfig, PayloadRequest } from 'payload'
import { fileURLToPath } from 'url'

import { Media } from './collections/Media'
import { Pages } from './collections/Pages'
import { openStandalonePageStorage } from './collections/Pages/standalonePageStorage'
import { Posts } from './collections/Posts'
import { Roles } from './collections/Roles'
import { Users } from './collections/Users'
import { BusinessProfiles } from './collections/BusinessProfiles'
import { ActivityLog } from './collections/ActivityLog'
import { ReusableSections } from './collections/ReusableSections'
import { AiModels } from './collections/AiModels'
import { VideoProcessingRuns } from './collections/VideoProcessingRuns'
import { VideoFrames } from './collections/VideoFrames'
import { FrameAnalyses } from './collections/FrameAnalyses'
import { VideoNarrations } from './collections/VideoNarrations'
import { LinkChecks } from './collections/LinkChecks'
import { LinkCheckRuns } from './collections/LinkChecks/runs'
import { SeoReports } from './collections/SeoReports'
import { SeoReportRuns } from './collections/SeoReports/runs'
import { SeoReportResults } from './collections/SeoReports/results'
import { SeoOpportunities } from './collections/SeoReports/opportunities'
import { SeoSettings } from './globals/SeoSettings'
import { JellyfinSettings } from './globals/JellyfinSettings'
import { Admin } from './Admin/config'
import { embedWidget } from './components/Admin/Dashboard/EmbedWidget/config'
import { Design } from './Design/config'
import { Footer } from './Footer/config'
import { Header } from './Header/config'
import { IndexPages } from './IndexPages/config'
import { MigrationTools } from './MigrationTools/config'
import { plugins } from './plugins'
import { activityLogPlugin } from './plugins/activityLog'
import { defaultLexical } from '@/fields/defaultLexical'
import { userHasRestrictedManagerRole } from './access/contentManagerRestrictions'
import { adminOnly } from './access/adminOnly'
import { getRuntimePublicSiteURL } from './utilities/getURL'
import { adminMigrationEndpoints } from './endpoints/adminMigration'
import { businessProfileEndpoints } from './endpoints/businessProfiles'
import { dittofeedEndpoints } from './endpoints/dittofeed'
import { tasks } from './jobs'
import {
  JOURNAL_VIDEO_QUEUE,
  journalVideoWorkerEnabled,
  startJournalVideoWatchdog,
} from './jobs/processJournalVideos'

const filename = fileURLToPath(import.meta.url)
const dirname = path.dirname(filename)

const smtpPort = process.env.SMTP_PORT ? Number(process.env.SMTP_PORT) : 587
const smtpSecure = process.env.SMTP_SECURE ? process.env.SMTP_SECURE === 'true' : smtpPort === 465
const smtpTransportOptions = {
  auth:
    process.env.SMTP_USER && process.env.SMTP_PASS
      ? {
          user: process.env.SMTP_USER,
          pass: process.env.SMTP_PASS,
        }
      : undefined,
  host: process.env.SMTP_HOST,
  port: smtpPort,
  secure: smtpSecure,
}
const jobsAutoRunEnabled = process.env.PAYLOAD_JOBS_AUTORUN === 'true'
const jobsAutoRunCron = process.env.PAYLOAD_JOBS_AUTORUN_CRON || '* * * * *'

const email =
  process.env.SMTP_HOST && process.env.SMTP_FROM_ADDRESS
    ? nodemailerAdapter({
        defaultFromAddress: process.env.SMTP_FROM_ADDRESS,
        defaultFromName: process.env.SMTP_FROM_NAME || 'Wanderwheel',
        transportOptions: smtpTransportOptions,
      })
    : undefined

export default buildConfig({
  onInit: async (payload) => {
    for (const name of ['Customer', 'Wanderwheel Follower']) {
      const where = { name: { equals: name } }
      if (!(await payload.count({ collection: 'roles', where })).totalDocs) {
        try {
          await payload.create({ collection: 'roles', data: { name } })
        } catch (error) {
          if (!(await payload.count({ collection: 'roles', where })).totalDocs) throw error
        }
      }
    }
    startJournalVideoWatchdog(payload)
  },
  // Exposed to admin UI (e.g. open-site link); reads SERVER_URL at runtime in Docker
  serverURL: getRuntimePublicSiteURL(),
  admin: {
    avatar: {
      Component: '@/components/AdminAvatar',
    },
    meta: {
      icons: [{ rel: 'icon', url: '/admin-favicon' }],
    },
    components: {
      graphics: {
        Icon: '@/components/AdminIcon',
        Logo: '@/components/AdminLogo',
      },
      providers: [
        '@/components/AdminSettingsRefresh#AdminSettingsRefreshProvider',
        '@/components/Admin/SentryInitProvider#SentryInitProvider',
      ],
      // The `BeforeLogin` component renders a message that you see while logging into your admin panel.
      beforeLogin: ['@/components/BeforeLogin'],
      // The `BeforeDashboard` component renders the 'welcome' block that you see after logging into your admin panel.
      beforeDashboard: ['@/components/BeforeDashboard'],
    },
    dashboard: {
      defaultLayout: [{ widgetSlug: 'collections', width: 'full' }],
      widgets: [
        {
          slug: 'collections',
          Component: '@payloadcms/next/rsc#CollectionCards',
          minWidth: 'full',
        },
        embedWidget,
      ],
    },
    importMap: {
      baseDir: path.resolve(dirname),
    },
    user: Users.slug,
    livePreview: {
      breakpoints: [
        {
          label: 'Mobile',
          name: 'mobile',
          width: 375,
          height: 667,
        },
        {
          label: 'Tablet',
          name: 'tablet',
          width: 768,
          height: 1024,
        },
        {
          label: 'Desktop',
          name: 'desktop',
          width: 1440,
          height: 900,
        },
      ],
    },
  },
  // This config helps us configure global or default features that the other editors can inherit
  editor: defaultLexical,
  email,
  db: mongooseAdapter({
    afterOpenConnection: async (db) => {
      await openStandalonePageStorage(db)
      const mongo = db.connection.db!
      await mongo.collection('discoveries').createIndex({ point: '2dsphere' })
      for (const slug of ['trips', 'stops', 'rides'])
        await mongo.collection(slug).createIndex({ requestKey: 1 }, { unique: true })
      // Index populated values before backfilling older journals. Concurrent boots
      // only fill missing slugs and never modify the trip body or revision.
      const trips = mongo.collection('trips')
      await trips.createIndex(
        { slug: 1 },
        { unique: true, partialFilterExpression: { slug: { $type: 'string' } } },
      )
      for await (const trip of trips.find(
        { slug: null },
        { projection: { 'body.title': 1, requestKey: 1 } },
      )) {
        await trips.updateOne(
          { _id: trip._id, slug: null },
          { $set: { slug: tripSlug(trip.body?.title, trip.requestKey ?? String(trip._id)) } },
        )
      }
      for (const slug of ['stops', 'rides'])
        await mongo.collection(slug).createIndex({ trip: 1, dayId: 1, at: 1 })
      await mongo
        .collection('trip-shares')
        .createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0, name: 'expireShares' })
      // Expire temporary Places listings and their Payload draft/version copies.
      await mongo.collection('discoveries').createIndex({expiresAt:1},{expireAfterSeconds:0})
      await mongo.collection('_discoveries_versions').createIndex({'version.expiresAt':1},{expireAfterSeconds:0})
      // Payload pluralizes this collection and may already have a plain date index.
      const cache = mongo.collection('wanderwheel-caches')
      const indexes = await cache.indexes().catch((error: {code?:number}) => {
        if (error.code === 26) return []
        throw error
      })
      const expiry = indexes.find(index => index.key.expiresAt === 1 && Object.keys(index.key).length === 1)
      if (!expiry) await cache.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 })
      else if (expiry.expireAfterSeconds !== 0) await mongo.command({
        collMod: cache.collectionName,
        index: { name: expiry.name, expireAfterSeconds: 0 },
      })
    },
    url: process.env.DATABASE_URL || '',
  }),
  collections: [
    ...wanderwheelCollections,
    Pages,
    Posts,
    BusinessProfiles,
    Media,
    Roles,
    Users,
    LinkChecks,
    LinkCheckRuns,
    SeoReports,
    SeoReportRuns,
    SeoReportResults,
    SeoOpportunities,
    VideoProcessingRuns,
    VideoFrames,
    FrameAnalyses,
    AiModels,
    VideoNarrations,
    ActivityLog,
    ReusableSections,
  ],
  cors: [getRuntimePublicSiteURL(), 'https://payloadcms.3twenty9.com'].filter(
    (url): url is string => Boolean(url) && typeof url === 'string',
  ),
  folders: {
    browseByFolder: false,
  },
  endpoints: [
    deleteJournalEntries,
    runDiscovery,
    ...mobileEndpoints,
    ...adminMigrationEndpoints,
    ...businessProfileEndpoints,
    ...dittofeedEndpoints,
  ],
  globals: [Admin, Design, Header, Footer, IndexPages, MigrationTools, SeoSettings, JellyfinSettings],
  plugins: [...plugins, activityLogPlugin],
  secret: process.env.PAYLOAD_SECRET,
  sharp,
  upload: {
    requestSizeLimit: 6 * 1024 * 1024 * 1024,
    limits: {
      fileSize: 5 * 1024 * 1024 * 1024,
    },
  },
  typescript: {
    outputFile: path.resolve(dirname, 'payload-types.ts'),
  },
  jobs: {
    access: {
      run: ({ req }: { req: PayloadRequest }): boolean => {
        // Allow logged in users to execute this endpoint (default)
        if (req.user) return adminOnly({ req })

        // If there is no logged in user, then check
        // for the Vercel Cron secret to be present as an
        // Authorization header:
        const authHeader = req.headers.get('authorization')
        return (
          Boolean(process.env.CRON_SECRET) && authHeader === `Bearer ${process.env.CRON_SECRET}`
        )
      },
    },
    jobsCollectionOverrides: ({ defaultJobsCollection }) => ({
      ...defaultJobsCollection,
      access: {
        ...defaultJobsCollection.access,
        admin: adminOnly,
        read: adminOnly,
      },
      admin: {
        ...defaultJobsCollection.admin,
        group: 'System',
        hidden: false,
      },
    }),
    autoRun: [
      ...(jobsAutoRunEnabled ? [{ allQueues: true, cron: jobsAutoRunCron }] : []),
      // A separate runner keeps video conversion from waiting behind long jobs.
      ...(journalVideoWorkerEnabled()
        ? [{ queue: JOURNAL_VIDEO_QUEUE, cron: '* * * * *', limit: 1, silent: { info: true } }]
        : []),
    ],
    tasks,
  },
})
