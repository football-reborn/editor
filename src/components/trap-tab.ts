// trapTab: keeps Tab and Shift+Tab inside a dialog's root, wrapping at its first and last visible enabled control.
const FOCUSABLE = [
  'a[href]', 'area[href]', 'button', 'input', 'select', 'textarea', 'summary', 'iframe', 'object', 'embed',
  '[contenteditable="true"]', '[tabindex]',
].join(',')

export interface TabEvent {
  key: string
  shiftKey: boolean
  preventDefault(): void
}

function focusables(root: HTMLElement): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => {
    if (el.tabIndex < 0) return false
    if (el.matches(':disabled')) return false
    if (el.closest('[hidden]') || el.closest('[inert]')) return false
    if (el.getAttribute('aria-hidden') === 'true') return false
    if (el.getClientRects().length === 0) return false
    const style = getComputedStyle(el)
    return style.display !== 'none' && style.visibility !== 'hidden'
  })
}

export function trapTab(event: TabEvent, root: HTMLElement | null): void {
  if (event.key !== 'Tab' || root === null) return
  const items = focusables(root)
  if (items.length === 0) {
    event.preventDefault()
    root.focus({ preventScroll: true })
    return
  }
  const active = document.activeElement instanceof HTMLElement ? document.activeElement : null
  const index = active === null ? -1 : items.indexOf(active)
  if (event.shiftKey) {
    if (index <= 0) {
      event.preventDefault()
      items[items.length - 1]!.focus()
    }
    return
  }
  if (index === -1 || index === items.length - 1) {
    event.preventDefault()
    items[0]!.focus()
  }
}
