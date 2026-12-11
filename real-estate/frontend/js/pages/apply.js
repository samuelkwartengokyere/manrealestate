import { api, toast } from '../api.js';
import { getSiteMeta } from '../chrome.js';
import { esc } from '../format.js';
import { citiesForState, PRIORITY_US_STATES, US_ALL_CITIES, US_CITIES_BY_STATE, US_STATES } from '../us-locations.js';

const steps = ['1. Who & Urgency', '2. Contact Info', '3. Housing Needs'];

function debounce(fn, ms = 260) {
  let timer = null;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), ms);
  };
}

function renderMenu(menu, items, onPick) {
  if (!menu) return;
  if (!items.length) {
    menu.hidden = true;
    menu.innerHTML = '';
    return;
  }
  menu.innerHTML = items.map((item, i) => `
    <button type="button" class="place-opt" data-idx="${i}">
      <strong>${esc(item.label)}</strong>
      ${item.sub ? `<small>${esc(item.sub)}</small>` : ''}
    </button>
  `).join('');
  menu.hidden = false;
  menu.querySelectorAll('.place-opt').forEach((btn) => {
    btn.onmousedown = (e) => {
      e.preventDefault();
      const picked = items[Number(btn.dataset.idx)];
      if (picked) onPick(picked);
      menu.hidden = true;
    };
  });
}

