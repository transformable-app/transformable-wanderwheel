import React from 'react'
import type { Page, Post } from '@/payload-types'

import { BlockContentWrapper } from '@/blocks/BlockContentWrapper'
import { ContentPricing, type ContentPricingPlan } from '@/components/Content/ContentPricing'
import { getBlockColumns, type BlockLayoutSettingsInput, type BlockPresentationProps } from '@/utilities/blockPresentation'
import type { BlockAppearanceInput } from '@/utilities/resolveBlockAppearance'

type PricingBlockProps = {
  appearance?: BlockAppearanceInput | null
  blockType?: 'pricing'
  columns?: string | number
  disableInnerContainer?: boolean
  id?: string
  layoutSettings?: BlockLayoutSettingsInput | null
  plans?: Array<{
    id?: string
    name?: string
    price?: number
    period?: string
    description?: string
    features?: Array<{ feature?: string }>
    highlighted?: boolean
    buttonText?: string
    buttonLink?: {
      type?: 'reference' | 'custom'
      url?: string
      label?: string
      newTab?: boolean
      reference?: {
        relationTo?: 'pages' | 'posts'
        value?: string | number | { slug?: string; id?: string }
      }
    }
  }>
  width?: 'content' | 'full'
}

export const PricingBlock: React.FC<PricingBlockProps> = (props) => {
  const { disableInnerContainer, id, layoutSettings, plans } = props

  if (!plans || plans.length === 0) {
    return null
  }

  const pricingPlans: ContentPricingPlan[] = plans
    .filter((plan) => plan.name && typeof plan.price === 'number')
    .map((plan) => {
      let buttonLink: ContentPricingPlan['buttonLink'] = undefined
      if (plan.buttonLink) {
        const ref = plan.buttonLink.reference
        buttonLink = {
          type: plan.buttonLink.type || 'custom',
          url: plan.buttonLink.url,
          label: plan.buttonLink.label,
          newTab: plan.buttonLink.newTab,
          reference:
            ref &&
            typeof ref.relationTo === 'string' &&
            (ref.relationTo === 'pages' || ref.relationTo === 'posts')
              ? {
                  relationTo: ref.relationTo as 'pages' | 'posts',
                  value: ref.value as Page | Post | string | number,
                }
              : undefined,
        }
      }

      return {
        id: typeof plan.id === 'string' ? plan.id : undefined,
        name: typeof plan.name === 'string' ? plan.name : '',
        price: typeof plan.price === 'number' ? plan.price : 0,
        period: typeof plan.period === 'string' ? plan.period : undefined,
        description: typeof plan.description === 'string' ? plan.description : undefined,
        features: Array.isArray(plan.features)
          ? plan.features
              .map((f) => (typeof f === 'object' && f && 'feature' in f ? f.feature : String(f)))
              .filter((f): f is string => typeof f === 'string')
          : undefined,
        highlighted: Boolean(plan.highlighted),
        buttonText: typeof plan.buttonText === 'string' ? plan.buttonText : undefined,
        buttonLink,
      }
    })

  if (pricingPlans.length === 0) {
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
      <ContentPricing plans={pricingPlans} columns={validColumns} />
    </BlockContentWrapper>
  )
}
