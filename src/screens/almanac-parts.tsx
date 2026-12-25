// The Almanac's shared parts: a titled panel for a group of fields.
import type { ReactNode } from 'react'

export function Panel({ title, id, children }: { title?: string; id: string; children: ReactNode }) {
  return (
    <section className="panel flex flex-col gap-2" data-testid={id} aria-labelledby={title === undefined ? undefined : `${id}-h`}>
      {title !== undefined && <h3 id={`${id}-h`} className="t-label m-0 text-muted">{title}</h3>}
      <div className="fields-grid">{children}</div>
    </section>
  )
}
