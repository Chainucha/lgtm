export type TestResult = { name: string; result: 'passed' | 'failed' | 'skipped' };

const CASE = /<testcase\b([^>]*?)(?:\/>|>([\s\S]*?)<\/testcase>)/g;
const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };

const decode = (text: string) =>
  text.replace(/&(?:#x([0-9a-f]+)|#(\d+)|(\w+));/gi, (all, hex, number, name) => {
    if (name) return ENTITIES[name] ?? all;
    return String.fromCodePoint(hex ? Number.parseInt(hex, 16) : Number(number));
  });

/** Reads the JUnit format, which Vitest, Jest, Node, Playwright, pytest and most others can write. */
export function readJunit(xml: string): TestResult[] {
  return [...xml.matchAll(CASE)].map(([, attributes, body = '']) => ({
    name: decode(/\bname="([^"]*)"/.exec(attributes!)?.[1] ?? ''),
    result: /<(failure|error)\b/.test(body) ? 'failed' : /<skipped\b/.test(body) ? 'skipped' : 'passed',
  }));
}

const plain = (name: string) => name.replace(/[>\s]+/g, ' ').trim().toLowerCase();

/** Takes the title of a test, with or without the groups around it. A piece of a title finds nothing, so a vague word can't pass as proof. */
export function findTests(tests: TestResult[], wanted: string): TestResult[] {
  return tests.filter(({ name }) => {
    const levels = name.split(' > ');
    return levels.some((_, i) => plain(levels.slice(i).join(' ')) === plain(wanted));
  });
}
