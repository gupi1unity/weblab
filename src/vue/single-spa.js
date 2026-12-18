import { createApp } from 'vue';
import App from './App.vue';

let app;

export async function bootstrap() {}

export async function mount({ container }) {
  app = createApp(App);
  app.mount(container);
}

export async function unmount({ container }) {
  app.unmount();
  container.removeAttribute('data-v-app');
  app = null;
}
