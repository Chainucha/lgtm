import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeEach, expect, test } from 'vitest';
import { addReadyMadeTeams } from '../store/files.ts';
import { followSettings } from '../store/settings.ts';
import { createApp, type Service } from './app.ts';
import { createSettings, type GeneralLine, type ProjectLine, type SettingsAnswer } from './settings.ts';
import { createTailscale } from './tailscale.ts';

const token = 'right-token';
const page = 'lgtm.localhost:4517';
const device = 'desk.tail1234.ts.net';
const fromPage = { host: page, cookie: `lgtm=${token}`, origin: `http://${page}` };
const fromPhone = { host: device, 'tailscale-user-login': 'me@example.com', origin: `https://${device}` };
const fromCommand = { host: '127.0.0.1:4517', authorization: `Bearer ${token}` };

const SHOP = `name: shop
folder: C:/code/shop
team: build
checks:
  - name: Tests
    run: npm test -- --reporter=junit
      --outputFile.junit={results}
    minutes: 10
risky:
  # Ask me first
  - name: Changes the database
    files: ["db/migrations/**", src/db/migrate.ts]   # and the script
    lines: 'CREATE TABLE'
`;

let home: string;
let app: ReturnType<typeof createApp>;
const fileOf = (id: string) => join(home, `projects/${id}.yaml`);
const generalFile = () => join(home, 'settings.yaml');
beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), 'lgtm-settings-'));
  addReadyMadeTeams(home);
  mkdirSync(join(home, 'projects'));
  writeFileSync(fileOf('shop'), SHOP);
  writeFileSync(generalFile(), '# My devices\ntailscale: true\n');
  const follow = followSettings(home);
  // lgtm reads them when it starts.
  follow.now();
  const status = async () => JSON.stringify({ Self: { DNSName: `${device}.`, UserID: 7 }, User: { 7: { LoginName: 'me@example.com' } } });
  app = createApp({ token, port: 4517, tailscale: createTailscale(follow.tailscale, status), webDir: home, proofDir: home, service: () => ({ settings: createSettings(home, follow.now) }) as unknown as Service });
});

const send = (method: string, path: string, body?: unknown, headers: Record<string, string> = fromPage) =>
  app.request(`http://${headers.host}${path}`, { method, headers: { 'content-type': 'application/json', ...headers }, ...(body !== undefined && { body: JSON.stringify(body) }) });
const all = async (headers?: Record<string, string>) => (await (await send('GET', '/api/settings', undefined, headers)).json()) as SettingsAnswer;
const get = async (id: string) => (await all()).projects.find((project) => project.id === id)!;
const putGeneral = (body: unknown, headers?: Record<string, string>) => send('PUT', '/api/settings/general', body, headers);
const putProject = (id: string, body: unknown, headers?: Record<string, string>) => send('PUT', `/api/settings/projects/${id}`, body, headers);

test('the page gets the general settings, every project and the teams to choose from', async () => {
  const { general, projects, teams, locked } = await all();
  expect(general).toEqual({ version: expect.stringMatching(/./), settings: { agents_at_once: 2, models: ['haiku', 'sonnet', 'opus'], open_tasks_per_project: 3, silent_minutes: 10, team: 'build', merge: 'lgtm', pull_request: { then: 'you', how: 'merge' }, env_files: 'leave', tailscale: true }, problem: null });
  expect(projects).toEqual([{ id: 'shop', version: expect.stringMatching(/./), project: { name: 'shop', folder: 'C:/code/shop', team: 'build', checks: expect.anything(), risky: expect.anything() }, problem: null }]);
  expect(teams.map(({ id }) => id)).toEqual(['build', 'design', 'research']);
  expect(teams[0]!.name).toBe('Build');
  expect(locked).toEqual({ general: [], project: [] });
});

