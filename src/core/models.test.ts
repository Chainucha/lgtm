import { expect, test } from 'vitest';
import { readResult } from './answer.ts';
import { brief } from './brief.ts';
import { type Loop, quick } from './loop.ts';
import { FIRST_MODELS, givenModel, isModelName, modelFor, modelWords, readForced, readModels, riskIn, riskOfPlan, type StepModel } from './models.ts';
import { READY_MADE } from './ready-made.ts';
import { apply, createTask, describe, NotAllowed, type Part, type Task, type TaskEvent } from './task.ts';

const build = READY_MADE.build!;
const review = build.steps.find(({ id }) => id === 'review')!;
const part = (more: Partial<Part> = {}): Part => ({ id: 'p1', name: 'Payment', risk: 'low', changesDatabase: false, ...more });
const make = (loop: Loop = build, parts: Part[] = []) => createTask(1, { project: 'shop', title: 'Filter', decisions: [], parts, loop, chat: { id: 'mine', pid: 7 }, place: { kind: 'normal', folder: 'C:/shop' } }, 0);
const play = (task: Task, ...events: TaskEvent[]) => events.reduce((now, event) => apply(now, event, 0), task);
const line = (task: Task, event: TaskEvent) => describe(task, event, apply(task, event, 0));

const all = { step: { ...review, model: 'sonnet' }, yours: { review: 'haiku' }, planner: { review: 'opus' }, models: FIRST_MODELS, risk: null, inFile: 'opus' };

test('your choice counts most, then the planner, the team, the file of the agent and Claude itself', () => {
  expect([
    modelFor({ ...all, forced: 'haiku' }), modelFor(all), modelFor({ ...all, yours: undefined }), modelFor({ ...all, yours: { plan: 'haiku' }, planner: {} }),
    modelFor({ ...all, step: review, yours: undefined, planner: undefined }), modelFor({ ...all, step: review, yours: undefined, planner: undefined, inFile: null }),
  ].map((model) => [modelWords(model), givenModel(model)])).toEqual([
    ['haiku, from LGTM_MODEL', 'haiku'], ['haiku, your choice', 'haiku'], ["opus, the planner's choice", 'opus'], ['sonnet, from the team', 'sonnet'],
    ["opus, from the agent's file", undefined], ["Claude's own default", undefined],
  ]);
});

test('risky work takes only the strongest model from the planner, and any model from you', () => {
  const risky = { ...all, yours: undefined, risk: riskIn([part(), part({ name: 'Saved filters', risk: 'high', changesDatabase: true })]) };
  expect(modelFor({ ...risky, planner: { review: 'haiku' } })).toEqual({
    by: 'team', name: 'sonnet', refused: 'The planner chose haiku, but the part "Saved filters" changes the database. For such work lgtm takes only opus from the planner',
  });
  expect(modelFor(risky)).toEqual({ by: 'planner', name: 'opus' });
  expect(modelFor({ ...risky, yours: { review: 'haiku' } })).toEqual({ by: 'you', name: 'haiku' });
  expect(riskIn([part({ risk: 'medium' })])).toBeNull();
  expect(riskIn([part({ risk: 'high' })])).toBe('the part "Payment" is high risk');
});

test.each([
  ['', "there is no part, so lgtm can't tell the risk"],
  ['PART: low | Button\nPART: hgih | Pay', "lgtm can't read a PART line, so it can't tell the risk"],
  ['PART: hgih | Pay\nPART: high | Table', 'the part "Table" is high risk'],
  ['PART: low, for all | Button', null],
])('the plan "%s" has this risk: %s', (text, risk) => {
  expect(riskOfPlan(readResult(`${text}\nLGTM: passed - ok`)!)).toBe(risk);
});

test('a model that left the list in Settings no longer counts for the planner, but your own choice stays', () => {
  const models = ['haiku', 'sonnet'];
  expect(modelFor({ ...all, yours: undefined, models })).toMatchObject({ by: 'team', refused: expect.stringContaining('no longer on the list') });
  expect(modelFor({ ...all, yours: { review: 'opus' }, models })).toEqual({ by: 'you', name: 'opus' });
});

test('once the agent answered, the words name the model that ran', () => {
  const said = (model: StepModel) => modelWords(model);
  expect(said({ by: 'you', name: 'opus', ran: 'claude-opus-5-6' })).toBe('claude-opus-5-6, your choice');
  expect(said({ by: 'you', name: 'opus', ran: 'claude-sonnet-5' })).toBe('claude-sonnet-5 in place of opus, your choice');
  expect(said({ by: 'file', name: 'opus[1m]', ran: 'claude-opus-5-6' })).toBe("claude-opus-5-6, from the agent's file");
  expect(said({ by: 'default', ran: 'claude-opus-5-6' })).toBe("claude-opus-5-6, Claude's own default");
});

