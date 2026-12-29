import { createElement } from 'react'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { PlanChat } from '@/components/Journal/PlanChat'
const mocks = vi.hoisted(() => {
  class MobileError extends Error {
    status: number
    code: string
    constructor(status: number, code: string) {
      super(code)
      this.status = status
      this.code = code
    }
  }
  return { versions: vi.fn(), chat: vi.fn(), rollback: vi.fn(), MobileError }
})
vi.mock('@/lib/wanderwheel/client', () => ({
  wanderwheel: () => ({
    trip: () => ({ planVersions: mocks.versions, chat: mocks.chat, rollback: mocks.rollback }),
  }),
  MobileError: mocks.MobileError,
}))
const original = {
  id: 'original',
  createdAt: '2026-06-16T18:00:00Z',
  source: 'original',
  message: '',
  reply: 'Original plan',
}
beforeEach(() => {
  vi.clearAllMocks()
  mocks.versions.mockResolvedValue({ revision: 1, versions: [original] })
  Element.prototype.scrollIntoView = vi.fn()
})
afterEach(cleanup)
it('keeps a floating launcher and sends an edit using the current revision', async () => {
  mocks.chat.mockResolvedValue({
    revision: 2,
    reply: 'Ride moved later.',
    versions: [
      original,
      {
        ...original,
        id: 'edit',
        source: 'gemini',
        message: 'Ride later',
        reply: 'Ride moved later.',
      },
    ],
  })
  const changed = vi.fn().mockResolvedValue(undefined)
  render(
    createElement(PlanChat, { tripId: 'trip', revision: 1, canEdit: true, onChanged: changed }),
  )
  fireEvent.click(screen.getByRole('button', { name: /Plan with AI/ }))
  await waitFor(() => expect(screen.queryByText('Loading plan history…')).toBeNull())
  fireEvent.change(screen.getByLabelText('Ask Gemini to change your plan'), {
    target: { value: 'Ride later' },
  })
  fireEvent.click(screen.getByRole('button', { name: 'Send plan change' }))
  await waitFor(() => expect(mocks.chat).toHaveBeenCalledWith('Ride later', 1))
  await waitFor(() => expect(changed).toHaveBeenCalledOnce())
})
it('shows the version timeline to viewers without edit or restore controls', async () => {
  render(
    createElement(PlanChat, { tripId: 'trip', revision: 1, canEdit: false, onChanged: vi.fn() }),
  )
  fireEvent.click(screen.getByRole('button', { name: /Plan with AI/ }))
  await waitFor(() => expect(screen.queryByText('Loading plan history…')).toBeNull())
  fireEvent.click(screen.getByRole('button', { name: /Versions/ }))
  expect(screen.getByText(/Version 1/)).toBeTruthy()
  expect(screen.queryByRole('button', { name: 'Restore this version' })).toBeNull()
  expect(screen.queryByRole('button', { name: 'Send plan change' })).toBeNull()
})
it('requires an explicit restore action from the timeline', async () => {
  mocks.rollback.mockResolvedValue({ revision: 2, reply: 'Restored', versions: [original] })
  render(
    createElement(PlanChat, {
      tripId: 'trip',
      revision: 1,
      canEdit: true,
      onChanged: vi.fn().mockResolvedValue(undefined),
    }),
  )
  fireEvent.click(screen.getByRole('button', { name: /Plan with AI/ }))
  await waitFor(() => expect(screen.queryByText('Loading plan history…')).toBeNull())
  fireEvent.click(screen.getByRole('button', { name: /Versions/ }))
  fireEvent.click(screen.getByRole('button', { name: 'Restore this version' }))
  expect(mocks.rollback).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: 'Restore plan' }))
  await waitFor(() => expect(mocks.rollback).toHaveBeenCalledWith('original', 1))
})
it('shows the upgrade message when the free prompt pool is exhausted', async () => {
  mocks.chat.mockRejectedValue(new mocks.MobileError(402, 'FREE_PROMPT_LIMIT_REACHED'))
  render(
    createElement(PlanChat, {
      tripId: 'trip',
      revision: 1,
      canEdit: true,
      onChanged: vi.fn().mockResolvedValue(undefined),
    }),
  )
  fireEvent.click(screen.getByRole('button', { name: /Plan with AI/ }))
  await waitFor(() => expect(screen.queryByText('Loading plan history…')).toBeNull())
  fireEvent.change(screen.getByLabelText('Ask Gemini to change your plan'), {
    target: { value: 'Move my stop' },
  })
  fireEvent.click(screen.getByRole('button', { name: 'Send plan change' }))
  await waitFor(() => expect(screen.queryByText(/all five free AI prompts/)).toBeTruthy())
  expect(screen.getByRole('link', { name: 'View pricing' })).toBeTruthy()
})
