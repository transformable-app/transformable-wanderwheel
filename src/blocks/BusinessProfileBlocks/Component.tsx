import React from 'react'

import {
  BUSINESS_INFO_LINK_ROWS,
  BUSINESS_INFO_ROW_KEYS,
  businessInfoRowLabels,
} from './businessInfoFields'
import type { BusinessInfoRowKey } from './businessInfoFields'
import RichText from '@/components/RichText'
import { coerceMaxPhotosToScrape } from '@/utilities/businessProfileSync/coerceMaxPhotosToScrape'
import {
  BusinessServicesTabs,
  type DescriptionTabGroup,
} from './BusinessServicesTabs'
import { BusinessLeafletMap } from './BusinessLeafletMap'
import { BusinessPhotosGrid, type BusinessPhotosGridItem } from './BusinessPhotosGrid'
import { blockPresentationStyles } from '@/blocks/BlockPresentationShell'
import {
  BusinessProfileSectionShell,
  getBusinessProfileGridColumns,
  getBusinessProfileVariant,
  type BusinessProfileLayoutSettingsInput,
} from './BusinessProfileSectionShell'
import { Media } from '@/components/Media'
import type { BlockAppearanceInput } from '@/utilities/resolveBlockAppearance'
import type { Media as MediaType } from '@/payload-types'
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '@/components/ui/accordion'
import {
  Carousel,
  CarouselContent,
  CarouselItem,
  CarouselNext,
  CarouselPrevious,
} from '@/components/ui/carousel'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { getMediaUrl } from '@/utilities/getMediaUrl'
import { cn } from '@/utilities/ui'
import { Star } from 'lucide-react'

type BusinessSectionBlockProps = {
  aboutBusiness?: unknown
  appearance?: BlockAppearanceInput | null
  heading?: string
  id?: string
  items?: Array<{
    description?: string | null
    image?: MediaType | number | string | null
    imageUrl?: string | null
    label?: string | null
    reviewKey?: string | null
    serviceItemKey?: string | null
    serviceTab?: 'amenity' | 'menu' | 'service' | null
    photoKey?: string | null
    show?: boolean | null
    url?: string | null
    value?: string | null
  }> | null
  layoutSettings?: BusinessProfileLayoutSettingsInput | null
  minimumRating?: number | null
  /** Business Photos: caps scrape count and public grid (first N visible photos) */
  maxPhotosToScrape?: number | null
  rawSection?: unknown
  summary?: unknown
  sync?: {
    lastSyncedAt?: string | null
    profile?: unknown
  } | null
}

const getObject = (value: unknown): Record<string, unknown> | undefined =>
  value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined

const getBoolean = (value: unknown): boolean | undefined =>
  typeof value === 'boolean' ? value : undefined

const getNumber = (value: unknown): number | undefined =>
  typeof value === 'number' && Number.isFinite(value) ? value : undefined

const getString = (value: unknown): string | undefined =>
  typeof value === 'string' && value.trim() ? value.trim() : undefined

const getStringArray = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((entry): entry is string => typeof entry === 'string') : []

/** Parses synced review row text such as "4 stars" or "4.5 stars" */
const parseReviewStarRating = (value: string | null | undefined): number | undefined => {
  if (!value || typeof value !== 'string') return undefined
  const match = value.trim().match(/^(\d+(?:\.\d+)?)\s*stars?$/i)
  if (!match) return undefined
  const n = Number.parseFloat(match[1])
  if (!Number.isFinite(n)) return undefined
  return Math.min(5, Math.max(0, n))
}

const StarRating: React.FC<{
  className?: string
  label?: string
  rating: number
  size?: 'md' | 'sm'
}> = ({ className, label, rating, size = 'sm' }) => {
  const clamped = Math.min(5, Math.max(0, rating))
  const starClass = size === 'md' ? 'h-6 w-6' : 'h-4 w-4'

  return (
    <div
      aria-label={label ?? `${clamped.toFixed(1)} out of 5 stars`}
      className={cn('flex gap-0.5', className)}
      role="img"
    >
      {[0, 1, 2, 3, 4].map((i) => {
        const fill = Math.min(1, Math.max(0, clamped - i))
        return (
          <div className={cn('relative shrink-0', starClass)} key={i}>
            <Star
              aria-hidden
              className={cn(starClass, 'text-muted-foreground/35')}
              fill="none"
              strokeWidth={1.5}
            />
            <div
              aria-hidden
              className="absolute inset-0 overflow-hidden text-amber-500"
              style={{ width: `${fill * 100}%` }}
            >
              <Star className={cn(starClass, 'fill-amber-500 text-amber-500')} strokeWidth={0} />
            </div>
          </div>
        )
      })}
    </div>
  )
}

const getCoordinates = (value: unknown): { lat: number; lng: number } | undefined => {
  const coordinates = getObject(value)
  const lat = getNumber(coordinates?.lat)
  const lng = getNumber(coordinates?.lng)

  return lat !== undefined && lng !== undefined ? { lat, lng } : undefined
}

