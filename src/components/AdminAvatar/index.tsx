'use client'

import type { Media, User } from '@/payload-types'

import { useAuth, useConfig } from '@payloadcms/ui'
import { ExternalLink, Github } from 'lucide-react'
import React, { useEffect, useState } from 'react'

const getAvatarLetter = (value?: string | null) => {
  if (!value) return 'U'

  return value.trim().charAt(0).toUpperCase() || 'U'
}

const getAvatarURL = (media: User['profileImage'], serverURL?: string | null) => {
  if (!media || typeof media === 'string') return null

  const image = media as Media
  const candidate = image.sizes?.thumbnail?.url || image.thumbnailURL || image.url

  if (!candidate) return null
  if (candidate.startsWith('http://') || candidate.startsWith('https://')) return candidate

  const origin = serverURL?.trim().replace(/\/+$/, '') || ''
  return origin ? `${origin}${candidate}` : candidate
}

const getSiteURL = (serverURL?: string | null) => {
  const trimmed = serverURL?.trim()
  if (trimmed) return trimmed.replace(/\/+$/, '')
  return '/'
}

const avatarWrapperStyle: React.CSSProperties = {
  alignItems: 'center',
  display: 'inline-flex',
  gap: 8,
}

const avatarBaseStyle: React.CSSProperties = {
  alignItems: 'center',
  background: 'var(--theme-elevation-150)',
  border: '1px solid var(--theme-elevation-250)',
  borderRadius: '9999px',
  color: 'var(--theme-text)',
  display: 'inline-flex',
  fontSize: '0.75rem',
  fontWeight: 600,
  height: 32,
  justifyContent: 'center',
  overflow: 'hidden',
  textTransform: 'uppercase',
  width: 32,
}

const siteLinkStyle: React.CSSProperties = {
  alignItems: 'center',
  background: 'transparent',
  border: '1px solid var(--theme-elevation-250)',
  borderRadius: '9999px',
  color: 'var(--theme-text)',
  cursor: 'pointer',
  display: 'inline-flex',
  height: 32,
  justifyContent: 'center',
  padding: 0,
  width: 32,
}

const imageStyle: React.CSSProperties = {
  display: 'block',
  height: '100%',
  objectFit: 'cover',
  width: '100%',
}

const AdminAvatar: React.FC = () => {
  const { user } = useAuth<User>()
  const {
    config: { serverURL },
  } = useConfig()

  const [runtimeLiveSiteUrl, setRuntimeLiveSiteUrl] = useState<string | null>(null)
  const [browserOrigin, setBrowserOrigin] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    setBrowserOrigin(window.location.origin.replace(/\/+$/, ''))
    void fetch('/api/admin-live-site-url', { credentials: 'same-origin', cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { url?: string } | null) => {
        if (cancelled || !data?.url || typeof data.url !== 'string') return
        setRuntimeLiveSiteUrl(data.url.replace(/\/+$/, ''))
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [])

  const imageURL = getAvatarURL(user?.profileImage, serverURL)
  const fallback = getAvatarLetter(user?.name || user?.email)
  const siteURL = runtimeLiveSiteUrl ?? browserOrigin ?? getSiteURL(serverURL)
  const previewHomeURL = '/api/admin-page-preview?slug=home'
  const openSite = (event: React.MouseEvent<HTMLButtonElement>) => {
    event.preventDefault()
    event.stopPropagation()
    window.open(previewHomeURL, '_blank', 'noopener,noreferrer')
  }
  const openGitHub = (event: React.MouseEvent<HTMLAnchorElement>) => {
    event.preventDefault()
    event.stopPropagation()
    window.open('https://github.com/transformable-app/transformable-wanderwheel', '_blank', 'noopener,noreferrer')
  }

  const avatar = imageURL ? (
    <span aria-label="Account" style={avatarBaseStyle}>
      {/* eslint-disable-next-line @next/next/no-img-element -- imageURL may be remote/unoptimized (admin avatar) */}
      <img alt={user?.name || user?.email || 'Account'} src={imageURL} style={imageStyle} />
    </span>
  ) : (
    <span aria-label="Account" style={avatarBaseStyle}>
      {fallback}
    </span>
  )

  return (
    <span style={avatarWrapperStyle}>
      <a
        aria-label="Open Wanderwheel on GitHub"
        href="https://github.com/transformable-app/transformable-wanderwheel"
        onClick={openGitHub}
        rel="noopener noreferrer"
        style={siteLinkStyle}
        target="_blank"
        title="Wanderwheel on GitHub"
      >
        <Github aria-hidden="true" size={16} strokeWidth={2} />
      </a>
      <button
        aria-label={`Open live site: ${siteURL}`}
        onClick={openSite}
        style={siteLinkStyle}
        title="Open live site"
        type="button"
      >
        <ExternalLink aria-hidden="true" size={16} strokeWidth={2} />
      </button>
      {avatar}
    </span>
  )
}

export default AdminAvatar
