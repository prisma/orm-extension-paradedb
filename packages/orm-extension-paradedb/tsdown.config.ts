import { defineConfig } from 'tsdown';

export default defineConfig({
  entry: {
    control: 'src/exports/control.ts',
    'index-types': 'src/exports/index-types.ts',
    'operation-types': 'src/exports/operation-types.ts',
    pack: 'src/exports/pack.ts',
    runtime: 'src/exports/runtime.ts',
  },
  dts: { enabled: true, sourcemap: true },
  sourcemap: true,
  deps: { neverBundle: true },
  tsconfig: 'tsconfig.prod.json',
});