type PopularTimesDay = {
  data: number[]
  name: string
}

const dayOrder = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']

const getTodayName = (date = new Date()): string =>
  new Intl.DateTimeFormat('en-US', { weekday: 'long' }).format(date)

const getDayOrderIndex = (dayName: string): number => {
  const index = dayOrder.findIndex((day) => day.toLowerCase() === dayName.toLowerCase())
  return index === -1 ? Number.POSITIVE_INFINITY : index
}

const getHoursEntryDayOrderIndex = (entry: string): number => {
  const dayName = entry.split(':', 1)[0]?.trim()
  return dayName ? getDayOrderIndex(dayName) : Number.POSITIVE_INFINITY
}

const sortHoursEntries = (entries: string[]): string[] =>
  entries
    .map((entry, index) => ({ entry, index }))
    .sort((a, b) => {
      const dayDiff = getHoursEntryDayOrderIndex(a.entry) - getHoursEntryDayOrderIndex(b.entry)
      return dayDiff || a.index - b.index
    })
    .map(({ entry }) => entry)

const isTodayHoursEntry = (entry: string, todayName: string): boolean =>
  entry.trim().toLowerCase().startsWith(`${todayName.toLowerCase()}:`)

const isPopularTimesDay = (value: unknown): value is PopularTimesDay => {
  const day = getObject(value)

  return (
    typeof day?.name === 'string' &&
    Array.isArray(day.data) &&
    day.data.some((entry) => typeof entry === 'number' && Number.isFinite(entry))
  )
}

const getPopularTimesDays = (value: unknown): PopularTimesDay[] => {
  if (!Array.isArray(value)) return []

  return value
    .filter(isPopularTimesDay)
    .map((day) => ({
      data: Array.from({ length: 24 }, (_, hour) => {
        const value = day.data[hour]
        return typeof value === 'number' && Number.isFinite(value)
          ? Math.max(0, Math.min(100, value))
          : 0
      }),
      name: day.name,
    }))
    .sort((a, b) => getDayOrderIndex(a.name) - getDayOrderIndex(b.name))
}

const formatHour = (hour: number): string => {
  if (hour === 0) return '12a'
  if (hour < 12) return `${hour}a`
  if (hour === 12) return '12p'
  return `${hour - 12}p`
}

const getPopularityComparisonLabel = ({
  currentPopularity,
  typicalPopularity,
}: {
  currentPopularity: number
  typicalPopularity?: number
}): string | undefined => {
  if (typicalPopularity === undefined) return undefined
  if (currentPopularity > typicalPopularity) return 'Busier than usual'
  if (currentPopularity < typicalPopularity) return 'Less busy than usual'
  return 'As busy as usual'
}

const formatLastUpdatedAt = (timestamp?: string | null): string | undefined => {
  if (!timestamp) return undefined

  const date = new Date(timestamp)
  if (Number.isNaN(date.getTime())) return undefined

  const diffSeconds = Math.round((date.getTime() - Date.now()) / 1000)
  const absSeconds = Math.abs(diffSeconds)
  const formatter = new Intl.RelativeTimeFormat('en-US', { numeric: 'auto' })

  if (absSeconds < 60) return 'just now'
  if (absSeconds < 60 * 60) return formatter.format(Math.round(diffSeconds / 60), 'minute')
  if (absSeconds < 60 * 60 * 24) return formatter.format(Math.round(diffSeconds / (60 * 60)), 'hour')
  if (absSeconds < 60 * 60 * 24 * 7) {
    return formatter.format(Math.round(diffSeconds / (60 * 60 * 24)), 'day')
  }
  if (absSeconds < 60 * 60 * 24 * 30) {
    return formatter.format(Math.round(diffSeconds / (60 * 60 * 24 * 7)), 'week')
  }
  if (absSeconds < 60 * 60 * 24 * 365) {
    return formatter.format(Math.round(diffSeconds / (60 * 60 * 24 * 30)), 'month')
  }
  return formatter.format(Math.round(diffSeconds / (60 * 60 * 24 * 365)), 'year')
}

const isLexicalRichText = (value: unknown): boolean =>
  Boolean(
    value &&
      typeof value === 'object' &&
      value !== null &&
      'root' in value &&
      typeof (value as { root: unknown }).root === 'object' &&
      (value as { root: unknown }).root !== null,
  )

const hasRenderableSummary = (summary: unknown): boolean =>
  isLexicalRichText(summary) || (typeof summary === 'string' && Boolean(summary.trim()))

const renderSummaryBody = (summary: unknown): React.ReactNode => {
  if (isLexicalRichText(summary)) {
    return (
      <div className={cn('text-base leading-7 [&_.prose]:max-w-none', blockPresentationStyles.mutedText)}>
        <RichText data={summary as never} enableGutter={false} enableProse />
      </div>
    )
  }
  if (typeof summary === 'string' && summary.trim()) {
    return <p className={cn('text-base leading-7', blockPresentationStyles.mutedText)}>{summary}</p>
  }
  return null
}

