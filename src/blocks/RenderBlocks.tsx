import React, { Fragment } from 'react'

import type { Page } from '@/payload-types'

import { AccordionBlock } from '@/blocks/AccordionBlock/Component'
import { ArchiveBlock } from '@/blocks/ArchiveBlock/Component'
import { BannerBlock } from '@/blocks/Banner/Component'
import {
  BusinessHoursBlock,
  BusinessInfoBlock,
  BusinessMapBlock,
  BusinessPhotosBlock,
  BusinessPopularTimesBlock,
  BusinessQABlock,
  BusinessReviewsBlock,
  BusinessServicesBlock,
} from '@/blocks/BusinessProfileBlocks/Component'
import { CallToActionBlock } from '@/blocks/CallToAction/Component'
import { CardGridBlock } from '@/blocks/CardGridBlock/Component'
import { CarouselBlock } from '@/blocks/CarouselBlock/Component'
import { CodeBlock } from '@/blocks/Code/Component'
import { ColumnsBlock } from '@/blocks/ColumnsBlock/Component'
import { ContentBlock } from '@/blocks/Content/Component'
import { ContactFormWithBusinessProfile } from '@/blocks/ContactFormBlock/WithBusinessProfile'
import { DownloadsBlock } from '@/blocks/DownloadsBlock/Component'
import { DittofeedTrackBlock } from '@/blocks/DittofeedTrackBlock/Component'
import { EmbedBlock } from '@/blocks/EmbedBlock/Component'
import { FAQBlock } from '@/blocks/FAQBlock/Component'
import { FeaturesBlock } from '@/blocks/FeaturesBlock/Component'
import { FormBlock } from '@/blocks/Form/Component'
import { GalleryBlock } from '@/blocks/GalleryBlock/Component'
import { HeroSliderBlock } from '@/blocks/HeroSliderBlock/Component'
import { HighlightsBlock } from '@/blocks/HighlightsBlock/Component'
import { LogosBlock } from '@/blocks/LogosBlock/Component'
import { LatestNewsBlock } from '@/blocks/LatestNewsBlock/Component'
import { MediaBlock } from '@/blocks/MediaBlock/Component'
import { MediaGridBlock } from '@/blocks/MediaGridBlock/Component'
import { NumbersBlock } from '@/blocks/NumbersBlock/Component'
import { PDFViewerBlock } from '@/blocks/PDFViewerBlock/Component'
import { ProcessBlock } from '@/blocks/ProcessBlock/Component'
import { ReportingBlock } from '@/blocks/ReportingBlock/Component'
import { PricingBlock } from '@/blocks/PricingBlock/Component'
import { QuoteBlock } from '@/blocks/QuoteBlock/Component'
import { StatsBlock } from '@/blocks/StatsBlock/Component'
import { ReusableSectionBlock } from '@/blocks/ReusableSectionBlock/Component'
import { TableBlock } from '@/blocks/TableBlock/Component'
import { TabsBlock } from '@/blocks/TabsBlock/Component'
import { TeamBlock } from '@/blocks/TeamBlock/Component'
import { TestimonialsBlock } from '@/blocks/TestimonialsBlock/Component'
import { TimelineBlock } from '@/blocks/TimelineBlock/Component'
import { VideoBlock } from '@/blocks/VideoBlock/Component'
import { VideosBlock } from '@/blocks/VideosBlock/Component'
import { BlockPresentationShell } from '@/blocks/BlockPresentationShell'
import { cn } from '@/utilities/ui'

const blockComponents = {
  accordion: AccordionBlock,
  archive: ArchiveBlock,
  banner: BannerBlock,
  businessHours: BusinessHoursBlock,
  businessInfo: BusinessInfoBlock,
  businessMap: BusinessMapBlock,
  businessPhotos: BusinessPhotosBlock,
  businessPopularTimes: BusinessPopularTimesBlock,
  businessQA: BusinessQABlock,
  businessReviews: BusinessReviewsBlock,
  businessServices: BusinessServicesBlock,
  cardGrid: CardGridBlock,
  carousel: CarouselBlock,
  code: CodeBlock,
  columns: ColumnsBlock,
  content: ContentBlock,
  downloads: DownloadsBlock,
  cta: CallToActionBlock,
  dittofeedTrack: DittofeedTrackBlock,
  embed: EmbedBlock,
  faq: FAQBlock,
  features: FeaturesBlock,
  formBlock: FormBlock,
  gallery: GalleryBlock,
  heroSlider: HeroSliderBlock,
  highlights: HighlightsBlock,
  logos: LogosBlock,
  latestNews: LatestNewsBlock,
  mediaBlock: MediaBlock,
  mediaGrid: MediaGridBlock,
  numbers: NumbersBlock,
  pdfViewer: PDFViewerBlock,
  process: ProcessBlock,
  reporting: ReportingBlock,
  reusableSection: ReusableSectionBlock,
  pricing: PricingBlock,
  quote: QuoteBlock,
  stats: StatsBlock,
  table: TableBlock,
  tabs: TabsBlock,
  team: TeamBlock,
  testimonials: TestimonialsBlock,
  timeline: TimelineBlock,
  video: VideoBlock,
  videos: VideosBlock,
}

export const RenderBlocks: React.FC<{
  blocks: Page['layout'][0][]
}> = (props) => {
  const { blocks } = props

  const hasBlocks = blocks && Array.isArray(blocks) && blocks.length > 0

  if (hasBlocks) {
    const businessInfo = blocks.find((block) => block.blockType === 'businessInfo')

    return (
      <Fragment>
        {blocks.map((block, index) => {
          const { blockType } = block
          const previousBlock = index > 0 ? blocks[index - 1] : null
          const currentIsSquareBottomTestimonials =
            blockType === 'testimonials' && 'squareBottom' in block && block.squareBottom === true
          const previousIsSquareBottomTestimonials =
            previousBlock?.blockType === 'testimonials' &&
            'squareBottom' in previousBlock &&
            previousBlock.squareBottom === true

          const Block =
            blockType in blockComponents
              ? blockComponents[blockType as keyof typeof blockComponents]
              : undefined

          if (blockType === 'contactFormBlock' || Block) {
            const blockRecord = block as {
              appearance?: unknown
              id?: string
              layoutSettings?: unknown
              width?: 'content' | 'full'
            }

            return (
              <div
                className={cn(
                  currentIsSquareBottomTestimonials ? 'mt-16 mb-0' : 'my-16',
                  previousIsSquareBottomTestimonials && 'mt-0',
                )}
                key={index}
              >
                <BlockPresentationShell
                  appearance={blockRecord.appearance as never}
                  id={blockRecord.id}
                  layoutSettings={blockRecord.layoutSettings as never}
                  width={blockRecord.width}
                >
                  {block.blockType === 'contactFormBlock' ? (
                    <ContactFormWithBusinessProfile {...block} businessInfo={businessInfo} />
                  ) : Block ? (
                    // @ts-expect-error The dynamic block component and its props are correlated by blockType.
                    <Block {...block} disableInnerContainer />
                  ) : null}
                </BlockPresentationShell>
              </div>
            )
          }
          return null
        })}
      </Fragment>
    )
  }

  return null
}
