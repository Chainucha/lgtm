import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync, gzipSync } from 'node:zlib';
import type { TestList } from '../core/test-list.ts';

/** Keeps which tests ran on which content of a project. The content names the file, so the same content is kept once. */
export function createTestLists(home: string) {
  const fileOf = (project: string, version: string) => join(home, 'tests', project, `${version}.json.gz`);
  return {
    save(project: string, version: string, list: TestList): void {
      mkdirSync(join(home, 'tests', project), { recursive: true });
      writeFileSync(fileOf(project, version), gzipSync(JSON.stringify(list)));
    },
    read(project: string, version: string): TestList | null {
      const file = fileOf(project, version);
      return existsSync(file) ? (JSON.parse(gunzipSync(readFileSync(file)).toString('utf8')) as TestList) : null;
    },
  };
}