const renderItemCardContent = (
  item: NonNullable<BusinessSectionBlockProps['items']>[number],
  index: number,
) => {
  const content = (
    <div className={cn('h-full', blockPresentationStyles.card)}>
      {item.image || item.imageUrl ? (
        <div className={cn('mb-4 overflow-hidden rounded-md', blockPresentationStyles.cardBorder)}>
          <ItemImage
            alt={item.label}
            className="aspect-video w-full object-cover"
            image={item.image}
            imageUrl={item.imageUrl}
          />
        </div>
      ) : null}
      {item.label ? <h3 className="text-base font-semibold">{item.label}</h3> : null}
      {item.value ? (
        <p className={cn('mt-2 text-sm font-medium', item.url ? blockPresentationStyles.accentLink : undefined)}>
          {item.value}
        </p>
      ) : null}
      {item.description ? (
        <p className={cn('mt-2 text-sm leading-6', blockPresentationStyles.mutedText)}>{item.description}</p>
      ) : null}
    </div>
  )

  return item.url ? (
    <a
      className="block h-full focus:outline-none focus:ring-2 focus:ring-ring"
      href={item.url}
      key={`${item.label}-${index}`}
      rel="noreferrer"
      target="_blank"
    >
      {content}
    </a>
  ) : (
    <div key={`${item.label}-${index}`}>{content}</div>
  )
}

const resolveBusinessPhotoSrc = (
  image?: MediaType | number | string | null,
  imageUrl?: string | null,
): string | null => {
  if (image && typeof image === 'object' && image.url) {
    return getMediaUrl(image.url, image.updatedAt)
  }

  if (imageUrl) {
    return getMediaUrl(imageUrl, null)
  }

  return null
}

const ItemImage: React.FC<{
  alt?: string | null
  className?: string
  image?: MediaType | number | string | null
  imageUrl?: string | null
}> = ({ alt, className, image, imageUrl }) => {
  if (image) {
    return <Media imgClassName={className} resource={image} />
  }

  if (imageUrl) {
    return <img alt={alt || ''} className={className} loading="lazy" src={imageUrl} />
  }

  return null
}

const inferServiceTab = (
  item: NonNullable<BusinessSectionBlockProps['items']>[number],
): 'amenity' | 'menu' | 'service' => {
  const t = item.serviceTab
  if (t === 'menu' || t === 'service' || t === 'amenity') return t
  if (item.url || item.value === 'View menu') return 'menu'
  if (item.description) return 'service'
  return 'amenity'
}

const groupNonMenuByDescription = (
  items: NonNullable<BusinessSectionBlockProps['items']>[number][],
): DescriptionTabGroup[] => {
  type Row = NonNullable<BusinessSectionBlockProps['items']>[number]
  const buckets: { items: Row[]; label: string }[] = []
  const keyToIndex = new Map<string, number>()

  for (const item of items) {
    const trimmed = typeof item.description === 'string' ? item.description.trim() : ''
    const key = trimmed || '__other__'
    let idx = keyToIndex.get(key)
    if (idx === undefined) {
      idx = buckets.length
      keyToIndex.set(key, idx)
      buckets.push({ items: [], label: trimmed || 'Other' })
    }
    buckets[idx].items.push(item)
  }

  return buckets.map((bucket, i) => ({
    items: bucket.items,
    label: bucket.label,
    tabId: `svc-tab-${i}`,
  }))
}

const BusinessSectionBlock: React.FC<BusinessSectionBlockProps> = ({
  appearance,
  heading,
  id,
  items,
  layoutSettings,
  summary,
}) => {
  const visibleItems = items?.filter((item) => item.show !== false && (item.label || item.value || item.description)) ?? []
  const variant = getBusinessProfileVariant('cards', layoutSettings)

  if (!heading && !hasRenderableSummary(summary) && visibleItems.length === 0) {
    return null
  }

  const renderItems = () => {
    if (visibleItems.length === 0) return null

    if (variant === 'accordion') {
      return (
        <Accordion className="w-full" type="single" collapsible>
          {visibleItems.map((item, index) => (
            <AccordionItem key={`${item.label}-${index}`} value={`qa-${index}`}>
              <AccordionTrigger>{item.label || item.value || 'Question'}</AccordionTrigger>
              <AccordionContent>
                {item.value && item.label ? (
                  <p className={cn('text-sm font-medium', blockPresentationStyles.accentText)}>{item.value}</p>
                ) : null}
                {item.description ? (
                  <p className={cn('mt-2 text-sm leading-6', blockPresentationStyles.mutedText)}>
                    {item.description}
                  </p>
                ) : null}
              </AccordionContent>
            </AccordionItem>
          ))}
        </Accordion>
      )
    }

    if (variant === 'list') {
      return (
        <div className="space-y-4">
          {visibleItems.map((item, index) => renderItemCardContent(item, index))}
        </div>
      )
    }

    if (variant === 'compact') {
      return (
        <dl className="space-y-3">
          {visibleItems.map((item, index) => (
            <div
              className="flex flex-col gap-1 border-b border-border pb-3 sm:flex-row sm:items-start sm:justify-between sm:gap-4 [border-color:hsl(var(--bp-border))]"
              key={`${item.label}-${index}`}
            >
              {item.label ? (
                <dt className="text-sm font-medium">{item.label}</dt>
              ) : null}
              <dd className={cn('text-sm sm:text-right', blockPresentationStyles.mutedText)}>
                {item.value || item.description}
              </dd>
            </div>
          ))}
        </dl>
      )
    }

    if (variant === 'twoColumn') {
      return (
        <div className="grid gap-4 md:grid-cols-2">
          {visibleItems.map((item, index) => renderItemCardContent(item, index))}
        </div>
      )
    }

    return (
      <div className={cn('grid gap-4', getBusinessProfileGridColumns(layoutSettings?.columns))}>
        {visibleItems.map((item, index) => renderItemCardContent(item, index))}
      </div>
    )
  }

  return (
    <BusinessProfileSectionShell
      appearance={appearance}
      heading={heading}
      id={id}
      layoutSettings={layoutSettings}
      summary={summary}
    >
      {renderItems()}
    </BusinessProfileSectionShell>
  )
}

