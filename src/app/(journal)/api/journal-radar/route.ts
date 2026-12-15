import { getRadarTimeline } from '@/lib/wanderwheel/radar'

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams
  const longitude = Number(params.get('lng') ?? NaN)
  const latitude = Number(params.get('lat') ?? NaN)
  if (!(Math.abs(longitude) <= 180 && Math.abs(latitude) <= 85.06)) {
    return new Response(null, { status: 400 })
  }
  try {
    const { source, frames } = await getRadarTimeline(
      Math.round(longitude * 10) / 10,
      Math.round(latitude * 10) / 10,
      params.get('source') === 'iem',
    )
    return Response.json({ source, time: frames.at(-1) })
  } catch {
    return new Response(null, { status: 503 })
  }
}
