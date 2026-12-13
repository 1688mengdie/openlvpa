import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

const BASE = 'vite.config.ts';

const COVERING = 'vite.single.config.mjs';

/**
 * The one config this repository states of the page a frontend builds, carried over from the config that frontend states
 * with the shape of its page stated on top of it: one script, one stylesheet, every file it reaches held in it.
 */
export function singleFileConfig(frontend, entryFile) {
  const at = join(frontend, COVERING);
  const output = { entryFileNames: entryFile, chunkFileNames: entryFile, assetFileNames: 'assets/[name].[ext]' };
  writeFileSync(
    at,
    [
      `import base from ${JSON.stringify(`./${BASE}`)};`,
      'export default {',
      '  ...base,',
      '  build: {',
      '    ...base.build,',
      '    assetsInlineLimit: Number.MAX_SAFE_INTEGER,',
      '    cssCodeSplit: false,',
      '    rollupOptions: {',
      '      ...base.build?.rollupOptions,',
      '      output: {',
      '        ...base.build?.rollupOptions?.output,',
      '        inlineDynamicImports: true,',
      '        manualChunks: undefined,',
      ...Object.entries(output).map(([key, value]) => `        ${key}: ${JSON.stringify(value)},`),
      '      },',
      '    },',
      '  },',
      '};',
      '',
    ].join('\n'),
    'utf8',
  );
  return at;
}
