'use client'

import {
  Button,
  useAuth,
  useConfig,
  useDocumentInfo,
  useListQuery,
  useSelection,
} from '@payloadcms/ui'
import { useState } from 'react'
import { checkRole } from '@/access/utilities'

export type DeleteButtonStatus = {
  message: string
  tone: 'default' | 'error' | 'success'
}

type Props = {
  collection: string
  count: number
  getIDs?: () => Promise<(number | string)[]>
  document?: boolean
  buttonMargin?: boolean
  onStatusChange?: (status: DeleteButtonStatus) => void
  showStatus?: boolean
}

function DeleteButton({
  collection,
  count,
  getIDs,
  document,
  buttonMargin = true,
  onStatusChange,
  showStatus = true,
}: Props) {
  const { user } = useAuth()
  const {
    config: { routes },
  } = useConfig()
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  if (!checkRole(['Admin'], user) || !count) return null
  const cache = collection === 'wanderwheel-cache'
  const label = cache
    ? 'Clear Wanderwheel cache'
    : document
      ? 'Delete'
      : 'Delete selected (' + count + ')'

  function updateStatus(nextMessage: string, tone: DeleteButtonStatus['tone'] = 'default') {
    setMessage(nextMessage)
    onStatusChange?.({ message: nextMessage, tone })
  }

  async function remove() {
    const noun = collection.replace('-', ' ')
    const question = cache
      ? 'Clear all cached Wanderwheel data? Trips and discoveries will stay intact.'
      : `Permanently delete ${count === 1 ? 'this ' + noun.slice(0, -1) : count + ' selected ' + noun}? This cannot be undone.`
    if (!window.confirm(question)) return
    setBusy(true)
    updateStatus('')
    let deleted = 0
    try {
      const ids = (await getIDs?.()) ?? []
      if (!cache && new Set(ids).size !== count) throw new Error()
      for (let i = 0; i < Math.max(1, ids.length); i += 500) {
        const batch = ids.slice(i, i + 500)
        const response = await fetch(routes.api + '/wanderwheel/admin/delete', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(cache ? { collection, clear: true } : { collection, ids: batch }),
        })
        if (!response.ok) throw new Error()
        const result = await response.json()
        deleted += result.deleted
        if (result.failed || (!cache && result.deleted !== batch.length)) throw new Error()
      }
      if (cache) updateStatus('Cleared ' + deleted + ' cache entries.', 'success')
      else if (document) window.location.assign(routes.admin + '/collections/' + collection)
      else window.location.reload()
    } catch {
      updateStatus(
        'Deleted ' + deleted + ' records. Refresh to check the remaining selection.',
        'error',
      )
    } finally {
      setBusy(false)
    }
  }

  const button = (
    <Button
      margin={buttonMargin}
      type="button"
      buttonStyle="secondary"
      disabled={busy}
      onClick={remove}
    >
      {busy ? 'Deleting…' : label}
    </Button>
  )

  if (!showStatus) return button

  return (
    <>
      {button}
      <span role="status">{message}</span>
    </>
  )
}

export function DeleteSelected() {
  const { collectionSlug, query } = useListQuery()
  const { count, selectedIDs, selectAll, getQueryParams } = useSelection()
  const {
    config: { routes },
  } = useConfig()
  async function getIDs() {
    if (selectAll !== 'allAvailable') return selectedIDs
    const params = new URLSearchParams(getQueryParams())
    if (query.search) params.set('search', query.search)
    params.set('select[id]', 'true')
    params.set('depth', '0')
    params.set('limit', '500')
    params.set('sort', 'id')
    const ids: string[] = []
    for (let page = 1; ; page++) {
      params.set('page', String(page))
      const response = await fetch(routes.api + '/' + collectionSlug + '?' + params, {
        cache: 'no-store',
      })
      if (!response.ok) throw new Error()
      const data = await response.json()
      if (data.totalDocs !== count) throw new Error()
      ids.push(...data.docs.map((doc: { id: string }) => doc.id))
      if (!data.hasNextPage) return ids
    }
  }
  return <DeleteButton collection={collectionSlug} count={count} getIDs={getIDs} />
}

export function DeleteDocument() {
  const { id, collectionSlug } = useDocumentInfo()
  return id && collectionSlug ? (
    <DeleteButton collection={collectionSlug} count={1} document getIDs={async () => [id]} />
  ) : null
}

export function ClearWanderwheelCache(props: {
  buttonMargin?: boolean
  onStatusChange?: (status: DeleteButtonStatus) => void
  showStatus?: boolean
} = {}) {
  return <DeleteButton collection="wanderwheel-cache" count={1} {...props} />
}