const hasStructuredBusinessInfo = (bag: Record<string, unknown>): boolean =>
  BUSINESS_INFO_ROW_KEYS.some((key) => bag[key] != null)

export const BusinessInfoBlock: React.FC<BusinessSectionBlockProps> = (props) => {
  const { aboutBusiness, appearance, heading, id, items, layoutSettings, summary, ...rest } = props
  const bag = rest as Record<string, unknown>
  const aboutRichText = aboutBusiness ?? bag.content
  const variant = getBusinessProfileVariant('cards', layoutSettings)

  if (!hasStructuredBusinessInfo(bag) && (items?.length ?? 0) > 0) {
    return (
      <BusinessSectionBlock
        appearance={appearance}
        heading={heading}
        id={id}
        items={items}
        layoutSettings={layoutSettings}
        summary={summary}
      />
    )
  }

  const intro = isLexicalRichText(aboutRichText) ? (
    <div className={cn('text-base leading-7 [&_.prose]:max-w-none', blockPresentationStyles.mutedText)}>
      <RichText data={aboutRichText as never} enableGutter={false} enableProse />
    </div>
  ) : (
    renderSummaryBody(summary)
  )

  type InfoRow = { key: BusinessInfoRowKey; label: string; linkText?: string; url?: string; value?: string }

  const rows: InfoRow[] = []

  for (const key of BUSINESS_INFO_ROW_KEYS) {
    const row = bag[key]
    if (!row || typeof row !== 'object' || Array.isArray(row)) continue

    const record = row as { show?: boolean; linkText?: string | null; url?: string | null; value?: string | null }

    if (record.show === false) continue

    const label = businessInfoRowLabels[key as BusinessInfoRowKey]

    if (BUSINESS_INFO_LINK_ROWS.has(key as BusinessInfoRowKey)) {
      const url = typeof record.url === 'string' ? record.url.trim() : ''
      if (!url) continue
      const linkText = (typeof record.linkText === 'string' && record.linkText.trim()) || url
      rows.push({ key: key as BusinessInfoRowKey, label, linkText, url })
    } else {
      const value = typeof record.value === 'string' ? record.value.trim() : ''
      if (!value) continue
      rows.push({ key: key as BusinessInfoRowKey, label, value })
    }
  }

  if (!heading && !intro && rows.length === 0) {
    return null
  }

  const renderRows = () => {
    if (rows.length === 0) return null

    if (variant === 'list') {
      return (
        <div className="space-y-4">
          {rows.map((row) => {
            const inner = (
              <div className={blockPresentationStyles.card}>
                <h3 className="text-base font-semibold">{row.label}</h3>
                <p className={cn('mt-2 text-sm font-medium', row.url ? blockPresentationStyles.accentLink : undefined)}>
                  {row.linkText || row.value}
                </p>
              </div>
            )
            return row.url ? (
              <a className="block h-full focus:outline-none focus:ring-2 focus:ring-ring" href={row.url} key={row.key} rel="noreferrer" target="_blank">
                {inner}
              </a>
            ) : (
              <div key={row.key}>{inner}</div>
            )
          })}
        </div>
      )
    }

    if (variant === 'compact') {
      return (
        <dl className="space-y-3">
          {rows.map((row) => (
            <div
              className="flex flex-col gap-1 border-b border-border pb-3 sm:flex-row sm:items-start sm:justify-between sm:gap-4 [border-color:hsl(var(--bp-border))]"
              key={row.key}
            >
              <dt className="text-sm font-medium">{row.label}</dt>
              <dd className={cn('text-sm sm:text-right', row.url ? blockPresentationStyles.accentLink : blockPresentationStyles.mutedText)}>
                {row.url ? (
                  <a href={row.url} rel="noreferrer" target="_blank">
                    {row.linkText}
                  </a>
                ) : (
                  row.value
                )}
              </dd>
            </div>
          ))}
        </dl>
      )
    }

    return (
      <div className={cn('grid gap-4', getBusinessProfileGridColumns(layoutSettings?.columns))}>
        {rows.map((row) => {
          const inner = (
            <div className={cn('h-full', blockPresentationStyles.card)}>
              <h3 className="text-base font-semibold">{row.label}</h3>
              <p className={cn('mt-2 text-sm font-medium', row.url ? blockPresentationStyles.accentLink : undefined)}>
                {row.linkText || row.value}
              </p>
            </div>
          )
          return row.url ? (
            <a className="block h-full focus:outline-none focus:ring-2 focus:ring-ring" href={row.url} key={row.key} rel="noreferrer" target="_blank">
              {inner}
            </a>
          ) : (
            <div key={row.key}>{inner}</div>
          )
        })}
      </div>
    )
  }

  return (
    <BusinessProfileSectionShell
      appearance={appearance}
      heading={heading}
      id={id}
      layoutSettings={layoutSettings}
      lede={intro}
    >
      {renderRows()}
    </BusinessProfileSectionShell>
  )
}

