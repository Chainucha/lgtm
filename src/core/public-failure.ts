/** What belongs to the user, so that nobody outside may see it. `isPublic` says whether everybody can get a package with this name. */
export type Own = { names: string[]; isPublic: (name: string) => boolean };

/** Stands for everything that is left out of a line. */
const LEFT_OUT = '...';
const MOST_LINES = 30;
const MOST_FRAMES = 5;
const LONGEST_LINE = 2_000;

const COLOURS = /\u001B\[[\d;]*[A-Za-z]/g;
const TYPESCRIPT = /^(?:(.*?)(?:\((\d+,\d+)\): |:(\d+:\d+) - ))?error (TS\d+): (.*)$/;
/** TypeScript explains an error in lines below it. Lines of source look different. */
const TYPESCRIPT_MORE = /^\s{2,}((?:Types?|Property|Argument|Overload|The|Object|Index|Source|Target|Call|Construct)\b.*)$/;
const ESLINT = /^\s*\d+:\d+\s+error\s+\S.*?\s{2,}(\S+)\s*$/;
/** What the system and public tools call a failure. */
const SYSTEM_CODE = /\b(?:E(?:NOENT|ACCES|PERM|EXIST|MFILE|NOTDIR|ISDIR|ADDRINUSE|CONNREFUSED|CONNRESET|TIMEDOUT|NOTFOUND|PIPE)|ERR_[A-Z_]{4,40}|SQLITE_[A-Z_]{4,30})\b/;
const CODE = /^error\[E\d{4}\]|\berror (?:CS|MSB|NU)\d{4}\b|^npm (?:ERR!|error) code E[A-Z\d]+$/;
const THROWN = /^\s*(?:Uncaught |Caused by: )?([A-Z]\w*(?:Error|Exception)|Error)(?: \[(ERR_[A-Z\d_]+)\])?: (.*)$/;
const FRAME = /^\s*(?:at|❯) /;
const IN_PACKAGE = /node_modules[\\/]((?:@[\w.-]+[\\/])?[\w.-]+)((?:[\\/][\w@+.-]+)*)((?::\d+){0,2})/g;
/** Frames that say nothing about whose code it is. */
const NOBODYS = /<anonymous>|\(native\)|\(index \d+\)/;
const OF_NODE = /(?:^|[\s(])node:[\w/]+/;

const GLOBALS = 'require|module|exports|__dirname|__filename|window|document|navigator|localStorage|process|Buffer|fetch|crypto|self|global|React';
/** What engines and bundlers say in the same words everywhere. Only these words are taken out of a line, so whatever stands around them stays here. */
const SENTENCES = [
  new RegExp(String.raw`(?<![\w$.])(?:${GLOBALS}) is not defined(?: in ES module scope)?`),
  /\bis not (?:a function|defined|iterable|a constructor)\b/,
  /\bCannot (?:read|set) propert(?:y|ies) of (?:undefined|null)\b/,
  /\bCannot access '[^']*' before initialization\b/,
  /\bCannot find (?:module|package) '[^']*'/,
  /\bThe requested module '[^']*' does not provide an export named '[^']*'/,
  /\bCannot use import statement outside a module\b/,
  /\bAssignment to constant variable\b/,
  /\bMaximum call stack size exceeded\b/,
  /\bInvalid (?:array length|time value)\b/,
  /\bUnexpected (?:end of (?:JSON )?input|token '[^']*'|identifier|strict mode reserved word)/,
  /\b(?:Rollup failed|[Ff]ailed) to resolve import "[^"]*"/,
  /\bCould not resolve "[^"]*"/,
  /\bJavaScript heap out of memory\b/,
];
const ENGINE = /\b(?:Type|Reference|Syntax|Range)Error\b/;

/** Words of a language that can stand in quotes. */
const PLAIN_WORDS = new Set('string number boolean undefined null unknown never any void object symbol bigint true false import export default require module await async if else for while return function class const let var type interface commonjs esnext node16 node18 node20 nodenext bundler'.split(' '));
/** One of these alone never names a project, and leaving it out would spoil the names of tools. */
const COMMON = /^(?:node|modules?|tests?|types?|errors?|typescript|eslint)$/i;

/** What kind of file a path names. Its own name can be that of a customer, and nobody needs it to look something up. */
const fileName = (path: string): string => {
  const [, kind] = /[^\s\\/](\.(?:[cm]?[jt]sx?|json|css|scss|html|vue|svelte))$/i.exec(path.trim()) ?? [];
  return kind ? `file${kind.toLowerCase()}` : LEFT_OUT;
};

