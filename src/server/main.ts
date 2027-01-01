import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { serve } from '@hono/node-server';
import { pageHost } from '../address.ts';
import { freePort } from '../cli/held-port.ts';
import { giveWay, showPage, whoHasPort } from '../cli/serve.ts';
import { runChecks } from '../checks/checks.ts';
import { HOME, PORT } from '../config.ts';
import { findCopy, makeCopy, mergeStateOf, type OwnFile, removeCopy, sureMain, targetOf } from '../folders/copy.ts';
import { BUILDER, landingOf } from '../core/loop.ts';
import { branchOf, type Place } from '../core/place.ts';
import { choosePlace } from '../folders/place.ts';
import { baseOf, goesAlong, mergeTrouble, putTogether, startOf, tipOf } from '../folders/merge.ts';
import { changesBetween, changesSince, commitOf, versionOf, versionsUpTo } from '../folders/snapshot.ts';
import { claudeAgents } from '../host/agents.ts';
import { claudeChats, claudeRuns, configFolders } from '../host/claude.ts';
import { orcaHost } from '../host/orca.ts';
import { claudeFolder, hasFile, modelInFile } from '../host/roles.ts';
import { createGithub, repositoryIn } from '../host/github.ts';
import { addReadyMadeTeams, readTeam } from '../store/files.ts';
import { blankOut } from '../store/secrets.ts';
import { followSettings } from '../store/settings.ts';
import { openStore } from '../store/store.ts';
import { createTestLists } from '../store/test-lists.ts';
import { readForced } from '../core/models.ts';
import { lastSeen } from '../core/proof.ts';
import type { Limits } from '../core/schedule.ts';
import { teamOf } from '../core/swarm.ts';
import type { Task } from '../core/task.ts';
import type { TestList } from '../core/test-list.ts';
import { createAdviser } from './adviser.ts';
import { createApp, type Service } from './app.ts';
import { createCommands } from './commands.ts';
import { createDatabase } from './database.ts';
import { createDriver } from './driver.ts';
import { createFacts } from './facts.ts';
import { createFoundIn } from './found.ts';
import { createKnowledge } from './knowledge.ts';
import { createLandings } from './landings.ts';
import { createMessages, loadSenderKeys } from './messages.ts';
import { createModels } from './models.ts';
import { createPost } from './post.ts';
import { createProjects } from './projects.ts';
import { createQueue } from './queue.ts';
import { createReviews } from './review.ts';
import { agentsInUse, createSessions } from './sessions.ts';
import { createSettings } from './settings.ts';
import { createStartFrom } from './start-from.ts';
import { createStatistics } from './statistics.ts';
import { createSwarmFolders } from './swarm-folders.ts';
import { createTailscale } from './tailscale.ts';
import { createTeams } from './teams.ts';
import { createTestChanges } from './test-changes.ts';
import { createTokens } from './tokens.ts';
import { loadToken } from './token.ts';

const ROUND_MS = 3_000;
const LEFTOVERS_MS = 10_000;
const COUNT_MS = 30_000;
const PROOF = join(HOME, 'proof');
const proofFolder = (task: number, run: number) => join(PROOF, String(task), String(run));

const token = loadToken(HOME);
const settings = followSettings(HOME);

let model: string | undefined;
try {
  model = readForced(process.env.LGTM_MODEL);
} catch (error) {
  console.error(`lgtm did not start. ${(error as Error).message}.`);
  process.exit(1);
}

