// Production SMS Configuration, Templates, Delivery Tracking, Webhook Verification & Analytics Module
const crypto = require('crypto');
const { all, get, run } = require('./db');
const {
  asyncRoute, fail, requirePerm, text, num, oneOf, camel, nowIso, audit, pageParams, setting
} = require('./lib');

const smsHits = new Map();
function limited(key, max = 12, windowMs = 60000) {
  const now = Date.now();
  const list = (smsHits.get(key) || []).filter((t) => now - t < windowMs);
  if (list.length >= max) {
    smsHits.set(key, list);
    return true;
  }
  list.push(now);
  smsHits.set(key, list);
  return false;
}

const PROVIDERS = ['direct_device', 'twilio'];
const CATEGORIES = [
  'rent_reminder', 'payment_confirmation', 'lease_renewal',
  'maintenance_update', 'application_update', 'account_notification', 'custom'
];
const SMS_STATUSES = ['prepared', 'queued', 'accepted', 'sent', 'delivered', 'undelivered', 'failed'];
const ESTIMATED_USD_PER_SEGMENT = 0.0079; // Standard US Twilio outbound estimate (clearly marked as estimate)

// ==================== AES-256-GCM CREDENTIAL ENCRYPTION ====================
const ENC_KEY = crypto.scryptSync(
  process.env.SMS_ENCRYPTION_KEY || process.env.AUTH_SECRET || 'ihpms-dev-secret-change-me',
  'mrl-sms-salt-v1',
  32
);

