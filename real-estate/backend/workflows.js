const { all, get, run } = require('./db');
const { verifyCharge } = require('./payments');
const {
  fail, canSeeSensitive, camel, parseJson, round2, ref, nowIso, today, addDays,
  audit, notify, convert, countryOfBranch, branchScope, setting
} = require('./lib');

function shapeProperty(row, extras = {}) {
  if (!row) return null;
  const p = camel(row);
  p.accessibility = parseJson(p.accessibility, []);
  p.amenities = parseJson(p.amenities, []);
  p.featured = !!p.featured;
  return { ...p, ...extras };
}

function propertyHealth(propertyId) {
  const inspections = all(
    `SELECT i.*, u.full_name AS officer_name FROM inspections i
     JOIN users u ON u.id = i.officer_id WHERE i.property_id = ? ORDER BY i.inspected_on DESC`,
    [propertyId]
  );
  const openMaint = all(
    `SELECT * FROM maintenance_requests WHERE property_id = ? AND status NOT IN ('completed', 'confirmed')`,
    [propertyId]
  );
  const since = `${addDays(today(), -365)}T00:00:00.000Z`;
  const recent = all(
    `SELECT category FROM maintenance_requests WHERE property_id = ? AND created_at >= ?`,
    [propertyId, since]
  );
  const counts = {};
  recent.forEach((r) => { counts[r.category] = (counts[r.category] || 0) + 1; });
  const recurring = Object.entries(counts).filter(([, n]) => n >= 2).map(([category, count]) => ({ category, count }));
  let score = inspections[0] ? inspections[0].score : 75;
  score -= openMaint.length * 6;
  if (recurring.length) score -= 8;
  score = Math.max(15, Math.min(100, Math.round(score)));
  return {
    score,
    recurring,
    openCount: openMaint.length,
    latestInspection: inspections[0] ? camel(inspections[0]) : null
  };
}

function loadApplication(id) {
  return get(
    `SELECT a.*, b.name AS branch_name, c.id AS country_id, c.code AS country_code, c.currency AS branch_currency,
            u.full_name AS officer_name, d.full_name AS decided_name
     FROM applications a
     JOIN branches b ON b.id = a.branch_id
     JOIN countries c ON c.id = b.country_id
     LEFT JOIN users u ON u.id = a.assigned_officer_id
     LEFT JOIN users d ON d.id = a.decided_by
     WHERE a.id = ?`,
    [id]
  );
}

function presentApplication(row, user) {
  const app = camel(row);
  const sensitive = canSeeSensitive(user);
  if (!sensitive) {
    app.idRef = null;
    app.idType = app.idType ? 'recorded' : null;
    if (app.accessibilityNeeds) app.accessibilityNeeds = 'Access needs are held by the housing and support team.';
  }
  const members = all('SELECT * FROM household_members WHERE application_id = ?', [row.id]).map((m) => {
    const item = camel(m);
    if (!sensitive) item.notesRestricted = null;
    return item;
  });
  const messages = all(
    'SELECT * FROM application_messages WHERE application_id = ? ORDER BY id',
    [row.id]
  ).map(camel);
  const assessments = all(
    `SELECT s.*, u.full_name AS officer_name FROM assessments s JOIN users u ON u.id = s.officer_id
     WHERE s.application_id = ? ORDER BY s.id DESC`,
    [row.id]
  ).map(camel);
  const allocation = get(
    `SELECT al.*, p.title AS property_title, p.code AS property_code, p.city AS property_city, p.rent_amount, p.currency
     FROM allocations al JOIN properties p ON p.id = al.property_id
     WHERE al.application_id = ? ORDER BY al.id DESC LIMIT 1`,
    [row.id]
  );
  const timeline = all(
    `SELECT action, detail, created_at, actor_id FROM audit_logs
     WHERE entity = 'application' AND entity_id = ? ORDER BY id DESC LIMIT 20`,
    [row.id]
  ).map(camel);
  return { ...app, members, messages, assessments, allocation: allocation ? camel(allocation) : null, timeline };
}

