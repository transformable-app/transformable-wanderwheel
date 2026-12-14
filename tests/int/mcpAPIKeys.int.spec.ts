// @vitest-environment node
import { randomBytes, randomUUID } from 'node:crypto'
import { getPayload, handleEndpoints, type Payload } from 'payload'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

vi.mock('next/cache', () => ({ revalidatePath: vi.fn(), revalidateTag: vi.fn() }))

const mongoURL = process.env.PROFILE_MCP_TEST_MONGODB_URL
describe.skipIf(!mongoURL)('profile MCP API keys', () => {
  const cacheKey = randomUUID()
  let payload: Payload
  let owner: { id: string; authorization: string }
  let other: { id: string; authorization: string }
  let customer: { id: string; authorization: string }
  const secret = () => randomBytes(32).toString('hex')
  const rest = (path: string, authorization?: string, method = 'GET', body?: unknown) =>
    handleEndpoints({
      config: payload.config,
      payloadInstanceCacheKey: cacheKey,
      request: new Request(`http://localhost/api/${path}`, {
        method,
        headers: {
          ...(authorization ? { Authorization: authorization } : {}),
          'Content-Type': 'application/json',
          Accept: 'application/json, text/event-stream',
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      }),
    })
  const keys = 'payload-mcp-api-keys'
  async function createUser(name: string, roleName: string) {
    const role = await payload.create({ collection: 'roles', data: { name: roleName } })
    const credentials = { email: `${name}@example.test`, password: randomUUID() }
    const user = await payload.create({
      collection: 'users',
      data: { ...credentials, roles: [role.id] },
    })
    const { token } = await payload.login({ collection: 'users', data: credentials })
    return { id: user.id, authorization: `JWT ${token}` }
  }
  async function createKey(apiKey: string, data: Record<string, unknown> = {}) {
    const response = await rest(keys, owner.authorization, 'POST', {
      label: 'Test MCP key',
      apiKey,
      enableAPIKey: true,
      pages: { find: true },
      ...data,
    })
    expect(response.status).toBe(201)
    const result = await response.json()
    expect(result.doc.apiKey).toBeUndefined()
    expect(result.doc.apiKeyIndex).toBeUndefined()
    return result.doc
  }
  async function rpc(apiKey: string, method: string, params: unknown = {}) {
    const response = await rest('mcp', `Bearer ${apiKey}`, 'POST', {
      jsonrpc: '2.0',
      id: 1,
      method,
      params,
    })
    const text = await response.text()
    const event = text.split('\n').find((line) => line.startsWith('data: '))
    return { status: response.status, body: JSON.parse(event ? event.slice(6) : text) }
  }

  beforeAll(async () => {
    const url = new URL(mongoURL!)
    url.pathname = `/profile_mcp_test_${cacheKey.replaceAll('-', '')}`
    vi.stubEnv('DATABASE_URL', url.toString())
    vi.stubEnv('PAYLOAD_SECRET', randomUUID())
    vi.stubEnv('PAYLOAD_JOBS_AUTORUN', 'false')
    const { default: config } = await import('@/payload.config')
    payload = await getPayload({ config, key: cacheKey })
    await Promise.all(Object.values(payload.db.collections).map((model) => model.init()))
    owner = await createUser('owner', 'Admin')
    other = await createUser('other', 'Content Manager')
    customer = await createUser('customer', 'Customer')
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

  it('requires authentication and prevents customer key issuance', async () => {
    expect((await rest(keys)).status).toBe(403)
    expect((await rest(keys, undefined, 'POST', { apiKey: secret() })).status).toBe(403)
    expect((await rest(keys, customer.authorization, 'POST', { apiKey: secret() })).status).toBe(
      403,
    )
  })

  it('binds creation to the requester and prevents cross-user read, change, reveal and deletion', async () => {
    const key = await createKey(secret(), { user: other.id })
    expect(key.user.id ?? key.user).toBe(owner.id)
    const list = await (await rest(`${keys}?depth=0`, other.authorization)).json()
    expect(list.docs.some((doc: { id: string }) => doc.id === key.id)).toBe(false)
    for (const [method, suffix, body] of [
      ['GET', '', undefined],
      ['PATCH', '', { label: 'Stolen' }],
      ['DELETE', '', undefined],
      ['POST', '/api-key/reveal', undefined],
    ] as const) {
      expect(
        (await rest(`${keys}/${key.id}${suffix}`, other.authorization, method, body)).status,
      ).toBeGreaterThanOrEqual(400)
    }
    const update = await rest(`${keys}/${key.id}`, owner.authorization, 'PATCH', { user: other.id })
    expect(update.status).toBe(200)
    const read = await (await rest(`${keys}/${key.id}?depth=0`, owner.authorization)).json()
    expect(read.user).toBe(owner.id)
    expect(read.apiKey).toBeUndefined()
    expect(read.apiKeyIndex).toBeUndefined()
    expect(read.hasAPIKey).toBe(true)
  })

  it('copies securely, rotates credentials, applies live capabilities and revokes MCP access', async () => {
    const original = secret()
    const key = await createKey(original)
    const reveal = await rest(`${keys}/${key.id}/api-key/reveal`, owner.authorization, 'POST')
    expect(reveal.headers.get('cache-control')).toBe('no-store')
    expect(await reveal.json()).toEqual({ apiKey: original })
    const stored = await payload.db.collections[keys].findById(key.id).lean<{ apiKey: string }>()
    if (!stored) throw new Error('MCP key was not stored')
    expect(stored.apiKey).not.toBe(original)
    expect(payload.decrypt(stored.apiKey)).toBe(original)
    const user = await (await rest(`users/${owner.id}`, owner.authorization)).json()
    expect(JSON.stringify(user)).not.toContain(original)
    const initialize = await rpc(original, 'initialize', {
      protocolVersion: '2025-03-26',
      capabilities: {},
      clientInfo: { name: 'test', version: '1' },
    })
    expect(initialize.status).toBe(200)
    expect(initialize.body.result.serverInfo).toBeDefined()
    const tools = await rpc(original, 'tools/list')
    expect(tools.body.result.tools.map((tool: { name: string }) => tool.name)).toEqual([
      'findPages',
    ])
    const denied = await rpc(original, 'tools/call', {
      name: 'deletePages',
      arguments: { id: randomUUID() },
    })
    expect(denied.body.result?.isError ?? Boolean(denied.body.error)).toBe(true)
    expect(
      (
        await rest(`${keys}/${key.id}`, owner.authorization, 'PATCH', {
          pages: { find: true, create: true, update: true, delete: true },
        })
      ).status,
    ).toBe(200)
    const allTools = (await rpc(original, 'tools/list')).body.result.tools
    expect(allTools.map((tool: { name: string }) => tool.name).sort()).toEqual([
      'createPages',
      'deletePages',
      'findPages',
      'updatePages',
    ])
    const logs = await payload.find({ collection: 'activity-log', limit: 100, depth: 0 })
    expect(JSON.stringify(logs.docs)).not.toContain(original)
    const permissions = await rest(`${keys}/${key.id}`, owner.authorization, 'PATCH', {
      pages: { find: false, create: false, update: false, delete: false },
      media: { find: true },
    })
    expect(permissions.status).toBe(200)
    expect(
      (await rpc(original, 'tools/list')).body.result.tools.map(
        (tool: { name: string }) => tool.name,
      ),
    ).toEqual(['findMedia'])
    const rotated = secret()
    expect(
      (await rest(`${keys}/${key.id}`, owner.authorization, 'PATCH', { apiKey: rotated })).status,
    ).toBe(200)
    expect((await rpc(original, 'tools/list')).status).toBe(401)
    expect((await rpc(rotated, 'tools/list')).status).toBe(200)
    expect((await rest(`${keys}/${key.id}`, owner.authorization, 'DELETE')).status).toBe(200)
    expect((await rpc(rotated, 'tools/list')).status).toBe(401)
  })

  it('enforces page role access through MCP and preserves normal user API keys and schema access', async () => {
    const privateRole = await payload.create({
      collection: 'roles',
      data: { name: 'Private page' },
    })
    const page = await payload.create({
      collection: 'pages',
      draft: true,
      data: { title: 'Role restricted page', slug: randomUUID(), roles: [privateRole.id] },
    })
    const apiKey = secret()
    const response = await rest(keys, other.authorization, 'POST', {
      label: 'Restricted key',
      apiKey,
      pages: { find: true },
    })
    expect(response.status).toBe(201)
    const result = await rpc(apiKey, 'tools/call', {
      name: 'findPages',
      arguments: { id: page.id, draft: true },
    })
    expect(JSON.stringify(result.body)).not.toContain('Role restricted page')
    expect(JSON.stringify(result.body)).toContain('not found')
    const allowedPage = await payload.create({
      collection: 'pages',
      draft: true,
      data: { title: 'Accessible page', slug: randomUUID() },
    })
    const allowed = await rpc(apiKey, 'tools/call', {
      name: 'findPages',
      arguments: { id: allowedPage.id, draft: true },
    })
    expect(JSON.stringify(allowed.body)).toContain('Accessible page')
    const normalKey = secret()
    await payload.update({
      collection: 'users',
      id: owner.id,
      data: { apiKey: normalKey, enableAPIKey: true },
    })
    expect((await rest('nodesui/schema-profile', `users API-Key ${normalKey}`)).status).toBe(200)
    expect((await rpc(normalKey, 'tools/list')).status).toBe(401)
    // The existing schema companion is public in this checkout; preserve that contract.
    expect((await rest('nodesui/schema-profile')).status).toBe(200)
    const ordinaryAuth = await payload.auth({
      headers: new Headers({ Authorization: `${keys} API-Key ${apiKey}` }),
    })
    expect(ordinaryAuth.user).toBeNull()
    expect(
      (await rest(`pages/${page.id}`, `${keys} API-Key ${apiKey}`, 'PATCH', { title: 'Bypass' }))
        .status,
    ).toBe(403)
  })
})
