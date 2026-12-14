import React from 'react'

import { BlockContentWrapper } from '@/blocks/BlockContentWrapper'
import { getBlockAspectRatio, type BlockLayoutSettingsInput, type BlockPresentationProps } from '@/utilities/blockPresentation'
import type { BlockAppearanceInput } from '@/utilities/resolveBlockAppearance'
import { cn } from '@/utilities/ui'

type EmbedBlockProps = {
  allowFullScreen?: boolean | null
  allowTransparency?: boolean | null
  appearance?: BlockAppearanceInput | null
  aspectRatio?: '16:9' | '4:3' | '1:1' | '21:9' | 'auto'
  blockType?: 'embed'
  css?: string | null
  disableInnerContainer?: boolean
  embedType?: 'iframeUrl' | 'iframeCode' | 'customHtml'
  html?: string | null
  id?: string
  iframeCode?: string | null
  iframeUrl?: string | null
  layoutSettings?: BlockLayoutSettingsInput | null
  title?: string | null
  width?: 'content' | 'full'
}

const aspectRatioClasses: Record<NonNullable<EmbedBlockProps['aspectRatio']>, string> = {
  '16:9': 'aspect-video',
  '4:3': 'aspect-[4/3]',
  '1:1': 'aspect-square',
  '21:9': 'aspect-[21/9]',
  auto: '',
}

const iframeAttributePattern =
  /([a-zA-Z_:][-a-zA-Z0-9_:.]*)\s*=\s*("([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/g

const getIframeAttributes = (iframeCode?: string | null) => {
  if (!iframeCode) return null

  const iframeMatch = iframeCode.match(/<iframe\b([^>]*)>/i)
  if (!iframeMatch) return null

  const attrs = iframeMatch[1]
  const parsed: Record<string, string> = {}

  for (const match of attrs.matchAll(iframeAttributePattern)) {
    const name = match[1]?.toLowerCase()
    const value = match[3] ?? match[4] ?? match[5] ?? ''

    if (name) {
      parsed[name] = value
    }
  }

  return parsed
}

const buildSrcDoc = (html?: string | null, css?: string | null, allowTransparency?: boolean | null) => {
  const bodyStyles = allowTransparency
    ? 'margin:0;background:transparent;'
    : 'margin:0;background:#fff;'

  return `<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <style>
      html, body { ${bodyStyles} }
      *, *::before, *::after { box-sizing: border-box; }
      ${css ?? ''}
    </style>
  </head>
  <body>
    ${html ?? ''}
  </body>
</html>`
}

export const EmbedBlock: React.FC<EmbedBlockProps> = (props) => {
  const {
    disableInnerContainer,
    id,
    layoutSettings,
    title,
    embedType,
    iframeUrl,
    iframeCode,
    html,
    css,
    allowFullScreen = true,
    allowTransparency = true,
  } = props
  const aspectRatio = getBlockAspectRatio(props as BlockPresentationProps, '16:9') as EmbedBlockProps['aspectRatio']

  const parsedIframeAttributes = embedType === 'iframeCode' ? getIframeAttributes(iframeCode) : null
  const parsedSrc = parsedIframeAttributes?.src
  const src = embedType === 'iframeUrl' ? iframeUrl : parsedSrc
  const srcDoc = embedType === 'customHtml' ? buildSrcDoc(html, css, allowTransparency) : undefined

  if (embedType === 'customHtml' && !html) {
    return null
  }

  if ((embedType === 'iframeUrl' || embedType === 'iframeCode') && !src) {
    return null
  }

  return (
    <BlockContentWrapper
      disableInnerContainer={disableInnerContainer}
      id={id ?? undefined}
      layoutSettings={layoutSettings}
    >
      {title ? <h3 className="mb-4 text-2xl font-semibold">{title}</h3> : null}
      <div
        className={cn(
          'overflow-hidden rounded-2xl border border-border bg-card shadow-sm',
          aspectRatio !== 'auto' && aspectRatioClasses[aspectRatio ?? '16:9'],
        )}
      >
        <iframe
          allow={
            parsedIframeAttributes?.allow ??
            'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share'
          }
          allowFullScreen={allowFullScreen ?? undefined}
          className={cn('w-full border-0', aspectRatio === 'auto' ? 'min-h-[24rem]' : 'h-full')}
          loading="lazy"
          referrerPolicy={
            (parsedIframeAttributes?.referrerpolicy as React.IframeHTMLAttributes<HTMLIFrameElement>['referrerPolicy']) ??
            'strict-origin-when-cross-origin'
          }
          sandbox={
            embedType === 'customHtml'
              ? 'allow-forms allow-modals allow-pointer-lock allow-popups allow-popups-to-escape-sandbox allow-presentation'
              : parsedIframeAttributes?.sandbox
          }
          src={src ?? undefined}
          srcDoc={srcDoc}
          title={title ?? 'Embedded content'}
        />
      </div>
    </BlockContentWrapper>
  )
}