test('only a name whose family is known can say that another model took its place', () => {
  const said = (name: string, ran = 'claude-opus-5-6') => modelWords({ by: 'you', name, ran });
  for (const name of ['opusplan', 'best', 'best[1m]', 'default']) expect(said(name)).toBe(`claude-opus-5-6 for ${name}, your choice`);
  expect(said('claude-sonnet-5')).toBe('claude-opus-5-6 in place of claude-sonnet-5, your choice');
  expect(said('claude-opus-5-5')).toBe('claude-opus-5-6 in place of claude-opus-5-5, your choice');
  expect(said('Opus')).toBe('claude-opus-5-6, your choice');
});

test('LGTM_MODEL is checked when lgtm starts, and may be left out', () => {
  expect([undefined, '', 'opus[1m]'].map(readForced)).toEqual([undefined, undefined, 'opus[1m]']);
  expect(() => readForced('opus --bg')).toThrow('LGTM_MODEL can\'t be "opus --bg": write one word, like opus or claude-opus-5-6');
});

test.each(['opus', 'claude-opus-5-6', 'Claude_3.5', 'opus[1m]', 'claude-opus-5-6[1m]'])('"%s" can be the name of a model', (name) => expect(isModelName(name)).toBe(true));
test.each(['', '-p', '--model', 'opus 4', 'opus\n', 'opus;del', '$(x)', '"opus"', 'โอปุส', '[1m]', 'opus[]', 'opus[1m', 'opus[1m]x', 'opus[1m][1m]', 'opus[1 m]', 'opus[--bg]', 'opus[1m]\n', '--model[1m]'])('"%s" can not be the name of a model', (name) => expect(isModelName(name)).toBe(false));

const linesIn = (text: string) => readResult(`LGTM: passed - ok\n${text}`)!.models;
const read = (text: string, loop: Loop = build) => readModels(linesIn(text), loop, FIRST_MODELS);

test.each([
  ['MODEL: review | opus'], ['**MODEL: review | opus**'], ['- MODEL: `Code review` | `Opus`'], ['MODEL: code review | opus (a mistake costs a lot)'], ['MODEL: review | haiku\nMODEL: review | opus'],
])('the planner can write "%s"', (text) => {
  expect(read(text)).toEqual({ models: { review: 'opus' }, leftOut: [] });
});

test('a line that does not fit is left out with a reason, and the others stay', () => {
  expect(read(['review | opus', 'review | gemini', 'docs | opus', 'do | haiku', 'plan | haiku', 'check | haiku', 'you | haiku', 'opus for all'].map((one) => `MODEL: ${one}`).join('\n'))).toEqual({
    models: { review: 'opus' },
    leftOut: [
      '"gemini" for Code review is not on the list in Settings', 'There is no step "docs"', 'Do has the model of your own chat', 'Plan chooses for the later steps only',
      'No agent does "Check"', 'No agent does "You check"', '"opus for all" does not name a step and a model',
    ],
  });
});

test('a sentence about a model of data is no choice', () => {
  expect(linesIn('Model: Genre | Table\nThe MODEL: review | opus line')).toEqual([]);
});

test('a new plan replaces what the planner chose, and never what you chose', () => {
  const chosen = play(make(), { kind: 'model-chosen', step: 'review', model: 'haiku' }, { kind: 'models-planned', models: { review: 'opus', plan: 'opus', do: 'opus' }, leftOut: [] });
  expect(chosen).toMatchObject({ yourModels: { review: 'haiku' }, plannedModels: { review: 'opus' } });
  const again: TaskEvent = { kind: 'models-planned', models: {}, leftOut: [] };
  expect(line(chosen, again)).toMatchObject({ what: 'The plan chose no model', why: '' });
  expect(play(chosen, again)).not.toHaveProperty('plannedModels');
  expect(play(chosen, again)).toMatchObject({ yourModels: { review: 'haiku' } });
});

test('a plan that says nothing about models leaves no line', () => {
  const task = make();
  expect(apply(task, { kind: 'models-planned', models: {}, leftOut: [] }, 0)).toBe(task);
  expect(line(task, { kind: 'models-planned', models: {}, leftOut: ['There is no step "docs"'] })).toMatchObject({ what: 'The plan chose no model', why: 'Left out: There is no step "docs"' });
  expect(line(task, { kind: 'models-planned', models: { review: 'opus' }, leftOut: [] })).toMatchObject({ what: 'The plan chose opus for Code review' });
});

test('the history says how risky a plan is that chose a model, and which of its lines lgtm could not use', () => {
  const task = make();
  const risk = "there is no part, so lgtm can't tell the risk";
  expect(line(task, { kind: 'models-planned', models: { review: 'haiku' }, leftOut: ['one', 'two'], risk })!.why).toBe(`In this plan ${risk}. Left out: one. two`);
  expect(line(task, { kind: 'models-planned', models: {}, leftOut: ['one'], risk })!.why).toBe('Left out: one');
  expect(line(task, { kind: 'parts-set', parts: [part()], leftOut: ['one', 'two'] })).toMatchObject({ what: 'Parts set: Payment (low)', why: 'Left out: one. two' });
  expect(line(task, { kind: 'parts-set', parts: [part()] })!.why).toBe('');
});

