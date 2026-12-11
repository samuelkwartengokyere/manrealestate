// Production Integration Engine: Email (SMTP/Resend/SendGrid + Inbound), Supabase, WhatsApp, & SMS
const net = require('net');
const tls = require('tls');
const { all, get, run } = require('./db');

function nowIso() {
  return new Date().toISOString();
}

function getSetting(key, envKey, fallback = '') {
  const row = get('SELECT value FROM settings WHERE key = ?', [key]);
  if (row && row.value !== '') return row.value;
  if (envKey && process.env[envKey]) return process.env[envKey];
  return fallback;
}

function normalizeE164(phone) {
  const cleaned = String(phone || '').replace(/[^\d+]/g, '');
  if (!cleaned) return '';
  if (cleaned.startsWith('+')) return cleaned;
  if (cleaned.length === 10) return `+1${cleaned}`;
  return `+${cleaned}`;
}

function logComm(channel, direction, recipient, subject, body, provider, status, errorMessage = null) {
  try {
    run(
      `INSERT INTO communication_logs (channel, direction, recipient, subject, body, provider, status, error_message, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [channel, direction, String(recipient || ''), subject || null, String(body || '').slice(0, 4000), provider || null, status, errorMessage ? String(errorMessage).slice(0, 500) : null, nowIso()]
    );
  } catch { /* table may not exist yet before migrate */ }
}

const OFFICIAL_EMAIL = 'manrealestate@manrealestateandlogisticsllc.com';

function getIntegrationConfig({ maskSecrets = false } = {}) {
  const mask = (v) => {
    if (!maskSecrets || !v) return v || '';
    if (v.length <= 8) return '••••••••';
    return `${v.slice(0, 4)}••••${v.slice(-4)}`;
  };
  const smtpPassRaw = getSetting('smtp_pass', 'SMTP_PASS', '');
  const resendKeyRaw = getSetting('resend_api_key', 'RESEND_API_KEY', '');
  const sendgridKeyRaw = getSetting('sendgrid_api_key', 'SENDGRID_API_KEY', '');
  const emailEnabledRaw = getSetting('email_enabled', 'EMAIL_ENABLED', '');
  const hasAnyEmailCred = Boolean(smtpPassRaw || resendKeyRaw || sendgridKeyRaw);
  const emailEnabled = emailEnabledRaw === 'true' || (emailEnabledRaw === '' && hasAnyEmailCred);
  const smtpHostRaw = getSetting('smtp_host', 'SMTP_HOST', 'smtp.office365.com');
  const smtpPortRaw = Number(getSetting('smtp_port', 'SMTP_PORT', smtpHostRaw === 'smtpout.secureserver.net' ? '465' : '587')) || 587;
  const smtpSecureDefault = smtpPortRaw === 465 ? 'true' : 'false';
  const smtpUserRaw = getSetting('smtp_user', 'SMTP_USER', OFFICIAL_EMAIL);
  const imapHostDefault = smtpHostRaw.includes('secureserver') ? 'imap.secureserver.net' : 'outlook.office365.com';

  return {
    email: {
      enabled: emailEnabled,
      provider: getSetting('email_provider', 'EMAIL_PROVIDER', 'smtp'),
      fromName: getSetting('email_from_name', 'EMAIL_FROM_NAME', 'Man Real Estate'),
      fromAddress: getSetting('email_from_address', 'EMAIL_FROM_ADDRESS', OFFICIAL_EMAIL),
      adminTo: getSetting('email_admin_to', 'EMAIL_ADMIN_TO', OFFICIAL_EMAIL),
      replyTo: getSetting('email_reply_to', 'EMAIL_REPLY_TO', OFFICIAL_EMAIL),
      smtpHost: smtpHostRaw,
      smtpPort: smtpPortRaw,
      smtpSecure: getSetting('smtp_secure', 'SMTP_SECURE', smtpSecureDefault) === 'true',
      smtpUser: smtpUserRaw,
      smtpPass: mask(smtpPassRaw),
      hasSmtpPass: Boolean(smtpPassRaw),
      imapHost: getSetting('imap_host', 'IMAP_HOST', imapHostDefault),
      imapPort: Number(getSetting('imap_port', 'IMAP_PORT', '993')) || 993,
      imapUser: getSetting('imap_user', 'IMAP_USER', smtpUserRaw),
      imapPass: mask(getSetting('imap_pass', 'IMAP_PASS', smtpPassRaw)),
      hasImapPass: Boolean(getSetting('imap_pass', 'IMAP_PASS', smtpPassRaw)),
      resendApiKey: mask(resendKeyRaw),
      hasResendKey: Boolean(resendKeyRaw),
      sendgridApiKey: mask(sendgridKeyRaw),
      hasSendgridKey: Boolean(sendgridKeyRaw),
      inboundSecret: mask(getSetting('inbound_email_secret', 'INBOUND_EMAIL_SECRET', 'mrl-inbound-secret')),
      hasInboundSecret: Boolean(getSetting('inbound_email_secret', 'INBOUND_EMAIL_SECRET', 'mrl-inbound-secret')),
    },
    whatsapp: {
      enabled: getSetting('whatsapp_api_enabled', 'WHATSAPP_API_ENABLED', 'false') === 'true',
      provider: getSetting('whatsapp_provider', 'WHATSAPP_PROVIDER', 'direct_link'),
      adminTo: getSetting('org_whatsapp', 'WHATSAPP_ADMIN_TO', '+14844065788'),
      phoneNumberId: getSetting('whatsapp_phone_number_id', 'WHATSAPP_PHONE_NUMBER_ID', ''),
      accessToken: mask(getSetting('whatsapp_access_token', 'WHATSAPP_ACCESS_TOKEN', '')),
      hasAccessToken: Boolean(getSetting('whatsapp_access_token', 'WHATSAPP_ACCESS_TOKEN', '')),
      twilioFrom: getSetting('whatsapp_twilio_from', 'WHATSAPP_TWILIO_FROM', 'whatsapp:+14155238886'),
      template: getSetting('whatsapp_template', null, 'Hello Manrealestate and Logistics LLC, I would like assistance with furnished housing or expedited transportation.'),
    },
    sms: {
      enabled: getSetting('sms_api_enabled', 'SMS_API_ENABLED', 'false') === 'true',
      provider: getSetting('sms_provider', 'SMS_PROVIDER', 'direct_device'),
      adminTo: getSetting('sms_phone', 'SMS_ADMIN_TO', '+1 (484) 406-5788'),
      twilioSid: getSetting('twilio_sid', 'TWILIO_ACCOUNT_SID', ''),
      twilioAuthToken: mask(getSetting('twilio_auth_token', 'TWILIO_AUTH_TOKEN', '')),
      hasTwilioToken: Boolean(getSetting('twilio_auth_token', 'TWILIO_AUTH_TOKEN', '')),
      twilioFrom: getSetting('twilio_from', 'TWILIO_FROM_NUMBER', ''),
      template: getSetting('sms_template', null, 'Hi Manrealestate and Logistics LLC, I am reaching out regarding your US housing or logistics services.'),
    },
    supabase: {
      enabled: getSetting('supabase_enabled', 'SUPABASE_ENABLED', 'false') === 'true',
      autoSync: getSetting('supabase_auto_sync', 'SUPABASE_AUTO_SYNC', 'false') === 'true',
      url: getSetting('supabase_url', 'SUPABASE_URL', process.env.NEXT_PUBLIC_SUPABASE_URL || ''),
      anonKey: mask(getSetting('supabase_anon_key', 'SUPABASE_ANON_KEY', process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || '')),
      hasAnonKey: Boolean(getSetting('supabase_anon_key', 'SUPABASE_ANON_KEY', process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || '')),
      serviceRoleKey: mask(getSetting('supabase_service_role_key', 'SUPABASE_SERVICE_ROLE_KEY', process.env.SUPABASE_SECRET_KEY || '')),
      hasServiceKey: Boolean(getSetting('supabase_service_role_key', 'SUPABASE_SERVICE_ROLE_KEY', process.env.SUPABASE_SECRET_KEY || '')),
      dbUrl: mask(getSetting('supabase_db_url', 'DATABASE_URL', '')),
      hasDbUrl: Boolean(getSetting('supabase_db_url', 'DATABASE_URL', '')),
    }
  };
}

// Lightweight zero-dependency SMTP client (supports SSL/TLS port 465 & STARTTLS port 587)
function sendViaSmtp({ host, port, secure, user, pass, fromName, fromAddress, to, replyTo, subject, textBody }) {
  return new Promise((resolve, reject) => {
    if (!host || !user || !pass) {
      return reject(new Error('SMTP host, username, and password are required.'));
    }
    const useImplicitTls = secure && Number(port) !== 587;
    let socket = useImplicitTls
      ? tls.connect({ host, port: Number(port) || 465, servername: host, timeout: 12000 })
      : net.connect({ host, port: Number(port) || 587, timeout: 12000 });

    let buffer = '';
    let queue = [];
    let currentResolve = null;
    let currentReject = null;

    const cleanup = () => {
      try { socket.end(); } catch { /* noop */ }
    };

    const readReply = () => new Promise((res, rej) => {
      if (queue.length) return res(queue.shift());
      currentResolve = res;
      currentReject = rej;
    });

    const attachListeners = (sock) => {
      sock.on('data', (chunk) => {
        buffer += chunk.toString('utf8');
        const lines = buffer.split('\r\n');
        buffer = lines.pop();
        for (const line of lines) {
          if (/^\d{3} /.test(line)) {
            const code = Number(line.slice(0, 3));
            const reply = { code, line };
            if (currentResolve) {
              const r = currentResolve;
              currentResolve = null;
              currentReject = null;
              r(reply);
            } else {
              queue.push(reply);
            }
          }
        }
      });
      sock.on('error', (err) => {
        if (currentReject) currentReject(err);
        else reject(err);
      });
      sock.on('timeout', () => {
        const err = new Error('SMTP server connection timed out.');
        cleanup();
        if (currentReject) currentReject(err);
        else reject(err);
      });
    };

    attachListeners(socket);

    const cmd = async (line, expectCodes = [250]) => {
      if (line !== null) socket.write(`${line}\r\n`);
      const rep = await readReply();
      if (!expectCodes.includes(rep.code)) {
        throw new Error(`SMTP error (${rep.code}): ${rep.line}`);
      }
      return rep;
    };

    (async () => {
      try {
        await cmd(null, [220]);
        await cmd('EHLO manrealestateandlogisticsllc.com', [250]);
        if (!useImplicitTls) {
          await cmd('STARTTLS', [220]);
          socket.removeAllListeners('data');
          socket.removeAllListeners('error');
          socket.removeAllListeners('timeout');
          buffer = '';
          queue = [];
          const tlsSock = await new Promise((res, rej) => {
            const upgraded = tls.connect({ socket, servername: host, timeout: 12000 }, () => res(upgraded));
            upgraded.once('error', rej);
          });
          socket = tlsSock;
          attachListeners(socket);
          await cmd('EHLO manrealestateandlogisticsllc.com', [250]);
        }
        await cmd('AUTH LOGIN', [334]);
        await cmd(Buffer.from(user).toString('base64'), [334]);
        await cmd(Buffer.from(pass).toString('base64'), [235]);
        await cmd(`MAIL FROM:<${fromAddress}>`, [250]);
        await cmd(`RCPT TO:<${to}>`, [250, 251]);
        await cmd('DATA', [354]);
        const safeSubj = String(subject || '').replace(/[\r\n]+/g, ' ');
        const msg = [
          `From: "${String(fromName || 'Man Real Estate').replace(/"/g, '')}" <${fromAddress}>`,
          `To: <${to}>`,
          replyTo ? `Reply-To: <${replyTo}>` : null,
          `Subject: ${safeSubj}`,
          `Date: ${new Date().toUTCString()}`,
          'MIME-Version: 1.0',
          'Content-Type: text/plain; charset=UTF-8',
          '',
          String(textBody || '').replace(/\r?\n\./g, '\r\n..'),
          '.'
        ].filter((v) => v !== null).join('\r\n');
        await cmd(msg, [250]);
        await cmd('QUIT', [221, 250]).catch(() => { });
        cleanup();
        resolve({ ok: true, provider: 'smtp' });
      } catch (err) {
        cleanup();
        reject(err);
      }
    })();
  });
}