export async function init() {
  const meta = (await getSiteMeta()) || { countries: [] };
  const query = new URLSearchParams(location.search);
  const form = document.querySelector('#apply');
  const wrap = document.querySelector('#apply-wrap');
  let step = 0;

  const detectedGeo = { label: '', city: '', state: '', lat: null, lng: null, source: '' };

  const branches = meta.countries.flatMap((c) => c.branches.map((b) => ({ ...b, country: c.name })));
  form.branchId.innerHTML = branches.map((b) => `<option value="${b.id}" ${b.name === 'Whitestown' ? 'selected' : ''}>${esc(b.city)}, ${esc(b.country)}</option>`).join('');

  if (query.get('city')) form.preferredCity.value = query.get('city');
  if (query.get('state') && form.preferredState) form.preferredState.value = query.get('state');
  if (query.get('budget')) form.budget.value = query.get('budget');
  if (query.get('beds')) form.bedrooms.value = query.get('beds');
  if (query.get('type')) form.preferredType.value = query.get('type');
  if (query.get('property')) form.propertyId.value = query.get('property');
  if (query.get('category')) form.category.value = query.get('category');

  const locInput = document.querySelector('#current-location-input');
  const locMenu = document.querySelector('#current-location-menu');
  const locStatus = document.querySelector('#location-status');
  const detectBtn = document.querySelector('#detect-location-btn');
  const stateInput = document.querySelector('#preferred-state-input');
  const stateMenu = document.querySelector('#preferred-state-menu');
  const cityInput = document.querySelector('#preferred-city-input');
  const cityMenu = document.querySelector('#preferred-city-menu');
  const quickChips = document.querySelector('#place-quick-chips');

  const paintQuickChips = () => {
    if (!quickChips) return;
    const activeState = US_STATES.find((s) => s.toLowerCase() === (stateInput?.value || '').trim().toLowerCase())
      || (US_STATES.includes(detectedGeo.state) ? detectedGeo.state : '');
    const chips = [];
    if (detectedGeo.city && detectedGeo.state) {
      chips.push({ label: `Near me: ${detectedGeo.city}, ${detectedGeo.state}`, city: detectedGeo.city, state: detectedGeo.state, highlight: true });
    } else if (detectedGeo.label) {
      chips.push({ label: `Near me: ${detectedGeo.label}`, city: detectedGeo.label, state: detectedGeo.state || '', highlight: true });
    }
    const localCities = activeState
      ? (US_CITIES_BY_STATE[activeState] || []).slice(0, 6).map((c) => ({ label: `${c}, ${activeState}`, city: c, state: activeState }))
      : [
        { label: 'Whitestown, Indiana', city: 'Whitestown', state: 'Indiana' },
        { label: 'Indianapolis, Indiana', city: 'Indianapolis', state: 'Indiana' },
        { label: 'Columbus, Ohio', city: 'Columbus', state: 'Ohio' },
        { label: 'Chicago, Illinois', city: 'Chicago', state: 'Illinois' },
        { label: 'Dallas, Texas', city: 'Dallas', state: 'Texas' },
        { label: 'Atlanta, Georgia', city: 'Atlanta', state: 'Georgia' }
      ];
    const seen = new Set(chips.map((c) => c.label.toLowerCase()));
    localCities.forEach((c) => {
      if (!seen.has(c.label.toLowerCase())) {
        seen.add(c.label.toLowerCase());
        chips.push(c);
      }
    });

    quickChips.innerHTML = `
      <span class="hint" style="font-weight:600;margin-right:4px">Suggested places:</span>
      ${chips.map((c, i) => `<button type="button" class="place-chip ${c.highlight ? 'primary' : ''}" data-chip="${i}">${esc(c.label)}</button>`).join('')}
    `;
    quickChips.querySelectorAll('[data-chip]').forEach((btn) => {
      btn.onclick = () => {
        const picked = chips[Number(btn.dataset.chip)];
        if (!picked) return;
        if (stateInput && picked.state) stateInput.value = picked.state;
        if (cityInput) cityInput.value = picked.state && !picked.city.includes(picked.state) ? `${picked.city}, ${picked.state}` : picked.city;
        paintQuickChips();
      };
    });
  };

  const applyDetectedGeo = (geo, { overwriteField = false } = {}) => {
    if (!geo || !geo.label) return;
    Object.assign(detectedGeo, geo);
    if (locInput && (overwriteField || !locInput.value.trim())) {
      locInput.value = geo.label;
    }
    if (stateInput && !stateInput.value.trim() && geo.state && US_STATES.includes(geo.state)) {
      stateInput.value = geo.state;
    }
    if (locStatus) {
      locStatus.textContent = geo.source === 'gps'
        ? `Exact location detected via device GPS: ${geo.label}`
        : `Location detected automatically: ${geo.label} (tap Detect for exact street GPS or edit manually).`;
    }
    paintQuickChips();
  };

  // Fetch IP/network location quietly on load (works on every device without permission popups)
  const fetchNetworkGeo = async ({ overwriteField = false } = {}) => {
    try {
      const geo = await api('/api/public/geo/ip');
      if (geo && geo.ok && geo.label) {
        applyDetectedGeo(geo, { overwriteField });
        return true;
      }
    } catch { /* ignore */ }
    return false;
  };

  // High-accuracy GPS detection (phones, tablets, laptops) with automatic IP fallback
  const detectExactLocation = async ({ userTriggered = false } = {}) => {
    if (detectBtn) {
      detectBtn.disabled = true;
      detectBtn.querySelector('span').textContent = 'Detecting…';
    }
    if (locStatus && userTriggered) locStatus.textContent = 'Requesting exact location from your device…';

    const finish = () => {
      if (detectBtn) {
        detectBtn.disabled = false;
        detectBtn.querySelector('span').textContent = 'Detect My Exact Location';
      }
    };

    if ('geolocation' in navigator) {
      navigator.geolocation.getCurrentPosition(
        async (pos) => {
          try {
            const { latitude, longitude } = pos.coords;
            const geo = await api(`/api/public/geo/reverse?lat=${encodeURIComponent(latitude)}&lon=${encodeURIComponent(longitude)}`);
            if (geo && geo.label) {
              applyDetectedGeo(geo, { overwriteField: true });
              if (userTriggered) toast('Exact current location detected!');
            } else {
              await fetchNetworkGeo({ overwriteField: true });
            }
          } catch {
            await fetchNetworkGeo({ overwriteField: true });
          } finally {
            finish();
          }
        },
        async () => {
          const ok = await fetchNetworkGeo({ overwriteField: userTriggered });
          if (userTriggered) {
            if (ok) {
              toast('Using network location (device GPS permission was not granted). You can edit it anytime.');
            } else if (locStatus) {
              locStatus.textContent = 'Could not access GPS — please type your current city or address manually.';
            }
          }
          finish();
        },
        { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 }
      );
    } else {
      await fetchNetworkGeo({ overwriteField: userTriggered });
      finish();
    }
  };

  if (detectBtn) {
    detectBtn.onclick = () => detectExactLocation({ userTriggered: true });
  }

  // Kick off instant background network detection right away so Step 2 & Step 3 suggestions are ready immediately
  fetchNetworkGeo({ overwriteField: false });
  paintQuickChips();

  // Smart autocomplete for Current Location
  const fetchRemotePlaces = debounce(async (queryText, menuEl, onPick) => {
    if (queryText.length < 2) return;
    try {
      const qs = new URLSearchParams({ q: queryText });
      if (detectedGeo.lat != null && detectedGeo.lng != null) {
        qs.set('lat', String(detectedGeo.lat));
        qs.set('lon', String(detectedGeo.lng));
      }
      const res = await api(`/api/public/geo/suggest?${qs}`);
      if (Array.isArray(res?.suggestions) && res.suggestions.length) {
        const items = res.suggestions.map((s) => ({
          label: s.label,
          sub: s.state ? `United States · ${s.state}` : 'United States',
          city: s.city,
          state: s.state
        }));
        renderMenu(menuEl, items, onPick);
      }
    } catch { /* keep local suggestions */ }
  }, 260);

  const localPlaceMatches = (q, preferredState = '') => {
    const term = q.trim().toLowerCase();
    const out = [];
    if (preferredState && US_CITIES_BY_STATE[preferredState]) {
      for (const c of US_CITIES_BY_STATE[preferredState]) {
        const full = `${c}, ${preferredState}`;
        if (!term || full.toLowerCase().includes(term)) {
          out.push({ label: full, sub: preferredState, city: c, state: preferredState });
        }
      }
    }
    if (!term && detectedGeo.city && detectedGeo.state) {
      out.unshift({ label: `${detectedGeo.city}, ${detectedGeo.state}`, sub: 'Near your current location', city: detectedGeo.city, state: detectedGeo.state });
    }
    for (const [st, cities] of Object.entries(US_CITIES_BY_STATE)) {
      if (st === preferredState) continue;
      for (const c of cities) {
        const full = `${c}, ${st}`;
        if (term && full.toLowerCase().includes(term)) {
          out.push({ label: full, sub: st, city: c, state: st });
          if (out.length >= 8) break;
        }
      }
      if (out.length >= 8) break;
    }
    const seen = new Set();
    return out.filter((item) => {
      const k = item.label.toLowerCase();
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    }).slice(0, 7);
  };

  if (locInput) {
    const showLocSuggestions = () => {
      const q = locInput.value.trim();
      const local = localPlaceMatches(q, detectedGeo.state);
      renderMenu(locMenu, local, (picked) => {
        locInput.value = picked.label;
      });
      if (q.length >= 2) {
        fetchRemotePlaces(q, locMenu, (picked) => {
          locInput.value = picked.label;
        });
      }
    };
    locInput.addEventListener('input', showLocSuggestions);
    locInput.addEventListener('focus', showLocSuggestions);
    locInput.addEventListener('blur', () => setTimeout(() => { if (locMenu) locMenu.hidden = true; }, 160));
  }

  // Smart autocomplete for Preferred State
  if (stateInput) {
    const showStates = () => {
      const q = stateInput.value.trim().toLowerCase();
      const ordered = [
        ...(detectedGeo.state && US_STATES.includes(detectedGeo.state) ? [detectedGeo.state] : []),
        ...PRIORITY_US_STATES,
        ...US_STATES
      ];
      const unique = Array.from(new Set(ordered));
      const matched = unique
        .filter((s) => !q || s.toLowerCase().includes(q))
        .slice(0, 8)
        .map((s) => ({
          label: s,
          sub: s === detectedGeo.state ? 'Your current state' : (PRIORITY_US_STATES.includes(s) ? 'Active service hub' : 'United States')
        }));
      renderMenu(stateMenu, matched, (picked) => {
        stateInput.value = picked.label;
        paintQuickChips();
        if (cityInput && !cityInput.value.trim()) cityInput.focus();
      });
    };
    stateInput.addEventListener('input', () => { showStates(); paintQuickChips(); });
    stateInput.addEventListener('focus', showStates);
    stateInput.addEventListener('blur', () => setTimeout(() => { if (stateMenu) stateMenu.hidden = true; }, 160));
  }

  // Smart autocomplete for Preferred City / Area
  if (cityInput) {
    const showCities = () => {
      const q = cityInput.value.trim();
      const matchedState = US_STATES.find((s) => s.toLowerCase() === (stateInput?.value || '').trim().toLowerCase())
        || (US_STATES.includes(detectedGeo.state) ? detectedGeo.state : '');
      const local = localPlaceMatches(q, matchedState);
      const onPick = (picked) => {
        cityInput.value = picked.label;
        if (stateInput && picked.state) stateInput.value = picked.state;
        paintQuickChips();
      };
      renderMenu(cityMenu, local, onPick);
      if (q.length >= 2) {
        const searchQ = matchedState && !q.toLowerCase().includes(matchedState.toLowerCase()) ? `${q}, ${matchedState}` : q;
        fetchRemotePlaces(searchQ, cityMenu, onPick);
      }
    };
    cityInput.addEventListener('input', showCities);
    cityInput.addEventListener('focus', showCities);
    cityInput.addEventListener('blur', () => setTimeout(() => { if (cityMenu) cityMenu.hidden = true; }, 160));
  }

  const paint = () => {
    document.querySelector('#steps').innerHTML = steps.map((name, i) => `
      <button type="button" class="${i === step ? 'on' : ''} ${i < step ? 'done' : ''}" data-jump="${i}">${name}</button>
    `).join('');
    document.querySelectorAll('#steps [data-jump]').forEach((btn) => {
      btn.onclick = () => {
        const target = Number(btn.dataset.jump);
        if (target < step) { step = target; paint(); }
      };
    });
    [...form.querySelectorAll('[data-step]')].forEach((el) => { el.hidden = Number(el.dataset.step) !== step; });
    document.querySelector('#back').hidden = step === 0;
    document.querySelector('#next').textContent = step === steps.length - 1 ? 'Submit Housing Request' : 'Continue →';
    if (step === 2) paintQuickChips();
  };

  form.querySelector('#back').onclick = () => {
    step = Math.max(0, step - 1);
    paint();
  };

  form.onsubmit = async (event) => {
    event.preventDefault();
    const currentFields = [...form.querySelectorAll(`[data-step="${step}"] input, [data-step="${step}"] select, [data-step="${step}"] textarea`)];
    const invalid = currentFields.find((el) => !el.checkValidity());
    if (invalid) {
      invalid.reportValidity();
      return;
    }
    if (step < steps.length - 1) {
      step += 1;
      paint();
      window.scrollTo({ top: 140, behavior: 'smooth' });
      return;
    }

    if (!form.consent.checked) {
      toast('Please check the consent box so our team can contact you.');
      return;
    }

    const fd = new FormData(form);
    const body = Object.fromEntries(fd);
    if (body.preferredState && body.preferredCity && !body.preferredCity.toLowerCase().includes(body.preferredState.toLowerCase())) {
      body.preferredCity = `${body.preferredCity.trim()}, ${body.preferredState.trim()}`;
    }
    body.preferences = fd.getAll('pref');
    body.needsTransport = form.needsTransport.checked;
    body.consent = form.consent.checked;
    body.clientType = body.category;

    const btn = document.querySelector('#next');
    btn.disabled = true;
    try {
      const result = await api('/api/public/applications', { method: 'POST', body });
      toast(`Request ${result.reference} received!`);
      wrap.innerHTML = `
        <div class="card form-card">
          <div class="confirm-box">
            <h3>Housing Request Received</h3>
            <div class="ref-pill">Reference: ${esc(result.reference)}</div>
            <p>${esc(result.message)}</p>
            <p class="hint"><strong>Summary:</strong> ${esc(body.fullName)} · ${esc(body.preferredCity)} · ${esc(body.bedrooms)} bed(s) · Budget $${esc(body.budget)}/mo</p>
            <div class="row-actions" style="margin-top:8px">
              <a class="btn btn-primary" href="/properties.html">Browse Properties</a>
              <a class="btn btn-emerald" href="tel:+14844065788">Call +1 (484) 406-5788</a>
              <a class="btn btn-line" href="/apply.html">Submit Another Request</a>
            </div>
          </div>
        </div>`;
      window.scrollTo({ top: 120, behavior: 'smooth' });
    } catch (error) {
      btn.disabled = false;
      toast(error.message);
    }
  };

  paint();
}
