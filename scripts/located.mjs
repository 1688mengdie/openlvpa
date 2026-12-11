import { readFileSync } from 'node:fs';

export function seedText(seed) {
  return readFileSync(seed, 'utf8').split('\r\n').join('\n');
}
