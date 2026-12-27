import { render } from '@testing-library/react'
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
