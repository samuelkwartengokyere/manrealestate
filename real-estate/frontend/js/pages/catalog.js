import { api } from '../api.js';
import { esc, homeCard, labelize } from '../format.js';
import { citiesForState, PRIORITY_US_STATES, US_STATES } from '../us-locations.js';

let currentPage = 1;

export async function init() {
  const params = new URLSearchParams(location.search);
  const form = document.querySelector('#filters');
  const sortSelect = document.querySelector('#sort-select');
  const progTabs = document.querySelectorAll('#programme-tabs [data-prog]');

  const stateEl = form.elements.state;
  const cityEl = form.elements.city;

  // Populate US states & US cities only
  const activeSet = new Set(PRIORITY_US_STATES);
  const restStates = US_STATES.filter((s) => !activeSet.has(s));
  if (stateEl) {
    stateEl.innerHTML = [
      '<option value="">Any US state</option>',
      `<optgroup label="Active Service Hubs">${PRIORITY_US_STATES.map((s) => `<option value="${esc(s)}">${esc(s)}</option>`).join('')}</optgroup>`,
      `<optgroup label="All US States">${restStates.map((s) => `<option value="${esc(s)}">${esc(s)}</option>`).join('')}</optgroup>`,
    ].join('');
    if (params.get('state')) stateEl.value = params.get('state');
  }

  const fillUsCities = (chosenState, selectedCity = '') => {
    const list = citiesForState(chosenState);
    cityEl.innerHTML = `<option value="">${chosenState ? `Any city in ${esc(chosenState)}` : 'Any US city'}</option>${list.map((c) => `<option value="${esc(c)}" ${selectedCity === c ? 'selected' : ''}>${esc(c)}</option>`).join('')}`;
  };

  fillUsCities(stateEl?.value || '', params.get('city') || '');

  stateEl?.addEventListener('change', () => {
    fillUsCities(stateEl.value, '');
  });

  ['state', 'city', 'type', 'programme', 'beds', 'max', 'accessibility', 'q', 'nearTransit', 'furnished', 'stepFree', 'sort'].forEach((key) => {
    const el = form.elements[key];
    if (!el || !params.get(key)) return;
    if (el.type === 'checkbox') el.checked = true;
    else el.value = params.get(key);
  });

  if (params.get('sort') && sortSelect) sortSelect.value = params.get('sort');
  syncTabs(progTabs, form.elements.programme.value);

  progTabs.forEach((btn) => {
    btn.onclick = () => {
      form.elements.programme.value = btn.dataset.prog;
      syncTabs(progTabs, btn.dataset.prog);
      currentPage = 1;
      load(form);
    };
  });

  sortSelect?.addEventListener('change', () => {
    form.elements.sort.value = sortSelect.value;
    currentPage = 1;
    load(form);
  });

  form.addEventListener('change', () => {
    currentPage = 1;
    load(form);
  });
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    currentPage = 1;
    load(form);
  });

  document.querySelector('#reset-filters')?.addEventListener('click', () => {
    form.reset();
    form.elements.programme.value = '';
    form.elements.sort.value = 'featured';
    fillUsCities('', '');
    if (sortSelect) sortSelect.value = 'featured';
    syncTabs(progTabs, '');
    currentPage = 1;
    load(form);
  });

  load(form);
  window.addEventListener('mrl:live-update', () => load(form, { silent: true }));
}

function syncTabs(tabs, value) {
  tabs.forEach((btn) => btn.classList.toggle('on', btn.dataset.prog === (value || '')));
}

function renderChips(form) {
  const box = document.querySelector('#active-chips');
  if (!box) return;
  const labels = {
    q: 'Search', state: 'US State', city: 'US City', type: 'Type', programme: 'Category',
    beds: 'Beds+', max: 'Max', accessibility: 'Access',
    furnished: 'Furnished', stepFree: 'Step-free', nearTransit: 'Near transit'
  };
  const data = new FormData(form);
  const chips = [];
  for (const [k, v] of data.entries()) {
    if (!v || k === 'sort') continue;
    const text = ['furnished', 'stepFree', 'nearTransit'].includes(k)
      ? labels[k]
      : `${labels[k] || k}: ${labelize(v)}`;
    chips.push(`<span class="chip">${esc(text)} <button type="button" data-clear="${esc(k)}" aria-label="Remove ${esc(text)}">×</button></span>`);
  }
  box.innerHTML = chips.join('');
  box.querySelectorAll('[data-clear]').forEach((btn) => {
    btn.onclick = () => {
      const key = btn.dataset.clear;
      const el = form.elements[key];
      if (!el) return;
      if (el.type === 'checkbox') el.checked = false;
      else el.value = '';
      if (key === 'state') {
        const list = citiesForState('');
        form.elements.city.innerHTML = `<option value="">Any US city</option>${list.map((c) => `<option value="${esc(c)}">${esc(c)}</option>`).join('')}`;
      }
      if (key === 'programme') syncTabs(document.querySelectorAll('#programme-tabs [data-prog]'), '');
      currentPage = 1;
      load(form);
    };
  });
}

async function load(form, { silent = false } = {}) {
  const data = new FormData(form);
  const params = new URLSearchParams();
  for (const [key, value] of data.entries()) {
    if (value) params.set(key, value);
  }
  params.set('page', String(currentPage));
  params.set('pageSize', '8');
  history.replaceState(null, '', `/properties.html?${params}`);
  renderChips(form);

  const box = document.querySelector('#results');
  const pagerBox = document.querySelector('#pager');
  if (!silent) {
    box.innerHTML = '<div class="skel" style="height:310px"></div>'.repeat(4);
  }

  try {
    const result = await api(`/api/public/properties?${params}`);
    document.querySelector('#count').textContent = `Showing ${result.data.length} of ${result.total} US propert${result.total === 1 ? 'y' : 'ies'}`;
    if (!result.data.length) {
      box.innerHTML = `<div class="empty card" style="grid-column:1 / -1">
        <h3>No US properties match these filters</h3>
        <p class="hint" style="margin:6px 0 18px">Try widening your US state or city filters, or submit a direct housing request and our team will locate a furnished home for you anywhere in the United States.</p>
        <div class="row-actions" style="justify-content:center">
          <a class="btn btn-primary" href="/apply.html">Request Custom Housing</a>
          <a class="btn btn-line" href="tel:+14844065788">Call +1 (484) 406-5788</a>
        </div>
      </div>`;
      pagerBox.innerHTML = '';
      return;
    }
    box.innerHTML = result.data.map(homeCard).join('');

    const pages = Math.max(1, Math.ceil(result.total / result.pageSize));
    if (pages > 1) {
      pagerBox.innerHTML = `<div class="pager">
        <span>Page ${result.page} of ${pages}</span>
        <span class="row-actions">
          <button class="btn btn-line btn-sm" type="button" data-page="${result.page - 1}" ${result.page <= 1 ? 'disabled' : ''}>← Previous</button>
          <button class="btn btn-line btn-sm" type="button" data-page="${result.page + 1}" ${result.page >= pages ? 'disabled' : ''}>Next →</button>
        </span>
      </div>`;
      pagerBox.querySelectorAll('[data-page]').forEach((btn) => {
        btn.onclick = () => {
          currentPage = Number(btn.dataset.page);
          load(form);
          window.scrollTo({ top: 0, behavior: 'smooth' });
        };
      });
    } else {
      pagerBox.innerHTML = '';
    }
  } catch (error) {
    box.innerHTML = `<div class="empty card" style="grid-column:1 / -1"><p>${esc(error.message)}</p></div>`;
  }
}
