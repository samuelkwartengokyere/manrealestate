import { api } from '../api.js';
import { getSiteMeta } from '../chrome.js';
import { esc, homeCard, optimizeImageUrl } from '../format.js';
import { lang } from '../i18n.js';
import { citiesForState, PRIORITY_US_STATES, US_STATES } from '../us-locations.js';

const DEFAULT_HERO_SLIDES = [
  {
    id: 's1',
    url: 'https://images.unsplash.com/photo-1600585154340-be6161a56a0c?auto=format&fit=crop&w=1280&q=75&fm=webp',
    title: 'Turnkey Furnished Family Homes',
    subtitle: 'Affordable & luxury move-in-ready residences across the United States',
    tag: 'Furnished Housing',
  },
  {
    id: 's2',
    url: 'https://images.unsplash.com/photo-1600596542815-ffad4c1539a9?auto=format&fit=crop&w=1280&q=75&fm=webp',
    title: 'Insurance & Corporate Housing',
    subtitle: 'Rapid placement for displaced families, insurers, and relocating teams',
    tag: 'US Placement',
  },
  {
    id: 's3',
    url: 'https://images.unsplash.com/photo-1586528116311-ad8dd3c8310d?auto=format&fit=crop&w=1280&q=75&fm=webp',
    title: 'Expedited Business Transportation',
    subtitle: 'Dedicated vehicles and drivers ready whenever urgent US freight arises',
    tag: 'Rapid Freight',
  },
  {
    id: 's4',
    url: 'https://images.unsplash.com/photo-1600607687939-ce8a6c25118c?auto=format&fit=crop&w=1280&q=75&fm=webp',
    title: 'Executive Suites & Residences',
    subtitle: 'Curated modern interiors with utilities, Wi-Fi, and direct owner support',
    tag: 'Luxury Living',
  },
];

function digits(phone) {
  return String(phone || '').replace(/[^\d]/g, '');
}

let sliderTimer = null;

function mountHeroSlider(rawSlides) {
  const slides = (Array.isArray(rawSlides) && rawSlides.length ? rawSlides : DEFAULT_HERO_SLIDES)
    .filter((s) => s && s.url);
  const container = document.getElementById('hero-slider');
  const dotsWrap = document.getElementById('slide-dots');
  const tagEl = document.getElementById('slide-tag');
  const titleEl = document.getElementById('slide-title');
  const subEl = document.getElementById('slide-sub');
  const previewPhoto = document.getElementById('cms-hero-photo');
  const pTitle = document.getElementById('preview-slide-title');
  const pSub = document.getElementById('preview-slide-sub');
  const pTag = document.getElementById('preview-slide-tag');
  const prevBtn = document.getElementById('slide-prev');
  const nextBtn = document.getElementById('slide-next');

  if (!container || !slides.length) return;
  let index = 0;

  container.innerHTML = slides.map((s, i) => {
    const bgUrl = optimizeImageUrl(s.url, 1280, 75);
    return i === 0
      ? `<div class="hero-slide active" style="background-image:url('${esc(bgUrl)}')" data-loaded="1"></div>`
      : `<div class="hero-slide" data-bg="${esc(bgUrl)}"></div>`;
  }).join('');

  if (dotsWrap) {
    dotsWrap.innerHTML = slides.map((_, i) => `
      <button type="button" class="slider-dot ${i === 0 ? 'active' : ''}" data-dot="${i}" aria-label="Slide ${i + 1}"></button>
    `).join('');
  }

  const ensureSlideLoaded = (idx) => {
    const el = container.querySelectorAll('.hero-slide')[idx];
    if (el && !el.dataset.loaded && el.dataset.bg) {
      el.style.backgroundImage = `url('${el.dataset.bg.replaceAll("'", '')}')`;
      el.dataset.loaded = '1';
    }
  };

  const go = (next) => {
    index = ((next % slides.length) + slides.length) % slides.length;
    const s = slides[index];
    ensureSlideLoaded(index);
    ensureSlideLoaded((index + 1) % slides.length);
    container.querySelectorAll('.hero-slide').forEach((el, i) => el.classList.toggle('active', i === index));
    dotsWrap?.querySelectorAll('.slider-dot').forEach((el, i) => el.classList.toggle('active', i === index));
    if (tagEl && s.tag) tagEl.textContent = s.tag;
    if (titleEl && s.title) titleEl.textContent = s.title;
    if (subEl && s.subtitle) subEl.textContent = s.subtitle;
    if (previewPhoto && s.url) {
      const cardUrl = optimizeImageUrl(s.url, 860, 75);
      previewPhoto.style.backgroundImage = `url('${cardUrl.replaceAll("'", '')}')`;
    }
    if (pTitle && s.title) pTitle.textContent = s.title;
    if (pSub && s.subtitle) pSub.textContent = s.subtitle;
    if (pTag && s.tag) pTag.textContent = s.tag;
  };

  const resetAuto = () => {
    if (sliderTimer) clearInterval(sliderTimer);
    if (slides.length > 1) {
      sliderTimer = setInterval(() => go(index + 1), 5400);
    }
  };

  dotsWrap?.querySelectorAll('[data-dot]').forEach((btn) => {
    btn.onclick = () => { go(Number(btn.dataset.dot)); resetAuto(); };
  });
  if (prevBtn) prevBtn.onclick = () => { go(index - 1); resetAuto(); };
  if (nextBtn) nextBtn.onclick = () => { go(index + 1); resetAuto(); };

  // Pause auto-slide gently on control hover
  const controls = document.getElementById('slider-controls');
  if (controls) {
    controls.onmouseenter = () => { if (sliderTimer) clearInterval(sliderTimer); };
    controls.onmouseleave = resetAuto;
  }

  go(0);
  resetAuto();
}

