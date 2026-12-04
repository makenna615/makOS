/// <reference types="vitest/config" />
import { execSync } from 'node:child_process';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

/** Files under a folder (recursively) whose names match. */
function filesIn(dir: string, match: RegExp): string[] {
  try {
    return readdirSync(dir, { recursive: true, encoding: 'utf8' })
      .filter((f) => match.test(f))
      .map((f) => join(dir, f));
  } catch {
    return [];
  }
}

/**
 * Counts `it(` / `test(` declarations in test files. Tests generated in loops or with `it.each` count once, so
 * this is a lower bound; the UI shows it rounded down with a "+" so it's always true.
 */
function countTests(files: string[]) {
  return files.reduce((sum, f) => sum + (readFileSync(f, 'utf8').match(/^\s*(?:it|test)\(\s*['"`]/gm)?.length ?? 0), 0);
}

function commitSha() {
  if (process.env.VERCEL_GIT_COMMIT_SHA) return process.env.VERCEL_GIT_COMMIT_SHA.slice(0, 7);
  try {
    return execSync('git rev-parse --short HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
  } catch {
    return 'dev';
  }
}

/** Facts about this build, shown in About makOS and the clock flyout. Filled in on every build/deploy. */
const BUILD_INFO = {
  version: (JSON.parse(readFileSync('package.json', 'utf8')) as { version: string }).version,
  commit: commitSha(),
  builtAt: new Date().toISOString(),
  unitTests: countTests(filesIn('src', /\.test\.tsx?$/)),
  e2eTests: countTests(filesIn('e2e', /\.spec\.ts$/)),
};

export default defineConfig({
  plugins: [react()],
  define: {
    __BUILD_INFO__: JSON.stringify(BUILD_INFO),
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/test/setup.ts'],
    include: ['src/**/*.test.{ts,tsx}'],
    css: false,
  },
});
