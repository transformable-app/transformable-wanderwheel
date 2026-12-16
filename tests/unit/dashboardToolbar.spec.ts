import { createElement } from 'react'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const authState = vi.hoisted(() => ({
  user: { roleNames: ['Admin'] } as { roleNames?: string[] } | null,
}))

vi.mock('@payloadcms/ui', () => ({
  Button: ({
    children,
    margin: _margin,
    buttonStyle: _buttonStyle,
    className,
    disabled,
    onClick,
    type = 'button',
  }: {
    children?: React.ReactNode
    margin?: boolean
    buttonStyle?: string
    className?: string
    disabled?: boolean
    onClick?: () => void
    type?: 'button' | 'submit'
  }) =>
    createElement(
      'button',
      {
        className,
        disabled,
        onClick,
        type,
      },
      children,
    ),
  useAuth: () => ({ user: authState.user }),
  useConfig: () => ({ config: { routes: { admin: '/admin', api: '/api' } } }),
  useDocumentInfo: () => ({ collectionSlug: undefined, id: undefined }),
  useListQuery: () => ({ collectionSlug: '', query: {} }),
  useSelection: () => ({
    count: 0,
    getQueryParams: () => '',
    selectAll: 'none',
    selectedIDs: [],
  }),
}))

import { SyncBusinessProfilesAllButton } from '@/components/Admin/SyncBusinessProfilesAllButton'
import { DashboardToolbar } from '@/components/BeforeDashboard/DashboardToolbar'

beforeEach(() => {
  vi.clearAllMocks()
  authState.user = { roleNames: ['Admin'] }
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('DashboardToolbar', () => {
  it('organizes run, cache clear, and sync buttons in a single toolbar for admins', () => {
    render(createElement(DashboardToolbar))

    const toolbar = screen.getByRole('toolbar', { name: 'Admin actions' })
    const buttons = Array.from(toolbar.querySelectorAll('button'))
    expect(buttons.map((b) => b.textContent)).toEqual([
      'Run all discovery',
      'Clear Wanderwheel cache',
      'Sync business profiles',
    ])

    const status = screen.getByRole('status')
    expect(status.textContent).toContain(
      'Refresh discovery and publish missing stops, rides and events for upcoming trip days.',
    )
  })

  it('shows only sync for non-admin users without admin discovery hint', () => {
    authState.user = { roleNames: ['Editor'] }
    render(createElement(DashboardToolbar))

    const toolbar = screen.getByRole('toolbar', { name: 'Admin actions' })
    const buttons = Array.from(toolbar.querySelectorAll('button'))
    expect(buttons.map((b) => b.textContent)).toEqual(['Sync business profiles'])
    expect(screen.queryByRole('status')).toBeNull()
  })

  it('displays action results in the shared toolbar status region', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        text: async () => JSON.stringify({ candidates: 3, failed: 0, succeeded: 3 }),
      }),
    )

    render(createElement(DashboardToolbar))

    fireEvent.click(screen.getByRole('button', { name: 'Sync business profiles' }))

    await waitFor(() => {
      expect(screen.getByRole('status').textContent).toContain(
        'Candidates: 3 | Succeeded: 3 | Failed: 0',
      )
    })
  })

  it('preserves inline status messages when SyncBusinessProfilesAllButton is rendered standalone', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        text: async () => JSON.stringify({ candidates: 1, failed: 0, succeeded: 1 }),
      }),
    )

    render(createElement(SyncBusinessProfilesAllButton))
    fireEvent.click(screen.getByRole('button', { name: 'Sync business profiles' }))

    await waitFor(() => {
      expect(screen.getByText('Candidates: 1 | Succeeded: 1 | Failed: 0')).toBeTruthy()
    })
  })
})