test('a project whose file has a mistake is still listed, with its problem', async () => {
  writeFileSync(fileOf('bad'), 'name: bad\nfolder: C:/bad\nteam: build\nmerge: maybe\n');
  const { projects } = await all();
  expect(projects.map(({ id }) => id)).toEqual(['bad', 'shop']);
  expect(projects[0]).toMatchObject({ project: null, problem: expect.stringContaining('line 4: merge') });
  expect(projects[1]).toMatchObject({ problem: null });
  const saved = await putProject('bad', { version: projects[0]!.version, project: { name: 'bad', folder: 'C:/bad', team: 'build' } });
  expect(saved.status).toBe(400);
  expect(await saved.text()).toContain('line 4: merge');
});

test('a saved change comes back with a new version', async () => {
  const { general, projects: [shop] } = await all();
  const saved = await putGeneral({ version: general.version, settings: { ...general.settings, agents_at_once: 4 } });
  expect(saved.status).toBe(200);
  const line = (await saved.json()) as GeneralLine;
  expect(line).toMatchObject({ settings: { agents_at_once: 4, tailscale: true }, problem: null });
  expect(line.version).not.toBe(general.version);
  expect(readFileSync(generalFile(), 'utf8')).toBe('# My devices\ntailscale: true\nagents_at_once: 4\n');

  const merged = (await (await putProject('shop', { version: shop!.version, project: { ...shop!.project, merge: 'hand', team: 'design' } })).json()) as ProjectLine;
  expect(merged).toMatchObject({ id: 'shop', project: { merge: 'hand', team: 'design' }, problem: null });
  expect(await get('shop')).toEqual(merged);
});

test('an older version of either file is refused with a reason', async () => {
  const { general, projects: [shop] } = await all();
  writeFileSync(generalFile(), 'tailscale: false\n');
  writeFileSync(fileOf('shop'), `${SHOP}merge: hand\n`);
  const [first, second] = [await putGeneral({ version: general.version, settings: general.settings }), await putProject('shop', { version: shop!.version, project: shop!.project })];
  expect([first.status, second.status]).toEqual([409, 409]);
  expect(await first.text()).toContain('settings.yaml changed after the page read it');
  expect(await second.text()).toContain('shop.yaml changed after the page read it');
  expect((await putGeneral({ version: null, settings: { agents_at_once: 9 } })).status).toBe(409);
  expect(readFileSync(generalFile(), 'utf8')).toBe('tailscale: false\n');
});

test('wrong values come back as a list with the place of each', async () => {
  const { general, projects: [shop] } = await all();
  const wrong = await putGeneral({ version: general.version, settings: { ...general.settings, agents_at_once: 0, silent_minutes: -1 } });
  expect(wrong.status).toBe(400);
  expect(await wrong.json()).toEqual({ problems: [{ path: ['agents_at_once'], message: 'use a whole number, 1 or more' }, { path: ['silent_minutes'], message: 'use a number above 0' }] });
  const project = { ...shop!.project!, checks: [{ name: 'Tests', run: ' ', minutes: 0 }], site: { run: 'npm start', address: 'localhost' } };
  expect(await (await putProject('shop', { version: shop!.version, project })).json()).toEqual({
    problems: [
      { path: ['checks', 0, 'run'], message: 'must not be empty' },
      { path: ['checks', 0, 'minutes'], message: 'use a number above 0' },
      { path: ['site', 'address'], message: 'write a whole address, like http://localhost:3000' },
    ],
  });
  expect(readFileSync(fileOf('shop'), 'utf8')).toBe(SHOP);
});

test.each([
  ['another folder', { folder: 'C:/other' }, { path: ['folder'], message: "can't be changed here" }],
  ['a team that does not exist', { team: 'nobody' }, { path: ['team'], message: 'there is no team "nobody"' }],
])('a project can not get %s', async (_name, change, problem) => {
  const { version, project } = await get('shop');
  const refused = await putProject('shop', { version, project: { ...project, ...change } });
  expect(refused.status).toBe(400);
  expect(await refused.json()).toEqual({ problems: [problem] });
  expect(readFileSync(fileOf('shop'), 'utf8')).toBe(SHOP);
});

