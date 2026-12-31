import { registerHooks } from 'node:module';

/** The server gets the made-up Orca, agents and chats of `scene.ts` in place of the real ones. */
registerHooks({
  resolve(name, context, next) {
    const real = /host\/(orca|claude|agents)\.ts$/.test(name) && context.parentURL?.includes('/src/server/');
    return real ? { url: new URL('./scene.ts', import.meta.url).href, shortCircuit: true, format: 'module-typescript' } : next(name, context);
  },
});
