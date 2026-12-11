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

function getIntegrationConfig({ maskSecrets = false } = {}) {
  const mask = (v) => {
    if (!maskSecrets || !v) return v || '';
    if (v.length <= 8) return '••••••••';
    return `${v.slice(0, 4)}••••${v.slice(-4)}`;
  };
  return {
    email: {
      enabled: getSetting('email_enabled', 'EMAIL_ENABLED', 'false') === 'true',
      provider: getSetting('email_provider', 'EMAIL_PROVIDER', 'smtp'),
      fromName: getSetting('email_from_name', 'EMAIL_FROM_NAME', getSetting('org_name', null, 'Manrealestate and Logistics LLC')),
      fromAddress: getSetting('email_from_address', 'EMAIL_FROM_ADDRESS', getSetting('org_email', null, 'manrealestate@manrealestateandlogisticsllc.com')),
      adminTo: getSetting('email_admin_to', 'EMAIL_ADMIN_TO', getSetting('org_email', null, 'manrealestate@manrealestateandlogisticsllc.com')),
      replyTo: getSetting('email_reply_to', 'EMAIL_REPLY_TO', getSetting('org_email', null, 'manrealestate@manrealestateandlogisticsllc.com')),
      smtpHost: getSetting('smtp_host', 'SMTP_HOST', 'smtp.gmail.com'),
      smtpPort: Number(getSetting('smtp_port', 'SMTP_PORT', '465')) || 465,
      smtpSecure: getSetting('smtp_secure', 'SMTP_SECURE', 'true') !== 'false',
      smtpUser: getSetting('smtp_user', 'SMTP_USER', ''),
      smtpPass: mask(getSetting('smtp_pass', 'SMTP_PASS', '')),
      hasSmtpPass: Boolean(getSetting('smtp_pass', 'SMTP_PASS', '')),
      resendApiKey: mask(getSetting('resend_api_key', 'RESEND_API_KEY', '')),
      hasResendKey: Boolean(getSetting('resend_api_key', 'RESEND_API_KEY', '')),
      sendgridApiKey: mask(getSetting('sendgrid_api_key', 'SENDGRID_API_KEY', '')),
      hasSendgridKey: Boolean(getSetting('sendgrid_api_key', 'SENDGRID_API_KEY', '')),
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
          const tlsSock = tls.connect({ socket, servername: host });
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
          `From: "${String(fromName || 'Manrealestate and Logistics LLC').replace(/"/g, '')}" <${fromAddress}>`,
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
  const headers = supabaseAuthHeaders(key, {
    'Content-Type': 'application/json',
    Prefer: 'resolution=merge-duplicates,return=minimal'
  });

  const pushTable = async (table, rows) => {
    if (!rows.length) return 0;
    const r = await fetch(`${base}/rest/v1/${table}`, {
      method: 'POST',
      headers,
      body: JSON.stringify(rows)
    });
    if (!r.ok) {
      const t = await r.text();
      throw new Error(`Supabase sync failed on "${table}" (${r.status}): ${t.slice(0, 180)}`);
    }
    return rows.length;
  };

  const results = {};
  results.countries = await pushTable('countries', all("SELECT * FROM countries WHERE code = 'US'").map((c) => ({
    ...c,
    payment_methods: JSON.parse(c.payment_methods || '[]'),
    languages: JSON.parse(c.languages || '[]')
  })));
  results.branches = await pushTable('branches', all('SELECT b.* FROM branches b JOIN countries c ON c.id = b.country_id WHERE c.code = \'US\''));
  results.settings = await pushTable('settings', all('SELECT key, value FROM settings'));
  results.properties = await pushTable('properties', all("SELECT p.* FROM properties p JOIN branches b ON b.id = p.branch_id JOIN countries c ON c.id = b.country_id WHERE c.code = 'US'").map((p) => ({
    ...p,
    owner_id: null,
    partner_id: undefined,
    accessibility: JSON.parse(p.accessibility || '[]'),
    amenities: JSON.parse(p.amenities || '[]'),
    featured: Boolean(p.featured)
  })));
  results.applications = await pushTable('applications', all('SELECT * FROM applications').map((a) => ({
    ...a,
    user_id: null,
    assigned_officer_id: null,
    decided_by: null,
    property_interest_id: null,
    needs_transport: Boolean(a.needs_transport)
  })));
  results.enquiries = await pushTable('enquiries', all('SELECT * FROM enquiries').map((e) => ({
    ...e,
    user_id: null,
    replied_by: null,
    assignee_id: null,
    property_id: null,
    callback: Boolean(e.callback),
    needs_transport: Boolean(e.needs_transport),
    sms_opt_in: Boolean(e.sms_opt_in)
  })));
  results.transport_jobs = await pushTable('transport_jobs', all('SELECT * FROM transport_jobs').map((j) => ({
    ...j,
    user_id: null,
    assignee_id: null,
    property_id: null
  })));
  return results;
}

// Fire-and-forget multi-channel admin alert dispatcher (Email + WhatsApp + SMS)
function dispatchMultiChannelAlert({ subject, textBody, clientEmail, clientName, clientConfirmBody }) {
  const cfg = getIntegrationConfig({ maskSecrets: false });
  setImmediate(async () => {
    if (cfg.email.enabled && cfg.email.adminTo) {
      sendEmail({ to: cfg.email.adminTo, subject, textBody }).catch(() => { });
      if (clientEmail && clientConfirmBody) {
        sendEmail({
          to: clientEmail,
          subject: `Confirmation: ${subject}`,
          textBody: `Hello ${clientName || 'there'},\n\n${clientConfirmBody}\n\nManrealestate and Logistics LLC\n5334 Maywood Dr, Whitestown, Indiana 46075\nPhone: +1 (484) 406-5788`
        }).catch(() => { });
      }
    }
    if (cfg.whatsapp.enabled && ['meta_cloud', 'twilio_whatsapp'].includes(cfg.whatsapp.provider)) {
      sendWhatsApp({ to: cfg.whatsapp.adminTo, body: `${subject}\n${textBody}` }).catch(() => { });
    }
    if (cfg.sms.enabled && ['twilio_sms', 'twilio_ready'].includes(cfg.sms.provider)) {
      sendSms({ to: cfg.sms.adminTo, body: `${subject}: ${textBody.slice(0, 260)}` }).catch(() => { });
    }
  });
}

module.exports = {
  getIntegrationConfig,
  sendEmail,
  sendWhatsApp,
  sendSms,
  testSupabaseConnection,
  syncToSupabase,
  dispatchMultiChannelAlert,
  logComm
};