async function sendEmail({ to, subject, textBody, htmlBody, replyTo }) {
  const cfg = getIntegrationConfig({ maskSecrets: false }).email;
  const recipient = to || cfg.adminTo;
  if (!recipient) throw new Error('Recipient email address is required.');

  try {
    if (cfg.provider === 'resend') {
      if (!cfg.resendApiKey) throw new Error('Resend API Key is not configured.');
      const r = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${cfg.resendApiKey}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          from: `${cfg.fromName} <${cfg.fromAddress}>`,
          to: [recipient],
          reply_to: replyTo || cfg.replyTo || undefined,
          subject,
          text: textBody,
          html: htmlBody || undefined
        })
      });
      const data = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(data.message || data.error || `Resend failed (${r.status})`);
      logComm('email', 'outbound', recipient, subject, textBody, 'resend', 'sent');
      return { ok: true, provider: 'resend', id: data.id };
    }

    if (cfg.provider === 'sendgrid') {
      if (!cfg.sendgridApiKey) throw new Error('SendGrid API Key is not configured.');
      const r = await fetch('https://api.sendgrid.com/v3/mail/send', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${cfg.sendgridApiKey}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          personalizations: [{ to: [{ email: recipient }] }],
          from: { email: cfg.fromAddress, name: cfg.fromName },
          reply_to: replyTo || cfg.replyTo ? { email: replyTo || cfg.replyTo } : undefined,
          subject,
          content: [{ type: 'text/plain', value: textBody }]
        })
      });
      if (!r.ok) {
        const errText = await r.text();
        throw new Error(`SendGrid failed (${r.status}): ${errText.slice(0, 180)}`);
      }
      logComm('email', 'outbound', recipient, subject, textBody, 'sendgrid', 'sent');
      return { ok: true, provider: 'sendgrid' };
    }

    // Default: Direct SMTP (TLS/STARTTLS)
    await sendViaSmtp({
      host: cfg.smtpHost,
      port: cfg.smtpPort,
      secure: cfg.smtpSecure,
      user: cfg.smtpUser,
      pass: cfg.smtpPass,
      fromName: cfg.fromName,
      fromAddress: cfg.fromAddress,
      to: recipient,
      replyTo: replyTo || cfg.replyTo,
      subject,
      textBody
    });
    logComm('email', 'outbound', recipient, subject, textBody, 'smtp', 'sent');
    return { ok: true, provider: 'smtp' };
  } catch (err) {
    logComm('email', 'outbound', recipient, subject, textBody, cfg.provider, 'failed', err.message);
    throw err;
  }
}