function encryptSecret(plaintext) {
  const val = String(plaintext || '').trim();
  if (!val) return null;
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', ENC_KEY, iv);
  const encrypted = Buffer.concat([cipher.update(val, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `v1:${iv.toString('hex')}:${tag.toString('hex')}:${encrypted.toString('hex')}`;
}

function decryptSecret(payload) {
  if (!payload) return '';
  if (!String(payload).startsWith('v1:')) return String(payload);
  try {
    const [, ivHex, tagHex, dataHex] = String(payload).split(':');
    const decipher = crypto.createDecipheriv('aes-256-gcm', ENC_KEY, Buffer.from(ivHex, 'hex'));
    decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
    return Buffer.concat([decipher.update(Buffer.from(dataHex, 'hex')), decipher.final()]).toString('utf8');
  } catch {
    return '';
  }
}

function maskSecret(val) {
  if (!val) return '';
  if (val.length <= 8) return '••••••••';
  return `${val.slice(0, 4)}••••••${val.slice(-4)}`;
}

// ==================== PHONE NORMALIZATION & E.164 VALIDATION ====================
function normalizeCountryCode(code) {
  const raw = String(code || '+1').trim().replace(/[^\d+]/g, '');
  if (!raw) return '+1';
  const cc = raw.startsWith('+') ? raw : `+${raw}`;
  if (!/^\+[1-9]\d{0,3}$/.test(cc)) fail(400, 'Default country code must be a valid dialing code such as +1.');
  return cc;
}

function normalizePhoneE164(input, defaultCountryCode = '+1') {
  const raw = String(input || '').trim();
  if (!raw) fail(400, 'Enter a valid recipient phone number.');
  const cc = normalizeCountryCode(defaultCountryCode);
  const stripped = raw.replace(/[\s().-]/g, '');
  let e164 = '';

  if (stripped.startsWith('+')) {
    e164 = `+${stripped.slice(1).replace(/\D/g, '')}`;
  } else if (/^00[1-9]\d{7,14}$/.test(stripped)) {
    e164 = `+${stripped.slice(2)}`;
  } else {
    const digits = stripped.replace(/\D/g, '');
    if (cc === '+1' && digits.length === 11 && digits.startsWith('1')) {
      e164 = `+${digits}`;
    } else if (cc === '+1' && digits.length === 10) {
      e164 = `+1${digits}`;
    } else if (cc !== '+1' && digits.length >= 7 && digits.length <= 14) {
      e164 = `${cc}${digits.replace(/^0+/, '')}`;
    } else {
      fail(400, 'Phone number format is invalid. Use a 10-digit US number or E.164 format (e.g. +14844065788).');
    }
  }

  if (!/^\+[1-9]\d{7,14}$/.test(e164)) {
    fail(400, 'Phone number must be valid E.164 format (8 to 15 digits, country code cannot start with 0).');
  }
  const allDigits = e164.slice(1);
  if (e164.startsWith('+1')) {
    const national = allDigits.slice(1);
    if (!/^[2-9]\d{2}[2-9]\d{6}$/.test(national)) {
      fail(400, 'Invalid US (+1) phone number. Enter a valid 10-digit US number (area code and exchange cannot start with 0 or 1).');
    }
  }
  const display = e164.startsWith('+1') && allDigits.length === 11
    ? `+1 (${allDigits.slice(1, 4)}) ${allDigits.slice(4, 7)}-${allDigits.slice(7)}`
    : e164;

  return { e164, display, raw };
}

function estimateSegments(body) {
  const str = String(body || '');
  const isUnicode = /[^\x00-\x7F]/.test(str);
  const single = isUnicode ? 70 : 160;
  const multi = isUnicode ? 67 : 153;
  if (str.length <= single) return 1;
  return Math.max(1, Math.ceil(str.length / multi));
}

function extractPlaceholders(body) {
  const found = new Set();
  const re = /\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g;
  let m;
  while ((m = re.exec(String(body || ''))) !== null) found.add(m[1]);
  return [...found];
}

function renderTemplateBody(body, vars = {}) {
  return String(body || '').replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_, key) => {
    const val = vars[key];
    return val !== undefined && val !== null && String(val).trim() !== '' ? String(val) : `{{${key}}}`;
  });
}

// ==================== ORGANISATION SCOPING & CONFIG HELPERS ====================
function resolveOrgId(user, requestedOrgId) {
  const parsed = requestedOrgId !== undefined && requestedOrgId !== '' && requestedOrgId !== null
    ? Number(requestedOrgId)
    : 0;
  if (!Number.isInteger(parsed) || parsed < 0) fail(400, 'Invalid organisation identifier.');
  if (user.role === 'super_admin' || user.role === 'managing_director') {
    if (parsed > 0 && !get('SELECT id FROM branches WHERE id = ?', [parsed])) {
      fail(404, 'Selected organisation/office was not found.');
    }
    return parsed;
  }
  // Strict organisation-level data isolation for non-super-admins
  if (!user.branch_id) fail(403, 'No organisation is assigned to your account.');
  if (parsed > 0 && parsed !== user.branch_id) fail(403, 'You cannot access another organisation’s SMS settings.');
  return user.branch_id;
}

function getRawConfig(orgId) {
  const exact = get('SELECT * FROM sms_configurations WHERE org_id = ?', [orgId]);
  if (exact) return { row: exact, inheritedFromPlatform: false };
  const platform = get('SELECT * FROM sms_configurations WHERE org_id = 0');
  return { row: platform, inheritedFromPlatform: orgId !== 0 };
}

function presentConfig(row, orgId, inheritedFromPlatform = false) {
  const sid = decryptSecret(row?.twilio_account_sid_enc);
  const token = decryptSecret(row?.twilio_auth_token_enc);
  const provider = row?.provider || 'direct_device';
  const hasCreds = Boolean(sid && token && row?.twilio_from_number);
  let connectionStatus = row?.connection_status || (provider === 'direct_device' ? 'ready' : 'not_configured');
  if (provider === 'direct_device') connectionStatus = row?.enabled ? 'ready' : 'disabled';
  else if (!hasCreds && connectionStatus === 'ready') connectionStatus = 'not_configured';

  return {
    orgId,
    scope: orgId === 0 ? 'platform' : 'organisation',
    inheritedFromPlatform,
    provider,
    enabled: Boolean(row?.enabled ?? 1),
    defaultCountryCode: row?.default_country_code || '+1',
    hasAccountSid: Boolean(sid),
    accountSidMasked: maskSecret(sid),
    hasAuthToken: Boolean(token),
    twilioFromNumber: row?.twilio_from_number || '',
    statusCallbackUrl: row?.status_callback_url || '',
    connectionStatus,
    lastTestedAt: row?.last_tested_at || null,
    lastError: row?.last_error || null,
    updatedAt: row?.updated_at || null
  };
}

function recordSmsAudit(orgId, actorId, action, summary) {
  run(
    'INSERT INTO sms_config_audit (org_id, actor_id, action, summary, created_at) VALUES (?, ?, ?, ?, ?)',
    [orgId, actorId || null, action, summary, nowIso()]
  );
  audit(actorId, `sms.${action}`, 'sms_config', orgId, summary);
}

// ==================== TWILIO LIVE API & SIGNATURE VERIFICATION ====================
async function verifyTwilioCredentials(sid, token, fromNumber) {
  if (!sid || !/^AC[a-fA-F0-9]{32}$/.test(sid)) {
    fail(400, 'Twilio Account SID must start with "AC" followed by 32 hex characters.');
  }
  if (!token || token.length < 16) {
    fail(400, 'Enter a valid Twilio Auth Token.');
  }
  const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(sid)}.json`, {
    method: 'GET',
    headers: {
      Authorization: `Basic ${Buffer.from(`${sid}:${token}`).toString('base64')}`
    }
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const errMsg = data.message || `Twilio authentication failed (HTTP ${res.status}).`;
    return { ok: false, error: errMsg, code: String(data.code || res.status) };
  }
  if (data.status && data.status !== 'active') {
    return { ok: false, error: `Twilio account is currently "${data.status}".`, code: 'ACCOUNT_INACTIVE' };
  }
  return {
    ok: true,
    accountName: data.friendly_name || 'Twilio Account',
    accountType: data.type || 'Full',
    fromNumber: fromNumber || ''
  };
}

function verifyTwilioWebhookSignature(req, authToken) {
  const sig = req.headers['x-twilio-signature'];
  if (!sig || !authToken) return false;
  const proto = req.headers['x-forwarded-proto'] || req.protocol || 'https';
  const host = req.headers['x-forwarded-host'] || req.get('host');
  const fullUrl = `${proto}://${host}${req.originalUrl}`;
  const params = req.body && typeof req.body === 'object' ? req.body : {};
  const payload = fullUrl + Object.keys(params).sort().map((k) => `${k}${params[k] ?? ''}`).join('');
  const expected = crypto.createHmac('sha1', authToken).update(payload, 'utf8').digest('base64');
  const a = Buffer.from(String(sig));
  const b = Buffer.from(expected);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

async function dispatchSmsViaTwilio({ orgId, cfgRow, recipientE164, recipientRaw, body, templateId, userId, parentMessageId = null, retryCount = 0 }) {
  const sid = decryptSecret(cfgRow.twilio_account_sid_enc);
  const token = decryptSecret(cfgRow.twilio_auth_token_enc);
  const from = cfgRow.twilio_from_number;
  if (!sid || !token || !from) {
    fail(400, 'Twilio Account SID, Auth Token, and Sender Phone Number must be configured before sending.');
  }
  const fromNorm = normalizePhoneE164(from, cfgRow.default_country_code || '+1').e164;
  const segments = estimateSegments(body);
  const estimatedCost = Number((segments * ESTIMATED_USD_PER_SEGMENT).toFixed(5));
  const stamp = nowIso();

  const msgId = Number(run(
    `INSERT INTO sms_messages (
      org_id, provider, recipient_raw, recipient_e164, sender, template_id, body, segments,
      status, estimated_cost_usd, retry_count, parent_message_id, initiated_by, created_at, updated_at
    ) VALUES (?, 'twilio', ?, ?, ?, ?, ?, ?, 'queued', ?, ?, ?, ?, ?, ?)`,
    [orgId, recipientRaw, recipientE164, fromNorm, templateId || null, body, segments, estimatedCost, retryCount, parentMessageId, userId || null, stamp, stamp]
  ).lastInsertRowid);

  const form = new URLSearchParams({
    From: fromNorm,
    To: recipientE164,
    Body: body
  });
  if (cfgRow.status_callback_url && /^https:\/\//i.test(cfgRow.status_callback_url)) {
    form.set('StatusCallback', cfgRow.status_callback_url);
  }

  try {
    const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(sid)}/Messages.json`, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${Buffer.from(`${sid}:${token}`).toString('base64')}`,
        'Content-Type': 'application/x-www-form-urlencoded'
      },
      body: form.toString()
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const errCode = String(data.code || res.status);
      const errMsg = data.message || `Twilio API rejected message (HTTP ${res.status}).`;
      run(
        `UPDATE sms_messages SET status = 'failed', error_code = ?, error_message = ?, updated_at = ? WHERE id = ?`,
        [errCode, errMsg, nowIso(), msgId]
      );
      return {
        ok: false,
        id: msgId,
        status: 'failed',
        errorCode: errCode,
        errorMessage: errMsg
      };
    }

    // NEVER falsely mark as 'delivered' when Twilio merely accepted/queued the message!
    const rawStatus = String(data.status || 'queued').toLowerCase();
    const mappedStatus = ['queued', 'accepted', 'sending', 'sent'].includes(rawStatus)
      ? (rawStatus === 'sending' ? 'queued' : rawStatus)
      : 'queued';
    const actualPrice = data.price != null ? Math.abs(Number(data.price)) : null;

    run(
      `UPDATE sms_messages SET provider_message_id = ?, status = ?, actual_cost_usd = ?, updated_at = ? WHERE id = ?`,
      [data.sid || null, mappedStatus, Number.isFinite(actualPrice) ? actualPrice : null, nowIso(), msgId]
    );

    return {
      ok: true,
      id: msgId,
      provider: 'twilio',
      providerMessageId: data.sid || null,
      status: mappedStatus,
      segments,
      estimatedCostUsd: estimatedCost,
      actualCostUsd: Number.isFinite(actualPrice) ? actualPrice : null,
      note: 'Accepted by Twilio for delivery. Final delivery status updates via Twilio Status Callback webhook.'
    };
  } catch (err) {
    run(
      `UPDATE sms_messages SET status = 'failed', error_code = 'NETWORK_ERROR', error_message = ?, updated_at = ? WHERE id = ?`,
      [String(err.message || 'Network failure reaching Twilio API').slice(0, 400), nowIso(), msgId]
    );
    return {
      ok: false,
      id: msgId,
      status: 'failed',
      errorCode: 'NETWORK_ERROR',
      errorMessage: err.message || 'Network error reaching Twilio API.'
    };
  }
}

