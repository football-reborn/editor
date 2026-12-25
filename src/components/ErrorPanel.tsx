// ErrorPanel: an error under the control that sent it, as `msg-rejection-<reason or code>`; an error with no copy of its own
// says the general fault line.
import type { Key } from '../i18n/en.ts'
import { hasCopy, t } from '../i18n/t.ts'

export interface PanelError {
  code?: string
  reason?: string
}

/** The copy of an error: its reason under `<code>.<reason>`, else under its code, else the general fault line. */
export function errorText(e: PanelError): string {
  const key = (e.reason ? `${e.code ?? 'fault'}.${e.reason}` : e.code ?? 'fault.unknown') as Key
  return hasCopy(key) ? t(key) : t('fault.unknown')
}

export function ErrorPanel({ error }: { error: PanelError | null }) {
  if (!error) return null
  return (
    <p role="alert" data-testid={`msg-rejection-${error.reason ?? error.code ?? 'error'}`} className="panel panel-need text-danger">
      {errorText(error)}
    </p>
  )
}
