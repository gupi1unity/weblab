import { createElement } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.js';
import './style.css';

let root;

export async function bootstrap() {}

export async function mount({ container }) {
  root = createRoot(container);
  root.render(createElement(App));
}

export async function unmount() {
  root.unmount();
  root = null;
}
