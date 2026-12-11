import { api } from '../api.js';
import { badge, esc, labelize, money, when } from '../format.js';
import { detectSocialPlatform, normalizeSocialUrl, renderSocialIcons } from '../social.js';
import { mountSmsModule } from './sms-ui.js';
import { bindPager, chart, clearCharts, confirmDialog, cssVar, openDrawer, pager, paintIcons } from './ui.js';

function head(title, lede, actions = '') {
  return `<div class="page-head"><div><div class="crumbs">System Admin</div><h1>${esc(title)}</h1><p class="hint">${lede || ''}</p></div><div class="row-actions">${actions}</div></div>`;
}

function table(columns, rows) {
  return `<div class="card table-wrap"><table class="responsive"><thead><tr>${columns.map((c) => `<th>${esc(c.label)}</th>`).join('')}</tr></thead><tbody>
    ${rows.map((row) => `<tr class="${row.href ? 'clickable' : ''}" ${row.href ? `data-href="${row.href}"` : ''}>${columns.map((c) => `<td data-label="${esc(c.label)}">${c.html(row)}</td>`).join('')}</tr>`).join('') || `<tr><td colspan="${columns.length}"><div class="empty"><h3>No records yet</h3><p class="hint">Try another filter or add a new record above.</p></div></td></tr>`}
  </tbody></table></div>`;
}

function bindRows(root) {
  root.querySelectorAll('[data-href]').forEach((row) => {
    row.onclick = (e) => {
      if (e.target.closest('button, a')) return;
      location.hash = row.dataset.href;
    };
  });
}

function digits(phone) {
  return String(phone || '').replace(/[^\d]/g, '');
}

