export function notifyLiveSync(source = 'api') {
  const ts = String(Date.now());
  try { sessionStorage.removeItem('mrl_site_meta_v1'); } catch { /* ignore */ }
  try { localStorage.setItem('mrl_live_sync_ts', ts); } catch { /* ignore */ }
  try {
    if (typeof BroadcastChannel !== 'undefined') {
      const ch = new BroadcastChannel('mrl-live-sync');
      ch.postMessage({ type: 'refresh', source, ts });
      ch.close();
    }
  } catch { /* ignore */ }
}

export async function api(path, { method = 'GET', body, headers } = {}) {
  const form = typeof FormData !== 'undefined' && body instanceof FormData;
  const response = await fetch(path, {
    method,
    cache: 'no-store',
    credentials: 'include',
    headers: form ? headers : { 'Content-Type': 'application/json', ...(headers || {}) },
    body: body == null ? undefined : form ? body : JSON.stringify(body)
  });
  const text = await response.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = { error: text }; }
  if (!response.ok) {
    const error = new Error(data?.error || 'Something went wrong.');
    error.status = response.status;
    throw error;
  }
  if (method !== 'GET' && !String(path).startsWith('/api/auth/')) {
    notifyLiveSync(path);
  }
  return data;
}

export function toast(message) {
  let wrap = document.querySelector('.toast-wrap');
  if (!wrap) {
    wrap = document.createElement('div');
    wrap.className = 'toast-wrap';
    document.body.appendChild(wrap);
  }
  const item = document.createElement('div');
  item.className = 'toast';
  item.textContent = message;
  wrap.appendChild(item);
  setTimeout(() => item.remove(), 4200);
}
