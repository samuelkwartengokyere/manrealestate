import { api } from './api.js';
import { brandLogoSvg } from './brand.js';
import { esc } from './format.js';
import { applyI18n, currentLanguageMeta, lang, LANGUAGES, setLang } from './i18n.js';
import { renderSocialIcons } from './social.js';

function sun() {
  return '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2"/><path d="M12 20v2"/><path d="m4.93 4.93 1.41 1.41"/><path d="m17.66 17.66 1.41 1.41"/><path d="M2 12h2"/><path d="M20 12h2"/><path d="m6.34 17.66-1.41 1.41"/><path d="m19.07 4.93-1.41 1.41"/></svg>';
}
function moon() {
  return '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/></svg>';
}
function chevronDown() {
  return '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>';
}

const links = [
  ['/', 'Home', 'nav.home', 'home'],
  ['/properties.html', 'Properties', 'nav.properties', 'catalog'],
  ['/inclusive.html', 'Housing', 'nav.housing', 'inclusive'],
  ['/transport.html', 'Logistics', 'nav.logistics', 'transport'],
  ['/about.html', 'About', 'nav.about', 'about'],
  ['/contact.html', 'Contact', 'nav.contact', 'contact']
];

function flagPickerHtml(id, compact = false, dropUp = false) {
  const cur = currentLanguageMeta();
  return `<div class="lang-picker ${dropUp ? 'drop-up' : ''}" data-lang-picker="${id}">
    <button type="button" class="lang-trigger" aria-haspopup="menu" aria-expanded="false" aria-label="Choose language">
      <span data-lang-current data-compact="${compact ? '1' : '0'}"><span class="flag-ico">${cur.flag}</span><span>${compact ? cur.short : cur.label}</span></span>
      ${chevronDown()}
    </button>
    <div class="lang-menu" role="menu" hidden>
      ${LANGUAGES.map((l) => `
        <button type="button" role="menuitem" class="lang-option ${l.code === cur.code ? 'active' : ''}" data-lang-opt="${l.code}">
          <span class="flag-ico">${l.flag}</span>
          <span>${l.label}</span>
          <small>${l.short}</small>
        </button>`).join('')}
    </div>
  </div>`;
}

function digits(phone) {
  return String(phone || '').replace(/[^\d]/g, '');
}

function menuIcon() {
  return '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M4 7h16"/><path d="M4 12h16"/><path d="M4 17h16"/></svg>';
}
function pinIcon() {
  return '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="3"/></svg>';
}
function phoneIcon() {
  return '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"/></svg>';
}
function mailIcon() {
  return '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect width="20" height="16" x="2" y="4" rx="2"/><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/></svg>';
}

let cachedMetaPromise = null;
let knownLiveVersion = null;
let liveSyncStarted = false;
const META_CACHE_KEY = 'mrl_site_meta_v1';

export function getSiteMeta({ fresh = false } = {}) {
  if (fresh || !cachedMetaPromise) {
    let stale = null;
    if (!fresh) {
      try {
        const raw = sessionStorage.getItem(META_CACHE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed && parsed.data) stale = parsed.data;
        }
      } catch { /* ignore storage errors */ }
    }

    const networkPromise = api('/api/public/meta')
      .then((data) => {
        if (data?.liveVersion) knownLiveVersion = String(data.liveVersion);
        try { sessionStorage.setItem(META_CACHE_KEY, JSON.stringify({ ts: Date.now(), data })); } catch { /* ignore */ }
        if (stale && JSON.stringify(stale) !== JSON.stringify(data)) {
          applyGlobalCms(document.body.dataset.page, data);
          window.dispatchEvent(new CustomEvent('mrl:live-update', { detail: data }));
        }
        return data;
      })
      .catch(() => stale);

    cachedMetaPromise = !fresh && stale ? Promise.resolve(stale) : networkPromise;
  }
  return cachedMetaPromise;
}

