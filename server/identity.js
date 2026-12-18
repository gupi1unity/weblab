import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { createRemoteJWKSet, jwtVerify } from 'jose';

const derive = promisify(scrypt);
const keys = createRemoteJWKSet(new URL('https://www.googleapis.com/oauth2/v3/certs'));

export class LoginError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export async function googleIdentity(token, clientId, nonce, keySet = keys) {
  try {
    const { payload } = await jwtVerify(token, keySet, {
      issuer: ['https://accounts.google.com', 'accounts.google.com'],
      audience: clientId,
      algorithms: ['RS256'],
      requiredClaims: ['sub', 'exp', 'iat', 'nonce'],
    });
    if (!nonce || payload.nonce !== nonce || !payload.sub) throw new Error();
    return { id: 'google:' + payload.sub, name: payload.name || payload.email || 'Пользователь Google' };
  } catch {
    throw new LoginError(401, 'Не удалось подтвердить вход через Google. Обновите страницу и повторите вход.');
  }
}

// Имя файла не содержит пользовательского ввода. Каталог находится вне корня Vite.
export async function localIdentity(directory, { username, password }, register) {
  const name = typeof username === 'string' ? username.normalize('NFC').trim() : '';
  if (!/^[\p{L}\p{N}_.-]{3,32}$/u.test(name)) {
    throw new LoginError(400, 'Логин должен содержать от 3 до 32 букв, цифр или знаков . _ -');
  }
  if (typeof password !== 'string' || password.length < 8 || password.length > 128) {
    throw new LoginError(400, 'Длина пароля должна быть от 8 до 128 символов.');
  }

  const id = createHash('sha256').update(name.toLowerCase()).digest('hex');
  const file = join(directory, id + '.json');
  let saved;
  if (!register) {
    try {
      saved = JSON.parse(await readFile(file, 'utf8'));
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
  }

  const salt = saved?.salt ?? randomBytes(16).toString('hex');
  const hash = await derive(password, salt, 64, { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 ** 2 });
  if (register) {
    await mkdir(directory, { recursive: true, mode: 0o700 });
    try {
      await writeFile(file, JSON.stringify({ name, salt, hash: hash.toString('hex') }),
        { flag: 'wx', mode: 0o600 });
    } catch (error) {
      if (error.code === 'EEXIST') throw new LoginError(409, 'Этот логин уже занят.');
      throw error;
    }
  } else if (!saved || !timingSafeEqual(hash, Buffer.from(saved.hash, 'hex'))) {
    throw new LoginError(401, 'Неверный логин или пароль.');
  }
  return { id: 'local:' + id, name: saved?.name ?? name };
}
