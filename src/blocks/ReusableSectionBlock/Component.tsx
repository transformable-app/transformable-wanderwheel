import configPromise from '@payload-config'
import { getPayload } from 'payload'
import React from 'react'

import type { ReusableSection } from '@/payload-types'
import { RenderBlocks } from '@/blocks/RenderBlocks'

type Props = { section?: string | ReusableSection | null }

export const ReusableSectionBlock: React.FC<Props> = async ({ section }) => {
  const payload = await getPayload({ config: configPromise })
  const resolved = typeof section === 'object' ? section : section ? await payload.findByID({ collection: 'reusable-sections', id: section, depth: 0, draft: false, overrideAccess: false }) : null

  if (!resolved || resolved._status !== 'published' || !resolved.layout?.length) return null

  return (
    <section className="container">
      {resolved.summary && <p className="mb-4 text-lg text-muted-foreground">{resolved.summary}</p>}
      <RenderBlocks blocks={resolved.layout as Parameters<typeof RenderBlocks>[0]['blocks']} />
    </section>
  )
}
