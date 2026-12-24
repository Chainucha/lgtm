import { createHash, timingSafeEqual } from 'node:crypto';
import { getCookie, setCookie } from 'hono/cookie';
import { createMiddleware } from 'hono/factory';

// Browsers share cookies between every port of one host name. The page has its own
// name so that the dev servers on localhost never receive the lgtm cookie.
export const pageHost = (port: number) => `lgtm.localhost:${port}`;
export const cliHost = (port: number) => `127.0.0.1:${port}`;

export const APP_HEADER = 'x-lgtm';

const digest = (text: string) => createHash('sha256').update(text).digest();

export function requireToken({ token, port }: { token: string; port: number }) {
  const expected = digest(token);
  const matches = (given: string | undefined) =>
    given !== undefined && timingSafeEqual(digest(given), expected);

  return createMiddleware(async (c, next) => {
    c.header(APP_HEADER, '1');
    const denied = () => c.text('lgtm needs its token. Run npm start to open it.', 403);

    const host = c.req.header('host');
    const fromPage = host === pageHost(port);
    if (!fromPage && host !== cliHost(port)) return denied();

    const origin = c.req.header('origin');
    if (origin !== undefined && origin !== `http://${pageHost(port)}`) return denied();

    if (matches(c.req.header('authorization')?.replace(/^Bearer /, ''))) return next();
    if (!fromPage) return denied();

    if (c.req.path === '/' && matches(c.req.query('token'))) {
      setCookie(c, 'lgtm', token, { httpOnly: true, sameSite: 'Strict', path: '/' });
      return c.redirect('/');
    }
    if (matches(getCookie(c, 'lgtm'))) return next();
    return denied();
  });
}

/** Only you decide, on the page. This stops an agent's mistake, not a program that pretends to be a browser. */
export const onlyFromPage = ({ port }: { port: number }) =>
  createMiddleware(async (c, next) => {
    if (c.req.method === 'GET' || c.req.header('origin') === `http://${pageHost(port)}`) return next();
    return c.text('Only the lgtm page can do this.', 403);
  });
