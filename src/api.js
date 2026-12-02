export async function api(url, options = {}) {
  const response = await fetch(url, {
    credentials: 'same-origin',
    ...options,
    headers: { ...(options.body ? { 'Content-Type': 'application/json' } : {}), ...(options.headers || {}) },
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || 'Ошибка запроса.');
  return data;
}

// Параметры фильтров + смещение часового пояса, чтобы даты считались по местному времени
export function toQuery(filters) {
  const params = new URLSearchParams();
  Object.entries({ ...filters, tz: new Date().getTimezoneOffset() }).forEach(([k, v]) => {
    if (v !== '' && v != null) params.set(k, v);
  });
  return params.toString();
}

export const fmtDateTime = (iso) =>
  new Date(iso).toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit' });
