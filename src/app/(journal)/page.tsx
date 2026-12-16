import { getPayload } from 'payload'
import config from '@payload-config'
import Journal from '@/components/Journal'
import { buildDemoSnapshot, type DemoSnapshot } from '@/lib/wanderwheel/demoTrip'

export const dynamic = 'force-dynamic'

export default async function Page() {
  let initialDemo: DemoSnapshot | null = null
  try {
    const payload = await getPayload({ config })
    initialDemo = await buildDemoSnapshot(payload)
  } catch {
    initialDemo = null
  }
  return <Journal initialDemo={initialDemo} />
}
