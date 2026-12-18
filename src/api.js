import axios from 'axios';

const api = axios.create({ baseURL: '/api', timeout: 15000 });
api.interceptors.response.use(undefined, error => {
  if (error.response?.status === 401) location.reload();
  return Promise.reject(error);
});

export default api;