function populateUsStateAndCity(stateSelect, citySelect, extraActiveCities = []) {
  if (!stateSelect || !citySelect) return;

  const activeSet = new Set(PRIORITY_US_STATES);
  const restStates = US_STATES.filter((s) => !activeSet.has(s));

  stateSelect.innerHTML = [
    '<option value="">Any US state</option>',
    `<optgroup label="Active Service Hubs">${PRIORITY_US_STATES.map((s) => `<option value="${esc(s)}">${esc(s)}</option>`).join('')}</optgroup>`,
    `<optgroup label="All US States">${restStates.map((s) => `<option value="${esc(s)}">${esc(s)}</option>`).join('')}</optgroup>`,
  ].join('');

  const fillCities = (chosenState) => {
    const prev = citySelect.value;
    const list = citiesForState(chosenState, extraActiveCities);
    citySelect.innerHTML = `<option value="">${chosenState ? `Any city in ${esc(chosenState)}` : 'Any US city'}</option>${list.map((c) => `<option value="${esc(c)}">${esc(c)}</option>`).join('')}`;
    if (prev && list.includes(prev)) citySelect.value = prev;
  };

  fillCities('');
  stateSelect.onchange = () => fillCities(stateSelect.value);
}

export async function init() {
  const stats = document.querySelector('#stats');
  const homes = document.querySelector('#homes');
  const stateSelect = document.querySelector('#search-state');
  const citySelect = document.querySelector('#search-city');

  // Always mount hero slider immediately so it works right away even before API responds
  mountHeroSlider(DEFAULT_HERO_SLIDES);
  populateUsStateAndCity(stateSelect, citySelect);

  const tabs = document.querySelectorAll('[data-preview]');
  tabs.forEach((btn) => {
    btn.onclick = () => {
      const target = btn.dataset.preview;
      tabs.forEach((b) => b.classList.toggle('on', b === btn));
      document.querySelector('#preview-housing').hidden = target !== 'housing';
      document.querySelector('#preview-logistics').hidden = target !== 'logistics';
    };
  });

  let latestMeta = null;
  const loadHomeData = async (metaOverride = null) => {
    try {
      const [numbers, featured, meta] = await Promise.all([
        api('/api/public/stats'),
        api('/api/public/properties?featured=1&pageSize=8'),
        metaOverride ? Promise.resolve(metaOverride) : getSiteMeta()
      ]);

      if (meta) {
        latestMeta = meta;
        applyHomeCms(meta);
        if (Array.isArray(meta.siteContent?.heroSlides) && meta.siteContent.heroSlides.length) {
          mountHeroSlider(meta.siteContent.heroSlides);
        }
      }

      const items = [
        [numbers.homes, 'Available move-in-ready properties'],
        ['US-Wide', 'Housing & expedited freight coverage'],
        [numbers.cities, 'US cities with active listings'],
        ['Direct', 'Dedicated human coordination']
      ];
      stats.innerHTML = items.map(([n, label]) => `<article class="card stat"><b>${n}</b><span>${label}</span></article>`).join('');
      homes.innerHTML = featured.data.map(homeCard).join('') || '<div class="empty card"><h3>No featured properties available</h3><p>Submit a housing request and our team will locate a home for you.</p></div>';
    } catch (error) {
      if (!stats.innerHTML) stats.innerHTML = `<p class="hint">${esc(error.message)}</p>`;
    }
  };

  await loadHomeData();
  window.addEventListener('mrl:lang', () => { if (latestMeta) applyHomeCms(latestMeta); });
  window.addEventListener('mrl:live-update', (e) => loadHomeData(e.detail || null));

  document.querySelector('#search')?.addEventListener('submit', (event) => {
    event.preventDefault();
    const data = new FormData(event.target);
    const params = new URLSearchParams();
    ['state', 'city', 'type', 'max', 'beds'].forEach((key) => { if (data.get(key)) params.set(key, data.get(key)); });
    location.href = `/properties.html?${params}`;
  });
}

