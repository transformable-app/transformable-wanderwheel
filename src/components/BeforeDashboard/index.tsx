import { Banner } from '@payloadcms/ui/elements/Banner'
import { unstable_noStore as noStore } from 'next/cache'
import React from 'react'

import configPromise from '@payload-config'
import { getPayload } from 'payload'
import { resolvePublicSiteURL } from '@/utilities/resolvePublicSiteURL'
import RichText from '@/components/RichText'
import { ClearWanderwheelCache } from '@/components/Admin/DeleteJournalEntries'
import { RunDiscoveryButton } from '@/components/Admin/RunDiscoveryButton'
import { SyncBusinessProfilesAllButton } from '@/components/Admin/SyncBusinessProfilesAllButton'
import './index.scss'

const baseClass = 'before-dashboard'

function hasLexicalTextContent(node: { children?: unknown[]; text?: string }): boolean {
  if (typeof node.text === 'string' && node.text.trim().length > 0) return true
  if (Array.isArray(node.children)) {
    return node.children.some((child) => hasLexicalTextContent(child as { children?: unknown[]; text?: string }))
  }
  return false
}

const BeforeDashboard: React.FC = async () => {
  noStore()

  const payload = await getPayload({ config: configPromise })
  const adminSettings = await payload.findGlobal({
    slug: 'admin-settings',
    depth: 0,
  })

  const siteURL = await resolvePublicSiteURL()

  const bannerStyle: React.CSSProperties & Record<string, string> = {}
  if (adminSettings?.bannerBg) bannerStyle['--banner-bg'] = adminSettings.bannerBg
  if (adminSettings?.bannerText) bannerStyle['--banner-text'] = adminSettings.bannerText
  if (adminSettings?.bannerLink) bannerStyle['--banner-link'] = adminSettings.bannerLink
  if (adminSettings?.bannerLink) bannerStyle['--banner-link-hover'] = adminSettings.bannerLink
  if (adminSettings?.bannerBgDark) bannerStyle['--banner-bg-dark'] = adminSettings.bannerBgDark
  if (adminSettings?.bannerTextDark) bannerStyle['--banner-text-dark'] = adminSettings.bannerTextDark
  if (adminSettings?.bannerLinkDark) bannerStyle['--banner-link-dark'] = adminSettings.bannerLinkDark

  const bannerExtraContent = adminSettings?.dashboardBannerExtraContent
  const hasBannerExtra =
    bannerExtraContent?.root &&
    Array.isArray(bannerExtraContent.root.children) &&
    bannerExtraContent.root.children.length > 0 &&
    hasLexicalTextContent(bannerExtraContent.root as { children?: unknown[]; text?: string })

  return (
    <div className={baseClass} style={Object.keys(bannerStyle).length > 0 ? bannerStyle : undefined}>
      <Banner className={`${baseClass}__banner`} type="success">
        <h4>
          Welcome to your CMS dashboard for{' '}
          <a href={siteURL} target="_blank" rel="noopener noreferrer">
            {siteURL}
          </a>
          !
        </h4>
        {hasBannerExtra ? (
          <div className={`${baseClass}__banner-extra`}>
            <RichText data={bannerExtraContent as never} enableGutter={false} enableProse={true} />
          </div>
        ) : null}
      </Banner>
      <RunDiscoveryButton />
      <ClearWanderwheelCache />
      <div className={`${baseClass}__sync`}>
        <div className={`${baseClass}__sync-button`}>
          <SyncBusinessProfilesAllButton />
        </div>
      </div>
    </div>
  )
}

export default BeforeDashboard