test.each(['..%2fsettings', '..%5csettings', '..%2f..%2foutside', '%2e%2e%2fsettings', 'shop%00', 'C%3ashop', '.%2fshop', 'Shop', 'other'])('the address /api/settings/projects/%s reaches no file', async (id) => {
  const inside = 'name: s\nfolder: C:/s\nteam: build\n';
  writeFileSync(generalFile(), inside);
  const before = readdirSync(home, { recursive: true });
  const { version } = await get('shop');
  for (const one of [version, (await all()).general.version]) {
    const refused = await putProject(id, { version: one, project: { name: 'x', folder: 'C:/s', team: 'build' } });
    expect(refused.status).toBe(409);
    expect(await refused.text()).toContain('There is no project');
  }
  expect(readdirSync(home, { recursive: true })).toEqual(before);
  expect(readFileSync(generalFile(), 'utf8')).toBe(inside);
  expect(readFileSync(fileOf('shop'), 'utf8')).toBe(SHOP);
});

test('from another device the risky changes can only be looked at', async () => {
  const { projects: [shop], locked } = await all(fromPhone);
  expect(locked).toEqual({ general: [], project: ['risky'] });
  const [rule] = shop!.project!.risky!;
  for (const risky of [undefined, [], [rule, { name: 'More', files: ['a'], database: false }], [{ ...rule, lines: 'x' }], [{ ...rule, files: ['db/**'] }]]) {
    const refused = await putProject('shop', { version: shop!.version, project: { ...shop!.project, risky } }, fromPhone);
    expect(refused.status).toBe(400);
    expect(await refused.text()).toBe('From another device you can only look at risky. Change it on the computer that lgtm runs on');
  }
  expect(readFileSync(fileOf('shop'), 'utf8')).toBe(SHOP);
  expect((await putProject('shop', { version: shop!.version, project: { ...shop!.project, risky: [] } })).status).toBe(200);
});

test.each([
  ['written in its own style', SHOP],
  ['left out', SHOP.slice(0, SHOP.indexOf('risky'))],
  ['an empty list', `${SHOP.slice(0, SHOP.indexOf('risky'))}risky: []\n`],
])('from another device everything else can be changed while risky is %s', async (_name, content) => {
  writeFileSync(fileOf('shop'), content);
  const { version, project } = (await all(fromPhone)).projects[0]!;
  // The page leaves out a list without rules.
  const { risky, ...rest } = project!;
  const wanted = {
    ...rest, ...(risky?.length && { risky }), team: 'design', merge: 'hand', env_files: 'copy',
    checks: [{ name: 'Tests', run: 'npm run test:all', minutes: 5 }], site: { run: 'npm start', address: 'http://localhost:3000' }, scripts: [{ name: 'seed', run: 'npm run seed', for: 'made-up data' }],
  };
  const saved = await putProject('shop', { version, project: wanted }, fromPhone);
  expect(saved.status).toBe(200);
  // An empty list says the same as none, so it stays as the file has it.
  expect(((await saved.json()) as ProjectLine).project).toEqual({ ...wanted, ...(risky && { risky }) });
});

test('another device can switch Tailscale off, and is out after that', async () => {
  const { general } = await all(fromPhone);
  expect((await putGeneral({ version: general.version, settings: { ...general.settings, tailscale: false } }, fromPhone)).status).toBe(200);
  expect((await send('GET', '/api/settings', undefined, fromPhone)).status).toBe(403);
  expect((await all()).general.settings).toMatchObject({ tailscale: false });
});

test('while settings.yaml has a mistake nobody gets in through Tailscale, and the page on this computer shows it', async () => {
  writeFileSync(generalFile(), 'tailscale: true\nagents: 2\n');
  const refused = await send('GET', '/api/settings', undefined, fromPhone);
  expect(refused.status).toBe(403);
  expect(await refused.text()).not.toContain('settings.yaml');
  expect((await all()).general).toMatchObject({ settings: null, problem: expect.stringContaining('agents') });
});