async function sendWhatsApp({ to, body }) {
  const cfg = getIntegrationConfig({ maskSecrets: false }).whatsapp;
  const smsCfg = getIntegrationConfig({ maskSecrets: false }).sms;
  const recipient = normalizeE164(to || cfg.adminTo);
  if (!recipient) throw new Error('Recipient WhatsApp number is required.');

  try {
    if (cfg.provider === 'meta_cloud') {
      if (!cfg.phoneNumberId || !cfg.accessToken) {
        throw new Error('Meta WhatsApp Phone Number ID and Permanent Access Token are required.');
      }
      const digitsOnly = recipient.replace(/[^\d]/g, '');
      const r = await fetch(`https://graph.facebook.com/v20.0/${encodeURIComponent(cfg.phoneNumberId)}/messages`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${cfg.accessToken}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          messaging_product: 'whatsapp',
          to: digitsOnly,
          type: 'text',
          text: { body: String(body || '').slice(0, 1500) }
        })
      });
      const data = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(data.error?.message || `Meta WhatsApp failed (${r.status})`);
      logComm('whatsapp', 'outbound', recipient, null, body, 'meta_whatsapp', 'sent');
      return { ok: true, provider: 'meta_whatsapp', id: data.messages?.[0]?.id };
    }

    if (cfg.provider === 'twilio_whatsapp') {
      const sid = smsCfg.twilioSid;
      const token = smsCfg.twilioAuthToken;
      if (!sid || !token) throw new Error('Twilio Account SID and Auth Token are required for Twilio WhatsApp.');
      const fromWa = cfg.twilioFrom.startsWith('whatsapp:') ? cfg.twilioFrom : `whatsapp:${normalizeE164(cfg.twilioFrom)}`;
      const form = new URLSearchParams({
        From: fromWa,
        To: `whatsapp:${recipient}`,
        Body: String(body || '').slice(0, 1500)
      });
      const r = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(sid)}/Messages.json`, {
        method: 'POST',
        headers: {
          Authorization: `Basic ${Buffer.from(`${sid}:${token}`).toString('base64')}`,
          'Content-Type': 'application/x-www-form-urlencoded'
        },
        body: form.toString()
      });
      const data = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(data.message || `Twilio WhatsApp failed (${r.status})`);
      logComm('whatsapp', 'outbound', recipient, null, body, 'twilio_whatsapp', 'sent');
      return { ok: true, provider: 'twilio_whatsapp', sid: data.sid };
    }

    throw new Error('WhatsApp mode is currently set to Direct Click-to-Chat links. Switch provider to Meta Cloud API or Twilio WhatsApp to send automated messages.');
  } catch (err) {
    logComm('whatsapp', 'outbound', recipient, null, body, cfg.provider, 'failed', err.message);
    throw err;
  }
}

async function sendSms({ to, body }) {
  const cfg = getIntegrationConfig({ maskSecrets: false }).sms;
  const recipient = normalizeE164(to || cfg.adminTo);
  if (!recipient) throw new Error('Recipient phone number is required.');

  try {
    if (cfg.provider !== 'twilio_ready' && cfg.provider !== 'twilio_sms') {
      throw new Error('SMS mode is set to Direct Device SMS Links. Switch provider to Twilio Programmable SMS to send automated texts.');
    }
    if (!cfg.twilioSid || !cfg.twilioAuthToken || !cfg.twilioFrom) {
      throw new Error('Twilio Account SID, Auth Token, and From Number are required.');
    }
    const form = new URLSearchParams({
      From: normalizeE164(cfg.twilioFrom),
      To: recipient,
      Body: String(body || '').slice(0, 1500)
    });
    const r = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(cfg.twilioSid)}/Messages.json`, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${Buffer.from(`${cfg.twilioSid}:${cfg.twilioAuthToken}`).toString('base64')}`,
        'Content-Type': 'application/x-www-form-urlencoded'
      },
      body: form.toString()
    });
    const data = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(data.message || `Twilio SMS failed (${r.status})`);
    logComm('sms', 'outbound', recipient, null, body, 'twilio_sms', 'sent');
    return { ok: true, provider: 'twilio_sms', sid: data.sid };
  } catch (err) {
    logComm('sms', 'outbound', recipient, null, body, cfg.provider, 'failed', err.message);
    throw err;
  }
}

function supabaseAuthHeaders(key, extra = {}) {
  const headers = { apikey: key, ...extra };
  // Legacy JWT keys (eyJ...) require Bearer auth; new sb_secret_ / sb_publishable_ keys authenticate via apikey
  if (key && key.startsWith('eyJ')) {
    headers.Authorization = `Bearer ${key}`;
  }
  return headers;
}

async function testSupabaseConnection() {
  const cfg = getIntegrationConfig({ maskSecrets: false }).supabase;
  if (!cfg.url) throw new Error('Enter your Supabase Project URL (e.g. https://xxxx.supabase.co).');
  const key = cfg.serviceRoleKey || cfg.anonKey;
  if (!key) throw new Error('Enter your Supabase Secret Key / Service Role Key or Publishable Key.');
  const base = cfg.url.replace(/\/+$/, '');

  const r = await fetch(`${base}/rest/v1/properties?select=id&limit=1`, {
    headers: supabaseAuthHeaders(key)
  });
  if (r.status === 404 || r.status === 400) {
    const txt = await r.text();
    if (txt.includes('relation') || txt.includes('does not exist') || txt.includes('PGRST205')) {
      return { ok: true, schemaReady: false, message: 'Connected to Supabase! Next, run supabase/schema.sql in your Supabase SQL Editor to create the tables.' };
    }
    throw new Error(`Supabase responded ${r.status}: ${txt.slice(0, 160)}`);
  }
  if (!r.ok) {
    const txt = await r.text();
    throw new Error(`Supabase auth/connection failed (${r.status}): ${txt.slice(0, 160)}`);
  }
  return { ok: true, schemaReady: true, message: 'Connected to Supabase PostgreSQL and verified tables are ready!' };
}

async function syncToSupabase() {
  const cfg = getIntegrationConfig({ maskSecrets: false }).supabase;
  const key = cfg.serviceRoleKey || cfg.anonKey;
  if (!cfg.url || !key) throw new Error('Configure Supabase URL and Secret Key first.');
  const base = cfg.url.replace(/\/+$/, '');
  const baseHeaders = supabaseAuthHeaders(key, { 'Content-Type': 'application/json' });

  const pushTable = async (table, rows, { onConflict = null, returnRows = false } = {}) => {
    if (!rows.length) return returnRows ? [] : 0;
    const qs = onConflict ? `?on_conflict=${encodeURIComponent(onConflict)}` : '';
    const prefer = `resolution=merge-duplicates,return=${returnRows ? 'representation' : 'minimal'}`;
    const r = await fetch(`${base}/rest/v1/${table}${qs}`, {
      method: 'POST',
      headers: { ...baseHeaders, Prefer: prefer },
      body: JSON.stringify(rows)
    });
    if (!r.ok) {
      const t = await r.text();
      throw new Error(`Supabase sync failed on "${table}" (${r.status}): ${t.slice(0, 220)}`);
    }
    if (returnRows) return r.json().catch(() => []);
    return rows.length;
  };

  const results = {};

  // 1. Countries (upsert on code so Supabase's BIGSERIAL id is preserved)
  const usCountries = all("SELECT code, name, currency, locale, timezone, payment_methods, languages FROM countries WHERE code = 'US'").map((c) => ({
    code: c.code,
    name: c.name,
    currency: c.currency,
    locale: c.locale,
    timezone: c.timezone,
    payment_methods: JSON.parse(c.payment_methods || '[]'),
    languages: JSON.parse(c.languages || '[]')
  }));
  const syncedCountries = await pushTable('countries', usCountries, { onConflict: 'code', returnRows: true });
  const usCountryId = syncedCountries?.[0]?.id;
  results.countries = syncedCountries.length;

  // 2. Branches (find or create Whitestown branch in Supabase and update official GoDaddy email)
  const localBranch = get("SELECT b.* FROM branches b JOIN countries c ON c.id = b.country_id WHERE c.code = 'US' ORDER BY b.id LIMIT 1");
  let supabaseBranchId = null;
  if (localBranch && usCountryId) {
    const existingRes = await fetch(`${base}/rest/v1/branches?name=eq.${encodeURIComponent(localBranch.name)}&select=id&limit=1`, {
      headers: supabaseAuthHeaders(key)
    });
    const existingBranches = existingRes.ok ? await existingRes.json().catch(() => []) : [];
    if (existingBranches.length) {
      supabaseBranchId = existingBranches[0].id;
      await fetch(`${base}/rest/v1/branches?id=eq.${supabaseBranchId}`, {
        method: 'PATCH',
        headers: { ...baseHeaders, Prefer: 'return=minimal' },
        body: JSON.stringify({
          city: localBranch.city,
          address: localBranch.address,
          phone: localBranch.phone,
          email: localBranch.email || OFFICIAL_EMAIL
        })
      });
      results.branches = 1;
    } else {
      const inserted = await pushTable('branches', [{
        country_id: usCountryId,
        name: localBranch.name,
        city: localBranch.city,
        address: localBranch.address,
        phone: localBranch.phone,
        email: localBranch.email || OFFICIAL_EMAIL
      }], { returnRows: true });
      supabaseBranchId = inserted?.[0]?.id || null;
      results.branches = inserted.length;
    }
  } else {
    results.branches = 0;
  }

  // 3. Settings (upsert on key)
  results.settings = await pushTable('settings', all('SELECT key, value FROM settings'), { onConflict: 'key' });

  // 3b. Active Admin User (upsert on email)
  if (supabaseBranchId && usCountryId) {
    const adminUsers = all("SELECT email, password_hash, full_name, phone, avatar_url, role, status, created_at FROM users WHERE role = 'super_admin' AND status = 'active'").map((u) => ({
      email: u.email,
      password_hash: u.password_hash,
      full_name: u.full_name,
      phone: u.phone,
      avatar_url: u.avatar_url || null,
      role: u.role,
      branch_id: supabaseBranchId,
      country_id: usCountryId,
      status: u.status,
      created_at: u.created_at
    }));
    results.users = await pushTable('users', adminUsers, { onConflict: 'email' });
  }

  // 4. US Properties (upsert on code with Supabase branch_id)
  if (supabaseBranchId) {
    const propRows = all("SELECT p.* FROM properties p JOIN branches b ON b.id = p.branch_id JOIN countries c ON c.id = b.country_id WHERE c.code = 'US'").map((p) => ({
      code: p.code,
      branch_id: supabaseBranchId,
      owner_id: null,
      title: p.title,
      type: p.type,
      programme: p.programme,
      description: p.description,
      address: p.address,
      city: p.city,
      region: p.region,
      bedrooms: p.bedrooms,
      bathrooms: p.bathrooms,
      size_sqm: p.size_sqm,
      rent_amount: p.rent_amount,
      currency: p.currency,
      deposit_amount: p.deposit_amount,
      frequency: p.frequency,
      tenure: p.tenure,
      status: p.status,
      listing_status: p.listing_status,
      verification_status: p.verification_status,
      accessibility: JSON.parse(p.accessibility || '[]'),
      accessibility_verified_by: p.accessibility_verified_by,
      accessibility_verified_at: p.accessibility_verified_at,
      amenities: JSON.parse(p.amenities || '[]'),
      cover_image: p.cover_image,
      lat: p.lat,
      lng: p.lng,
      valuation: p.valuation,
      acquired_on: p.acquired_on,
      featured: Boolean(p.featured),
      modification_note: p.modification_note,
      modification_estimate: p.modification_estimate,
      modification_noted_on: p.modification_noted_on,
      created_at: p.created_at,
      updated_at: p.updated_at
    }));
    results.properties = await pushTable('properties', propRows, { onConflict: 'code' });

    // 5. Housing Applications (upsert on reference)
    const appRows = all('SELECT * FROM applications').map((a) => ({
      reference: a.reference,
      branch_id: supabaseBranchId,
      full_name: a.full_name,
      email: a.email,
      phone: a.phone,
      id_type: a.id_type,
      id_ref: a.id_ref,
      category: a.category,
      status: a.status,
      household_size: a.household_size,
      adults: a.adults,
      children: a.children,
      income_monthly: a.income_monthly,
      currency: a.currency,
      employment: a.employment,
      current_housing: a.current_housing,
      preferred_city: a.preferred_city,
      preferred_type: a.preferred_type,
      bedrooms_needed: a.bedrooms_needed,
      budget: a.budget,
      needs_transport: Boolean(a.needs_transport),
      commute_note: a.commute_note,
      urgency: a.urgency,
      accessibility_needs: a.accessibility_needs,
      narrative: a.narrative,
      decision_reason: a.decision_reason,
      decided_at: a.decided_at,
      created_at: a.created_at,
      updated_at: a.updated_at
    }));
    results.applications = await pushTable('applications', appRows, { onConflict: 'reference' });

    // 6. Enquiries & Messages (upsert on id with mapped branch_id)
    const enqRows = all('SELECT * FROM enquiries').map((e) => ({
      id: e.id,
      kind: e.kind,
      name: e.name,
      email: e.email,
      phone: e.phone,
      subject: e.subject,
      message: e.message,
      branch_id: supabaseBranchId,
      status: e.status,
      reply: e.reply,
      callback: Boolean(e.callback),
      whatsapp: e.whatsapp,
      needs_transport: Boolean(e.needs_transport),
      auto_reply: e.auto_reply,
      client_type: e.client_type,
      recipient_type: e.recipient_type,
      sms_opt_in: Boolean(e.sms_opt_in),
      created_at: e.created_at
    }));
    results.enquiries = await pushTable('enquiries', enqRows, { onConflict: 'id' });

    // 7. Transport Jobs (upsert on reference)
    const jobRows = all('SELECT * FROM transport_jobs').map((j) => ({
      reference: j.reference,
      type: j.type,
      status: j.status,
      branch_id: supabaseBranchId,
      requester_name: j.requester_name,
      requester_email: j.requester_email,
      requester_phone: j.requester_phone,
      pickup: j.pickup,
      dropoff: j.dropoff,
      details: j.details,
      window_text: j.window_text,
      urgency: j.urgency,
      fleet: j.fleet,
      provider: j.provider,
      driver_name: j.driver_name,
      vehicle: j.vehicle,
      quoted_amount: j.quoted_amount,
      currency: j.currency,
      charge_to: j.charge_to,
      proof: j.proof,
      scheduled_for: j.scheduled_for,
      created_at: j.created_at,
      updated_at: j.updated_at
    }));
    results.transport_jobs = await pushTable('transport_jobs', jobRows, { onConflict: 'reference' });
  }

  // 8. Communication Logs (upsert on id)
  const commRows = all('SELECT id, channel, direction, recipient, subject, body, provider, status, error_message, created_at FROM communication_logs ORDER BY id DESC LIMIT 200');
  results.communication_logs = await pushTable('communication_logs', commRows, { onConflict: 'id' });

  return results;
}

// ==================== REAL-TIME LIVE VERSION & BI-DIRECTIONAL SUPABASE SYNC ====================
let hasPulledOnce = false;
let lastPullAt = 0;
let inflightPull = null;

function bumpLiveVersion() {
  const version = String(Date.now());
  try {
    run(
      "INSERT INTO settings (key, value) VALUES ('live_version', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
      [version]
    );
  } catch { /* ignore */ }
  return version;
}

function getLocalLiveVersion() {
  try {
    return get("SELECT value FROM settings WHERE key = 'live_version'")?.value || '0';
  } catch {
    return '0';
  }
}

async function pullTablesFromSupabase(base, key, includeOps = false) {
  const headers = supabaseAuthHeaders(key);
  const fetchJson = async (path) => {
    const r = await fetch(`${base}/rest/v1/${path}`, { headers });
    if (!r.ok) return null;
    return r.json().catch(() => null);
  };

  const localBranch = get("SELECT id FROM branches WHERE name = 'Whitestown' LIMIT 1")
    || get('SELECT id FROM branches ORDER BY id LIMIT 1');
  const branchId = localBranch?.id || 1;

  const queries = [
    fetchJson('settings?select=key,value'),
    fetchJson('properties?select=*&order=id.asc')
  ];
  if (includeOps) {
    queries.push(
      fetchJson('enquiries?select=*&order=id.desc&limit=100'),
      fetchJson('applications?select=*&order=id.desc&limit=100'),
      fetchJson('transport_jobs?select=*&order=id.desc&limit=100'),
      fetchJson("users?role=eq.super_admin&status=eq.active&select=email,password_hash,full_name,phone,avatar_url,role,status")
    );
  }

  const [settingsRows, propRows, enqRows, appRows, jobRows, adminRows] = await Promise.all(queries);

  if (Array.isArray(settingsRows) && settingsRows.length) {
    for (const row of settingsRows) {
      if (!row || !row.key) continue;
      if (row.key.startsWith('supabase_') && !row.value) continue;
      run(
        'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
        [row.key, String(row.value ?? '')]
      );
    }
  }

  if (Array.isArray(propRows) && propRows.length) {
    for (const p of propRows) {
      if (!p || !p.code) continue;
      const acc = typeof p.accessibility === 'string' ? p.accessibility : JSON.stringify(p.accessibility || []);
      const am = typeof p.amenities === 'string' ? p.amenities : JSON.stringify(p.amenities || []);
      const feat = p.featured ? 1 : 0;
      const existing = get('SELECT id FROM properties WHERE code = ?', [p.code]);
      if (existing) {
        run(
          `UPDATE properties SET title=?, type=?, programme=?, description=?, address=?, city=?, region=?,
            bedrooms=?, bathrooms=?, size_sqm=?, rent_amount=?, currency=?, deposit_amount=?, frequency=?,
            tenure=?, status=?, listing_status=?, verification_status=?, accessibility=?, accessibility_verified_by=?,
            accessibility_verified_at=?, amenities=?, cover_image=?, lat=?, lng=?, featured=?,
            modification_note=?, modification_estimate=?, modification_noted_on=?, updated_at=?
           WHERE id = ?`,
          [p.title, p.type, p.programme || 'commercial', p.description || null, p.address || null, p.city, p.region || null,
            p.bedrooms ?? 1, p.bathrooms ?? 1, p.size_sqm ?? null, p.rent_amount ?? 0, p.currency || 'USD',
            p.deposit_amount ?? null, p.frequency || 'monthly', p.tenure || 'rental', p.status || 'available',
            p.listing_status || 'published', p.verification_status || 'verified', acc, p.accessibility_verified_by || null,
            p.accessibility_verified_at || null, am, p.cover_image || null, p.lat ?? null, p.lng ?? null, feat,
            p.modification_note || null, p.modification_estimate ?? null, p.modification_noted_on || null,
            p.updated_at || nowIso(), existing.id]
        );
        if (p.cover_image) {
          const firstImg = get('SELECT id FROM property_images WHERE property_id = ? ORDER BY sort_order LIMIT 1', [existing.id]);
          if (firstImg) run('UPDATE property_images SET url = ? WHERE id = ?', [p.cover_image, firstImg.id]);
          else run('INSERT INTO property_images (property_id, url, caption, sort_order) VALUES (?, ?, ?, 0)', [existing.id, p.cover_image, 'Main view']);
        }
      } else {
        const newId = Number(run(
          `INSERT INTO properties (
            code, branch_id, title, type, programme, description, address, city, region,
            bedrooms, bathrooms, size_sqm, rent_amount, currency, deposit_amount, frequency, tenure, status,
            listing_status, verification_status, accessibility, accessibility_verified_by, accessibility_verified_at,
            amenities, cover_image, lat, lng, featured, modification_note, modification_estimate, modification_noted_on,
            created_at, updated_at
          ) VALUES (${new Array(33).fill('?').join(',')})`,
          [p.code, branchId, p.title, p.type, p.programme || 'commercial', p.description || null, p.address || null,
            p.city, p.region || null, p.bedrooms ?? 1, p.bathrooms ?? 1, p.size_sqm ?? null, p.rent_amount ?? 0,
            p.currency || 'USD', p.deposit_amount ?? null, p.frequency || 'monthly', p.tenure || 'rental',
            p.status || 'available', p.listing_status || 'published', p.verification_status || 'verified', acc,
            p.accessibility_verified_by || null, p.accessibility_verified_at || null, am, p.cover_image || null,
            p.lat ?? null, p.lng ?? null, feat, p.modification_note || null, p.modification_estimate ?? null,
            p.modification_noted_on || null, p.created_at || nowIso(), p.updated_at || nowIso()]
        ).lastInsertRowid);
        if (p.cover_image) {
          run('INSERT INTO property_images (property_id, url, caption, sort_order) VALUES (?, ?, ?, 0)', [newId, p.cover_image, 'Main view']);
        }
      }
    }
  }

  if (Array.isArray(enqRows) && enqRows.length) {
    for (const e of enqRows) {
      if (!e || !e.id) continue;
      const existing = get('SELECT id FROM enquiries WHERE id = ?', [e.id]);
      if (existing) {
        run('UPDATE enquiries SET status = ?, reply = ? WHERE id = ?', [e.status || 'open', e.reply || null, e.id]);
      } else {
        run(
          `INSERT INTO enquiries (id, kind, name, email, phone, subject, message, branch_id, status, reply, callback, whatsapp, needs_transport, auto_reply, client_type, recipient_type, sms_opt_in, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [e.id, e.kind || 'contact', e.name || null, e.email || null, e.phone || null, e.subject || null,
            e.message || '', branchId, e.status || 'open', e.reply || null, e.callback ? 1 : 0, e.whatsapp || null,
            e.needs_transport ? 1 : 0, e.auto_reply || null, e.client_type || null, e.recipient_type || 'organization',
            e.sms_opt_in ? 1 : 0, e.created_at || nowIso()]
        );
      }
    }
  }

  if (Array.isArray(appRows) && appRows.length) {
    for (const a of appRows) {
      if (!a || !a.reference) continue;
      const existing = get('SELECT id FROM applications WHERE reference = ?', [a.reference]);
      if (existing) {
        run('UPDATE applications SET status = ?, decision_reason = ?, decided_at = ?, updated_at = ? WHERE id = ?',
          [a.status || 'submitted', a.decision_reason || null, a.decided_at || null, a.updated_at || nowIso(), existing.id]);
      } else {
        run(
          `INSERT INTO applications (
            reference, branch_id, full_name, email, phone, id_type, id_ref, category, status,
            household_size, adults, children, income_monthly, currency, employment, current_housing,
            preferred_city, preferred_type, bedrooms_needed, budget, needs_transport, commute_note,
            urgency, accessibility_needs, narrative, decision_reason, decided_at, created_at, updated_at
          ) VALUES (${new Array(29).fill('?').join(',')})`,
          [a.reference, branchId, a.full_name, a.email, a.phone || null, a.id_type || null, a.id_ref || null,
            a.category || 'general', a.status || 'submitted', a.household_size ?? 1, a.adults ?? null, a.children ?? null,
            a.income_monthly ?? null, a.currency || 'USD', a.employment || null, a.current_housing || null,
            a.preferred_city || null, a.preferred_type || null, a.bedrooms_needed ?? null, a.budget ?? null,
            a.needs_transport ? 1 : 0, a.commute_note || null, a.urgency || 'medium', a.accessibility_needs || null,
            a.narrative || null, a.decision_reason || null, a.decided_at || null, a.created_at || nowIso(), a.updated_at || nowIso()]
        );
      }
    }
  }

  if (Array.isArray(jobRows) && jobRows.length) {
    for (const j of jobRows) {
      if (!j || !j.reference) continue;
      const existing = get('SELECT id FROM transport_jobs WHERE reference = ?', [j.reference]);
      if (existing) {
        run(
          'UPDATE transport_jobs SET status=?, driver_name=?, vehicle=?, quoted_amount=?, proof=?, scheduled_for=?, updated_at=? WHERE id=?',
          [j.status || 'quote_requested', j.driver_name || null, j.vehicle || null, j.quoted_amount ?? null,
            j.proof || null, j.scheduled_for || null, j.updated_at || nowIso(), existing.id]
        );
      } else {
        run(
          `INSERT INTO transport_jobs (
            reference, type, status, branch_id, requester_name, requester_email, requester_phone,
            pickup, dropoff, details, window_text, urgency, fleet, provider, driver_name, vehicle,
            quoted_amount, currency, charge_to, proof, scheduled_for, created_at, updated_at
          ) VALUES (${new Array(23).fill('?').join(',')})`,
          [j.reference, j.type || 'logistics', j.status || 'quote_requested', branchId, j.requester_name || null,
            j.requester_email || null, j.requester_phone || null, j.pickup || null, j.dropoff || null,
            j.details || null, j.window_text || null, j.urgency || 'high', j.fleet || null, j.provider || null,
            j.driver_name || null, j.vehicle || null, j.quoted_amount ?? null, j.currency || 'USD',
            j.charge_to || 'customer', j.proof || null, j.scheduled_for || null, j.created_at || nowIso(), j.updated_at || nowIso()]
        );
      }
    }
  }

  if (Array.isArray(adminRows) && adminRows.length) {
    for (const u of adminRows) {
      if (!u || !u.email || !u.password_hash) continue;
      const existing = get('SELECT id FROM users WHERE email = ?', [u.email]);
      if (existing) {
        run('UPDATE users SET password_hash = ?, full_name = ?, phone = ?, avatar_url = ?, status = ? WHERE id = ?',
          [u.password_hash, u.full_name || 'Man Real Estate Admin', u.phone || null, u.avatar_url || null, u.status || 'active', existing.id]);
      }
    }
  }
}