function isPublicQuote(text: string, { isPublic }: Own): boolean {
  if (!/[\p{L}\p{N}]/u.test(text)) return text.length <= 3;
  if (/^[\w |&[\]]+$/.test(text) && text.match(/\w+/g)!.every((word) => PLAIN_WORDS.has(word))) return true;
  const [, name] = /^((?:@[\w.-]+\/)?[\w.-]+)(?:\/[\w./-]+)?$/.exec(text) ?? [];
  // An option of a tool, such as '--moduleResolution', or a module of Node.
  return /^(?:--\w+|node:[\w/]+)$/.test(text) || (name !== undefined && isPublic(name));
}

/** The names of the user and the project, also written together, with other signs between the words, or only one of the words. */
function withoutNames(text: string, { names, isPublic }: Own): string {
  const all = names.map((name) => name.match(/[\p{L}\p{N}]+/gu) ?? []).filter((words) => words.length);
  const whole = all.map((words) => {
    const pattern = words.map((word) => RegExp.escape(word)).join(String.raw`[^\p{L}\p{N}]*`);
    return words.join('').length < 4 ? String.raw`(?<![\p{L}\p{N}])${pattern}(?![\p{L}\p{N}])` : pattern;
  });
  const parts = all.filter((words) => words.length > 1).flat().filter((word) => word.length >= 4 && !COMMON.test(word) && !isPublic(word)).map((word) => String.raw`(?<!\p{L})${RegExp.escape(word)}`);
  return [...whole, ...parts].sort((a, b) => b.length - a.length).reduce((now, pattern) => now.replace(new RegExp(pattern, 'giu'), LEFT_OUT), text);
}

