import { api, toast } from '../api.js';
import { brandLogoSvg } from '../brand.js';
import { esc, when } from '../format.js';
import { clearCharts, paintIcons } from './ui.js';
import * as views from './views.js';

const NAV = [
  ['Operations', [
    ['overview', 'Admin Overview', 'layout-dashboard'],
    ['applications', 'Housing Requests', 'files'],
    ['transport', 'Transport & Tracking', 'truck'],
    ['enquiries', 'Enquiries & Messages', 'message-square'],
    ['cases', 'Displaced Cases', 'life-buoy']
  ]],
  ['Portfolio & Website', [
    ['properties', 'Properties', 'building-2'],
    ['owners', 'Property Owners', 'briefcase'],
    ['website', 'Website CMS & Slider', 'globe']
  ]],
  ['System & Config', [
    ['settings', 'Configurations', 'sliders-horizontal'],
    ['notifications', 'Notifications', 'bell'],
    ['audit', 'Audit Log', 'shield'],
    ['profile', 'Admin Profile', 'user-round']
  ]]
];

const app = document.querySelector('#app');
let user = null;
let lastNotifId = 0;
let notifPollTimer = null;

function can(perm) {
  return user?.role === 'super_admin' || user?.permissions?.includes(perm);
}

function initials(name) {
  return (name || 'SA').split(' ').filter(Boolean).slice(0, 2).map((p) => p[0]).join('').toUpperCase();
}

function effectiveAvatar(u) {
  return u?.avatarUrl || localStorage.getItem('mrl-admin-avatar') || '';
}

function avatarInner(u) {
  const src = effectiveAvatar(u);
  if (src) return `<img src="${esc(src)}" alt="${esc(u?.fullName || 'Admin')}">`;
  return esc(initials(u?.fullName));
}

function sunSvg() {
  return '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2"/><path d="M12 20v2"/><path d="m4.93 4.93 1.41 1.41"/><path d="m17.66 17.66 1.41 1.41"/><path d="M2 12h2"/><path d="M20 12h2"/><path d="m6.34 17.66-1.41 1.41"/><path d="m19.07 4.93-1.41 1.41"/></svg>';
}
function moonSvg() {
  return '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/></svg>';
}

function syncProfileAvatars() {
  const sm = document.querySelector('#top-avatar-sm');
  const dropAv = document.querySelector('#drop-avatar');
  const dropName = document.querySelector('#drop-name');
  if (sm) sm.innerHTML = avatarInner(user);
  if (dropAv) dropAv.innerHTML = avatarInner(user);
  if (dropName) dropName.textContent = user.fullName;
}

function updateUnreadBadge(count) {
  const bell = document.querySelector('#bell');
  if (!bell) return;
  let b = document.querySelector('#notif-badge');
  if (count > 0) {
    if (!b) {
      b = document.createElement('span');
      b.className = 'notif-badge';
      b.id = 'notif-badge';
      bell.appendChild(b);
    }
    b.textContent = count > 99 ? '99+' : String(count);
  } else if (b) {
    b.remove();
  }
}

async function renderNotifDropdown() {
  const list = document.querySelector('#notif-drop-list');
  const countEl = document.querySelector('#notif-drop-count');
  if (!list) return;
  list.innerHTML = '<div style="padding:18px;text-align:center" class="hint">Loading notifications…</div>';
  try {
    const data = await api('/api/notifications');
    const items = (data.data || []).slice(0, 8);
    updateUnreadBadge(data.unread || 0);
    if (countEl) countEl.textContent = `${data.unread || 0} unread`;
    if (items[0]?.id && items[0].id > lastNotifId) lastNotifId = items[0].id;
    list.innerHTML = items.map((n) => `
      <a class="notif-drop-item ${n.read ? '' : 'unread'}" href="#/notifications/${n.id}" data-notif-id="${n.id}">
        <span class="notif-dot"></span>
        <div style="min-width:0;flex:1">
          <strong>${esc(n.title)}</strong>
          <small>${esc(n.body)}</small>
          <small style="opacity:.75;margin-top:3px">${when(n.createdAt)}</small>
        </div>
      </a>`).join('') || '<div style="padding:22px;text-align:center" class="hint">All caught up — no notifications yet.</div>';
  } catch {
    list.innerHTML = '<div style="padding:18px;text-align:center" class="hint">Could not load notifications.</div>';
  }
}

