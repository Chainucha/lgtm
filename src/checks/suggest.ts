import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { findEnvFiles } from '../folders/env-files.ts';
import type { Project } from '../store/files.ts';

// A task can prove a decision only with a test that is named in {results}.
const TEST_LIST: [RegExp, string][] = [
  [/^vitest\b/, ' -- --reporter=default --reporter=junit --outputFile.junit={results}'],
  [/^node --test$/, ' -- --test-reporter=spec --test-reporter-destination=stdout --test-reporter=junit --test-reporter-destination={results}'],
];

/** Reads the project's own scripts once, when lgtm meets the project. After that the project file counts. */
export function suggestChecks(folder: string): Pick<Project, 'checks' | 'site' | 'env_files'> {
  const file = join(folder, 'package.json');
  if (!existsSync(file)) return { checks: [], env_files: 'leave' };
  const { scripts = {}, dependencies = {}, devDependencies = {} } = JSON.parse(readFileSync(file, 'utf8')) as Record<string, Record<string, string> | undefined>;
  const uses = (name: string) => name in dependencies || name in devDependencies;

  const checks: Project['checks'] = [];
  // A fresh copy of a Next.js project has no page types yet, and tsc fails without them.
  const types = uses('next') ? 'npx next typegen && npx tsc --noEmit' : 'npx tsc --noEmit';
  if (scripts.typecheck) checks.push({ name: 'Types', run: 'npm run typecheck', minutes: 10 });
  else if (uses('typescript') && existsSync(join(folder, 'tsconfig.json'))) checks.push({ name: 'Types', run: types, minutes: 10 });
  if (scripts.lint) checks.push({ name: 'Lint', run: 'npm run lint', minutes: 10 });
  if (scripts.test && !scripts.test.includes('no test specified')) {
    checks.push({ name: 'Tests', run: `npm test${TEST_LIST.find(([runner]) => runner.test(scripts.test!))?.[1] ?? ''}`, minutes: 10 });
  }

  const port = uses('next') ? 3000 : uses('vite') ? 5173 : null;
  // With .env files, a started site could write to the real database. You add the site yourself when that is safe.
  if (!scripts.dev || port === null || findEnvFiles(folder).length > 0) return { checks, env_files: 'leave' };
  return { checks, env_files: 'leave', site: { run: 'npm run dev -- --port {port}', address: `http://localhost:${port}` } };
}
