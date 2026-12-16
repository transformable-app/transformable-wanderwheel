import React from 'react'
import { unstable_noStore } from 'next/cache'
import Image from 'next/image'
import configPromise from '@payload-config'
import { getPayload } from 'payload'

import { WanderwheelMark } from '@/components/WanderwheelMark'
import { getServerSideURL } from '@/utilities/getURL'

type AdminIconProps = { className?: string }

const AdminIcon: React.FC<AdminIconProps> = async (props) => {
  unstable_noStore()

  const { className } = props
  const payload = await getPayload({ config: configPromise })
  const adminSettings = await payload.findGlobal({
    slug: 'admin-settings',
    depth: 1,
  })

  const iconMedia = adminSettings?.adminIcon
  const rawUrl =
    iconMedia && typeof iconMedia === 'object' && 'url' in iconMedia
      ? (iconMedia.url as string | null | undefined)
      : null
  const url = rawUrl && String(rawUrl).trim() ? String(rawUrl) : null

  if (url) {
    const serverBase = getServerSideURL()
    const base = url.startsWith('http') ? url : `${serverBase}${url}`
    const updatedAt = adminSettings?.updatedAt
    const src =
      typeof updatedAt === 'string'
        ? `${base}${base.includes('?') ? '&' : '?'}t=${updatedAt}`
        : base
    const iconClassName = ['graphic-icon', className].filter(Boolean).join(' ')
    return (
      <Image
        alt=""
        className={iconClassName}
        height={24}
        style={{
          display: 'block',
          width: 24,
          height: 24,
          objectFit: 'contain',
        }}
        src={src}
        unoptimized
        width={24}
      />
    )
  }

  return (
    <WanderwheelMark
      className={['graphic-icon', 'wanderwheel-admin-icon', className].filter(Boolean).join(' ')}
    />
  )
}

export default AdminIcon
