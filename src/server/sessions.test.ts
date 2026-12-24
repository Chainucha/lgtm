import { expect, test, vi } from 'vitest';
import type { Task } from '../core/task.ts';
import { fakeHost } from '../host/fake.ts';
import type { Session } from '../host/host.ts';
import { createSessions } from './sessions.ts';

const session = (more: Partial<Session>): Session => ({
  id: 'p1', terminal: 't1', project: 'shop', folder: 'C:/code/shop', workspace: 'filters', branch: 'filters', title: 'Add filters', asked: 'make it blue', said: 'Done with key s3cret', state: 'idle', since: 5, ...more,
});
function sessions(rows: Session[], tasks: Partial<Task>[] = []) {
  const { host } = fakeHost();
  const ask = vi.fn(async () => rows);
  const show = vi.fn(async () => {});
  let now = 0;
  return {
    ask, show, wait: (ms: number) => (now += ms),
    ...{ list: createSessions({ host: { ...host, sessions: ask, show }, openTasks: () => tasks as Task[], projects: () => ({ webshop: { folder: 'C:/code/webshop' } }), secretsIn: () => ['s3cret'], home: 'C:/Users/me', now: () => now }) },
  };
}

test.each(['C:/Users/me', 'C:\\Users\\me', 'C:/Users', 'C:/'])('the words of a chat in %s never reach the page', async (folder) => {
  const { list } = sessions([session({ folder, project: '~', title: 'very personal', asked: 'something private', said: 'about something private' })]);
  const lines = await list.list();
  expect(JSON.stringify(lines)).not.toMatch(/personal|private/);
  expect(lines[0]).toMatchObject({ project: 'No project', workspace: 'filters', title: '' });
});

test.each(['C:/code/shop', 'D:/shop', 'C:/Users/me/code/shop', 'C:/Users/meg'])('a chat in the project %s has its title', async (folder) => {
  expect((await sessions([session({ folder })]).list.list())[0]).toMatchObject({ project: 'shop', title: 'Add filters', asked: 'make it blue', said: 'Done with key [hidden]', open: true });
});

test('a chat names the task it works on, as its terminal or as its agent', async () => {
  const { list } = sessions(
    [session({ id: 'main' }), session({ id: 'agent', terminal: 't2' }), session({ id: 'other', terminal: null })],
    [
      { id: 4, terminal: 't1', state: { kind: 'done' } as never },
      { id: 5, terminal: 't9', state: { kind: 'running', run: 1, given: true, agent: { terminal: 't2', pane: 'agent' } } as never },
    ],
  );
  expect((await list.list()).map(({ id, task }) => [id, task])).toEqual([['main', 4], ['agent', 5], ['other', null]]);
});

test('every chat of a repository gets the name lgtm uses for that project', async () => {
  const { list } = sessions([session({ project: 'shop in Orca', folder: 'C:\\code\\webshop' }), session({ id: 'copy', project: 'shop in Orca', folder: 'C:/orca/filters' })]);
  expect((await list.list()).map(({ project }) => project)).toEqual(['webshop', 'webshop']);
});

test('Orca is asked once for pages that look at the same time, and again later', async () => {
  const { list, ask, wait } = sessions([session({})]);
  await Promise.all([list.list(), list.list()]);
  expect(ask).toHaveBeenCalledTimes(1);
  wait(5_000);
  await list.list();
  expect(ask).toHaveBeenCalledTimes(2);
});

test('only an open terminal of a known chat can be shown', async () => {
  const { list, show } = sessions([session({}), session({ id: 'closed', terminal: null })]);
  await list.show('p1');
  expect(show).toHaveBeenCalledWith('t1');
  await expect(list.show('closed')).rejects.toThrow('closed');
  await expect(list.show('t1')).rejects.toThrow('closed');
});
