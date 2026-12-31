import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, utimesSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import setup from '../scripts/one-temp-folder.ts';

const NO_PROCESS = 2 ** 31 - 2;
let temp: string;

beforeEach(() => {
  temp = mkdtempSync(join(tmpdir(), 'lgtm-one-'));
  for (const name of ['TEMP', 'TMP', 'TMPDIR']) vi.stubEnv(name, temp);
});

afterEach(() => {
  vi.unstubAllEnvs();
  rmSync(temp, { recursive: true, force: true });
});

function twoDaysOld(name: string) {
  mkdirSync(join(temp, name));
  const then = new Date(Date.now() - 48 * 3_600_000);
  utimesSync(join(temp, name), then, then);
}

test('a run puts its files in one folder, and a second run in the same process works too', () => {
  for (let run = 0; run < 2; run++) {
    const end = setup();
    const folder = tmpdir();
    expect([readdirSync(temp).length, existsSync(folder), folder === temp]).toEqual([1, true, false]);
    end();
    expect([readdirSync(temp), tmpdir()]).toEqual([[], temp]);
  }
});

test('a run removes what dead runs left, but not the folder of one that still waits for changes', () => {
  twoDaysOld(`lgtm-tests-${process.pid}-waits`);
  twoDaysOld(`lgtm-tests-${NO_PROCESS}-dead`);
  twoDaysOld('lgtm-tests-abcdef');
  twoDaysOld('lgtm-post-abcdef');
  mkdirSync(join(temp, `lgtm-tests-${NO_PROCESS}-young`));
  setup()();
  expect(readdirSync(temp).sort()).toEqual(['lgtm-post-abcdef', `lgtm-tests-${NO_PROCESS}-young`, `lgtm-tests-${process.pid}-waits`].sort());
});
