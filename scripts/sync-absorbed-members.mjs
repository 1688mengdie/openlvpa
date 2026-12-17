#!/usr/bin/env node

import { landAdapters } from './absorbed-sources.mjs';

export function syncAbsorbedMembers() {
  return landAdapters();
}
