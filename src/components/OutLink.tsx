// a link that leaves the editor, opened in a new tab so the editor stays where it is: an accent key 44 px high, or a
// framed key for a step the reader has to take.
export function OutLink({ href, id, framed = false, children }: { href: string; id: string; framed?: boolean; children: string }) {
  return <a className={framed ? 'btn' : 'link-key'} href={href} target="_blank" rel="noopener" data-testid={id}>{children}</a>
}
