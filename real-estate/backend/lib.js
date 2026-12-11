const crypto = require('crypto');
const { all, get, run } = require('./db');

const ROLE_LABELS = {
  super_admin: 'Super Administrator',
  managing_director: 'Managing Director',
  country_manager: 'Country Manager',
  property_manager: 'Property Manager',
  housing_officer: 'Housing Officer',
  finance_officer: 'Finance Officer',
  maintenance_officer: 'Maintenance Officer',
  social_support: 'Social Support Officer',
  dispatch_officer: 'Dispatch Officer',
  staff: 'Staff',
  tenant: 'Tenant',
  owner: 'Property Owner',
  applicant: 'Applicant'
};

const ROLE_PERMISSIONS = {
  super_admin: ['*'],
  managing_director: [
    'dashboard.view', 'impact.view', 'reports.view', 'audit.view', 'settings.view',
    'properties.read', 'applications.read', 'applications.decide',
    'cases.read', 'tenants.read', 'leases.read', 'finance.read', 'maintenance.read',
    'owners.read', 'staff.read', 'enquiries.read', 'transport.read', 'search'
  ],
  country_manager: [
    'dashboard.view', 'impact.view', 'reports.view', 'audit.view', 'settings.view',
    'properties.read', 'properties.write', 'properties.publish',
    'applications.read', 'applications.review', 'applications.decide', 'applications.allocate',
    'cases.read', 'cases.write',
    'tenants.read', 'tenants.write', 'leases.read', 'leases.write',
    'finance.read', 'finance.write', 'finance.approve',
    'maintenance.read', 'maintenance.write', 'maintenance.assign', 'inspections.write',
    'owners.read', 'owners.write', 'staff.read', 'staff.write',
    'enquiries.read', 'enquiries.reply', 'transport.read', 'transport.write', 'search'
  ],
  property_manager: [
    'dashboard.view', 'reports.view',
    'properties.read', 'properties.write', 'properties.publish', 'inspections.write',
    'tenants.read', 'tenants.write', 'leases.read', 'leases.write',
    'maintenance.read', 'maintenance.assign',
    'owners.read', 'enquiries.read', 'enquiries.reply', 'transport.read', 'search'
  ],
  housing_officer: [
    'dashboard.view', 'impact.view', 'search',
    'properties.read', 'tenants.read',
    'applications.read', 'applications.review', 'applications.decide', 'applications.allocate',
    'cases.read', 'cases.write', 'transport.read'
  ],
  finance_officer: [
    'dashboard.view', 'reports.view', 'search',
    'finance.read', 'finance.write', 'finance.approve',
    'tenants.read', 'leases.read', 'owners.read', 'transport.read'
  ],
  maintenance_officer: [
    'dashboard.view', 'search',
    'maintenance.read', 'maintenance.write', 'maintenance.assign',
    'properties.read', 'inspections.write'
  ],
  social_support: [
    'dashboard.view', 'search',
    'cases.read', 'cases.write', 'applications.read', 'properties.read', 'transport.read'
  ],
  dispatch_officer: [
    'dashboard.view', 'search',
    'transport.read', 'transport.write', 'transport.assign',
    'enquiries.read', 'enquiries.reply', 'properties.read'
  ],
  staff: ['dashboard.view', 'maintenance.read', 'properties.read'],
  tenant: ['portal.tenant'],
  owner: ['portal.owner'],
  applicant: ['portal.applicant']
};

const SENSITIVE_ROLES = ['super_admin', 'managing_director', 'country_manager', 'housing_officer', 'social_support'];

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
    this.publicMessage = message;
  }
}

function fail(status, message) {
  throw new HttpError(status, message);
}

function asyncRoute(fn) {
  return (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
}

function hasPerm(user, perm) {
  if (!user) return false;
  const list = ROLE_PERMISSIONS[user.role] || [];
  return list.includes('*') || list.includes(perm);
}

function permissionsFor(role) {
  const list = ROLE_PERMISSIONS[role] || [];
  if (list.includes('*')) {
    const allPerms = new Set();
    Object.values(ROLE_PERMISSIONS).forEach((perms) => perms.forEach((p) => {
      if (p !== '*') allPerms.add(p);
    }));
    return [...allPerms];
  }
  return [...list];
}

function canSeeSensitive(user) {
  return !!user && SENSITIVE_ROLES.includes(user.role);
}

function branchScope(user, alias) {
  const col = alias ? `${alias}.branch_id` : 'branch_id';
  if (!user) return { sql: '1=0', params: [] };
  if (user.role === 'super_admin' || user.role === 'managing_director' || user.role === 'dispatch_officer') {
    return { sql: '1=1', params: [] };
  }
  if (user.role === 'country_manager') {
    return {
      sql: `${col} IN (SELECT id FROM branches WHERE country_id = ?)`,
      params: [user.country_id]
    };
  }
  if (!user.branch_id) return { sql: '1=0', params: [] };
  return { sql: `${col} = ?`, params: [user.branch_id] };
}

function requirePerm(...perms) {
  return (req, res, next) => {
    if (!req.user) return res.status(401).json({ error: 'Please sign in.' });
    if (!perms.some((p) => hasPerm(req.user, p))) {
      return res.status(403).json({ error: 'You do not have access to this action.' });
    }
    next();
  };
}

function requireAuth(req, res, next) {
  if (!req.user) return res.status(401).json({ error: 'Please sign in.' });
  next();
}

const SECRET = process.env.AUTH_SECRET || 'ihpms-dev-secret-change-me';

function signSession(userId) {
  const body = Buffer.from(JSON.stringify({
    uid: userId,
    exp: Date.now() + 7 * 24 * 3600 * 1000
  })).toString('base64url');
  const sig = crypto.createHmac('sha256', SECRET).update(body).digest('base64url');
  return `${body}.${sig}`;
}

function readSession(token) {
  if (!token || !token.includes('.')) return null;
  const [body, sig] = token.split('.');
  const expected = crypto.createHmac('sha256', SECRET).update(body).digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const data = JSON.parse(Buffer.from(body, 'base64url').toString());
    if (!data?.uid || data.exp < Date.now()) return null;
    return data;
  } catch {
    return null;
  }
}

