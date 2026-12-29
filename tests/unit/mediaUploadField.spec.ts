import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { createElement } from 'react'
import { afterEach, expect, it, vi } from 'vitest'
import { MediaUploadField } from '@/components/Journal/MediaUploadField'

afterEach(cleanup)

it('opens the upgrade prompt from the locked upload field', () => {
  const onUpgrade = vi.fn()
  const { container } = render(
    createElement(MediaUploadField, { value: [], onChange: vi.fn(), onUpgrade }),
  )
  expect(container.querySelector('input')).toBeNull()
  fireEvent.click(screen.getByText('Upgrade to Pro to attach media to stops and rides'))
  expect(onUpgrade).toHaveBeenCalledOnce()
})

it('rejects oversized photos before upload', async () => {
  const onChange = vi.fn()
  render(createElement(MediaUploadField, { value: [], onChange }))
  const file = new File(['x'], 'big.jpg', { type: 'image/jpeg' })
  Object.defineProperty(file, 'size', { value: 16 * 1024 * 1024 })
  fireEvent.change(screen.getByLabelText('Photos and videos', { selector: 'input' }), {
    target: { files: [file] },
  })
  expect((await screen.findByRole('alert')).textContent).toContain('15MB')
  expect(onChange).not.toHaveBeenCalled()
})
