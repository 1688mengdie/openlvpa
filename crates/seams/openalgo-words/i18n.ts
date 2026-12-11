import { WORDS } from './i18n/words'

type Word = keyof typeof WORDS

const SLOTS = /\{([^}]+)\}/gu

export function wordFor(key: Word, values: Record<string, string | number> = {}): string {
  return WORDS[key].replace(SLOTS, (whole, slot) => (slot in values ? String(values[slot]) : whole))
}
