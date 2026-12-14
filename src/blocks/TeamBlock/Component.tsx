import React from 'react'
import type { DefaultTypedEditorState } from '@payloadcms/richtext-lexical'

import { BlockContentWrapper } from '@/blocks/BlockContentWrapper'
import { ContentTeam, type ContentTeamMember } from '@/components/Content/ContentTeam'
import RichText from '@/components/RichText'
import {
  getBlockColumns,
  getBlockVariant,
  type BlockLayoutSettingsInput, type BlockPresentationProps,
} from '@/utilities/blockPresentation'
import type { BlockAppearanceInput } from '@/utilities/resolveBlockAppearance'

type TeamBlockProps = {
  appearance?: BlockAppearanceInput | null
  blockType?: 'team'
  columns?: string | number
  disableInnerContainer?: boolean
  id?: string
  layout?: 'grid' | 'list'
  layoutSettings?: BlockLayoutSettingsInput | null
  members?: Array<{
    id?: string
    name?: string
    role?: string
    bio?: DefaultTypedEditorState
    image?: string | { url?: string }
    email?: string
    socialLinks?: Array<{
      platform?: string
      url?: string
    }>
  }>
  width?: 'content' | 'full'
}

export const TeamBlock: React.FC<TeamBlockProps> = (props) => {
  const { disableInnerContainer, id, members, layoutSettings } = props
  const layout = getBlockVariant(props as BlockPresentationProps, 'grid') as 'grid' | 'list'

  if (!members || members.length === 0) {
    return null
  }

  const teamMembers: ContentTeamMember[] = members
    .filter((member) => member.name && member.role)
    .map((member) => ({
      id: typeof member.id === 'string' ? member.id : undefined,
      name: typeof member.name === 'string' ? member.name : '',
      role: typeof member.role === 'string' ? member.role : '',
      bio: member.bio ? <RichText data={member.bio} enableGutter={false} /> : undefined,
      image:
        typeof member.image === 'object' && member.image && 'url' in member.image
          ? (member.image.url as string)
          : undefined,
      email: typeof member.email === 'string' ? member.email : undefined,
      socialLinks: Array.isArray(member.socialLinks)
        ? member.socialLinks
            .map((link) => {
              if (typeof link === 'object' && link && 'platform' in link && 'url' in link) {
                return {
                  platform: typeof link.platform === 'string' ? link.platform : '',
                  url: typeof link.url === 'string' ? link.url : '',
                }
              }
              return null
            })
            .filter((link): link is { platform: string; url: string } => link !== null)
        : undefined,
    }))

  if (teamMembers.length === 0) {
    return null
  }

  const columnsNum = parseInt(getBlockColumns(props as BlockPresentationProps), 10)
  const validColumns = (columnsNum >= 2 && columnsNum <= 4 ? columnsNum : 3) as 2 | 3 | 4

  return (
    <BlockContentWrapper
      disableInnerContainer={disableInnerContainer}
      id={id ?? undefined}
      layoutSettings={layoutSettings}
    >
      <ContentTeam members={teamMembers} columns={validColumns} layout={layout} />
    </BlockContentWrapper>
  )
}
