import React from 'react'
import { unstable_noStore } from 'next/cache'
import Image from 'next/image'
import configPromise from '@payload-config'
import { getPayload } from 'payload'

import { WanderwheelMark } from '@/components/WanderwheelMark'
import { getServerSideURL } from '@/utilities/getURL'

const AdminLogo: React.FC = async () => {
  unstable_noStore()

  const payload = await getPayload({ config: configPromise })
  const adminSettings = await payload.findGlobal({
    slug: 'admin-settings',
    depth: 1,
  })

  const logoMedia = adminSettings?.loginLogo
  const url =
    logoMedia && typeof logoMedia === 'object' && 'url' in logoMedia
      ? (logoMedia.url as string)
      : null

  if (url) {
    const src = url.startsWith('http') ? url : `${getServerSideURL()}${url}`
    return (
      <Image
        alt=""
        className="graphic-logo"
        height={44}
        style={{ maxWidth: '100%', height: 'auto' }}
        src={src}
        unoptimized
        width={193}
      />
    )
  }

  return (
    <span className="graphic-logo inline-flex items-center gap-2">
      <WanderwheelMark className="h-8 w-auto" />
      <span className="text-lg font-bold tracking-tight">Wanderwheel</span>
    </span>
  )
}

export default AdminLogo
