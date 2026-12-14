// @vitest-environment node
import { randomUUID } from 'node:crypto'
import {
  commitTransaction,
  createLocalReq,
  getPayload,
  handleEndpoints,
  initTransaction,
  killTransaction,
  type Payload,
} from 'payload'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { pageHistory, pageRevision } from '@/collections/Pages/pageRevisionState'

vi.mock('next/cache', () => ({ revalidatePath: vi.fn(), revalidateTag: vi.fn() }))

const mongoURL = process.env.PROFILE_PAGE_REVISION_TEST_MONGODB_URL
const layout = [{ blockType: 'code' as const, code: 'const example = true' }]

describe.skipIf(!mongoURL)('page revision REST contract', () => {
  const cacheKey = randomUUID()
  let payload: Payload
  let authorization: string
  let adminID: string
  let roleID: string
  let standalone: boolean

  beforeAll(async () => {
    const url = new URL(mongoURL!)
    standalone = !url.searchParams.has('replicaSet')
    url.pathname = `/profile_revision_test_${cacheKey.replaceAll('-', '')}`
    vi.stubEnv('DATABASE_URL', url.toString())
    vi.stubEnv('PAYLOAD_SECRET', randomUUID())
    vi.stubEnv('PAYLOAD_JOBS_AUTORUN', 'false')
    const { default: config } = await import('@/payload.config')
    payload = await getPayload({ config, key: cacheKey })
    // A new database can still be building its indexes when Payload connects.
    await Promise.all(
      [
        ...Object.values(payload.db.collections),
        ...Object.values(payload.db.versions),
        payload.db.globals,
      ].map((model) => model.init()),
    )
    const role = await payload.create({
      collection: 'roles',
      data: { name: 'Admin' },
      disableTransaction: true,
    })
    roleID = role.id
    const credentials = { email: 'admin@example.test', password: randomUUID() }
    const admin = await payload.create({
      collection: 'users',
      data: { ...credentials, roles: [role.id] },
      disableTransaction: true,
    })
    adminID = admin.id
    const { token } = await payload.login({ collection: 'users', data: credentials })
    authorization = `JWT ${token}`
  }, 30000)

  afterAll(async () => {
    try {
      if (payload) {
        await payload.db.connection.dropDatabase()
        await payload.destroy()
      }
    } finally {
      vi.unstubAllEnvs()
    }
  })

  const rest = (path: string, init?: RequestInit) =>
    handleEndpoints({
      config: payload.config,
      payloadInstanceCacheKey: cacheKey,
      request: new Request(`http://localhost/api/pages/${path}`, init),
    })

  const draft = (id: string) =>
    rest(`${id}?draft=true&depth=0`, { headers: { Authorization: authorization } })

  const patch = (path: string, data: Record<string, unknown>, etag?: string) =>
    rest(path, {
      method: 'PATCH',
      headers: {
        Authorization: authorization,
        'Content-Type': 'application/json',
        ...(etag === undefined ? {} : { 'If-Match': etag }),
      },
      body: JSON.stringify(data),
    })

  async function createPage() {
    return payload.create({
      collection: 'pages',
      draft: true,
      data: { title: 'Original', slug: randomUUID(), layout },
    })
  }

  async function readRevision(id: string, title: string) {
    const response = await draft(id)
    expect(response.status).toBe(200)
    expect(await response.json()).toMatchObject({ id, title })
    const etag = response.headers.get('etag')
    expect(etag).toMatch(/^"profile-draft-[a-f0-9]{64}"$/)
    return etag!
  }

  it('adopts an existing page and its version history on the first standalone edit', async ({
    skip,
  }) => {
    skip(!standalone)
    const { id } = await createPage()
    const oldVersion = await payload.db.versions.pages.findOneAndUpdate(
      { parent: id },
      { $set: { latest: true }, $unset: { __profilePageVersion: 1 } },
      { strict: false },
    )
    await payload.db.collections.pages.updateOne(
      { _id: id },
      { $unset: { [pageHistory]: 1, [pageRevision]: 1 } },
    )
    const tag = await readRevision(id, 'Original')
    const edit = await patch(`${id}?draft=true`, { title: 'Legacy edit' }, tag)
    expect(edit.status).toBe(200)
    expect(edit.headers.get('etag')).toBe(await readRevision(id, 'Legacy edit'))
    const history = await payload.findVersions({
      collection: 'pages',
      where: { parent: { equals: id } },
    })
    expect(history.docs).toHaveLength(2)
    expect(history.docs.map((version) => version.id)).toContain(String(oldVersion!._id))
  })

  it('returns quoted tags and rejects stale edits and publishes after admin autosaves', async () => {
    const { id } = await createPage()
    expect((await rest(`${id}?draft=true&depth=0`)).headers.get('etag')).toBeNull()
    const initial = await readRevision(id, 'Original')
    expect(await readRevision(id, 'Original')).toBe(initial)
    expect((await patch(`${id}?draft=true`, { title: 'Wildcard edit' }, '*')).status).toBe(412)
    const agent = await patch(`${id}?draft=true&depth=0`, { title: 'Agent draft' }, initial)
    expect(agent.status).toBe(200)
    expect(await agent.json()).toMatchObject({
      doc: { id, _status: 'draft', title: 'Agent draft' },
    })
    const agentTag = await readRevision(id, 'Agent draft')
    expect(agent.headers.get('etag')).toBe(agentTag)
    expect(agentTag).not.toBe(initial)

    // Payload can update the same autosave record in place.
    for (const title of ['Admin autosave', 'Latest admin autosave']) {
      expect((await patch(`${id}?draft=true&autosave=true`, { title })).status).toBe(200)
    }
    const staleDraft = await patch(`${id}?draft=true`, { title: 'Stale draft' }, agentTag)
    const stalePublish = await patch(id, { title: 'Stale publish', _status: 'published' }, agentTag)
    expect(staleDraft.status).toBe(412)
    expect(stalePublish.status).toBe(412)
    expect(staleDraft.headers.get('etag')).toBeNull()
    expect(stalePublish.headers.get('etag')).toBeNull()

    const adminTag = await readRevision(id, 'Latest admin autosave')
    const publish = await patch(id, { _status: 'published' }, adminTag)
    expect(publish.status).toBe(200)
    const publicPage = await rest(id)
    expect(await publicPage.json()).toMatchObject({
      title: 'Latest admin autosave',
      _status: 'published',
    })
    expect(publicPage.headers.get('etag')).toBeNull()
    expect(publish.headers.get('etag')).toBe(await readRevision(id, 'Latest admin autosave'))
    expect(publish.headers.get('etag')).not.toBe(adminTag)
  })

  it('rejects an overlapping agent write while an admin draft transaction holds the revision', async ({
    skip,
  }) => {
    skip(standalone)
    const { id } = await createPage()
    const initial = await readRevision(id, 'Original')
    const req = await createLocalReq({}, payload)
    expect(await initTransaction(req)).toBe(true)
    try {
      await payload.update({
        id,
        collection: 'pages',
        data: { title: 'Concurrent admin edit' },
        draft: true,
        req,
      })
      expect(await readRevision(id, 'Original')).toBe(initial)
      const agent = await patch(`${id}?draft=true`, { title: 'Overlapping agent edit' }, initial)
      expect(agent.status).toBe(409)
      expect(agent.headers.get('etag')).toBeNull()
      await commitTransaction(req)
    } finally {
      await killTransaction(req)
    }
    expect(await readRevision(id, 'Concurrent admin edit')).not.toBe(initial)
  })

  it('rejects an earlier draft tag after an ordinary admin publish', async () => {
    const { id } = await createPage()
    const initial = await readRevision(id, 'Original')
    const publish = await patch(id, { title: 'Admin published', _status: 'published' })
    expect(publish.status).toBe(200)
    expect((await patch(`${id}?draft=true`, { title: 'Stale draft' }, initial)).status).toBe(412)
    expect(await readRevision(id, 'Admin published')).not.toBe(initial)
  })

  for (const action of ['autosave', 'publish'] as const) {
    it(`preserves the newer admin save when a standalone agent ${action} is ready to commit`, async ({
      skip,
    }) => {
      skip(!standalone)
      const { id } = await createPage()
      const initial = await readRevision(id, 'Original')
      const pages = payload.db.collections.pages
      const updateOne = pages.updateOne.bind(pages)
      let checkedVisibility = false
      const race = vi.spyOn(pages, 'updateOne').mockImplementationOnce((...args) => {
        return (async () => {
          expect(await readRevision(id, 'Original')).toBe(initial)
          expect((await rest(id)).status).toBe(404)
          const admin = await patch(`${id}?draft=true&autosave=true`, { title: 'Admin won' })
          expect(admin.status).toBe(200)
          checkedVisibility = true
          return await updateOne(...args)
        })() as ReturnType<typeof updateOne>
      })
      try {
        const agent =
          action === 'publish'
            ? await patch(id, { _status: 'published', title: 'Stale agent' }, initial)
            : await patch(`${id}?draft=true&autosave=true`, { title: 'Stale agent' }, initial)
        expect(agent.status).toBe(409)
        expect(agent.headers.get('etag')).toBeNull()
        expect(checkedVisibility).toBe(true)
        expect(await readRevision(id, 'Admin won')).not.toBe(initial)
        expect((await rest(id)).status).toBe(404)
        const history = await payload.findVersions({
          collection: 'pages',
          where: { parent: { equals: id } },
        })
        expect(history.docs.map(({ version }) => version.title)).toEqual(['Admin won', 'Original'])
      } finally {
        race.mockRestore()
      }
    })
  }

  it('invalidates draft tags after standalone draft and published version restores', async ({
    skip,
  }) => {
    skip(!standalone)
    const { id } = await createPage()
    const published = await patch(id, { _status: 'published', title: 'Published' })
    expect(published.status).toBe(200)
    expect((await patch(`${id}?draft=true`, { title: 'Later draft' })).status).toBe(200)
    const laterDraft = await readRevision(id, 'Later draft')
    const versions = await payload.findVersions({
      collection: 'pages',
      where: { parent: { equals: id } },
    })
    const publishedVersion = versions.docs.find(({ version }) => version.title === 'Published')
    const restore = (path: string) =>
      rest(path, { method: 'POST', headers: { Authorization: authorization } })
    expect((await restore(`versions/${publishedVersion!.id}?draft=true`)).status).toBe(200)
    const restoredDraft = await readRevision(id, 'Published')
    expect(restoredDraft).not.toBe(laterDraft)
    expect((await restore(`versions/${publishedVersion!.id}`)).status).toBe(200)
    expect((await patch(id, { _status: 'published' }, restoredDraft)).status).toBe(412)
    expect(await readRevision(id, 'Published')).not.toBe(restoredDraft)
  })

  it('uses the same revision for bulk draft edits and scheduled publish', async ({ skip }) => {
    skip(!standalone)
    const { id } = await createPage()
    const initial = await readRevision(id, 'Original')
    const edited = await payload.update({
      collection: 'pages',
      where: { id: { equals: id } },
      data: { title: 'Bulk draft' },
      draft: true,
    })
    expect(edited.errors).toHaveLength(0)
    const bulkTag = await readRevision(id, 'Bulk draft')
    expect(bulkTag).not.toBe(initial)
    const job = await payload.jobs.queue({
      task: 'schedulePublish',
      input: {
        type: 'publish',
        doc: { relationTo: 'pages', value: id },
        user: { relationTo: 'users', value: adminID },
      },
    })
    await payload.jobs.runByID({ id: job.id })
    expect(await (await rest(id)).json()).toMatchObject({
      title: 'Bulk draft',
      _status: 'published',
    })
    expect((await patch(`${id}?draft=true`, { title: 'Agent stale edit' }, bulkTag)).status).toBe(
      412,
    )
  })

  it('preserves published relationships through conditional edits', async ({ skip }) => {
    skip(!standalone)
    const { id } = await createPage()
    expect((await patch(id, { _status: 'published', roles: [roleID] })).status).toBe(200)
    const tag = await readRevision(id, 'Original')
    expect((await patch(id, { _status: 'published', title: 'Still restricted' }, tag)).status).toBe(
      200,
    )
    const page = await rest(`${id}?depth=0`, { headers: { Authorization: authorization } })
    expect(await page.json()).toMatchObject({ roles: [roleID], title: 'Still restricted' })
    expect((await rest(id)).status).toBe(404)
  })

  it('retains at most 50 published or draft versions and retires them when the page is deleted', async ({
    skip,
  }) => {
    skip(!standalone)
    const { id } = await createPage()
    const where = { parent: { equals: id } }
    for (let index = 0; index < 51; index += 1) {
      const edit = await patch(`${id}?draft=true`, { title: `Draft ${index}` })
      expect(edit.status).toBe(200)
    }
    expect((await payload.countVersions({ collection: 'pages', where })).totalDocs).toBe(50)
    expect(await payload.db.versions.pages.countDocuments({ parent: id })).toBe(50)
    await readRevision(id, 'Draft 50')
    await payload.delete({ collection: 'pages', id })
    expect((await draft(id)).status).toBe(404)
    expect((await payload.countVersions({ collection: 'pages', where })).totalDocs).toBe(0)
    expect(await payload.db.versions.pages.countDocuments({ parent: id })).toBe(0)
  }, 20000)
})