// ==================== EXPRESS ROUTES ====================
function mountSms(app) {
  // List organisations/offices available to the admin for SMS multi-org scoping
  app.get('/api/admin/sms/config', requirePerm('settings.view'), asyncRoute((req, res) => {
    const orgId = resolveOrgId(req.user, req.query.orgId);
    const { row, inheritedFromPlatform } = getRawConfig(orgId);
    const orgs = req.user.role === 'super_admin' || req.user.role === 'managing_director'
      ? [{ id: 0, name: 'Platform Default (All US Offices)', city: 'Nationwide' }, ...all("SELECT b.id, b.name, b.city FROM branches b JOIN countries c ON c.id = b.country_id WHERE c.code = 'US' ORDER BY b.id")]
      : all('SELECT id, name, city FROM branches WHERE id = ?', [req.user.branch_id]);
    const recentAudit = all(
      `SELECT a.*, u.full_name AS actor_name FROM sms_config_audit a LEFT JOIN users u ON u.id = a.actor_id
       WHERE a.org_id = ? ORDER BY a.id DESC LIMIT 10`,
      [orgId]
    ).map(camel);
    res.json({
      config: presentConfig(row, orgId, inheritedFromPlatform),
      organisations: orgs,
      webhookUrl: `${req.protocol}://${req.get('host')}/api/webhooks/twilio/sms-status`,
      recentAudit
    });
  }));

  // Save / update SMS provider configuration (encrypted credentials, org isolation, auditable)
  app.patch('/api/admin/sms/config', requirePerm('settings.manage'), asyncRoute((req, res) => {
    const orgId = resolveOrgId(req.user, req.body?.orgId);
    const existing = get('SELECT * FROM sms_configurations WHERE org_id = ?', [orgId]);
    const provider = oneOf(req.body?.provider || existing?.provider || 'direct_device', PROVIDERS, 'SMS provider');
    const enabled = req.body?.enabled === true || req.body?.enabled === 'true' || req.body?.enabled === 1 ? 1 : 0;
    const defaultCountryCode = normalizeCountryCode(req.body?.defaultCountryCode || existing?.default_country_code || '+1');

    let sidEnc = existing?.twilio_account_sid_enc || null;
    let tokenEnc = existing?.twilio_auth_token_enc || null;
    const rawSid = String(req.body?.twilioAccountSid || '').trim();
    const rawToken = String(req.body?.twilioAuthToken || '').trim();
    if (rawSid && !rawSid.includes('••••')) {
      if (!/^AC[a-fA-F0-9]{32}$/.test(rawSid)) {
        fail(400, 'Invalid Twilio Account SID. It must start with "AC" followed by 32 hex characters.');
      }
      sidEnc = encryptSecret(rawSid);
    }
    if (rawToken && !rawToken.includes('••••')) {
      if (rawToken.length < 16) fail(400, 'Twilio Auth Token looks too short.');
      tokenEnc = encryptSecret(rawToken);
    }

    let fromNum = existing?.twilio_from_number || '';
    if (req.body?.twilioFromNumber !== undefined) {
      const f = String(req.body.twilioFromNumber || '').trim();
      fromNum = f ? normalizePhoneE164(f, defaultCountryCode).e164 : '';
    }
    const callbackUrl = text(req.body?.statusCallbackUrl ?? existing?.status_callback_url ?? '', 300);
    if (callbackUrl && !/^https?:\/\/.+/i.test(callbackUrl)) {
      fail(400, 'Status Callback URL must start with https:// or http://.');
    }

    const hasCreds = Boolean(sidEnc && tokenEnc && fromNum);
    const connectionStatus = provider === 'direct_device'
      ? (enabled ? 'ready' : 'disabled')
      : (hasCreds ? (existing?.connection_status === 'connected' && !rawSid && !rawToken ? 'connected' : 'not_tested') : 'not_configured');

    const stamp = nowIso();
    if (existing) {
      run(
        `UPDATE sms_configurations
         SET provider = ?, enabled = ?, default_country_code = ?, twilio_account_sid_enc = ?, twilio_auth_token_enc = ?,
             twilio_from_number = ?, status_callback_url = ?, connection_status = ?, updated_by = ?, updated_at = ?
         WHERE org_id = ?`,
        [provider, enabled, defaultCountryCode, sidEnc, tokenEnc, fromNum || null, callbackUrl || null, connectionStatus, req.user.id, stamp, orgId]
      );
    } else {
      run(
        `INSERT INTO sms_configurations (
           org_id, scope, provider, enabled, default_country_code, twilio_account_sid_enc, twilio_auth_token_enc,
           twilio_from_number, status_callback_url, connection_status, updated_by, created_at, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [orgId, orgId === 0 ? 'platform' : 'organisation', provider, enabled, defaultCountryCode, sidEnc, tokenEnc, fromNum || null, callbackUrl || null, connectionStatus, req.user.id, stamp, stamp]
      );
    }

    // Keep legacy platform settings keys cleanly synchronized when orgId === 0
    if (orgId === 0) {
      run("INSERT INTO settings (key, value) VALUES ('sms_provider', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value", [provider === 'twilio' ? 'twilio_sms' : 'direct_device']);
      run("INSERT INTO settings (key, value) VALUES ('sms_api_enabled', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value", [enabled ? 'true' : 'false']);
      if (fromNum) run("INSERT INTO settings (key, value) VALUES ('twilio_from', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value", [fromNum]);
    }

    recordSmsAudit(
      orgId,
      req.user.id,
      'config.update',
      `Updated SMS provider=${provider}, enabled=${Boolean(enabled)}, countryCode=${defaultCountryCode}${rawSid ? ', rotated Twilio SID' : ''}${rawToken ? ', rotated Twilio Auth Token' : ''}.`
    );
    const updated = get('SELECT * FROM sms_configurations WHERE org_id = ?', [orgId]);
    res.json({ ok: true, config: presentConfig(updated, orgId, false) });
  }));

  // Reset an organisation back to inheriting Platform Default
  app.delete('/api/admin/sms/config', requirePerm('settings.manage'), asyncRoute((req, res) => {
    const orgId = resolveOrgId(req.user, req.query.orgId || req.body?.orgId);
    if (orgId === 0) fail(400, 'Platform default configuration cannot be deleted.');
    run('DELETE FROM sms_configurations WHERE org_id = ?', [orgId]);
    recordSmsAudit(orgId, req.user.id, 'config.inherit_platform', 'Reset organisation SMS config to inherit Platform Default.');
    const { row, inheritedFromPlatform } = getRawConfig(orgId);
    res.json({ ok: true, config: presentConfig(row, orgId, inheritedFromPlatform) });
  }));

  // Validate Twilio provider connection without sending a paid SMS
  app.post('/api/admin/sms/test-connection', requirePerm('settings.manage'), asyncRoute(async (req, res) => {
    if (limited(`sms_conn:${req.user.id}`, 10, 60000)) fail(429, 'Too many connection checks. Wait a moment and try again.');
    const orgId = resolveOrgId(req.user, req.body?.orgId);
    const { row } = getRawConfig(orgId);
    if (!row) fail(400, 'SMS configuration not found.');

    if (row.provider === 'direct_device') {
      const stamp = nowIso();
      run(`UPDATE sms_configurations SET connection_status = ?, last_tested_at = ?, last_error = NULL, updated_at = ? WHERE org_id = ?`,
        [row.enabled ? 'ready' : 'disabled', stamp, stamp, row.org_id]);
      return res.json({
        ok: true,
        provider: 'direct_device',
        connectionStatus: row.enabled ? 'ready' : 'disabled',
        message: 'Direct Device SMS Links are ready to use with zero external gateway cost.'
      });
    }

    const sid = decryptSecret(row.twilio_account_sid_enc);
    const token = decryptSecret(row.twilio_auth_token_enc);
    if (!sid || !token) fail(400, 'Save your Twilio Account SID and Auth Token first before testing the connection.');

    try {
      const check = await verifyTwilioCredentials(sid, token, row.twilio_from_number);
      const stamp = nowIso();
      if (!check.ok) {
        run(`UPDATE sms_configurations SET connection_status = 'error', last_tested_at = ?, last_error = ?, updated_at = ? WHERE org_id = ?`,
          [stamp, check.error, stamp, row.org_id]);
        recordSmsAudit(orgId, req.user.id, 'connection.failed', `Twilio connection failed: ${check.error}`);
        return res.status(400).json({ ok: false, connectionStatus: 'error', error: check.error });
      }
      run(`UPDATE sms_configurations SET connection_status = 'connected', last_tested_at = ?, last_error = NULL, updated_at = ? WHERE org_id = ?`,
        [stamp, stamp, row.org_id]);
      recordSmsAudit(orgId, req.user.id, 'connection.verified', `Verified Twilio account (${check.accountName}).`);
      res.json({
        ok: true,
        provider: 'twilio',
        connectionStatus: 'connected',
        message: `Connected to Twilio account "${check.accountName}" (${check.accountType}).`
      });
    } catch (err) {
      const stamp = nowIso();
      run(`UPDATE sms_configurations SET connection_status = 'error', last_tested_at = ?, last_error = ?, updated_at = ? WHERE org_id = ?`,
        [stamp, err.message, stamp, row.org_id]);
      fail(502, `Could not reach Twilio API: ${err.message}`);
    }
  }));

  // Send Test SMS (Twilio API) OR Prepare Direct Device SMS Link
  app.post('/api/admin/sms/send-test', requirePerm('settings.manage'), asyncRoute(async (req, res) => {
    if (limited(`sms_send:${req.user.id}`, 12, 60000)) fail(429, 'SMS rate limit reached. Please wait a minute before sending more messages.');
    const orgId = resolveOrgId(req.user, req.body?.orgId);
    const { row } = getRawConfig(orgId);
    if (!row || !row.enabled) fail(400, 'SMS functionality is currently disabled for this organisation. Enable SMS first.');

    const phone = normalizePhoneE164(req.body?.to, row.default_country_code || '+1');
    const templateId = req.body?.templateId ? num(req.body.templateId, { integer: true, min: 1 }) : null;
    const rawMsg = text(req.body?.message, 1600, { required: true, label: 'Test message' });
    const vars = req.body?.variables && typeof req.body.variables === 'object' ? req.body.variables : {};
    const rendered = renderTemplateBody(rawMsg, {
      organisation_name: setting('org_name', 'Manrealestate and Logistics LLC'),
      ...vars
    });

    if (row.provider === 'direct_device') {
      const smsUri = `sms:${phone.e164}?body=${encodeURIComponent(rendered)}`;
      const segments = estimateSegments(rendered);
      const stamp = nowIso();
      const id = Number(run(
        `INSERT INTO sms_messages (
           org_id, provider, recipient_raw, recipient_e164, sender, template_id, body, segments,
           status, estimated_cost_usd, actual_cost_usd, initiated_by, created_at, updated_at
         ) VALUES (?, 'direct_device', ?, ?, 'Device SMS App', ?, ?, ?, 'prepared', 0, 0, ?, ?, ?)`,
        [orgId, phone.raw, phone.e164, templateId, rendered, segments, req.user.id, stamp, stamp]
      ).lastInsertRowid);
      return res.status(201).json({
        ok: true,
        id,
        provider: 'direct_device',
        status: 'prepared',
        recipientE164: phone.e164,
        recipientDisplay: phone.display,
        smsUri,
        segments,
        message: 'Direct Device SMS link prepared. Your device SMS composer will open — message delivery occurs only after you tap Send on your device.'
      });
    }

    const result = await dispatchSmsViaTwilio({
      orgId,
      cfgRow: row,
      recipientE164: phone.e164,
      recipientRaw: phone.raw,
      body: rendered,
      templateId,
      userId: req.user.id
    });
    if (!result.ok) {
      return res.status(400).json({
        ok: false,
        id: result.id,
        status: 'failed',
        error: result.errorMessage,
        errorCode: result.errorCode
      });
    }
    res.status(201).json({
      ...result,
      recipientE164: phone.e164,
      recipientDisplay: phone.display,
      message: `Twilio accepted the message (status: ${result.status.toUpperCase()}). Delivery will confirm once the carrier callback arrives.`
    });
  }));

  // Record when an admin opens a Direct Device SMS Link from elsewhere in the dashboard
  app.post('/api/admin/sms/direct-log', requirePerm('settings.view'), asyncRoute((req, res) => {
    const orgId = resolveOrgId(req.user, req.body?.orgId);
    const { row } = getRawConfig(orgId);
    const phone = normalizePhoneE164(req.body?.to, row?.default_country_code || '+1');
    const body = text(req.body?.message, 1600, { required: true, label: 'Message' });
    const templateId = req.body?.templateId ? num(req.body.templateId, { integer: true, min: 1 }) : null;
    const segments = estimateSegments(body);
    const stamp = nowIso();
    const id = Number(run(
      `INSERT INTO sms_messages (
         org_id, provider, recipient_raw, recipient_e164, sender, template_id, body, segments,
         status, estimated_cost_usd, actual_cost_usd, initiated_by, created_at, updated_at
       ) VALUES (?, 'direct_device', ?, ?, 'Device SMS App', ?, ?, ?, 'prepared', 0, 0, ?, ?, ?)`,
      [orgId, phone.raw, phone.e164, templateId, body, segments, req.user.id, stamp, stamp]
    ).lastInsertRowid);
    res.status(201).json({
      ok: true,
      id,
      status: 'prepared',
      smsUri: `sms:${phone.e164}?body=${encodeURIComponent(body)}`
    });
  }));

  // ==================== SMS TEMPLATES CRUD ====================
  app.get('/api/admin/sms/templates', requirePerm('settings.view'), asyncRoute((req, res) => {
    const orgId = resolveOrgId(req.user, req.query.orgId);
    const where = ['(org_id = 0 OR org_id = ?)'];
    const params = [orgId];
    if (req.query.category) {
      where.push('category = ?');
      params.push(oneOf(req.query.category, CATEGORIES, 'category'));
    }
    const rows = all(`SELECT * FROM sms_templates WHERE ${where.join(' AND ')} ORDER BY is_system DESC, id DESC`, params)
      .map((r) => ({ ...camel(r), placeholders: JSON.parse(r.placeholders || '[]'), active: Boolean(r.active), isSystem: Boolean(r.is_system) }));
    res.json({ data: rows });
  }));

  app.post('/api/admin/sms/templates', requirePerm('settings.manage'), asyncRoute((req, res) => {
    const orgId = resolveOrgId(req.user, req.body?.orgId);
    const category = oneOf(req.body?.category || 'custom', CATEGORIES, 'category');
    const name = text(req.body?.name, 120, { required: true, label: 'Template name' });
    const body = text(req.body?.body, 1200, { required: true, label: 'Template message' });
    const placeholders = extractPlaceholders(body);
    const stamp = nowIso();
    const id = Number(run(
      `INSERT INTO sms_templates (org_id, category, name, body, placeholders, is_system, active, created_by, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, 0, 1, ?, ?, ?)`,
      [orgId, category, name, body, JSON.stringify(placeholders), req.user.id, stamp, stamp]
    ).lastInsertRowid);
    recordSmsAudit(orgId, req.user.id, 'template.create', `Created SMS template "${name}" (${category}).`);
    res.status(201).json({ id, name, category, body, placeholders });
  }));

  app.patch('/api/admin/sms/templates/:id', requirePerm('settings.manage'), asyncRoute((req, res) => {
    const existing = get('SELECT * FROM sms_templates WHERE id = ?', [req.params.id]);
    if (!existing) fail(404, 'SMS template not found.');
    if (existing.org_id > 0) resolveOrgId(req.user, existing.org_id);
    const category = oneOf(req.body?.category || existing.category, CATEGORIES, 'category');
    const name = text(req.body?.name || existing.name, 120, { required: true, label: 'Template name' });
    const body = text(req.body?.body || existing.body, 1200, { required: true, label: 'Template message' });
    const active = req.body?.active === undefined ? existing.active : (req.body.active ? 1 : 0);
    const placeholders = extractPlaceholders(body);
    run(
      `UPDATE sms_templates SET category = ?, name = ?, body = ?, placeholders = ?, active = ?, updated_at = ? WHERE id = ?`,
      [category, name, body, JSON.stringify(placeholders), active, nowIso(), existing.id]
    );
    recordSmsAudit(existing.org_id, req.user.id, 'template.update', `Updated SMS template "${name}".`);
    res.json({ ok: true });
  }));

  app.delete('/api/admin/sms/templates/:id', requirePerm('settings.manage'), asyncRoute((req, res) => {
    const existing = get('SELECT * FROM sms_templates WHERE id = ?', [req.params.id]);
    if (!existing) fail(404, 'SMS template not found.');
    if (existing.is_system) fail(400, 'Default system templates can be edited or disabled, but not deleted.');
    if (existing.org_id > 0) resolveOrgId(req.user, existing.org_id);
    run('DELETE FROM sms_templates WHERE id = ?', [existing.id]);
    recordSmsAudit(existing.org_id, req.user.id, 'template.delete', `Deleted SMS template "${existing.name}".`);
    res.json({ ok: true });
  }));

  // ==================== SMS DELIVERY LOGS & RETRY ====================
  app.get('/api/admin/sms/logs', requirePerm('settings.view'), asyncRoute((req, res) => {
    const where = ['1=1'];
    const params = [];
    const requestedOrg = req.query.orgId;
    if (req.user.role !== 'super_admin' && req.user.role !== 'managing_director') {
      where.push('m.org_id = ?');
      params.push(req.user.branch_id || 0);
    } else if (requestedOrg !== undefined && requestedOrg !== '' && requestedOrg !== 'all') {
      where.push('m.org_id = ?');
      params.push(Number(requestedOrg));
    }
    if (req.query.status) {
      where.push('m.status = ?');
      params.push(oneOf(req.query.status, SMS_STATUSES, 'status'));
    }
    if (req.query.provider) {
      where.push('m.provider = ?');
      params.push(oneOf(req.query.provider, PROVIDERS, 'provider'));
    }
    if (req.query.q) {
      const q = `%${String(req.query.q).trim().slice(0, 80)}%`;
      where.push('(m.recipient_e164 LIKE ? OR m.body LIKE ? OR m.provider_message_id LIKE ? OR m.error_message LIKE ?)');
      params.push(q, q, q, q);
    }
    const page = pageParams(req);
    const total = get(`SELECT COUNT(*) AS count FROM sms_messages m WHERE ${where.join(' AND ')}`, params).count;
    const rows = all(
      `SELECT m.*, u.full_name AS initiator_name, b.name AS org_name
       FROM sms_messages m
       LEFT JOIN users u ON u.id = m.initiated_by
       LEFT JOIN branches b ON b.id = m.org_id
       WHERE ${where.join(' AND ')}
       ORDER BY m.id DESC LIMIT ? OFFSET ?`,
      [...params, page.pageSize, page.offset]
    ).map(camel);
    res.json({ data: rows, total, ...page });
  }));

  app.post('/api/admin/sms/logs/:id/retry', requirePerm('settings.manage'), asyncRoute(async (req, res) => {
    if (limited(`sms_retry:${req.user.id}`, 8, 60000)) fail(429, 'Retry rate limit reached. Wait a moment.');
    const msg = get('SELECT * FROM sms_messages WHERE id = ?', [req.params.id]);
    if (!msg) fail(404, 'SMS log entry not found.');
    const orgId = resolveOrgId(req.user, msg.org_id);
    if (msg.provider !== 'twilio') fail(400, 'Only failed Twilio gateway messages can be retried automatically.');
    if (!['failed', 'undelivered'].includes(msg.status)) fail(400, 'Only failed or undelivered messages are eligible for retry.');
    if ((msg.retry_count || 0) >= 3) fail(400, 'Maximum retry limit (3) reached for this message.');

    const { row } = getRawConfig(orgId);
    if (!row || !row.enabled || row.provider !== 'twilio') fail(400, 'Twilio Programmable SMS must be active to retry this message.');

    const result = await dispatchSmsViaTwilio({
      orgId,
      cfgRow: row,
      recipientE164: msg.recipient_e164,
      recipientRaw: msg.recipient_raw || msg.recipient_e164,
      body: msg.body,
      templateId: msg.template_id,
      userId: req.user.id,
      parentMessageId: msg.id,
      retryCount: (msg.retry_count || 0) + 1
    });
    run('UPDATE sms_messages SET retry_count = retry_count + 1, updated_at = ? WHERE id = ?', [nowIso(), msg.id]);
    if (!result.ok) return res.status(400).json({ ok: false, error: result.errorMessage, id: result.id });
    res.status(201).json({ ok: true, ...result, message: `Retry submitted to Twilio (status: ${result.status.toUpperCase()}).` });
  }));

  // ==================== SMS ANALYTICS ====================
  app.get('/api/admin/sms/analytics', requirePerm('settings.view'), asyncRoute((req, res) => {
    const days = Math.min(365, Math.max(7, Number(req.query.days) || 30));
    const since = new Date(Date.now() - days * 86400 * 1000).toISOString();
    const where = ['m.created_at >= ?'];
    const params = [since];
    if (req.user.role !== 'super_admin' && req.user.role !== 'managing_director') {
      where.push('m.org_id = ?');
      params.push(req.user.branch_id || 0);
    } else if (req.query.orgId !== undefined && req.query.orgId !== '' && req.query.orgId !== 'all') {
      where.push('m.org_id = ?');
      params.push(Number(req.query.orgId));
    }

    const summary = get(
      `SELECT
         COUNT(*) AS total,
         SUM(CASE WHEN status = 'delivered' THEN 1 ELSE 0 END) AS delivered,
         SUM(CASE WHEN status IN ('failed', 'undelivered') THEN 1 ELSE 0 END) AS failed,
         SUM(CASE WHEN status IN ('queued', 'accepted', 'sent') THEN 1 ELSE 0 END) AS pending,
         SUM(CASE WHEN status = 'prepared' THEN 1 ELSE 0 END) AS prepared,
         COALESCE(SUM(estimated_cost_usd), 0) AS estimated_cost_usd,
         COALESCE(SUM(CASE WHEN actual_cost_usd IS NOT NULL THEN actual_cost_usd ELSE 0 END), 0) AS actual_cost_usd,
         SUM(CASE WHEN actual_cost_usd IS NOT NULL THEN 1 ELSE 0 END) AS actual_cost_records
       FROM sms_messages m WHERE ${where.join(' AND ')}`,
      params
    );

    const gatewayTotal = (summary.delivered || 0) + (summary.failed || 0) + (summary.pending || 0);
    const deliverySuccessRate = gatewayTotal > 0 ? Number((((summary.delivered || 0) / gatewayTotal) * 100).toFixed(1)) : 0;

    const byDay = all(
      `SELECT substr(created_at, 1, 10) AS day,
              SUM(CASE WHEN status = 'delivered' THEN 1 ELSE 0 END) AS delivered,
              SUM(CASE WHEN status IN ('queued','accepted','sent') THEN 1 ELSE 0 END) AS pending,
              SUM(CASE WHEN status IN ('failed','undelivered') THEN 1 ELSE 0 END) AS failed,
              SUM(CASE WHEN status = 'prepared' THEN 1 ELSE 0 END) AS prepared
       FROM sms_messages m WHERE ${where.join(' AND ')}
       GROUP BY substr(created_at, 1, 10) ORDER BY day ASC`,
      params
    );

    const byOrg = all(
      `SELECT m.org_id, COALESCE(b.name, 'Platform Default') AS org_name,
              COUNT(*) AS total,
              SUM(CASE WHEN m.status = 'delivered' THEN 1 ELSE 0 END) AS delivered,
              SUM(CASE WHEN m.status IN ('failed','undelivered') THEN 1 ELSE 0 END) AS failed,
              SUM(CASE WHEN m.status = 'prepared' THEN 1 ELSE 0 END) AS prepared,
              COALESCE(SUM(m.estimated_cost_usd), 0) AS estimated_cost_usd,
              COALESCE(SUM(CASE WHEN m.actual_cost_usd IS NOT NULL THEN m.actual_cost_usd ELSE 0 END), 0) AS actual_cost_usd
       FROM sms_messages m LEFT JOIN branches b ON b.id = m.org_id
       WHERE ${where.join(' AND ')}
       GROUP BY m.org_id ORDER BY total DESC`,
      params
    ).map(camel);

    res.json({
      days,
      totals: {
        totalMessages: summary.total || 0,
        delivered: summary.delivered || 0,
        failed: summary.failed || 0,
        pending: summary.pending || 0,
        prepared: summary.prepared || 0,
        deliverySuccessRate,
        estimatedCostUsd: Number((summary.estimated_cost_usd || 0).toFixed(4)),
        actualProviderCostUsd: Number((summary.actual_cost_usd || 0).toFixed(4)),
        hasActualProviderCharges: (summary.actual_cost_records || 0) > 0
      },
      byDay,
      byOrg
    });
  }));

  // ==================== SIGNED TWILIO DELIVERY STATUS WEBHOOK ====================
  app.post('/api/webhooks/twilio/sms-status', asyncRoute((req, res) => {
    const sid = String(req.body?.MessageSid || req.body?.SmsSid || '').trim();
    const rawStatus = String(req.body?.MessageStatus || req.body?.SmsStatus || '').toLowerCase().trim();
    if (!sid || !rawStatus) fail(400, 'Missing MessageSid or MessageStatus.');

    const msg = get('SELECT * FROM sms_messages WHERE provider_message_id = ?', [sid]);
    if (!msg) return res.status(200).json({ ok: true, ignored: true });

    const { row } = getRawConfig(msg.org_id);
    const authToken = decryptSecret(row?.twilio_auth_token_enc);
    if (!verifyTwilioWebhookSignature(req, authToken)) {
      fail(403, 'Invalid Twilio webhook signature.');
    }

    const mapped = ['queued', 'accepted', 'sent', 'delivered', 'undelivered', 'failed'].includes(rawStatus)
      ? rawStatus
      : (rawStatus === 'sending' ? 'queued' : msg.status);
    const errorCode = req.body?.ErrorCode ? String(req.body.ErrorCode) : msg.error_code;
    const errorMessage = req.body?.ErrorMessage ? String(req.body.ErrorMessage).slice(0, 400) : msg.error_message;
    const actualPrice = req.body?.Price != null ? Math.abs(Number(req.body.Price)) : null;
    const deliveredAt = mapped === 'delivered' ? nowIso() : msg.delivered_at;

    run(
      `UPDATE sms_messages
       SET status = ?, error_code = ?, error_message = ?,
           actual_cost_usd = COALESCE(?, actual_cost_usd),
           delivered_at = ?, updated_at = ?
       WHERE id = ?`,
      [mapped, errorCode || null, errorMessage || null, Number.isFinite(actualPrice) ? actualPrice : null, deliveredAt, nowIso(), msg.id]
    );
    res.status(200).json({ ok: true, id: msg.id, status: mapped });
  }));
}

module.exports = {
  mountSms,
  encryptSecret,
  decryptSecret,
  normalizePhoneE164,
  renderTemplateBody,
  verifyTwilioWebhookSignature,
  dispatchSmsViaTwilio
};
