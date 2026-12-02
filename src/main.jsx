import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App.jsx';
import './styles.css';

// Защита от CSRF: все запросы к серверу получают заголовок, без которого сервер откажет в изменении данных.
const nativeFetch = window.fetch.bind(window);
window.fetch = (input, init = {}) => {
  const url = typeof input === 'string' ? input : input.url;
  if (url.startsWith('/api')) init = { ...init, headers: { ...(init.headers || {}), 'X-Requested-With': 'SchoolJournal' } };
  return nativeFetch(input, init);
};

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode><App /></React.StrictMode>,
);