test('you choose a model only for a step of an agent, also in the queue, and can take it back', () => {
  const task = make();
  const choose = (step: string, model: string | null): TaskEvent => ({ kind: 'model-chosen', step, model });
  const chosen = apply(task, choose('review', 'opus'), 0);
  expect(line(task, choose('review', 'opus'))!.what).toBe('Model for Code review: opus, your choice');
  expect(line(chosen, choose('review', null))!.what).toBe('Model for Code review: no longer your own choice');
  expect(apply(chosen, choose('review', 'opus'), 0)).toBe(chosen);
  expect(apply(chosen, choose('review', null), 0)).toEqual(task);
  for (const step of ['do', 'check', 'you', 'nope']) expect(() => apply(task, choose(step, 'opus'), 0)).toThrow(NotAllowed);
  expect(apply({ ...task, state: { kind: 'queued', turn: 1, since: 0 } }, choose('review', 'opus'), 0).yourModels).toEqual({ review: 'opus' });
  expect(() => apply({ ...task, state: { kind: 'done' } }, choose('review', 'opus'), 0)).toThrow(NotAllowed);
});

/** Every object has something of its own with this name. */
const odd: Loop = { ...build, steps: build.steps.map((step) => (step.id === 'review' ? { ...step, id: 'constructor' } : step)) };

test('a step with the id "constructor" has only the choices that somebody made', () => {
  const step = odd.steps.at(-1)!;
  expect(modelFor({ step, yours: {}, planner: {}, models: FIRST_MODELS, risk: null, inFile: null })).toEqual({ by: 'default' });
  const task = make(odd);
  const taken: TaskEvent = { kind: 'model-chosen', step: step.id, model: null };
  const other = { ...task, yourModels: { plan: 'opus' } };
  expect(apply(other, taken, 0)).toBe(other);
  const chosen = play(task, { ...taken, model: 'opus' });
  expect(chosen.yourModels).toEqual({ constructor: 'opus' });
  expect(play(chosen, taken)).toEqual(task);
});

test('each try keeps the model that it got, and what ran, on its start and on its result', () => {
  const model: StepModel = { by: 'team', name: 'opus', refused: 'why not' };
  const start: TaskEvent = { kind: 'started', model };
  const running = play(make(), start);
  expect(line(make(), start)).toMatchObject({ what: 'Plan started, done by tech-lead', why: 'why not', model });
  const ran: TaskEvent = { kind: 'ran', run: 1, model: 'claude-opus-5-6' };
  expect(line(running, ran)).toBeNull();
  const known = play(running, ran, { kind: 'model-chosen', step: 'plan', model: 'haiku' });
  for (const end of [
    { kind: 'passed', run: 1, why: '', proof: [] }, { kind: 'failed', run: 1, why: '', proof: [] }, { kind: 'broke', run: 1, why: '', proof: [] }, { kind: 'limit-hit', run: 1, until: 5 },
  ] satisfies TaskEvent[]) expect(line(known, end)!.model).toEqual({ ...model, ran: 'claude-opus-5-6' });
  expect(line(play(make(), { kind: 'started' }), { kind: 'passed', run: 1, why: '', proof: [] })).not.toHaveProperty('model');
});

const told = (loop: Loop, models: string[], parts: Part[] = []) => brief(play(make(loop, parts), { kind: 'started' }), [], undefined, models);

test('the planner gets the steps, the models and the rules, also when the parts are known already', () => {
  for (const text of [told(build, FIRST_MODELS), told(build, FIRST_MODELS, [part()])]) {
    expect(text).toContain('- review: Code review, done by code-reviewer\nThe models, from the cheapest to the strongest: haiku, sonnet, opus\n');
    expect(text).toContain('\nMODEL: review | opus\n');
    expect(text).toContain('Take sonnet for clear work');
    expect(text).toContain('When you are not sure, write no line');
    expect(text).toContain("or lgtm can't tell the risk from your PART lines, lgtm takes only opus from you");
  }
  const example = told(build, FIRST_MODELS);
  expect(read(example.slice(example.indexOf('MODEL: ')).split('\n')[0]!)).toEqual({ models: { review: 'opus' }, leftOut: [] });
});

test('only an agent that plans for other agents hears of the models', () => {
  expect(told(quick(build), FIRST_MODELS)).not.toContain('MODEL:');
  expect(told({ ...build, steps: build.steps.filter(({ id }) => id !== 'review') }, FIRST_MODELS)).not.toContain('MODEL:');
  expect(told(build, ['opus'])).not.toContain('mechanical');
});
