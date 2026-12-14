import React from 'react'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import MCPAPIKeys from '@/components/Admin/MCPAPIKeys'

const state = vi.hoisted(() => ({
  user: { id: 'owner', collection: 'users', roleNames: ['Admin'] },
  id: 'owner',
}))
vi.mock('@payloadcms/ui', () => ({
  useAuth: () => ({ user: state.user }),
  useDocumentInfo: () => ({ id: state.id }),
  useConfig: () => ({ config: { routes: { api: '/api' } } }),
  Button: ({
    children,
    buttonStyle: _style,
    ...props
  }: React.ButtonHTMLAttributes<HTMLButtonElement> & { buttonStyle?: string }) =>
    React.createElement('button', props, children),
}))
const key = {
  id: 'key1',
  label: 'NodesUI',
  createdAt: '2026-12-04T12:00:00Z',
  hasAPIKey: true,
  pages: { find: true },
  media: {},
}
const json = (body: unknown, ok = true) => ({ ok, json: async () => body })
let fetchMock: ReturnType<typeof vi.fn>
const writeText = vi.fn()

beforeEach(() => {
  state.id = 'owner'
  state.user = { id: 'owner', collection: 'users', roleNames: ['Admin'] }
  fetchMock = vi.fn()
  vi.stubGlobal('fetch', fetchMock)
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } })
  writeText.mockReset().mockResolvedValue(undefined)
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('MCP keys on the user profile', () => {
  it('shows controls only on the signed-in user profile with admin access', () => {
    state.id = 'someone-else'
    const view = render(React.createElement(MCPAPIKeys))
    expect(view.container.textContent).toBe('')
    state.id = 'owner'
    state.user.roleNames = ['Customer']
    view.rerender(React.createElement(MCPAPIKeys))
    expect(view.container.textContent).toBe('')
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('creates a key with explicit permissions and displays the secret only after success', async () => {
    fetchMock.mockResolvedValueOnce(json({ docs: [] })).mockResolvedValueOnce(json({ doc: key }))
    render(React.createElement(MCPAPIKeys))
    await screen.findByText('No MCP keys yet.')
    fireEvent.change(screen.getByLabelText('Key label'), { target: { value: 'NodesUI' } })
    fireEvent.click(screen.getAllByLabelText('Read')[0])
    fireEvent.click(screen.getByRole('button', { name: 'Create MCP key' }))
    await screen.findByText('MCP key created.')
    const [path, init] = fetchMock.mock.calls[1]
    expect(path).toBe('/api/payload-mcp-api-keys')
    const data = JSON.parse(init.body)
    expect(data.apiKey).toMatch(/^[a-f0-9]{64}$/)
    expect(data.user).toBeUndefined()
    expect(data.pages).toEqual({ find: true, create: false, update: false, delete: false })
    expect((screen.getByLabelText('MCP key') as HTMLInputElement).value).toBe(data.apiKey)
    fireEvent.click(screen.getByRole('button', { name: 'Copy key' }))
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(data.apiKey))
    expect(fetchMock).toHaveBeenCalledTimes(2)
    fireEvent.click(screen.getByRole('button', { name: 'Hide key' }))
    expect(screen.queryByLabelText('MCP key')).toBeNull()
  })

  it('edits capabilities without rotating the key, securely copies, regenerates and revokes', async () => {
    fetchMock
      .mockResolvedValueOnce(json({ docs: [key] }))
      .mockResolvedValueOnce(json({ doc: { ...key, pages: { find: true, update: true } } }))
      .mockResolvedValueOnce(json({ apiKey: 'existing-secret' }))
      .mockResolvedValueOnce(json({ doc: key }))
      .mockResolvedValueOnce(json({ doc: key }))
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    render(React.createElement(MCPAPIKeys))
    await screen.findByText('NodesUI')
    fireEvent.click(screen.getByRole('button', { name: 'Edit permissions' }))
    fireEvent.click(screen.getAllByLabelText('Update')[0])
    fireEvent.click(screen.getByRole('button', { name: 'Save permissions' }))
    await screen.findByText('Permissions saved.')
    expect(JSON.parse(fetchMock.mock.calls[1][1].body).apiKey).toBeUndefined()
    expect(JSON.parse(fetchMock.mock.calls[1][1].body).pages.update).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: 'Copy key' }))
    await waitFor(() => expect(writeText).toHaveBeenCalledWith('existing-secret'))
    expect(fetchMock.mock.calls[2][0]).toBe('/api/payload-mcp-api-keys/key1/api-key/reveal')
    fireEvent.click(screen.getByRole('button', { name: 'Regenerate' }))
    await screen.findByText('MCP key regenerated. The previous key no longer works.')
    expect(JSON.parse(fetchMock.mock.calls[3][1].body).apiKey).toMatch(/^[a-f0-9]{64}$/)
    fireEvent.click(screen.getByRole('button', { name: 'Revoke' }))
    await screen.findByText('MCP key revoked.')
    expect(fetchMock.mock.calls[4][1].method).toBe('DELETE')
    expect(screen.queryByLabelText('MCP key')).toBeNull()
    expect(screen.queryByText('NodesUI')).toBeNull()
  })

  it('keeps a failed creation out of the list and supports manual copy when clipboard is denied', async () => {
    fetchMock.mockResolvedValueOnce(json({ docs: [] })).mockResolvedValueOnce(json({}, false))
    const view = render(React.createElement(MCPAPIKeys))
    await screen.findByText('No MCP keys yet.')
    fireEvent.change(screen.getByLabelText('Key label'), { target: { value: 'Failed key' } })
    fireEvent.click(screen.getByRole('button', { name: 'Create MCP key' }))
    await screen.findByRole('alert')
    expect(screen.queryByLabelText('MCP key')).toBeNull()
    view.unmount()
    fetchMock
      .mockResolvedValueOnce(json({ docs: [key] }))
      .mockResolvedValueOnce(json({ apiKey: 'manual-copy' }))
    writeText.mockRejectedValueOnce(new Error('Clipboard denied'))
    render(React.createElement(MCPAPIKeys))
    await screen.findByText('NodesUI')
    fireEvent.click(screen.getByRole('button', { name: 'Copy key' }))
    await screen.findByText('Select and copy the key below.')
    expect((screen.getByLabelText('MCP key') as HTMLInputElement).value).toBe('manual-copy')
  })
})