async function ensureFreshFromSupabase({ includeOps = false, force = false } = {}) {
  if (!force && !process.env.VERCEL) return;
  const cfg = getIntegrationConfig({ maskSecrets: false }).supabase;
  const key = cfg.serviceRoleKey || cfg.anonKey;
  if (!cfg.enabled || !cfg.url || !key) return;

  const now = Date.now();
  if (!force && hasPulledOnce && now - lastPullAt < 3000) return;

  if (inflightPull) {
    await inflightPull;
    return;
  }

  const base = cfg.url.replace(/\/+$/, '');
  inflightPull = (async () => {
    try {
      if (!hasPulledOnce || force) {
        await pullTablesFromSupabase(base, key, true);
        hasPulledOnce = true;
        lastPullAt = Date.now();
        return;
      }
      // Fast lightweight version check (~40ms) before pulling tables
      const r = await fetch(`${base}/rest/v1/settings?key=eq.live_version&select=value&limit=1`, {
        headers: supabaseAuthHeaders(key)
      });
      if (r.ok) {
        const rows = await r.json().catch(() => []);
        const remoteVer = rows?.[0]?.value || '0';
        const localVer = getLocalLiveVersion();
        if (remoteVer !== '0' && remoteVer !== localVer) {
          await pullTablesFromSupabase(base, key, includeOps);
        }
      }
      lastPullAt = Date.now();
    } catch {
      // Never break requests if Supabase is temporarily unreachable
    } finally {
      inflightPull = null;
    }
  })();

  await Promise.race([inflightPull, new Promise((resolve) => setTimeout(resolve, 4500))]);
}

