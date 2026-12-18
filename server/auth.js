import { randomBytes } from 'node:crypto';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { googleIdentity, localIdentity, LoginError } from './identity.js';

const storage = process.env.LOCALAPPDATA || process.env.XDG_DATA_HOME || join(homedir(), '.local', 'share');
const resources = new Set(['/posts', '/comments', '/todos', '/users']);
const randomId = () => randomBytes(32).toString('base64url');

async function readJson(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 16384) throw new LoginError(413, 'Слишком большой запрос.');
    chunks.push(chunk);
  }
  try {
    const data = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (data && typeof data === 'object' && !Array.isArray(data)) return data;
  } catch { /* обработка ниже */ }
  throw new LoginError(400, 'Некорректный запрос.');
}

async function getData(path) {
  try {
    const response = await fetch('https://jsonplaceholder.typicode.com' + path,
      { signal: AbortSignal.timeout(12000), redirect: 'error' });
    if (!response.ok) throw new Error();
    return await response.json();
  } catch {
    throw new LoginError(502, 'Источник данных недоступен.');
  }
}

export function createApi({
  clientId = '', directory = join(storage, 'weblab-single-spa', 'users'),
  lifetime = 8 * 60 * 60, load = getData,
} = {}) {
  const sessions = new Map();
  const attempts = new Map();

  return async function api(req, res, next) {
    if (!req.url.startsWith('/api/')) return next();
    const path = req.url.slice(4).split('?')[0];
    const tls = Boolean(req.socket.encrypted);
    const origin = (tls ? 'https://' : 'http://') + req.headers.host;
    const cookieName = 'lab5_' + req.socket.localPort;
    const cookie = (req.headers.cookie || '').split(/;\s*/).find(item => item.startsWith(cookieName + '='));
    const sid = cookie?.slice(cookieName.length + 1);
    const now = Date.now();
    for (const [key, value] of sessions) if (value.expiresAt <= now) sessions.delete(key);
    for (const [key, value] of attempts) if (value.until <= now) attempts.delete(key);
    const session = sessions.get(sid);

    function setCookie(value, seconds) {
      res.setHeader('Set-Cookie', cookieName + '=' + value +
        '; Path=/api; HttpOnly; SameSite=Lax; Max-Age=' + seconds + (tls ? '; Secure' : ''));
    }
    function send(code, data) {
      res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify(data));
    }

    try {
      if (!tls && !/^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test(req.headers.host)) {
        return send(403, { error: 'По HTTP вход доступен только на этом компьютере.' });
      }
      if (req.headers.origin && req.headers.origin !== origin) return send(403, { error: 'Доступ запрещён.' });
      if (req.method === 'GET' && path === '/session') {
        if (session?.user) return send(200, { user: session.user, expiresAt: session.expiresAt });
        if (!clientId) return send(200, { user: null });
        // Одноразовая привязка ответа Google к этому браузеру.
        if (session?.nonce) return send(200, { clientId, nonce: session.nonce });
        const challengeId = randomId();
        const nonce = randomId();
        sessions.set(challengeId, { nonce, expiresAt: now + 600000 });
        setCookie(challengeId, 600);
        return send(200, { clientId, nonce });
      }

      if (req.method === 'GET' && resources.has(path)) {
        if (!session?.user) return send(401, { error: 'Требуется вход.' });
        return send(200, await load(path));
      }

      if (req.method !== 'POST') return send(404, { error: 'Нет такого адреса.' });
      if (req.headers.origin !== origin || req.headers['content-type']?.split(';')[0] !== 'application/json') {
        return send(403, { error: 'Запрос отклонён.' });
      }
      if (path === '/logout') {
        sessions.delete(sid);
        setCookie('', 0);
        return send(200, { user: null });
      }
      const allowed = clientId ? ['/google'] : ['/register', '/login'];
      if (!allowed.includes(path)) return send(404, { error: 'Способ входа недоступен.' });

      const ip = req.socket.remoteAddress;
      const limit = attempts.get(ip) ?? { count: 0, until: now + 60000 };
      attempts.set(ip, limit);
      if (++limit.count > 10) return send(429, { error: 'Слишком много попыток. Попробуйте через минуту.' });

      const body = await readJson(req);
      let user;
      if (clientId) {
        if (!session?.nonce) return send(401, { error: 'Обновите страницу для повторного входа.' });
        user = await googleIdentity(body.credential, clientId, session.nonce);
        if (!sessions.delete(sid) || session.expiresAt <= Date.now()) {
          return send(401, { error: 'Срок входа истёк. Обновите страницу.' });
        }
      } else {
        user = await localIdentity(directory, body, path === '/register');
        sessions.delete(sid);
      }
      attempts.delete(ip);
      const id = randomId();
      const expiresAt = Date.now() + lifetime * 1000;
      sessions.set(id, { user, expiresAt });
      setCookie(id, lifetime);
      send(200, { user, expiresAt });
    } catch (error) {
      if (error instanceof LoginError) return send(error.status, { error: error.message });
      send(500, { error: 'Ошибка сервера. Повторите попытку.' });
    }
  };
}
