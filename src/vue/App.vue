<script setup>
import { computed, onMounted, onUnmounted, ref, watch } from 'vue';
import axios from 'axios';

const api = axios.create({ baseURL: 'https://jsonplaceholder.typicode.com', timeout: 15000 });
const tasks = ref([]);
const users = ref([]);
const loading = ref(true);
const error = ref(false);
const userId = ref(0);
const status = ref('Все');
const statuses = ['Все', 'Открытые', 'Выполненные'];
const page = ref(1);
const pageSize = 10;
const controller = new AbortController();

async function loadTasks() {
  loading.value = true;
  error.value = false;
  try {
    const { signal } = controller;
    const [todos, people] = await Promise.all([api.get('/todos', { signal }), api.get('/users', { signal })]);
    tasks.value = todos.data;
    users.value = people.data;
  } catch {
    if (!controller.signal.aborted) error.value = true;
  } finally {
    loading.value = false;
  }
}

const names = computed(() => new Map(users.value.map(user => [user.id, user.name])));
const filtered = computed(() => tasks.value.filter(task =>
  (!userId.value || task.userId === userId.value) &&
  (status.value === 'Все' || task.completed === (status.value === 'Выполненные'))
));
const pages = computed(() => Math.ceil(filtered.value.length / pageSize));
const visible = computed(() => filtered.value.slice((page.value - 1) * pageSize, page.value * pageSize));

watch([userId, status], () => { page.value = 1; });
onMounted(loadTasks);
onUnmounted(() => controller.abort());
</script>

<template>
  <div class="tasks">
    <p v-if="loading" role="status">Загружаем задачи…</p>
    <div v-else-if="error" role="alert">
      <p>Не удалось загрузить список. Проверьте подключение к интернету.</p>
      <button @click="loadTasks">Повторить</button>
    </div>
    <template v-else>
      <div class="filters">
        <div class="switch" role="group" aria-label="Статус задачи">
          <button v-for="item in statuses" :key="item" :aria-pressed="status === item"
            @click="status = item">{{ item }}</button>
        </div>
        <select v-model="userId" aria-label="Исполнитель">
          <option :value="0">Все исполнители</option>
          <option v-for="user in users" :key="user.id" :value="user.id">{{ user.name }}</option>
        </select>
      </div>
      <p class="results" role="status">Найдено задач <strong>{{ filtered.length }}</strong></p>
      <ul v-if="visible.length">
        <li v-for="task in visible" :key="task.id">
          <div class="task">
            <strong>{{ task.title }}</strong>
            <span class="author">{{ names.get(task.userId) }}</span>
          </div>
          <span class="status" :class="{ done: task.completed }">
            {{ task.completed ? 'Выполнена' : 'Открыта' }}
          </span>
        </li>
      </ul>
      <p v-else>Задач с такими фильтрами нет.</p>
      <nav v-if="pages > 1" class="pagination" aria-label="Страницы списка">
        <button :disabled="page === 1" @click="page--">Назад</button>
        <span aria-live="polite">{{ page }} из {{ pages }}</span>
        <button :disabled="page === pages" @click="page++">Далее</button>
      </nav>
    </template>
  </div>
</template>

<style scoped src="./style.css"></style>