async function pushRealtimeChanges() {
  const version = bumpLiveVersion();
  const cfg = getIntegrationConfig({ maskSecrets: false }).supabase;
  const key = cfg.serviceRoleKey || cfg.anonKey;
  if (cfg.enabled && cfg.autoSync && cfg.url && key) {
    await Promise.race([
      syncToSupabase().catch(() => {}),
      new Promise((resolve) => setTimeout(resolve, 5500))
    ]);
    hasPulledOnce = true;
    lastPullAt = Date.now();
  }
  return version;
}

// Lightweight zero-dependency IMAP sync for GoDaddy Business Email (Microsoft 365 / GoDaddy Workspace)
function decodeHeaderWord(str) {
  return String(str || '').replace(/=\?([^?]+)\?([BQ])\?([^?]+)\?=/gi, (_, _cs, enc, data) => {
    try {
      if (enc.toUpperCase() === 'B') return Buffer.from(data, 'base64').toString('utf8');
      return data.replace(/_/g, ' ').replace(/=([0-9A-F]{2})/gi, (_m, h) => String.fromCharCode(parseInt(h, 16)));
    } catch { return data; }
  });
}

function parseRawEmail(raw) {
  const splitIdx = raw.indexOf('\r\n\r\n');
  const headerPart = splitIdx >= 0 ? raw.slice(0, splitIdx) : raw;
  const bodyPart = splitIdx >= 0 ? raw.slice(splitIdx + 4) : '';
  const unfolded = headerPart.replace(/\r\n[ \t]+/g, ' ');
  const headers = {};
  for (const line of unfolded.split('\r\n')) {
    const idx = line.indexOf(':');
    if (idx > 0) {
      const k = line.slice(0, idx).trim().toLowerCase();
      if (!headers[k]) headers[k] = decodeHeaderWord(line.slice(idx + 1).trim());
    }
  }
  let text = bodyPart;
  const ct = headers['content-type'] || '';
  const boundaryMatch = ct.match(/boundary="?([^";\r\n]+)"?/i);
  if (boundaryMatch) {
    const parts = bodyPart.split(`--${boundaryMatch[1]}`);
    const plain = parts.find((p) => /content-type:\s*text\/plain/i.test(p)) || parts.find((p) => /content-type:\s*text\/html/i.test(p)) || parts[1] || '';
    const pSplit = plain.indexOf('\r\n\r\n');
    const pHdr = pSplit >= 0 ? plain.slice(0, pSplit) : '';
    let pBody = pSplit >= 0 ? plain.slice(pSplit + 4).replace(/\r\n--$/, '').trim() : plain.trim();
    if (/content-transfer-encoding:\s*base64/i.test(pHdr)) {
      try { pBody = Buffer.from(pBody.replace(/\s+/g, ''), 'base64').toString('utf8'); } catch { /* ignore */ }
    } else if (/content-transfer-encoding:\s*quoted-printable/i.test(pHdr)) {
      pBody = pBody.replace(/=\r\n/g, '').replace(/=([0-9A-F]{2})/gi, (_m, h) => String.fromCharCode(parseInt(h, 16)));
    }
    text = pBody;
  } else if (/base64/i.test(headers['content-transfer-encoding'] || '')) {
    try { text = Buffer.from(bodyPart.replace(/\s+/g, ''), 'base64').toString('utf8'); } catch { /* ignore */ }
  } else if (/quoted-printable/i.test(headers['content-transfer-encoding'] || '')) {
    text = bodyPart.replace(/=\r\n/g, '').replace(/=([0-9A-F]{2})/gi, (_m, h) => String.fromCharCode(parseInt(h, 16)));
  }
  // Strip HTML tags if only HTML part was available
  if (/<html|<body|<div|<p>/i.test(text)) {
    text = text.replace(/<style[\s\S]*?<\/style>/gi, '').replace(/<script[\s\S]*?<\/script>/gi, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  }
  return {
    from: headers.from || 'Unknown Sender',
    subject: headers.subject || '(No Subject)',
    messageId: headers['message-id'] || '',
    date: headers.date || '',
    text: String(text || '(Empty email body)').trim().slice(0, 4000)
  };
}