export const BusinessMapBlock: React.FC<BusinessSectionBlockProps> = ({
  appearance,
  heading,
  id,
  items,
  layoutSettings,
  rawSection,
  summary,
}) => {
  const raw = getObject(rawSection)
  const coordinates = getCoordinates(raw?.coordinates)
  const address = getString(raw?.address)
  const actionLinks = items?.filter((item) => item.url) ?? []
  const details = items?.filter((item) => !item.url && (item.label || item.value)) ?? []
  const variant = getBusinessProfileVariant('stacked', layoutSettings)

  if (!heading && !hasRenderableSummary(summary) && !coordinates && actionLinks.length === 0 && details.length === 0) {
    return null
  }

  const mapElement = coordinates ? (
    <div className={cn('w-full bg-muted', variant === 'mapOnly' ? 'aspect-[21/9]' : 'aspect-[16/9]', blockPresentationStyles.surfaceMuted)}>
      <BusinessLeafletMap
        address={address}
        latitude={coordinates.lat}
        longitude={coordinates.lng}
        name={heading}
      />
    </div>
  ) : null

  const detailsElement =
    variant !== 'mapOnly' ? (
      <div className="p-5">
        {details.length > 0 ? (
          <div className="space-y-3">
            {details.map((item, index) => (
              <div
                className="flex flex-col gap-1 sm:flex-row sm:items-start sm:justify-between sm:gap-4"
                key={`${item.label}-${index}`}
              >
                {item.label ? <span className="text-sm font-medium">{item.label}</span> : null}
                {item.value ? (
                  <span className={cn('text-sm sm:text-right', blockPresentationStyles.mutedText)}>
                    {item.value}
                  </span>
                ) : null}
              </div>
            ))}
          </div>
        ) : null}

        {actionLinks.length > 0 ? (
          <div className="mt-5 flex flex-wrap gap-3">
            {actionLinks.map((link, index) => (
              <a
                className={blockPresentationStyles.accentButton}
                href={link.url || '#'}
                key={`${link.label}-${index}`}
                rel="noreferrer"
                target="_blank"
              >
                {link.value || link.label || 'Open map'}
              </a>
            ))}
          </div>
        ) : null}
      </div>
    ) : null

  return (
    <BusinessProfileSectionShell
      appearance={appearance}
      heading={heading}
      id={id}
      layoutSettings={layoutSettings}
      summary={summary}
    >
      <div className={cn('overflow-hidden rounded-lg', blockPresentationStyles.card, 'p-0')}>
        {variant === 'sideBySide' && coordinates ? (
          <div className="grid gap-0 lg:grid-cols-2">
            {mapElement}
            {detailsElement}
          </div>
        ) : (
          <>
            {mapElement}
            {detailsElement}
          </>
        )}
      </div>
    </BusinessProfileSectionShell>
  )
}

