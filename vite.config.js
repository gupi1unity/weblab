import { defineConfig, loadEnv } from 'vite';
import vue from '@vitejs/plugin-vue';
import { createApi } from './server/auth.js';

export default defineConfig(({ mode }) => {
  const { GOOGLE_CLIENT_ID } = loadEnv(mode, process.cwd(), 'GOOGLE_');
  function install(server) {
    server.middlewares.use(createApi({ clientId: GOOGLE_CLIENT_ID?.trim() }));
  }
  return {
    plugins: [vue(), {
      name: 'lab5-sso',
      configureServer: install,
      configurePreviewServer: install,
    }],
  };
});