export function mountChrome() {
  const page = document.body.dataset.page;
  const header = document.getElementById('site-header');
  const footer = document.getElementById('site-footer');

  if (header) {
    const dark = document.documentElement.dataset.theme === 'dark';
    header.innerHTML = `
      <div class="header-inner">
        <a class="brand" href="/">
          <span class="brand-svg">${brandLogoSvg(36)}</span>
          <span class="brand-text">Manrealestate<small>and Logistics LLC</small></span>
        </a>
        <nav class="nav-links" id="nav-links" aria-label="Primary navigation">
          ${links.map(([href, label, key, id]) => `<a href="${href}" data-i18n="${key}" ${page === id ? 'aria-current="page"' : ''}>${label}</a>`).join('')}
          <div class="nav-mobile-cta">
            <a class="btn btn-primary btn-block" href="/apply.html" data-i18n="nav.request">Request Housing</a>
            <a class="btn btn-emerald btn-block" href="/transport.html" data-i18n="hero.cta.logistics">Request Logistics Quote</a>
          </div>
        </nav>
        <div class="header-actions">
          ${flagPickerHtml('header', true, false)}
          <button class="theme-icon" id="theme-btn" type="button" title="${dark ? 'Switch to light mode' : 'Switch to dark mode'}" aria-label="${dark ? 'Switch to light mode' : 'Switch to dark mode'}">${dark ? sun() : moon()}</button>
          <a class="btn btn-primary btn-sm header-cta-desktop" href="/apply.html" data-i18n="nav.request">Request Housing</a>
          <button class="menu-btn" id="menu-btn" type="button" aria-label="Toggle navigation menu" aria-expanded="false">${menuIcon()}<span class="menu-btn-label" data-i18n="nav.menu">Menu</span></button>
        </div>
      </div>`;

    const menuBtn = header.querySelector('#menu-btn');
    const navLinks = header.querySelector('#nav-links');
    menuBtn.onclick = (e) => {
      e.stopPropagation();
      const open = navLinks.classList.toggle('open');
      menuBtn.setAttribute('aria-expanded', String(open));
    };
    document.addEventListener('click', (e) => {
      if (navLinks.classList.contains('open') && !header.contains(e.target)) {
        navLinks.classList.remove('open');
        menuBtn.setAttribute('aria-expanded', 'false');
      }
    });
    header.querySelector('#theme-btn').onclick = () => {
      const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
      document.documentElement.dataset.theme = next;
      localStorage.setItem('ih-theme', next);
      const button = header.querySelector('#theme-btn');
      button.innerHTML = next === 'dark' ? sun() : moon();
      const label = next === 'dark' ? 'Switch to light mode' : 'Switch to dark mode';
      button.setAttribute('aria-label', label);
      button.setAttribute('title', label);
    };
    document.addEventListener('scroll', () => header.classList.toggle('scrolled', window.scrollY > 8), { passive: true });
  }

  if (footer) {
    const year = new Date().getFullYear();
    footer.className = 'site-footer';
    footer.innerHTML = `
      <div class="footer-accent-line" aria-hidden="true"></div>
      <div class="container">
        <div class="footer-grid">
          <div class="footer-col footer-brand-col">
            <a class="brand footer-brand-link" href="/">
              <span class="brand-svg">${brandLogoSvg(38)}</span>
              <span class="brand-text">Manrealestate<small>and Logistics LLC</small></span>
            </a>
            <p class="footer-tagline">Bridging dependable move-in-ready furnished housing and responsive expedited business logistics across the United States.</p>
            <ul class="footer-contact-list">
              <li>
                <span class="footer-contact-ico">${pinIcon()}</span>
                <span id="foot-address">5334 Maywood Dr, Whitestown, Indiana 46075</span>
              </li>
              <li>
                <span class="footer-contact-ico">${phoneIcon()}</span>
                <a id="foot-phone" href="tel:+14844065788">+1 (484) 406-5788</a>
              </li>
              <li>
                <span class="footer-contact-ico">${mailIcon()}</span>
                <a id="foot-email" href="mailto:manrealestate@manrealestateandlogisticsllc.com">manrealestate@manrealestateandlogisticsllc.com</a>
              </li>
            </ul>
            <div class="footer-social-wrap">
              <span class="footer-social-label">Connect with us</span>
              <div id="foot-social"></div>
            </div>
          </div>

          <div class="footer-col footer-nav-col">
            <h4 data-i18n="foot.services">Services</h4>
            <ul class="footer-links">
              <li><a href="/properties.html" data-i18n="nav.properties">Properties</a></li>
              <li><a href="/apply.html" data-i18n="nav.request">Request Housing</a></li>
              <li><a href="/transport.html" data-i18n="nav.logistics">Logistics</a></li>
              <li><a href="/inclusive.html" data-i18n="nav.housing">Housing</a></li>
            </ul>
          </div>

          <div class="footer-col footer-nav-col">
            <h4 data-i18n="foot.company">Company</h4>
            <ul class="footer-links">
              <li><a href="/about.html" data-i18n="nav.about">About</a></li>
              <li><a href="/faq.html">FAQ</a></li>
              <li><a href="/contact.html" data-i18n="nav.contact">Contact</a></li>
              <li><a href="/properties.html?stepFree=1">Accessible Homes</a></li>
            </ul>
          </div>

          <div class="footer-col">
            <div class="footer-dispatch-card">
              <div class="footer-dispatch-pill"><span class="pulse" aria-hidden="true"></span> Nationwide US Dispatch</div>
              <h4>Direct Coordination Desk</h4>
              <p class="footer-dispatch-desc">Need immediate furnished housing placement or urgent freight pickup? Reach our Whitestown team directly.</p>
              <div class="footer-dispatch-actions">
                <a class="btn btn-primary btn-sm" id="foot-call" href="tel:+14844065788">Call +1 (484) 406-5788</a>
                <div class="footer-dispatch-row">
                  <a class="btn btn-emerald btn-sm" id="foot-sms" href="sms:+14844065788">Text / SMS</a>
                  <a class="btn btn-line btn-sm" id="foot-wa" href="https://wa.me/14844065788" target="_blank" rel="noreferrer">WhatsApp</a>
                </div>
              </div>
            </div>
          </div>
        </div>

        <div class="footer-bottom">
          <div class="footer-bottom-copy">
            <strong>&copy; ${year} Manrealestate and Logistics LLC.</strong>
            <span id="foot-note" data-i18n="foot.note">5334 Maywood Dr, Whitestown, Indiana 46075 · Nationwide Furnished Housing &amp; Expedited Business Logistics.</span>
          </div>
          ${flagPickerHtml('footer', false, true)}
        </div>
      </div>`;

    const footSocialInit = footer.querySelector('#foot-social');
    if (footSocialInit) {
      footSocialInit.innerHTML = renderSocialIcons([
        { url: 'https://www.facebook.com/manrealestateandlogistics' },
        { url: 'https://www.instagram.com/manrealestateandlogistics' },
        { url: 'https://www.linkedin.com/company/manrealestate-and-logistics-llc' },
        { url: 'https://wa.me/14844065788' }
      ], { size: 'sm' });
    }
  }

  // Bind custom flag language pickers
  document.querySelectorAll('[data-lang-picker]').forEach((picker) => {
    const trigger = picker.querySelector('.lang-trigger');
    const menu = picker.querySelector('.lang-menu');
    trigger.onclick = (e) => {
      e.stopPropagation();
      const willOpen = menu.hidden;
      document.querySelectorAll('.lang-menu').forEach((m) => { m.hidden = true; });
      menu.hidden = !willOpen;
      trigger.setAttribute('aria-expanded', String(willOpen));
    };
    picker.querySelectorAll('[data-lang-opt]').forEach((opt) => {
      opt.onclick = () => {
        setLang(opt.dataset.langOpt);
        menu.hidden = true;
        trigger.setAttribute('aria-expanded', 'false');
      };
    });
  });
  document.addEventListener('click', () => {
    document.querySelectorAll('.lang-menu').forEach((m) => { m.hidden = true; });
    document.querySelectorAll('.lang-trigger').forEach((b) => b.setAttribute('aria-expanded', 'false'));
  });

  applyI18n();
  hydrateGlobalCms(page);
  initScrollReveals();
  initLiveSync(page);
}

