import { expect, test } from 'vitest';
import { fillEnvironment } from './environment.ts';

test('only what is missing is filled in, whatever its case is', async () => {
  const env: NodeJS.ProcessEnv = { PATH: 'mine', USERNAME: 'me' };
  await fillEnvironment(env, async () => JSON.stringify({ Path: 'theirs', username: 'SYSTEM', JAVA_HOME: 'C:\\java', Empty: '', Nothing: null }));
  expect(env).toEqual({ PATH: 'mine', USERNAME: 'me', JAVA_HOME: 'C:\\java' });
});

test.runIf(process.platform === 'win32')('Windows says where programs are', async () => {
  const env: NodeJS.ProcessEnv = {};
  await fillEnvironment(env);
  expect(env).toMatchObject({ ProgramFiles: process.env.ProgramFiles, 'ProgramFiles(x86)': process.env['ProgramFiles(x86)'] });
});