function start(): Service {
  addReadyMadeTeams(HOME);
  // A mistake in the file stops the start. Later the last good values stay.
  settings.now();
  const limits: Limits = {
    get agentsAtOnce() {
      return settings.now().agents_at_once;
    },
    openTasksPerProject: (project) => projects.get(project).open_tasks_per_project,
    otherAgents: () => {
      const run = store.lessons.learning();
      return run?.kind === 'running' && run.agent ? 1 : 0;
    },
  };
  const projects = createProjects(HOME, () => store.openTasks(), settings.now);
  const store = openStore(join(HOME, 'lgtm.db'), { limits, secretsOf: projects.secretsOf });
  const host = { ...orcaHost(), ...claudeAgents({ started: store.agents, inUse: () => agentsInUse(store), compactAt: () => settings.now().compact_at }) };
  const wiki = () => settings.now().wiki ?? null;
  const knowledge = createKnowledge({ store, wiki, projects: projects.all, proofFolder });
  const tokens = createTokens({ store, folders: configFolders, limit: () => settings.now().token_limit });
  const factsOf = createFacts(projects.get);
  const adviser = createAdviser({
    store, tokens, host, limits, knowledge, wiki,
    lessonsAfter: () => settings.now().lessons_after ?? null,
    folderOf: (project) => projects.get(project).folder,
    factsOf,
    ...(model && { model }),
  });
  const cleanFor = (task: Task) => (text: string) => blankOut(text, projects.secretsOf(task.project));
  const lists = createTestLists(HOME);
  const keepTestsOf = (task: Task) => (version: string, list: TestList) => lists.save(task.project, version, list);
  const testsOf = createTestChanges({ store, versionsUpTo, testsIn: lists.read });
  const proofOf = (task: Task, run: number) => proofFolder(task.id, run);
  /** On the own branch of the task, or of the agent that a view of it is about. */
  const newestCommit = ({ id, project, place }: Task) => tipOf(projects.get(project).folder, place.kind === 'copy' ? place.branch : branchOf(id));
  const claude = claudeFolder();
  const isInstalled = (agent: string, folder: string) => hasFile(agent, { user: claude, folder });
  const models = createModels({
    task: store.task,
    list: () => settings.now().models,
    forced: model,
    // Until the task has its own copy, the folder of the project has the same agents.
    inFile: ({ place, placeReady, project }, agent) => modelInFile(agent, { user: claude, folder: placeReady ? place.folder : projects.get(project).folder }),
    newestCommit,
    foundIn: createFoundIn({ projectOf: projects.get, changesSince, changesBetween }),
  });
  /** The files that a merge of the task's branch would leave out. */
  async function leftOut(task: Task): Promise<string[]> {
    const commit = (await newestCommit(task)) ?? task.base;
    return commit ? (await changesSince(task.place.folder, commit)).files.map(({ path }) => path) : [];
  }
  const post = createPost({ store, runs: claudeRuns() });
  const chats = claudeChats({ agents: store.agents.all, ofTasks: () => store.openTasks().flatMap(({ chat }) => chat?.id ?? []) });
  const landings = createLandings({
    folderOf: (project) => projects.get(project).folder,
    checksOf: (task) => store.history(task.id).findLast(({ step, went }) => task.loop.steps.find(({ id }) => id === step)?.does === 'test-together' && went === 'well')?.proof ?? [],
    github: createGithub(),
    repositoryIn,
  });
  // One at a time, so two tasks started together can't choose the same folder or ports.
  let last: Promise<unknown> = Promise.resolve();
  const oneAtATime = <T>(work: () => Promise<T>): Promise<T> => {
    const answer = last.then(work);
    last = answer.catch(() => {});
    return answer;
  };
  const targetFor = (task: Task) => targetOf(projects.get(task.project).folder, task);
  const placeFor = (task: { id: number; projectFolder: string; agent?: number }, also: { place: Place }[] = []) => choosePlace(task, [...store.openTasks().flatMap((one) => [one, ...(teamOf(one)?.mates ?? [])]), ...also]);
  const queue = createQueue({ store, limits, folderOf: (project) => projects.get(project).folder, choosePlace: placeFor, oneAtATime });
  const driver = createDriver({
    store,
    tokens,
    host,
    post,
    chats,
    limits,
    letIn: queue.letIn,
    makePlace: async (task) => {
      const { folder, env_files } = projects.get(task.project);
      if (task.place.kind === 'copy') await makeCopy(folder, task.place, env_files, async () => store.beginAt(task.id, await startOf(folder, await targetOf(folder, task), landingOf(task.loop))));
    },
    versionOf,
    commitOf,
    async check(task, run, signal) {
      const { folder: project, checks, site, env_files } = projects.get(task.project);
      const { folder } = task.place;
      const { base } = store.task(task.id);
      const last = lastSeen(store.allEvidence(task.id), store.history(task.id));
      return runChecks({
        run,
        folder,
        checks,
        ...(site && { site: { project, run: site.run, commit: await commitOf(folder), envFiles: env_files, ...(base && { base }) } }),
        ...(last && { lastTry: { folder: proofOf(task, last.run), shows: last.shows } }),
        shows: task.shows,
        proofFolder: proofOf(task, run),
        clean: cleanFor(task),
        signal,
        keepTests: keepTestsOf(task),
      });
    },
    async testTogether(task, approved, run, signal) {
      const { folder, checks, env_files } = projects.get(task.project);
      const together = await putTogether(folder, approved, `Merge lgtm task ${task.id}: ${task.title}`, env_files, await landings.targetFor(task));
      if (together.state !== 'ready') return together;
      // The run of the Check step that you saw when you said yes. A `once` check keeps that result when nothing differs.
      const seen = lastSeen(store.allEvidence(task.id), store.history(task.id));
      const evidence = await runChecks({
        run,
        folder: together.folder,
        checks,
        shows: [],
        ...(seen && { approved: { evidence: seen, folder: proofOf(task, seen.run) } }),
        proofFolder: proofOf(task, run),
        clean: cleanFor(task),
        signal,
        keepTests: keepTestsOf(task),
      });
      return { state: 'tested', into: together.into, commit: together.commit, evidence };
    },
    merge: landings.land,
    origin: landings,
    baseOf: async (folder, base, task) => baseOf(folder, base, await targetOf(folder, task)),
    knownFor: knowledge.for,
    leftOut,
    testsOf,
    models,
    isInstalled,
    factsOf,
    proofOf,
    swarm: createSwarmFolders({ projectOf: projects.get, placeFor, oneAtATime }),
  });
  const removeCopyOf = async ({ project, place }: Task, agreed?: OwnFile[]): Promise<void> => {
    if (place.kind === 'copy') await removeCopy(projects.get(project).folder, place, agreed);
  };
  const command = createCommands({
    home: HOME,
    store,
    post,
    limits,
    stopWork: driver.stop,
    knownFor: knowledge.for,
    askAdviser: adviser.ask,
    readTasks: adviser.readTasks,
    removeCopy: (task) => removeCopyOf(task),
    versionOf,
    leftOut,
    startFrom: createStartFrom({ task: store.task, folderOf: (project) => projects.get(project).folder }),
    targetOf: targetFor,
    findProject: projects.find,
    choosePlace: placeFor,
    models, tokens,
    isInstalled,
  });
  const reviews = createReviews({
    proofFolder: PROOF,
    store,
    limits,
    silentAfterMs: (project) => projects.silentMinutes(project) * 60_000,
    projectOf: projects.get,
    teamOf(project) {
      try {
        return readTeam(HOME, projects.get(project).team).name;
      } catch {
        return 'No team';
      }
    },
    versionOf,
    changesSince,
    changesBetween,
    testsOf,
    models,
    targetOf: targetFor,
    mainOf: (project) => sureMain(projects.get(project).folder),
    mergeStateOf: async (project, branch, task) => mergeStateOf(project, branch, await targetOf(project, task)),
    newestCommit,
    leftOut,
    tokens,
    stopWork: driver.stop,
    hasBuilder: (folder) => isInstalled(BUILDER, folder),
    async mergeTrouble(task, landing) {
      const { folder } = projects.get(task.project);
      const commit = await newestCommit(task);
      return commit ? mergeTrouble(folder, commit, await targetOf(folder, task), landing) : null;
    },
    async goesAlong(task, landing) {
      const commit = await newestCommit(task);
      return commit ? goesAlong(projects.get(task.project).folder, commit, await targetFor(task), landing, task.base) : [];
    },
  });
  const messages = createMessages({ phones: store.phones, keys: loadSenderKeys(HOME), list: reviews.list });
  const database = createDatabase({
    home: HOME, store, wiki, isChecking: driver.isChecking, worksOn: driver.worksOn,
    copies: {
      async of({ project, place }) {
        // Without the folder there is nothing to ask the project for, and that can be gone from lgtm too.
        return place.kind === 'copy' && existsSync(place.folder) ? findCopy(projects.get(project).folder, place) : null;
      },
      remove: removeCopyOf,
      hasBranch: async (task) => (await newestCommit(task).catch(() => null)) !== null,
    },
  });
  const statistics = createStatistics({ store });
  // lgtm can have stopped after it forgot something and before its files were gone.
  database.deleteFiles();
  setInterval(driver.round, ROUND_MS);
  setInterval(() => void driver.watchOrigin().catch((error: Error) => console.error(`Origin: ${error.message}`)), ROUND_MS);
  // On its own, because the driver leaves a task alone while its checks run, and those take minutes.
  setInterval(() => void post.round(), ROUND_MS);
  setInterval(adviser.round, ROUND_MS);
  setInterval(() => void tokens.round().then(statistics.count).catch((error: Error) => console.error(`Tokens: ${error.message}`)), COUNT_MS);
  setInterval(() => void host.removeLeftovers().catch((error: Error) => console.error(`Agents: ${error.message}`)), LEFTOVERS_MS);
  setInterval(() => void messages.round().catch((error: Error) => console.error(`Messages: ${error.message}`)), ROUND_MS);

  return {
    command(call) {
      // Without a terminal there is no Ctrl+C. It must not wait for the commands before it.
      if (call.args[0] === 'stop') {
        setTimeout(() => process.exit(), 200);
        return Promise.resolve('lgtm stops now.');
      }
      return oneAtATime(() => command(call));
    },
    listen: post.listen,
    queue,
    sessions: createSessions({ host, chats, openTasks: store.openTasks, projects: projects.all, secretsIn: projects.secretsIn }),
    task: store.task,
    board: store.board,
    adviser,
    teams: createTeams({ home: HOME, projects: projects.all, general: settings.now, claude }),
    settings: createSettings(HOME, settings.now),
    messages,
    reviews,
    database,
    statistics,
  };
}

// The store opens only after the port is ours, so two servers never move the same tasks.
let service: Service | undefined;
const app = createApp({
  token,
  port: PORT,
  tailscale: createTailscale(settings.tailscale),
  webDir: process.env.LGTM_WEB ?? join(import.meta.dirname, '../../dist/web'),
  proofDir: PROOF,
  service: () => (service ??= start()),
});

await freePort();
const server = serve({ fetch: app.fetch, hostname: '127.0.0.1', port: PORT }, async () => {
  service ??= start();
  console.log(`lgtm is running on http://${pageHost(PORT)}. Press Ctrl+C to stop it.`);
  await showPage();
});

server.on('error', async (error: NodeJS.ErrnoException) => {
  if (error.code !== 'EADDRINUSE') throw error;
  await giveWay(await whoHasPort());
});
