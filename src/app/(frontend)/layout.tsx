import type { Metadata } from 'next'
import Script from 'next/script'

import { Anton, Inter, Roboto } from 'next/font/google'
import { cn } from '@/utilities/ui'
import { GeistMono } from 'geist/font/mono'
import { GeistSans } from 'geist/font/sans'
import React from 'react'

const anton = Anton({ weight: '400', subsets: ['latin'], variable: '--font-anton' })
const inter = Inter({ weight: ['600', '700'], subsets: ['latin'], variable: '--font-inter' })
const roboto = Roboto({
  weight: ['400', '500', '700'],
  subsets: ['latin'],
  variable: '--font-roboto',
})

import { AdminBar } from '@/components/AdminBar'
import { DittofeedPageTracker } from '@/components/DittofeedPageTracker'
import { Header } from '@/Header/Component'
import { Providers } from '@/providers'
import { InitTheme } from '@/providers/Theme/InitTheme'
import { mergeOpenGraph } from '@/utilities/mergeOpenGraph'
import { draftMode } from 'next/headers'
import { getCachedGlobal } from '@/utilities/getGlobals'
import { buildDesignCSS } from '@/Design/buildDesignCSS'

import './globals.css'
import { getServerSideURL } from '@/utilities/getURL'
import { getMediaUrl } from '@/utilities/getMediaUrl'
import { renderHeadMarkup } from '@/utilities/renderHeadMarkup'
import { skipDockerStaticGeneration } from '@/utilities/skipDockerStaticGeneration'
import type { Design as DesignType, Footer as FooterType, Header as HeaderType } from '@/payload-types'

// CMS pages depend on request cookies and headers for previews and authentication.
// Keep Docker builds and runtime requests on the same rendering path.
export const dynamic = 'force-dynamic'

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  await skipDockerStaticGeneration()

  const { isEnabled } = await draftMode()
  const headerData: HeaderType = await getCachedGlobal('header', 1)()
  const footerData = (await getCachedGlobal('footer', 1)()) as FooterType
  const designData: DesignType = await getCachedGlobal('design', 0)()

  const metaTags = headerData?.metaTags || null
  const headerScripts = headerData?.headerScripts || null
  const designCSS = buildDesignCSS(designData)

  // Get favicon URL from Header global or fall back to default
  const favicon =
    headerData?.favicon && typeof headerData.favicon === 'object' && 'url' in headerData.favicon
      ? getMediaUrl(headerData.favicon.url as string)
      : null

  // Get apple touch icon URL from Header global if available
  const appleTouchIcon =
    headerData?.appleTouchIcon &&
    typeof headerData.appleTouchIcon === 'object' &&
    'url' in headerData.appleTouchIcon
      ? getMediaUrl(headerData.appleTouchIcon.url as string)
      : null

  // Determine favicon type and add cache busting
  // Use the header's updatedAt timestamp for cache busting (changes when favicon is updated)
  const faviconCacheBuster = headerData?.updatedAt
    ? new Date(headerData.updatedAt).getTime()
    : Date.now()

  const faviconUrl = favicon
    ? `${favicon}${favicon.includes('?') ? '&' : '?'}v=${faviconCacheBuster}`
    : '/favicon.ico'
  const faviconIsSvg = faviconUrl.includes('.svg')
  const hasCustomFavicon = favicon !== null

  return (
    <html
      className={cn(
        GeistSans.variable,
        GeistMono.variable,
        anton.variable,
        inter.variable,
        roboto.variable,
      )}
      lang="en"
      suppressHydrationWarning
    >
      <head>
        <InitTheme />
        {hasCustomFavicon ? (
          <>
            {faviconIsSvg ? (
              <link href={faviconUrl} rel="icon shortcut" type="image/svg+xml" />
            ) : (
              <link href={faviconUrl} rel="icon shortcut" sizes="32x32" />
            )}
          </>
        ) : (
          <>
            <link href="/favicon.ico" rel="icon" sizes="32x32" />
            <link href="/favicon.svg" rel="icon shortcut" type="image/svg+xml" />
          </>
        )}
        {appleTouchIcon && <link href={appleTouchIcon} rel="apple-touch-icon" />}
        {renderHeadMarkup(metaTags)}
        {renderHeadMarkup(headerScripts)}
        <style id="design-settings" dangerouslySetInnerHTML={{ __html: designCSS }} />
      </head>
      <body className="wanderwheel-cms">
        <React.Suspense fallback={null}>
          <DittofeedPageTracker settings={footerData?.dittofeedTracking} />
        </React.Suspense>
        <Script id="userway-widget" strategy="afterInteractive">
          {`(function(d){var s = d.createElement("script");s.setAttribute("data-account", "Zn38D2Kjxx");s.setAttribute("data-position", 5);s.setAttribute("src", "https://cdn.userway.org/widget.js");(d.body || d.head).appendChild(s);})(document)`}
        </Script>
        <Providers>
          <AdminBar
            adminBarProps={{
              preview: isEnabled,
            }}
          />

          <Header />
          {children}
        </Providers>
      </body>
    </html>
  )
}

export async function generateMetadata(): Promise<Metadata> {
  await skipDockerStaticGeneration()

  const headerData: HeaderType = await getCachedGlobal('header', 1)()

  // Get favicon URL from Header global
  const favicon =
    headerData?.favicon && typeof headerData.favicon === 'object' && 'url' in headerData.favicon
      ? getMediaUrl(headerData.favicon.url as string)
      : null

  // Get apple touch icon URL from Header global if available
  const appleTouchIcon =
    headerData?.appleTouchIcon &&
    typeof headerData.appleTouchIcon === 'object' &&
    'url' in headerData.appleTouchIcon
      ? getMediaUrl(headerData.appleTouchIcon.url as string)
      : null

  // Add cache busting to favicon
  // Use the header's updatedAt timestamp for cache busting (changes when favicon is updated)
  const faviconCacheBuster = headerData?.updatedAt
    ? new Date(headerData.updatedAt).getTime()
    : Date.now()

  const icons: Metadata['icons'] = {}

  if (favicon) {
    const faviconUrl = `${favicon}${favicon.includes('?') ? '&' : '?'}v=${faviconCacheBuster}`
    if (faviconUrl.includes('.svg')) {
      icons.icon = { url: faviconUrl, type: 'image/svg+xml' }
    } else {
      icons.icon = { url: faviconUrl, sizes: '32x32' }
    }
    icons.shortcut = faviconUrl
  } else {
    icons.icon = [
      { url: '/favicon.ico', sizes: '32x32' },
      { url: '/favicon.svg', type: 'image/svg+xml' },
    ]
    icons.shortcut = '/favicon.svg'
  }

  if (appleTouchIcon) {
    icons.apple = appleTouchIcon
  }

  return {
    metadataBase: new URL(getServerSideURL()),
    icons,
    openGraph: mergeOpenGraph(),
    twitter: {
      card: 'summary_large_image',
      creator: '@payloadcms',
    },
  }
}
