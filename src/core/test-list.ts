/** The names of the tests in one run, split by whether they ran. */
export type TestList = { ran: string[]; skipped: string[] };

/** `gone` and `skipped` ran before the task began. A test with a new name counts as gone and as added. */
export type TestChange = { gone: string[]; skipped: string[]; added: number };

export function compareTests(before: TestList, now: TestList): TestChange {
  const ran = new Set(now.ran);
  const skipped = new Set(now.skipped);
  const known = new Set([...before.ran, ...before.skipped]);
  const lost = [...new Set(before.ran)].filter((name) => !ran.has(name));
  return {
    gone: lost.filter((name) => !skipped.has(name)),
    skipped: lost.filter((name) => skipped.has(name)),
    added: [...ran].filter((name) => !known.has(name)).length,
  };
}