export const BusinessHoursBlock: React.FC<BusinessSectionBlockProps> = (props) => {
  const { appearance, heading, id, items, layoutSettings, rawSection, summary } = props
  const raw = getObject(rawSection)
  const openNow = getBoolean(raw?.openNow)
  const regular = sortHoursEntries(getStringArray(raw?.regular))
  const todayName = getTodayName()
  const variant = getBusinessProfileVariant('split', layoutSettings)
  const visibleItems =
    items?.filter(
      (item) =>
        item.show !== false &&
        item.label?.trim().toLowerCase() !== 'open now' &&
        (item.label || item.value || item.description),
    ) ?? []

  if (!heading && !hasRenderableSummary(summary) && regular.length === 0 && visibleItems.length === 0) return null

  const statusCard =
    openNow !== undefined ? (
      <div className={blockPresentationStyles.card}>
        <p className={cn('text-sm font-medium', blockPresentationStyles.mutedText)}>Current status</p>
        <p
          className={cn(
            'mt-2 text-2xl font-semibold',
            openNow ? 'text-emerald-700' : 'text-destructive',
          )}
        >
          {openNow ? 'Open now' : 'Closed now'}
        </p>
      </div>
    ) : null

  const hoursList = (
    <div className={blockPresentationStyles.card}>
      <div className="space-y-3">
        {regular.map((entry, index) => {
          const isToday = isTodayHoursEntry(entry, todayName)

          return (
            <div
              className={cn(
                'flex items-start justify-between gap-4 rounded-md text-sm leading-6',
                blockPresentationStyles.mutedText,
                isToday && 'border border-primary/20 bg-primary/5 px-3 py-2 text-foreground',
              )}
              key={`${entry}-${index}`}
            >
              <span>{entry}</span>
              {isToday ? (
                <span className={cn('shrink-0 rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium', blockPresentationStyles.accentText)}>
                  Today
                </span>
              ) : null}
            </div>
          )
        })}
        {visibleItems.map((item, index) => (
          <div className="flex items-start justify-between gap-4" key={`${item.label}-${index}`}>
            <span className="text-sm font-medium">{item.label}</span>
            {item.value ? (
              <span className={cn('text-right text-sm', blockPresentationStyles.mutedText)}>{item.value}</span>
            ) : null}
          </div>
        ))}
      </div>
    </div>
  )

  const renderContent = () => {
    if (variant === 'compact') {
      return openNow !== undefined ? (
        <span
          className={cn(
            'inline-flex rounded-full px-3 py-1 text-sm font-semibold',
            openNow ? 'bg-emerald-100 text-emerald-800' : 'bg-destructive/10 text-destructive',
          )}
        >
          {openNow ? 'Open now' : 'Closed now'}
        </span>
      ) : null
    }

    if (variant === 'stacked') {
      return (
        <div className="space-y-4">
          {statusCard}
          {hoursList}
        </div>
      )
    }

    return (
      <div className="grid gap-4 lg:grid-cols-[minmax(0,0.75fr)_minmax(0,1fr)]">
        {statusCard}
        {hoursList}
      </div>
    )
  }

  return (
    <BusinessProfileSectionShell
      appearance={appearance}
      heading={heading}
      id={id}
      layoutSettings={layoutSettings}
      summary={summary}
    >
      {renderContent()}
    </BusinessProfileSectionShell>
  )
}

export const BusinessPopularTimesBlock: React.FC<BusinessSectionBlockProps> = ({
  appearance,
  heading,
  id,
  layoutSettings,
  rawSection,
  summary,
  sync,
}) => {
  const raw = getObject(rawSection)
  const currentPopularity = getNumber(raw?.currentPopularity)
  const lastUpdatedAt = sync?.lastSyncedAt ?? null
  const lastUpdatedLabel = formatLastUpdatedAt(lastUpdatedAt)
  const weekly = getPopularTimesDays(raw?.weekly)
  const now = new Date()
  const todayName = getTodayName(now)
  const currentHour = now.getHours()
  const typicalPopularityNow = weekly.find((day) => day.name === todayName)?.data[currentHour]
  const popularityComparisonLabel =
    currentPopularity === undefined
      ? undefined
      : getPopularityComparisonLabel({
          currentPopularity,
          typicalPopularity: typicalPopularityNow,
        })
  const maxPopularity = Math.max(...weekly.flatMap((day) => day.data), currentPopularity ?? 0, 1)
  const hasWeeklyData = weekly.some((day) => day.data.some((value) => value > 0))
  const isAvailable = Boolean(hasWeeklyData || currentPopularity !== undefined)
  const variant = getBusinessProfileVariant('chart', layoutSettings)

  if (!heading && !hasRenderableSummary(summary) && !isAvailable) return null

  const summaryBlock = (
    <div className="space-y-2">
      <p className={cn('text-sm font-medium', blockPresentationStyles.mutedText)}>Live busyness</p>
      <p className="mt-2 text-2xl font-semibold">
        {currentPopularity !== undefined ? `${currentPopularity}% busy` : 'Popular times available'}
      </p>
      {lastUpdatedLabel ? (
        <p className={cn('text-xs', blockPresentationStyles.mutedText)}>
          <time dateTime={lastUpdatedAt ?? undefined}>Last updated {lastUpdatedLabel}</time>
        </p>
      ) : null}
      {popularityComparisonLabel ? (
        <p className="text-sm font-medium text-emerald-700">{popularityComparisonLabel}</p>
      ) : null}
      {currentPopularity !== undefined && typicalPopularityNow !== undefined ? (
        <p className={cn('text-sm', blockPresentationStyles.mutedText)}>
          Usually {typicalPopularityNow}% busy around {formatHour(currentHour)}.
        </p>
      ) : null}
    </div>
  )

  const renderDayChart = (day: PopularTimesDay) => {
    const isToday = day.name === todayName

    return (
      <div className="grid grid-cols-[6.5rem_minmax(0,1fr)] items-center gap-3" key={day.name}>
        <span className="flex items-center gap-2 text-sm font-medium">
          {day.name.slice(0, 3)}
          {isToday ? (
            <span className={cn('rounded-full bg-primary/10 px-2 py-0.5 text-xs', blockPresentationStyles.accentText)}>
              Today
            </span>
          ) : null}
        </span>
        <div
          aria-label={`${day.name} popular times by hour`}
          className="grid h-16 items-end gap-1"
          role="img"
          style={{ gridTemplateColumns: 'repeat(24, minmax(0, 1fr))' }}
        >
          {day.data.map((value, hour) => (
            <div
              className={cn('min-h-1 rounded-t', isToday ? 'bg-emerald-600' : 'bg-primary/80')}
              key={`${day.name}-${hour}`}
              title={`${day.name} ${formatHour(hour)}: ${value}% busy`}
              style={{
                height: `${Math.max(4, (value / maxPopularity) * 100)}%`,
                opacity: value > 0 ? 1 : 0.18,
              }}
            />
          ))}
        </div>
      </div>
    )
  }

  const fullChart = hasWeeklyData ? (
    <div className="w-full max-w-3xl space-y-4">
      <div className={cn('grid grid-cols-[6.5rem_repeat(4,minmax(0,1fr))] gap-2 text-xs', blockPresentationStyles.mutedText)}>
        <span />
        {[0, 6, 12, 18].map((hour) => (
          <span key={hour}>{formatHour(hour)}</span>
        ))}
      </div>
      <div className="space-y-3">{weekly.map((day) => renderDayChart(day))}</div>
    </div>
  ) : null

  const renderContent = () => {
    if (variant === 'summaryOnly') {
      return summaryBlock
    }

    if (variant === 'dayTabs' && hasWeeklyData) {
      const defaultDay = weekly.find((day) => day.name === todayName)?.name ?? weekly[0]?.name

      return (
        <div className="space-y-6">
          {summaryBlock}
          <Tabs className="w-full" defaultValue={defaultDay}>
            <TabsList className="flex h-auto w-full flex-wrap justify-start gap-2 bg-transparent p-0">
              {weekly.map((day) => (
                <TabsTrigger className="px-3 py-2 text-sm font-medium" key={day.name} value={day.name}>
                  {day.name.slice(0, 3)}
                </TabsTrigger>
              ))}
            </TabsList>
            {weekly.map((day) => (
              <TabsContent className="mt-6" key={day.name} value={day.name}>
                {renderDayChart(day)}
              </TabsContent>
            ))}
          </Tabs>
        </div>
      )
    }

    return (
      <div className="flex flex-col gap-6 lg:flex-row lg:items-start lg:justify-between">
        {summaryBlock}
        {fullChart}
      </div>
    )
  }

  return (
    <BusinessProfileSectionShell
      appearance={appearance}
      heading={heading}
      id={id}
      layoutSettings={layoutSettings}
      summary={summary}
    >
      <div className={blockPresentationStyles.card}>{renderContent()}</div>
    </BusinessProfileSectionShell>
  )
}

