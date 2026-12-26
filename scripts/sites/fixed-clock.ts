/** Import this first. With SITE_TIME set, `new Date()` and `Date.now()` answer that time in this program, and timers still run. */
export const siteTime = process.env.SITE_TIME ? Date.parse(process.env.SITE_TIME) : null;

/** Gives the programs that this one starts the same clock, and those that they start too. */
export const sameClock = siteTime === null ? {} : { NODE_OPTIONS: `${process.env.NODE_OPTIONS ?? ''} --import ${import.meta.url}`.trim() };

if (siteTime !== null) {
  if (Number.isNaN(siteTime)) throw new Error(`SITE_TIME is not a time: ${process.env.SITE_TIME}`);
  const Real = Date;
  Real.now = () => siteTime;
  globalThis.Date = new Proxy(Real, {
    construct: (target, given, as) => Reflect.construct(target, given.length ? given : [siteTime], as),
    apply: () => new Real(siteTime).toString(),
  });
}