function fmtBytes(bytes) {
  if (!bytes) return '0 KB';
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

async function listing(root, config) {
  const state = { page: 1, q: '', status: '', extra: '' };
  const draw = async () => {
    const params = new URLSearchParams({ page: String(state.page), pageSize: '10', q: state.q });
    if (state.status) params.set(config.statusKey || 'status', state.status);
    if (state.extra) params.set(config.extraKey, state.extra);
    const result = await api(`${config.path}?${params}`);
    root.innerHTML = `${head(config.title, config.lede, config.action || '')}
      <div class="card panel" style="margin-bottom:18px;padding:16px">
        <div class="filters">
          <label class="field"><span>Search</span><input id="q" value="${esc(state.q)}" placeholder="${esc(config.search || 'Search…')}"></label>
          ${config.statuses ? `<label class="field"><span>Status</span><select id="status"><option value="">All statuses</option>${config.statuses.map((s) => `<option value="${s}" ${state.status === s ? 'selected' : ''}>${esc(labelize(s))}</option>`).join('')}</select></label>` : ''}
          ${config.extra ? config.extra(state) : ''}
          ${config.csv ? `<a class="btn btn-line" id="csv" href="#">Export CSV</a>` : ''}
        </div>
      </div>
      ${table(config.columns, (result.data || []).map(config.map))}
      ${pager(result)}`;
    root.querySelector('#q').onchange = (e) => { state.q = e.target.value; state.page = 1; draw(); };
    if (root.querySelector('#status')) root.querySelector('#status').onchange = (e) => { state.status = e.target.value; state.page = 1; draw(); };
    if (config.extra && root.querySelector('#extra')) root.querySelector('#extra').onchange = (e) => { state.extra = e.target.value; state.page = 1; draw(); };
    root.querySelector('#csv')?.addEventListener('click', async (event) => {
      event.preventDefault();
      const res = await fetch(`${config.path}?format=csv&q=${encodeURIComponent(state.q)}`, { credentials: 'include' });
      const blob = await res.blob();
      const link = document.createElement('a');
      link.href = URL.createObjectURL(blob);
      link.download = `${config.title}.csv`;
      link.click();
    });
    config.bind?.(root, draw);
    bindPager(root, (page) => { state.page = page; draw(); });
    bindRows(root);
    paintIcons();
  };
  await draw();
}

/* ==================== 1. ADMIN OVERVIEW ==================== */
async function loadOverviewData() {
  try {
    const res = await api('/api/admin/overview');
    return { ...res, staleServer: false };
  } catch (err) {
    if (err.status !== 404) throw err;
    // Resilient fallback if the local Node server hasn't been restarted yet
    const [props, apps, trn, enqs, own] = await Promise.all([
      api('/api/properties?pageSize=50').catch(() => ({ data: [] })),
      api('/api/applications?pageSize=20').catch(() => ({ data: [] })),
      api('/api/transport').catch(() => ({ data: [] })),
      api('/api/enquiries?pageSize=20').catch(() => ({ data: [] })),
      api('/api/owners').catch(() => ({ data: [] }))
    ]);
    const pRows = props.data || [];
    const aRows = apps.data || [];
    const tRows = trn.data || [];
    const eRows = enqs.data || [];
    const catMap = {};
    aRows.forEach((a) => { catMap[a.category] = (catMap[a.category] || 0) + 1; });
    const logMap = {};
    tRows.forEach((t) => { logMap[t.status] = (logMap[t.status] || 0) + 1; });
    return {
      staleServer: true,
      kpis: {
        availableProperties: pRows.filter((p) => p.status === 'available' && p.listingStatus === 'published').length,
        totalProperties: pRows.filter((p) => p.status !== 'archived').length,
        featuredProperties: pRows.filter((p) => p.featured).length,
        openRequests: aRows.filter((a) => ['submitted', 'under_review', 'info_requested', 'assessed'].includes(a.status)).length,
        urgentRequests: aRows.filter((a) => ['emergency', 'high'].includes(a.urgency)).length,
        activeLogistics: tRows.filter((t) => ['quote_requested', 'quoted', 'assigned', 'in_transit'].includes(t.status)).length,
        deliveredLogistics: tRows.filter((t) => t.status === 'delivered').length,
        openEnquiries: eRows.filter((e) => e.status === 'open').length,
        ownerMessages: eRows.filter((e) => e.kind === 'owner_message').length,
        ownersCount: (own.data || []).length
      },
      requestsByCategory: Object.entries(catMap).map(([category, count]) => ({ category, count })),
      logisticsByStatus: Object.entries(logMap).map(([status, count]) => ({ status, count })),
      recentRequests: aRows.slice(0, 6),
      recentLogistics: tRows.slice(0, 6),
      recentEnquiries: eRows.slice(0, 6)
    };
  }
}

export async function overview(root, ctx) {
  clearCharts();
  const [data, propsRes] = await Promise.all([
    loadOverviewData(),
    api('/api/properties?pageSize=4').catch(() => ({ data: [] }))
  ]);
  const topProps = (propsRes.data || []).slice(0, 4);
  const k = data.kpis || {};
  const h = new Date().getHours();
  const greet = h < 12 ? 'morning' : h < 17 ? 'afternoon' : 'evening';

  root.innerHTML = `
    ${data.staleServer ? `<div class="card" style="padding:14px 18px;margin-bottom:16px;background:var(--warn-soft);border-color:color-mix(in srgb,var(--warn) 35%,transparent);color:var(--warn);font-size:13.5px;font-weight:600">Restart <code>npm start</code> in your terminal to activate the latest backend APIs (CMS saving, Avatar upload, DB backups, and Tracking checkpoints).</div>` : ''}
    <section class="admin-hero">
      <div>
        <div class="badge" style="background:rgba(255,255,255,0.16);color:#ecfdf5;margin-bottom:8px">Manrealestate and Logistics LLC · Operations Command</div>
        <h1>Good ${greet}, ${esc((ctx.user.fullName || 'Admin').split(' ')[0])}</h1>
        <p>Manage furnished housing placements, live expedited freight tracking, property listings, owners, Email/SMS configs, and public hero sliders.</p>
      </div>
      <div class="row-actions">
        <button class="btn btn-primary" id="quick-prop" type="button">+ Add Property</button>
        <button class="btn btn-emerald" id="quick-job" type="button">+ Log Freight Job</button>
        <a class="btn btn-ghost" href="#/website">Edit Hero Slider &amp; CMS</a>
      </div>
    </section>

    <div class="kpis">
      <article class="card kpi">
        <div>
          <span>Available Properties</span>
          <strong>${k.availableProperties || 0}</strong>
          <em>${k.totalProperties || 0} total · ${k.featuredProperties || 0} featured on landing</em>
        </div>
        <div class="kpi-ico"><i data-lucide="building-2"></i></div>
      </article>
      <article class="card kpi">
        <div>
          <span>Open Housing Requests</span>
          <strong>${k.openRequests || 0}</strong>
          <em>${k.urgentRequests || 0} urgent / emergency placements</em>
        </div>
        <div class="kpi-ico amber"><i data-lucide="files"></i></div>
      </article>
      <article class="card kpi">
        <div>
          <span>Active Freight Shipments</span>
          <strong>${k.activeLogistics || 0}</strong>
          <em>${k.deliveredLogistics || 0} delivered · live milestone tracking</em>
        </div>
        <div class="kpi-ico green"><i data-lucide="truck"></i></div>
      </article>
      <article class="card kpi">
        <div>
          <span>Open Enquiries &amp; Texts</span>
          <strong>${k.openEnquiries || 0}</strong>
          <em>${k.ownerMessages || 0} direct owner messages · ${k.ownersCount || 0} owners</em>
        </div>
        <div class="kpi-ico purple"><i data-lucide="message-square"></i></div>
      </article>
    </div>

    ${topProps.length ? `
      <div class="panel-head" style="margin-bottom:12px">
        <div>
          <h3 style="margin:0;font-size:17px">Live US Furnished Portfolio</h3>
          <span class="hint">Active residences synced with your public Properties page</span>
        </div>
        <a class="btn btn-line btn-sm" href="#/properties">Manage All Properties →</a>
      </div>
      <div class="overview-prop-strip">
        ${topProps.map((p) => `
          <a class="card overview-prop-mini" href="#/properties/${p.id}">
            <div class="mini-pic" style="background-image:url('${esc(p.coverImage || 'https://images.unsplash.com/photo-1600585154340-be6161a56a0c?auto=format&fit=crop&w=800&q=80')}')">
              ${badge(p.status)}
              ${p.featured ? '<span class="badge b-warn">★ Featured</span>' : ''}
            </div>
            <div class="mini-body">
              <strong>${esc(p.title)}</strong>
              <small>${esc(p.city)}${p.region ? `, ${esc(p.region)}` : ''} · ${p.bedrooms} bed / ${p.bathrooms} bath</small>
              <strong style="color:var(--brand);margin-top:2px">${money(p.rentAmount, p.currency)} <span class="hint" style="font-weight:500">/ mo</span></strong>
            </div>
          </a>`).join('')}
      </div>` : ''}

    <div class="layout-2" style="margin-bottom:20px">
      <div class="card panel">
        <div class="panel-head"><h3>Housing Requests by Category</h3><a class="btn btn-line btn-sm" href="#/applications">View All</a></div>
        <div class="chart-box"><canvas id="cat-chart"></canvas></div>
      </div>
      <div class="card panel">
        <div class="panel-head"><h3>Expedited Logistics Pipeline</h3><a class="btn btn-line btn-sm" href="#/transport">Tracking Desk</a></div>
        <div class="chart-box"><canvas id="log-chart"></canvas></div>
      </div>
    </div>

    <div class="layout-3">
      <div class="card panel">
        <div class="panel-head"><h3>Latest Housing Requests</h3><a class="btn btn-quiet btn-sm" href="#/applications">Queue →</a></div>
        <div class="queue-list">
          ${(data.recentRequests || []).map((r) => `
            <a class="queue-item" href="#/applications/${r.id}">
              <div>
                <strong>${esc(r.fullName)}</strong>
                <small>${esc(r.preferredCity)} · ${r.bedroomsNeeded} bed · ${money(r.budget, r.currency)}</small>
              </div>
              <div style="text-align:right">${badge(r.status)}</div>
            </a>`).join('') || '<p class="hint">No housing requests yet.</p>'}
        </div>
      </div>

      <div class="card panel">
        <div class="panel-head"><h3>Active Freight &amp; Tracking</h3><a class="btn btn-quiet btn-sm" href="#/transport">Track →</a></div>
        <div class="queue-list">
          ${(data.recentLogistics || []).map((j) => `
            <a class="queue-item" href="#/transport/${j.id}">
              <div>
                <strong>${esc(j.reference)} · ${esc(j.requesterName || 'Client')}</strong>
                <small>${esc(j.pickup || '—')} → ${esc(j.dropoff || '—')}</small>
              </div>
              <div>${badge(j.status)}</div>
            </a>`).join('') || '<p class="hint">No logistics jobs yet.</p>'}
        </div>
      </div>

      <div class="card panel">
        <div class="panel-head"><h3>Enquiries &amp; Owner Texts</h3><a class="btn btn-quiet btn-sm" href="#/enquiries">Inbox →</a></div>
        <div class="queue-list">
          ${(data.recentEnquiries || []).map((e) => `
            <a class="queue-item" href="#/enquiries">
              <div>
                <strong>${esc(e.name)} ${e.propertyTitle ? `· ${esc(e.propertyTitle)}` : ''}</strong>
                <small>${esc((e.message || '').slice(0, 72))}${(e.message || '').length > 72 ? '…' : ''}</small>
              </div>
              <div>${badge(e.kind)}</div>
            </a>`).join('') || '<p class="hint">No messages yet.</p>'}
        </div>
      </div>
    </div>`;

  root.querySelector('#quick-prop').onclick = () => propertyForm(ctx, null, () => overview(root, ctx));
  root.querySelector('#quick-job').onclick = () => transportForm(ctx, () => overview(root, ctx));

  const catData = data.requestsByCategory || [];
  if (catData.length) {
    chart(root.querySelector('#cat-chart'), {
      type: 'doughnut',
      data: {
        labels: catData.map((r) => labelize(r.category)),
        datasets: [{ data: catData.map((r) => r.count), backgroundColor: [cssVar('--chart-1'), cssVar('--chart-2'), cssVar('--chart-4'), '#22c55e', '#059669', '#86efac'] }]
      },
      options: { plugins: { legend: { position: 'bottom', labels: { color: cssVar('--ink-soft'), boxWidth: 10, usePointStyle: true } } }, maintainAspectRatio: false }
    });
  } else {
    root.querySelector('#cat-chart').parentElement.innerHTML = '<div class="empty" style="padding:48px 16px"><p class="hint">No housing requests yet. New requests submitted on the website will appear here in real time.</p></div>';
  }

  const logData = data.logisticsByStatus || [];
  if (logData.length) {
    chart(root.querySelector('#log-chart'), {
      type: 'bar',
      data: {
        labels: logData.map((r) => labelize(r.status)),
        datasets: [{ label: 'Shipments', data: logData.map((r) => r.count), backgroundColor: cssVar('--chart-1'), borderRadius: 10 }]
      },
      options: {
        maintainAspectRatio: false,
        plugins: { legend: { display: false } },
        scales: {
          x: { grid: { display: false }, ticks: { color: cssVar('--ink-soft') } },
          y: { beginAtZero: true, ticks: { stepSize: 1, color: cssVar('--ink-soft') }, grid: { color: cssVar('--line') } }
        }
      }
    });
  } else {
    root.querySelector('#log-chart').parentElement.innerHTML = '<div class="empty" style="padding:48px 16px"><p class="hint">No freight or transport shipments yet. Log a job or wait for client quote requests.</p></div>';
  }
}

/* ==================== 2. WEBSITE CONTENT & HERO SLIDER CMS ==================== */
const FALLBACK_CMS = {
  announcementEnabled: false,
  announcementText: '24/7 Urgent Furnished Housing & Expedited US Freight Dispatch — Call or Text +1 (484) 406-5788',
  heroBadge: 'Whitestown, Indiana · Nationwide US Service',
  heroTitleA: 'Dependable Furnished Housing &',
  heroTitleB: 'Expedited Business Logistics',
  heroLede: 'Manrealestate and Logistics LLC bridges dependable housing and responsive business logistics across the United States.',
  heroCtaPrimary: 'Browse Properties',
  heroCtaSecondary: 'Request Housing',
  heroSlides: [
    { url: 'https://images.unsplash.com/photo-1600585154340-be6161a56a0c?auto=format&fit=crop&w=1800&q=85', title: 'Turnkey Furnished Family Homes', subtitle: 'Move-in-ready residences across the United States', tag: 'Furnished Housing' },
    { url: 'https://images.unsplash.com/photo-1586528116311-ad8dd3c8310d?auto=format&fit=crop&w=1800&q=85', title: 'Expedited Business Transportation', subtitle: 'Vehicles & drivers ready for urgent freight', tag: 'Urgent US Freight' }
  ],
  housingTitle: 'Furnished Housing Solutions',
  housingDesc: 'Affordable and luxury move-in-ready housing tailored for displaced families, accessible to insurance companies, businesses, and individuals.',
  housingBullets: ['Affordable & luxury turnkey furnished residences', 'Rapid placement for displaced families & insurance ALE claims'],
  logisticsTitle: 'Expedited Business Transportation',
  logisticsDesc: 'Rapid, reliable delivery support backed by vehicles and drivers ready whenever urgent freight or logistics needs arise.',
  logisticsBullets: ['Urgent freight & time-critical business deliveries', 'Ready vehicles and vetted drivers on standby'],
  ctaTitle: 'Need move-in-ready housing or urgent transportation?',
  ctaSub: 'Contact Manrealestate and Logistics LLC today.',
  aboutHeadline: 'Manrealestate and Logistics LLC',
  aboutSummary: 'Bridging dependable furnished housing and responsive business logistics across the United States.',
  footerNote: 'Manrealestate and Logistics LLC · 5334 Maywood Dr, Whitestown, Indiana 46075.',
  faqs: []
};

export async function website(root, ctx) {
  let staleServer = false;
  let content = null;
  try {
    content = await api('/api/public/site-content');
  } catch (err) {
    if (err.status !== 404) throw err;
    staleServer = true;
    const m = await api('/api/public/meta').catch(() => null);
    content = { ...FALLBACK_CMS, ...(m?.siteContent || {}) };
  }
  content = { ...FALLBACK_CMS, ...(content || {}) };
  content.faqs = Array.isArray(content.faqs) ? content.faqs : [];
  content.heroSlides = Array.isArray(content.heroSlides) ? content.heroSlides : [];
  let activeTab = 'slider';

  const draw = () => {
    root.innerHTML = `
      ${staleServer ? `<div class="card" style="padding:14px 18px;margin-bottom:16px;background:var(--warn-soft);border-color:color-mix(in srgb,var(--warn) 35%,transparent);color:var(--warn);font-size:13.5px;font-weight:600">Backend restart required: stop (<code>Ctrl+C</code>) and restart <code>npm start</code> in your terminal to enable saving Website CMS &amp; Slider changes.</div>` : ''}
      ${head(
        'Website CMS & Hero Slider',
        'Change hero background slider photos, add new slides, toggle the top announcement banner, and update public website copy & FAQs live.',
        `<a class="btn btn-line" href="/" target="_blank" rel="noreferrer">Preview Live Site ↗</a>
         <button class="btn btn-quiet" id="cms-reset" type="button">Reset Defaults</button>`
      )}

      <div class="tab-strip" role="tablist">
        <button type="button" class="${activeTab === 'slider' ? 'on' : ''}" data-cms-tab="slider">Hero Image Slider (${content.heroSlides.length})</button>
        <button type="button" class="${activeTab === 'hero' ? 'on' : ''}" data-cms-tab="hero">Hero Copy &amp; Banner</button>
        <button type="button" class="${activeTab === 'services' ? 'on' : ''}" data-cms-tab="services">Core Services</button>
        <button type="button" class="${activeTab === 'about' ? 'on' : ''}" data-cms-tab="about">CTA, About &amp; Footer</button>
        <button type="button" class="${activeTab === 'faqs' ? 'on' : ''}" data-cms-tab="faqs">Public FAQs (${content.faqs.length})</button>
      </div>

      <form id="cms-form" class="card panel" style="display:grid;gap:18px">
        ${activeTab === 'slider' ? `
          <div class="panel-head" style="margin-bottom:0">
            <div>
              <h3>Hero Background Image Slider</h3>
              <p class="hint">Upload images from your computer or paste direct URLs. Slides animate smoothly on the landing page.</p>
            </div>
            <button class="btn btn-primary btn-sm" id="add-slide" type="button">+ Add New Slide</button>
          </div>

          <div id="slides-list" style="display:grid;gap:14px">
            ${content.heroSlides.map((s, idx) => `
              <div class="slide-edit-card" data-slide-row="${idx}">
                <div style="display:grid;gap:8px">
                  <div class="slide-preview-thumb" data-slide-thumb="${idx}" style="background-image:url('${esc(s.url || '')}')"></div>
                  <label class="btn btn-line btn-sm" style="cursor:pointer">
                    <span>Upload Image</span>
                    <input type="file" accept="image/*" data-upload-slide="${idx}" hidden>
                  </label>
                  <div class="row-actions" style="justify-content:space-between">
                    <span class="badge">Slide #${idx + 1}</span>
                    <button type="button" class="btn btn-quiet btn-sm" data-del-slide="${idx}">Remove</button>
                  </div>
                </div>
                <div style="display:grid;gap:10px">
                  <label class="field"><span>Image URL <b class="req">*</b></span><input data-slide-url value="${esc(s.url || '')}" required placeholder="https://... or upload on the left"></label>
                  <div class="grid-2">
                    <label class="field"><span>Slide Title</span><input data-slide-title value="${esc(s.title || '')}" placeholder="e.g. Turnkey Furnished Family Homes"></label>
                    <label class="field"><span>Badge Tag</span><input data-slide-tag value="${esc(s.tag || '')}" placeholder="e.g. Furnished Housing"></label>
                  </div>
                  <label class="field"><span>Slide Subtitle</span><input data-slide-sub value="${esc(s.subtitle || '')}" placeholder="Short caption shown below the hero"></label>
                </div>
              </div>`).join('') || '<p class="hint">No slides yet. Click "+ Add New Slide" to add your first hero slider image.</p>'}
          </div>
        ` : ''}

        ${activeTab === 'hero' ? `
          <h3>Top Announcement Banner</h3>
          <label class="check-item">
            <input type="checkbox" name="announcementEnabled" ${content.announcementEnabled ? 'checked' : ''}>
            <span>Show announcement bar at the very top of every public page <small>Great for urgent dispatch notices or seasonal furnished availability</small></span>
          </label>
          <label class="field"><span>Announcement banner text</span><input name="announcementText" value="${esc(content.announcementText || '')}"></label>

          <h3 style="margin-top:8px">Landing Page Hero Headlines</h3>
          <label class="field"><span>Top pill badge</span><input name="heroBadge" value="${esc(content.heroBadge || '')}"></label>
          <div class="grid-2">
            <label class="field"><span>Headline Line 1</span><input name="heroTitleA" value="${esc(content.heroTitleA || '')}"></label>
            <label class="field"><span>Headline Line 2 (Gradient highlight)</span><input name="heroTitleB" value="${esc(content.heroTitleB || '')}"></label>
          </div>
          <label class="field"><span>Hero description</span><textarea name="heroLede">${esc(content.heroLede || '')}</textarea></label>
          <div class="grid-2">
            <label class="field"><span>Primary button label</span><input name="heroCtaPrimary" value="${esc(content.heroCtaPrimary || '')}"></label>
            <label class="field"><span>Secondary button label</span><input name="heroCtaSecondary" value="${esc(content.heroCtaSecondary || '')}"></label>
          </div>
        ` : ''}

        ${activeTab === 'services' ? `
          <h3>Furnished Housing Solutions</h3>
          <label class="field"><span>Service title</span><input name="housingTitle" value="${esc(content.housingTitle || '')}"></label>
          <label class="field"><span>Service description</span><textarea name="housingDesc">${esc(content.housingDesc || '')}</textarea></label>
          <label class="field"><span>Key highlights (one per line)</span><textarea name="housingBullets">${esc((content.housingBullets || []).join('\n'))}</textarea></label>

          <h3 style="margin-top:8px">Expedited Business Transportation</h3>
          <label class="field"><span>Service title</span><input name="logisticsTitle" value="${esc(content.logisticsTitle || '')}"></label>
          <label class="field"><span>Service description</span><textarea name="logisticsDesc">${esc(content.logisticsDesc || '')}</textarea></label>
          <label class="field"><span>Key highlights (one per line)</span><textarea name="logisticsBullets">${esc((content.logisticsBullets || []).join('\n'))}</textarea></label>
        ` : ''}

        ${activeTab === 'about' ? `
          <h3>Bottom Call-to-Action Banner</h3>
          <label class="field"><span>CTA Headline</span><input name="ctaTitle" value="${esc(content.ctaTitle || '')}"></label>
          <label class="field"><span>CTA Subtitle</span><textarea name="ctaSub">${esc(content.ctaSub || '')}</textarea></label>

          <h3 style="margin-top:8px">About Page &amp; Footer</h3>
          <label class="field"><span>About page headline</span><input name="aboutHeadline" value="${esc(content.aboutHeadline || '')}"></label>
          <label class="field"><span>About page summary</span><textarea name="aboutSummary">${esc(content.aboutSummary || '')}</textarea></label>
          <label class="field"><span>Footer bottom note</span><input name="footerNote" value="${esc(content.footerNote || '')}"></label>
        ` : ''}

        ${activeTab === 'faqs' ? `
          <div class="panel-head" style="margin-bottom:0">
            <h3>Public FAQ Items (shown on /faq.html)</h3>
            <button class="btn btn-line btn-sm" id="add-faq" type="button">+ Add Question</button>
          </div>
          <div id="faq-list" style="display:grid;gap:12px">
            ${content.faqs.map((f, idx) => `
              <div class="faq-edit-row" data-faq-row="${idx}">
                <div style="display:flex;justify-content:space-between;align-items:center">
                  <strong style="font-size:13px;color:var(--brand)">Question #${idx + 1}</strong>
                  <button type="button" class="btn btn-quiet btn-sm" data-del-faq="${idx}">Remove</button>
                </div>
                <label class="field"><span>Question</span><input data-faq-q value="${esc(f.q)}" required></label>
                <label class="field"><span>Answer</span><textarea data-faq-a required style="min-height:80px">${esc(f.a)}</textarea></label>
              </div>`).join('')}
          </div>
        ` : ''}

        <div class="row-actions" style="padding-top:12px;border-top:1px solid var(--line)">
          <button class="btn btn-primary" type="submit">Save &amp; Publish to Website</button>
          <span class="hint">Updates go live immediately on the public site.</span>
        </div>
      </form>`;

    root.querySelectorAll('[data-cms-tab]').forEach((btn) => {
      btn.onclick = () => { activeTab = btn.dataset.cmsTab; draw(); };
    });

    root.querySelector('#cms-reset')?.addEventListener('click', async () => {
      const ok = await confirmDialog({ title: 'Reset website copy & slides?', body: 'This restores all hero slider images, copy, services, CTA, and FAQs to defaults.', confirmLabel: 'Reset defaults' });
      if (!ok) return;
      content = await api('/api/admin/site-content/reset', { method: 'POST', body: {} });
      ctx.toast('Website content restored to defaults.');
      draw();
    });

    // Slider actions
    root.querySelector('#add-slide')?.addEventListener('click', () => {
      content.heroSlides.push({
        url: 'https://images.unsplash.com/photo-1600585154526-990dced4db0d?auto=format&fit=crop&w=1800&q=85',
        title: 'New Furnished Residence',
        subtitle: 'Move-in-ready comfort across the United States',
        tag: 'Featured'
      });
      draw();
    });
    root.querySelectorAll('[data-del-slide]').forEach((btn) => {
      btn.onclick = () => {
        content.heroSlides.splice(Number(btn.dataset.delSlide), 1);
        draw();
      };
    });
    root.querySelectorAll('[data-upload-slide]').forEach((input) => {
      input.onchange = async () => {
        const file = input.files?.[0];
        if (!file) return;
        const idx = Number(input.dataset.uploadSlide);
        const fd = new FormData();
        fd.append('file', file);
        try {
          const uploaded = await api('/api/admin/upload', { method: 'POST', body: fd });
          const row = root.querySelector(`[data-slide-row="${idx}"]`);
          row.querySelector('[data-slide-url]').value = uploaded.url;
          row.querySelector(`[data-slide-thumb="${idx}"]`).style.backgroundImage = `url('${uploaded.url}')`;
          content.heroSlides[idx].url = uploaded.url;
          ctx.toast('Slide image uploaded! Click Save & Publish to apply.');
        } catch (err) { ctx.toast(err.message); }
      };
    });

    root.querySelector('#add-faq')?.addEventListener('click', () => { content.faqs.push({ q: '', a: '' }); draw(); });
    root.querySelectorAll('[data-del-faq]').forEach((btn) => {
      btn.onclick = () => { content.faqs.splice(Number(btn.dataset.delFaq), 1); draw(); };
    });

    root.querySelector('#cms-form').onsubmit = async (event) => {
      event.preventDefault();
      const form = event.target;
      const payload = {};
      if (activeTab === 'slider') {
        payload.heroSlides = [...root.querySelectorAll('[data-slide-row]')].map((row) => ({
          url: row.querySelector('[data-slide-url]').value.trim(),
          title: row.querySelector('[data-slide-title]').value.trim(),
          tag: row.querySelector('[data-slide-tag]').value.trim(),
          subtitle: row.querySelector('[data-slide-sub]').value.trim()
        })).filter((s) => s.url);
      } else if (activeTab === 'hero') {
        payload.announcementEnabled = form.elements.announcementEnabled.checked;
        ['announcementText', 'heroBadge', 'heroTitleA', 'heroTitleB', 'heroLede', 'heroCtaPrimary', 'heroCtaSecondary'].forEach((k) => {
          payload[k] = form.elements[k].value;
        });
      } else if (activeTab === 'services') {
        payload.housingTitle = form.elements.housingTitle.value;
        payload.housingDesc = form.elements.housingDesc.value;
        payload.housingBullets = form.elements.housingBullets.value.split('\n').map((s) => s.trim()).filter(Boolean);
        payload.logisticsTitle = form.elements.logisticsTitle.value;
        payload.logisticsDesc = form.elements.logisticsDesc.value;
        payload.logisticsBullets = form.elements.logisticsBullets.value.split('\n').map((s) => s.trim()).filter(Boolean);
      } else if (activeTab === 'about') {
        ['ctaTitle', 'ctaSub', 'aboutHeadline', 'aboutSummary', 'footerNote'].forEach((k) => { payload[k] = form.elements[k].value; });
      } else if (activeTab === 'faqs') {
        payload.faqs = [...root.querySelectorAll('[data-faq-row]')].map((row) => ({
          q: row.querySelector('[data-faq-q]').value.trim(),
          a: row.querySelector('[data-faq-a]').value.trim()
        })).filter((f) => f.q && f.a);
      }
      try {
        content = await api('/api/admin/site-content', { method: 'PATCH', body: payload });
        ctx.toast('Public website updated live!');
        draw();
      } catch (err) {
        ctx.toast(err.status === 404 ? 'Please restart `npm start` in your terminal to save Website CMS changes.' : err.message);
      }
    };
    paintIcons();
  };
  draw();
}

/* ==================== 3. PROPERTIES MANAGEMENT ==================== */
const ALL_AMENITIES = [
  'fully furnished', 'high-speed wifi', 'utilities included', 'washer & dryer',
  '2-car garage', 'pet friendly', 'insurance billing ready', 'dedicated workspace',
  'fenced yard', 'flexible lease'
];
const ALL_ACCESS = [
  ['step_free', 'Step-free route'], ['wheelchair_entrance', 'Wheelchair entrance'],
  ['ground_floor', 'Ground floor'], ['accessible_bathroom', 'Accessible bathroom'],
  ['grab_rails', 'Grab rails'], ['wide_doorways', 'Wide doorways'],
  ['child_safety', 'Child safety'], ['outdoor_space', 'Outdoor space'], ['quiet_room', 'Quiet room']
];

export async function properties(root, ctx, id) {
  if (id) return propertyDetail(root, ctx, id);
  await listing(root, {
    title: 'Properties Portfolio',
    lede: 'Add, edit, publish, feature on landing page, or assign owners to your move-in-ready furnished properties.',
    path: '/api/properties',
    csv: true,
    search: 'Title, code, or city',
    statuses: ['available', 'reserved', 'occupied', 'maintenance', 'archived'],
    action: '<button class="btn btn-primary" id="new-prop">+ Add Property</button>',
    columns: [
      {
        label: 'Property',
        html: (r) => `<div class="prop-cell">
          <div class="prop-thumb" style="${r.coverImage ? `background-image:url('${esc(r.coverImage)}')` : ''}"></div>
          <div>
            <strong>${esc(r.title)}</strong>
            <div class="hint">${esc(r.code)} · ${esc(r.city)} · ${r.bedrooms} bed / ${r.bathrooms} bath</div>
          </div>
        </div>`
      },
      { label: 'Owner', html: (r) => esc(r.ownerName || 'Manrealestate & Logistics') },
      { label: 'Monthly Rate', html: (r) => `<strong>${money(r.rentAmount, r.currency)}</strong>` },
      { label: 'Visibility', html: (r) => `${badge(r.status)} ${badge(r.listingStatus)} ${r.featured ? '<span class="badge b-warn">★ Featured</span>' : ''}` },
      {
        label: 'Actions',
        html: (r) => `<div class="row-actions">
          <button class="btn btn-sm btn-line" data-edit-prop="${r.id}">Edit</button>
          ${r.listingStatus === 'published' ? `<a class="btn btn-sm btn-quiet" href="/property.html?id=${r.id}" target="_blank" rel="noreferrer">View ↗</a>` : ''}
        </div>`
      }
    ],
    map: (r) => ({ ...r, href: `#/properties/${r.id}` }),
    bind: (node, reload) => {
      node.querySelector('#new-prop')?.addEventListener('click', () => propertyForm(ctx, null, reload));
      node.querySelectorAll('[data-edit-prop]').forEach((btn) => {
        btn.onclick = async (e) => {
          e.stopPropagation();
          const full = await api(`/api/properties/${btn.dataset.editProp}`);
          propertyForm(ctx, full, reload);
        };
      });
    }
  });
}

async function propertyForm(ctx, existing, done) {
  const [meta, ownersRes] = await Promise.all([api('/api/public/meta'), api('/api/owners')]);
  const branches = (meta.countries || []).flatMap((c) => c.branches.map((b) => `<option value="${b.id}" ${(existing?.branchId ? existing.branchId === b.id : b.name === 'Whitestown') ? 'selected' : ''}>${esc(b.city)}, ${esc(c.name)} (${esc(c.currency)})</option>`)).join('');
  const ownerOpts = `<option value="">Manrealestate and Logistics LLC (Company Portfolio)</option>` +
    (ownersRes.data || []).map((o) => `<option value="${o.id}" ${existing?.ownerId === o.id ? 'selected' : ''}>${esc(o.fullName)}${o.organisation ? ` · ${esc(o.organisation)}` : ''}</option>`).join('');

  const curAmenities = existing?.amenities || ['fully furnished', 'high-speed wifi', 'utilities included'];
  const curAccess = existing?.accessibility || [];
  const secondImg = existing?.images?.[1]?.url || '';

  openDrawer({
    title: existing ? `Edit ${existing.title}` : 'Add Furnished Property',
    submitLabel: existing ? 'Save Changes' : 'Create Property',
    body: `
      <div class="grid-2">
        <label class="field"><span>Property Title <b class="req">*</b></span><input name="title" required value="${esc(existing?.title || '')}" placeholder="e.g. Whitestown Executive Home"></label>
        <label class="field"><span>Assigned Owner</span><select name="ownerId">${ownerOpts}</select></label>
        <label class="field"><span>Office / Currency</span><select name="branchId">${branches}</select></label>
        <label class="field"><span>Type</span><select name="type">${['house', 'apartment', 'duplex', 'studio'].map((t) => `<option value="${t}" ${existing?.type === t ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
        <label class="field"><span>Category / Tier</span><select name="programme">${[['subsidised', 'Family & Affordable'], ['corporate', 'Luxury & Corporate'], ['commercial', 'Standard Furnished'], ['sponsored', 'Insurance & Partner']].map(([v, l]) => `<option value="${v}" ${existing?.programme === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
        <label class="field"><span>Status</span><select name="status">${['available', 'reserved', 'occupied', 'maintenance'].map((s) => `<option value="${s}" ${existing?.status === s ? 'selected' : ''}>${labelize(s)}</option>`).join('')}</select></label>
        <label class="field"><span>City <b class="req">*</b></span><input name="city" required value="${esc(existing?.city || 'Whitestown')}"></label>
        <label class="field"><span>State / Region</span><input name="region" value="${esc(existing?.region || 'Indiana')}"></label>
        <label class="field"><span>Street Address</span><input name="address" value="${esc(existing?.address || '')}"></label>
        <label class="field"><span>Area (m²)</span><input name="sizeSqm" type="number" min="0" value="${existing?.sizeSqm ?? 140}"></label>
        <label class="field"><span>Bedrooms <b class="req">*</b></span><input name="bedrooms" type="number" min="0" required value="${existing?.bedrooms ?? 3}"></label>
        <label class="field"><span>Bathrooms <b class="req">*</b></span><input name="bathrooms" type="number" min="0" required value="${existing?.bathrooms ?? 2}"></label>
        <label class="field"><span>Monthly Rate <b class="req">*</b></span><input name="rentAmount" required value="${existing?.rentAmount ?? ''}"></label>
        <label class="field"><span>Deposit</span><input name="depositAmount" value="${existing?.depositAmount ?? 1000}"></label>
      </div>

      <div class="check-grid">
        <label class="check-item">
          <input type="checkbox" name="isPublished" ${(!existing || existing.listingStatus === 'published') ? 'checked' : ''}>
          <span>Publish on public website <small>Visible on Properties page</small></span>
        </label>
        <label class="check-item">
          <input type="checkbox" name="featured" ${existing?.featured ? 'checked' : ''}>
          <span>Feature on landing page <small>Shown in Featured Properties</small></span>
        </label>
      </div>

      <label class="field"><span>Description</span><textarea name="description" placeholder="Describe the home, furnishings, and ideal stays…">${esc(existing?.description || '')}</textarea></label>
      <div class="grid-2">
        <label class="field"><span>Cover Photo URL</span><input name="coverImage" value="${esc(existing?.coverImage || 'https://images.unsplash.com/photo-1600585154340-be6161a56a0c?auto=format&fit=crop&w=1600&q=80')}"></label>
        <label class="field"><span>Interior Photo URL</span><input name="secondaryImage" value="${esc(secondImg)}"></label>
      </div>

      <div>
        <div class="hint" style="font-weight:700;margin-bottom:6px">Amenities</div>
        <div class="check-grid">
          ${ALL_AMENITIES.map((a) => `<label class="check-item" style="padding:8px 10px"><input type="checkbox" name="amenity" value="${esc(a)}" ${curAmenities.includes(a) ? 'checked' : ''}><span>${esc(a)}</span></label>`).join('')}
        </div>
      </div>

      <div>
        <div class="hint" style="font-weight:700;margin-bottom:6px">Accessibility &amp; Safety Features</div>
        <div class="check-grid">
          ${ALL_ACCESS.map(([k, lbl]) => `<label class="check-item" style="padding:8px 10px"><input type="checkbox" name="access" value="${k}" ${curAccess.includes(k) ? 'checked' : ''}><span>${esc(lbl)}</span></label>`).join('')}
        </div>
      </div>`,
    onSubmit: async (data) => {
      const body = Object.fromEntries(data);
      body.listingStatus = data.get('isPublished') ? 'published' : 'unpublished';
      body.featured = !!data.get('featured');
      body.amenities = data.getAll('amenity');
      body.accessibility = data.getAll('access');
      delete body.isPublished;
      delete body.amenity;
      delete body.access;
      if (existing) await api(`/api/properties/${existing.id}`, { method: 'PATCH', body });
      else await api('/api/properties', { method: 'POST', body });
      ctx.toast('Property saved and synced with website.');
      done();
    }
  });
}

async function propertyDetail(root, ctx, id) {
  const home = await api(`/api/properties/${id}`);
  root.innerHTML = `${head(
    home.title,
    `${home.code} · ${home.city}${home.region ? `, ${home.region}` : ''} · Owner: ${home.ownerName || 'Manrealestate & Logistics'}`,
    `<a class="btn btn-line" href="#/properties">← All Properties</a>
     ${home.listingStatus === 'published' ? `<a class="btn btn-quiet" href="/property.html?id=${home.id}" target="_blank" rel="noreferrer">View on Site ↗</a>` : ''}
     <button class="btn btn-primary" id="edit" type="button">Edit Property</button>
     <button class="btn btn-danger" id="archive" type="button">Archive</button>`
  )}
    <div class="layout-2">
      <div class="card panel" style="display:grid;gap:14px">
        <div style="height:280px;border-radius:16px;background:${home.coverImage ? `url('${esc(home.coverImage)}') center/cover` : 'var(--bg-sunken)'}"></div>
        <div class="row-actions">${badge(home.status)} ${badge(home.listingStatus)} ${badge(home.programme)} ${home.featured ? '<span class="badge b-warn">★ Featured</span>' : ''}</div>
        <div style="font-size:28px;font-weight:800">${money(home.rentAmount, home.currency)} <span class="hint">/ month</span></div>
        <p>${home.bedrooms} bed · ${home.bathrooms} bath · ${home.sizeSqm ? `${Math.round(home.sizeSqm * 10.764).toLocaleString()} sq ft` : '—'}</p>
        <p>${esc(home.description || '')}</p>
        <div><strong>Amenities:</strong><div class="row-actions" style="margin-top:6px">${(home.amenities || []).map((a) => `<span class="badge b-info">${esc(a)}</span>`).join('') || '<span class="hint">None</span>'}</div></div>
        <div><strong>Access:</strong><div class="row-actions" style="margin-top:6px">${(home.accessibility || []).map((a) => `<span class="badge b-ok">${esc(labelize(a))}</span>`).join('') || '<span class="hint">Standard</span>'}</div></div>
      </div>
      <div class="stack" style="display:grid;gap:16px">
        <div class="card panel">
          <h3>Quick Public Controls</h3>
          <p class="hint" style="margin-bottom:14px">Toggle visibility on the public website immediately.</p>
          <div class="row-actions">
            <button class="btn btn-line" id="toggle-pub" type="button">${home.listingStatus === 'published' ? 'Unpublish from Site' : 'Publish to Site'}</button>
            <button class="btn btn-line" id="toggle-feat" type="button">${home.featured ? 'Remove from Featured' : '★ Feature on Landing'}</button>
          </div>
        </div>
        <div class="card panel">
          <h3>Inspections &amp; Condition</h3>
          ${(home.inspections || []).map((i) => `<p style="margin:6px 0"><strong>${when(i.inspectedOn)}</strong> · Score ${i.score}/100<br><span class="hint">${esc(i.findings)}</span></p>`).join('') || '<p class="hint">No inspections recorded yet.</p>'}
          <button class="btn btn-quiet btn-sm" id="inspect" type="button" style="margin-top:10px">+ Record Inspection</button>
        </div>
      </div>
    </div>`;

  root.querySelector('#edit').onclick = () => propertyForm(ctx, home, () => propertyDetail(root, ctx, id));
  root.querySelector('#toggle-pub').onclick = async () => {
    await api(`/api/properties/${id}`, { method: 'PATCH', body: { listingStatus: home.listingStatus === 'published' ? 'unpublished' : 'published' } });
    ctx.toast('Public visibility updated.');
    propertyDetail(root, ctx, id);
  };
  root.querySelector('#toggle-feat').onclick = async () => {
    await api(`/api/properties/${id}`, { method: 'PATCH', body: { featured: !home.featured } });
    ctx.toast('Landing page featured status updated.');
    propertyDetail(root, ctx, id);
  };
  root.querySelector('#archive').onclick = async () => {
    const ok = await confirmDialog({ title: 'Archive this property?', body: 'It will be removed from the public Properties page.', confirmLabel: 'Archive', danger: true });
    if (!ok) return;
    await api(`/api/properties/${id}`, { method: 'DELETE' });
    ctx.toast('Property archived.');
    location.hash = '#/properties';
  };
  root.querySelector('#inspect').onclick = () => openDrawer({
    title: 'Record Inspection', submitLabel: 'Save Inspection',
    body: `<label class="field"><span>Score (0–100)</span><input name="score" type="number" min="0" max="100" value="95" required></label>
           <label class="field"><span>Findings</span><textarea name="findings" required></textarea></label>`,
    onSubmit: async (d) => {
      await api(`/api/properties/${id}/inspections`, { method: 'POST', body: Object.fromEntries(d) });
      ctx.toast('Inspection recorded.');
      propertyDetail(root, ctx, id);
    }
  });
}

/* ==================== 4. PROPERTY OWNERS ==================== */
const OWNER_PORTRAITS = [
  'https://images.unsplash.com/photo-1560250097-0b93528c311a?auto=format&fit=crop&w=240&q=80',
  'https://images.unsplash.com/photo-1573496359142-b8d87734a5a2?auto=format&fit=crop&w=240&q=80',
  'https://images.unsplash.com/photo-1472099645785-5658abf4ff4e?auto=format&fit=crop&w=240&q=80',
  'https://images.unsplash.com/photo-1580489944761-15a19d654956?auto=format&fit=crop&w=240&q=80',
];

export async function owners(root, ctx) {
  const result = await api('/api/owners');
  root.innerHTML = `${head(
    'Property Owners',
    'Manage property owners whose details, phone numbers, and emails appear on each public Property page for direct texting and enquiries.',
    '<button class="btn btn-primary" id="add-owner">+ Add Property Owner</button>'
  )}
    <div class="owner-grid">
      ${(result.data || []).map((o, idx) => `
        <article class="card owner-admin-card">
          <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:10px">
            <div style="display:flex;align-items:center;gap:12px">
              <span class="avatar" style="width:48px;height:48px;border-radius:14px">
                <img src="${OWNER_PORTRAITS[idx % OWNER_PORTRAITS.length]}" alt="${esc(o.fullName)}" onerror="this.remove()">
              </span>
              <div>
                <strong>${esc(o.fullName)}</strong>
                <div class="hint">${esc(o.organisation || 'Private Property Owner')}</div>
              </div>
            </div>
            <span class="badge b-info">${o.properties} Prop${o.properties === 1 ? '' : 's'}</span>
          </div>
          <div style="display:grid;gap:4px;font-size:13.5px;color:var(--ink-soft)">
            <div><strong>Phone:</strong> <a href="tel:${digits(o.phone)}" style="color:var(--brand)">${esc(o.phone || '—')}</a></div>
            <div><strong>Email:</strong> ${esc(o.email)}</div>
            <div><strong>Office:</strong> ${esc(o.branchName || 'Whitestown')}</div>
          </div>
          <div class="row-actions">
            <button class="btn btn-line btn-sm" data-edit-owner="${o.id}">Edit Details</button>
            ${o.phone ? `<a class="btn btn-quiet btn-sm" href="sms:+${digits(o.phone)}">Text</a>` : ''}
            ${o.phone ? `<a class="btn btn-emerald btn-sm" href="https://wa.me/${digits(o.phone)}" target="_blank" rel="noreferrer">WhatsApp</a>` : ''}
          </div>
        </article>`).join('') || '<div class="card empty"><h3>No owners added yet</h3></div>'}
    </div>`;

  root.querySelector('#add-owner').onclick = () => ownerForm(ctx, null, () => owners(root, ctx));
  root.querySelectorAll('[data-edit-owner]').forEach((btn) => {
    btn.onclick = () => {
      const target = (result.data || []).find((x) => x.id === Number(btn.dataset.editOwner));
      ownerForm(ctx, target, () => owners(root, ctx));
    };
  });
}

function ownerForm(ctx, existing, done) {
  openDrawer({
    title: existing ? `Edit ${existing.fullName}` : 'Add Property Owner',
    submitLabel: existing ? 'Save Owner' : 'Create Owner',
    body: `
      <label class="field"><span>Full Name <b class="req">*</b></span><input name="fullName" required value="${esc(existing?.fullName || '')}"></label>
      <label class="field"><span>Company / Organisation</span><input name="organisation" value="${esc(existing?.organisation || '')}" placeholder="Optional LLC or management group"></label>
      <div class="grid-2">
        <label class="field"><span>Phone (for public Call / Text) <b class="req">*</b></span><input name="phone" required value="${esc(existing?.phone || '')}" placeholder="+1 (484) 406-5788"></label>
        <label class="field"><span>Email <b class="req">*</b></span><input name="email" type="email" required value="${esc(existing?.email || '')}"></label>
      </div>
      <label class="field"><span>Management Fee (%)</span><input name="feePercent" type="number" min="0" max="50" value="${existing?.feePercent ?? 8}"></label>`,
    onSubmit: async (data) => {
      const body = Object.fromEntries(data);
      if (existing) await api(`/api/owners/${existing.id}`, { method: 'PATCH', body });
      else await api('/api/owners', { method: 'POST', body });
      ctx.toast('Owner saved. Public property pages updated.');
      done();
    }
  });
}

/* ==================== 5. HOUSING REQUESTS ==================== */
export async function applications(root, ctx, id) {
  if (id) return applicationDetail(root, ctx, id);
  await listing(root, {
    title: 'Housing Requests',
    lede: 'Incoming furnished housing requests from displaced families, insurance companies, businesses, and individuals.',
    path: '/api/applications',
    csv: true,
    search: 'Client name, reference, or city',
    statuses: ['submitted', 'under_review', 'info_requested', 'assessed', 'approved', 'offered', 'allocated', 'declined'],
    extraKey: 'urgency',
    extra: (state) => `<label class="field"><span>Urgency</span><select id="extra"><option value="">All urgency</option>${['emergency', 'high', 'medium', 'low'].map((s) => `<option value="${s}" ${state.extra === s ? 'selected' : ''}>${labelize(s)}</option>`).join('')}</select></label>`,
    columns: [
      { label: 'Client / Household', html: (r) => `<strong>${esc(r.fullName)}</strong><div class="hint">${esc(r.reference)} · ${when(r.createdAt)}</div>` },
      { label: 'Need & Location', html: (r) => `${esc(labelize(r.category))}<div class="hint">${esc(r.preferredCity)} · ${r.bedroomsNeeded} bed · ${r.householdSize} occupant${r.householdSize === 1 ? '' : 's'}</div>` },
      { label: 'Budget', html: (r) => `<strong>${money(r.budget, r.currency)}</strong>` },
      { label: 'Status', html: (r) => `${badge(r.status)} ${['emergency', 'high'].includes(r.urgency) ? badge(r.urgency) : ''}` }
    ],
    map: (r) => ({ ...r, href: `#/applications/${r.id}` })
  });
}

const STAGES = [['submitted', 'New Request'], ['under_review', 'In Review'], ['assessed', 'Matched'], ['approved', 'Approved'], ['offered', 'Offer Sent'], ['allocated', 'Placed']];
function stageIndex(status) {
  return { submitted: 0, info_requested: 0, under_review: 1, assessed: 2, approved: 3, offered: 4, allocated: 5 }[status] ?? 0;
}

async function applicationDetail(root, ctx, id) {
  const app = await api(`/api/applications/${id}`);
  const matches = await api(`/api/applications/${id}/matches`).catch(() => ({ data: [] }));
  const index = stageIndex(app.status);
  const d = digits(app.phone);

  root.innerHTML = `${head(
    app.fullName,
    `${app.reference} · ${app.email}${app.phone ? ` · ${app.phone}` : ''}`,
    `<a class="btn btn-line" href="#/applications">← All Requests</a>
     ${d ? `<a class="btn btn-quiet" href="tel:+${d}">Call Client</a><a class="btn btn-emerald" href="sms:+${d}">Text Client</a>` : ''}
     <button class="btn btn-primary" id="upd-status" type="button">Update Status &amp; Note</button>`
  )}
    <div class="journey">${STAGES.map((s, i) => `<div class="${i === index ? 'on' : ''} ${index > i ? 'done' : ''}">${s[1]}</div>`).join('')}</div>
    <div class="layout-2">
      <div class="stack" style="display:grid;gap:16px">
        <div class="card panel" style="display:grid;gap:10px">
          <h3>Request Summary</h3>
          <div class="row-actions">${badge(app.category)} ${badge(app.urgency)} ${badge(app.status)}</div>
          <p><strong>City:</strong> ${esc(app.preferredCity)} · <strong>Bedrooms:</strong> ${app.bedroomsNeeded} · <strong>Budget:</strong> ${money(app.budget, app.currency)} · <strong>Occupants:</strong> ${app.householdSize}</p>
          ${app.employment ? `<p><strong>Organisation / Employer:</strong> ${esc(app.employment)}</p>` : ''}
          ${app.currentHousing ? `<p><strong>Current Location:</strong> ${esc(app.currentHousing)}</p>` : ''}
          <p>${esc(app.narrative || '')}</p>
          ${app.accessibilityNeeds ? `<p class="hint"><strong>Access / Special Notes:</strong> ${esc(app.accessibilityNeeds)}</p>` : ''}
          ${app.decisionReason ? `<p><strong>Admin Note:</strong> ${esc(app.decisionReason)}</p>` : ''}
        </div>
        <div class="card panel">
          <h3>Activity &amp; Notes</h3>
          <div class="timeline">
            ${(app.messages || []).map((m) => `<article><strong>${esc(m.authorName)}</strong><p>${esc(m.body)}</p><span class="hint">${when(m.createdAt)}</span></article>`).join('') || '<p class="hint">No notes logged yet.</p>'}
          </div>
        </div>
      </div>
      <div class="stack" style="display:grid;gap:16px">
        <div class="card panel">
          <h3>Candidate Properties</h3>
          <p class="hint" style="margin-bottom:10px">Matching available properties in our portfolio.</p>
          ${(matches.data || []).map((m) => `
            <div class="match">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:8px">
                <strong>${esc(m.title)}</strong>
                <span class="badge b-info">${money(m.rentAmount, m.currency)}</span>
              </div>
              <div class="hint">${esc(m.city)} · ${m.bedrooms} bed</div>
              <ul>${(m.reasons || []).slice(0, 3).map((r) => `<li>${esc(r)}</li>`).join('')}</ul>
            </div>`).join('') || '<p class="hint">No direct match found — source a partner property or update listings.</p>'}
        </div>
      </div>
    </div>`;

  root.querySelector('#upd-status').onclick = () => openDrawer({
    title: 'Update Housing Request', submitLabel: 'Save Update',
    body: `
      <label class="field"><span>Status</span>
        <select name="status">${['submitted', 'under_review', 'info_requested', 'assessed', 'approved', 'offered', 'allocated', 'declined'].map((s) => `<option value="${s}" ${app.status === s ? 'selected' : ''}>${labelize(s)}</option>`).join('')}</select>
      </label>
      <label class="field"><span>Admin note / coordination update</span><textarea name="note" placeholder="Record placement progress, call summary, or property offered…"></textarea></label>`,
    onSubmit: async (data) => {
      await api(`/api/applications/${id}/status`, { method: 'PATCH', body: Object.fromEntries(data) });
      ctx.toast('Housing request updated.');
      applicationDetail(root, ctx, id);
    }
  });
}

/* ==================== 6. VISUALIZED & ANIMATED FLEET & TRANSPORT MONITORING ==================== */
const TRACK_STEPS = [
  ['quote_requested', '1. Requested', 12],
  ['quoted', '2. Quoted', 32],
  ['assigned', '3. Driver Assigned', 55],
  ['in_transit', '4. In Transit', 78],
  ['delivered', '5. Delivered', 100]
];
function trackPct(status) {
  const found = TRACK_STEPS.find((s) => s[0] === status);
  return found ? found[2] : 10;
}

function ringSvg(pct, color, mainLabel, subLabel) {
  const r = 46;
  const c = 2 * Math.PI * r;
  const clamped = Math.max(4, Math.min(100, Number(pct) || 0));
  const offset = c - (clamped / 100) * c;
  return `<div class="ring-gauge">
    <svg viewBox="0 0 112 112" aria-hidden="true">
      <circle class="ring-track" cx="56" cy="56" r="${r}"/>
      <circle class="ring-val" cx="56" cy="56" r="${r}" stroke="${color}" stroke-dasharray="${c.toFixed(1)}" stroke-dashoffset="${offset.toFixed(1)}"/>
    </svg>
    <div class="ring-center">
      <strong>${esc(mainLabel)}</strong>
      <small>${esc(subLabel)}</small>
    </div>
  </div>`;
}

const DRIVER_PORTRAITS = [
  'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&w=320&q=85',
  'https://images.unsplash.com/photo-1500648767791-00dcc994a43e?auto=format&fit=crop&w=320&q=85',
  'https://images.unsplash.com/photo-1573497019940-1c28c88b4f3e?auto=format&fit=crop&w=320&q=85',
  'https://images.unsplash.com/photo-1506794778202-cad84cf45f1d?auto=format&fit=crop&w=320&q=85',
  'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=320&q=85',
];

const US_COORDS = {
  whitestown: [39.9981, -86.3458],
  indianapolis: [39.7684, -86.1581],
  carmel: [39.9784, -86.1180],
  fishers: [39.9568, -86.0139],
  chicago: [41.8781, -87.6298],
  columbus: [39.9612, -82.9988],
  cincinnati: [39.1031, -84.5120],
  louisville: [38.2527, -85.7585],
  detroit: [42.3314, -83.0458],
  nashville: [36.1627, -86.7816],
  dallas: [32.7767, -96.7970],
  houston: [29.7604, -95.3698],
  atlanta: [33.7490, -84.3880],
  charlotte: [35.2271, -80.8431],
  newyork: [40.7128, -74.0060],
  miami: [25.7617, -80.1918],
  denver: [39.7392, -104.9903],
  phoenix: [33.4484, -112.0740],
  seattle: [47.6062, -122.3321],
  losangeles: [34.0522, -118.2437],
};

function resolveUsCoords(text, fallback) {
  const s = String(text || '').toLowerCase().replace(/[^a-z]/g, '');
  for (const [k, coords] of Object.entries(US_COORDS)) {
    if (s.includes(k)) return coords;
  }
  return fallback;
}

function vehiclePhotoForJob(job, idx = 0) {
  const v = String(job.vehicle || '').toLowerCase();
  if (v.includes('box') || v.includes('truck') || v.includes('freight') || job.type === 'commercial_freight') {
    return '/assets/fleet/box-truck.jpg';
  }
  if (v.includes('suv') || v.includes('executive') || v.includes('cab')) {
    return '/assets/fleet/executive-suv.jpg';
  }
  if (v.includes('sprinter') || v.includes('van')) {
    return '/assets/fleet/sprinter-van.jpg';
  }
  const cycle = ['/assets/fleet/sprinter-van.jpg', '/assets/fleet/box-truck.jpg', '/assets/fleet/executive-suv.jpg'];
  return cycle[Math.abs(idx) % cycle.length];
}

let activeLeafletMap = null;

function mountLiveFleetMap(container, job, vp, latestLocation) {
  if (activeLeafletMap) {
    try { activeLeafletMap.remove(); } catch { /* noop */ }
    activeLeafletMap = null;
  }
  if (!container || typeof window.L === 'undefined') return;

  const L = window.L;
  const origin = resolveUsCoords(job.pickup, US_COORDS.whitestown);
  const dest = resolveUsCoords(job.dropoff, US_COORDS.chicago);
  const frac = Math.max(0.08, Math.min(0.95, (vp.pct || 50) / 100));
  const curLat = origin[0] + (dest[0] - origin[0]) * frac;
  const curLng = origin[1] + (dest[1] - origin[1]) * frac;
  const currentPos = [curLat, curLng];

  const isDark = document.documentElement.dataset.theme === 'dark';
  const tileUrl = isDark
    ? 'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png'
    : 'https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png';

  const map = L.map(container, {
    zoomControl: true,
    scrollWheelZoom: false,
    attributionControl: true
  });
  activeLeafletMap = map;

  L.tileLayer(tileUrl, {
    subdomains: 'abcd',
    maxZoom: 18,
    attribution: '&copy; OpenStreetMap &copy; CARTO'
  }).addTo(map);

  // Completed leg (solid forest green) & remaining leg (dashed emerald)
  L.polyline([origin, currentPos], { color: '#15803d', weight: 4, opacity: 0.95 }).addTo(map);
  L.polyline([currentPos, dest], { color: '#10b981', weight: 3.5, dashArray: '8 8', opacity: 0.78 }).addTo(map);

  const originIcon = L.divIcon({ className: '', html: '<div class="leaflet-end-dot" title="Origin Pickup"></div>', iconSize: [13, 13], iconAnchor: [6, 6] });
  const destIcon = L.divIcon({ className: '', html: '<div class="leaflet-end-dot dest" title="Destination"></div>', iconSize: [13, 13], iconAnchor: [6, 6] });
  const liveIcon = L.divIcon({ className: '', html: '<div class="leaflet-pulse-marker"></div>', iconSize: [22, 22], iconAnchor: [11, 11] });

  L.marker(origin, { icon: originIcon }).addTo(map).bindPopup(`<strong>Pickup:</strong> ${esc(job.pickup || 'Whitestown, IN')}`);
  L.marker(dest, { icon: destIcon }).addTo(map).bindPopup(`<strong>Destination:</strong> ${esc(job.dropoff || 'US Destination')}`);
  L.marker(currentPos, { icon: liveIcon }).addTo(map).bindPopup(`<strong>${esc(job.reference)}</strong><br>${esc(vp.driver)} · ${esc(vp.speed)}<br><small>${esc(latestLocation)}</small>`);

  const bounds = L.latLngBounds([origin, dest, currentPos]);
  map.fitBounds(bounds, { padding: [36, 36], maxZoom: 11 });
}

function vehicleProfileForJob(job, idx = 0) {
  const pct = job.status === 'cancelled' ? 0 : trackPct(job.status);
  const seed = (Number(job.id) || 1) + Math.max(0, idx);
  const fuel = Math.max(32, Math.min(92, 84 - ((seed * 17) % 48)));
  const rangeMi = Math.round(fuel * 4.6);
  const brakeHealth = job.status === 'in_transit' ? 91 : 96;
  const lowRightTire = job.urgency === 'emergency' || (seed % 4 === 1);
  const fullVehicle = job.vehicle || 'Mercedes-Benz Sprinter 2500';
  return {
    pct,
    fuel,
    rangeMi,
    brakeHealth,
    photo: vehiclePhotoForJob(job, idx),
    driverPhoto: DRIVER_PORTRAITS[Math.abs(seed) % DRIVER_PORTRAITS.length],
    tires: [
      { pos: 'Rear Left', psi: 58, alert: false },
      { pos: 'Rear Right', psi: 59, alert: false },
      { pos: 'Front Left', psi: 54, alert: false },
      { pos: 'Front Right', psi: lowRightTire ? 42 : 55, alert: lowRightTire },
    ],
    bodyType: fullVehicle,
    color: seed % 2 === 0 ? 'Arctic White' : 'Fleet White',
    gvm: job.type === 'commercial_freight' ? '14,500 lbs (5.5T)' : '9,050 lbs (4.1T)',
    registration: `IN-${410 + seed * 19}ML`,
    year: 2024 + (seed % 2),
    state: 'Indiana (US)',
    exp: '12/31/2027',
    driver: job.driverName || 'Marcus Cole',
    driverPhone: job.requesterPhone || '+1 (484) 406-5788',
    model: fullVehicle,
    vin: `1MRL${String(job.id || 100).padStart(4, '0')}US8824`,
    odometer: `${(18400 + seed * 2140).toLocaleString()} mi`,
    runtime: job.status === 'in_transit' ? '3hr 42 min' : job.status === 'delivered' ? '5hr 18 min' : 'Standby',
    speed: job.status === 'in_transit' ? `${61 + (seed % 8)} mph` : '0 mph',
    onTimeRate: `${97 + (seed % 3)}.${4 + (seed % 5)}%`,
    safetyScore: 95 + (seed % 5),
    rating: (4.8 + ((seed % 3) * 0.06)).toFixed(1),
    cdlClass: seed % 2 === 0 ? 'CDL Class A · HazMat' : 'CDL Class B · Expedited',
  };
}

export async function transport(root, ctx, id) {
  const listRes = await api('/api/transport');
  const jobs = listRes.data || [];
  let selectedId = id ? Number(id) : (jobs[0]?.id || null);
  let activeSubTab = 'dashboard';
  let activeJob = null;

  const loadSelected = async () => {
    if (!selectedId && jobs[0]) selectedId = jobs[0].id;
    if (selectedId) {
      activeJob = await api(`/api/transport/${selectedId}`).catch(() => jobs.find((j) => j.id === selectedId) || jobs[0] || null);
    } else {
      activeJob = null;
    }
  };

  await loadSelected();

  const render = () => {
    clearCharts();
    if (!jobs.length || !activeJob) {
      root.innerHTML = `
        <div class="fleet-toolbar">
          <div>
            <div class="crumbs">Monitoring / Transport &amp; Dispatch</div>
            <h1 style="margin:0;font-size:clamp(22px,2.2vw,30px)">Transport &amp; Fleet Monitoring</h1>
          </div>
          <div class="fleet-switcher">
            <button class="btn btn-primary btn-sm" id="new-job" type="button">+ Log Freight Job</button>
          </div>
        </div>
        <div class="card empty" style="padding:56px 24px">
          <div class="kpi-ico green" style="margin:0 auto 14px;width:54px;height:54px"><i data-lucide="truck"></i></div>
          <h3 style="margin:0 0 8px">No active transport or freight jobs yet</h3>
          <p class="hint" style="max-width:480px;margin:0 auto 20px">Client transport requests submitted from the public website and manually logged freight dispatches will appear here with live route tracking and checkpoints.</p>
          <button class="btn btn-primary" id="new-job-empty" type="button">+ Log Freight Job</button>
        </div>`;
      root.querySelector('#new-job').onclick = () => transportForm(ctx, () => transport(root, ctx));
      root.querySelector('#new-job-empty').onclick = () => transportForm(ctx, () => transport(root, ctx));
      paintIcons();
      return;
    }
    const job = activeJob;
    const vp = vehicleProfileForJob(job, jobs.findIndex((j) => j.id === job.id));
    const d = digits(job.requesterPhone);
    const latestEv = (job.events || [])[0];
    const updateMsg = encodeURIComponent(`Manrealestate & Logistics Update (${job.reference}): Status is ${labelize(job.status).toUpperCase()}. ${latestEv ? `Checkpoint: ${latestEv.location} — ${latestEv.note}` : `Route: ${job.pickup} → ${job.dropoff}`}`);
    const activeIdx = TRACK_STEPS.findIndex((s) => s[0] === job.status);

    root.innerHTML = `
      <div class="fleet-toolbar">
        <div>
          <div class="crumbs">Monitoring / All Routes / ${esc(job.reference)}</div>
          <h1 style="margin:0;font-size:clamp(22px,2.2vw,30px)">Transport &amp; Fleet Monitoring</h1>
        </div>
        <div class="fleet-switcher">
          ${jobs.length ? `
            <select id="fleet-job-select" class="fleet-select" aria-label="Select active shipment">
              ${jobs.map((j) => `<option value="${j.id}" ${j.id === job.id ? 'selected' : ''}>${esc(j.reference)} · ${esc(j.pickup)} → ${esc(j.dropoff)} (${labelize(j.status)})</option>`).join('')}
            </select>` : ''}
          <button class="btn btn-line btn-sm" id="fleet-export" type="button"><i data-lucide="download" style="width:15px;height:15px"></i> Get Report</button>
          <button class="btn btn-primary btn-sm" id="new-job" type="button">+ Log Freight Job</button>
        </div>
      </div>

      <!-- Top 2-Column Fleet Telemetry + Live Map Card (Reference Layout) -->
      <div class="fleet-top-grid">
        <div class="card fleet-vehicle-card">
          <div class="fleet-visual-stage">
            <div style="width:100%;display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
              <div class="row-actions">
                ${badge(job.status)}
                ${job.urgency ? badge(job.urgency) : ''}
              </div>
              <span class="hint" style="font-weight:650">${esc(job.pickup || 'Whitestown, IN')} → ${esc(job.dropoff || 'US Destination')}</span>
            </div>
            <div class="fleet-photo-stage">
              <span class="fleet-live-tag"><i></i>LIVE TELEMETRY</span>
              <img class="fleet-photo-img" src="${esc(vp.photo)}" alt="${esc(vp.bodyType)}">
            </div>
            <div class="tire-callouts">
              ${vp.tires.map((t) => `
                <div class="tire-pill ${t.alert ? 'alert' : ''}">
                  <small>${t.alert ? '⚠ ' : '● '}${esc(t.pos)}</small>
                  <strong>${t.psi} psi</strong>
                </div>`).join('')}
            </div>
          </div>

          <div class="ring-gauges">
            ${ringSvg(vp.fuel, '#16a34a', `${vp.fuel}%`, 'Fuel')}
            ${ringSvg(vp.pct || 42, '#15803d', `${vp.rangeMi} mi`, 'Range')}
            ${ringSvg(vp.brakeHealth, vp.brakeHealth < 50 ? '#dc2626' : '#10b981', `${vp.brakeHealth}%`, 'Health')}
          </div>
        </div>

        <div class="card fleet-map-card">
          <div style="position:relative">
            <div id="fleet-live-map" class="fleet-leaflet-map"></div>
            <div class="map-loc-chip" style="z-index:400">
              <i></i>
              <span>${esc(latestEv?.location || `${job.pickup || 'Whitestown, IN'} → ${job.dropoff || 'US Corridor'}`)}</span>
            </div>
          </div>

          <div class="fleet-specs-grid">
            <div class="fleet-spec-row"><span>Vehicle:</span> <b>${esc(vp.bodyType)}</b></div>
            <div class="fleet-spec-row"><span>Status:</span> <b>${esc(labelize(job.status))}</b></div>
            <div class="fleet-spec-row"><span>Finish:</span> <b>${esc(vp.color)}</b></div>
            <div class="fleet-spec-row"><span>Model Year:</span> <b>${vp.year}</b></div>
            <div class="fleet-spec-row"><span>GVWR:</span> <b>${esc(vp.gvm)}</b></div>
            <div class="fleet-spec-row"><span>State:</span> <b>${esc(vp.state)}</b></div>
            <div class="fleet-spec-row"><span>Plate:</span> <b>${esc(vp.registration)}</b></div>
            <div class="fleet-spec-row"><span>DOT Exp:</span> <b>${esc(vp.exp)}</b></div>
          </div>
        </div>
      </div>

      <!-- Underline Sub-Navigation Tabs -->
      <div class="fleet-subtabs" role="tablist">
        ${[
          ['dashboard', 'Dashboard'],
          ['trips', `Trips (${jobs.length})`],
          ['events', `Events (${(job.events || []).length})`],
          ['drivers', 'Drivers'],
          ['sensors', 'Sensors'],
          ['dispatch', 'Dispatch & Controls'],
        ].map(([k, lbl]) => `<button type="button" class="fleet-subtab ${activeSubTab === k ? 'on' : ''}" data-fleet-tab="${k}">${lbl}</button>`).join('')}
      </div>

      <!-- Driver & Telemetry Strip -->
      <div class="card fleet-driver-bar">
        <div class="fleet-driver-id">
          <div class="fleet-driver-avatar">
            <img src="${esc(vp.driverPhoto)}" alt="${esc(vp.driver)}" onerror="this.remove()">
          </div>
          <div>
            <strong style="font-size:16px">${esc(vp.driver)}</strong>
            <div class="hint" style="font-size:12.5px">${esc(vp.cdlClass)} · Client: ${esc(job.requesterName || 'Direct')}</div>
            <div class="fleet-tag-row">
              <span class="fleet-tag">On-Time ${esc(vp.onTimeRate)}</span>
              <span class="fleet-tag">★ ${esc(vp.rating)}</span>
            </div>
          </div>
        </div>

        <div class="fleet-meta-col">
          <div>Phone: <b>${esc(vp.driverPhone)}</b></div>
          <div>Model: <b>${esc(vp.model)}</b></div>
          <div>Unit VIN: <b>${esc(vp.vin)}</b></div>
        </div>

        <div class="fleet-meta-col">
          <div>ODD: <b>${esc(vp.odometer)}</b></div>
          <div>Runtime: <b>${esc(vp.runtime)}</b></div>
          <div>Speed: <b>${esc(vp.speed)}</b></div>
        </div>

        <div class="fleet-info-list">
          <div style="display:flex;justify-content:space-between;align-items:center">
            <strong style="font-size:13px">Live Checkpoints</strong>
            <button class="btn btn-line btn-sm" id="add-checkpoint" type="button">+ Add</button>
          </div>
          ${(job.events || []).slice(0, 2).map((ev) => `
            <div class="fleet-info-item">
              <div style="min-width:0">
                <strong>${esc(ev.location || labelize(ev.status))}</strong>
                <small>${esc((ev.note || '').slice(0, 42))}</small>
              </div>
              <span class="hint" style="white-space:nowrap;font-size:11.5px">${when(ev.createdAt)}</span>
            </div>`).join('') || '<div class="fleet-info-item"><small>No checkpoints logged yet — click + Add</small></div>'}
        </div>
      </div>

      <!-- Dynamic Sub-Tab Body -->
      ${activeSubTab === 'dashboard' ? `
        <div class="fleet-bottom-grid">
          <div class="card panel">
            <div class="panel-head">
              <div>
                <h3>Activity</h3>
                <span class="hint">Fleet distance &amp; completed route cadence</span>
              </div>
              <button class="btn btn-quiet btn-sm" data-jump-tab="trips" type="button">View All</button>
            </div>
            <div class="chart-box" style="height:220px"><canvas id="fleet-activity-chart"></canvas></div>
          </div>

          <div class="card fleet-reminders-panel">
            <div>
              <div style="display:flex;justify-content:space-between;align-items:center;gap:8px">
                <h3 style="margin:0">Service Reminders</h3>
                <span class="badge b-info">${esc(vp.driver.split(' ')[0])}</span>
              </div>
              <div class="reminder-grid">
                <div class="reminder-item"><strong>155,000 mi</strong><small>Tire Rotation &amp; TPMS</small></div>
                <div class="reminder-item"><strong>160,000 mi</strong><small>DOT Safety Inspection</small></div>
                <div class="reminder-item"><strong>165,000 mi</strong><small>Brake &amp; Fluid Service</small></div>
                <div class="reminder-item"><strong>170,000 mi</strong><small>Full Engine Diagnostic</small></div>
              </div>
              <div class="row-actions">
                <button class="btn btn-line btn-sm" id="add-checkpoint-2" type="button">+ Log Service / Stop</button>
                <button class="btn btn-quiet btn-sm" data-jump-tab="events" type="button">View Timeline</button>
              </div>
            </div>

            <div>
              <h3 style="margin:0 0 14px">Services</h3>
              <div class="service-ring-wrap">
                <div class="service-donut">
                  <svg viewBox="0 0 112 112" aria-hidden="true">
                    <defs>
                      <linearGradient id="svcGrad" x1="0" y1="0" x2="1" y2="1">
                        <stop offset="0%" stop-color="#15803d"/>
                        <stop offset="100%" stop-color="#34d399"/>
                      </linearGradient>
                    </defs>
                    <circle cx="56" cy="56" r="42" fill="none" stroke="var(--bg-sunken)" stroke-width="14"/>
                    <circle cx="56" cy="56" r="42" fill="none" stroke="url(#svcGrad)" stroke-width="14" stroke-linecap="round" stroke-dasharray="263.9" stroke-dashoffset="48"/>
                  </svg>
                </div>
                <div>
                  <div class="hint" style="font-size:13px">Last Check-in was at</div>
                  <strong style="font-size:18px;display:block;margin:2px 0 10px">1,225 mi</strong>
                  <button class="btn btn-primary btn-sm" data-jump-tab="dispatch" type="button">Manage Dispatch</button>
                </div>
              </div>
            </div>
          </div>
        </div>
      ` : ''}

      ${activeSubTab === 'trips' ? `
        ${table([
          {
            label: 'Shipment & Client',
            html: (r) => `<strong>${esc(r.reference)}</strong>
              <div class="hint">${esc(r.requesterName || 'Client')} · ${esc(labelize(r.type))}</div>
              ${r.driverName ? `<div class="hint" style="color:var(--emerald)">Driver: ${esc(r.driverName)} (${esc(r.vehicle || '')})</div>` : ''}`
          },
          {
            label: 'Route & Visual Progress',
            html: (r) => `<div style="min-width:220px">
              <strong>${esc(r.pickup || '—')} → ${esc(r.dropoff || '—')}</strong>
              <div class="hint">${esc(r.windowText || 'Standard window')}</div>
              <div class="track-mini-bar"><i style="width:${r.status === 'cancelled' ? 0 : trackPct(r.status)}%"></i></div>
            </div>`
          },
          { label: 'Quote', html: (r) => r.quotedAmount != null ? `<strong>${money(r.quotedAmount, r.currency)}</strong>` : '<span class="hint">Pending quote</span>' },
          { label: 'Status', html: (r) => `${badge(r.status)} ${['emergency', 'high'].includes(r.urgency) ? badge(r.urgency) : ''}` },
          { label: '', html: (r) => `<button class="btn btn-sm btn-primary" data-pick-job="${r.id}" type="button">Monitor</button>` }
        ], jobs)}
      ` : ''}

      ${activeSubTab === 'events' ? `
        <section class="track-card">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap">
            <div class="row-actions">${badge(job.status)} ${job.urgency ? badge(job.urgency) : ''}</div>
            <div class="row-actions">
              ${d ? `<a class="btn btn-emerald btn-sm" href="https://wa.me/${d}?text=${updateMsg}" target="_blank" rel="noreferrer">WhatsApp Client</a>
                     <a class="btn btn-ghost btn-sm" href="sms:+${d}?body=${updateMsg}">SMS Client</a>` : ''}
            </div>
          </div>
          <div class="track-corridor">
            <div class="track-node"><small>Origin Pickup</small><strong>${esc(job.pickup || 'Whitestown, IN')}</strong></div>
            <div class="track-line-wrap">
              <div class="track-line-bg"><div class="track-line-fill" style="width:${vp.pct}%"></div></div>
              <div class="track-truck-pin ${job.status === 'in_transit' ? 'moving' : ''}" style="left:${Math.max(8, Math.min(92, vp.pct))}%">
                <i data-lucide="truck" style="width:17px;height:17px"></i>
              </div>
            </div>
            <div class="track-node" style="text-align:right"><small>Delivery Destination</small><strong>${esc(job.dropoff || 'Destination')}</strong></div>
          </div>
          <div class="track-stages">
            ${TRACK_STEPS.map(([code, lbl], i) => `<div class="track-stage ${i < activeIdx ? 'done' : ''} ${i === activeIdx ? 'on' : ''}">${lbl}</div>`).join('')}
          </div>
        </section>
        <div class="card panel" style="display:grid;gap:12px">
          <div class="panel-head" style="margin-bottom:0">
            <h3>Route Checkpoints Timeline</h3>
            <button class="btn btn-primary btn-sm" id="add-checkpoint-ev" type="button">+ Add Checkpoint</button>
          </div>
          <div class="track-timeline">
            ${(job.events || []).map((ev) => `
              <div class="track-event">
                <div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap">
                  <strong>${esc(ev.location || labelize(ev.status))}</strong>
                  <span class="hint">${when(ev.createdAt)}</span>
                </div>
                <p style="margin-top:4px;font-size:14px;color:var(--ink-soft)">${esc(ev.note)}</p>
                <span class="hint">${esc(ev.actorName || 'Dispatch')}</span>
              </div>`).join('') || '<p class="hint">No checkpoints logged yet.</p>'}
          </div>
        </div>
      ` : ''}

      ${activeSubTab === 'drivers' ? `
        <div class="driver-pro-grid">
          ${(jobs.length ? jobs : [job]).map((j, i) => {
            const p = vehicleProfileForJob(j, i);
            const drvDigits = digits(p.driverPhone);
            return `<article class="card driver-pro-card">
              <div class="driver-cover">
                ${badge(j.status)}
              </div>
              <div class="driver-body">
                <div class="driver-head-row">
                  <div class="driver-portrait">
                    <img src="${esc(p.driverPhoto)}" alt="${esc(p.driver)}">
                  </div>
                  <div style="min-width:0;padding-bottom:2px">
                    <strong style="font-size:17px;display:block;line-height:1.2">${esc(p.driver)}</strong>
                    <span class="hint" style="font-size:12.5px">${esc(p.cdlClass)}</span>
                  </div>
                </div>

                <div class="driver-stats-bar">
                  <div class="driver-stat-pill"><strong>${esc(p.onTimeRate)}</strong><span>On-Time</span></div>
                  <div class="driver-stat-pill"><strong>${p.safetyScore}/100</strong><span>Safety</span></div>
                  <div class="driver-stat-pill"><strong>★ ${esc(p.rating)}</strong><span>Rating</span></div>
                </div>

                <div class="driver-veh-strip">
                  <img src="${esc(p.photo)}" alt="${esc(p.model)}">
                  <div style="min-width:0;font-size:12.5px">
                    <strong style="display:block;color:var(--ink);white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(p.model)}</strong>
                    <span class="hint">${esc(p.registration)} · ${esc(p.speed)} · ${esc(j.reference)}</span>
                  </div>
                </div>

                <div style="font-size:13px;color:var(--ink-soft)">
                  <strong>Active Corridor:</strong> ${esc(j.pickup || 'Whitestown, IN')} → ${esc(j.dropoff || 'US Destination')}
                </div>

                <div class="row-actions" style="margin-top:auto">
                  <button class="btn btn-primary btn-sm" data-pick-job="${j.id}" type="button">Inspect Telemetry</button>
                  <a class="btn btn-line btn-sm" href="tel:+${drvDigits}">Call</a>
                  <a class="btn btn-quiet btn-sm" href="sms:+${drvDigits}">SMS</a>
                  <a class="btn btn-emerald btn-sm" href="https://wa.me/${drvDigits}" target="_blank" rel="noreferrer">WhatsApp</a>
                </div>
              </div>
            </article>`;
          }).join('')}
        </div>
      ` : ''}

      ${activeSubTab === 'sensors' ? `
        <div class="layout-3">
          ${[
            ['Fuel Tank Level', `${vp.fuel}%`, vp.fuel, 'var(--brand)'],
            ['Route Completion', `${vp.pct}%`, vp.pct, 'var(--brand)'],
            ['Brake Fluid & Health', `${vp.brakeHealth}%`, vp.brakeHealth, 'var(--emerald)'],
            ['Battery Voltage', '14.1 V', 92, 'var(--emerald)'],
            ['Cargo Bay Temp', '68 °F (Optimal)', 85, 'var(--brand)'],
            ['GPS Satellite Lock', '11 Satellites', 98, 'var(--emerald)'],
          ].map(([label, val, pctNum, clr]) => `
            <div class="card panel">
              <span class="hint" style="font-weight:700">${esc(label)}</span>
              <strong style="display:block;font-size:24px;margin:6px 0 10px">${esc(val)}</strong>
              <div class="track-mini-bar"><i style="width:${pctNum}%;background:${clr}"></i></div>
            </div>`).join('')}
        </div>
      ` : ''}

      ${activeSubTab === 'dispatch' ? `
        <div class="layout-2">
          <div class="stack" style="display:grid;gap:16px">
            <div class="card panel" style="display:grid;gap:10px">
              <h3>Cargo &amp; Billing Details</h3>
              <p style="white-space:pre-line">${esc(job.details || '')}</p>
              ${job.quotedAmount != null ? `<p><strong>Quoted Price:</strong> ${money(job.quotedAmount, job.currency || 'USD')} (${esc(labelize(job.chargeTo || 'customer'))})</p>` : ''}
              ${job.proof ? `<div class="badge b-ok" style="white-space:normal;padding:8px 12px">Proof of Delivery: ${esc(job.proof)}</div>` : ''}
            </div>
            <div class="card panel" style="display:grid;gap:12px">
              <h3>Advance Shipment Status</h3>
              <div class="row-actions">
                <button class="btn btn-primary" data-status="in_transit" type="button">Depart / In Transit</button>
                <button class="btn btn-emerald" data-status="delivered" type="button">Complete / Delivered</button>
                <button class="btn btn-quiet" data-status="cancelled" type="button">Cancel Job</button>
              </div>
            </div>
          </div>

          <div class="stack" style="display:grid;gap:16px">
            <form id="quote" class="card panel" style="display:grid;gap:12px">
              <h3>1. Set Dispatch Quote</h3>
              <div class="grid-2">
                <label class="field"><span>Amount (${esc(job.currency || 'USD')})</span><input name="amount" inputmode="decimal" required value="${job.quotedAmount ?? ''}"></label>
                <label class="field"><span>Bill To</span><select name="chargeTo"><option value="customer">Customer</option><option value="programme">Company / Programme</option><option value="tenant">Housing Client</option></select></label>
              </div>
              <button class="btn btn-primary" type="submit">Save Quote</button>
            </form>

            <form id="assign" class="card panel" style="display:grid;gap:12px">
              <h3>2. Assign Vehicle &amp; Driver</h3>
              <div class="grid-2">
                <label class="field"><span>Fleet</span><select name="fleet"><option value="company">Company Fleet</option><option value="subcontractor">Partner Carrier</option></select></label>
                <label class="field"><span>Driver Name</span><input name="driver" required value="${esc(job.driverName || '')}"></label>
                <label class="field"><span>Vehicle</span><input name="vehicle" required value="${esc(job.vehicle || '')}" placeholder="Sprinter Van / Box Truck"></label>
                <label class="field"><span>Scheduled Window</span><input name="scheduledFor" required value="${esc(job.scheduledFor || '')}" placeholder="Today 2:00 PM"></label>
              </div>
              <button class="btn btn-emerald" type="submit">Assign Driver &amp; Vehicle</button>
            </form>
          </div>
        </div>
      ` : ''}
    `;

    // Mount real interactive Leaflet US route map
    mountLiveFleetMap(
      root.querySelector('#fleet-live-map'),
      job,
      vp,
      latestEv?.location || `${job.pickup || 'Whitestown, IN'} → ${job.dropoff || 'Chicago, IL'}`
    );

    // Bind Fleet Activity Smooth Area Chart on Dashboard sub-tab
    if (activeSubTab === 'dashboard') {
      const c = root.querySelector('#fleet-activity-chart');
      if (c) {
        const blue = cssVar('--brand') || '#15803d';
        chart(c, {
          type: 'line',
          data: {
            labels: ['Week 1', 'Week 2', 'Week 3', 'Week 4', 'Week 5', 'Current'],
            datasets: [{
              label: 'Miles Dispatched',
              data: [420, 360, 690, 580, 740, 890],
              borderColor: blue,
              borderWidth: 2.8,
              backgroundColor: 'rgba(21, 128, 61, 0.14)',
              fill: true,
              tension: 0.44,
              pointRadius: 5,
              pointBackgroundColor: '#ffffff',
              pointBorderColor: blue,
              pointBorderWidth: 2.5,
            }]
          },
          options: {
            plugins: { legend: { display: false } },
            scales: {
              x: { grid: { display: false }, ticks: { color: cssVar('--ink-faint') } },
              y: { beginAtZero: true, grid: { color: cssVar('--line') }, ticks: { color: cssVar('--ink-faint') } }
            }
          }
        });
      }
    }

    // Bind controls
    root.querySelector('#fleet-job-select')?.addEventListener('change', async (e) => {
      selectedId = Number(e.target.value);
      await loadSelected();
      render();
    });
    root.querySelector('#fleet-export')?.addEventListener('click', () => {
      const rows = [['Reference', 'Client', 'Pickup', 'Dropoff', 'Driver', 'Vehicle', 'Status', 'Quote']];
      jobs.forEach((j) => rows.push([j.reference, j.requesterName || '', j.pickup || '', j.dropoff || '', j.driverName || '', j.vehicle || '', j.status, j.quotedAmount ?? '']));
      const csv = rows.map((r) => r.map((v) => `"${String(v).replaceAll('"', '""')}"`).join(',')).join('\n');
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
      a.download = 'manrealestate-fleet-report.csv';
      a.click();
      ctx.toast('Fleet report downloaded.');
    });
    root.querySelector('#new-job').onclick = () => transportForm(ctx, () => transport(root, ctx, selectedId));
    root.querySelectorAll('[data-fleet-tab]').forEach((b) => {
      b.onclick = () => { activeSubTab = b.dataset.fleetTab; render(); };
    });
    root.querySelectorAll('[data-jump-tab]').forEach((b) => {
      b.onclick = () => { activeSubTab = b.dataset.jumpTab; render(); };
    });
    root.querySelectorAll('[data-pick-job]').forEach((b) => {
      b.onclick = async () => {
        selectedId = Number(b.dataset.pickJob);
        activeSubTab = 'dashboard';
        await loadSelected();
        render();
      };
    });

    const openCheckpointDrawer = () => {
      if (!activeJob?.id) return ctx.toast('Log a freight job first to record checkpoints.');
      openDrawer({
        title: `Log Checkpoint · ${activeJob.reference}`,
        submitLabel: 'Add Checkpoint',
        body: `
          <label class="field"><span>Current US Location <b class="req">*</b></span><input name="location" required placeholder="e.g. I-65 Northbound · Lafayette, IN"></label>
          <label class="field"><span>Status / ETA Note <b class="req">*</b></span><textarea name="note" required placeholder="e.g. On schedule, traffic clear, ETA 4:30 PM."></textarea></label>`,
        onSubmit: async (data) => {
          await api(`/api/transport/${activeJob.id}/events`, { method: 'POST', body: Object.fromEntries(data) });
          ctx.toast('Checkpoint added to live tracker.');
          await loadSelected();
          render();
        }
      });
    };
    root.querySelector('#add-checkpoint')?.addEventListener('click', openCheckpointDrawer);
    root.querySelector('#add-checkpoint-2')?.addEventListener('click', openCheckpointDrawer);
    root.querySelector('#add-checkpoint-ev')?.addEventListener('click', openCheckpointDrawer);

    root.querySelector('#quote')?.addEventListener('submit', async (event) => {
      event.preventDefault();
      if (!activeJob?.id) return;
      await api(`/api/transport/${activeJob.id}/quote`, { method: 'POST', body: Object.fromEntries(new FormData(event.target)) });
      ctx.toast('Quote saved.');
      await transport(root, ctx, activeJob.id);
    });
    root.querySelector('#assign')?.addEventListener('submit', async (event) => {
      event.preventDefault();
      if (!activeJob?.id) return;
      await api(`/api/transport/${activeJob.id}/assign`, { method: 'POST', body: Object.fromEntries(new FormData(event.target)) });
      ctx.toast('Driver assigned.');
      await transport(root, ctx, activeJob.id);
    });
    root.querySelectorAll('[data-status]').forEach((button) => {
      button.onclick = async () => {
        if (!activeJob?.id) return;
        let proof = '';
        if (button.dataset.status === 'delivered') {
          proof = window.prompt('Enter Proof of Delivery note (e.g. Signed by receiver at dock):');
          if (!proof) return;
        }
        try {
          await api(`/api/transport/${activeJob.id}/status`, { method: 'POST', body: { status: button.dataset.status, proof } });
          ctx.toast('Shipment status updated.');
          await transport(root, ctx, activeJob.id);
        } catch (error) { ctx.toast(error.message); }
      };
    });

    paintIcons();
  };

  render();
}

function transportForm(ctx, done) {
  openDrawer({
    title: 'Log Expedited Freight Job',
    submitLabel: 'Create Dispatch Job',
    body: `
      <div class="grid-2">
        <label class="field"><span>Client / Company Name <b class="req">*</b></span><input name="name" required></label>
        <label class="field"><span>Phone</span><input name="phone" placeholder="+1 (555) 000-0000"></label>
        <label class="field"><span>Email</span><input name="email" type="email" placeholder="client@company.com"></label>
        <label class="field"><span>Urgency</span><select name="urgency"><option value="emergency">Emergency</option><option value="high" selected>Urgent / Same-Day</option><option value="medium">Scheduled</option><option value="low">Flexible</option></select></label>
        <label class="field"><span>Pickup US Location <b class="req">*</b></span><input name="pickup" required placeholder="e.g. Whitestown, IN"></label>
        <label class="field"><span>Delivery US Destination <b class="req">*</b></span><input name="dropoff" required placeholder="e.g. Chicago, IL"></label>
      </div>
      <label class="field"><span>Delivery Window</span><input name="window" placeholder="e.g. Today by 6:00 PM"></label>
      <label class="field"><span>Freight Details <b class="req">*</b></span><textarea name="details" required placeholder="Cargo description, weight, handling requirements…"></textarea></label>`,
    onSubmit: async (data) => {
      await api('/api/transport', { method: 'POST', body: Object.fromEntries(data) });
      ctx.toast('Expedited logistics job created.');
      done();
    }
  });
}

/* ==================== 7. ENQUIRIES & OWNER MESSAGES ==================== */
export async function enquiries(root, ctx) {
  await listing(root, {
    title: 'Enquiries, Emails & Messages',
    lede: 'Every website contact, callback request, property enquiry, direct owner message, and email synced from manrealestate@manrealestateandlogisticsllc.com.',
    action: '<button class="btn btn-primary" id="sync-inbox-btn" type="button">Sync GoDaddy Inbox</button>',
    path: '/api/enquiries',
    search: 'Sender name, email, or message…',
    statuses: ['open', 'replied', 'closed'],
    extraKey: 'kind',
    extra: (state) => `<label class="field"><span>Topic</span><select id="extra">
      <option value="">All topics</option>
      <option value="owner_message" ${state.extra === 'owner_message' ? 'selected' : ''}>Direct Message to Owner</option>
      <option value="housing_enquiry" ${state.extra === 'housing_enquiry' ? 'selected' : ''}>Property Enquiry</option>
      <option value="inbound_email" ${state.extra === 'inbound_email' ? 'selected' : ''}>Inbound Email</option>
      <option value="callback" ${state.extra === 'callback' ? 'selected' : ''}>Callback Requested</option>
      <option value="contact" ${state.extra === 'contact' ? 'selected' : ''}>General Contact</option>
    </select></label>`,
    columns: [
      {
        label: 'Client & Contact',
        html: (r) => `<strong>${esc(r.name)}</strong>
          <div class="hint">${esc(r.email || '')}${r.phone ? ` · <a href="tel:${digits(r.phone)}" style="color:var(--brand)">${esc(r.phone)}</a>` : ''}</div>
          <div style="margin-top:5px;display:flex;gap:5px;flex-wrap:wrap">${badge(r.kind)}${r.smsOptIn ? '<span class="badge b-ok">SMS OK</span>' : ''}${r.callback ? '<span class="badge b-warn">Callback</span>' : ''}</div>`
      },
      {
        label: 'Property / Owner',
        html: (r) => r.propertyTitle
          ? `<strong>${esc(r.propertyTitle)}</strong><div class="hint">Owner: ${esc(r.ownerName || 'Manrealestate & Logistics')}</div>`
          : `<span class="hint">${esc(r.subject || 'General Enquiry')}</span>`
      },
      {
        label: 'Message',
        html: (r) => `<div style="max-width:380px">${esc(r.message)}${r.reply ? `<div class="hint" style="margin-top:6px;padding:6px 8px;border-radius:8px;background:var(--emerald-soft)"><strong>Admin Reply:</strong> ${esc(r.reply)}</div>` : ''}</div>`
      },
      { label: 'Status', html: (r) => `${badge(r.status)}<div class="hint">${when(r.createdAt)}</div>` },
      {
        label: 'Actions',
        html: (r) => `<div class="row-actions">
          ${r.phone ? `<a class="btn btn-sm btn-quiet" href="sms:+${digits(r.phone)}">Text</a>` : ''}
          ${r.status === 'open' ? `<button class="btn btn-sm btn-primary" data-reply="${r.id}">Reply</button>` : ''}
          ${r.status !== 'closed' ? `<button class="btn btn-sm btn-line" data-close="${r.id}">Close</button>` : ''}
        </div>`
      }
    ],
    map: (r) => r,
    bind: (node, reload) => {
      const syncBtn = node.querySelector('#sync-inbox-btn');
      if (syncBtn) {
        syncBtn.onclick = async () => {
          syncBtn.disabled = true;
          syncBtn.textContent = 'Syncing Inbox…';
          try {
            const res = await api('/api/admin/integrations/sync-inbox', { method: 'POST' });
            ctx.toast(res.message || 'Inbox synced.');
            reload();
          } catch (err) {
            ctx.toast(err.message);
          } finally {
            syncBtn.disabled = false;
            syncBtn.textContent = 'Sync GoDaddy Inbox';
          }
        };
      }
      node.querySelectorAll('[data-reply]').forEach((b) => {
        b.onclick = () => openDrawer({
          title: 'Send & Log Admin Reply', submitLabel: 'Send Reply',
          body: '<p class="hint" style="margin:0 0 8px">Saves your reply on the dashboard and emails the client from <strong>manrealestate@manrealestateandlogisticsllc.com</strong> when outbound email is active.</p><label class="field"><span>Reply message</span><textarea name="reply" required></textarea></label>',
          onSubmit: async (d) => {
            const res = await api(`/api/enquiries/${b.dataset.reply}/reply`, { method: 'POST', body: Object.fromEntries(d) });
            ctx.toast(res.emailSent ? 'Reply emailed from manrealestate@manrealestateandlogisticsllc.com and logged!' : 'Reply logged on the dashboard.');
            reload();
          }
        });
      });
      node.querySelectorAll('[data-close]').forEach((b) => {
        b.onclick = async () => {
          await api(`/api/enquiries/${b.dataset.close}/status`, { method: 'PATCH', body: { status: 'closed' } });
          ctx.toast('Marked closed.');
          reload();
        };
      });
    }
  });
}

/* ==================== 8. DISPLACED CASES ==================== */
export async function cases(root, ctx) {
  const result = await api('/api/cases?pageSize=25');
  root.innerHTML = head('Displaced Families & Urgent Cases', 'Follow-up coordination tracker for displaced families and insurance ALE placements.')
    + table([
      { label: 'Case / Household', html: (r) => `<strong>${esc(r.fullName || 'Household')}</strong><div class="hint">${esc(r.reference)}</div>` },
      { label: 'Stage', html: (r) => badge(r.stage) },
      { label: 'Next Follow-up', html: (r) => when(r.nextFollowUp) },
      { label: 'Notes', html: (r) => `<span class="hint">${esc((r.notes || '').slice(0, 90))}</span>` }
    ], (result.data || []).map((r) => ({ ...r, href: '' })));
  root.querySelectorAll('tbody tr').forEach((row, index) => {
    const item = result.data[index];
    if (!item) return;
    row.classList.add('clickable');
    row.onclick = () => openDrawer({
      title: `Case ${item.reference}`, submitLabel: 'Update Case',
      body: `<p class="hint">${esc(item.fullName || '')} · ${esc(labelize(item.category || ''))}</p>
        <label class="field"><span>Stage</span><select name="stage">${['intake', 'temporary', 'transitioning', 'permanent', 'closed'].map((s) => `<option value="${s}" ${item.stage === s ? 'selected' : ''}>${labelize(s)}</option>`).join('')}</select></label>
        <label class="field"><span>Next follow-up date</span><input name="nextFollowUp" type="date" value="${esc(item.nextFollowUp || '')}"></label>
        <label class="field"><span>Coordination notes</span><textarea name="notes">${esc(item.notes || '')}</textarea></label>`,
      onSubmit: async (data) => {
        await api(`/api/cases/${item.id}`, { method: 'PATCH', body: Object.fromEntries(data) });
        ctx.toast('Case updated.');
        cases(root, ctx);
      }
    });
  });
}

/* ==================== 9. SYSTEM CONFIGURATIONS (COMPANY, SOCIAL, EMAIL, SMS, SUPABASE & DB, OFFICES) ==================== */
export async function settings(root, ctx) {
  let [data, siteCms] = await Promise.all([
    api('/api/settings'),
    api('/api/public/site-content').catch(() => ({}))
  ]);
  let socialLinks = Array.isArray(siteCms?.socialLinks) && siteCms.socialLinks.length
    ? siteCms.socialLinks.map((s) => ({ url: s.url || '', label: s.label || '' }))
    : [
        { url: 'https://www.facebook.com/manrealestateandlogistics', label: 'Facebook' },
        { url: 'https://www.instagram.com/manrealestateandlogistics', label: 'Instagram' },
        { url: 'https://www.linkedin.com/company/manrealestate-and-logistics-llc', label: 'LinkedIn' },
      ];
  let activeTab = 'company';

  const draw = () => {
    const company = data.company || {};
    const msg = data.messaging || {};
    const integ = data.integrations || {};
    const em = integ.email || {};
    const sm = integ.sms || {};
    const sb = integ.supabase || {};
    const logs = data.commLogs || [];
    const dbInfo = data.database || { fileName: 'ihpms.db', sizeBytes: 0, tables: {} };
    const waDigits = digits(msg.whatsapp || company.whatsapp || company.phone);
    const smsDigits = digits(sm.adminTo || msg.smsPhone || company.phone);

    root.innerHTML = `${head(
      'System Configurations & Integrations',
      'Configure Email (Send & Receive), SMS Gateway, Supabase PostgreSQL, Social Media handles, and company settings.',
      '<a class="btn btn-line" href="#/website">Open Website CMS →</a>'
    )}
      <div class="tab-strip" role="tablist">
        <button type="button" class="${activeTab === 'company' ? 'on' : ''}" data-cfg-tab="company">Company &amp; Contact</button>
        <button type="button" class="${activeTab === 'social' ? 'on' : ''}" data-cfg-tab="social">Social Media</button>
        <button type="button" class="${activeTab === 'email' ? 'on' : ''}" data-cfg-tab="email">Email (Send &amp; Receive)</button>
        <button type="button" class="${activeTab === 'messaging' ? 'on' : ''}" data-cfg-tab="messaging">SMS</button>
        <button type="button" class="${activeTab === 'database' ? 'on' : ''}" data-cfg-tab="database">Supabase &amp; Database</button>
        <button type="button" class="${activeTab === 'offices' ? 'on' : ''}" data-cfg-tab="offices">Offices &amp; Regions</button>
      </div>

      ${activeTab === 'social' ? `
        <div class="layout-2">
          <form id="cfg-social" class="card panel" style="display:grid;gap:14px">
            <div class="panel-head" style="margin-bottom:0">
              <div>
                <h3>Company Social Media Handles</h3>
                <p class="hint">Paste any handle URL — the system automatically detects the platform and renders its official full-color brand icon on your website.</p>
              </div>
              <button class="btn btn-line btn-sm" id="add-social-row" type="button">+ Add Handle</button>
            </div>
            <div id="social-rows" style="display:grid;gap:10px">
              ${socialLinks.map((item, idx) => {
                const p = detectSocialPlatform(item.url);
                return `<div class="social-cms-row" data-social-row="${idx}">
                  <div class="social-cms-preview" data-social-ico style="--social-bg:${p.bg};--social-shadow:${p.shadow}" title="${esc(p.label)}">${p.svg}</div>
                  <input data-social-url placeholder="https://instagram.com/yourhandle" value="${esc(item.url)}">
                  <input data-social-label placeholder="Auto (${esc(p.label)})" value="${esc(item.label)}">
                  <button class="btn btn-quiet btn-sm" type="button" data-del-social="${idx}">Remove</button>
                </div>`;
              }).join('')}
            </div>
            <button class="btn btn-primary" type="submit">Save Social Links to Website</button>
          </form>

          <div class="card panel" style="display:grid;gap:14px;align-content:start">
            <h3>Live Authentic Brand Icon Preview</h3>
            <p class="hint">Visitors see these official full-color brand icons in your website footer and on the Contact page:</p>
            <div id="social-live-preview" style="padding:18px;border-radius:14px;background:var(--bg-sunken);border:1px solid var(--line)">
              ${renderSocialIcons(socialLinks, { size: 'md', showLabels: true }) || '<span class="hint">Add at least one social media URL on the left to preview icons.</span>'}
            </div>
            <div style="font-size:13px;color:var(--ink-soft)">
              <strong>Auto-detected official brand icons:</strong> Facebook, Instagram, X (Twitter), LinkedIn, TikTok, YouTube, WhatsApp, Pinterest, Threads, and Website links.
            </div>
          </div>
        </div>
      ` : ''}

      ${activeTab === 'company' ? `
        <div class="layout-2">
          <form id="cfg-company" class="card panel" style="display:grid;gap:14px">
            <h3>Company Identity &amp; Public Contact</h3>
            <label class="field"><span>Company Name</span><input name="org_name" required value="${esc(company.name || '')}"></label>
            <label class="field"><span>Headquarters Address</span><input name="org_address" required value="${esc(company.address || '')}"></label>
            <div class="grid-2">
              <label class="field"><span>Primary Phone</span><input name="org_phone" required value="${esc(company.phone || '')}"></label>
              <label class="field"><span>Public Email</span><input name="org_email" required value="${esc(company.email || '')}"></label>
            </div>
            <label class="field"><span>WhatsApp Icon Number (Direct Click-to-Chat)</span><input name="org_whatsapp" value="${esc(company.whatsapp || msg.whatsapp || '')}" placeholder="+14844065788"></label>
            <label class="field"><span>Reporting Currency</span><input name="reporting_currency" required maxlength="3" value="${esc(data.reportingCurrency || 'USD')}"></label>
            <label class="field"><span>Website Enquiry Auto-Confirmation</span><textarea name="enquiry_auto_reply" required>${esc(data.enquiryAutoReply || '')}</textarea></label>
            <button class="btn btn-primary" type="submit">Save Company Settings</button>
          </form>
          <div class="card panel" style="display:grid;gap:14px;align-content:start">
            <h3>Private System Admin Link</h3>
            <p class="hint">The public website has no Admin button. Bookmark and use this private link to access Admin Sign In:</p>
            <div class="ref-pill" style="font-size:14px">${esc(location.origin)}/admin</div>
            <p class="hint">Alternate link: <code>${esc(location.origin)}/admin-access</code></p>
          </div>
        </div>
      ` : ''}

      ${activeTab === 'email' ? `
        <div class="layout-2">
          <form id="cfg-email" class="card panel" style="display:grid;gap:14px">
            <div class="panel-head" style="margin-bottom:0">
              <div>
                <h3>GoDaddy Business Email (Send &amp; Receive)</h3>
                <p class="hint">Routes all website alerts &amp; client confirmations through <strong>manrealestate@manrealestateandlogisticsllc.com</strong> and syncs incoming mailbox messages to your Admin Dashboard.</p>
              </div>
              <span class="badge ${em.enabled ? 'b-ok' : 'b-warn'}">${em.enabled ? 'Active' : 'Paused'}</span>
            </div>

            <div class="row-actions" style="gap:8px">
              <button type="button" class="btn btn-sm btn-quiet" id="preset-godaddy-m365">Use GoDaddy Microsoft 365 Preset</button>
              <button type="button" class="btn btn-sm btn-quiet" id="preset-godaddy-ws">Use GoDaddy Workspace Preset</button>
            </div>

            <label class="check-item">
              <input type="checkbox" name="email_enabled" value="true" ${em.enabled ? 'checked' : ''}>
              <span>Enable Automated Outbound Emails <small>Auto-email manrealestate@manrealestateandlogisticsllc.com &amp; send client confirmations on every form</small></span>
            </label>

            <label class="field"><span>Email Provider</span>
              <select name="email_provider">
                <option value="smtp" ${em.provider === 'smtp' ? 'selected' : ''}>GoDaddy Business Email SMTP (Microsoft 365 / Workspace / Custom)</option>
                <option value="resend" ${em.provider === 'resend' ? 'selected' : ''}>Resend API (Recommended for Cloud)</option>
                <option value="sendgrid" ${em.provider === 'sendgrid' ? 'selected' : ''}>SendGrid API</option>
              </select>
            </label>

            <div class="grid-2">
              <label class="field"><span>Sender Name</span><input name="email_from_name" value="${esc(em.fromName || 'Man Real Estate')}"></label>
              <label class="field"><span>Sender Email Address</span><input name="email_from_address" type="email" value="${esc(em.fromAddress || 'manrealestate@manrealestateandlogisticsllc.com')}" placeholder="manrealestate@manrealestateandlogisticsllc.com"></label>
              <label class="field"><span>Admin Alert Recipient Email</span><input name="email_admin_to" type="email" value="${esc(em.adminTo || 'manrealestate@manrealestateandlogisticsllc.com')}" placeholder="manrealestate@manrealestateandlogisticsllc.com"></label>
              <label class="field"><span>Reply-To Email</span><input name="email_reply_to" type="email" value="${esc(em.replyTo || 'manrealestate@manrealestateandlogisticsllc.com')}" placeholder="manrealestate@manrealestateandlogisticsllc.com"></label>
            </div>

            <div class="grid-2">
              <label class="field"><span>SMTP Host</span><input name="smtp_host" value="${esc(em.smtpHost || 'smtp.office365.com')}" placeholder="smtp.office365.com"></label>
              <label class="field"><span>SMTP Port (587 = STARTTLS, 465 = SSL)</span><input name="smtp_port" type="number" value="${em.smtpPort || 587}" placeholder="587"></label>
              <label class="field"><span>SMTP Auth Username</span><input name="smtp_user" value="${esc(em.smtpUser || 'manrealestate@manrealestateandlogisticsllc.com')}" placeholder="manrealestate@manrealestateandlogisticsllc.com"></label>
              <label class="field"><span>SMTP Auth Password</span><input name="smtp_pass" type="password" placeholder="${em.hasSmtpPass ? 'Saved (leave blank to keep)' : 'Enter GoDaddy mailbox password'}"></label>
            </div>

            <div class="grid-2">
              <label class="field"><span>IMAP Host (Receive GoDaddy Inbox)</span><input name="imap_host" value="${esc(em.imapHost || 'outlook.office365.com')}" placeholder="outlook.office365.com or imap.secureserver.net"></label>
              <label class="field"><span>IMAP Port (SSL)</span><input name="imap_port" type="number" value="${em.imapPort || 993}" placeholder="993"></label>
            </div>

            <div class="grid-2">
              <label class="field"><span>Resend API Key (if using Resend)</span><input name="resend_api_key" type="password" placeholder="${em.hasResendKey ? 'Saved (leave blank to keep)' : 're_xxxxxxxxxxxx'}"></label>
              <label class="field"><span>SendGrid API Key (if using SendGrid)</span><input name="sendgrid_api_key" type="password" placeholder="${em.hasSendgridKey ? 'Saved (leave blank to keep)' : 'SG.xxxxxxxxxxxx'}"></label>
            </div>

            <label class="field"><span>Inbound Email Webhook Secret</span><input name="inbound_email_secret" placeholder="${em.hasInboundSecret ? 'Saved (leave blank to keep)' : 'Create a secret token'}"></label>

            <button class="btn btn-primary" type="submit">Save Email Configuration</button>
          </form>

          <div class="stack" style="display:grid;gap:16px;align-content:start">
            <div class="card panel" style="display:grid;gap:12px">
              <h3>Send Live Test Email</h3>
              <p class="hint">Verify your SMTP / Resend / SendGrid credentials immediately by sending a real test email:</p>
              <form id="test-email-form" style="display:flex;gap:8px;flex-wrap:wrap">
                <input name="to" type="email" required value="${esc(em.adminTo || company.email || '')}" placeholder="recipient@example.com" style="flex:1;min-width:200px">
                <button class="btn btn-emerald" type="submit">Send Test Email</button>
              </form>
            </div>

            <div class="card panel" style="display:grid;gap:10px">
              <h3>Sync GoDaddy Business Inbox</h3>
              <p class="hint">Pull incoming emails sent to <strong>manrealestate@manrealestateandlogisticsllc.com</strong> directly into your Admin Dashboard's <strong>Enquiries, Emails &amp; Messages</strong> inbox.</p>
              <button class="btn btn-primary" id="sync-godaddy-inbox-btn" type="button">Sync GoDaddy Inbox Now</button>
            </div>

            <div class="card panel" style="display:grid;gap:10px">
              <h3>Receiving Emails (Inbound Webhook)</h3>
              <p class="hint">Point Resend Inbound, SendGrid Inbound Parse, Mailgun, Postmark, or Cloudflare Email Workers to this endpoint so incoming client emails appear in <strong>Enquiries &amp; Messages</strong> and trigger a live Admin Dashboard alert:</p>
              <div class="ref-pill" style="font-size:12.5px;word-break:break-all">POST ${esc(location.origin)}/api/webhooks/inbound-email</div>
              <p class="hint">Pass header <code>x-webhook-secret: &lt;your secret&gt;</code> (or <code>?secret=...</code>) with JSON fields <code>from</code>, <code>subject</code>, <code>text</code>.</p>
            </div>

            <div class="card panel" style="display:grid;gap:10px">
              <h3>Recent Email Activity</h3>
              <div class="queue-list">
                ${logs.filter((l) => l.channel === 'email').slice(0, 5).map((l) => `
                  <div class="queue-item" style="cursor:default">
                    <div>
                      <strong>${esc(l.direction === 'inbound' ? '↓ Received' : '↑ Sent')} · ${esc(l.recipient)}</strong>
                      <small>${esc(l.subject || l.body.slice(0, 60))}${l.errorMessage ? ` · Error: ${esc(l.errorMessage)}` : ''}</small>
                    </div>
                    <span class="badge ${l.status === 'failed' ? 'b-err' : 'b-ok'}">${esc(l.status)}</span>
                  </div>`).join('') || '<p class="hint">No email logs yet.</p>'}
              </div>
            </div>
          </div>
        </div>
      ` : ''}

      ${activeTab === 'messaging' ? `
        <div id="sms-module-mount" style="margin-bottom:24px"></div>

        <div class="layout-2">
          <form id="cfg-msg" class="card panel" style="display:grid;gap:14px">
            <div class="panel-head" style="margin-bottom:0">
              <div>
                <h3>Public SMS &amp; Direct Click-to-Chat Links</h3>
                <p class="hint">Configure the public phone number and pre-filled message used when visitors click your SMS or WhatsApp icons on the website.</p>
              </div>
              <span class="badge b-info">Direct Links Ready</span>
            </div>
            <div class="grid-2">
              <label class="field"><span>Public SMS Display Number</span><input name="sms_phone" required value="${esc(sm.adminTo || msg.smsPhone || company.phone || '')}" placeholder="+1 (484) 406-5788"></label>
              <label class="field"><span>WhatsApp Icon Number (wa.me)</span><input name="org_whatsapp" required value="${esc(msg.whatsapp || company.whatsapp || '')}" placeholder="+14844065788"></label>
            </div>
            <label class="field"><span>Public Website SMS Greeting Template</span><textarea name="sms_template" style="min-height:72px">${esc(sm.template || msg.smsTemplate || '')}</textarea></label>
            <label class="field"><span>WhatsApp Icon Greeting Message</span><textarea name="whatsapp_template" style="min-height:72px">${esc(msg.whatsappTemplate || '')}</textarea></label>
            <button class="btn btn-primary" type="submit">Save Public Link Settings</button>
          </form>

          <div class="stack" style="display:grid;gap:16px;align-content:start">
            <div class="card panel" style="display:grid;gap:12px">
              <h3>Test Direct Website Links</h3>
              <p class="hint">Preview the direct SMS and WhatsApp click-to-chat links visitors use on your site:</p>
              <div class="row-actions">
                <a class="btn btn-line btn-sm" href="sms:+${smsDigits}?body=${encodeURIComponent(sm.template || msg.smsTemplate || '')}">Open Public SMS Link ↗</a>
                <a class="btn btn-emerald btn-sm" href="https://wa.me/${waDigits}?text=${encodeURIComponent(msg.whatsappTemplate || '')}" target="_blank" rel="noreferrer">Open WhatsApp Icon Link ↗</a>
              </div>
            </div>
          </div>
        </div>
      ` : ''}

      ${activeTab === 'database' ? `
        <div class="layout-2" style="margin-bottom:20px">
          <form id="cfg-supabase" class="card panel" style="display:grid;gap:14px">
            <div class="panel-head" style="margin-bottom:0">
              <div>
                <h3>Supabase (PostgreSQL) Cloud Setup</h3>
                <p class="hint">Connect your Supabase project to mirror &amp; back up your US real estate, housing requests, transport jobs, and enquiries to managed PostgreSQL.</p>
              </div>
              <span class="badge ${sb.enabled ? 'b-ok' : 'b-info'}">${sb.enabled ? 'Connected' : 'Ready to Connect'}</span>
            </div>

            <div class="check-grid">
              <label class="check-item">
                <input type="checkbox" name="supabase_enabled" value="true" ${sb.enabled ? 'checked' : ''}>
                <span>Enable Supabase Integration <small>Activate cloud REST &amp; sync</small></span>
              </label>
              <label class="check-item">
                <input type="checkbox" name="supabase_auto_sync" value="true" ${sb.autoSync ? 'checked' : ''}>
                <span>Auto-Sync Mode <small>Keep cloud database updated</small></span>
              </label>
            </div>

            <label class="field"><span>Supabase Project URL <b class="req">*</b></span><input name="supabase_url" value="${esc(sb.url || '')}" placeholder="https://your-project-ref.supabase.co"></label>
            <label class="field"><span>Supabase Anon (Public) Key</span><input name="supabase_anon_key" type="password" placeholder="${sb.hasAnonKey ? 'Saved (leave blank to keep)' : 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...'}"></label>
            <label class="field"><span>Supabase Service Role Key (Server Sync)</span><input name="supabase_service_role_key" type="password" placeholder="${sb.hasServiceKey ? 'Saved (leave blank to keep)' : 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...'}"></label>
            <label class="field"><span>Direct PostgreSQL Connection URI (Optional)</span><input name="supabase_db_url" type="password" placeholder="${sb.hasDbUrl ? 'Saved (leave blank to keep)' : 'postgresql://postgres:PASS@db.ref.supabase.co:5432/postgres'}"></label>

            <div class="row-actions">
              <button class="btn btn-primary" type="submit">Save Supabase Credentials</button>
              <button class="btn btn-line" id="test-supabase" type="button">Test Connection</button>
              <button class="btn btn-emerald" id="sync-supabase" type="button">Sync Local → Supabase</button>
            </div>
          </form>

          <div class="card panel" style="display:grid;gap:14px;align-content:start">
            <h3>Supabase Schema &amp; Local SQLite</h3>
            <p class="hint">Step 1: Create your project in Supabase → open <strong>SQL Editor</strong> → paste and run our complete 18-table PostgreSQL schema (<code>supabase/schema.sql</code>).</p>
            <div class="row-actions">
              <a class="btn btn-primary btn-sm" href="/api/admin/supabase/schema">Download supabase/schema.sql</a>
              <a class="btn btn-line btn-sm" href="/api/admin/db/backup">Download .DB Backup</a>
              <a class="btn btn-quiet btn-sm" href="/api/admin/db/export">Export JSON</a>
            </div>
            <div style="padding:12px 14px;border-radius:12px;background:var(--bg-sunken);font-size:13px">
              <strong>Local SQLite Engine:</strong> <code>data/${esc(dbInfo.fileName)}</code> (${fmtBytes(dbInfo.sizeBytes)}) · <span class="badge b-ok">Healthy</span>
            </div>
            <div class="db-stat-grid">
              <div class="db-stat-box"><b>${dbInfo.tables.properties || 0}</b><span>Properties</span></div>
              <div class="db-stat-box"><b>${dbInfo.tables.owners || 0}</b><span>Owners</span></div>
              <div class="db-stat-box"><b>${dbInfo.tables.applications || 0}</b><span>Housing Req</span></div>
              <div class="db-stat-box"><b>${dbInfo.tables.transportJobs || 0}</b><span>Transport Jobs</span></div>
              <div class="db-stat-box"><b>${dbInfo.tables.transportEvents || 0}</b><span>Checkpoints</span></div>
              <div class="db-stat-box"><b>${dbInfo.tables.enquiries || 0}</b><span>Enquiries</span></div>
            </div>
          </div>
        </div>
      ` : ''}

      ${activeTab === 'offices' ? `
        <div class="layout-2">
          <div class="card panel" style="display:grid;gap:12px;align-content:start">
            <h3>Configured US Offices &amp; Hubs</h3>
            ${(data.countries || []).map((c) => `
              <div style="padding:14px;border-radius:12px;background:var(--bg-sunken)">
                <strong>${esc(c.name)}</strong> <span class="badge b-info">${esc(c.currency)}</span>
                <div class="hint" style="margin-top:6px">${c.branches.map((b) => `${esc(b.name)} (${esc(b.city)}) · ${esc(b.phone || '')}`).join('<br>')}</div>
              </div>`).join('')}
          </div>
          <form id="cfg-branch" class="card panel" style="display:grid;gap:12px;align-content:start">
            <h3>Add New US Office / Hub</h3>
            <label class="field"><span>Country</span><select name="countryId">${(data.countries || []).map((c) => `<option value="${c.id}" ${c.code === 'US' ? 'selected' : ''}>${esc(c.name)} (${esc(c.currency)})</option>`).join('')}</select></label>
            <div class="grid-2">
              <label class="field"><span>Office Name <b class="req">*</b></span><input name="name" required placeholder="e.g. Indianapolis Hub"></label>
              <label class="field"><span>US City <b class="req">*</b></span><input name="city" required placeholder="e.g. Indianapolis"></label>
            </div>
            <label class="field"><span>Address</span><input name="address" placeholder="Street address"></label>
            <div class="grid-2">
              <label class="field"><span>Phone</span><input name="phone" value="${esc(company.phone || '')}"></label>
              <label class="field"><span>Email</span><input name="email" value="${esc(company.email || '')}"></label>
            </div>
            <button class="btn btn-primary" type="submit">+ Add Office</button>
          </form>
        </div>
      ` : ''}`;

    root.querySelectorAll('[data-cfg-tab]').forEach((b) => { b.onclick = () => { activeTab = b.dataset.cfgTab; draw(); }; });

    const collectSocial = () => [...root.querySelectorAll('[data-social-row]')].map((row) => ({
      url: normalizeSocialUrl(row.querySelector('[data-social-url]').value),
      label: row.querySelector('[data-social-label]').value.trim()
    }));

    root.querySelectorAll('[data-social-row]').forEach((row) => {
      const urlIn = row.querySelector('[data-social-url]');
      const lblIn = row.querySelector('[data-social-label]');
      const ico = row.querySelector('[data-social-ico]');
      const updatePreview = () => {
        const p = detectSocialPlatform(urlIn.value);
        ico.innerHTML = p.svg;
        ico.style.setProperty('--social-bg', p.bg);
        ico.style.setProperty('--social-shadow', p.shadow);
        ico.title = p.label;
        lblIn.placeholder = `Auto (${p.label})`;
        const prev = root.querySelector('#social-live-preview');
        if (prev) prev.innerHTML = renderSocialIcons(collectSocial(), { size: 'md', showLabels: true }) || '<span class="hint">Add at least one social media URL to preview icons.</span>';
      };
      urlIn.addEventListener('input', updatePreview);
      lblIn.addEventListener('input', updatePreview);
    });

    root.querySelector('#add-social-row')?.addEventListener('click', () => {
      socialLinks = [...collectSocial(), { url: '', label: '' }];
      draw();
    });
    root.querySelectorAll('[data-del-social]').forEach((b) => {
      b.onclick = () => {
        const current = collectSocial();
        current.splice(Number(b.dataset.delSocial), 1);
        socialLinks = current;
        draw();
      };
    });
    root.querySelector('#cfg-social')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const cleaned = collectSocial().filter((s) => s.url);
      try {
        const updated = await api('/api/admin/site-content', { method: 'PATCH', body: { socialLinks: cleaned } });
        socialLinks = updated.socialLinks || cleaned;
        ctx.toast('Social media links saved! Public website icons updated.');
        draw();
      } catch (err) {
        ctx.toast(err.status === 404 ? 'Please restart `npm start` in your terminal to save Social Media links.' : err.message);
      }
    });

    root.querySelector('#cfg-company')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      await api('/api/settings', { method: 'PATCH', body: Object.fromEntries(new FormData(e.target)) });
      ctx.toast('Company settings saved!');
      data = await api('/api/settings');
      draw();
    });

    root.querySelector('#preset-godaddy-m365')?.addEventListener('click', () => {
      const f = root.querySelector('#cfg-email');
      if (!f) return;
      f.elements.email_provider.value = 'smtp';
      f.elements.email_from_name.value = 'Man Real Estate';
      f.elements.email_from_address.value = 'manrealestate@manrealestateandlogisticsllc.com';
      f.elements.email_admin_to.value = 'manrealestate@manrealestateandlogisticsllc.com';
      f.elements.email_reply_to.value = 'manrealestate@manrealestateandlogisticsllc.com';
      f.elements.smtp_host.value = 'smtp.office365.com';
      f.elements.smtp_port.value = '587';
      f.elements.imap_host.value = 'outlook.office365.com';
      f.elements.imap_port.value = '993';
      f.elements.smtp_user.value = 'manrealestate@manrealestateandlogisticsllc.com';
      ctx.toast('GoDaddy Microsoft 365 (STARTTLS, Port 587) settings filled in — enter your mailbox password and click Save.');
    });

    root.querySelector('#preset-godaddy-ws')?.addEventListener('click', () => {
      const f = root.querySelector('#cfg-email');
      if (!f) return;
      f.elements.email_provider.value = 'smtp';
      f.elements.smtp_host.value = 'smtpout.secureserver.net';
      f.elements.smtp_port.value = '465';
      f.elements.imap_host.value = 'imap.secureserver.net';
      f.elements.imap_port.value = '993';
      f.elements.smtp_user.value = 'manrealestate@manrealestateandlogisticsllc.com';
      ctx.toast('GoDaddy Workspace Email settings filled in — enter your mailbox password and click Save.');
    });

    root.querySelector('#sync-godaddy-inbox-btn')?.addEventListener('click', async (e) => {
      const btn = e.target;
      btn.disabled = true;
      btn.textContent = 'Syncing GoDaddy Inbox…';
      try {
        const res = await api('/api/admin/integrations/sync-inbox', { method: 'POST' });
        ctx.toast(res.message || 'Inbox synced!');
        data = await api('/api/settings');
        draw();
      } catch (err) {
        ctx.toast(err.message);
        btn.disabled = false;
        btn.textContent = 'Sync GoDaddy Inbox Now';
      }
    });

    root.querySelector('#cfg-email')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const body = Object.fromEntries(new FormData(e.target));
      body.email_enabled = e.target.elements.email_enabled.checked ? 'true' : 'false';
      body.smtp_secure = Number(body.smtp_port) === 587 ? 'false' : 'true';
      await api('/api/settings', { method: 'PATCH', body });
      ctx.toast('Email sending & receiving configuration saved!');
      data = await api('/api/settings');
      draw();
    });

    root.querySelector('#test-email-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        const res = await api('/api/admin/integrations/test-email', { method: 'POST', body: Object.fromEntries(new FormData(e.target)) });
        ctx.toast(res.message || 'Test email sent!');
        data = await api('/api/settings');
        draw();
      } catch (err) { ctx.toast(err.message); }
    });

    if (activeTab === 'messaging') {
      const smsMount = root.querySelector('#sms-module-mount');
      if (smsMount) mountSmsModule(smsMount, ctx);
    }

    root.querySelector('#cfg-msg')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const body = Object.fromEntries(new FormData(e.target));
      await api('/api/settings', { method: 'PATCH', body });
      ctx.toast('Public link settings saved!');
      data = await api('/api/settings');
      draw();
    });

    root.querySelector('#cfg-supabase')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const body = Object.fromEntries(new FormData(e.target));
      body.supabase_enabled = e.target.elements.supabase_enabled.checked ? 'true' : 'false';
      body.supabase_auto_sync = e.target.elements.supabase_auto_sync.checked ? 'true' : 'false';
      await api('/api/settings', { method: 'PATCH', body });
      ctx.toast('Supabase credentials saved!');
      data = await api('/api/settings');
      draw();
    });

    root.querySelector('#test-supabase')?.addEventListener('click', async () => {
      try {
        const res = await api('/api/admin/integrations/test-supabase', { method: 'POST', body: {} });
        ctx.toast(res.message || 'Supabase connected!');
      } catch (err) { ctx.toast(err.message); }
    });

    root.querySelector('#sync-supabase')?.addEventListener('click', async () => {
      try {
        const res = await api('/api/admin/integrations/sync-supabase', { method: 'POST', body: {} });
        ctx.toast(res.message || 'Synced to Supabase!');
      } catch (err) { ctx.toast(err.message); }
    });

    root.querySelector('#cfg-branch')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      await api('/api/admin/branches', { method: 'POST', body: Object.fromEntries(new FormData(e.target)) });
      ctx.toast('New office added.');
      data = await api('/api/settings');
      draw();
    });
    paintIcons();
  };
  draw();
}

