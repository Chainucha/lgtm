import { compareTests, type TestChange, type TestList } from '../core/test-list.ts';
import type { Task } from '../core/task.ts';
import type { Store } from '../store/store.ts';

type Options = {
  store: Pick<Store, 'evidence'>;
  versionsUpTo: (folder: string, commit: string) => Promise<string[]>;
  testsIn: (project: string, version: string) => TestList | null;
};

/** Which tests are gone or skipped since the task began. Null when nobody can say, for example because no check ever passed before it. */
export const createTestChanges = ({ store, versionsUpTo, testsIn }: Options) => async ({ id, project, base, place }: Task): Promise<TestChange | null> => {
  const evidence = store.evidence(id);
  const now = evidence?.steady ? testsIn(project, evidence.version) : null;
  if (!now || !base) return null;
  for (const version of await versionsUpTo(place.folder, base).catch(() => [])) {
    const before = testsIn(project, version);
    if (before) return compareTests(before, now);
  }
  return null;
};
