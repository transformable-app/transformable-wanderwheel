import React from 'react'
import type { DefaultTypedEditorState } from '@payloadcms/richtext-lexical'

import { BlockContentWrapper } from '@/blocks/BlockContentWrapper'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import RichText from '@/components/RichText'
import type { BlockLayoutSettingsInput } from '@/utilities/blockPresentation'
import type { BlockAppearanceInput } from '@/utilities/resolveBlockAppearance'

type TabsBlockProps = {
  appearance?: BlockAppearanceInput | null
  blockType?: 'tabs'
  defaultTab?: string
  disableInnerContainer?: boolean
  heading?: string
  highlightedHeading?: string
  id?: string
  items?: Array<{
    id?: string
    title?: string
    summary?: string
    content?: DefaultTypedEditorState
  }>
  layoutSettings?: BlockLayoutSettingsInput | null
  width?: 'content' | 'full'
}

export const TabsBlock: React.FC<TabsBlockProps> = (props) => {
  const { disableInnerContainer, id, heading, highlightedHeading, items, defaultTab, layoutSettings } =
    props

  if (!items || items.length === 0) {
    return null
  }

  const tabItems = items
    .filter((item) => item.content)
    .map((item, index) => ({
      id: typeof item.id === 'string' ? item.id : `tab-${index}`,
      title: typeof item.title === 'string' ? item.title : `Tab ${index + 1}`,
      summary: typeof item.summary === 'string' ? item.summary : undefined,
      content: item.content ? <RichText data={item.content} enableGutter={false} /> : null,
    }))

  if (tabItems.length === 0) {
    return null
  }

  const initialTab = defaultTab || tabItems[0]?.id

  return (
    <BlockContentWrapper
      disableInnerContainer={disableInnerContainer}
      id={id ?? undefined}
      layoutSettings={layoutSettings}
    >
      <div className="grid gap-10">
        {(heading || highlightedHeading) && (
          <div className="space-y-2">
            {heading && (
              <h2 className="text-4xl font-anton font-normal uppercase leading-[0.95] tracking-tight md:text-7xl">
                {heading}
              </h2>
            )}
            {highlightedHeading && (
              <p className="text-4xl font-anton font-normal uppercase leading-[0.95] tracking-tight text-[hsl(var(--block-accent))] md:text-7xl">
                {highlightedHeading}
              </p>
            )}
          </div>
        )}

        <Tabs
          defaultValue={initialTab}
          orientation="vertical"
          className="grid gap-8 lg:grid-cols-[30rem_minmax(0,1fr)]"
        >
          <TabsList className="h-auto w-full flex-col gap-4 bg-transparent p-0">
            {tabItems.map((item) => (
              <TabsTrigger
                key={item.id}
                value={item.id}
                className="group w-full items-start justify-start rounded-[2rem] px-8 py-7 text-left uppercase tracking-[0.08em] text-[hsl(var(--block-tab-foreground))] data-[state=active]:bg-[hsl(var(--block-tab-active))] data-[state=inactive]:bg-[hsl(var(--block-tab-inactive))] data-[state=active]:text-[hsl(var(--block-tab-foreground))]"
              >
                <div className="w-full">
                  <div className="flex items-center gap-3 text-[1.75rem] font-semibold leading-none md:text-[2rem]">
                    <span className="group-data-[state=active]:hidden">+</span>
                    <span className="hidden group-data-[state=active]:inline">-</span>
                    <span>{item.title}</span>
                  </div>
                  {item.summary && (
                    <p className="mt-3 hidden text-base normal-case tracking-normal text-[hsl(var(--block-tab-foreground))] group-data-[state=active]:block">
                      {item.summary}
                    </p>
                  )}
                </div>
              </TabsTrigger>
            ))}
          </TabsList>

          <div>
            {tabItems.map((item) => (
              <TabsContent key={item.id} value={item.id} className="mt-0">
                <div className="text-lg leading-relaxed md:text-2xl md:leading-[1.45]">
                  {item.content}
                </div>
              </TabsContent>
            ))}
          </div>
        </Tabs>
      </div>
    </BlockContentWrapper>
  )
}
