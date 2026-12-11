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

let cachedMetaPromise = null;
export function getSiteMeta() {
  if (!cachedMetaPromise) {
    cachedMetaPromise = api('/api/public/meta').catch(() => null);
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
          <span class="brand-svg">${brandLogoSvg(38)}</span>
          <span>Manrealestate<small>and Logistics LLC</small></span>
        </a>
        <nav class="nav-links" id="nav-links">
          ${links.map(([href, label, key, id]) => `<a href="${href}" data-i18n="${key}" ${page === id ? 'aria-current="page"' : ''}>${label}</a>`).join('')}
        </nav>
        <div class="header-actions">
          ${flagPickerHtml('header', true, false)}
          <button class="theme-icon" id="theme-btn" type="button" title="${dark ? 'Switch to light mode' : 'Switch to dark mode'}" aria-label="${dark ? 'Switch to light mode' : 'Switch to dark mode'}">${dark ? sun() : moon()}</button>
          <a class="btn btn-primary btn-sm" href="/apply.html" data-i18n="nav.request">Request Housing</a>
          <button class="menu-btn" id="menu-btn" type="button" aria-label="Menu" data-i18n="nav.menu">Menu</button>
        </div>
      </div>`;

    header.querySelector('#menu-btn').onclick = () => header.querySelector('#nav-links').classList.toggle('open');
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
    footer.className = 'site-footer';
    footer.innerHTML = `
      <div class="container">
        <div class="footer-grid">
          <div class="footer-col">
            <a class="brand" href="/" style="margin-bottom:14px">
              <span class="brand-svg">${brandLogoSvg(36)}</span>
              <span>Manrealestate<small>and Logistics LLC</small></span>
            </a>
            <p class="hint" style="max-width:380px;margin-bottom:10px">Bridging dependable furnished housing and responsive business logistics across the United States.</p>
            <p class="hint" id="foot-address">5334 Maywood Dr, Whitestown, Indiana 46075</p>
            <p style="margin-top:8px;font-weight:700"><a id="foot-phone" href="tel:+14844065788" style="color:var(--brand);display:inline">+1 (484) 406-5788</a></p>
            <p style="margin-top:4px;font-size:13.5px"><a id="foot-email" href="mailto:manrealestate@manrealestateandlogisticsllc.com" style="color:var(--ink-soft);display:inline;word-break:break-all">manrealestate@manrealestateandlogisticsllc.com</a></p>
            <div id="foot-social" style="margin-top:14px"></div>
          </div>
          <div class="footer-col">
            <h4 data-i18n="foot.services">Services</h4>
            <a href="/properties.html" data-i18n="nav.properties">Properties</a>
            <a href="/apply.html" data-i18n="nav.request">Request Housing</a>
            <a href="/transport.html" data-i18n="nav.logistics">Logistics</a>
            <a href="/inclusive.html" data-i18n="nav.housing">Housing</a>
          </div>
          <div class="footer-col">
            <h4 data-i18n="foot.company">Company</h4>
            <a href="/about.html" data-i18n="nav.about">About</a>
            <a href="/faq.html">FAQ</a>
            <a href="/contact.html" data-i18n="nav.contact">Contact</a>
          </div>
          <div class="footer-col">
            <h4>Direct Line</h4>
            <a id="foot-call" href="tel:+14844065788">Call +1 (484) 406-5788</a>
            <a id="foot-sms" href="sms:+14844065788">Text / SMS</a>
            <a id="foot-wa" href="https://wa.me/14844065788" target="_blank" rel="noreferrer">WhatsApp Dispatch</a>
          </div>
        </div>
        <div class="footer-bottom">
          <p id="foot-note" data-i18n="foot.note">Manrealestate and Logistics LLC · 5334 Maywood Dr, Whitestown, Indiana 46075 · Nationwide Furnished Housing &amp; Expedited Business Logistics.</p>
          ${flagPickerHtml('footer', false, true)}
        </div>
      </div>`;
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
  if (cms.announcementEnabled && cms.announcementText && !existingBar) {
    const bar = document.createElement('div');
    bar.id = 'cms-announcement';
    bar.className = 'announcement-bar';
    bar.innerHTML = `<span>${esc(cms.announcementText)}</span> <a href="tel:+${d}">${esc(phone)}</a>`;
    document.body.prepend(bar);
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