function startNotificationPolling() {
  if (notifPollTimer) clearInterval(notifPollTimer);
  const poll = async (silentInit = false) => {
    try {
      const data = await api('/api/notifications');
      const items = data.data || [];
      updateUnreadBadge(data.unread || 0);
      const newest = items[0];
      if (!newest) return;
      if (silentInit || lastNotifId === 0) {
        lastNotifId = newest.id;
        return;
      }
      if (newest.id > lastNotifId) {
        const fresh = items.filter((n) => n.id > lastNotifId && !n.read);
        lastNotifId = newest.id;
        if (fresh.length) {
          toast(`New alert: ${fresh[0].title}`);
          const drop = document.querySelector('#notif-drop');
          if (drop && !drop.hidden) renderNotifDropdown();
        }
      }
    } catch { /* ignore transient poll errors */ }
  };
  poll(true);
  notifPollTimer = setInterval(() => poll(false), 12000);
}

function shell() {
  const dark = document.documentElement.dataset.theme === 'dark';
  const groups = NAV.map(([group, items]) => `
    <div>
      <div class="nav-group">${group}</div>
      ${items.map(([id, label, icon]) => `<a class="side-link" href="#/${id}" data-nav="${id}"><i data-lucide="${icon}"></i><span>${label}</span></a>`).join('')}
    </div>`).join('');

  app.innerHTML = `
    <div class="shell ${localStorage.getItem('ih-collapsed') === '1' ? 'collapsed' : ''}" id="shell">
      <aside class="sidebar" id="sidebar">
        <div class="side-brand-row">
          <a class="side-brand" href="#/overview">
            <span style="display:inline-flex;flex-shrink:0">${brandLogoSvg(36)}</span>
            <div>
              <strong>Manrealestate</strong>
              <small>System Admin</small>
            </div>
          </a>
          <button class="side-toggle-btn" id="side-toggle" type="button" title="Collapse / expand sidebar" aria-label="Collapse or expand sidebar">
            <i data-lucide="chevrons-left" style="width:17px;height:17px"></i>
          </button>
        </div>

        <div class="side-scroll">${groups}</div>

        <div class="side-footer-pill">
          <strong>Whitestown, IN HQ</strong>
          <span>+1 (484) 406-5788</span>
        </div>
      </aside>

      <div class="scrim" id="scrim"></div>

      <section class="main" id="main-scroll">
        <header class="topbar">
          <div class="topbar-left">
            <button class="top-icon-btn menu-toggle-btn" id="mobile-open" type="button" title="Toggle sidebar menu" aria-label="Toggle sidebar menu">
              <i data-lucide="menu" style="width:18px;height:18px"></i>
            </button>
            <div class="searchbox">
              <span class="search-ico" aria-hidden="true"><i data-lucide="search" style="width:16px;height:16px"></i></span>
              <input id="global-search" type="search" placeholder="Search properties, housing requests, shipments, enquiries…" aria-label="Search">
              <button class="search-clear" id="search-clear" type="button" aria-label="Clear search" hidden>×</button>
              <kbd>⌘K</kbd>
              <div id="search-results"></div>
            </div>
          </div>

          <div class="topbar-right">
            <a class="top-icon-btn" href="/" target="_blank" rel="noreferrer" title="Open public website" aria-label="Open public website">
              <i data-lucide="external-link" style="width:17px;height:17px"></i>
            </a>
            <button class="top-icon-btn theme-btn" id="theme" type="button" title="${dark ? 'Switch to light mode' : 'Switch to dark mode'}" aria-label="${dark ? 'Switch to light mode' : 'Switch to dark mode'}">
              ${dark ? sunSvg() : moonSvg()}
            </button>

            <div class="notif-menu-wrap" id="notif-wrap">
              <button class="top-icon-btn" id="bell" type="button" title="Notifications" aria-label="Notifications" aria-haspopup="menu" aria-expanded="false">
                <i data-lucide="bell" style="width:18px;height:18px"></i>
                ${user.unread > 0 ? `<span class="notif-badge" id="notif-badge">${user.unread > 99 ? '99+' : user.unread}</span>` : ''}
              </button>
              <div class="notif-dropdown" id="notif-drop" role="menu" hidden>
                <div class="notif-drop-head">
                  <div>
                    <strong>Dashboard Notifications</strong>
                    <div class="hint" id="notif-drop-count" style="font-size:11.5px">${user.unread || 0} unread</div>
                  </div>
                  <button class="btn btn-quiet btn-sm" id="notif-mark-all" type="button">Mark all read</button>
                </div>
                <div class="notif-drop-list" id="notif-drop-list"></div>
                <div class="notif-drop-foot">
                  <span class="hint">Live alerts active</span>
                  <a href="#/notifications" id="notif-view-all" style="color:var(--brand);font-weight:700;text-decoration:none">View all →</a>
                </div>
              </div>
            </div>

            <div class="profile-menu-wrap" id="profile-wrap">
              <button class="profile-trigger" id="profile-btn" type="button" aria-haspopup="menu" aria-expanded="false" aria-label="Admin profile menu" title="${esc(user.fullName)}">
                <span class="avatar-sm" id="top-avatar-sm">${avatarInner(user)}</span>
                <i data-lucide="chevron-down" style="width:15px;height:15px"></i>
              </button>
              <div class="profile-dropdown" id="profile-drop" role="menu" hidden>
                <div class="profile-drop-head">
                  <span class="avatar" id="drop-avatar">${avatarInner(user)}</span>
                  <div style="min-width:0">
                    <strong id="drop-name">${esc(user.fullName)}</strong>
                    <small>${esc(user.email)}</small>
                  </div>
                </div>
                <div class="profile-drop-links">
                  <a class="profile-drop-item" href="#/profile" role="menuitem"><i data-lucide="user-round"></i><span>Admin Profile &amp; Photo</span></a>
                  <a class="profile-drop-item" href="#/website" role="menuitem"><i data-lucide="globe"></i><span>Website CMS &amp; Slider</span></a>
                  <a class="profile-drop-item" href="#/settings" role="menuitem"><i data-lucide="sliders-horizontal"></i><span>Configurations</span></a>
                  <a class="profile-drop-item" href="#/audit" role="menuitem"><i data-lucide="shield"></i><span>Audit Log</span></a>
                </div>
                <div class="profile-drop-foot">
                  <span>System Administrator</span>
                  <button class="logout-icon-btn" id="logout" type="button" title="Sign out" aria-label="Sign out">
                    <i data-lucide="log-out" style="width:18px;height:18px"></i>
                  </button>
                </div>
              </div>
            </div>
          </div>
        </header>

        <div class="view" id="view"></div>
      </section>
    </div>`;

  // Profile & Notification dropdowns
  const profileBtn = document.querySelector('#profile-btn');
  const profileDrop = document.querySelector('#profile-drop');
  const profileWrap = document.querySelector('#profile-wrap');
  const bellBtn = document.querySelector('#bell');
  const notifDrop = document.querySelector('#notif-drop');
  const notifWrap = document.querySelector('#notif-wrap');

  const closeProfile = () => {
    profileDrop.hidden = true;
    profileBtn.setAttribute('aria-expanded', 'false');
  };
  const closeNotif = () => {
    notifDrop.hidden = true;
    bellBtn.setAttribute('aria-expanded', 'false');
  };

  profileBtn.onclick = (e) => {
    e.stopPropagation();
    closeNotif();
    const open = profileDrop.hidden;
    profileDrop.hidden = !open;
    profileBtn.setAttribute('aria-expanded', String(open));
  };
  profileDrop.addEventListener('click', (e) => { if (e.target.closest('a')) closeProfile(); });

  bellBtn.onclick = (e) => {
    e.stopPropagation();
    closeProfile();
    const open = notifDrop.hidden;
    notifDrop.hidden = !open;
    bellBtn.setAttribute('aria-expanded', String(open));
    if (open) renderNotifDropdown();
  };
  notifDrop.addEventListener('click', (e) => {
    const link = e.target.closest('a');
    if (!link) return;
    closeNotif();
    const target = link.getAttribute('href');
    if (target && location.hash === target) {
      e.preventDefault();
      route();
    }
  });
  document.querySelector('#notif-mark-all').onclick = async () => {
    await api('/api/notifications/read', { method: 'POST', body: {} }).catch(() => {});
    updateUnreadBadge(0);
    await renderNotifDropdown();
    if (location.hash.startsWith('#/notifications')) route();
    toast('All notifications marked read.');
  };

  document.addEventListener('click', (e) => {
    if (!profileWrap.contains(e.target)) closeProfile();
    if (!notifWrap.contains(e.target)) closeNotif();
  });

  // Icon-only Sign Out button
  document.querySelector('#logout').onclick = async () => {
    await api('/api/auth/logout', { method: 'POST' });
    location.href = '/admin';
  };

  // Theme switcher
  document.querySelector('#theme').onclick = () => {
    const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = next;
    localStorage.setItem('ih-theme', next);
    const button = document.querySelector('#theme');
    button.innerHTML = next === 'dark' ? sunSvg() : moonSvg();
    const label = next === 'dark' ? 'Switch to light mode' : 'Switch to dark mode';
    button.setAttribute('aria-label', label);
    button.setAttribute('title', label);
    route();
  };

  // Inline sidebar collapse/open + mobile drawer
  const setNav = (open) => {
    document.querySelector('#sidebar').classList.toggle('open', open);
    document.querySelector('#scrim').classList.toggle('show', open);
  };
  const toggleDesktopCollapse = () => {
    const sh = document.querySelector('#shell');
    sh.classList.toggle('collapsed');
    localStorage.setItem('ih-collapsed', sh.classList.contains('collapsed') ? '1' : '0');
  };
  document.querySelector('#side-toggle').onclick = () => {
    if (matchMedia('(max-width: 960px)').matches) {
      setNav(false);
    } else {
      toggleDesktopCollapse();
    }
  };
  document.querySelector('#mobile-open').onclick = () => {
    if (matchMedia('(max-width: 960px)').matches) {
      const sb = document.querySelector('#sidebar');
      setNav(!sb.classList.contains('open'));
    } else {
      toggleDesktopCollapse();
    }
  };
  document.querySelector('#scrim').onclick = () => setNav(false);

  // Upgraded live search bar with clear button
  const search = document.querySelector('#global-search');
  const clearBtn = document.querySelector('#search-clear');
  const resultsBox = document.querySelector('#search-results');
  if (search) {
    let timer;
    const hideSearch = () => { resultsBox.className = ''; resultsBox.innerHTML = ''; };
    clearBtn.onclick = () => { search.value = ''; clearBtn.hidden = true; hideSearch(); search.focus(); };
    search.addEventListener('input', () => {
      clearBtn.hidden = !search.value.length;
      clearTimeout(timer);
      timer = setTimeout(async () => {
        if (search.value.trim().length < 2) { hideSearch(); return; }
        try {
          const result = await api(`/api/search?q=${encodeURIComponent(search.value.trim())}`);
          const rows = [
            ...(result.properties || []).map((p) => [`#/properties/${p.id}`, `${p.code} · ${p.title}`, 'Property', 'b-info']),
            ...(result.applications || []).map((a) => [`#/applications/${a.id}`, `${a.reference} · ${a.fullName}`, 'Housing', 'b-warn']),
            ...(result.transport || []).map((t) => [`#/transport/${t.id}`, `${t.reference} · ${t.pickup} → ${t.dropoff}`, 'Tracking', 'b-ok']),
            ...(result.enquiries || []).map((e) => [`#/enquiries`, `${e.name} · ${e.subject || e.kind}`, 'Enquiry', ''])
          ];
          resultsBox.className = 'search-results';
          resultsBox.innerHTML = rows.map(([href, label, kind, cls]) => `<a href="${href}"><span>${esc(label)}</span><span class="badge ${cls}">${kind}</span></a>`).join('')
            || '<div style="padding:12px 15px" class="hint">No matching records found</div>';
        } catch { hideSearch(); }
      }, 180);
    });
    resultsBox.addEventListener('click', () => { hideSearch(); search.value = ''; clearBtn.hidden = true; });
    document.addEventListener('click', (e) => { if (!search.parentElement.contains(e.target)) hideSearch(); });
  }

  document.onkeydown = (event) => {
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
      event.preventDefault();
      openPalette();
    }
    if (event.key === 'Escape') {
      closeProfile();
      closeNotif();
    }
  };
  paintIcons();
  startNotificationPolling();
}

