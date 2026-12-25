// PersonLink: a link to a person's record in the open almanac, kept as a real address so it can be opened in another tab.
import { addressOf, useNav } from '../app/screens.ts'

export function PersonLink({ almanacKey, id, name, className = 'link-key', onNavigate }: {
  almanacKey: string
  id: string
  name: string
  className?: string
  onNavigate?: () => void
}) {
  const push = useNav((n) => n.push)
  const href = addressOf({ name: 'record', key: almanacKey, tab: 'people', id })
  return (
    <a
      className={className} href={href} data-testid={`person-link-${id}`}
      onClick={(e) => {
        if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
        e.preventDefault()
        onNavigate?.()
        push({ name: 'record', key: almanacKey, tab: 'people', id })
      }}
    >{name}</a>
  )
}
