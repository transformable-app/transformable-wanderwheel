import { createHash } from 'node:crypto'

export function tripSlug(title: unknown, requestKey: string): string {
  const name =
    typeof title === 'string'
      ? title
          .normalize('NFKD')
          .replace(/\p{M}/gu, '')
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .slice(0, 64)
          .replace(/^-+|-+$/g, '')
      : ''
  const suffix = createHash('sha256').update(requestKey).digest('hex').slice(0, 16)
  return (name || 'trip') + '-' + suffix
}