function applyHomeCms(meta) {
  const cms = meta.siteContent || {};
  const company = meta.company || {};
  const msg = meta.messaging || {};
  const phone = company.phone || '+1 (484) 406-5788';
  const d = digits(phone);
  const smsD = digits(msg.smsPhone || phone);
  const smsBody = msg.smsTemplate ? `?body=${encodeURIComponent(msg.smsTemplate)}` : '';
  const waBody = msg.whatsappTemplate ? `?text=${encodeURIComponent(msg.whatsappTemplate)}` : '';

  const setLink = (id, text, href) => {
    const el = document.getElementById(id);
    if (!el) return;
    if (text) el.textContent = text;
    if (href) el.href = href;
  };
  setLink('hero-phone', phone, `tel:+${d}`);
  setLink('hero-sms', null, `sms:+${smsD}${smsBody}`);
  setLink('cta-phone', phone, `tel:+${d}`);
  setLink('cta-sms', null, `sms:+${smsD}${smsBody}`);
  setLink('cta-wa', null, `https://wa.me/${digits(msg.whatsapp || company.whatsapp || phone)}${waBody}`);
  setLink('cms-logistics-call', `Call ${phone}`, `tel:+${d}`);
  if (company.address) {
    const hAddr = document.getElementById('hero-address');
    const cAddr = document.getElementById('cta-address');
    if (hAddr) hAddr.textContent = company.address;
    if (cAddr) cAddr.textContent = company.address;
  }

  if (lang() !== 'en') return;
  const setText = (id, val) => {
    const el = document.getElementById(id);
    if (el && val) el.textContent = val;
  };
  setText('cms-hero-badge', cms.heroBadge);
  setText('cms-hero-title-a', cms.heroTitleA);
  setText('cms-hero-title-b', cms.heroTitleB);
  setText('cms-hero-lede', cms.heroLede);
  setText('cms-hero-cta1', cms.heroCtaPrimary);
  setText('cms-hero-cta2', cms.heroCtaSecondary);
  setText('cms-housing-title', cms.housingTitle);
  setText('cms-housing-desc', cms.housingDesc);
  setText('cms-logistics-title', cms.logisticsTitle);
  setText('cms-logistics-desc', cms.logisticsDesc);
  setText('cms-cta-title', cms.ctaTitle);
  setText('cms-cta-sub', cms.ctaSub);

  const hb = document.getElementById('cms-housing-bullets');
  if (hb && Array.isArray(cms.housingBullets) && cms.housingBullets.length) {
    hb.innerHTML = cms.housingBullets.map((b) => `<li>${esc(b)}</li>`).join('');
  }
  const lb = document.getElementById('cms-logistics-bullets');
  if (lb && Array.isArray(cms.logisticsBullets) && cms.logisticsBullets.length) {
    lb.innerHTML = cms.logisticsBullets.map((b) => `<li>${esc(b)}</li>`).join('');
  }
}
