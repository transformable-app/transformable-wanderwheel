import { MobileError } from '@web/lib/wanderwheel/client'
import type { ProgressMutation } from './progressQueue'

export type ProgressResponse = { revision: number; [key: string]: unknown }

export async function sendProgress(
  origin: string,
  token: string,
  tripId: string,
  revision: number,
  mutation: ProgressMutation,
): Promise<ProgressResponse> {
  const response = await fetch(
    `${origin.replace(/\/$/, '')}/api/mobile/v1/trips/${encodeURIComponent(tripId)}/progress`,
    {
      method: 'POST',
      headers: {
        Authorization: `JWT ${token}`,
        'Content-Type': 'application/json',
        'If-Match': `"${revision}"`,
      },
      body: JSON.stringify(mutation),
    },
  )
  const data = await response.json().catch(() => null)
  if (!response.ok) {
    const code = data?.error?.code ?? data?.error ?? 'REQUEST_FAILED'
    throw new MobileError(response.status, String(code))
  }
  return data as ProgressResponse
}
