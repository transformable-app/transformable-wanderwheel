import { HeroSliderBlock } from '@/blocks/HeroSliderBlock/Component'
import type { IndexPage } from '@/payload-types'
import React from 'react'

type IndexHero =
  | IndexPage['postsHero']
  | null
  | undefined

type Props = {
  hero: IndexHero | undefined
  pageTitle: string
}

export const IndexPageHero: React.FC<Props> = ({ hero, pageTitle }) => {
  const slides = Array.isArray(hero?.slides) ? hero.slides : []
  const hasSlides = slides.length > 0

  if (hasSlides) {
    return (
      <div className="-mt-[12rem] lg:-mt-[10.4rem]">
        <HeroSliderBlock
          slides={slides as React.ComponentProps<typeof HeroSliderBlock>['slides']}
          showNavigation={hero?.showNavigation ?? true}
          loop
          autoPlay={hero?.autoPlay ?? true}
          autoplayDelay={hero?.autoplayDelay ?? 5000}
        />
      </div>
    )
  }

  return (
    <div className="container mb-16">
      <div className="prose dark:prose-invert max-w-none">
        <h1 className="index-page-title">{pageTitle}</h1>
      </div>
    </div>
  )
}