/* ==================== 10. NOTIFICATIONS, AUDIT, ADMIN PROFILE & AVATAR ==================== */
export async function notifications(root, ctx, selectedId) {
  const data = await api('/api/notifications');
  let items = (data.data || []).map((n) => ({ ...n, read: Boolean(n.read) }));
  let activeId = selectedId ? Number(selectedId) : null;
  if (activeId && !items.some((n) => n.id === activeId)) activeId = null;

  const markSingleRead = async (item) => {
    if (!item || item.read) return;
    item.read = true;
    await api('/api/notifications/read', { method: 'POST', body: { ids: [item.id] } }).catch(() => {});
    ctx.refreshUnread?.();
  };

  if (activeId) {
    const initial = items.find((n) => n.id === activeId);
    if (initial && !initial.read) {
      await markSingleRead(initial);
    }
  }

  const draw = () => {
    const unreadCount = items.filter((n) => !n.read).length;
    const selected = activeId ? items.find((n) => n.id === activeId) : null;
    const hasSectionLink = selected && selected.href && selected.href !== '#/overview' && selected.href !== '#/notifications';

    root.innerHTML = head(
      'Notifications',
      `${unreadCount} unread notification${unreadCount === 1 ? '' : 's'}`,
      items.length ? '<button class="btn btn-line" id="read" type="button">Mark all read</button>' : ''
    ) + (items.length ? `
      <div class="notif-layout">
        <div class="card panel notif-list-card">
          <div class="panel-head" style="margin-bottom:12px">
            <h3>All Notifications (${items.length})</h3>
            ${unreadCount ? `<span class="badge b-ok">${unreadCount} new</span>` : '<span class="hint">All read</span>'}
          </div>
          <div class="queue-list" id="notif-items-list">
            ${items.map((n) => `
              <button type="button" class="notif-list-item ${n.read ? '' : 'unread'} ${activeId === n.id ? 'active' : ''}" data-open-notif="${n.id}">
                <span class="notif-dot"></span>
                <div class="notif-list-body">
                  <div class="notif-list-top">
                    <strong>${esc(n.title)}</strong>
                    ${n.read ? '' : '<span class="badge b-ok">New</span>'}
                  </div>
                  <small>${esc(n.body)}</small>
                  <span class="notif-time">${when(n.createdAt)}</span>
                </div>
              </button>`).join('')}
          </div>
        </div>

        <div class="card panel notif-detail-card" id="notif-detail-panel">
          ${selected ? `
            <div class="notif-detail-head">
              <div>
                <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:8px">
                  <span class="badge b-info">${esc(labelize(selected.type || 'notification'))}</span>
                  <span class="badge ${selected.read ? '' : 'b-ok'}">${selected.read ? 'Read' : 'New'}</span>
                  <span class="hint">${when(selected.createdAt)}</span>
                </div>
                <h2 style="margin:0;font-size:21px;line-height:1.25">${esc(selected.title)}</h2>
              </div>
              <button class="icon-btn" id="notif-close-detail" type="button" title="Close notification" aria-label="Close notification">
                <i data-lucide="x" style="width:17px;height:17px"></i>
              </button>
            </div>
            <div class="notif-detail-body">${esc(selected.body)}</div>
            <div class="notif-detail-foot">
              ${hasSectionLink ? `<a class="btn btn-primary btn-sm" href="${esc(selected.href)}">Open Related Section →</a>` : '<span class="hint">Notification marked as read.</span>'}
              <button class="btn btn-line btn-sm" id="notif-back-list" type="button">Close</button>
            </div>
          ` : `
            <div class="notif-empty">
              <div class="kpi-ico green" style="margin:0 auto 12px"><i data-lucide="bell"></i></div>
              <h3 style="margin:0 0 6px">Select a notification</h3>
              <p class="hint">Click any notification on the left to read its full message and details.</p>
            </div>
          `}
        </div>
      </div>` : `
      <div class="card empty" style="padding:52px 24px">
        <div class="kpi-ico green" style="margin:0 auto 12px"><i data-lucide="bell"></i></div>
        <h3 style="margin:0 0 6px">You are all caught up</h3>
        <p class="hint">New housing requests, enquiries, transport quotes, and sign-in alerts will appear here.</p>
      </div>`);

    const readAllBtn = root.querySelector('#read');
    if (readAllBtn) {
      readAllBtn.onclick = async () => {
        await api('/api/notifications/read', { method: 'POST', body: {} });
        items = items.map((n) => ({ ...n, read: true }));
        ctx.refreshUnread?.();
        draw();
        ctx.toast('All notifications marked read.');
      };
    }

    root.querySelectorAll('[data-open-notif]').forEach((btn) => {
      btn.onclick = async () => {
        const nid = Number(btn.dataset.openNotif);
        activeId = nid;
        const found = items.find((n) => n.id === nid);
        try { history.replaceState(null, '', `#/notifications/${nid}`); } catch { /* noop */ }
        if (found && !found.read) {
          await markSingleRead(found);
        }
        draw();
      };
    });

    const closeDetail = () => {
      activeId = null;
      try { history.replaceState(null, '', '#/notifications'); } catch { /* noop */ }
      draw();
    };
    root.querySelector('#notif-close-detail')?.addEventListener('click', closeDetail);
    root.querySelector('#notif-back-list')?.addEventListener('click', closeDetail);
    paintIcons();
  };

  draw();
}