function openPalette() {
  const items = [...document.querySelectorAll('.side-link')].map((link) => ({ href: link.getAttribute('href'), label: link.textContent.trim() }));
  const back = document.createElement('div');
  back.className = 'palette';
  back.innerHTML = `<div class="card"><input placeholder="Jump to admin section…" aria-label="Command palette"><div id="palette-list"></div></div>`;
  const draw = () => {
    const q = back.querySelector('input').value.toLowerCase();
    back.querySelector('#palette-list').innerHTML = items.filter((item) => item.label.toLowerCase().includes(q)).map((item) => `<a href="${item.href}">${esc(item.label)}</a>`).join('');
  };
  back.querySelector('input').oninput = draw;
  back.addEventListener('click', (event) => { if (event.target === back || event.target.closest('a')) back.remove(); });
  document.body.appendChild(back);
  draw();
  back.querySelector('input').focus();
}

async function route() {
  const raw = (location.hash || '#/overview').replace('#', '');
  const [path] = raw.split('?');
  const parts = path.split('/').filter(Boolean);
  const name = parts[0] || 'overview';
  const id = parts[1];
  document.querySelectorAll('.side-link').forEach((link) => link.classList.toggle('active', link.dataset.nav === name));
  const root = document.querySelector('#view');
  const mainScroll = document.querySelector('#main-scroll');
  if (mainScroll) mainScroll.scrollTop = 0;
  clearCharts();
  const ctx = {
    user,
    can,
    navigate: (hash) => { location.hash = hash; },
    toast,
    refreshUser: (updated) => {
      user = { ...user, ...updated };
      syncProfileAvatars();
    },
    refreshUnread: async () => {
      const n = await api('/api/notifications').catch(() => null);
      if (n) updateUnreadBadge(n.unread || 0);
    }
  };
  const fn = views[name] || views.missing;
  try {
    await fn(root, ctx, id);
  } catch (error) {
    if (error.status === 401 || error.status === 403) return location.replace('/admin');
    root.innerHTML = `<div class="card empty">
      <h3>Could not load this section</h3>
      <p class="hint" style="margin:6px 0 16px">${esc(error.message || 'Unexpected error')}</p>
      <div class="row-actions" style="justify-content:center">
        <button class="btn btn-primary" type="button" onclick="location.reload()">Reload</button>
        <a class="btn btn-line" href="#/overview">Return to Overview</a>
      </div>
    </div>`;
  }
  paintIcons();
  document.querySelector('#sidebar')?.classList.remove('open');
  document.querySelector('#scrim')?.classList.remove('show');
}

async function boot() {
  try {
    const me = await api('/api/auth/me');
    user = me.user;
    if (!user || user.role !== 'super_admin') {
      await api('/api/auth/logout', { method: 'POST' }).catch(() => {});
      location.replace('/admin');
      return;
    }
    if (!user.avatarUrl && localStorage.getItem('mrl-admin-avatar')) {
      user.avatarUrl = localStorage.getItem('mrl-admin-avatar');
    }
  } catch {
    location.replace('/admin?next=/portal.html');
    return;
  }
  if (!location.hash || location.hash === '#/home') location.hash = '#/overview';
  shell();
  await route();
  window.addEventListener('hashchange', route);
}

boot();