export const BusinessPhotosBlock: React.FC<BusinessSectionBlockProps> = ({
  appearance,
  heading,
  id,
  items,
  layoutSettings,
  maxPhotosToScrape,
  summary,
}) => {
  const photos = items?.filter((item) => item.show !== false && (item.image || item.imageUrl)) ?? []
  const gridItems: BusinessPhotosGridItem[] = photos.flatMap((photo) => {
    const src = resolveBusinessPhotoSrc(photo.image, photo.imageUrl)
    if (!src) return []
    return [{ caption: photo.label ?? undefined, src }]
  })

  const cap = coerceMaxPhotosToScrape(maxPhotosToScrape)
  const displayItems = cap !== undefined ? gridItems.slice(0, cap) : gridItems
  const variant = getBusinessProfileVariant('grid', layoutSettings) as
    | 'carousel'
    | 'grid'
    | 'masonry'
    | 'twoColumn'

  if (!heading && !hasRenderableSummary(summary) && displayItems.length === 0) return null

  return (
    <BusinessProfileSectionShell
      appearance={appearance}
      heading={heading}
      id={id}
      layoutSettings={layoutSettings}
      summary={summary}
    >
      {displayItems.length > 0 ? (
        <BusinessPhotosGrid
          columns={layoutSettings?.columns}
          items={displayItems}
          variant={variant}
        />
      ) : null}
    </BusinessProfileSectionShell>
  )
}

