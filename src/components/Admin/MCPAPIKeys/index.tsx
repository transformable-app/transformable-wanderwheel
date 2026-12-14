'use client'

import React, { useEffect, useState } from 'react'
import { Button, useAuth, useConfig, useDocumentInfo } from '@payloadcms/ui'
import type { PayloadMcpApiKey } from '@/payload-types'
import { userHasCustomerRole } from '@/access/contentManagerRestrictions'
import {
  emptyMCPCapabilities,
  mcpCollections,
  mcpOperations,
  type MCPCapabilities,
} from '@/plugins/mcpCapabilities'
import './index.scss'

type Key = Pick<PayloadMcpApiKey, 'id' | 'label' | 'createdAt' | 'pages' | 'media' | 'hasAPIKey'>

const capabilitiesOf = (key: Key): MCPCapabilities =>
  Object.fromEntries(
    mcpCollections.map((slug) => [
      slug,
      Object.fromEntries(
        mcpOperations.map((operation) => [operation, key[slug]?.[operation] === true]),
      ),
    ]),
  ) as MCPCapabilities

const newSecret = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(32)), (byte) =>
    byte.toString(16).padStart(2, '0'),
  ).join('')

export default function MCPAPIKeys() {
  const { user } = useAuth()
  const { id } = useDocumentInfo()
  const { config } = useConfig()
  const [keys, setKeys] = useState<Key[]>([])
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [label, setLabel] = useState('')
  const [editing, setEditing] = useState<string | null>(null)
  const [permissions, setPermissions] = useState(emptyMCPCapabilities)
  const [secret, setSecret] = useState<{ id: string; value: string } | null>(null)
  const ownProfile = user?.collection === 'users' && String(id) === String(user.id)
  const canManage = ownProfile && !userHasCustomerRole(user)
  const api = config.routes.api
  const endpoint = `${api}/payload-mcp-api-keys`

  async function request(path: string, method = 'GET', data?: Record<string, unknown>) {
    const response = await fetch(path, {
      method,
      credentials: 'include',
      cache: 'no-store',
      headers: data ? { 'Content-Type': 'application/json' } : undefined,
      body: data ? JSON.stringify(data) : undefined,
    })
    if (!response.ok) throw new Error('Could not update MCP keys. Refresh and try again.')
    return response.json()
  }

  useEffect(() => {
    if (!canManage) return
    let active = true
    setLoading(true)
    setSecret(null)
    setError('')
    fetch(`${endpoint}?depth=0&pagination=false&sort=-createdAt`, {
      credentials: 'include',
      cache: 'no-store',
    })
      .then(async (response) => {
        if (!response.ok) throw new Error('Could not load MCP keys.')
        const result = await response.json()
        if (active) setKeys(result.docs)
      })
      .catch((err: unknown) => {
        if (active) setError(err instanceof Error ? err.message : 'Could not load MCP keys.')
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [canManage, endpoint, user?.id])

  const run = async (action: () => Promise<void>) => {
    setBusy(true)
    setError('')
    setMessage('')
    try {
      await action()
    } catch {
      setError('Could not update MCP keys. Refresh and try again.')
    } finally {
      setBusy(false)
    }
  }

  const resetEditor = () => {
    setEditing(null)
    setLabel('')
    setPermissions(emptyMCPCapabilities())
  }

  const save = () =>
    run(async () => {
      const value = editing ? undefined : newSecret()
      const result = await request(
        editing ? `${endpoint}/${editing}` : endpoint,
        editing ? 'PATCH' : 'POST',
        {
          label: label.trim(),
          ...permissions,
          ...(value ? { apiKey: value, enableAPIKey: true } : {}),
        },
      )
      const doc: Key = result.doc
      setKeys((current) => [doc, ...current.filter((key) => key.id !== doc.id)])
      if (value) setSecret({ id: doc.id, value })
      setMessage(editing ? 'Permissions saved.' : 'MCP key created.')
      resetEditor()
    })

  const copy = (key: Key) =>
    run(async () => {
      const value =
        secret?.id === key.id
          ? secret.value
          : (await request(`${endpoint}/${key.id}/api-key/reveal`, 'POST')).apiKey
      setSecret({ id: key.id, value })
      try {
        await navigator.clipboard.writeText(value)
        setMessage('MCP key copied.')
      } catch {
        setMessage('Select and copy the key below.')
      }
    })

  if (!canManage) return null

  return (
    <section className="mcp-api-keys" aria-label="MCP API Keys">
      <h2>MCP API Keys</h2>
      <p>Manage MCP access for your user. Changes here take effect immediately.</p>
      <p>
        Connect to <code>{api}/mcp</code> with <code>Authorization: Bearer &lt;MCP key&gt;</code>.
      </p>
      <p>Selected operations remain subject to your user’s document and field permissions.</p>
      {error && <p role="alert">{error}</p>}
      {message && <p role="status">{message}</p>}
      {secret && (
        <div className="mcp-api-keys__secret">
          <label htmlFor="mcp-secret">MCP key</label>
          <input
            id="mcp-secret"
            readOnly
            value={secret.value}
            autoComplete="off"
            spellCheck={false}
            onFocus={(event) => event.target.select()}
          />
          <Button type="button" buttonStyle="secondary" onClick={() => setSecret(null)}>
            Hide key
          </Button>
        </div>
      )}
      {loading ? (
        <p>Loading MCP keys…</p>
      ) : keys.length === 0 ? (
        <p>No MCP keys yet.</p>
      ) : (
        <ul className="mcp-api-keys__list">
          {keys.map((key) => (
            <li key={key.id}>
              <strong>{key.label || 'Untitled MCP key'}</strong>
              <small>Created {new Date(key.createdAt).toLocaleDateString()}</small>
              <p>
                {mcpCollections
                  .map(
                    (slug) =>
                      `${slug}: ${
                        mcpOperations.filter((operation) => key[slug]?.[operation]).join(', ') ||
                        'none'
                      }`,
                  )
                  .join(' · ')}
              </p>
              <div className="mcp-api-keys__actions">
                <Button
                  type="button"
                  buttonStyle="secondary"
                  disabled={busy || key.hasAPIKey === false}
                  onClick={() => copy(key)}
                >
                  Copy key
                </Button>
                <Button
                  type="button"
                  buttonStyle="secondary"
                  disabled={busy}
                  onClick={() => {
                    setSecret(null)
                    setEditing(key.id)
                    setLabel(key.label || '')
                    setPermissions(capabilitiesOf(key))
                  }}
                >
                  Edit permissions
                </Button>
                <Button
                  type="button"
                  buttonStyle="secondary"
                  disabled={busy}
                  onClick={() => {
                    if (
                      !window.confirm(
                        'Regenerate this MCP key? The current key will stop working immediately.',
                      )
                    )
                      return
                    void run(async () => {
                      setSecret(null)
                      const value = newSecret()
                      const result = await request(`${endpoint}/${key.id}`, 'PATCH', {
                        apiKey: value,
                        enableAPIKey: true,
                      })
                      setKeys((current) =>
                        current.map((entry) => (entry.id === key.id ? result.doc : entry)),
                      )
                      setSecret({ id: key.id, value })
                      setMessage('MCP key regenerated. The previous key no longer works.')
                    })
                  }}
                >
                  Regenerate
                </Button>
                <Button
                  type="button"
                  buttonStyle="secondary"
                  disabled={busy}
                  onClick={() => {
                    if (
                      !window.confirm(
                        'Revoke this MCP key? Connected clients will lose access immediately.',
                      )
                    )
                      return
                    void run(async () => {
                      await request(`${endpoint}/${key.id}`, 'DELETE')
                      setKeys((current) => current.filter((entry) => entry.id !== key.id))
                      if (secret?.id === key.id) setSecret(null)
                      if (editing === key.id) resetEditor()
                      setMessage('MCP key revoked.')
                    })
                  }}
                >
                  Revoke
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
      <fieldset disabled={busy || loading} className="mcp-api-keys__editor">
        <legend>{editing ? 'Edit MCP key' : 'Create MCP key'}</legend>
        <label htmlFor="mcp-key-label">Key label</label>
        <input
          id="mcp-key-label"
          value={label}
          onChange={(event) => setLabel(event.target.value)}
          maxLength={120}
        />
        <div className="mcp-api-keys__permissions">
          {mcpCollections.map((slug) => (
            <fieldset key={slug}>
              <legend>{slug === 'pages' ? 'Pages' : 'Media'}</legend>
              {mcpOperations.map((operation) => (
                <label key={operation}>
                  <input
                    type="checkbox"
                    checked={permissions[slug][operation]}
                    onChange={(event) =>
                      setPermissions((current) => ({
                        ...current,
                        [slug]: { ...current[slug], [operation]: event.target.checked },
                      }))
                    }
                  />
                  {operation === 'find'
                    ? 'Read'
                    : operation.charAt(0).toUpperCase() + operation.slice(1)}
                </label>
              ))}
            </fieldset>
          ))}
        </div>
        <div className="mcp-api-keys__actions">
          <Button type="button" disabled={busy || loading || !label.trim()} onClick={save}>
            {busy ? 'Saving…' : editing ? 'Save permissions' : 'Create MCP key'}
          </Button>
          {editing && (
            <Button type="button" buttonStyle="secondary" onClick={resetEditor}>
              Cancel
            </Button>
          )}
        </div>
      </fieldset>
    </section>
  )
}