function scoreMatch(app, property) {
  const reasons = [];
  const gaps = [];
  let score = 40;
  const features = parseJson(property.accessibility, []);
  if ((property.city || '').toLowerCase() === (app.preferred_city || '').toLowerCase()) {
    score += 24;
    reasons.push(`In ${property.city}, the city asked for.`);
  } else if (property.city) {
    score -= 6;
    gaps.push(`This home is in ${property.city}, not ${app.preferred_city || 'the preferred city'}.`);
  }
  if (app.preferred_type && property.type === app.preferred_type) {
    score += 8;
    reasons.push(`It is a ${property.type.replace('_', ' ')}.`);
  }
  if (property.bedrooms >= (app.bedrooms_needed || 1)) {
    score += 16;
    reasons.push(`${property.bedrooms} bedroom${property.bedrooms === 1 ? '' : 's'} covers the household.`);
  } else {
    score -= 18;
    gaps.push(`The household asked for ${app.bedrooms_needed} bedrooms. This home has ${property.bedrooms}.`);
  }
  let budget = app.budget;
  let budgetNote = null;
  if (app.currency && property.currency && app.currency !== property.currency && app.budget != null) {
    const converted = convert(app.budget, app.currency, property.currency);
    if (converted) {
      budget = converted.amount;
      budgetNote = `Budget converted from ${app.currency} ${app.budget} at ${converted.rate} (${converted.source}, ${converted.asOf}).`;
    }
  }
  if (budget != null) {
    if (property.rent_amount <= budget) {
      score += 22;
      reasons.push('Rent is within the stated budget.');
    } else if (property.rent_amount <= budget * 1.15) {
      score += 6;
      const pct = Math.round(((property.rent_amount - budget) / budget) * 100);
      gaps.push(`Rent is about ${pct}% above the stated budget.`);
    } else {
      score -= 16;
      gaps.push('Rent is above the stated budget.');
    }
  }
  if (budgetNote) gaps.push(budgetNote);
  const needs = (app.accessibility_needs || '').toLowerCase();
  const wantsStep = /wheel|step|stair|ground|level|ramp/.test(needs);
  const wantsBath = /bath|grab|rail|shower/.test(needs);
  if (wantsStep) {
    if (features.includes('wheelchair_entrance') || features.includes('step_free') || features.includes('ground_floor')) {
      score += 14;
      reasons.push('A step-free or ground-floor entrance is on the record.');
    } else {
      score -= 10;
      gaps.push(property.modification_note || 'No step-free entrance is recorded.');
    }
  }
  if (wantsBath) {
    if (features.includes('accessible_bathroom') || features.includes('grab_rails')) {
      score += 10;
      reasons.push('Bathroom rails or an accessible bathroom are on the record.');
    } else {
      gaps.push(property.modification_note || 'Bathroom adaptations are not recorded.');
    }
  }
  if (features.length && !property.accessibility_verified_at) {
    gaps.push('Access features are listed and have not been verified by a named officer.');
  } else if (property.accessibility_verified_at) {
    reasons.push(`Access features were checked by ${property.accessibility_verified_by} on ${property.accessibility_verified_at}.`);
  }
  if (['subsidised', 'sponsored'].includes(property.programme) &&
      ['displaced_family', 'displaced_individual', 'low_income', 'single_parent', 'special_needs', 'emergency'].includes(app.category)) {
    score += 8;
    reasons.push(`This home is in the ${property.programme} programme.`);
  }
  if (property.modification_estimate) {
    gaps.push(`A modification estimate of ${property.currency} ${property.modification_estimate} was recorded on ${property.modification_noted_on || 'file'}. It is not a confirmed quote.`);
  }
  if (app.needs_transport || app.commute_note) {
    const links = all('SELECT mode, name, distance_m FROM property_transit WHERE property_id = ? ORDER BY distance_m', [property.id]);
    if (links.length) {
      score += 8;
      reasons.push(`Near public transport: ${links.map((link) => `${link.name} (${link.distance_m} m)`).join(', ')}.`);
    } else {
      gaps.push('No bus, station or taxi rank is recorded for this home.');
    }
    if (app.commute_note) gaps.push(`Commute note: ${app.commute_note}`);
  }
  return { score: Math.max(0, Math.min(100, score)), reasons, gaps };
}

