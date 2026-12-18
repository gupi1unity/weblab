import { createElement as h, useEffect, useRef, useState } from 'react';
import axios from 'axios';

const api = axios.create({ baseURL: 'https://jsonplaceholder.typicode.com', timeout: 15000 });
const PAGE_SIZE = 6;

async function getList(path, signal) {
  const { data } = await api.get(path, { signal });
  return data;
}

function Author({ name }) {
  return h('span', { className: 'author' }, name);
}

function PostCard({ post, author, count, open }) {
  return h('article', { className: 'card' },
    h('div', { className: 'card-top' },
      h(Author, { name: author }), h('span', { className: 'meta' }, '№ ' + post.id)),
    h('h2', null, h('button', { className: 'title-button', onClick: open }, post.title)),
    h('p', null, post.body),
    h('button', { className: 'comment-link', onClick: open, 'aria-label': 'Комментарии к публикации № ' + post.id },
      'Комментарии (' + count + ')'));
}

function Comments({ post, author, items, close }) {
  const dialog = useRef(null);
  useEffect(() => {
    const element = dialog.current;
    element.showModal();
    return () => element.close();
  }, []);

  return h('dialog', { ref: dialog, onCancel: close, 'aria-labelledby': 'post-title' },
    h('div', { className: 'dialog-toolbar' },
      h('span', { className: 'meta' }, 'Публикация № ' + post.id),
      h('button', { className: 'close', 'aria-label': 'Закрыть', onClick: close }, '×')),
    h('h2', { id: 'post-title' }, post.title), h(Author, { name: author }),
    h('p', { className: 'full-body' }, post.body),
    h('section', { className: 'comments' },
      h('h3', null, 'Комментарии (' + items.length + ')'),
      items.map(item => h('article', { className: 'comment', key: item.id },
        h('strong', null, item.name), h('span', { className: 'meta' }, item.email), h('p', null, item.body)))));
}

export default function App() {
  const [data, setData] = useState(null);
  const [error, setError] = useState(false);
  const [query, setQuery] = useState('');
  const [authorId, setAuthorId] = useState('');
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState(null);
  const results = useRef(null);

  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    setError(false);
    Promise.all(['/posts', '/users', '/comments'].map(path => getList(path, signal)))
      .then(([posts, users, comments]) => setData({ posts, users, comments }))
      .catch(() => { if (!signal.aborted) setError(true); });
    return () => controller.abort();
  }, [attempt]);
  if (error) return h('div', { role: 'alert' },
    h('p', null, 'Не удалось загрузить ленту. Проверьте подключение к интернету.'),
    h('button', { onClick: () => setAttempt(attempt + 1) }, 'Повторить'));
  if (!data) return h('p', { role: 'status' }, 'Загружаем публикации…');

  const search = query.trim().toLowerCase();
  const filtered = data.posts.filter(post =>
    (!authorId || String(post.userId) === authorId) &&
    (post.title + ' ' + post.body).toLowerCase().includes(search));
  const pages = Math.ceil(filtered.length / PAGE_SIZE);
  const visible = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  function authorOf(post) {
    return data.users.find(user => user.id === post.userId)?.name || 'Автор неизвестен';
  }
  function changePage(next) {
    setPage(next);
    results.current.focus();
    results.current.scrollIntoView();
  }
  function reset() {
    setQuery('');
    setAuthorId('');
    setPage(1);
  }

  return h('div', { className: 'feed' },
    h('div', { className: 'filters' },
      h('label', { className: 'search' },
        h('span', { className: 'magnifier', 'aria-hidden': true }),
        h('input', { type: 'search', 'aria-label': 'Поиск по публикациям',
          placeholder: 'Поиск по заголовку или тексту', value: query,
          onChange(event) { setQuery(event.target.value); setPage(1); } })),
      h('select', { 'aria-label': 'Фильтр по автору', value: authorId,
        onChange(event) { setAuthorId(event.target.value); setPage(1); } },
        h('option', { value: '' }, 'Все авторы'),
        data.users.map(user => h('option', { key: user.id, value: user.id }, user.name)))),
    h('div', { className: 'results', role: 'status', ref: results, tabIndex: -1 },
      'Найдено публикаций', h('strong', null, filtered.length)),
    !filtered.length && h('div', { className: 'empty' }, h('h2', null, 'Публикаций не найдено'),
      h('button', { onClick: reset }, 'Сбросить фильтры')),
    h('div', { className: 'grid' }, visible.map(post =>
      h(PostCard, { key: post.id, post, author: authorOf(post),
        count: data.comments.filter(comment => comment.postId === post.id).length,
        open: () => setSelected(post) }))),
    pages > 1 && h('nav', { className: 'pagination', 'aria-label': 'Страницы ленты' },
      h('button', { disabled: page === 1, onClick: () => changePage(page - 1) }, 'Назад'),
      h('span', null, 'Страница ' + page + ' из ' + pages),
      h('button', { disabled: page === pages, onClick: () => changePage(page + 1) }, 'Далее')),
    selected && h(Comments, { post: selected, author: authorOf(selected),
      items: data.comments.filter(comment => comment.postId === selected.id), close: () => setSelected(null) }));
}