/** A message without what can come from the project: words in quotes, values, paths, addresses and long numbers. Null when nobody can tell what is what. */
function withoutOwn(message: string, own: Own): string | null {
  const held: string[] = [];
  const hold = (text: string) => `\uE000${String.fromCharCode(0xE100 + held.push(text) - 1)}`;
  let text = message
    .replace(/[\uE000-\uF8FF]/g, '')
    .replace(/(?<![\p{L}\p{N}])(["'`])(.*?)\1(?![\p{L}\p{N}])/gu, (_, sign: string, inside: string) => hold(`${sign}${isPublicQuote(inside, own) ? inside.replace(/^((?:@[^/]+\/)?[^/:]+)\/.*$/, `$1/${LEFT_OUT}`) : LEFT_OUT}${sign}`));
  // A value with a quote of its own ends its quotes too early.
  if (/["'`“”„‘«»]|’/.test(text.replace(/(?<=\p{L})['’](?=\p{L})/gu, ''))) return null;
  for (let before = ''; before !== text;) [before, text] = [text, text.replace(/\{[^{}]*\}|\[[^[\]]*\]/g, () => hold(LEFT_OUT))];
  text = text
    .replace(/\b[a-z][a-z\d+.-]*:\/\/\S+/gi, () => hold(LEFT_OUT))
    .replace(/[\w.+-]+@[a-z][\w-]*(?:\.[\w-]+)+/gi, () => hold(LEFT_OUT))
    // A folder can have a space in its name, so everything up to the last slash goes.
    .replace(/(?:\b[a-z]:|(?<![\p{L}\p{N}.])~?)[\\/](?:.*[\\/])?[^\s\\/,:;()]*/giu, (path) => hold(fileName(path)))
    .replace(/[\w$@.+-]+(?:[\\/][\w$@.+-]+)+/g, (path) => hold(fileName(path)))
    .replace(/\d{1,3}(?:\.\d{1,3}){3}(?::\d+)?|[\p{L}_$][\w$-]*(?:\.[\w$-]+)+|\d{5,}/gu, () => hold(LEFT_OUT));
  while (/\uE000/.test(text)) text = text.replace(/\uE000([\uE100-\uF8FF])/g, (_, at: string) => held[at.charCodeAt(0) - 0xE100]!);
  return text.trim();
}

type Frame = { of: 'nobody' | 'project' | 'public'; path?: string };
function frameIn(line: string, { isPublic }: Own): Frame {
  const [, name, rest = '', at = ''] = [...line.matchAll(IN_PACKAGE)].at(-1) ?? [];
  if (name) return isPublic(name.replaceAll('\\', '/')) ? { of: 'public', path: `node_modules/${name}${rest}${at}`.replaceAll('\\', '/') } : { of: 'project' };
  return { of: NOBODYS.test(line) ? 'nobody' : OF_NODE.test(line) ? 'public' : 'project' };
}

/** The frames right below an error. A blank line ends them. */
function framesAfter(lines: string[], own: Own): Frame[] {
  const end = lines.findIndex((line) => !line.trim() || THROWN.test(line));
  return lines.slice(0, end < 0 ? undefined : end).filter((line) => FRAME.test(line)).map((line) => frameIn(line, own)).filter(({ of }) => of !== 'nobody');
}

/** What an engine or a bundler says in a line, with the kind of error. */
function sentenceIn(line: string, own: Own): string | null {
  const [said] = SENTENCES.flatMap((sentence) => sentence.exec(line)?.[0] ?? []);
  const plain = said === undefined ? null : withoutOwn(said, own);
  if (!plain) return null;
  const kind = ENGINE.exec(line)?.[0];
  return `${kind ? `${kind}: ` : ''}${plain.startsWith('is not') ? `${LEFT_OUT} ` : ''}${plain}`;
}

/**
 * What TypeScript says. It puts names in single quotes, and only a list after a colon stands without them. A type with text in it has quotes of its own,
 * and then nobody can tell where a name ends, so only the number of the error stays.
 */
const ofTypescriptWords = (message: string, own: Own): string => (/["`]/.test(message) ? LEFT_OUT : (withoutOwn(message, own) ?? LEFT_OUT).replace(/:\s.*$/, `: ${LEFT_OUT}`));

/**
 * What the output of a failed check says that is no secret: the words of public tools, and where in a public package it went wrong.
 * It takes only lines that it knows, so output of the project, its source, the names of its tests and its own errors never get through.
 * Empty when nothing is left that somebody could look up.
 */
export function publicFailure(output: string, own: Own): string {
  const lines = output.replace(COLOURS, '').split(/\r?\n/).map((line) => line.slice(0, LONGEST_LINE).trimEnd());
  const found = { typescript: [] as string[], eslint: [] as string[], other: [] as string[] };
  let isTypescript = false;
  for (const [i, line] of lines.entries()) {
    const more: string | undefined = isTypescript ? TYPESCRIPT_MORE.exec(line)?.[1] : undefined;
    const ofTypescript = TYPESCRIPT.exec(line);
    isTypescript = !!ofTypescript || more !== undefined;
    if (ofTypescript) {
      const [, path, at, pretty, code, message] = ofTypescript;
      const place = path === undefined ? '' : `${fileName(path)}(${at ?? pretty!.replace(':', ',')}): `;
      found.typescript.push(`${place}error ${code}: ${ofTypescriptWords(message!, own)}`);
      continue;
    }
    if (more !== undefined) {
      found.typescript.push(`  ${ofTypescriptWords(more, own)}`);
      continue;
    }
    const rule = ESLINT.exec(line)?.[1];
    if (rule) {
      const plugin = rule.includes('/') ? rule.slice(0, rule.lastIndexOf('/')) : null;
      const packages = plugin === null ? [] : plugin.startsWith('@') ? [`${plugin}/eslint-plugin`, plugin.replace('/', '/eslint-plugin-'), plugin.slice(1)] : [`eslint-plugin-${plugin}`];
      if (/^[@\w/-]+$/.test(rule) && (plugin === null || packages.some(own.isPublic))) found.eslint.push(rule);
      continue;
    }
    const code = CODE.exec(line)?.[0];
    if (code) {
      found.other.push(code);
      continue;
    }
    if (FRAME.test(line)) continue;
    const thrown = THROWN.exec(line);
    const frames = thrown ? framesAfter(lines.slice(i + 1), own) : [];
    const sentence = sentenceIn(line, own);
    // An error that code of the project threw has words of the project.
    const isOfPackage = frames[0]?.of === 'public';
    if (!sentence && !isOfPackage) continue;
    // The words of a package can name a table or a server of the project, so only its kind of error and the code in it stay.
    const known = thrown?.[2] ?? SYSTEM_CODE.exec(thrown?.[3] ?? '')?.[0];
    found.other.push(sentence ?? `${thrown![1]}${known ? ` [${known}]` : ''}`);
    found.other.push(...frames.flatMap(({ path }) => (path ? [`  at ${path}`] : [])).slice(0, MOST_FRAMES));
  }
  const says = (head: string, all: string[]) => (all.length ? [`${head}:\n${[...new Set(all)].slice(0, MOST_LINES).join('\n')}`] : []);
  return withoutNames([...says('typescript says', found.typescript), ...says('These rules of eslint failed', found.eslint), ...says('The program says', found.other)].join('\n\n'), own);
}