function matchApplication(app) {
  const rows = all(
    `SELECT p.*, b.name AS branch_name, c.code AS country_code
     FROM properties p
     JOIN branches b ON b.id = p.branch_id
     JOIN countries c ON c.id = b.country_id
     WHERE c.id = ? AND p.verification_status = 'verified' AND p.status = 'available'`,
    [app.country_id]
  );
  return rows
    .map((row) => ({ ...shapeProperty(row), ...scoreMatch(app, row) }))
    .sort((a, b) => b.score - a.score)
    .slice(0, 8);
}

function assertTransition(app, allowed, message) {
  if (!allowed.includes(app.status)) fail(400, message || `This application is ${app.status.replaceAll('_', ' ')} and cannot take that step.`);
}

function recordPayment({ invoice, amount, method, provider, user, note }) {
  if (!invoice) fail(404, 'Invoice not found.');
  if (['void', 'paid'].includes(invoice.status)) fail(400, 'This invoice cannot take a payment.');
  const value = round2(amount);
  if (value <= 0) fail(400, 'Enter a payment amount.');
  if (value - invoice.balance > 0.009) fail(400, 'The amount is higher than the balance.');
  const country = countryOfBranch(invoice.branch_id);
  const methods = parseJson(country.payment_methods, []);
  const check = verifyCharge({ provider, method, countryMethods: methods });
  if (!check.ok) fail(400, check.error);
  const balance = round2(invoice.balance - value);
  const status = balance <= 0.009 ? 'paid' : 'partial';
  const id = Number(run(
    `INSERT INTO payments (reference, invoice_id, tenant_id, amount, currency, method, provider, status, recorded_by, note, paid_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, 'verified', ?, ?, ?)`,
    [ref('IH-PAY'), invoice.id, invoice.tenant_id, value, invoice.currency, method, check.provider, user.id, note || null, nowIso()]
  ).lastInsertRowid);
  run('UPDATE invoices SET balance = ?, status = ? WHERE id = ?', [balance, status, invoice.id]);
  const tenant = get('SELECT user_id, full_name FROM tenants WHERE id = ?', [invoice.tenant_id]);
  if (tenant?.user_id) {
    notify(tenant.user_id, 'Payment recorded', `${invoice.currency} ${value} was applied to ${invoice.period_label}. Balance: ${invoice.currency} ${balance}.`, 'payment', '#/payments');
  }
  audit(user.id, 'payment.record', 'invoice', invoice.id, `${invoice.currency} ${value} via ${method} (${check.provider}). Balance ${balance}.`, country.id);
  return get('SELECT * FROM payments WHERE id = ?', [id]);
}

function generateInvoices(user, scopeSql, scopeParams) {
  const ym = today().slice(0, 7);
  const label = new Date(`${ym}-01T00:00:00Z`).toLocaleString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });
  const leases = all(
    `SELECT * FROM leases WHERE status IN ('active', 'expiring') AND ${scopeSql}`,
    scopeParams
  );
  const created = [];
  leases.forEach((lease) => {
    const exists = get('SELECT id FROM invoices WHERE lease_id = ? AND period_key = ? AND status != ?', [lease.id, ym, 'void']);
    if (exists) return;
    const id = Number(run(
      `INSERT INTO invoices (reference, lease_id, tenant_id, branch_id, period_label, period_key, due_date, amount, balance, currency, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'open', ?)`,
      [ref('IH-INV'), lease.id, lease.tenant_id, lease.branch_id, label, ym, `${ym}-05`, lease.rent_amount, lease.rent_amount, lease.currency, nowIso()]
    ).lastInsertRowid);
    created.push(id);
    const tenant = get('SELECT user_id FROM tenants WHERE id = ?', [lease.tenant_id]);
    if (tenant?.user_id) {
      notify(tenant.user_id, 'Rent invoice', `${label} rent of ${lease.currency} ${lease.rent_amount} is ready.`, 'payment', '#/payments');
    }
  });
  audit(user.id, 'invoice.generate', 'invoice', null, `Generated ${created.length} invoice${created.length === 1 ? '' : 's'} for ${label}.`);
  return created.length;
}