test.each([
  ['a command with the right token', fromCommand],
  ['a request that names no page', { host: page, cookie: `lgtm=${token}` }],
  ['the page without its cookie', { host: page, origin: `http://${page}` }],
  ['another website', { ...fromPage, origin: 'https://evil.example' }],
  ['a device that names no page', { host: device, 'tailscale-user-login': 'me@example.com' }],
  ['another website on your device', { ...fromPhone, origin: 'https://evil.example' }],
  ['another Tailscale account', { ...fromPhone, 'tailscale-user-login': 'friend@example.com' }],
  ['the internet', { host: device, origin: `https://${device}` }],
  ['another computer in the network', { ...fromPhone, host: 'other.tail1234.ts.net' }],
])('%s can not change settings', async (_name, headers) => {
  const { general, projects: [shop] } = await all();
  const answers = [
    await putGeneral({ version: general.version, settings: { ...general.settings, agents_at_once: 9 } }, headers),
    await putProject('shop', { version: shop!.version, project: { ...shop!.project, merge: 'hand' } }, headers),
  ];
  expect(answers.map(({ status }) => status)).toEqual([403, 403]);
  expect(await all()).toMatchObject({ general, projects: [shop] });
});

test.each([
  ['nobody', { host: page }],
  ['another website', { ...fromPage, origin: 'https://evil.example' }],
  ['another Tailscale account', { ...fromPhone, 'tailscale-user-login': 'friend@example.com' }],
  ['the internet', { host: device }],
])('%s can not read the settings', async (_name, headers) => {
  const refused = await send('GET', '/api/settings', undefined, headers);
  expect(refused.status).toBe(403);
  expect(await refused.text()).not.toContain('npm test');
});

test('a body that does not fit is refused', async () => {
  const { general, projects: [shop] } = await all();
  for (const answer of [await putGeneral({ settings: general.settings }), await putProject('shop', { version: null, project: shop!.project }), await putProject('shop', { version: shop!.version })]) {
    expect(answer.status).toBe(400);
  }
  expect(readFileSync(fileOf('shop'), 'utf8')).toBe(SHOP);
  expect(existsSync(join(home, 'projects/general.yaml'))).toBe(false);
});

test('a project goes back to General when its own value is taken away', async () => {
  const { version, project } = await get('shop');
  const own = (await (await putProject('shop', { version, project: { ...project, merge: 'hand', silent_minutes: 30 } })).json()) as ProjectLine;
  expect(own.project).toMatchObject({ merge: 'hand', silent_minutes: 30 });
  expect((await putProject('shop', { version: own.version, project })).status).toBe(200);
  expect(readFileSync(fileOf('shop'), 'utf8')).toBe(SHOP.replace(']   #', '] #'));
});

test('while settings.yaml has a mistake, the page still gets the values that a project follows', async () => {
  await all();
  writeFileSync(generalFile(), 'merge: maybe\n');
  const { general, inUse } = await all();
  expect(general).toMatchObject({ settings: null, problem: expect.stringContaining('merge') });
  expect(inUse).toMatchObject({ merge: 'lgtm', team: 'build' });
});

test('a wiki folder without an index.md is refused at its field, and one that was there already is not', async () => {
  const save = async (wiki: string) => {
    const { general } = await all();
    return putGeneral({ version: general.version, settings: { ...general.settings, wiki } });
  };
  const wrong = await save(join(home, 'nowhere'));
  expect(wrong.status).toBe(400);
  expect(await wrong.json()).toEqual({ problems: [{ path: ['wiki'], message: expect.stringContaining('there is no index.md') }] });
  const wiki = join(home, 'wiki');
  mkdirSync(wiki);
  writeFileSync(join(wiki, 'index.md'), '');
  expect((await save(wiki)).status).toBe(200);
  writeFileSync(generalFile(), 'wiki: C:/gone\n');
  const { general } = await all();
  expect((await putGeneral({ version: general.version, settings: { ...general.settings, agents_at_once: 4 } })).status).toBe(200);
});

test('General needs a team that exists, and two checks can not get the same name', async () => {
  const { general, projects: [shop] } = await all();
  const gone = await putGeneral({ version: general.version, settings: { ...general.settings, team: 'gone' } });
  expect(await gone.json()).toEqual({ problems: [{ path: ['team'], message: 'there is no team "gone"' }] });
  const { checks } = shop!.project!;
  const twice = await putProject('shop', { version: shop!.version, project: { ...shop!.project, checks: [...checks, ...checks] } });
  expect(await twice.json()).toEqual({ problems: [{ path: ['checks'], message: 'two of them have the same name' }] });
});
