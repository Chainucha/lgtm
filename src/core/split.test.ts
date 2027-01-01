import { describe, expect, it } from 'vitest';
import { outsideOf, readPlannedFiles, splitOf } from './split.ts';
import type { Part } from './task.ts';

type Short = Partial<Omit<Part, 'id'>> & { files?: string };

/** Each part is medium risk, so that none of them is too small for an agent. */
function split(all: Short[], { shares = ['nothing'], most = 5, hasChecks = true }: { shares?: string[]; most?: number; hasChecks?: boolean } = {}) {
  const parts = all.map(({ files: _, ...part }, i) => ({ id: `p${i + 1}`, name: `Part ${i + 1}`, risk: 'medium' as const, changesDatabase: false, ...part }));
  const files = all.flatMap((part, i) => (part.files === undefined ? [] : [`${i + 1} | ${part.files}`]));
  const result = splitOf({ parts, planned: readPlannedFiles(files, shares, parts), most, hasChecks });
  return 'why' in result ? result.why : result.groups.map((group) => group.parts.join(' '));
}

describe('splitOf', () => {
  it('gives each part that is really apart an agent of its own', () => {
    expect(split([{ files: 'src/a.ts' }, { files: 'src/b.ts' }])).toEqual(['p1', 'p2']);
    expect(split([{ files: 'a/' }, { files: 'b/' }, { files: 'c/' }, { files: 'd/' }, { files: 'e/' }])).toEqual(['p1', 'p2', 'p3', 'p4', 'p5']);
  });

  it('keeps together what waits for each other, also over several steps', () => {
    expect(split([{ files: 'a.ts' }, { files: 'b.ts', after: ['p1'] }, { files: 'c.ts', after: ['p2'] }, { files: 'd.ts' }])).toEqual(['p1 p2 p3', 'p4']);
    expect(split([{ files: 'a.ts' }, { files: 'b.ts', after: ['p1'] }])).toBe('The parts belong together: part 2 waits for part 1');
  });

  it('keeps together what changes the same file, or a folder that holds it', () => {
    expect(split([{ files: 'src/a.ts' }, { files: 'src/b.ts' }, { files: 'src/a.ts, src/c.ts' }])).toEqual(['p1 p3', 'p2']);
    expect(split([{ files: 'src/web/' }, { files: 'src/web/page/a.tsx' }, { files: 'src/core.ts' }])).toEqual(['p1 p2', 'p3']);
    expect(split([{ files: 'src/web' }, { files: 'src/website.ts' }])).toEqual(['p1', 'p2']);
    expect(split([{ files: 'src/a.ts' }, { files: '.' }])).toBe('The parts belong together: parts 1 and 2 both change src/a.ts');
  });

  it('takes two spellings that Windows takes for one file as one', () => {
    expect(split([{ files: 'src\\Web\\A.ts' }, { files: './src/web/a.ts' }, { files: 'b.ts' }])).toEqual(['p1 p2', 'p3']);
  });

  it('takes a pattern for the folder that it is about', () => {
    expect(split([{ files: 'src/web/**/*.tsx' }, { files: 'src/web/a.css' }, { files: 'docs/*.md' }])).toEqual(['p1 p2', 'p3']);
    expect(split([{ files: '**/*.ts' }, { files: 'docs/a.md' }])).toContain('belong together');
  });

  it('keeps together what shares something', () => {
    expect(split([{ files: 'a.ts' }, { files: 'b.ts' }, { files: 'c.ts' }], { shares: ['1 and 3 | the type Order'] })).toEqual(['p1 p3', 'p2']);
    expect(split([{ files: 'a.ts' }, { files: 'b.ts' }], { shares: ['1 2 | the type Order'] })).toBe('The parts belong together: parts 1 and 2 share the type Order');
  });

  it.each<[string, Short[], Parameters<typeof split>[1], string]>([
    ['one part', [{ files: 'a.ts' }], {}, 'The work has only one part'],
    ['no parts', [], {}, 'The plan named no parts'],
    ['a part of the database', [{ files: 'a.ts' }, { files: 'b.ts', changesDatabase: true, name: 'Table' }], {}, '"Table" changes the database, and only one agent may do that'],
    ['no checks', [{ files: 'a.ts' }, { files: 'b.ts' }], { hasChecks: false }, 'The project has no checks, so nothing would show whether the joined work fits together'],
    ['a part without files', [{ files: 'a.ts' }, { name: 'Words' }], {}, 'The plan names no files for "Words"'],
    ['a part with "none" as its files', [{ files: 'a.ts' }, { files: 'none', name: 'Words' }], {}, 'The plan names no files for "Words"'],
    ['no lines at all', [{}, {}], {}, 'The plan does not say which files each part changes'],
    ['no word about what they share', [{ files: 'a.ts' }, { files: 'b.ts' }], { shares: [] }, 'The plan does not say what its parts share'],
  ])('does not split %s', (_, parts, options, why) => expect(split(parts, options)).toBe(why));

  it.each([
    'src/a.ts and src/b.ts', 'C:/other/a.ts', '/etc/hosts', '../other/a.ts', 'src/{a,b}.ts', 'src/a.ts:10', 'the page of tasks', '~/a.ts',
  ])('does not split when it can not read "%s"', (files) => expect(split([{ files }, { files: 'z.ts' }])).toContain("lgtm can't read"));

  it.each(['src/a.ts, unknown', 'none, src/a.ts', 'src/a.ts, tbd.', 'src/a.ts; ???'])('does not split when the plan knows only some of the files: "%s"', (files) =>
    expect(split([{ files }, { files: 'z.ts' }])).toContain("lgtm can't read"));

  it('does not split when a second line of a part says that the plan does not know the rest', () => {
    for (const lines of [['1 | src/a.ts', '1 | unknown'], ['1 | unknown', '1 | src/a.ts']]) expect(readPlannedFiles(lines, ['nothing'], [{ id: 'p1' }]).problem).toContain("lgtm can't read");
    expect(readPlannedFiles(['1 | none', '1 | none'], ['nothing'], [{ id: 'p1' }]).problem).toBeUndefined();
  });

  it('takes a full stop behind a path for the end of the sentence', () => {
    expect(split([{ files: 'src/a.ts, src/shared.ts.' }, { files: 'src/b.ts, src/shared.ts' }])).toBe('The parts belong together: parts 1 and 2 both change src/shared.ts');
    const { files, problem } = readPlannedFiles(['1 | src/a.ts., `b.ts`., `c.ts.`, d.ts (new)., web/., .github/x.yml.'], ['nothing'], [{ id: 'p1' }]);
    expect([problem, files.p1]).toEqual([undefined, ['src/a.ts', 'b.ts', 'c.ts', 'd.ts', 'web', '.github/x.yml']]);
    expect(split([{ files: 'a.ts' }, { files: '.' }])).toContain('belong together');
  });

  it.each(['1 | the type', '1 9 | the type', 'the type Order', '1 2', '1 2 |'])('does not split when it can not read what they share: "%s"', (line) =>
    expect(split([{ files: 'a.ts' }, { files: 'b.ts' }], { shares: [line] })).toContain("lgtm can't read"));

  it('does not split when the number names no part', () => {
    const parts = [{ id: 'p1' }, { id: 'p2' }];
    for (const line of ['3 | a.ts', '| a.ts', 'a.ts', '0 | a.ts', 'one | a.ts']) expect(readPlannedFiles([line], ['nothing'], parts).problem).toContain("lgtm can't read");
  });

  it('reads what agents write around a path', () => {
    const { files, problem } = readPlannedFiles(['1 | `src/a.ts` (new), "my docs/b.md"; app/(shop)/[id]/page.tsx', 'part 1 | c.ts', '**2** | d.ts'], ['Nothing.'], [{ id: 'p1' }, { id: 'p2' }]);
    expect(problem).toBeUndefined();
    expect(files).toEqual({ p1: ['src/a.ts', 'my docs/b.md', 'app/(shop)/[id]/page.tsx', 'c.ts'], p2: ['d.ts'] });
  });

  it('does not split when one of them changes packages or settings that the others need', () => {
    for (const file of ['package.json', 'package-lock.json', 'tsconfig.json', 'vite.config.ts', '.env.example', 'pnpm-lock.yaml']) {
      expect(split([{ files: `src/a.ts, ${file}` }, { files: 'src/b.ts' }])).toBe(`${file} holds packages or settings that the other parts need too`);
    }
    expect(split([{ files: 'apps/web/package.json, apps/web/src/' }, { files: 'apps/api/' }])).toEqual(['p1', 'p2']);
    expect(split([{ files: 'apps/web/package.json' }, { files: 'apps/web/src/' }, { files: 'apps/api/' }])).toBe('apps/web/package.json holds packages or settings that the other parts need too');
  });

  it('gives a tiny part to the smallest of the others, and no agent', () => {
    expect(split([{ files: 'a.ts', risk: 'low' }, { files: 'b/, c/' }, { files: 'd/' }])).toEqual(['p1 p3', 'p2']);
    // Two files are still tiny, a folder or a third file is not.
    expect(split([{ files: 'a.ts, b.ts', risk: 'low' }, { files: 'c/' }, { files: 'd/' }])).toEqual(['p1 p2', 'p3']);
    expect(split([{ files: 'a.ts, b.ts, e.ts', risk: 'low' }, { files: 'c/' }])).toEqual(['p1', 'p2']);
    expect(split([{ files: 'a/', risk: 'low' }, { files: 'c/' }])).toEqual(['p1', 'p2']);
  });

  it('does not split when only tiny parts could go to another agent', () => {
    expect(split([{ files: 'a.ts', risk: 'low' }, { files: 'c/' }])).toBe('Part 1 is too small to be worth a copy of the project and an agent');
    expect(split([{ files: 'a.ts', risk: 'low' }, { files: 'b.ts', risk: 'low' }])).toBe('All groups of parts are too small to be worth a copy of the project and an agent');
  });

  it('joins the smallest when there are more than it may have', () => {
    const six = [{ files: 'a/, a2/' }, { files: 'b.ts' }, { files: 'c/, c2/' }, { files: 'd.ts' }, { files: 'e/' }, { files: 'f/, f2/' }];
    expect(split(six)).toEqual(['p1', 'p2 p4', 'p3', 'p5', 'p6']);
    expect(split(six, { most: 3 })).toHaveLength(3);
    expect(split(six, { most: 2 })).toHaveLength(2);
    expect((split(six, { most: 2 }) as string[]).join(' ').split(' ').sort()).toEqual(['p1', 'p2', 'p3', 'p4', 'p5', 'p6']);
  });
});

describe('outsideOf', () => {
  it('gives the changed files that the plan did not name', () => {
    expect(outsideOf(['src/web/a.tsx', 'SRC/Core.ts', 'docs/a.md'], ['src\\web', 'src/core.ts'])).toEqual(['docs/a.md']);
    expect(outsideOf(['a.ts'], [''])).toEqual([]);
  });
});
