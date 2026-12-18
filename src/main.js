import '@fontsource-variable/manrope';
import './shell.css';
import './login.css';

const login = document.querySelector('.login');
const form = document.querySelector('#local-login');
const error = document.querySelector('#auth-error');
const title = document.querySelector('#auth-title');
const tabs = new BroadcastChannel('lab5-session');

tabs.onmessage = () => location.reload();
window.addEventListener('pageshow', event => {
  if (event.persisted) location.reload();
});

function showError(message) {
  error.textContent = message;
  error.hidden = false;
}

async function request(path, data) {
  const response = await fetch('/api/' + path, {
    method: data ? 'POST' : 'GET',
    headers: data ? { 'Content-Type': 'application/json' } : {},
    body: data ? JSON.stringify(data) : undefined,
    cache: 'no-store',
    signal: AbortSignal.timeout(15000),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error);
  return result;
}

async function changeSession(action, data) {
  error.hidden = true;
  try {
    await request(action, data);
    tabs.postMessage('changed');
    location.reload();
  } catch (reason) {
    showError(reason.constructor === Error ? reason.message : 'Нет связи с сервером. Повторите попытку.');
  }
}

function showLocalLogin() {
  const toggle = document.querySelector('#mode');
  const submit = form.querySelector('[type="submit"]');
  const password = form.elements.password;
  let register = false;
  form.hidden = false;
  toggle.onclick = () => {
    register = !register;
    error.hidden = true;
    title.textContent = register ? 'Создать аккаунт' : 'Вход в Поля';
    submit.textContent = register ? 'Зарегистрироваться' : 'Войти';
    toggle.textContent = register ? 'Уже есть аккаунт? Войти' : 'Создать аккаунт';
    password.autocomplete = register ? 'new-password' : 'current-password';
    password.value = '';
    form.querySelector('small').hidden = !register;
    form.elements.username.focus();
  };
  form.onsubmit = async event => {
    event.preventDefault();
    submit.disabled = toggle.disabled = true;
    await changeSession(register ? 'register' : 'login', Object.fromEntries(new FormData(form)));
    submit.disabled = toggle.disabled = false;
  };
}

function showGoogleLogin({ clientId, nonce }) {
  const slot = document.querySelector('#google-login');
  slot.hidden = false;
  slot.textContent = 'Загрузка входа через Google…';
  const script = document.createElement('script');
  script.src = 'https://accounts.google.com/gsi/client';
  script.onerror = () => {
    slot.hidden = true;
    showError('Не удалось подключиться к Google. Проверьте соединение и обновите страницу.');
  };
  script.onload = () => {
    slot.replaceChildren();
    window.google.accounts.id.initialize({
      client_id: clientId,
      nonce,
      auto_select: false,
      callback: ({ credential }) => changeSession('google', { credential }),
    });
    window.google.accounts.id.renderButton(slot, {
      type: 'standard', size: 'large', theme: 'outline', locale: 'ru',
    });
  };
  document.head.append(script);
}

async function init() {
  const session = await request('session');
  if (!session.user) {
    document.title = 'Вход — Поля';
    login.hidden = false;
    if (session.clientId) showGoogleLogin(session);
    else showLocalLogin();
    return;
  }

  login.remove();
  document.querySelector('#username').textContent = session.user.name;
  document.querySelector('#logout').onclick = () => changeSession('logout', {});
  document.querySelector('.account').hidden = false;
  document.querySelector('header nav').hidden = false;
  document.querySelector('#workspace').hidden = false;
  setTimeout(() => location.reload(), Math.max(1000, session.expiresAt - Date.now()));

  // Single-SPA и оба приложения загружаются только после проверки общей сессии.
  await import('./root-config.js');
}

init().catch(() => showError('Не удалось открыть приложение. Проверьте сервер и обновите страницу.'))
  .finally(() => { document.querySelector('#checking').hidden = true; });
