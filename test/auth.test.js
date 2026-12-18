import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { generateKeyPair, SignJWT } from 'jose';
import { createApi } from '../server/auth.js';
import { googleIdentity } from '../server/identity.js';

async function setup(t, options = {}) {
  const directory = await mkdtemp(join(tmpdir(), 'lab5-test-'));
  const server = createServer(createApi({ directory, load: async () => [], ...options }));
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(async () => {
    server.close();
    await rm(directory, { recursive: true, force: true });
  });
  const origin = 'http://127.0.0.1:' + server.address().port;
  return (path, data, cookie = '', source = origin) => fetch(origin + '/api/' + path, {
    method: data ? 'POST' : 'GET',
    headers: { origin: source, cookie, 'content-type': 'application/json' },
    body: data ? JSON.stringify(data) : undefined,
  });
}

const account = { username: 'Студент', password: 'unit-test-only' };

test('Одна сессия для публикаций и задач, выход отзывает cookie', async t => {
  const api = await setup(t);
  assert.equal((await api('posts')).status, 401);
  assert.equal((await api('todos')).status, 401);
  assert.equal((await api('register', account, '', 'https://other.invalid')).status, 403);
  const created = await api('register', account);
  assert.equal(created.status, 200);
  const cookie = created.headers.get('set-cookie');
  assert.match(cookie, /HttpOnly; SameSite=Lax/);
  const sid = cookie.split(';')[0];
  const session = await (await api('session', null, sid)).json();
  assert.equal(session.user.name, account.username);
  for (const resource of ['posts', 'comments', 'users', 'todos']) {
    assert.equal((await api(resource, null, sid)).status, 200);
  }
  assert.equal((await api('logout', {}, sid)).status, 200);
  assert.equal((await api('todos', null, sid)).status, 401);
  assert.equal((await api('posts', null, sid)).status, 401);
  assert.equal((await api('register', account)).status, 409);
  assert.equal((await api('login', { ...account, password: 'incorrect' })).status, 401);
  const result = await api('login', account);
  assert.equal(result.status, 200);
  assert.notEqual(result.headers.get('set-cookie').split(';')[0], sid);
});

test('Сервер отклоняет просроченную сессию', async t => {
  const api = await setup(t, { lifetime: 0 });
  const created = await api('register', account);
  const cookie = created.headers.get('set-cookie').split(';')[0];
  assert.equal((await api('posts', null, cookie)).status, 401);
});

test('В режиме Google локальный вход отключён', async t => {
  const api = await setup(t, { clientId: 'test-client' });
  assert.equal((await api('login', account)).status, 404);
  assert.equal((await api('register', account)).status, 404);
  const session = await api('session');
  const cookie = session.headers.get('set-cookie').split(';')[0];
  assert.ok((await session.json()).nonce);
  assert.equal((await api('google', { credential: 'invalid' }, cookie)).status, 401);
  assert.equal((await api('todos', null, cookie)).status, 401);
});

test('Проверка подписи, aud, iss, nonce и срока ID-токена на локальных ключах', async () => {
  const { publicKey, privateKey } = await generateKeyPair('RS256');
  const token = (claims = {}) => new SignJWT({
    sub: '123', name: 'Student', nonce: 'nonce', aud: 'client', iss: 'https://accounts.google.com',
    exp: Math.floor(Date.now() / 1000) + 60, ...claims,
  }).setProtectedHeader({ alg: 'RS256' }).setIssuedAt().sign(privateKey);
  const check = (jwt, key = publicKey) => googleIdentity(jwt, 'client', 'nonce', key);
  assert.equal((await check(await token())).id, 'google:123');
  for (const invalid of [{ aud: 'other' }, { iss: 'other' }, { nonce: 'old' }, { exp: 1 }]) {
    await assert.rejects(check(await token(invalid)), { status: 401 });
  }
  const wrongKey = await generateKeyPair('RS256');
  await assert.rejects(check(await token(), wrongKey.publicKey), { status: 401 });
});