function acceptOffer({ allocation, actor, startDate, endDate }) {
  if (!allocation || allocation.status !== 'offered') fail(400, 'There is no open offer to accept.');
  const app = loadApplication(allocation.application_id);
  const property = get('SELECT * FROM properties WHERE id = ?', [allocation.property_id]);
  if (!property || !['reserved', 'available'].includes(property.status)) {
    fail(400, 'That home is no longer available to let.');
  }
  const start = startDate || today();
  const end = endDate || addDays(start, 364);
  let tenant = app.user_id ? get('SELECT * FROM tenants WHERE user_id = ?', [app.user_id]) : null;
  if (!tenant) tenant = get('SELECT * FROM tenants WHERE email = ?', [app.email]);
  if (!tenant) {
    const tenantId = Number(run(
      `INSERT INTO tenants (user_id, application_id, branch_id, full_name, email, phone, household_size, status, move_in, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'active', ?, ?)`,
      [app.user_id, app.id, app.branch_id, app.full_name, app.email, app.phone, app.household_size, start, nowIso()]
    ).lastInsertRowid);
    tenant = get('SELECT * FROM tenants WHERE id = ?', [tenantId]);
  } else {
    run(`UPDATE tenants SET status = 'active', application_id = ?, branch_id = ?, move_in = ? WHERE id = ?`,
      [app.id, app.branch_id, start, tenant.id]);
  }
  if (app.user_id) {
    const account = get('SELECT role FROM users WHERE id = ?', [app.user_id]);
    if (account && account.role === 'applicant') {
      run(`UPDATE users SET role = 'tenant', branch_id = ?, country_id = ? WHERE id = ?`,
        [app.branch_id, app.country_id, app.user_id]);
    }
  }
  const leaseId = Number(run(
    `INSERT INTO leases (reference, tenant_id, property_id, branch_id, start_date, end_date, rent_amount, currency, deposit_amount, frequency, status, terms, signed_at, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?, ?)`,
    [ref('IH-LSE'), tenant.id, property.id, property.branch_id, start, end, property.rent_amount, property.currency,
      property.deposit_amount || 0, property.frequency || 'monthly',
      'Created when the household accepted the offer. Rent is due on the 5th. The monthly amount may be paid in parts where the agreement allows.',
      nowIso(), nowIso()]
  ).lastInsertRowid);
  run(`INSERT INTO deposits (lease_id, amount, currency, status, received_at, note) VALUES (?, ?, ?, 'due', ?, ?)`,
    [leaseId, property.deposit_amount || 0, property.currency, start, 'Deposit due on move-in. It is not treated as rent.']);
  run(`UPDATE properties SET status = 'occupied', listing_status = 'unpublished', updated_at = ? WHERE id = ?`, [nowIso(), property.id]);
  run(`UPDATE allocations SET status = 'completed', responded_at = ? WHERE id = ?`, [nowIso(), allocation.id]);
  run(`UPDATE applications SET status = 'allocated', updated_at = ? WHERE id = ?`, [nowIso(), app.id]);
  const ym = start.slice(0, 7);
  const label = new Date(`${ym}-01T00:00:00Z`).toLocaleString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });
  run(
    `INSERT INTO invoices (reference, lease_id, tenant_id, branch_id, period_label, period_key, due_date, amount, balance, currency, status, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'open', ?)`,
    [ref('IH-INV'), leaseId, tenant.id, property.branch_id, label, ym, `${ym}-05`, property.rent_amount, property.rent_amount, property.currency, nowIso()]
  );
  audit(actor.id, 'allocation.accept', 'application', app.id, `${app.full_name} accepted ${property.title}. Lease ${start} to ${end}.`, app.country_id);
  if (app.user_id) notify(app.user_id, 'You have the keys', `${property.title} is now your home. The agreement and first invoice are in your workspace.`, 'tenancy', '#/tenancy');
  notify(allocation.officer_id, 'Offer accepted', `${app.full_name} accepted ${property.title}.`, 'application', `#/applications/${app.id}`);
  return { leaseId, tenantId: tenant.id };
}

