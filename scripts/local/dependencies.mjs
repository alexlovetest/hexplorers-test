import { existsSync, readFileSync } from 'node:fs';
import { isDeepStrictEqual } from 'node:util';

function readJson(path) {
  return JSON.parse(readFileSync(path, 'utf8'));
}

try {
  const manifest = readJson('package.json');
  const { packages: locked } = readJson('package-lock.json');
  const { packages: installed } = readJson('node_modules/.package-lock.json');
  const groups = ['dependencies', 'devDependencies', 'optionalDependencies'];
  const matchesManifest = groups.every(group =>
    isDeepStrictEqual(manifest[group] ?? {}, locked[''][group] ?? {}),
  );
  const matchesLock = Object.entries(installed).every(([path, entry]) =>
    isDeepStrictEqual(entry, locked[path]) && existsSync(`${path}/package.json`),
  );
  const requiredPresent = Object.entries(locked).every(([path, entry]) =>
    !path || entry.optional || Object.hasOwn(installed, path),
  );
  const toolsPresent = ['tsc', 'vite', 'vitest'].every(tool =>
    existsSync(`node_modules/.bin/${tool}`),
  );
  process.exitCode = matchesManifest && matchesLock && requiredPresent && toolsPresent ? 0 : 1;
} catch {
  process.exitCode = 1;
}
