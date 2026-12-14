'use client'

import { Banner } from '@payloadcms/ui/elements/Banner'
import React from 'react'

import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'

export type TabsBlockPreviewProps = {
  heading?: string
  highlightedHeading?: string
  items?: Array<{
    id?: string
    title?: string
    summary?: string
    content?: unknown
  }>
  defaultTab?: string
  width?: 'content' | 'full'
}

export const TabsBlockPreview: React.FC<TabsBlockPreviewProps> = (props) => {
  const { heading, highlightedHeading, items = [], defaultTab, width = 'content' } = props

  if (!items || items.length === 0) {
    return (
      <Banner type="info">
        <p>No tabs configured. Add tabs to see the preview.</p>
      </Banner>
    )
  }

  const tabItems = items.map((item, index) => ({
    id: typeof item.id === 'string' ? item.id : `tab-${index}`,
    title: typeof item.title === 'string' ? item.title : 'Untitled Tab',
    summary: typeof item.summary === 'string' ? item.summary : undefined,
    content:
      typeof item.content === 'string' && item.content.trim().length > 0
        ? item.content
        : 'Rich text content',
  }))

  const initialTab = defaultTab || tabItems[0]?.id

  return (
    <div className="p-4">
      <Banner type="success" className="mb-4">
        <p>
          Tabs Section Preview ({items.length} tabs) - Width: {width === 'content' ? 'Content' : 'Full'}
        </p>
      </Banner>
      <div className={width === 'content' ? 'mx-auto max-w-[1200px]' : 'w-full'}>
        <div className="space-y-8 rounded-[1.5rem] bg-[#ede2c2] p-6">
          {(heading || highlightedHeading) && (
            <div className="space-y-2">
              {heading && <h3 className="text-3xl font-black uppercase leading-none md:text-5xl">{heading}</h3>}
              {highlightedHeading && (
                <p className="text-3xl font-black uppercase leading-none text-[#ff5a00] md:text-5xl">
                  {highlightedHeading}
                </p>
              )}
            </div>
          )}

          <Tabs defaultValue={initialTab} orientation="vertical" className="grid gap-6 lg:grid-cols-[24rem_minmax(0,1fr)]">
            <TabsList className="h-auto w-full flex-col gap-3 bg-transparent p-0">
              {tabItems.map((item) => (
                <TabsTrigger
                  key={item.id}
                  value={item.id}
                  className="group w-full items-start justify-start rounded-[1.5rem] px-6 py-5 text-left uppercase tracking-[0.08em] text-[#f2e8cd] data-[state=active]:bg-[#ff5a00] data-[state=inactive]:bg-[#221900]"
                >
                  <div className="w-full">
                    <div className="flex items-center gap-2 text-xl font-semibold leading-none">
                      <span className="group-data-[state=active]:hidden">+</span>
                      <span className="hidden group-data-[state=active]:inline">-</span>
                      <span>{item.title}</span>
                    </div>
                    {item.summary && (
                      <p className="mt-2 hidden text-sm normal-case tracking-normal group-data-[state=active]:block">
                        {item.summary}
                      </p>
                    )}
                  </div>
                </TabsTrigger>
              ))}
            </TabsList>

            <div className="text-base font-medium leading-relaxed text-[#1a1a1a] md:text-xl">
              {tabItems.map((item) => (
                <TabsContent key={item.id} value={item.id} className="mt-0">
                  {item.content}
                </TabsContent>
              ))}
            </div>
          </Tabs>
        </div>
      </div>
    </div>
  )
}

export default TabsBlockPreview
