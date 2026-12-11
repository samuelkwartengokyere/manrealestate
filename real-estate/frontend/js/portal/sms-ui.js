// Production SMS Configuration, Templates, Live Testing, Delivery Logs & Analytics UI
import { api } from '../api.js';
import { badge, esc, labelize, when } from '../format.js';
import { bindPager, chart, clearCharts, confirmDialog, cssVar, openDrawer, pager, paintIcons } from './ui.js';

const TEMPLATE_CATEGORIES = [
  ['rent_reminder', 'Rent Payment Reminder'],
  ['payment_confirmation', 'Payment Confirmation'],
  ['lease_renewal', 'Lease Renewal'],
  ['maintenance_update', 'Maintenance Update'],
  ['application_update', 'Housing Application Update'],
  ['account_notification', 'Account Notification'],
  ['custom', 'Custom Template']
];

const PLACEHOLDERS = [
  'tenant_name', 'property_name', 'amount', 'due_date', 'organisation_name'
];

function statusBadge(status) {
  const map = {
    delivered: ['b-ok', 'Delivered'],
    connected: ['b-ok', 'Connected'],
    ready: ['b-ok', 'Ready (Direct Links)'],
    prepared: ['b-info', 'Prepared (Device Link)'],
    queued: ['b-warn', 'Queued (Pending Carrier)'],
    accepted: ['b-warn', 'Accepted (Pending)'],
    sent: ['b-info', 'Sent (Awaiting Receipt)'],
    not_tested: ['b-warn', 'Saved · Not Tested'],
    not_configured: ['b-warn', 'Not Configured'],
    disabled: ['', 'Disabled'],
    failed: ['b-err', 'Failed'],
    undelivered: ['b-err', 'Undelivered'],
    error: ['b-err', 'Connection Error']
  };
  const [cls, lbl] = map[status] || ['', labelize(status || 'unknown')];
  return `<span class="badge ${cls}">${esc(lbl)}</span>`;
}

function estimateSegmentsClient(str) {
  const s = String(str || '');
  const uni = /[^\x00-\x7F]/.test(s);
  const single = uni ? 70 : 160;
  const multi = uni ? 67 : 153;
  const seg = s.length <= single ? 1 : Math.max(1, Math.ceil(s.length / multi));
  return { chars: s.length, seg, maxSingle: single, uni };
}

function renderPreviewText(body, vars) {
  return String(body || '').replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_, k) => vars[k] || `{{${k}}}`);
}