function syncGoDaddyInbox({ limit = 15 } = {}) {
  const cfg = getIntegrationConfig({ maskSecrets: false }).email;
  const host = cfg.imapHost;
  const port = cfg.imapPort || 993;
  const user = cfg.imapUser || cfg.smtpUser || OFFICIAL_EMAIL;
  const pass = cfg.imapPass || cfg.smtpPass;
  if (!host || !user || !pass) {
    return Promise.reject(new Error('Enter your GoDaddy Business Email username and password (SMTP/IMAP credentials) first.'));
  }

  return new Promise((resolve, reject) => {
    const socket = tls.connect({ host, port, servername: host, timeout: 15000 });
    let buf = '';
    let tagSeq = 0;
    let waiter = null;

    const close = () => { try { socket.end(); } catch { /* ignore */ } };

    const checkWaiter = () => {
      if (!waiter) return;
      const { tag, resolve: res, reject: rej } = waiter;
      if (tag === null) {
        const idx = buf.indexOf('\r\n');
        if (idx >= 0) {
          const line = buf.slice(0, idx);
          buf = buf.slice(idx + 2);
          waiter = null;
          res(line);
        }
        return;
      }
      const re = new RegExp(`(?:^|\\r\\n)${tag} (OK|NO|BAD)[^\\r\\n]*\\r\\n`);
      const m = buf.match(re);
      if (m) {
        const endIdx = m.index + m[0].length;
        const full = buf.slice(0, endIdx);
        buf = buf.slice(endIdx);
        waiter = null;
        if (m[1] === 'OK') res(full);
        else rej(new Error(`IMAP ${m[1]}: ${m[0].trim()}`));
      }
    };

    socket.on('data', (chunk) => {
      buf += chunk.toString('utf8');
      checkWaiter();
    });
    socket.on('error', (err) => {
      if (waiter) { const r = waiter.reject; waiter = null; r(err); }
      else reject(err);
    });
    socket.on('timeout', () => {
      close();
      const err = new Error('IMAP connection timed out.');
      if (waiter) { const r = waiter.reject; waiter = null; r(err); }
      else reject(err);
    });

    const sendCmd = (command) => new Promise((res, rej) => {
      const tag = `A${++tagSeq}`;
      waiter = { tag, resolve: res, reject: rej };
      socket.write(`${tag} ${command}\r\n`);
      checkWaiter();
    });

    const waitGreeting = () => new Promise((res, rej) => {
      waiter = { tag: null, resolve: res, reject: rej };
      checkWaiter();
    });

    const q = (s) => `"${String(s).replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;

    (async () => {
      try {
        await waitGreeting();
        await sendCmd(`LOGIN ${q(user)} ${q(pass)}`);
        const sel = await sendCmd('SELECT INBOX');
        const existsMatch = sel.match(/\*\s+(\d+)\s+EXISTS/i);
        const total = existsMatch ? Number(existsMatch[1]) : 0;
        let imported = 0;
        let skipped = 0;

        if (total > 0) {
          const start = Math.max(1, total - limit + 1);
          const whitestown = get("SELECT id FROM branches WHERE name = 'Whitestown' LIMIT 1") || get('SELECT id FROM branches ORDER BY id LIMIT 1');
          const admin = get("SELECT id FROM users WHERE role = 'super_admin' AND status = 'active' ORDER BY id LIMIT 1");

          for (let seq = total; seq >= start; seq -= 1) {
            const fetched = await sendCmd(`FETCH ${seq} (BODY.PEEK[])`);
            const litMatch = fetched.match(/\{(\d+)\}\r\n/);
            if (!litMatch) continue;
            const rawStart = litMatch.index + litMatch[0].length;
            const rawEmail = fetched.slice(rawStart, rawStart + Number(litMatch[1]));
            const parsed = parseRawEmail(rawEmail);
            const emailMatch = parsed.from.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i);
            const senderEmail = emailMatch ? emailMatch[0].toLowerCase() : 'inbound@external.email';
            const senderName = parsed.from.replace(/<[^>]+>/g, '').replace(senderEmail, '').replace(/["']/g, '').trim() || senderEmail;
            const extId = parsed.messageId || `imap:${senderEmail}:${parsed.subject}:${parsed.date}`;

            const existing = get('SELECT id FROM enquiries WHERE external_message_id = ?', [extId]);
            if (existing) {
              skipped += 1;
              continue;
            }
            const createdIso = parsed.date && !Number.isNaN(Date.parse(parsed.date))
              ? new Date(parsed.date).toISOString()
              : nowIso();
            run(
              `INSERT INTO enquiries (kind, name, email, subject, message, branch_id, status, assignee_id, recipient_type, external_message_id, created_at)
               VALUES ('inbound_email', ?, ?, ?, ?, ?, 'open', ?, 'organization', ?, ?)`,
              [senderName.slice(0, 120), senderEmail, parsed.subject.slice(0, 180), parsed.text, whitestown?.id || null, admin?.id || null, extId, createdIso]
            );
            logComm('email', 'inbound', senderEmail, parsed.subject, parsed.text, 'godaddy_imap', 'received');
            if (admin?.id) {
              run(
                'INSERT INTO notifications (user_id, title, body, type, href, created_at) VALUES (?, ?, ?, ?, ?, ?)',
                [admin.id, `Email: ${parsed.subject.slice(0, 70)}`, `From ${senderName} (${senderEmail})`, 'email', '#/enquiries', createdIso]
              );
            }
            imported += 1;
          }
        }
        await sendCmd('LOGOUT').catch(() => {});
        close();
        resolve({ ok: true, totalInbox: total, imported, skipped });
      } catch (err) {
        close();
        reject(err);
      }
    })();
  });
}

// Awaitable multi-channel admin alert dispatcher (works reliably on Vercel Serverless + local Node)
async function dispatchMultiChannelAlert({ subject, textBody, clientEmail, clientName, clientConfirmBody }) {
  bumpLiveVersion();
  const cfg = getIntegrationConfig({ maskSecrets: false });
  const adminEmail = cfg.email.adminTo || OFFICIAL_EMAIL;
  const tasks = [];

  if (cfg.email.enabled && adminEmail) {
    tasks.push(
      sendEmail({
        to: adminEmail,
        subject,
        textBody,
        replyTo: clientEmail || cfg.email.replyTo || OFFICIAL_EMAIL
      }).catch((err) => ({ ok: false, error: err.message }))
    );
    if (clientEmail && clientConfirmBody) {
      tasks.push(
        sendEmail({
          to: clientEmail,
          subject: `Confirmation: ${subject}`,
          replyTo: OFFICIAL_EMAIL,
          textBody: `Hello ${clientName || 'there'},\n\n${clientConfirmBody}\n\nManrealestate and Logistics LLC\n5334 Maywood Dr, Whitestown, Indiana 46075\nEmail: ${OFFICIAL_EMAIL}\nPhone: +1 (484) 406-5788`
        }).catch((err) => ({ ok: false, error: err.message }))
      );
    }
  } else {
    logComm('email', 'outbound', adminEmail, subject, textBody, cfg.email.provider || 'smtp', 'queued_in_dashboard', 'Set SMTP_PASS (GoDaddy Business Email password) or RESEND_API_KEY in Vercel/Admin Settings to enable live delivery.');
  }

  if (cfg.whatsapp.enabled && ['meta_cloud', 'twilio_whatsapp'].includes(cfg.whatsapp.provider)) {
    tasks.push(sendWhatsApp({ to: cfg.whatsapp.adminTo, body: `${subject}\n${textBody}` }).catch(() => {}));
  }
  if (cfg.sms.enabled && ['twilio_sms', 'twilio_ready'].includes(cfg.sms.provider)) {
    tasks.push(sendSms({ to: cfg.sms.adminTo, body: `${subject}: ${textBody.slice(0, 260)}` }).catch(() => {}));
  }
  if (cfg.supabase.enabled && cfg.supabase.autoSync && (cfg.supabase.serviceRoleKey || cfg.supabase.anonKey)) {
    tasks.push(syncToSupabase().catch(() => {}));
  }

  if (!tasks.length) return;
  await Promise.race([
    Promise.allSettled(tasks),
    new Promise((resolve) => setTimeout(resolve, 7500))
  ]);
}

module.exports = {
  OFFICIAL_EMAIL,
  getIntegrationConfig,
  sendEmail,
  sendWhatsApp,
  sendSms,
  testSupabaseConnection,
  syncToSupabase,
  ensureFreshFromSupabase,
  pushRealtimeChanges,
  bumpLiveVersion,
  getLocalLiveVersion,
  syncGoDaddyInbox,
  dispatchMultiChannelAlert,
  logComm
};
