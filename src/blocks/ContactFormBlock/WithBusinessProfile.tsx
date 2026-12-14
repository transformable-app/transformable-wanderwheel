import type { BusinessInfoBlock, ContactFormBlock as ContactFormBlockProps } from '@/payload-types'

import { ContactFormBlock } from './Component'

export function ContactFormWithBusinessProfile({
  businessInfo,
  ...props
}: ContactFormBlockProps & { businessInfo?: BusinessInfoBlock }) {
  if (!props.showBusinessProfileContact || !businessInfo || typeof props.form !== 'object') {
    return <ContactFormBlock {...props} />
  }

  const name = businessInfo.name?.show !== false ? businessInfo.name?.value : null
  const phone = businessInfo.phone?.show !== false ? businessInfo.phone?.value : null
  const address = businessInfo.address?.show !== false ? businessInfo.address?.value : null

  if (!name && !phone && !address) return <ContactFormBlock {...props} />

  return (
    <div className="container grid gap-8 lg:grid-cols-[minmax(16rem,0.8fr)_minmax(0,1.6fr)] lg:items-start">
      <div className="space-y-2">
        {name && <p className="text-xl font-semibold">{name}</p>}
        {phone && <p>{phone}</p>}
        {address && <p>{address}</p>}
      </div>
      <ContactFormBlock {...props} />
    </div>
  )
}