export async function mountSmsModule(container, ctx) {
  const state = {
    subTab: 'provider',
    orgId: 0,
    configData: null,
    templates: [],
    templateCat: '',
    logsPage: 1,
    logsQ: '',
    logsStatus: '',
    logsProvider: '',
    logsData: null,
    analyticsDays: 30,
    analyticsData: null,
    testPrefill: {
      to: '+1 (484) 406-5788',
      templateId: '',
      message: 'Hello {{tenant_name}}, this is a test SMS from {{organisation_name}} confirming SMS delivery setup for {{property_name}}.',
      vars: {
        tenant_name: 'Alex Morgan',
        property_name: 'Maywood Furnished Residence',
        amount: '$2,650',
        due_date: 'May 1, 2026',
        organisation_name: 'Manrealestate and Logistics LLC'
      },
      lastResult: null
    }
  };

  async function loadConfig() {
    state.configData = await api(`/api/admin/sms/config?orgId=${state.orgId}`);
  }
  async function loadTemplates() {
    const q = new URLSearchParams({ orgId: String(state.orgId) });
    if (state.templateCat) q.set('category', state.templateCat);
    const res = await api(`/api/admin/sms/templates?${q}`);
    state.templates = res.data || [];
  }
  async function loadLogs() {
    const q = new URLSearchParams({ page: String(state.logsPage), pageSize: '10' });
    if (state.orgId > 0) q.set('orgId', String(state.orgId));
    if (state.logsQ) q.set('q', state.logsQ);
    if (state.logsStatus) q.set('status', state.logsStatus);
    if (state.logsProvider) q.set('provider', state.logsProvider);
    state.logsData = await api(`/api/admin/sms/logs?${q}`);
  }
  async function loadAnalytics() {
    const q = new URLSearchParams({ days: String(state.analyticsDays) });
    if (state.orgId > 0) q.set('orgId', String(state.orgId));
    state.analyticsData = await api(`/api/admin/sms/analytics?${q}`);
  }

  async function draw() {
    clearCharts();
    container.innerHTML = '<div class="card panel"><p class="hint">Loading SMS Management Module…</p></div>';
    try {
      await loadConfig();
      if (state.subTab === 'templates' || state.subTab === 'test') await loadTemplates();
      if (state.subTab === 'logs') await loadLogs();
      if (state.subTab === 'analytics') await loadAnalytics();
    } catch (err) {
      container.innerHTML = `<div class="card panel"><p class="err">${esc(err.message)}</p></div>`;
      return;
    }

    const cfg = state.configData.config;
    const orgs = state.configData.organisations || [];
    const audits = state.configData.recentAudit || [];

    container.innerHTML = `
      <div class="card panel" style="margin-bottom:18px;display:grid;gap:14px">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:14px;flex-wrap:wrap">
          <div>
            <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap">
              <h3 style="margin:0">SMS Configuration &amp; Management</h3>
              ${statusBadge(cfg.connectionStatus)}
              <span class="badge ${cfg.enabled ? 'b-ok' : ''}">${cfg.enabled ? 'SMS Active' : 'SMS Paused'}</span>
            </div>
            <p class="hint" style="margin-top:4px">Twilio Programmable SMS &amp; zero-cost Direct Device SMS Links with E.164 US (+1) normalization, encrypted credentials, templates, delivery tracking, and analytics.</p>
          </div>
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
            <label style="display:flex;align-items:center;gap:8px;font-size:13px;font-weight:650">
              <span>Scope:</span>
              <select id="sms-org-select" style="min-height:38px;width:auto;min-width:220px">
                ${orgs.map((o) => `<option value="${o.id}" ${o.id === state.orgId ? 'selected' : ''}>${esc(o.name)}${o.id > 0 && o.city ? ` (${esc(o.city)})` : ''}</option>`).join('')}
              </select>
            </label>
          </div>
        </div>

        <div class="fleet-subtabs" style="margin-bottom:0" role="tablist">
          ${[
            ['provider', 'Provider & Setup'],
            ['templates', 'SMS Templates'],
            ['test', 'Send Test SMS'],
            ['logs', 'Delivery Logs'],
            ['analytics', 'SMS Analytics']
          ].map(([id, lbl]) => `<button type="button" class="fleet-subtab ${state.subTab === id ? 'on' : ''}" data-sms-sub="${id}">${lbl}</button>`).join('')}
        </div>
      </div>

      ${state.subTab === 'provider' ? renderProviderTab(cfg, state.configData.webhookUrl, audits) : ''}
      ${state.subTab === 'templates' ? renderTemplatesTab(state) : ''}
      ${state.subTab === 'test' ? renderTestTab(cfg, state) : ''}
      ${state.subTab === 'logs' ? renderLogsTab(state) : ''}
      ${state.subTab === 'analytics' ? renderAnalyticsTab(state) : ''}
    `;

    bindEvents();
    paintIcons();
  }

  function renderProviderTab(cfg, webhookUrl, audits) {
    return `
      <div class="layout-2">
        <form id="sms-provider-form" class="card panel" style="display:grid;gap:16px">
          <div class="panel-head" style="margin-bottom:0">
            <div>
              <h3>1. Provider Selection &amp; Credentials</h3>
              ${cfg.inheritedFromPlatform ? '<p class="hint" style="color:var(--brand)">Currently inheriting <strong>Platform Default</strong> settings. Saving below creates an isolated configuration for this organisation.</p>' : ''}
            </div>
            ${cfg.orgId > 0 && !cfg.inheritedFromPlatform ? '<button class="btn btn-quiet btn-sm" id="sms-reset-inherit" type="button">Reset to Platform Default</button>' : ''}
          </div>

          <div class="sms-provider-grid">
            <label class="sms-provider-card ${cfg.provider === 'direct_device' ? 'on' : ''}">
              <input type="radio" name="provider" value="direct_device" ${cfg.provider === 'direct_device' ? 'checked' : ''}>
              <div>
                <strong>Direct Device SMS Links</strong>
                <small>Free · Zero gateway required. Opens the device's default SMS app with prepopulated recipient &amp; message and logs prepared messages.</small>
              </div>
            </label>
            <label class="sms-provider-card ${cfg.provider === 'twilio' ? 'on' : ''}">
              <input type="radio" name="provider" value="twilio" ${cfg.provider === 'twilio' ? 'checked' : ''}>
              <div>
                <strong>Twilio Programmable SMS</strong>
                <small>Automated server-side SMS dispatch with AES-256-GCM encrypted credentials, signed delivery webhooks, retries &amp; cost tracking.</small>
              </div>
            </label>
          </div>

          <div class="grid-2">
            <label class="check-item" style="align-self:end">
              <input type="checkbox" name="enabled" value="true" ${cfg.enabled ? 'checked' : ''}>
              <span>Enable SMS Module <small>Allow sending &amp; preparing SMS for this scope</small></span>
            </label>
            <label class="field">
              <span>Default Country Code</span>
              <select name="defaultCountryCode">
                ${[
                  ['+1', 'United States / Canada (+1)'],
                  ['+44', 'United Kingdom (+44)'],
                  ['+61', 'Australia (+61)'],
                  ['+233', 'Ghana (+233)'],
                  ['+254', 'Kenya (+254)'],
                  ['+234', 'Nigeria (+234)']
                ].map(([code, lbl]) => `<option value="${code}" ${cfg.defaultCountryCode === code ? 'selected' : ''}>${lbl}</option>`).join('')}
              </select>
            </label>
          </div>

          <div id="twilio-fields" style="display:grid;gap:12px;padding:16px;border-radius:14px;background:var(--bg-sunken);border:1px solid var(--line)" ${cfg.provider !== 'twilio' ? 'hidden' : ''}>
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
              <strong style="font-size:14px">Twilio Programmable SMS Credentials (AES-256-GCM Encrypted)</strong>
              <span class="badge b-info">${cfg.hasAccountSid && cfg.hasAuthToken ? 'Encrypted Credentials Stored' : 'Awaiting Credentials'}</span>
            </div>
            <div class="grid-2">
              <label class="field">
                <span>Twilio Account SID</span>
                <input name="twilioAccountSid" autocomplete="off" placeholder="${cfg.hasAccountSid ? esc(cfg.accountSidMasked) : 'ACxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx'}">
                <span class="hint">${cfg.hasAccountSid ? 'Leave blank to keep encrypted SID.' : 'Starts with AC (34 characters).'}</span>
              </label>
              <label class="field">
                <span>Twilio Auth Token</span>
                <input name="twilioAuthToken" type="password" autocomplete="new-password" placeholder="${cfg.hasAuthToken ? '•••••••••••• (stored encrypted)' : 'Enter Twilio Auth Token'}">
                <span class="hint">Never exposed to frontend or logged.</span>
              </label>
            </div>
            <div class="grid-2">
              <label class="field">
                <span>Sender Phone Number (E.164 / US)</span>
                <input name="twilioFromNumber" value="${esc(cfg.twilioFromNumber || '')}" placeholder="+14844065788">
              </label>
              <label class="field">
                <span>Status Callback Webhook URL (Optional)</span>
                <input name="statusCallbackUrl" value="${esc(cfg.statusCallbackUrl || '')}" placeholder="https://manrealestateandlogisticsllc.com/api/webhooks/twilio/sms-status">
              </label>
            </div>
          </div>

          <div class="row-actions">
            <button class="btn btn-primary" type="submit" id="sms-save-btn">Save SMS Configuration</button>
            <button class="btn btn-line" type="button" id="sms-test-conn-btn">Validate &amp; Test Connection</button>
          </div>
        </form>

        <div class="stack" style="display:grid;gap:16px;align-content:start">
          <div class="card panel" style="display:grid;gap:12px">
            <h3>Connection Health &amp; Webhook</h3>
            <div style="display:grid;gap:8px;font-size:13.5px;padding:14px;border-radius:12px;background:var(--bg-sunken)">
              <div><strong>Active Provider:</strong> ${cfg.provider === 'twilio' ? 'Twilio Programmable SMS' : 'Direct Device SMS Links (Free)'}</div>
              <div><strong>Status:</strong> ${statusBadge(cfg.connectionStatus)}</div>
              <div><strong>Default Dialing Code:</strong> ${esc(cfg.defaultCountryCode)} (US E.164 normalization active)</div>
              <div><strong>Last Verified:</strong> ${cfg.lastTestedAt ? when(cfg.lastTestedAt) : 'Not tested yet'}</div>
              ${cfg.lastError ? `<div class="err"><strong>Last Error:</strong> ${esc(cfg.lastError)}</div>` : ''}
            </div>
            <div>
              <strong style="font-size:13px;display:block;margin-bottom:6px">Signed Twilio Delivery Status Callback Endpoint</strong>
              <div class="ref-pill" style="font-size:12px;word-break:break-all">POST ${esc(webhookUrl)}</div>
              <p class="hint" style="margin-top:6px">Verified via Twilio <code>X-Twilio-Signature</code> (HMAC-SHA1). Messages only become <strong>Delivered</strong> after carrier confirmation arrives here.</p>
            </div>
          </div>

          <div class="card panel" style="display:grid;gap:10px">
            <h3>Configuration Audit History</h3>
            <div class="queue-list">
              ${audits.map((a) => `
                <div class="queue-item" style="cursor:default">
                  <div>
                    <strong>${esc(labelize(a.action))}</strong>
                    <small>${esc(a.summary)} · ${esc(a.actorName || 'Admin')}</small>
                  </div>
                  <span class="hint" style="white-space:nowrap">${when(a.createdAt)}</span>
                </div>`).join('') || '<p class="hint">No configuration changes recorded yet.</p>'}
            </div>
          </div>
        </div>
      </div>
    `;
  }

  function renderTemplatesTab(st) {
    return `
      <div class="card panel" style="display:grid;gap:16px">
        <div class="panel-head" style="margin-bottom:0">
          <div>
            <h3>SMS Message Templates</h3>
            <p class="hint">Manage reusable US housing &amp; logistics templates with dynamic placeholders: ${PLACEHOLDERS.map((p) => `<code>{{${p}}}</code>`).join(' ')}</p>
          </div>
          <div class="row-actions">
            <select id="sms-tpl-cat" style="min-height:38px;width:auto">
              <option value="">All Categories</option>
              ${TEMPLATE_CATEGORIES.map(([v, l]) => `<option value="${v}" ${st.templateCat === v ? 'selected' : ''}>${l}</option>`).join('')}
            </select>
            <button class="btn btn-primary btn-sm" id="sms-new-tpl" type="button">+ New Template</button>
          </div>
        </div>

        <div class="owner-grid">
          ${st.templates.map((t) => {
            const seg = estimateSegmentsClient(t.body);
            return `<article class="card owner-admin-card" style="gap:10px">
              <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px">
                <div>
                  <strong>${esc(t.name)}</strong>
                  <div class="hint">${esc(labelize(t.category))}${t.isSystem ? ' · Default' : ' · Custom'}</div>
                </div>
                <span class="badge ${t.active ? 'b-ok' : ''}">${t.active ? 'Active' : 'Paused'}</span>
              </div>
              <p style="font-size:13.5px;color:var(--ink-soft);background:var(--bg-sunken);padding:10px 12px;border-radius:10px;line-height:1.5">${esc(t.body)}</p>
              <div style="display:flex;flex-wrap:wrap;gap:5px">
                ${(t.placeholders || []).map((p) => `<span class="badge b-info">{{${esc(p)}}}</span>`).join('')}
                <span class="hint" style="margin-left:auto">${seg.chars} chars · ${seg.seg} seg</span>
              </div>
              <div class="row-actions" style="margin-top:auto">
                <button class="btn btn-primary btn-sm" data-use-tpl="${t.id}" type="button">Use in Test SMS →</button>
                <button class="btn btn-line btn-sm" data-edit-tpl="${t.id}" type="button">Edit</button>
                ${!t.isSystem ? `<button class="btn btn-quiet btn-sm" data-del-tpl="${t.id}" type="button">Delete</button>` : ''}
              </div>
            </article>`;
          }).join('') || '<div class="empty"><h3>No templates in this category</h3></div>'}
        </div>
      </div>
    `;
  }

  function renderTestTab(cfg, st) {
    const tp = st.testPrefill;
    const rendered = renderPreviewText(tp.message, tp.vars);
    const seg = estimateSegmentsClient(rendered);
    const estCost = cfg.provider === 'twilio' ? `$${(seg.seg * 0.0079).toFixed(4)} est.` : '$0.00 (Direct Device Link)';

    return `
      <div class="layout-2">
        <form id="sms-send-test-form" class="card panel" style="display:grid;gap:14px">
          <div class="panel-head" style="margin-bottom:0">
            <div>
              <h3>Send Test SMS</h3>
              <p class="hint">Active provider: <strong>${cfg.provider === 'twilio' ? 'Twilio Programmable SMS' : 'Direct Device SMS Links'}</strong> · Default code: <strong>${esc(cfg.defaultCountryCode)}</strong></p>
            </div>
            ${statusBadge(cfg.connectionStatus)}
          </div>

          <div class="grid-2">
            <label class="field">
              <span>Test Recipient Phone Number <b class="req">*</b></span>
              <input name="to" id="sms-test-to" required value="${esc(tp.to)}" placeholder="+1 (484) 406-5788">
              <span class="hint">Automatically validated &amp; normalized to E.164 before sending.</span>
            </label>
            <label class="field">
              <span>Load Template (Optional)</span>
              <select name="templateId" id="sms-test-tpl">
                <option value="">Custom message</option>
                ${st.templates.filter((t) => t.active).map((t) => `<option value="${t.id}" ${String(tp.templateId) === String(t.id) ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}
              </select>
            </label>
          </div>

          <label class="field">
            <span>Message Body <b class="req">*</b></span>
            <textarea name="message" id="sms-test-body" required style="min-height:110px">${esc(tp.message)}</textarea>
            <div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap" class="hint">
              <span id="sms-seg-info">${seg.chars} chars · ${seg.seg} segment${seg.seg === 1 ? '' : 's'} · ${estCost}</span>
              <span>Insert: ${PLACEHOLDERS.map((p) => `<button type="button" class="link-chip" data-insert-ph="{{${p}}}">{{${p}}}</button>`).join(' ')}</span>
            </div>
          </label>

          <details style="padding:12px 14px;border-radius:12px;background:var(--bg-sunken);border:1px solid var(--line)">
            <summary style="cursor:pointer;font-weight:700;font-size:13px">Dynamic Placeholder Sample Values</summary>
            <div class="grid-2" style="margin-top:12px">
              ${PLACEHOLDERS.map((p) => `
                <label class="field">
                  <span><code>{{${p}}}</code></span>
                  <input data-var-input="${p}" value="${esc(tp.vars[p] || '')}">
                </label>`).join('')}
            </div>
          </details>

          <button class="btn btn-primary btn-lg" type="submit" id="sms-test-submit">
            ${cfg.provider === 'twilio' ? 'Send Test SMS via Twilio' : 'Prepare & Open Direct Device SMS'}
          </button>
        </form>

        <div class="stack" style="display:grid;gap:16px;align-content:start">
          <div class="card panel" style="display:grid;gap:12px">
            <h3>Live Rendered Message Preview</h3>
            <div id="sms-live-rendered" style="padding:16px;border-radius:14px;background:var(--brand-soft);border:1px solid color-mix(in srgb,var(--brand) 25%,transparent);font-size:14.5px;line-height:1.55;white-space:pre-wrap">${esc(rendered)}</div>
            <p class="hint">
              ${cfg.provider === 'twilio'
                ? 'Honest delivery tracking: Twilio API acceptance is logged as <strong>Queued / Accepted</strong> — never falsely reported as Delivered until carrier callback confirmation arrives.'
                : 'Direct Device SMS mode opens your default SMS app with the recipient &amp; message prefilled and records the transaction as <strong>Prepared</strong> (distinct from Delivered).'}
            </p>
          </div>

          ${tp.lastResult ? `
            <div class="card panel" style="display:grid;gap:10px;border-color:${tp.lastResult.ok ? 'var(--emerald)' : 'var(--danger)'}">
              <div style="display:flex;justify-content:space-between;align-items:center">
                <strong>Latest Test Result</strong>
                ${statusBadge(tp.lastResult.status || (tp.lastResult.ok ? 'queued' : 'failed'))}
              </div>
              <p style="font-size:13.5px">${esc(tp.lastResult.message || tp.lastResult.error || '')}</p>
              ${tp.lastResult.recipientE164 ? `<div class="hint">Normalized E.164: <code>${esc(tp.lastResult.recipientE164)}</code>${tp.lastResult.providerMessageId ? ` · SID: <code>${esc(tp.lastResult.providerMessageId)}</code>` : ''}</div>` : ''}
              ${tp.lastResult.smsUri ? `<div><a class="btn btn-emerald btn-sm" href="${esc(tp.lastResult.smsUri)}">Open SMS App Composer ↗</a></div>` : ''}
            </div>
          ` : ''}
        </div>
      </div>
    `;
  }

  function renderLogsTab(st) {
    const data = st.logsData || { data: [], total: 0, page: 1, pageSize: 10 };
    return `
      <div class="card panel" style="display:grid;gap:14px">
        <div class="toolbar" style="margin:0">
          <label class="field"><span class="hint">Search</span><input id="sms-log-q" value="${esc(st.logsQ)}" placeholder="Recipient, message, SID, or error…"></label>
          <label class="field"><span class="hint">Status</span>
            <select id="sms-log-status">
              <option value="">All statuses</option>
              ${['prepared', 'queued', 'accepted', 'sent', 'delivered', 'undelivered', 'failed'].map((s) => `<option value="${s}" ${st.logsStatus === s ? 'selected' : ''}>${labelize(s)}</option>`).join('')}
            </select>
          </label>
          <label class="field"><span class="hint">Provider</span>
            <select id="sms-log-prov">
              <option value="">All providers</option>
              <option value="twilio" ${st.logsProvider === 'twilio' ? 'selected' : ''}>Twilio Programmable SMS</option>
              <option value="direct_device" ${st.logsProvider === 'direct_device' ? 'selected' : ''}>Direct Device SMS Link</option>
            </select>
          </label>
          <button class="btn btn-line btn-sm" id="sms-logs-refresh" type="button">Refresh</button>
        </div>

        <div class="table-wrap">
          <table class="responsive">
            <thead>
              <tr>
                <th>Recipient</th>
                <th>Message Preview</th>
                <th>Provider &amp; ID</th>
                <th>Status</th>
                <th>Cost</th>
                <th>Initiated By &amp; Time</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              ${(data.data || []).map((m) => `
                <tr>
                  <td data-label="Recipient">
                    <strong>${esc(m.recipientE164)}</strong>
                    <div class="hint">${esc(m.orgName || 'Platform Default')}</div>
                  </td>
                  <td data-label="Message">
                    <div style="max-width:280px;font-size:13.5px">${esc(m.body.slice(0, 92))}${m.body.length > 92 ? '…' : ''}</div>
                    <div class="hint">${m.segments || 1} segment${(m.segments || 1) === 1 ? '' : 's'}</div>
                  </td>
                  <td data-label="Provider">
                    <strong>${m.provider === 'twilio' ? 'Twilio' : 'Direct Device'}</strong>
                    <div class="hint">${m.providerMessageId ? `<code>${esc(m.providerMessageId.slice(0, 18))}…</code>` : 'Local Composer'}</div>
                  </td>
                  <td data-label="Status">
                    ${statusBadge(m.status)}
                    ${m.errorMessage ? `<div class="err" style="margin-top:4px;max-width:220px">${m.errorCode ? `[${esc(m.errorCode)}] ` : ''}${esc(m.errorMessage.slice(0, 80))}</div>` : ''}
                  </td>
                  <td data-label="Cost">
                    ${m.actualCostUsd != null
                      ? `<strong>$${Number(m.actualCostUsd).toFixed(4)}</strong><div class="hint">Actual</div>`
                      : `<strong>$${Number(m.estimatedCostUsd || 0).toFixed(4)}</strong><div class="hint">Est.</div>`}
                  </td>
                  <td data-label="Initiated By">
                    <strong>${esc(m.initiatorName || 'System')}</strong>
                    <div class="hint">${when(m.createdAt)}</div>
                  </td>
                  <td data-label="Actions">
                    ${m.provider === 'twilio' && ['failed', 'undelivered'].includes(m.status) && (m.retryCount || 0) < 3
                      ? `<button class="btn btn-sm btn-primary" data-retry-sms="${m.id}" type="button">Retry (${3 - (m.retryCount || 0)} left)</button>`
                      : '<span class="hint">—</span>'}
                  </td>
                </tr>`).join('') || '<tr><td colspan="7"><div class="empty"><h3>No SMS activity recorded yet</h3><p class="hint">Send a test SMS or prepare a Direct Device SMS link to populate delivery logs.</p></div></td></tr>'}
            </tbody>
          </table>
        </div>
        ${data.total > data.pageSize ? pager(data) : ''}
      </div>
    `;
  }

  function renderAnalyticsTab(st) {
    const a = st.analyticsData || { totals: {}, byDay: [], byOrg: [] };
    const t = a.totals || {};
    return `
      <div style="display:grid;gap:18px">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap">
          <p class="hint">Analytics clearly separate <strong>Gateway Delivered</strong> messages from <strong>Direct Device Prepared</strong> links, and <strong>Estimated Costs</strong> from <strong>Actual Provider Charges</strong>.</p>
          <select id="sms-analytics-days" style="min-height:38px;width:auto">
            <option value="7" ${st.analyticsDays === 7 ? 'selected' : ''}>Last 7 Days</option>
            <option value="30" ${st.analyticsDays === 30 ? 'selected' : ''}>Last 30 Days</option>
            <option value="90" ${st.analyticsDays === 90 ? 'selected' : ''}>Last 90 Days</option>
          </select>
        </div>

        <div class="kpis">
          <article class="card kpi"><div><span>Total SMS Activity</span><strong>${t.totalMessages || 0}</strong><em>${t.prepared || 0} direct links prepared</em></div><div class="kpi-ico"><i data-lucide="message-square"></i></div></article>
          <article class="card kpi"><div><span>Delivered (Confirmed)</span><strong>${t.delivered || 0}</strong><em>Success rate: ${t.deliverySuccessRate || 0}%</em></div><div class="kpi-ico green"><i data-lucide="check-circle-2"></i></div></article>
          <article class="card kpi"><div><span>Pending / Failed</span><strong>${t.pending || 0} / ${t.failed || 0}</strong><em>Awaiting carrier / failed</em></div><div class="kpi-ico amber"><i data-lucide="clock"></i></div></article>
          <article class="card kpi"><div><span>Est. vs Actual Cost</span><strong>$${Number(t.estimatedCostUsd || 0).toFixed(4)}</strong><em>Actual billed: ${t.hasActualProviderCharges ? `$${Number(t.actualProviderCostUsd || 0).toFixed(4)}` : 'Pending callback'}</em></div><div class="kpi-ico purple"><i data-lucide="dollar-sign"></i></div></article>
        </div>

        <div class="layout-2">
          <div class="card panel">
            <div class="panel-head"><h3>Daily SMS Activity Breakdown</h3></div>
            <div class="chart-box"><canvas id="sms-trend-chart"></canvas></div>
          </div>

          <div class="card panel">
            <div class="panel-head"><h3>Usage by Organisation</h3></div>
            <div class="table-wrap">
              <table class="responsive">
                <thead><tr><th>Organisation</th><th>Total</th><th>Delivered</th><th>Prepared</th><th>Est. Cost</th><th>Actual</th></tr></thead>
                <tbody>
                  ${(a.byOrg || []).map((o) => `
                    <tr>
                      <td data-label="Organisation"><strong>${esc(o.orgName)}</strong></td>
                      <td data-label="Total">${o.total}</td>
                      <td data-label="Delivered">${o.delivered}</td>
                      <td data-label="Prepared">${o.prepared}</td>
                      <td data-label="Est. Cost">$${Number(o.estimatedCostUsd || 0).toFixed(4)}</td>
                      <td data-label="Actual">$${Number(o.actualCostUsd || 0).toFixed(4)}</td>
                    </tr>`).join('') || '<tr><td colspan="6"><p class="hint" style="padding:14px">No organisation usage in this period.</p></td></tr>'}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    `;
  }

  function openTemplateDrawer(existing = null) {
    openDrawer({
      title: existing ? `Edit Template: ${existing.name}` : 'Create SMS Template',
      submitLabel: existing ? 'Save Template' : 'Create Template',
      body: `
        <div class="grid-2">
          <label class="field"><span>Template Name <b class="req">*</b></span><input name="name" required value="${esc(existing?.name || '')}" placeholder="e.g. Move-in Day Welcome"></label>
          <label class="field"><span>Category</span>
            <select name="category">${TEMPLATE_CATEGORIES.map(([v, l]) => `<option value="${v}" ${existing?.category === v ? 'selected' : ''}>${l}</option>`).join('')}</select>
          </label>
        </div>
        <label class="field">
          <span>Message Body <b class="req">*</b></span>
          <textarea name="body" required style="min-height:120px" placeholder="Use placeholders like {{tenant_name}}, {{property_name}}, {{amount}}, {{due_date}}, {{organisation_name}}">${esc(existing?.body || '')}</textarea>
          <span class="hint">Supported dynamic placeholders: ${PLACEHOLDERS.map((p) => `<code>{{${p}}}</code>`).join(' ')}</span>
        </label>
        ${existing ? `<label class="check-item"><input type="checkbox" name="active" value="1" ${existing.active ? 'checked' : ''}><span>Template Active</span></label>` : ''}`,
      onSubmit: async (fd) => {
        const payload = Object.fromEntries(fd);
        payload.orgId = state.orgId;
        if (existing) {
          payload.active = Boolean(fd.get('active'));
          await api(`/api/admin/sms/templates/${existing.id}`, { method: 'PATCH', body: payload });
          ctx.toast('SMS template updated.');
        } else {
          await api('/api/admin/sms/templates', { method: 'POST', body: payload });
          ctx.toast('SMS template created.');
        }
        draw();
      }
    });
  }

  function bindEvents() {
    container.querySelector('#sms-org-select')?.addEventListener('change', (e) => {
      state.orgId = Number(e.target.value);
      state.logsPage = 1;
      draw();
    });

    container.querySelectorAll('[data-sms-sub]').forEach((b) => {
      b.onclick = () => { state.subTab = b.dataset.smsSub; draw(); };
    });

    // Provider Tab Events
    const pForm = container.querySelector('#sms-provider-form');
    if (pForm) {
      pForm.querySelectorAll('input[name="provider"]').forEach((r) => {
        r.onchange = () => {
          pForm.querySelectorAll('.sms-provider-card').forEach((c) => c.classList.toggle('on', c.querySelector('input').checked));
          const tf = container.querySelector('#twilio-fields');
          if (tf) tf.hidden = r.value !== 'twilio';
        };
      });
      pForm.onsubmit = async (e) => {
        e.preventDefault();
        const btn = container.querySelector('#sms-save-btn');
        btn.disabled = true;
        try {
          const body = Object.fromEntries(new FormData(pForm));
          body.orgId = state.orgId;
          body.enabled = pForm.elements.enabled.checked;
          await api('/api/admin/sms/config', { method: 'PATCH', body });
          ctx.toast('SMS provider configuration saved securely!');
          draw();
        } catch (err) {
          ctx.toast(err.message);
          btn.disabled = false;
        }
      };
    }

    container.querySelector('#sms-test-conn-btn')?.addEventListener('click', async (e) => {
      const btn = e.currentTarget;
      btn.disabled = true;
      btn.textContent = 'Testing…';
      try {
        const res = await api('/api/admin/sms/test-connection', { method: 'POST', body: { orgId: state.orgId } });
        ctx.toast(res.message || 'Connection verified!');
        draw();
      } catch (err) {
        ctx.toast(err.message);
        draw();
      }
    });

    container.querySelector('#sms-reset-inherit')?.addEventListener('click', async () => {
      const ok = await confirmDialog({
        title: 'Inherit Platform Default SMS Config?',
        body: 'This removes the custom organisation override and reverts to the platform-managed SMS configuration.',
        confirmLabel: 'Reset to Platform'
      });
      if (!ok) return;
      await api(`/api/admin/sms/config?orgId=${state.orgId}`, { method: 'DELETE' });
      ctx.toast('Organisation now inherits Platform Default SMS settings.');
      draw();
    });

    // Templates Tab Events
    container.querySelector('#sms-tpl-cat')?.addEventListener('change', (e) => {
      state.templateCat = e.target.value;
      draw();
    });
    container.querySelector('#sms-new-tpl')?.addEventListener('click', () => openTemplateDrawer(null));
    container.querySelectorAll('[data-edit-tpl]').forEach((b) => {
      b.onclick = () => openTemplateDrawer(state.templates.find((t) => t.id === Number(b.dataset.editTpl)));
    });
    container.querySelectorAll('[data-del-tpl]').forEach((b) => {
      b.onclick = async () => {
        const ok = await confirmDialog({ title: 'Delete this SMS template?', body: 'This custom template will be removed permanently.', confirmLabel: 'Delete', danger: true });
        if (!ok) return;
        await api(`/api/admin/sms/templates/${b.dataset.delTpl}`, { method: 'DELETE' });
        ctx.toast('Template deleted.');
        draw();
      };
    });
    container.querySelectorAll('[data-use-tpl]').forEach((b) => {
      b.onclick = () => {
        const tpl = state.templates.find((t) => t.id === Number(b.dataset.useTpl));
        if (!tpl) return;
        state.testPrefill.templateId = tpl.id;
        state.testPrefill.message = tpl.body;
        state.subTab = 'test';
        draw();
      };
    });

    // Send Test SMS Tab Events
    const testForm = container.querySelector('#sms-send-test-form');
    if (testForm) {
      const bodyEl = container.querySelector('#sms-test-body');
      const toEl = container.querySelector('#sms-test-to');
      const tplEl = container.querySelector('#sms-test-tpl');
      const previewEl = container.querySelector('#sms-live-rendered');
      const segEl = container.querySelector('#sms-seg-info');
      const cfg = state.configData.config;

      const refreshPreview = () => {
        state.testPrefill.to = toEl.value;
        state.testPrefill.message = bodyEl.value;
        const rendered = renderPreviewText(bodyEl.value, state.testPrefill.vars);
        if (previewEl) previewEl.textContent = rendered;
        const seg = estimateSegmentsClient(rendered);
        const estCost = cfg.provider === 'twilio' ? `$${(seg.seg * 0.0079).toFixed(4)} est.` : '$0.00 (Direct Device Link)';
        if (segEl) segEl.textContent = `${seg.chars} chars · ${seg.seg} segment${seg.seg === 1 ? '' : 's'} · ${estCost}`;
      };

      bodyEl.addEventListener('input', refreshPreview);
      toEl.addEventListener('input', refreshPreview);
      tplEl?.addEventListener('change', () => {
        state.testPrefill.templateId = tplEl.value;
        const found = state.templates.find((t) => String(t.id) === String(tplEl.value));
        if (found) { bodyEl.value = found.body; refreshPreview(); }
      });
      container.querySelectorAll('[data-var-input]').forEach((inp) => {
        inp.addEventListener('input', () => {
          state.testPrefill.vars[inp.dataset.varInput] = inp.value;
          refreshPreview();
        });
      });
      container.querySelectorAll('[data-insert-ph]').forEach((btn) => {
        btn.onclick = () => {
          bodyEl.value = `${bodyEl.value}${bodyEl.value.endsWith(' ') || !bodyEl.value ? '' : ' '}${btn.dataset.insertPh}`;
          refreshPreview();
          bodyEl.focus();
        };
      });

      testForm.onsubmit = async (e) => {
        e.preventDefault();
        const btn = container.querySelector('#sms-test-submit');
        btn.disabled = true;
        const origText = btn.textContent;
        btn.textContent = cfg.provider === 'twilio' ? 'Sending via Twilio…' : 'Preparing SMS Link…';
        try {
          const res = await api('/api/admin/sms/send-test', {
            method: 'POST',
            body: {
              orgId: state.orgId,
              to: toEl.value,
              templateId: tplEl?.value || null,
              message: bodyEl.value,
              variables: state.testPrefill.vars
            }
          });
          state.testPrefill.lastResult = res;
          ctx.toast(res.message || 'SMS request processed.');
          if (res.provider === 'direct_device' && res.smsUri) {
            window.location.href = res.smsUri;
          }
          draw();
        } catch (err) {
          state.testPrefill.lastResult = { ok: false, status: 'failed', error: err.message };
          ctx.toast(err.message);
          btn.disabled = false;
          btn.textContent = origText;
          draw();
        }
      };
    }

    // Delivery Logs Tab Events
    let logTimer;
    container.querySelector('#sms-log-q')?.addEventListener('input', (e) => {
      clearTimeout(logTimer);
      logTimer = setTimeout(() => { state.logsQ = e.target.value; state.logsPage = 1; draw(); }, 260);
    });
    container.querySelector('#sms-log-status')?.addEventListener('change', (e) => { state.logsStatus = e.target.value; state.logsPage = 1; draw(); });
    container.querySelector('#sms-log-prov')?.addEventListener('change', (e) => { state.logsProvider = e.target.value; state.logsPage = 1; draw(); });
    container.querySelector('#sms-logs-refresh')?.addEventListener('click', () => draw());
    bindPager(container, (p) => { state.logsPage = p; draw(); });
    container.querySelectorAll('[data-retry-sms]').forEach((b) => {
      b.onclick = async () => {
        b.disabled = true;
        try {
          const res = await api(`/api/admin/sms/logs/${b.dataset.retrySms}/retry`, { method: 'POST', body: {} });
          ctx.toast(res.message || 'Retry queued with Twilio.');
          draw();
        } catch (err) {
          ctx.toast(err.message);
          b.disabled = false;
        }
      };
    });

    // Analytics Tab Events & Chart
    container.querySelector('#sms-analytics-days')?.addEventListener('change', (e) => {
      state.analyticsDays = Number(e.target.value);
      draw();
    });
    if (state.subTab === 'analytics') {
      const c = container.querySelector('#sms-trend-chart');
      const byDay = state.analyticsData?.byDay || [];
      if (c) {
        chart(c, {
          type: 'bar',
          data: {
            labels: byDay.length ? byDay.map((d) => d.day) : ['No Activity Yet'],
            datasets: [
              { label: 'Delivered', data: byDay.length ? byDay.map((d) => d.delivered) : [0], backgroundColor: cssVar('--emerald') || '#059669', borderRadius: 6 },
              { label: 'Pending', data: byDay.length ? byDay.map((d) => d.pending) : [0], backgroundColor: cssVar('--chart-3') || '#22c55e', borderRadius: 6 },
              { label: 'Prepared (Direct Link)', data: byDay.length ? byDay.map((d) => d.prepared) : [0], backgroundColor: cssVar('--brand') || '#15803d', borderRadius: 6 },
              { label: 'Failed', data: byDay.length ? byDay.map((d) => d.failed) : [0], backgroundColor: cssVar('--danger') || '#dc2626', borderRadius: 6 }
            ]
          },
          options: {
            plugins: { legend: { position: 'bottom', labels: { color: cssVar('--ink-soft'), boxWidth: 10, usePointStyle: true } } },
            scales: {
              x: { stacked: true, grid: { display: false }, ticks: { color: cssVar('--ink-faint') } },
              y: { stacked: true, beginAtZero: true, ticks: { stepSize: 1, color: cssVar('--ink-faint') }, grid: { color: cssVar('--line') } }
            }
          }
        });
      }
    }
  }

  await draw();
}
