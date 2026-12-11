const { all, get, run } = require('./db');
const {
  asyncRoute, fail, requirePerm, text, num, oneOf, emailOf, branchScope, camel,
  nowIso, ref, audit, notifyRole, countryOfBranch
} = require('./lib');
const { dispatchMultiChannelAlert } = require('./integrations');

const TYPES = ['move_in', 'ride', 'shuttle', 'viewing', 'logistics'];
const STATUSES = ['quote_requested', 'quoted', 'assigned', 'in_transit', 'delivered', 'cancelled'];
const FLEETS = ['company', 'subcontractor'];
const CHARGES = ['tenant', 'programme', 'customer'];

function addEvent(jobId, status, location, note, actorName) {
  run(
    'INSERT INTO transport_events (job_id, status, location, note, actor_name, created_at) VALUES (?, ?, ?, ?, ?, ?)',
    [jobId, status, location || null, note, actorName || 'System Administrator', nowIso()]
  );
}

function createTransportJob(input) {
  const id = Number(run(
    `INSERT INTO transport_jobs (
      reference, type, status, branch_id, property_id, requester_name, requester_email, requester_phone, user_id,
      pickup, dropoff, details, window_text, urgency, fleet, currency, charge_to, created_at, updated_at
    ) VALUES (?, ?, 'quote_requested', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [ref('MRL-TRN'), input.type, input.branchId || null, input.propertyId || null, input.name, input.email, input.phone || null,
      input.userId || null, input.pickup || null, input.dropoff || null, input.details || null, input.windowText || null,
      input.urgency || 'medium', input.fleet || null, input.currency || null, input.chargeTo || null, nowIso(), nowIso()]
  ).lastInsertRowid);
  addEvent(id, 'quote_requested', input.pickup || 'Dispatch Desk', `Request logged for ${input.pickup || 'origin'} → ${input.dropoff || 'destination'}.`, input.name || 'Client');
  notifyRole('super_admin', null, 'Expedited transport request', `${input.name || 'Client'} requested ${String(input.type || 'logistics').replace('_', ' ')}: ${input.pickup || ''} → ${input.dropoff || ''}`, 'transport', `#/transport/${id}`);
  notifyRole('dispatch_officer', null, 'Transport request', `${input.name || 'Someone'} asked for ${String(input.type || 'transport').replace('_', ' ')}.`, 'transport', `#/transport/${id}`);
  const created = get('SELECT * FROM transport_jobs WHERE id = ?', [id]);
  const summaryText = `Reference: ${created.reference}\nClient: ${input.name || 'Client'} (${input.email || ''}${input.phone ? `, ${input.phone}` : ''})\nRoute: ${input.pickup || ''} → ${input.dropoff || ''}\nWindow: ${input.windowText || 'As requested'} | Urgency: ${input.urgency || 'medium'}\nDetails:\n${input.details || ''}`;
  // Also mirror a copy into Admin Dashboard → Enquiries, Emails & Messages so every submitted form appears in the unified inbox
  const adminUser = get("SELECT id FROM users WHERE status = 'active' AND role = 'super_admin' ORDER BY id LIMIT 1");
  run(
    `INSERT INTO enquiries (kind, name, email, phone, subject, message, property_id, branch_id, status, assignee_id, needs_transport, recipient_type, created_at)
     VALUES ('contact', ?, ?, ?, ?, ?, ?, ?, 'open', ?, 1, 'organization', ?)`,
    [input.name || 'Client', input.email || null, input.phone || null,
      `Expedited Freight Request (${created.reference})`, summaryText, input.propertyId || null,
      input.branchId || null, adminUser?.id || null, nowIso()]
  );
  const alertPromise = dispatchMultiChannelAlert({
    subject: `New Expedited Freight Request (${created.reference})`,
    textBody: summaryText,
    clientEmail: input.email,
    clientName: input.name,
    clientConfirmBody: `Your expedited transportation request (${created.reference}) for ${input.pickup || 'origin'} → ${input.dropoff || 'destination'} has been received by our dispatch desk.`
  });
  return { ...created, _alertPromise: alertPromise };
}

function loadJob(id) {
  const row = get(
    `SELECT j.*, b.name AS branch_name, p.title AS property_title
     FROM transport_jobs j
     LEFT JOIN branches b ON b.id = j.branch_id
     LEFT JOIN properties p ON p.id = j.property_id
     WHERE j.id = ?`,
    [id]
  );
  if (!row) fail(404, 'That transport job was not found.');
  const invoices = all('SELECT * FROM transport_invoices WHERE job_id = ? ORDER BY id', [id]).map(camel);
  const events = all('SELECT * FROM transport_events WHERE job_id = ? ORDER BY id DESC', [id]).map(camel);
  return { ...camel(row), invoices, events };
}

function mountTransport(app) {
  app.get('/api/transport', requirePerm('transport.read'), asyncRoute((req, res) => {
    const scope = branchScope(req.user, 'j');
    const where = [scope.sql];
    const params = [...scope.params];
    if (req.query.status) { where.push('j.status = ?'); params.push(oneOf(req.query.status, STATUSES, 'status')); }
    if (req.query.type) { where.push('j.type = ?'); params.push(oneOf(req.query.type, TYPES, 'type')); }
    if (req.query.q) {
      where.push('(j.reference LIKE ? OR j.requester_name LIKE ? OR j.pickup LIKE ? OR j.dropoff LIKE ?)');
      const q = `%${String(req.query.q).slice(0, 80)}%`;
      params.push(q, q, q, q);
    }
    const rows = all(
      `SELECT j.*, b.name AS branch_name FROM transport_jobs j
       LEFT JOIN branches b ON b.id = j.branch_id
       WHERE ${where.join(' AND ')} ORDER BY j.id DESC LIMIT 80`,
      params
    ).map(camel);
    res.json({ data: rows });
  }));

  app.post('/api/transport', requirePerm('transport.write'), asyncRoute((req, res) => {
    const whitestown = get("SELECT id FROM branches WHERE name = 'Whitestown' LIMIT 1");
    const branchId = num(req.body.branchId, { integer: true, min: 1, label: 'Branch' }) || whitestown?.id || get('SELECT id FROM branches ORDER BY id LIMIT 1').id;
    const branch = countryOfBranch(branchId);
    const job = createTransportJob({
      type: oneOf(req.body.type || 'logistics', TYPES, 'type'),
      branchId,
      name: text(req.body.name, 120, { required: true, label: 'Client name' }),
      email: emailOf(req.body.email, { required: false }) || 'manrealestate@manrealestateandlogisticsllc.com',
      phone: text(req.body.phone, 40),
      pickup: text(req.body.pickup, 180, { required: true, label: 'Pickup' }),
      dropoff: text(req.body.dropoff, 180, { required: true, label: 'Delivery destination' }),
      details: text(req.body.details, 1000, { required: true, label: 'Details' }),
      windowText: text(req.body.window, 160) || 'As requested',
      urgency: oneOf(req.body.urgency || 'high', ['low', 'medium', 'high', 'emergency'], 'urgency'),
      currency: branch?.currency || 'USD',
      chargeTo: oneOf(req.body.chargeTo || 'customer', CHARGES, 'charge')
    });
    audit(req.user.id, 'transport.create', 'transport_job', job.id, `${job.reference} logged by admin.`);
    res.status(201).json(loadJob(job.id));
  }));

  app.get('/api/transport/:id', requirePerm('transport.read'), asyncRoute((req, res) => {
    const job = loadJob(req.params.id);
    if (job.branchId) {
      const scope = branchScope(req.user, 'j');
      const allowed = get(`SELECT id FROM transport_jobs j WHERE j.id = ? AND ${scope.sql}`, [job.id, ...scope.params]);
      if (!allowed) fail(403, 'That job sits outside your branch.');
    }
    res.json(job);
  }));

  app.post('/api/public/transport-quotes', asyncRoute(async (req, res) => {
    const name = text(req.body.name, 120, { required: true, label: 'Name' });
    const email = emailOf(req.body.email);
    const whitestown = get("SELECT id FROM branches WHERE name = 'Whitestown' LIMIT 1");
    const branchId = num(req.body.branchId, { integer: true, min: 1, label: 'Branch' })
      || whitestown?.id
      || get('SELECT id FROM branches ORDER BY id LIMIT 1').id;
    const branch = countryOfBranch(branchId);
    const companyName = text(req.body.company, 120);
    const options = Array.isArray(req.body.serviceOptions)
      ? req.body.serviceOptions.map((s) => text(s, 60)).filter(Boolean)
      : [];
    const baseDetails = text(req.body.details, 1000, { required: true, label: 'Freight or logistics details' });
    const enrichedDetails = [
      companyName ? `Company: ${companyName}` : '',
      options.length ? `Options: ${options.join(', ')}` : '',
      baseDetails
    ].filter(Boolean).join('\n');
    const job = createTransportJob({
      type: 'logistics',
      branchId,
      name,
      email,
      phone: text(req.body.phone, 40),
      userId: req.user?.id || null,
      pickup: text(req.body.pickup, 180, { required: true, label: 'Pickup location' }),
      dropoff: text(req.body.dropoff, 180, { required: true, label: 'Delivery destination' }),
      details: enrichedDetails,
      windowText: text(req.body.window, 160, { required: true, label: 'Delivery window' }),
      urgency: oneOf(req.body.urgency || 'high', ['low', 'medium', 'high', 'emergency'], 'urgency'),
      currency: branch?.currency || 'USD',
      chargeTo: 'customer'
    });
    if (job._alertPromise) await job._alertPromise;
    res.status(201).json({
      reference: job.reference,
      message: 'Your expedited transportation request has been received. Manrealestate and Logistics LLC dispatch will contact you shortly. For immediate dispatch call +1 (484) 406-5788.'
    });
  }));

  app.post('/api/transport/:id/quote', requirePerm('transport.write'), asyncRoute((req, res) => {
    const job = get('SELECT * FROM transport_jobs WHERE id = ?', [req.params.id]);
    if (!job) fail(404, 'That transport job was not found.');
    if (!['quote_requested', 'quoted'].includes(job.status)) fail(400, 'This job is no longer waiting for a quote.');
    const amount = num(req.body.amount, { required: true, min: 0, label: 'Quote' });
    const chargeTo = oneOf(req.body.chargeTo || job.charge_to || 'customer', CHARGES, 'charge');
    run(`UPDATE transport_jobs SET quoted_amount = ?, charge_to = ?, status = 'quoted', updated_at = ? WHERE id = ?`,
      [amount, chargeTo, nowIso(), job.id]);
    addEvent(job.id, 'quoted', 'Dispatch Desk', `Quoted at ${amount} ${job.currency || 'USD'} (${chargeTo}).`, req.user.full_name);
    audit(req.user.id, 'transport.quote', 'transport_job', job.id, `${job.reference} quoted at ${amount} ${job.currency}. Entered by dispatch, not from a rate card.`);
    res.json(loadJob(job.id));
  }));

  app.post('/api/transport/:id/assign', requirePerm('transport.assign'), asyncRoute((req, res) => {
    const job = get('SELECT * FROM transport_jobs WHERE id = ?', [req.params.id]);
    if (!job) fail(404, 'That transport job was not found.');
    if (!['quoted', 'assigned'].includes(job.status)) fail(400, 'Quote the job before assigning a driver.');
    const fleet = oneOf(req.body.fleet, FLEETS, 'fleet');
    const driver = text(req.body.driver, 120, { required: true, label: 'Driver' });
    const vehicle = text(req.body.vehicle, 120, { required: true, label: 'Vehicle' });
    const provider = text(req.body.provider, 120);
    const when = text(req.body.scheduledFor, 40, { required: true, label: 'When' });
    run(
      `UPDATE transport_jobs SET fleet = ?, driver_name = ?, vehicle = ?, provider = ?, scheduled_for = ?, assignee_id = ?, status = 'assigned', updated_at = ? WHERE id = ?`,
      [fleet, driver, vehicle, provider || (fleet === 'company' ? 'Manrealestate and Logistics LLC' : null), when, req.user.id, nowIso(), job.id]
    );
    addEvent(job.id, 'assigned', job.pickup || 'Dispatch Yard', `Assigned ${driver} (${vehicle}) · Scheduled ${when}.`, req.user.full_name);
    audit(req.user.id, 'transport.assign', 'transport_job', job.id, `${job.reference} assigned to ${driver}, ${vehicle}. Route planned by the dispatcher.`);
    res.json(loadJob(job.id));
  }));

  app.post('/api/transport/:id/events', requirePerm('transport.write'), asyncRoute((req, res) => {
    const job = get('SELECT * FROM transport_jobs WHERE id = ?', [req.params.id]);
    if (!job) fail(404, 'That transport job was not found.');
    const location = text(req.body.location, 160, { required: true, label: 'Checkpoint location' });
    const note = text(req.body.note, 500, { required: true, label: 'Tracking update note' });
    addEvent(job.id, job.status, location, note, req.user.full_name);
    run('UPDATE transport_jobs SET updated_at = ? WHERE id = ?', [nowIso(), job.id]);
    audit(req.user.id, 'transport.checkpoint', 'transport_job', job.id, `${job.reference} checkpoint at ${location}: ${note}`);
    res.status(201).json(loadJob(job.id));
  }));

  app.post('/api/transport/:id/status', requirePerm('transport.write'), asyncRoute((req, res) => {
    const job = get('SELECT * FROM transport_jobs WHERE id = ?', [req.params.id]);
    if (!job) fail(404, 'That transport job was not found.');
    const next = oneOf(req.body.status, ['in_transit', 'delivered', 'cancelled'], 'status');
    const allowed = { in_transit: ['assigned'], delivered: ['in_transit'], cancelled: ['quote_requested', 'quoted', 'assigned', 'in_transit'] };
    if (!allowed[next].includes(job.status)) fail(400, `This job is ${job.status.replaceAll('_', ' ')} and cannot move to ${next.replaceAll('_', ' ')}.`);
    const proof = text(req.body.proof, 500);
    if (next === 'delivered' && !proof) fail(400, 'Add a short proof of delivery note.');
    run(`UPDATE transport_jobs SET status = ?, proof = COALESCE(?, proof), updated_at = ? WHERE id = ?`, [next, proof || null, nowIso(), job.id]);
    addEvent(
      job.id,
      next,
      next === 'delivered' ? (job.dropoff || 'Destination') : (job.pickup || 'En Route'),
      next === 'delivered' ? `Delivered · ${proof}` : (next === 'in_transit' ? 'Driver departed and cargo is now in transit.' : 'Job cancelled by dispatch.'),
      req.user.full_name
    );
    if (next === 'delivered' && job.quoted_amount != null) {
      const charge = job.charge_to || 'customer';
      run(
        `INSERT INTO transport_invoices (job_id, reference, amount, currency, charge_to, status, note, created_at)
         VALUES (?, ?, ?, ?, ?, 'open', ?, ?)`,
        [job.id, ref('IH-TINV'), job.quoted_amount, job.currency || 'USD', charge,
          charge === 'programme' ? 'Covered by a programme. Kept off the rent ledger.' : 'Separate from rent invoices.',
          nowIso()]
      );
    }
    audit(req.user.id, 'transport.status', 'transport_job', job.id, `${job.reference} marked ${next.replaceAll('_', ' ')}.`);
    res.json(loadJob(job.id));
  }));
}

module.exports = { mountTransport, createTransportJob };
