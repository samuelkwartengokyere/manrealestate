import { toast } from '../api.js';
import { esc } from '../format.js';

const charts = [];

export function clearCharts() {
  charts.splice(0).forEach((chart) => chart.destroy());
}

export function paintIcons() {
  window.lucide?.createIcons();
}

export function chart(canvas, config) {
  if (!canvas || !window.Chart) return;
  config.options = { responsive: true, maintainAspectRatio: false, ...(config.options || {}) };
  charts.push(new window.Chart(canvas, config));
}

window.addEventListener('resize', () => charts.forEach((item) => item.resize()));

export function cssVar(name) {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

export function openDrawer({ title, body, submitLabel = 'Save', onSubmit }) {
  const back = document.createElement('div');
  back.className = 'drawer-back';
  back.innerHTML = `<form class="drawer"><div class="page-head"><h2 class="serif">${esc(title)}</h2><button class="icon-btn" type="button" data-close aria-label="Close">×</button></div>${body}<div class="row-actions"><button class="btn btn-line" type="button" data-close>Cancel</button><button class="btn btn-primary" type="submit">${esc(submitLabel)}</button></div></form>`;

  let closing = false;
  const onKeyDown = (e) => {
    if (e.key === 'Escape') close();
  };
  const close = () => {
    if (closing) return;
    closing = true;
    document.removeEventListener('keydown', onKeyDown);
    back.classList.remove('is-open');
    back.classList.add('is-closing');
    const drawerEl = back.querySelector('.drawer');
    let removed = false;
    const finish = () => {
      if (removed) return;
      removed = true;
      back.remove();
    };
    drawerEl?.addEventListener('transitionend', finish, { once: true });
    setTimeout(finish, 340);
  };

  back.addEventListener('click', (event) => {
    if (event.target === back || event.target.closest('[data-close]')) close();
  });
  document.addEventListener('keydown', onKeyDown);

  back.querySelector('form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const button = event.target.querySelector('[type=submit]');
    button.disabled = true;
    try {
      await onSubmit(new FormData(event.target));
      close();
    } catch (error) {
      toast(error.message);
      button.disabled = false;
    }
  });

  document.body.appendChild(back);
  // Trigger smooth slide-in transition from the right
  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      back.classList.add('is-open');
    });
  });
  setTimeout(() => back.querySelector('input, select, textarea')?.focus(), 140);
}

export function confirmDialog({ title, body, confirmLabel = 'Confirm', danger = false }) {
  return new Promise((resolve) => {
    const back = document.createElement('div');
    back.className = 'modal-back';
    back.innerHTML = `<div class="modal" role="dialog" aria-modal="true"><h2 class="serif">${esc(title)}</h2><p>${esc(body)}</p><div class="row-actions"><button class="btn btn-line" type="button" data-no>Cancel</button><button class="btn ${danger ? 'btn-danger' : 'btn-primary'}" type="button" data-yes>${esc(confirmLabel)}</button></div></div>`;
    let resolved = false;
    const done = (value) => {
      if (resolved) return;
      resolved = true;
      back.classList.remove('is-open');
      back.classList.add('is-closing');
      setTimeout(() => { back.remove(); resolve(value); }, 220);
    };
    back.querySelector('[data-no]').onclick = () => done(false);
    back.querySelector('[data-yes]').onclick = () => done(true);
    back.addEventListener('click', (event) => { if (event.target === back) done(false); });
    document.body.appendChild(back);
    requestAnimationFrame(() => requestAnimationFrame(() => back.classList.add('is-open')));
  });
}

export function pager(result, onPage) {
  const pages = Math.max(1, Math.ceil(result.total / result.pageSize));
  return `<div class="pager"><span>${result.total} records</span><span class="row-actions"><button class="btn btn-line btn-sm" type="button" data-page="${result.page - 1}" ${result.page <= 1 ? 'disabled' : ''}>Previous</button><span>${result.page} / ${pages}</span><button class="btn btn-line btn-sm" type="button" data-page="${result.page + 1}" ${result.page >= pages ? 'disabled' : ''}>Next</button></span></div>`;
}

export function bindPager(root, handler) {
  root.querySelectorAll('[data-page]').forEach((button) => {
    button.onclick = () => handler(Number(button.dataset.page));
  });
}

export { toast, esc };
