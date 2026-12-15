import type { Endpoint } from 'payload'
import { z } from 'zod'
import { adminOnly } from '@/access/adminOnly'

const selection = z.discriminatedUnion('collection', [
  z.strictObject({
    collection: z.enum(['stops', 'rides', 'trip-shares']),
    ids: z
      .array(z.string().regex(/^[a-f0-9]{24}$/))
      .min(1)
      .max(500),
  }),
  z.strictObject({ collection: z.literal('wanderwheel-cache'), clear: z.literal(true) }),
])

export const deleteJournalEntries: Endpoint = {
  path: '/wanderwheel/admin/delete',
  method: 'post',
  handler: async (req) => {
    if (!adminOnly({ req })) return Response.json({ error: 'Admin required' }, { status: 403 })
    const input = selection.safeParse(await req.json?.().catch(() => null))
    if (!input.success) return Response.json({ error: 'Invalid selection' }, { status: 400 })
    const data = input.data
    // Only this admin action may bypass journal delete access. Never accept a client filter.
    const result = await req.payload.delete({
      collection: data.collection,
      where:
        data.collection === 'wanderwheel-cache'
          ? { id: { exists: true } }
          : { id: { in: data.ids } },
      depth: 0,
      overrideAccess: true,
      req,
    })
    return Response.json({ deleted: result.docs.length, failed: result.errors.length })
  },
}
