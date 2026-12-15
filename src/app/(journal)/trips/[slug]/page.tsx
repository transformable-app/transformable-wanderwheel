import Journal from '@/components/Journal'
import { notFound } from 'next/navigation'

export const metadata = { robots: { index: false, follow: false } }

export default async function TripPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  if (!/^[a-z0-9-]{1,64}-[a-f0-9]{16}$/.test(slug)) notFound()
  return <Journal key={slug} tripSlug={slug} />
}
