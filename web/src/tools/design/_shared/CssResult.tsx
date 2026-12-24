import { LiveText } from '@/components/tool/LiveText'

/** The CSS a tool wrote, under what it looks like. */
export function CssResult({
  css,
  name,
  label = 'the CSS',
}: {
  css: string
  name: string
  label?: string
}) {
  return <LiveText text={css} label={label} name={`${name}.css`} type="text/css" prose />
}
