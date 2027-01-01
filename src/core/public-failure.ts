import { builtinModules } from 'node:module';

/** What belongs to the user, so that nobody outside may see it. `isPublic` says whether everybody can get a package with this name. */
export type Own = { names: string[]; isPublic: (name: string) => boolean };

/** Stands for everything that is left out of a line. */
const LEFT_OUT = '...';
const MOST_LINES = 30;
const MOST_FRAMES = 5;
const LONGEST_LINE = 2_000;

const COLOURS = /\u001B\[[\d;]*[A-Za-z]/g;
const TYPESCRIPT = /^(?:.*?(?:\(\d+,\d+\): |:\d+:\d+ - ))?error (TS\d+): (.*)$/;
const ESLINT = /^\s*\d+:\d+\s+error\s+\S.*?\s{2,}(\S+)\s*$/;
/** What the system, Node and SQLite call a failure. A package or the project can make codes of its own that look the same, so only these get through. */
const KNOWN_CODE = new RegExp(String.raw`\b(?:E(?:NOENT|ACCES|PERM|EXIST|MFILE|NOTDIR|ISDIR|ADDRINUSE|CONNREFUSED|CONNRESET|TIMEDOUT|NOTFOUND|PIPE)|ERR_(?:${
  'MODULE_NOT_FOUND REQUIRE_ESM REQUIRE_ASYNC_MODULE UNKNOWN_FILE_EXTENSION UNKNOWN_BUILTIN_MODULE PACKAGE_PATH_NOT_EXPORTED PACKAGE_IMPORT_NOT_DEFINED UNSUPPORTED_DIR_IMPORT UNSUPPORTED_ESM_URL_SCHEME UNSUPPORTED_TYPESCRIPT_SYNTAX INVALID_TYPESCRIPT_SYNTAX UNSUPPORTED_NODE_MODULES_TYPE_STRIPPING IMPORT_ATTRIBUTE_MISSING INVALID_ARG_TYPE INVALID_ARG_VALUE INVALID_URL INVALID_RETURN_VALUE OUT_OF_RANGE HTTP_HEADERS_SENT STREAM_PREMATURE_CLOSE STREAM_DESTROYED SOCKET_CONNECTION_TIMEOUT OSSL_EVP_UNSUPPORTED DLOPEN_FAILED ASSERTION WORKER_OUT_OF_MEMORY'.replaceAll(' ', '|')
}|SQLITE_ERROR)|SQLITE_(?:ERROR|BUSY|LOCKED|CONSTRAINT|READONLY|CANTOPEN|CORRUPT|MISUSE|FULL|IOERR))\b`);
/** The rules of ESLint itself that fail most. A rule without a plugin that is not here can be one of the project. */
const ESLINT_RULES = new Set('semi quotes indent comma-dangle class-methods-use-this array-callback-return arrow-body-style block-scoped-var camelcase complexity consistent-return constructor-super curly default-case dot-notation eqeqeq for-direction func-names func-style getter-return guard-for-in id-length max-depth max-len max-lines max-lines-per-function max-nested-callbacks max-params max-statements new-cap no-alert no-array-constructor no-async-promise-executor no-await-in-loop no-bitwise no-caller no-case-declarations no-class-assign no-compare-neg-zero no-cond-assign no-console no-const-assign no-constant-binary-expression no-constant-condition no-constructor-return no-continue no-control-regex no-debugger no-delete-var no-dupe-args no-dupe-class-members no-dupe-else-if no-dupe-keys no-duplicate-case no-duplicate-imports no-else-return no-empty no-empty-character-class no-empty-function no-empty-pattern no-eq-null no-eval no-ex-assign no-extend-native no-extra-bind no-extra-boolean-cast no-fallthrough no-func-assign no-global-assign no-implicit-coercion no-implied-eval no-import-assign no-inner-declarations no-invalid-regexp no-invalid-this no-irregular-whitespace no-iterator no-labels no-lone-blocks no-lonely-if no-loop-func no-loss-of-precision no-magic-numbers no-misleading-character-class no-multi-assign no-negated-condition no-nested-ternary no-new no-new-func no-new-native-nonconstructor no-new-wrappers no-nonoctal-decimal-escape no-obj-calls no-octal no-param-reassign no-plusplus no-promise-executor-return no-proto no-prototype-builtins no-redeclare no-regex-spaces no-restricted-globals no-restricted-imports no-restricted-properties no-restricted-syntax no-return-assign no-script-url no-self-assign no-self-compare no-sequences no-setter-return no-shadow no-shadow-restricted-names no-sparse-arrays no-template-curly-in-string no-ternary no-this-before-super no-throw-literal no-undef no-undef-init no-undefined no-underscore-dangle no-unexpected-multiline no-unmodified-loop-condition no-unneeded-ternary no-unreachable no-unreachable-loop no-unsafe-finally no-unsafe-negation no-unsafe-optional-chaining no-unused-expressions no-unused-labels no-unused-private-class-members no-unused-vars no-use-before-define no-useless-assignment no-useless-backreference no-useless-call no-useless-catch no-useless-computed-key no-useless-concat no-useless-constructor no-useless-escape no-useless-rename no-useless-return no-var no-void no-warning-comments no-with object-shorthand one-var operator-assignment prefer-arrow-callback prefer-const prefer-destructuring prefer-named-capture-group prefer-object-has-own prefer-object-spread prefer-promise-reject-errors prefer-regex-literals prefer-rest-params prefer-spread prefer-template preserve-caught-error radix require-atomic-updates require-await require-unicode-regexp require-yield sort-imports sort-keys strict symbol-description use-isnan valid-typeof vars-on-top yoda'.split(' '));
/** The rules of public plugins that fail most. Somebody can add a rule to a plugin, so of any other one only the plugin is named. */
const PLUGIN_RULES = new Set([
  ...'rules-of-hooks exhaustive-deps set-state-in-effect set-state-in-render refs purity immutability'.split(' ').map((rule) => `react-hooks/${rule}`),
  ...'jsx-key no-unescaped-entities prop-types display-name react-in-jsx-scope no-unknown-property no-children-prop no-danger jsx-no-undef jsx-no-target-blank jsx-uses-react jsx-uses-vars no-array-index-key no-unstable-nested-components'.split(' ').map((rule) => `react/${rule}`),
  ...'no-unresolved named default namespace export order first no-cycle no-duplicates no-extraneous-dependencies extensions newline-after-import no-default-export prefer-default-export'.split(' ').map((rule) => `import/${rule}`),
  ...'no-explicit-any no-unused-vars no-unused-expressions no-floating-promises no-misused-promises await-thenable require-await no-unsafe-assignment no-unsafe-member-access no-unsafe-call no-unsafe-return no-unsafe-argument no-non-null-assertion no-require-imports no-empty-object-type no-unsafe-function-type no-wrapper-object-types ban-ts-comment consistent-type-imports consistent-type-definitions explicit-function-return-type explicit-module-boundary-types no-unnecessary-condition no-unnecessary-type-assertion no-empty-function no-inferrable-types no-namespace no-this-alias no-shadow no-use-before-define no-redeclare only-throw-error prefer-as-const prefer-nullish-coalescing prefer-optional-chain prefer-promise-reject-errors restrict-plus-operands restrict-template-expressions strict-boolean-expressions switch-exhaustiveness-check unbound-method no-base-to-string no-redundant-type-constituents naming-convention array-type return-await no-deprecated'.split(' ').map((rule) => `@typescript-eslint/${rule}`),
]);
/** A class of the project can extend one of a package, so every other kind is only an "Error". */
const ERROR_KINDS = new Set(['Error', 'TypeError', 'ReferenceError', 'SyntaxError', 'RangeError', 'AggregateError', 'URIError', 'EvalError', 'DOMException', 'AssertionError']);
const CODE = /^error\[E\d{4}\]|\berror (?:CS|MSB|NU)\d{4}\b|^npm (?:ERR!|error) code (?:E(?:RESOLVE|LIFECYCLE|USAGE|BADENGINE|BADPLATFORM|TARGET|INTEGRITY|JSONPARSE|OTP|NEEDAUTH|INVALIDTAGNAME|UNSUPPORTEDPROTOCOL|PEERINVALID|NOENT|ACCES|PERM|EXIST|BUSY|NOTEMPTY|CONNREFUSED|CONNRESET|TIMEDOUT|NOTFOUND|4\d\d|5\d\d))$/;
const THROWN = /^\s*(?:Uncaught |Caused by: )?([A-Z]\w*(?:Error|Exception)|Error)(?: \[(ERR_[A-Z\d_]+)\])?: (.*)$/;
const FRAME = /^\s*(?:at|❯) /;
const IN_PACKAGE = /(?<![^\\/\s(])node_modules[\\/]((?:@[\w.-]+[\\/])?[\w.-]+)((?:[\\/](?!node_modules[\\/])[\w@+.-]+)*)((?::\d+){0,2})/gi;
/** Frames that say nothing about whose code it is. */
const NOBODYS = /<anonymous>|\(native\)|\(index \d+\)/;
const OF_NODE = /(?:^|[\s(])node:[\w/]+/;

const GLOBALS = 'require|module|exports|__dirname|__filename|window|document|navigator|localStorage|process|Buffer|fetch|crypto|self|global|React';
/** What engines and bundlers say in the same words everywhere. Only these words are taken out of a line, so whatever stands around them stays here. */
const SENTENCES = [
  new RegExp(String.raw`(?<![\w$.])(?:${GLOBALS}) is not defined(?: in ES module scope)?`),
  /\bis not (?:a function|defined(?! by)|iterable|a constructor)\b/,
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

function isPublicQuote(text: string, { isPublic }: Own): boolean {
  if (!/[\p{L}\p{N}]/u.test(text)) return text.length <= 3;
  if (/^[\w |&[\]]+$/.test(text) && text.match(/\w+/g)!.every((word) => PLAIN_WORDS.has(word))) return true;
  const [, name] = /^((?:@[\w.-]+\/)?[\w.-]+)(?:\/[\w./-]+)?$/.exec(text) ?? [];
  if (text.startsWith('node:')) return builtinModules.includes(text.slice(5)) || builtinModules.includes(text);
  return (name !== undefined && isPublic(name));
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
    .replace(/(?:\b[a-z]:|(?<![\p{L}\p{N}.])~?)[\\/](?:.*[\\/])?[^\s\\/,:;()]*/giu, () => hold(LEFT_OUT))
    .replace(/[\w$@.+-]+(?:[\\/][\w$@.+-]+)+/g, () => hold(LEFT_OUT))
    .replace(/\d{1,3}(?:\.\d{1,3}){3}(?::\d+)?|[\p{L}_$][\w$-]*(?:\.[\w$-]+)+|\d{5,}/gu, () => hold(LEFT_OUT));
  while (/\uE000/.test(text)) text = text.replace(/\uE000([\uE100-\uF8FF])/g, (_, at: string) => held[at.charCodeAt(0) - 0xE100]!);
  return text.trim();
}

type Frame = { of: 'nobody' | 'project' | 'public'; path?: string };
function frameIn(line: string, { isPublic }: Own): Frame {
  // A path that goes up again ends in a file of the project.
  if (/node_modules.*[\\/]\.\.(?:[\\/]|$)/i.test(line)) return { of: 'project' };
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
  const plain = said === undefined ? null : withoutOwn(said.replace(/(access|named) '[^']*'/, `$1 '${LEFT_OUT}'`), own);
  if (!plain) return null;
  const kind = ENGINE.exec(line)?.[0];
  return `${kind ? `${kind}: ` : ''}${plain.startsWith('is not') ? `${LEFT_OUT} ` : ''}${plain}`;
}

/** The public packages that a message of TypeScript names. Its other words are in the list of its errors, and names of the project can stand anywhere between them. */
function packagesIn(message: string, { isPublic }: Own): string {
  // Elsewhere a name in quotes is one of the project, even when a package has the same.
  if (!/\b(?:module|package|declaration file)\b/i.test(message)) return '';
  const names = [...message.matchAll(/'((?:@[\w.-]+\/)?[\w.-]+)(?:\/[\w./-]+)?'/g)].map(([, name]) => name!).filter((name) => isPublic(name));
  return names.length ? ` about ${[...new Set(names)].join(', ')}` : '';
}

/**
 * What the output of a failed check says that is no secret: the words of public tools, and where in a public package it went wrong.
 * It takes only lines that it knows, so output of the project, its source, the names of its tests and its own errors never get through.
 * Empty when nothing is left that somebody could look up.
 */
export function publicFailure(output: string, own: Own): string {
  const lines = output.replace(COLOURS, '').split(/\r?\n/).map((line) => line.slice(0, LONGEST_LINE).trimEnd());
  const found = { typescript: [] as string[], eslint: [] as string[], other: [] as string[] };
  for (const [i, line] of lines.entries()) {
    const [, code, message] = TYPESCRIPT.exec(line) ?? [];
    if (code) {
      found.typescript.push(`error ${code}${packagesIn(message!, own)}`);
      continue;
    }
    const rule = ESLINT.exec(line)?.[1];
    if (rule) {
      const plugin = rule.includes('/') ? rule.slice(0, rule.lastIndexOf('/')) : null;
      const packages = plugin === null ? [] : plugin.startsWith('@') ? [`${plugin}/eslint-plugin`, plugin.replace('/', '/eslint-plugin-')] : [`eslint-plugin-${plugin}`];
      if (plugin === '@typescript-eslint') packages.push('typescript-eslint');
      const isKnown = plugin === null ? ESLINT_RULES.has(rule) : PLUGIN_RULES.has(rule);
      const from = packages.find(own.isPublic);
      if (isKnown && (plugin === null || from)) found.eslint.push(rule);
      else if (from) found.eslint.push(`a rule of ${from}`);
      continue;
    }
    const coded = CODE.exec(line)?.[0];
    if (coded) {
      found.other.push(coded);
      continue;
    }
    if (FRAME.test(line)) continue;
    const thrown = THROWN.exec(line);
    const frames = thrown ? framesAfter(lines.slice(i + 1), own) : [];
    const sentence = sentenceIn(line, own);
    // An error that code of the project threw has words of the project.
    const isOfPackage = frames[0]?.of === 'public';
    // The words of a package can name a table or a server of the project, so only its kind of error and the code in it stay.
    const known = KNOWN_CODE.exec(`${thrown?.[2] ?? ''} ${thrown?.[3] ?? ''}`)?.[0];
    if (!sentence && !isOfPackage && !known) continue;
    found.other.push(sentence ?? `${ERROR_KINDS.has(thrown![1]!) ? thrown![1] : 'Error'}${known ? ` [${known}]` : ''}`);
    found.other.push(...frames.flatMap(({ path }) => (path ? [`  at ${path}`] : [])).slice(0, MOST_FRAMES));
  }
  const says = (head: string, all: string[]) => (all.length ? [`${head}:\n${[...new Set(all)].slice(0, MOST_LINES).join('\n')}`] : []);
  return withoutNames([...says('typescript says', found.typescript), ...says('These rules of eslint failed', found.eslint), ...says('The program says', found.other)].join('\n\n'), own);
}
