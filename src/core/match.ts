const SEGMENTS = new Intl.Segmenter('th', { granularity: 'word' });
const SHORTEST = 3;
const COMMON = new Set(
  'about after all also and any are because been before between both but can does each for from has have how into its just made make may more most must not now off one only other our out over same should some such than that the their them then there these they this those through too two under use used user uses very was way were what when where which while who why will with without you your'.split(' '),
);

/** The words that say what a text is about. It also splits Thai, which has no spaces. */
export function wordsIn(text: string): Set<string> {
  const words = [...SEGMENTS.segment(text.toLowerCase())].flatMap(({ segment, isWordLike }) => (isWordLike ? segment.split(/[._-]/) : []));
  return new Set(words.map((word) => (/[^s]s$/.test(word) && word.length > SHORTEST + 1 ? word.slice(0, -1) : word)).filter((word) => word.length >= SHORTEST && !COMMON.has(word)));
}

/** The names that share the most words with the wanted one, the best first. */
export function closestNames(wanted: string, names: string[], most = 3): string[] {
  const words = wordsIn(wanted);
  const likeness = (name: string) => {
    const other = wordsIn(name);
    return words.intersection(other).size / words.union(other).size || 0;
  };
  return [...new Set(names)]
    .map((name) => ({ name, score: likeness(name) }))
    .filter(({ score }) => score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, most)
    .map(({ name }) => name);
}

/** Finds texts about the same thing. A word that few texts have counts more, and one shared word alone can be chance. */
export function matches<T>(about: string, items: T[], textOf: (item: T) => string): { item: T; score: number }[] {
  const wanted = wordsIn(about);
  const all = items.map((item) => ({ item, words: wordsIn(textOf(item)) }));
  const weight = (word: string) => Math.log((all.length + 1) / all.filter(({ words }) => words.has(word)).length);
  return all
    .map(({ item, words }) => {
      const shared = [...wanted].filter((word) => words.has(word));
      return { item, score: shared.length > 1 ? shared.reduce((sum, word) => sum + weight(word), 0) : 0 };
    })
    .filter(({ score }) => score > 0)
    .sort((a, b) => b.score - a.score);
}
