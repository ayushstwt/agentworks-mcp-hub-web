import { render, screen } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { ConfirmDialog } from './ConfirmDialog'

it('closes while it is still in the page, because only then a browser gives the focus back', () => {
  const inPage: boolean[] = []
  vi.spyOn(HTMLDialogElement.prototype, 'close').mockImplementation(function (this: HTMLDialogElement) {
    inPage.push(this.isConnected)
  })
  const { unmount } = render(
    <ConfirmDialog title="Sure?" confirmLabel="Yes" sending={false} onConfirm={vi.fn()} onCancel={vi.fn()}>
      Text
    </ConfirmDialog>,
  )
  unmount()
  expect(inPage).toEqual([true])
})

it('starts at the top of a long text, although a browser scrolls to the first control', () => {
  vi.spyOn(HTMLDialogElement.prototype, 'showModal').mockImplementation(function (this: HTMLDialogElement) {
    this.open = true
    this.scrollTop = 400
  })
  render(
    <ConfirmDialog title="Sure?" confirmLabel="Yes" sending={false} onConfirm={vi.fn()} onCancel={vi.fn()}>
      Text
    </ConfirmDialog>,
  )
  expect(screen.getByRole('dialog').scrollTop).toBe(0)
  expect(screen.getByRole('button', { name: 'Go back' })).toHaveFocus()
})