function declineOffer({ allocation, actor, reason }) {
  if (!allocation || allocation.status !== 'offered') fail(400, 'There is no open offer to decline.');
  const app = loadApplication(allocation.application_id);
  run(`UPDATE allocations SET status = 'declined', responded_at = ?, notes = ? WHERE id = ?`, [nowIso(), reason || allocation.notes, allocation.id]);
  run(`UPDATE properties SET status = 'available', updated_at = ? WHERE id = ? AND status = 'reserved'`, [nowIso(), allocation.property_id]);
  run(`UPDATE applications SET status = 'approved', updated_at = ? WHERE id = ?`, [nowIso(), app.id]);
  audit(actor.id, 'allocation.decline', 'application', app.id, reason || 'Offer declined. The home is available again.', app.country_id);
  notify(allocation.officer_id, 'Offer declined', `${app.full_name} declined the offer.`, 'application', `#/applications/${app.id}`);
}

function sumByCurrency(rows) {
  const map = {};
  rows.forEach((row) => {
    const currency = row.currency;
    if (!map[currency]) map[currency] = { currency, billed: 0, collected: 0, arrears: 0, outstanding: 0, expenses: 0, noi: 0 };
    if (row.kind === 'billed') map[currency].billed = round2(row.amount || 0);
    if (row.kind === 'collected') map[currency].collected = round2(row.amount || 0);
    if (row.kind === 'arrears') map[currency].arrears = round2(row.amount || 0);
    if (row.kind === 'outstanding') map[currency].outstanding = round2(row.amount || 0);
    if (row.kind === 'expenses') map[currency].expenses = round2(row.amount || 0);
  });
  return Object.values(map).map((row) => ({ ...row, noi: round2(row.collected - row.expenses) }));
}

