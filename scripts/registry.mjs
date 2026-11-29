/**
 * Reads the npm registry through `pnpm view`. No dependencies, so that the publish workflow's jobs that install nothing can use it.
 */

import { spawnSync } from 'node:child_process';

/** `pnpm view <specifier> <field> --json`, parsed; `undefined` when the registry has no such package or version. */
export function viewField(specifier, field) {
  const result = spawnSync('pnpm', ['view', specifier, field, '--json'], { encoding: 'utf8' });
  if (result.status !== 0) {
    if (/E404|Not Found|404/.test(result.stderr ?? '')) return undefined;
    throw new Error(`pnpm view ${specifier} ${field} failed:\n${result.stderr}`);
  }
  return result.stdout.trim() === '' ? undefined : JSON.parse(result.stdout);
}

/** Every version the registry has for the package; none when it has never been published. */
export function registryVersions(name) {
  const versions = viewField(name, 'versions');
  if (versions === undefined) return [];
  return Array.isArray(versions) ? versions : [versions];
}
