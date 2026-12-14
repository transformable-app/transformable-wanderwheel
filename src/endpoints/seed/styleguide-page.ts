import type { RequiredDataFromCollectionSlug } from 'payload'

import type { Form, Media } from '@/payload-types'

import { lexicalParagraph } from './lexical-min'

export type StyleguideSeedArgs = {
  contactForm: Form
  heroSliderMedia: Media
  media1: Media
  media2: Media
  media3: Media
  metaImage: Media
}

/**
 * One published page containing every `pages.layout` block slug (see `src/collections/Pages/index.ts`).
 * Useful alongside the home seed — similar in spirit to internal “kitchen sink” / styleguide pages (e.g. Goreentry).
 */
export const styleguidePage = ({
  contactForm,
  heroSliderMedia,
  media1,
  media2,
  media3,
  metaImage,
}: StyleguideSeedArgs): RequiredDataFromCollectionSlug<'pages'> => ({
  slug: 'styleguide',
  _status: 'published',
  title: 'Style guide',
  hero: {
    type: 'lowImpact',
    richText: lexicalParagraph(
      'Seeded reference page: one example of each layout block available on pages (see Pages → Content in the admin).',
    ),
    links: [],
  },
  layout: [
    {
      blockName: 'Intro',
      blockType: 'content',
      columns: [
        {
          size: 'full',
          richText: lexicalParagraph(
            'Below, each section demonstrates a single block type. Edit this page in the admin to inspect field structure.',
          ),
        },
      ],
    },
    {
      blockName: 'Call to action',
      blockType: 'cta',
      heading: 'CALL TO',
      headingAccent: 'ACTION',
      preHeading: 'BLOCK',
      description: lexicalParagraph('Right column body copy for the Call to Action block.'),
      links: [
        {
          link: {
            type: 'custom',
            appearance: 'default',
            label: 'Contact',
            newTab: false,
            url: '/contact',
          },
        },
      ],
    },
    {
      blockName: 'Content',
      blockType: 'content',
      columns: [
        {
          size: 'half',
          richText: lexicalParagraph('Content block — column A (half width).'),
        },
        {
          size: 'half',
          richText: lexicalParagraph('Content block — column B (half width).'),
        },
      ],
    },
    {
      blockName: 'Media',
      blockType: 'mediaBlock',
      media: media1.id,
    },
    {
      blockName: 'Archive',
      blockType: 'archive',
      introContent: lexicalParagraph('Archive block: posts from the collection (limit 3 for the demo).'),
      limit: 3,
      populateBy: 'collection',
      relationTo: 'posts',
    },
    {
      blockName: 'Form',
      blockType: 'formBlock',
      enableIntro: true,
      form: contactForm.id,
      introContent: lexicalParagraph('Form block with intro enabled.'),
    },
    {
      blockName: 'Carousel',
      blockType: 'carousel',
      items: [
        {
          title: 'Slide one',
          description: 'Short description',
          content: 'Optional longer text for the first carousel item.',
          image: media2.id,
        },
        {
          title: 'Slide two',
          description: 'Second slide',
          content: 'Another item to exercise carousel navigation.',
          image: media3.id,
        },
      ],
    },
    {
      blockName: 'Hero slider (layout)',
      blockType: 'heroSlider',
      autoPlay: false,
      autoplayDelay: 5000,
      loop: true,
      showNavigation: true,
      slides: [
        {
          links: [],
          media: heroSliderMedia.id,
          richText: lexicalParagraph('In-page Hero Slider block (separate from the page-level hero tab).'),
        },
      ],
    },
    {
      blockName: 'Logos',
      blockType: 'logos',
      subtitle: 'TRUSTED BY',
      title: 'Logos block',
      logos: [{ logo: media1.id, linkUrl: 'https://example.com', openInNewTab: true }],
    },
    {
      blockName: 'Numbers',
      blockType: 'numbers',
      subtitle: 'METRICS',
      title: 'NUMBERS BLOCK',
      numbers: [
        { value: 27, suffix: '+', subtitle: 'LAYOUT BLOCKS ON THIS PAGE' },
        { value: 100, suffix: '%', subtitle: 'SEEDED DEMO DATA' },
      ],
    },
    {
      blockName: 'Process',
      blockType: 'process',
      subtitle: 'PROCESS',
      title: 'PROCESS BLOCK',
      steps: [
        {
          accentColor: 'orange',
          description: 'Optional step description text.',
          number: 1,
          title: 'Discover',
        },
        {
          accentColor: 'teal',
          description: 'Second step in the process list.',
          number: 2,
          title: 'Build',
        },
      ],
    },
    {
      blockName: 'Accordion',
      blockType: 'accordion',
      collapsible: true,
      items: [
        {
          title: 'First item',
          description: 'Optional summary',
          content: lexicalParagraph('Accordion body content for the first item.'),
        },
        {
          title: 'Second item',
          content: lexicalParagraph('Accordion body content for the second item.'),
        },
      ],
      type: 'single',
    },
    {
      blockName: 'Tabs',
      blockType: 'tabs',
      heading: 'TABS BLOCK',
      highlightedHeading: 'HEADING + TABS',
      items: [
        {
          title: 'Tab A',
          summary: 'Optional summary',
          content: lexicalParagraph('Content for tab A.'),
        },
        {
          title: 'Tab B',
          content: lexicalParagraph('Content for tab B.'),
        },
      ],
    },
    {
      blockName: 'Columns',
      blockType: 'columns',
      layoutSettings: {
        columns: '2',
        variant: 'columns',
      },
      items: [
        {
          title: 'Column one',
          description: 'Subtitle',
          content: lexicalParagraph('Rich text in the first column item.'),
          image: media1.id,
        },
        {
          title: 'Column two',
          description: 'Subtitle',
          content: lexicalParagraph('Rich text in the second column item.'),
          image: media2.id,
        },
      ],
    },
    {
      blockName: 'Card grid',
      blockType: 'cardGrid',
      layoutSettings: {
        columns: '2' as const,
        variant: 'grid',
      },
      items: [
        {
          title: 'Card A',
          description: 'Card description',
          footer: 'Footer line',
          content: lexicalParagraph('Card body rich text.'),
          image: media3.id,
        },
        {
          title: 'Card B',
          content: lexicalParagraph('Second card without image.'),
        },
      ],
    },
    {
      blockName: 'Stats',
      blockType: 'stats',
      layoutSettings: {
        columns: '3',
        variant: 'grid',
      },
      items: [
        { label: 'Latency', value: 42, description: 'ms (demo)', icon: '⚡' },
        { label: 'Satisfaction', value: 100, description: '% (demo)', icon: '★' },
      ],
    },
    {
      blockName: 'Testimonials',
      blockType: 'testimonials',
      layoutSettings: {
        variant: 'single',
      },
      testimonial: {
        author: 'Demo Author',
        company: 'Example Co.',
        quote: lexicalParagraph('Single testimonial mode: quote, author, role, and company fields.'),
        role: 'Product',
      },
    },
    {
      blockName: 'Gallery',
      blockType: 'gallery',
      images: [
        { caption: 'Featured tile', featured: true, image: media1.id },
        { featured: false, image: media2.id },
        { featured: false, image: media3.id },
      ],
    },
    {
      blockName: 'Features',
      blockType: 'features',
      layoutSettings: {
        columns: '2' as const,
        variant: 'grid',
      },
      items: [
        {
          description: lexicalParagraph('Feature description with optional icon.'),
          icon: '✓',
          title: 'Feature one',
        },
        {
          description: lexicalParagraph('Second feature in a simple grid layout.'),
          icon: '★',
          title: 'Feature two',
        },
      ],
    },
    {
      blockName: 'Highlights',
      blockType: 'highlights',
      titleBottom: 'HIGHLIGHTS',
      titleTop: 'THE',
      details: [
        { label: 'Page', value: 'Style guide' },
        { label: 'Purpose', value: 'Block QA' },
      ],
      highlights: [
        {
          description: 'Short supporting copy on the highlight card.',
          title: 'Highlight card',
        },
        {
          backgroundImage: media2.id,
          description: 'Optional background image on a highlight card.',
          title: 'With image',
        },
      ],
    },
    {
      blockName: 'Quote',
      blockType: 'quote',
      author: 'Demo quote',
      company: 'Example',
      quote: lexicalParagraph('Quote block: pull quote with optional author metadata.'),
      role: 'Writer',
      layoutSettings: {
        variant: 'default',
      },
    },
    {
      blockName: 'Timeline',
      blockType: 'timeline',
      items: [
        {
          date: 'Phase 1',
          description: lexicalParagraph('Timeline description for the first milestone.'),
          icon: '●',
          title: 'Kickoff',
        },
        {
          date: 'Phase 2',
          description: lexicalParagraph('Second milestone on the timeline.'),
          title: 'Ship',
        },
      ],
    },
    {
      blockName: 'Video',
      blockType: 'video',
      title: 'YouTube embed (demo ID)',
      videoId: 'dQw4w9WgXcQ',
      videoType: 'youtube',
    },
    {
      blockName: 'FAQ',
      blockType: 'faq',
      collapsible: true,
      items: [
        {
          answer: lexicalParagraph('This page is generated by the seed script for local QA and demos.'),
          question: 'What is this page?',
        },
      ],
      type: 'single',
    },
    {
      blockName: 'Pricing',
      blockType: 'pricing',
      plans: [
        {
          buttonLink: {
            appearance: 'default',
            type: 'custom',
            label: 'Choose',
            newTab: false,
            url: '/contact',
          },
          buttonText: 'Choose',
          description: 'Demo plan row',
          features: [{ feature: 'All blocks on one page' }, { feature: 'Safe to delete in production' }],
          highlighted: true,
          name: 'Starter',
          price: 0,
          period: '/mo',
        },
      ],
    },
    {
      blockName: 'Team',
      blockType: 'team',
      layoutSettings: {
        columns: '2' as const,
        variant: 'grid',
      },
      members: [
        {
          bio: lexicalParagraph('Short biography text for a team member card.'),
          email: 'team@example.com',
          name: 'Alex Example',
          role: 'Engineer',
          socialLinks: [{ platform: 'GitHub', url: 'https://github.com/payloadcms/payload' }],
          image: media3.id,
        },
        {
          name: 'Riley Sample',
          role: 'Design',
          bio: lexicalParagraph('Second member without a photo.'),
        },
      ],
    },
    {
      blockName: 'Banner',
      blockType: 'banner',
      content: lexicalParagraph('Banner block — informational style variant.'),
      layoutSettings: {
        variant: 'info',
      },
    },
    {
      blockName: 'Code',
      blockType: 'code',
      code: "export const styleguideSlug = 'styleguide'\n",
      language: 'typescript',
    },
  ],
  meta: {
    description: 'Seeded page listing every layout block for QA and design review.',
    image: metaImage.id,
    title: 'Style guide',
  },
})