async function refreshLiveState(page) {
  cachedMetaPromise = null;
  const freshMeta = await getSiteMeta({ fresh: true });
  if (freshMeta) {
    applyGlobalCms(page, freshMeta);
    window.dispatchEvent(new CustomEvent('mrl:live-update', { detail: freshMeta }));
  }
}

function initLiveSync(page) {
  if (liveSyncStarted) return;
  liveSyncStarted = true;

  // 1. Instant cross-tab sync when admin saves changes in another tab
  try {
    if (typeof BroadcastChannel !== 'undefined') {
      const ch = new BroadcastChannel('mrl-live-sync');
      ch.onmessage = () => refreshLiveState(page);
    }
  } catch { /* ignore */ }

  window.addEventListener('storage', (e) => {
    if (e.key === 'mrl_live_sync_ts') refreshLiveState(page);
  });

  // 2. Real-time version check across different devices/browsers
  const checkServerVersion = async () => {
    if (document.visibilityState === 'hidden') return;
    try {
      const res = await api('/api/public/version');
      const nextVer = String(res?.version || '0');
      if (knownLiveVersion === null) {
        knownLiveVersion = nextVer;
      } else if (nextVer !== '0' && nextVer !== knownLiveVersion) {
        knownLiveVersion = nextVer;
        await refreshLiveState(page);
      }
    } catch { /* ignore transient network blips */ }
  };

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') checkServerVersion();
  });
  window.addEventListener('focus', () => checkServerVersion());
  setInterval(checkServerVersion, 10000);
}

