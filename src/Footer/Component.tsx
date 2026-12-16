import { getCachedGlobal } from '@/utilities/getGlobals'
import Link from 'next/link'
import React from 'react'
import {
  Facebook,
  Twitter,
  Instagram,
  Linkedin,
  Youtube,
  Github,
  Mail,
  Globe,
  Music,
  MessageCircle,
  Send,
} from 'lucide-react'

import type { Footer } from '@/payload-types'

import { ThemeSelector } from '@/providers/Theme/ThemeSelector'
import { CMSLink } from '@/components/Link'
import { Logo } from '@/components/Logo/Logo'
import { Media } from '@/components/Media'

const socialIconMap: Record<string, React.ComponentType<{ className?: string }>> = {
  facebook: Facebook,
  twitter: Twitter,
  instagram: Instagram,
  linkedin: Linkedin,
  youtube: Youtube,
  github: Github,
  tiktok: Music,
  pinterest: Send,
  snapchat: MessageCircle,
  discord: MessageCircle,
  email: Mail,
  website: Globe,
}

export async function Footer() {
  const footerData = (await getCachedGlobal('footer', 1)()) as Footer

  const navItems = footerData?.navItems || []
  const socialIcons = footerData?.socialIcons || []
  const jsonLd = footerData?.jsonLd || null

  return (
    <>
      {jsonLd && (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: typeof jsonLd === 'string' ? jsonLd : JSON.stringify(jsonLd),
          }}
        />
      )}
      <footer className="mt-auto border-t border-[#3d3520] bg-[#271d02] text-white">
        <div className="container pt-6 md:hidden">
          <a
            href="https://transformable.app/"
            className="flex items-center justify-center gap-2 rounded-xl border border-white/20 bg-white/10 px-4 py-3 text-center text-sm font-semibold text-white transition-colors hover:bg-white/15"
          >
            <span aria-hidden="true">📱</span>
            <span>Host with transformable.app</span>
          </a>
        </div>
        <div className="container py-8 gap-8 flex flex-col md:flex-row md:justify-between">
          <Link className="flex items-center justify-center md:justify-start" href="/">
            {footerData?.logo && typeof footerData.logo === 'object' ? (
              <Media
                resource={footerData.logo}
                imgClassName="max-w-[9.375rem] w-full h-[34px]"
                priority
                loading="eager"
              />
            ) : (
              <Logo />
            )}
          </Link>

          <div className="flex flex-col-reverse items-center md:items-start md:flex-row gap-4 md:items-center">
            <div className="[&_*]:!text-white">
              <ThemeSelector />
            </div>
            <div className="flex flex-col md:flex-row items-center gap-4">
              <nav className="flex flex-col md:flex-row gap-4">
                {navItems.map(({ link }, i) => {
                  return <CMSLink className="text-white" key={i} {...link} />
                })}
              </nav>
              {socialIcons.length > 0 && (
                <div className="flex items-center gap-3">
                  {socialIcons.map((social, i) => {
                    if (!social?.platform || !social?.url) return null
                    const IconComponent = socialIconMap[social.platform] || Globe
                    return (
                      <a
                        key={i}
                        href={social.url}
                        target={social.newTab ? '_blank' : '_self'}
                        rel={social.newTab ? 'noopener noreferrer' : undefined}
                        className="text-white hover:text-gray-300 transition-colors"
                        aria-label={social.platform}
                      >
                        <IconComponent className="w-5 h-5" />
                      </a>
                    )
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      </footer>
    </>
  )
}