function buildDashboard(user, from, to) {
  const scope = branchScope(user, 'x');
  const portfolio = get(
    `SELECT
       SUM(CASE WHEN status != 'archived' THEN 1 ELSE 0 END) AS total,
       SUM(CASE WHEN status = 'available' THEN 1 ELSE 0 END) AS available,
       SUM(CASE WHEN status = 'occupied' THEN 1 ELSE 0 END) AS occupied,
       SUM(CASE WHEN status = 'reserved' THEN 1 ELSE 0 END) AS reserved,
       SUM(CASE WHEN status = 'maintenance' THEN 1 ELSE 0 END) AS maintenance,
       SUM(CASE WHEN verification_status = 'pending' THEN 1 ELSE 0 END) AS pending_verification
     FROM properties x WHERE ${scope.sql}`,
    scope.params
  );
  const fromKey = from.slice(0, 7);
  const toKey = to.slice(0, 7);
  const billed = all(
    `SELECT currency, SUM(amount) AS amount, 'billed' AS kind FROM invoices x
     WHERE status != 'void' AND period_key >= ? AND period_key <= ? AND ${scope.sql} GROUP BY currency`,
    [fromKey, toKey, ...scope.params]
  );
  const collected = all(
    `SELECT x.currency, SUM(x.amount) AS amount, 'collected' AS kind
     FROM payments x JOIN invoices i ON i.id = x.invoice_id
     WHERE substr(x.paid_at, 1, 10) >= ? AND substr(x.paid_at, 1, 10) <= ?
       AND x.method != 'adjustment'
       AND ${scope.sql.replaceAll('x.branch_id', 'i.branch_id')}
     GROUP BY x.currency`,
    [from, to, ...scope.params]
  );
  const arrears = all(
    `SELECT currency, SUM(balance) AS amount, 'arrears' AS kind FROM invoices x
     WHERE status IN ('open', 'partial') AND due_date < ? AND ${scope.sql} GROUP BY currency`,
    [today(), ...scope.params]
  );
  const outstanding = all(
    `SELECT currency, SUM(balance) AS amount, 'outstanding' AS kind FROM invoices x
     WHERE status IN ('open', 'partial') AND ${scope.sql} GROUP BY currency`,
    scope.params
  );
  const expenses = all(
    `SELECT currency, SUM(amount) AS amount, 'expenses' AS kind FROM expenses x
     WHERE status = 'approved' AND incurred_on >= ? AND incurred_on <= ? AND ${scope.sql} GROUP BY currency`,
    [from, to, ...scope.params]
  );
  const money = sumByCurrency([...billed, ...collected, ...arrears, ...outstanding, ...expenses]);
  const reporting = setting('reporting_currency', 'GBP');
  const consolidated = { currency: reporting, collected: 0, expenses: 0, arrears: 0, noi: 0, asOf: null, source: null, incomplete: false };
  money.forEach((row) => {
    ['collected', 'expenses', 'arrears'].forEach((key) => {
      const converted = convert(row[key], row.currency, reporting);
      if (!converted) consolidated.incomplete = true;
      else {
        consolidated[key] = round2(consolidated[key] + converted.amount);
        consolidated.asOf = converted.asOf;
        consolidated.source = converted.source;
      }
    });
  });
  consolidated.noi = round2(consolidated.collected - consolidated.expenses);

  const months = [];
  const cursor = new Date(`${toKey}-01T00:00:00Z`);
  for (let i = 5; i >= 0; i -= 1) {
    const d = new Date(Date.UTC(cursor.getUTCFullYear(), cursor.getUTCMonth() - i, 1));
    months.push(d.toISOString().slice(0, 7));
  }
  const series = all(
    `SELECT period_key AS period, currency, SUM(amount) AS billed
     FROM invoices x WHERE status != 'void' AND period_key IN (${months.map(() => '?').join(',')}) AND ${scope.sql}
     GROUP BY period_key, currency`,
    [...months, ...scope.params]
  );
  const collectedSeries = all(
    `SELECT substr(x.paid_at, 1, 7) AS period, x.currency, SUM(x.amount) AS collected
     FROM payments x JOIN invoices i ON i.id = x.invoice_id
     WHERE substr(x.paid_at, 1, 7) IN (${months.map(() => '?').join(',')})
       AND x.method != 'adjustment'
       AND ${scope.sql.replaceAll('x.branch_id', 'i.branch_id')}
     GROUP BY substr(x.paid_at, 1, 7), x.currency`,
    [...months, ...scope.params]
  );

  const applicationsByStatus = all(
    `SELECT status, COUNT(*) AS count FROM applications x WHERE ${scope.sql} GROUP BY status`,
    scope.params
  );
  const applicationsByCategory = all(
    `SELECT category, COUNT(*) AS count FROM applications x WHERE ${scope.sql} GROUP BY category`,
    scope.params
  );
  const occupancyByCity = all(
    `SELECT city, SUM(CASE WHEN status = 'occupied' THEN 1 ELSE 0 END) AS occupied,
            SUM(CASE WHEN status != 'archived' THEN 1 ELSE 0 END) AS total
     FROM properties x WHERE ${scope.sql} GROUP BY city ORDER BY total DESC`,
    scope.params
  );
  const recentApplications = all(
    `SELECT id, reference, full_name, category, status, urgency, created_at, currency, budget
     FROM applications x WHERE ${scope.sql} ORDER BY id DESC LIMIT 6`,
    scope.params
  ).map(camel);
  const recentPayments = all(
    `SELECT x.id, x.reference, x.amount, x.currency, x.method, x.paid_at, t.full_name AS tenant_name, i.period_label
     FROM payments x
     JOIN invoices i ON i.id = x.invoice_id
     JOIN tenants t ON t.id = x.tenant_id
     WHERE ${scope.sql.replaceAll('x.branch_id', 'i.branch_id')}
     ORDER BY x.id DESC LIMIT 6`,
    scope.params
  ).map(camel);
  const expiringLeases = all(
    `SELECT l.id, l.reference, l.end_date, l.rent_amount, l.currency, l.status, t.full_name, p.title, p.city
     FROM leases l
     JOIN tenants t ON t.id = l.tenant_id
     JOIN properties p ON p.id = l.property_id
     WHERE l.status IN ('active', 'expiring') AND l.end_date <= ? AND ${scope.sql.replaceAll('x.branch_id', 'l.branch_id')}
     ORDER BY l.end_date LIMIT 6`,
    [addDays(today(), 45), ...scope.params]
  ).map(camel);
  const maintenanceOpen = all(
    `SELECT id, reference, title, category, priority, status, created_at
     FROM maintenance_requests x
     WHERE status NOT IN ('completed', 'confirmed') AND ${scope.sql}
     ORDER BY CASE priority WHEN 'urgent' THEN 0 WHEN 'high' THEN 1 WHEN 'medium' THEN 2 ELSE 3 END, id DESC LIMIT 6`,
    scope.params
  ).map(camel);
  const activity = all(
    `SELECT a.action, a.detail, a.created_at, u.full_name AS actor_name
     FROM audit_logs a LEFT JOIN users u ON u.id = a.actor_id
     WHERE ${user.role === 'super_admin' || user.role === 'managing_director' ? '1=1' : 'a.country_id IS NULL OR a.country_id = ? OR a.actor_id = ?'}
     ORDER BY a.id DESC LIMIT 8`,
    user.role === 'super_admin' || user.role === 'managing_director' ? [] : [user.country_id, user.id]
  ).map(camel);

  const waiting = get(
    `SELECT COUNT(*) AS count FROM applications x WHERE status = 'submitted' AND created_at <= ? AND ${scope.sql}`,
    [`${addDays(today(), -2)}T00:00:00.000Z`, ...scope.params]
  );
  const followUps = get(
    `SELECT COUNT(*) AS count FROM displacement_cases x
     WHERE stage NOT IN ('closed', 'permanent') AND next_follow_up IS NOT NULL AND next_follow_up <= ? AND ${scope.sql}`,
    [addDays(today(), 3), ...scope.params]
  );
  const pendingExpenses = get(
    `SELECT COUNT(*) AS count FROM expenses x WHERE status = 'pending' AND ${scope.sql}`,
    scope.params
  );
  const hardship = get(
    `SELECT COUNT(*) AS count FROM hardship_arrangements h
     JOIN leases l ON l.id = h.lease_id
     WHERE h.status = 'pending' AND ${scope.sql.replaceAll('x.branch_id', 'l.branch_id')}`,
    scope.params
  );
  const emergency = get(
    `SELECT COUNT(*) AS count FROM applications x
     WHERE urgency = 'emergency' AND status NOT IN ('declined', 'withdrawn', 'allocated') AND ${scope.sql}`,
    scope.params
  );

  const total = Number(portfolio?.total || 0);
  const occupied = Number(portfolio?.occupied || 0);
  return {
    from,
    to,
    portfolio: {
      ...camel(portfolio || {}),
      occupancyRate: total ? Math.round((occupied / total) * 100) : 0
    },
    money,
    consolidated,
    months,
    series: series.map(camel),
    collectedSeries: collectedSeries.map(camel),
    applicationsByStatus: applicationsByStatus.map(camel),
    applicationsByCategory: applicationsByCategory.map(camel),
    occupancyByCity: occupancyByCity.map(camel),
    recentApplications,
    recentPayments,
    expiringLeases,
    maintenanceOpen,
    activity,
    alerts: {
      waitingApplications: waiting?.count || 0,
      followUps: followUps?.count || 0,
      pendingExpenses: pendingExpenses?.count || 0,
      pendingHardship: hardship?.count || 0,
      pendingVerification: portfolio?.pending_verification || 0,
      emergencyOpen: emergency?.count || 0
    }
  };
}

function canAccessBranch(user, branchId) {
  const branch = get('SELECT * FROM branches WHERE id = ?', [branchId]);
  if (!branch) return false;
  if (user.role === 'super_admin' || user.role === 'managing_director') return true;
  if (user.role === 'country_manager') return branch.country_id === user.country_id;
  return branch.id === user.branch_id;
}

module.exports = {
  shapeProperty,
  propertyHealth,
  loadApplication,
  presentApplication,
  matchApplication,
  assertTransition,
  recordPayment,
  generateInvoices,
  acceptOffer,
  declineOffer,
  buildDashboard,
  canAccessBranch
};
