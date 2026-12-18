import { addErrorHandler, navigateToUrl, registerApplication, start } from 'single-spa';
import '@fontsource-variable/manrope';
import './shell.css';

const routes = [
  {
    path: '/react', name: 'lab3-react', framework: 'React', lab: 3,
    title: 'Лента публикаций', load: () => import('./react/single-spa.js'),
  },
  {
    path: '/vue', name: 'lab4-vue', framework: 'Vue', lab: 4,
    title: 'Список задач', load: () => import('./vue/single-spa.js'),
  },
];

const currentRoute = () => routes.find(route => route.path === location.pathname);
const initialPath = location.pathname.replace(/\/+$/, '');
const initialRoute = routes.find(route => route.path === initialPath) ?? routes[0];
if (initialRoute.path !== location.pathname) {
  history.replaceState(null, '', initialRoute.path + location.search + location.hash);
}

const container = document.querySelector('#app');
const heading = document.querySelector('h1');
const failure = document.querySelector('#failure');
const links = document.querySelectorAll('header a');

for (const route of routes) {
  registerApplication({
    name: route.name,
    app: route.load,
    activeWhen: location => location.pathname === route.path,
    customProps: { container },
  });
}

for (const link of links) {
  link.addEventListener('click', event => {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || event.button !== 0) return;
    event.preventDefault();
    if (link.pathname !== location.pathname) navigateToUrl(link.href);
  });
}

function updateShell() {
  const route = currentRoute();
  if (!route) return;
  document.body.dataset.app = route.name;
  document.title = route.title + ' — Поля';
  heading.textContent = route.title;
  document.querySelector('#framework').textContent = route.framework;
  document.querySelector('#lab-number').textContent = 'Лабораторная № ' + route.lab;
  for (const link of document.querySelectorAll('header nav a')) {
    if (link.pathname === route.path) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
  failure.hidden = true;
}

addErrorHandler(error => {
  console.error(error);
  if (error.appOrParcelName === currentRoute()?.name) failure.hidden = false;
});

updateShell();
window.addEventListener('single-spa:before-routing-event', event => {
  if (event.detail.oldUrl === event.detail.newUrl) return;
  updateShell();
  heading.focus({ preventScroll: true });
  window.scrollTo(0, 0);
});

start();
