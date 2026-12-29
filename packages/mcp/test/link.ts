import { symlinkSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Gives the folder `to` the node_modules of `from`. On Windows, pnpm's relative links do not
 * resolve through a junction, and symlinks need a permission. Without it, pnpm makes no
 * relative links either, so a junction works.
 */
export function linkModules(from: string, to: string): void {
  const target = join(from, 'node_modules');
  const path = join(to, 'node_modules');
  try {
    symlinkSync(target, path, 'dir');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'EPERM') throw error;
    symlinkSync(target, path, 'junction');
  }
}
