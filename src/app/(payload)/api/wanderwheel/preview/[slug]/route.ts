import config from '@payload-config'
import { getPayload } from 'payload'
import { landscape } from '@/components/Journal/scene'
import { details } from '@/lib/wanderwheel/schema'

// Keep addresses and numeric dates out of public labels.
function cityLabel(value: string) {
  const city = value.split(',')[0].trim()
  return city && !/\d/.test(city) ? city : null
}

export async function GET(_request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  if (!/^[a-z0-9-]{1,64}-[a-f0-9]{16}$/.test(slug)) return new Response(null, { status: 404 })
  const payload = await getPayload({ config })
  // Intentional server-only read by exact link. Never serialize the journal body.
  const { docs } = await payload.find({
    collection: 'trips',
    where: { slug: { equals: slug } },
    depth: 0,
    limit: 1,
    overrideAccess: true,
    select: { body: true },
  })
  const trip = details.safeParse(docs[0]?.body)
  if (!trip.success) return new Response(null, { status: 404 })
  const last = trip.data.days.at(-1)!
  const { scene, variation } = landscape(last.city, last.center)
  return Response.json(
    {
      origin: cityLabel(trip.data.origin),
      destination: cityLabel(last.city),
      scene,
      variation,
    },
    { headers: { 'Cache-Control': 'no-store' } },
  )
}