function setSession(res, userId) {
  const isSecure = Boolean(process.env.VERCEL || process.env.NODE_ENV === 'production');
  res.cookie('ihpms_session', signSession(userId), {
    httpOnly: true,
    sameSite: 'lax',
    secure: isSecure,
    path: '/',
    maxAge: 7 * 24 * 3600 * 1000
  });
}

function clearSession(res) {
  const isSecure = Boolean(process.env.VERCEL || process.env.NODE_ENV === 'production');
  res.clearCookie('ihpms_session', { path: '/', secure: isSecure, sameSite: 'lax' });
}

function nowIso() {
  return new Date().toISOString();
}

function today() {
  return new Date().toISOString().slice(0, 10);
}

function addDays(isoDate, days) {
  const d = new Date(`${isoDate}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function round2(n) {
  return Math.round((Number(n) + Number.EPSILON) * 100) / 100;
}

function ref(prefix) {
  const n = crypto.randomInt(1000, 9999);
  const y = new Date().getUTCFullYear();
  return `${prefix}-${y}-${n}${crypto.randomInt(10, 99)}`;
}

function camel(row) {
  if (!row || typeof row !== 'object') return row;
  const out = {};
  for (const [k, v] of Object.entries(row)) {
    out[k.replace(/_([a-z])/g, (_, c) => c.toUpperCase())] = v;
  }
  return out;
}

function parseJson(value, fallback) {
  if (value == null || value === '') return fallback;
  if (typeof value !== 'string') return value;
  try { return JSON.parse(value); } catch { return fallback; }
}

function text(value, max, { required = false, label = 'This field' } = {}) {
  const s = String(value ?? '').trim();
  if (!s && required) fail(400, `${label} is required.`);
  if (s.length > max) fail(400, `${label} must be under ${max} characters.`);
  return s;
}

function num(value, { min = 0, max = 1e12, required = false, label = 'Value', integer = false } = {}) {
  if (value === '' || value == null) {
    if (required) fail(400, `${label} is required.`);
    return null;
  }
  const n = Number(value);
  if (!Number.isFinite(n) || n < min || n > max) fail(400, `Enter a valid ${label.toLowerCase()}.`);
  return integer ? Math.round(n) : round2(n);
}

function oneOf(value, options, label) {
  if (!options.includes(value)) fail(400, `Choose a valid ${label.toLowerCase()}.`);
  return value;
}

function emailOf(value, { required = true } = {}) {
  const s = text(value, 160, { required, label: 'Email' }).toLowerCase();
  if (s && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s)) fail(400, 'Enter a valid email address.');
  return s;
}

function passwordOk(value) {
  const s = String(value ?? '');
  if (s.length < 8 || !/[A-Za-z]/.test(s) || !/\d/.test(s)) {
    fail(400, 'Use a password of at least 8 characters with a letter and a number.');
  }
  return s;
}

function like(q) {
  return `%${String(q).replace(/[\\%_]/g, '').slice(0, 80)}%`;
}

function pageParams(req) {
  const page = Math.max(1, parseInt(req.query.page || '1', 10) || 1);
  const pageSize = Math.min(50, Math.max(5, parseInt(req.query.pageSize || '8', 10) || 8));
  return { page, pageSize, offset: (page - 1) * pageSize };
}

function paging(total, page, pageSize) {
  return { total, page, pageSize, pages: Math.max(1, Math.ceil(total / pageSize)) };
}

function audit(actorId, action, entity, entityId, detail, countryId = null) {
  run(
    `INSERT INTO audit_logs (actor_id, action, entity, entity_id, detail, country_id, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [actorId || null, action, entity, entityId || null, detail || null, countryId, nowIso()]
  );
}

function notify(userId, title, body, type, href) {
  if (!userId) return;
  run(
    `INSERT INTO notifications (user_id, title, body, type, href, read, created_at)
     VALUES (?, ?, ?, ?, ?, 0, ?)`,
    [userId, title, body, type, href || null, nowIso()]
  );
}

function notifyRole(role, branchId, title, body, type, href) {
  const rows = branchId
    ? all(
      `SELECT id FROM users WHERE role = ? AND status = 'active' AND (branch_id = ? OR (role = 'country_manager' AND country_id = (SELECT country_id FROM branches WHERE id = ?)))`,
      [role, branchId, branchId]
    )
    : all(`SELECT id FROM users WHERE role = ? AND status = 'active'`, [role]);
  rows.forEach((r) => notify(r.id, title, body, type, href));
}

function setting(key, fallback = null) {
  const row = get('SELECT value FROM settings WHERE key = ?', [key]);
  return row ? row.value : fallback;
}

function userBundle(row) {
  if (!row) return null;
  const branch = row.branch_id
    ? get(`SELECT b.name, b.city, c.code AS country_code, c.name AS country_name, c.currency, c.locale
           FROM branches b JOIN countries c ON c.id = b.country_id WHERE b.id = ?`, [row.branch_id])
    : null;
  const country = row.country_id
    ? get('SELECT code, name, currency, locale FROM countries WHERE id = ?', [row.country_id])
    : null;
  return {
    ...camel(row),
    passwordHash: undefined,
    resetToken: undefined,
    roleLabel: ROLE_LABELS[row.role] || row.role,
    permissions: permissionsFor(row.role),
    branchName: branch?.name || null,
    branchCity: branch?.city || null,
    countryCode: country?.code || branch?.country_code || null,
    countryName: country?.name || branch?.country_name || null,
    currency: branch?.currency || country?.currency || setting('reporting_currency', 'GBP'),
    locale: branch?.locale || country?.locale || 'en-GB'
  };
}

function toCsv(rows, columns) {
  const esc = (v) => `"${String(v ?? '').replaceAll('"', '""')}"`;
  const header = columns.map((c) => esc(c.label)).join(',');
  const body = rows.map((r) => columns.map((c) => esc(c.value(r))).join(',')).join('\n');
  return `${header}\n${body}\n`;
}

function sendCsv(res, filename, rows, columns) {
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  res.send(`\uFEFF${toCsv(rows, columns)}`);
}

function countryOfBranch(branchId) {
  return get(
    `SELECT c.*, b.id AS branch_id, b.name AS branch_name, b.city
     FROM branches b JOIN countries c ON c.id = b.country_id WHERE b.id = ?`,
    [branchId]
  );
}

function convert(amount, fromCcy, toCcy) {
  if (!fromCcy || !toCcy) return null;
  if (fromCcy === toCcy) return { amount: round2(amount), rate: 1, asOf: today(), source: 'identity' };
  const direct = get(
    `SELECT rate, as_of, source FROM exchange_rates
     WHERE from_ccy = ? AND to_ccy = ? ORDER BY as_of DESC, id DESC LIMIT 1`,
    [fromCcy, toCcy]
  );
  if (direct?.rate) {
    return { amount: round2(amount * direct.rate), rate: direct.rate, asOf: direct.as_of, source: direct.source };
  }
  const inverse = get(
    `SELECT rate, as_of, source FROM exchange_rates
     WHERE from_ccy = ? AND to_ccy = ? ORDER BY as_of DESC, id DESC LIMIT 1`,
    [toCcy, fromCcy]
  );
  if (inverse?.rate) {
    return {
      amount: round2(amount / inverse.rate),
      rate: round2(1 / inverse.rate),
      asOf: inverse.as_of,
      source: `${inverse.source} (inverted)`
    };
  }
  return null;
}

function logCrossBorder(user, countryId, entity, entityId, label) {
  if (!countryId) return;
  const crosses = user.country_id == null || user.country_id !== countryId;
  if (!crosses) return;
  if (!['super_admin', 'managing_director', 'country_manager'].includes(user.role)) return;
  audit(
    user.id,
    'cross_border_read',
    entity,
    entityId,
    `${user.full_name} opened ${label}. Head-office or cross-country access is recorded.`,
    countryId
  );
}

module.exports = {
  ROLE_LABELS,
  ROLE_PERMISSIONS,
  HttpError,
  fail,
  asyncRoute,
  hasPerm,
  permissionsFor,
  canSeeSensitive,
  branchScope,
  requirePerm,
  requireAuth,
  setSession,
  clearSession,
  readSession,
  nowIso,
  today,
  addDays,
  round2,
  ref,
  camel,
  parseJson,
  text,
  num,
  oneOf,
  emailOf,
  passwordOk,
  like,
  pageParams,
  paging,
  audit,
  notify,
  notifyRole,
  setting,
  userBundle,
  sendCsv,
  countryOfBranch,
  convert,
  logCrossBorder
};
