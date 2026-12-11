import type { Word } from './words'

export { wordFor, WORDS } from './words'
export type { Word } from './words'

export const LOCALE = 'zh-CN'

export type Locale = typeof LOCALE

export function resourcesOf(record: Record<string, Word>): Record<Locale, Record<string, Word>> {
  return { [LOCALE]: record }
}
