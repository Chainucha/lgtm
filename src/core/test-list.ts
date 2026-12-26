/** The names of the tests in one run, split by whether they ran. */
export type TestList = { ran: string[]; skipped: string[] };

/** `gone` and `skipped` ran before the task began. A test with a new name counts as gone and as added. */
export type TestChange = { gone: string[]; skipped: string[]; added: number };

type Counts = Map<string, number>;

/** Two files can each have a test with the same name, so one of them can go without the name going. */
function countNames(names: string[]): Counts {
  const counts: Counts = new Map();
  for (const name of names) counts.set(name, (counts.get(name) ?? 0) + 1);
  return counts;
}

export function compareTests(before: TestList, now: TestList): TestChange {
  const [ran, skipped, ranBefore, skippedBefore] = [now.ran, now.skipped, before.ran, before.skipped].map(countNames) as [Counts, Counts, Counts, Counts];
  const of = (counts: Counts, name: string) => counts.get(name) ?? 0;
  const lost = [...ranBefore.keys()].filter((name) => of(ran, name) < of(ranBefore, name));
  const isSkipped = (name: string) => of(skipped, name) > of(skippedBefore, name);
  return {
    gone: lost.filter((name) => of(ran, name) + of(skipped, name) < of(ranBefore, name) + of(skippedBefore, name)),
    skipped: lost.filter(isSkipped),
    added: [...ran.keys()].filter((name) => !ranBefore.has(name) && !skippedBefore.has(name)).length,
  };
}