export const BusinessReviewsBlock: React.FC<BusinessSectionBlockProps> = ({
  appearance,
  heading,
  id,
  items,
  layoutSettings,
  rawSection,
  summary,
}) => {
  const raw = getObject(rawSection)
  const rating = getObject(raw?.rating)
  const value = getNumber(rating?.value)
  const count = getNumber(rating?.count)
  const distribution = getObject(rating?.distribution)
  const reviews =
    items?.filter(
      (item) => item.show !== false && (item.label || item.value || item.description),
    ) ?? []
  const starKeys = ['5', '4', '3', '2', '1']
  const maxDistribution = Math.max(...starKeys.map((key) => getNumber(distribution?.[key]) ?? 0), 1)
  const variant = getBusinessProfileVariant('split', layoutSettings)

  if (!heading && !hasRenderableSummary(summary) && !value && reviews.length === 0) return null

  const summaryPanel = (
    <div className={blockPresentationStyles.card}>
      {value !== undefined ? (
        <>
          <p className="text-5xl font-semibold tracking-normal">{value.toFixed(1)}</p>
          <StarRating className="mt-3" rating={value} size="md" />
        </>
      ) : null}
      {count ? <p className={cn('mt-2 text-sm', blockPresentationStyles.mutedText)}>{count} reviews</p> : null}
      {distribution ? (
        <div className="mt-6 space-y-2">
          {starKeys.map((key) => {
            const amount = getNumber(distribution[key]) ?? 0
            return (
              <div className="grid grid-cols-[2rem_1fr_3rem] items-center gap-3" key={key}>
                <span className={cn('text-sm', blockPresentationStyles.mutedText)}>{key}</span>
                <div className={cn('h-2 overflow-hidden rounded-full bg-muted', blockPresentationStyles.surfaceMuted)}>
                  <div
                    className="h-full rounded-full bg-primary [background-color:hsl(var(--bp-accent))]"
                    style={{ width: `${(amount / maxDistribution) * 100}%` }}
                  />
                </div>
                <span className={cn('text-right text-sm', blockPresentationStyles.mutedText)}>{amount}</span>
              </div>
            )
          })}
        </div>
      ) : null}
    </div>
  )

  const renderReviewCard = (review: NonNullable<BusinessSectionBlockProps['items']>[number], index: number) => {
    const reviewStars = review.value ? parseReviewStarRating(review.value) : undefined

    return (
      <article className={blockPresentationStyles.card} key={`${review.label}-${index}`}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          {review.label ? <h3 className="text-base font-semibold">{review.label}</h3> : null}
          {review.value ? (
            reviewStars !== undefined ? (
              <StarRating className="shrink-0" rating={reviewStars} />
            ) : (
              <span className={cn('shrink-0 rounded-full bg-muted px-3 py-1 text-xs font-medium', blockPresentationStyles.surfaceMuted)}>
                {review.value}
              </span>
            )
          ) : null}
        </div>
        {review.description ? (
          <p className={cn('mt-3 text-sm leading-6', blockPresentationStyles.mutedText)}>{review.description}</p>
        ) : null}
      </article>
    )
  }

  const renderReviews = () => {
    if (reviews.length === 0) return null

    if (variant === 'carousel') {
      return (
        <Carousel className="w-full">
          <CarouselContent>
            {reviews.map((review, index) => (
              <CarouselItem className="basis-full md:basis-1/2" key={`${review.label}-${index}`}>
                {renderReviewCard(review, index)}
              </CarouselItem>
            ))}
          </CarouselContent>
          {reviews.length > 1 ? (
            <>
              <CarouselPrevious />
              <CarouselNext />
            </>
          ) : null}
        </Carousel>
      )
    }

    if (variant === 'list') {
      return <div className="space-y-4">{reviews.map((review, index) => renderReviewCard(review, index))}</div>
    }

    return <div className="grid gap-4 md:grid-cols-2">{reviews.map((review, index) => renderReviewCard(review, index))}</div>
  }

  const renderContent = () => {
    if (variant === 'list' || variant === 'carousel') {
      return (
        <div className="space-y-6">
          {summaryPanel}
          {renderReviews()}
        </div>
      )
    }

    return (
      <div className="grid gap-6 lg:grid-cols-[minmax(0,0.7fr)_minmax(0,1.3fr)]">
        {summaryPanel}
        {renderReviews()}
      </div>
    )
  }

  return (
    <BusinessProfileSectionShell
      appearance={appearance}
      heading={heading}
      id={id}
      layoutSettings={layoutSettings}
      summary={summary}
    >
      {renderContent()}
    </BusinessProfileSectionShell>
  )
}

export const BusinessServicesBlock: React.FC<BusinessSectionBlockProps> = ({
  appearance,
  heading,
  id,
  items,
  layoutSettings,
  summary,
}) => {
  const visibleItems =
    items?.filter((item) => item.show !== false && (item.label || item.value || item.description)) ??
    []

  if (!heading && !hasRenderableSummary(summary) && visibleItems.length === 0) {
    return null
  }

  const menuItems = visibleItems.filter((item) => inferServiceTab(item) === 'menu')
  const nonMenuItems = visibleItems.filter((item) => inferServiceTab(item) !== 'menu')
  const descriptionTabGroups = groupNonMenuByDescription(nonMenuItems)
  const variant = getBusinessProfileVariant('tabs', layoutSettings) as 'accordion' | 'stacked' | 'tabs'

  return (
    <BusinessProfileSectionShell
      appearance={appearance}
      heading={heading}
      id={id}
      layoutSettings={layoutSettings}
      summary={summary}
    >
      <BusinessServicesTabs
        descriptionTabGroups={descriptionTabGroups}
        menuItems={menuItems}
        variant={variant}
      />
    </BusinessProfileSectionShell>
  )
}
export const BusinessQABlock = BusinessSectionBlock
export const BusinessUpdatesBlock = BusinessSectionBlock
