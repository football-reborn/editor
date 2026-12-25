// Toast: one status line, announced by its role.
export function Toast({ text, role = 'status' }: { text: string | null; role?: 'status' | 'alert' }) {
  if (!text) return null
  return (
    <p role={role} aria-live={role === 'status' ? 'polite' : 'assertive'} className="toast m-0" data-testid="toast">
      {text}
    </p>
  )
}