function initScrollReveals() {
  const targets = document.querySelectorAll('.pillar-card, .who article, .step, .stat, .cta-band, .detail-block, .form-card, .info-box');
  if (!targets.length || !('IntersectionObserver' in window)) return;
  const io = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (entry.isIntersecting) {
        entry.target.classList.add('in-view');
        io.unobserve(entry.target);
      }
    });
  }, { threshold: 0.08 });
  targets.forEach((el, i) => {
    el.classList.add('reveal');
    el.style.transitionDelay = `${(i % 4) * 55}ms`;
    io.observe(el);
  });
}

async function hydrateGlobalCms(page) {
  const meta = await getSiteMeta();
  if (!meta) return;
  if (meta.liveVersion) knownLiveVersion = String(meta.liveVersion);
  applyGlobalCms(page, meta);
}

function applyGlobalCms(page, meta) {
  if (!meta) return;
  const c = meta.company || {};
  const msg = meta.messaging || {};
  const cms = meta.siteContent || {};
  const phone = c.phone || '+1 (484) 406-5788';
  const smsPhone = msg.smsPhone || phone;
  const d = digits(phone);
  const smsD = digits(smsPhone);
  const smsBody = msg.smsTemplate ? `?body=${encodeURIComponent(msg.smsTemplate)}` : '';
  const waBody = msg.whatsappTemplate ? `?text=${encodeURIComponent(msg.whatsappTemplate)}` : '';

  const existingBar = document.getElementById('cms-announcement');
  if (cms.announcementEnabled && cms.announcementText) {
    const bar = existingBar || document.createElement('div');
    bar.id = 'cms-announcement';
    bar.className = 'announcement-bar';
    bar.innerHTML = `<span>${esc(cms.announcementText)}</span> <a href="tel:+${d}">${esc(phone)}</a>`;
    if (!existingBar) document.body.prepend(bar);
  } else if (existingBar) {
    existingBar.remove();
  }

  const addrEl = document.getElementById('foot-address');
  if (addrEl && c.address) addrEl.textContent = c.address;
  const phoneEl = document.getElementById('foot-phone');
  if (phoneEl) { phoneEl.textContent = phone; phoneEl.href = `tel:+${d}`; }
  const emailEl = document.getElementById('foot-email');
  if (emailEl && c.email) { emailEl.textContent = c.email; emailEl.href = `mailto:${c.email}`; }
  const callEl = document.getElementById('foot-call');
  if (callEl) { callEl.textContent = `Call ${phone}`; callEl.href = `tel:+${d}`; }
  const smsEl = document.getElementById('foot-sms');
  if (smsEl) smsEl.href = `sms:+${smsD}${smsBody}`;
  const waEl = document.getElementById('foot-wa');
  if (waEl) waEl.href = `https://wa.me/${digits(msg.whatsapp || c.whatsapp || phone)}${waBody}`;
  const noteEl = document.getElementById('foot-note');
  if (noteEl && lang() === 'en' && cms.footerNote) noteEl.textContent = cms.footerNote;

  // Render auto-detected Social Media handle icons in Footer & Contact sidebar
  const defaultSocial = [
    { url: 'https://www.facebook.com/manrealestateandlogistics' },
    { url: 'https://www.instagram.com/manrealestateandlogistics' },
    { url: 'https://www.linkedin.com/company/manrealestate-and-logistics-llc' },
  ];
  const socialLinks = Array.isArray(cms.socialLinks) ? cms.socialLinks : defaultSocial;
  const footSocial = document.getElementById('foot-social');
  if (footSocial) {
    footSocial.innerHTML = renderSocialIcons(socialLinks, { size: 'sm' });
  }
  const contactSocial = document.getElementById('contact-social');
  if (contactSocial) {
    contactSocial.innerHTML = renderSocialIcons(socialLinks, { size: 'md', showLabels: true });
    const box = document.getElementById('contact-social-box');
    if (box) box.hidden = !socialLinks.length;
  }

  if (page === 'about') {
    const h1 = document.querySelector('.page-hero-band h1');
    const sub = document.querySelector('.page-hero-band .section-sub');
    if (h1 && cms.aboutHeadline) h1.textContent = cms.aboutHeadline;
    if (sub && cms.aboutSummary) sub.textContent = cms.aboutSummary;
  }

  if (page === 'faq' && Array.isArray(cms.faqs) && cms.faqs.length) {
    const faqWrap = document.querySelector('.faq');
    if (faqWrap) {
      faqWrap.innerHTML = cms.faqs.map((item, i) => `
        <details ${i === 0 ? 'open' : ''}>
          <summary>${esc(item.q)}</summary>
          <p>${esc(item.a)}</p>
        </details>`).join('');
    }
  }
}