export async function audit(root) {
  await listing(root, {
    title: 'Audit Log',
    lede: 'Recorded System Administrator actions across properties, website CMS, housing requests, and dispatch.',
    path: '/api/audit',
    search: 'Action or detail…',
    columns: [
      { label: 'Date', html: (r) => when(r.createdAt) },
      { label: 'Admin', html: (r) => esc(r.actorName || 'System') },
      { label: 'Action', html: (r) => `<span class="badge">${esc(r.action)}</span>` },
      { label: 'Detail', html: (r) => esc(r.detail || '') }
    ],
    map: (r) => r
  });
}

export async function profile(root, ctx) {
  const avInner = ctx.user.avatarUrl
    ? `<img src="${esc(ctx.user.avatarUrl)}" alt="${esc(ctx.user.fullName)}">`
    : esc((ctx.user.fullName || 'SA').split(' ').slice(0, 2).map((s) => s[0]).join('').toUpperCase());

  root.innerHTML = `${head('Admin Profile & Photo', ctx.user.email)}
    <div class="card panel" style="margin-bottom:20px">
      <h3>Profile Image</h3>
      <div class="avatar-uploader">
        <div class="avatar-lg" id="prof-avatar-preview">${avInner}</div>
        <div style="display:grid;gap:10px;flex:1;min-width:240px">
          <p class="hint">Upload a JPG, PNG, or WEBP photo from your computer, or paste an image URL. Your photo appears in the admin header and profile dropdown.</p>
          <div class="row-actions">
            <label class="btn btn-primary" style="cursor:pointer">
              <span>Upload Photo</span>
              <input type="file" id="avatar-file" accept="image/*" hidden>
            </label>
            ${ctx.user.avatarUrl ? '<button class="btn btn-quiet" id="avatar-remove" type="button">Remove Photo</button>' : ''}
          </div>
          <form id="avatar-url-form" style="display:flex;gap:8px;max-width:520px;flex-wrap:wrap">
            <input name="avatarUrl" placeholder="Or paste image URL (https://…)" value="${esc(ctx.user.avatarUrl || '')}" style="flex:1;min-width:200px">
            <button class="btn btn-line" type="submit">Apply URL</button>
          </form>
        </div>
      </div>
    </div>

    <div class="layout-2">
      <form id="profile-form" class="card panel" style="display:grid;gap:14px">
        <h3>Profile Details</h3>
        <label class="field"><span>Full Name</span><input name="fullName" value="${esc(ctx.user.fullName)}" required></label>
        <label class="field"><span>Phone</span><input name="phone" value="${esc(ctx.user.phone || '')}"></label>
        <button class="btn btn-primary" type="submit">Save Profile</button>
      </form>
      <form id="pw-form" class="card panel" style="display:grid;gap:14px">
        <h3>Change Admin Password</h3>
        <label class="field"><span>Current Password</span><input name="current" type="password" required></label>
        <label class="field"><span>New Password</span><input name="next" type="password" required minlength="8"><span class="hint">At least 8 characters with a letter and a number.</span></label>
        <button class="btn btn-line" type="submit">Update Password</button>
      </form>
    </div>`;

  const readCompressedDataUrl = (file) => new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read selected image'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => resolve(String(reader.result));
      img.onload = () => {
        const max = 320;
        const scale = Math.min(1, max / Math.max(img.width, img.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', 0.86));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });

  root.querySelector('#avatar-file').onchange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const fd = new FormData();
    fd.append('file', file);
    try {
      const res = await api('/api/me/avatar', { method: 'POST', body: fd });
      if (res.user?.avatarUrl) localStorage.setItem('mrl-admin-avatar', res.user.avatarUrl);
      ctx.refreshUser?.(res.user);
      ctx.toast('Profile photo updated!');
      profile(root, ctx);
    } catch (error) {
      if (error.status === 404) {
        const dataUrl = await readCompressedDataUrl(file);
        localStorage.setItem('mrl-admin-avatar', dataUrl);
        ctx.refreshUser?.({ avatarUrl: dataUrl });
        ctx.toast('Profile photo updated! (Restart `npm start` to also store it on the server.)');
        profile(root, ctx);
      } else {
        ctx.toast(error.message);
      }
    }
  };

  root.querySelector('#avatar-url-form').onsubmit = async (e) => {
    e.preventDefault();
    const avatarUrl = new FormData(e.target).get('avatarUrl')?.toString().trim() || '';
    try {
      const res = await api('/api/me/avatar', { method: 'POST', body: { avatarUrl } });
      if (res.user?.avatarUrl) localStorage.setItem('mrl-admin-avatar', res.user.avatarUrl);
      ctx.refreshUser?.(res.user);
      ctx.toast('Profile photo updated!');
      profile(root, ctx);
    } catch (error) {
      if (error.status === 404 && avatarUrl) {
        localStorage.setItem('mrl-admin-avatar', avatarUrl);
        ctx.refreshUser?.({ avatarUrl });
        ctx.toast('Profile photo applied! (Restart `npm start` to also save it to SQLite.)');
        profile(root, ctx);
      } else {
        ctx.toast(error.message);
      }
    }
  };

  root.querySelector('#avatar-remove')?.addEventListener('click', async () => {
    localStorage.removeItem('mrl-admin-avatar');
    try {
      const res = await api('/api/me/avatar', { method: 'DELETE' });
      ctx.refreshUser?.(res.user);
    } catch {
      ctx.refreshUser?.({ avatarUrl: '' });
    }
    ctx.toast('Profile photo removed.');
    profile(root, ctx);
  });

  root.querySelector('#profile-form').onsubmit = async (e) => {
    e.preventDefault();
    const res = await api('/api/me/profile', { method: 'PATCH', body: Object.fromEntries(new FormData(e.target)) });
    ctx.refreshUser?.(res.user);
    ctx.toast('Admin profile saved.');
  };

  root.querySelector('#pw-form').onsubmit = async (e) => {
    e.preventDefault();
    try {
      await api('/api/auth/password', { method: 'POST', body: Object.fromEntries(new FormData(e.target)) });
      ctx.toast('Password updated.');
      e.target.reset();
    } catch (error) { ctx.toast(error.message); }
  };
}

// Graceful route redirects for any legacy notification hashes
export async function home() { location.hash = '#/overview'; }
export async function finance() { location.hash = '#/overview'; }
export async function payments() { location.hash = '#/overview'; }
export async function maintenance() { location.hash = '#/properties'; }
export async function tenants() { location.hash = '#/applications'; }
export async function leases() { location.hash = '#/properties'; }
export async function reports() { location.hash = '#/overview'; }

export function missing(root) {
  root.innerHTML = `<div class="card empty"><h3>Section not found</h3><p style="margin-top:12px"><a class="btn btn-primary" href="#/overview">Return to Admin Overview</a></p></div>`;
}
