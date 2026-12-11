const fs = require('fs');
const path = require('path');
const bcrypt = require('bcryptjs');
const { DatabaseSync } = require('node:sqlite');

const isVercel = Boolean(process.env.VERCEL);
const dataDir = isVercel ? path.join('/tmp', 'mrl-data') : path.join(__dirname, '..', 'data');
fs.mkdirSync(dataDir, { recursive: true });
const dbPath = path.join(dataDir, 'ihpms.db');
const db = new DatabaseSync(dbPath);
db.exec('PRAGMA foreign_keys = ON');

function all(sql, params = []) {
  return db.prepare(sql).all(...params);
}
function get(sql, params = []) {
  return db.prepare(sql).get(...params);
}
function run(sql, params = []) {
  return db.prepare(sql).run(...params);
}

const SCHEMA = `
CREATE TABLE IF NOT EXISTS countries (
  id INTEGER PRIMARY KEY,
  code TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  currency TEXT NOT NULL,
  locale TEXT NOT NULL,
  timezone TEXT NOT NULL,
  payment_methods TEXT NOT NULL,
  languages TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS branches (
  id INTEGER PRIMARY KEY,
  country_id INTEGER NOT NULL REFERENCES countries(id),
  name TEXT NOT NULL,
  city TEXT NOT NULL,
  address TEXT,
  phone TEXT,
  email TEXT
);
CREATE TABLE IF NOT EXISTS exchange_rates (
  id INTEGER PRIMARY KEY,
  from_ccy TEXT NOT NULL,
  to_ccy TEXT NOT NULL,
  rate REAL NOT NULL,
  as_of TEXT NOT NULL,
  source TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY,
  email TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  full_name TEXT NOT NULL,
  phone TEXT,
  role TEXT NOT NULL,
  branch_id INTEGER REFERENCES branches(id),
  country_id INTEGER REFERENCES countries(id),
  status TEXT NOT NULL DEFAULT 'active',
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS owners (
  id INTEGER PRIMARY KEY,
  user_id INTEGER UNIQUE REFERENCES users(id),
  organisation TEXT,
  id_type TEXT,
  id_ref TEXT,
  branch_id INTEGER REFERENCES branches(id),
  fee_percent REAL NOT NULL DEFAULT 8,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS partners (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  kind TEXT NOT NULL,
  country_id INTEGER REFERENCES countries(id),
  branch_id INTEGER REFERENCES branches(id)
);
CREATE TABLE IF NOT EXISTS properties (
  id INTEGER PRIMARY KEY,
  code TEXT UNIQUE NOT NULL,
  branch_id INTEGER NOT NULL REFERENCES branches(id),
  owner_id INTEGER REFERENCES owners(id),
  partner_id INTEGER REFERENCES partners(id),
  title TEXT NOT NULL,
  type TEXT NOT NULL,
  programme TEXT NOT NULL DEFAULT 'commercial',
  description TEXT,
  address TEXT,
  city TEXT NOT NULL,
  region TEXT,
  bedrooms INTEGER NOT NULL,
  bathrooms INTEGER NOT NULL,
  size_sqm INTEGER,
  rent_amount REAL NOT NULL,
  currency TEXT NOT NULL,
  deposit_amount REAL,
  frequency TEXT NOT NULL DEFAULT 'monthly',
  tenure TEXT NOT NULL DEFAULT 'rental',
  status TEXT NOT NULL DEFAULT 'available',
  listing_status TEXT NOT NULL DEFAULT 'unpublished',
  verification_status TEXT NOT NULL DEFAULT 'verified',
  accessibility TEXT NOT NULL DEFAULT '[]',
  accessibility_verified_by TEXT,
  accessibility_verified_at TEXT,
  amenities TEXT NOT NULL DEFAULT '[]',
  cover_image TEXT,
  lat REAL,
  lng REAL,
  valuation REAL,
  acquired_on TEXT,
  featured INTEGER NOT NULL DEFAULT 0,
  modification_note TEXT,
  modification_estimate REAL,
  modification_noted_on TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS property_images (
  id INTEGER PRIMARY KEY,
  property_id INTEGER NOT NULL REFERENCES properties(id),
  url TEXT NOT NULL,
  caption TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS applications (
  id INTEGER PRIMARY KEY,
  reference TEXT UNIQUE NOT NULL,
  user_id INTEGER REFERENCES users(id),
  branch_id INTEGER NOT NULL REFERENCES branches(id),
  full_name TEXT NOT NULL,
  email TEXT NOT NULL,
  phone TEXT,
  id_type TEXT,
  id_ref TEXT,
  category TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'submitted',
  household_size INTEGER NOT NULL,
  adults INTEGER,
  children INTEGER,
  income_monthly REAL,
  currency TEXT NOT NULL,
  employment TEXT,
  current_housing TEXT,
  preferred_city TEXT,
  preferred_type TEXT,
  bedrooms_needed INTEGER,
  budget REAL,
  needs_transport INTEGER NOT NULL DEFAULT 0,
  commute_note TEXT,
  urgency TEXT NOT NULL DEFAULT 'medium',
  accessibility_needs TEXT,
  narrative TEXT,
  decision_reason TEXT,
  assigned_officer_id INTEGER REFERENCES users(id),
  decided_by INTEGER REFERENCES users(id),
  decided_at TEXT,
  property_interest_id INTEGER REFERENCES properties(id),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS household_members (
  id INTEGER PRIMARY KEY,
  application_id INTEGER NOT NULL REFERENCES applications(id),
  relationship TEXT NOT NULL,
  age_band TEXT NOT NULL,
  notes_restricted TEXT
);
CREATE TABLE IF NOT EXISTS application_messages (
  id INTEGER PRIMARY KEY,
  application_id INTEGER NOT NULL REFERENCES applications(id),
  author_id INTEGER REFERENCES users(id),
  author_name TEXT NOT NULL,
  author_role TEXT,
  body TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS assessments (
  id INTEGER PRIMARY KEY,
  application_id INTEGER NOT NULL REFERENCES applications(id),
  officer_id INTEGER NOT NULL REFERENCES users(id),
  affordability TEXT NOT NULL,
  suitability TEXT NOT NULL,
  summary TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS displacement_cases (
  id INTEGER PRIMARY KEY,
  reference TEXT UNIQUE NOT NULL,
  application_id INTEGER REFERENCES applications(id),
  branch_id INTEGER NOT NULL,
  officer_id INTEGER REFERENCES users(id),
  reason TEXT,
  previous_location TEXT,
  current_situation TEXT,
  immediate_needs TEXT,
  stage TEXT NOT NULL,
  next_follow_up TEXT,
  notes TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS allocations (
  id INTEGER PRIMARY KEY,
  application_id INTEGER NOT NULL REFERENCES applications(id),
  property_id INTEGER NOT NULL REFERENCES properties(id),
  officer_id INTEGER NOT NULL REFERENCES users(id),
  status TEXT NOT NULL,
  notes TEXT,
  offered_at TEXT NOT NULL,
  responded_at TEXT
);
CREATE TABLE IF NOT EXISTS tenants (
  id INTEGER PRIMARY KEY,
  user_id INTEGER UNIQUE REFERENCES users(id),
  application_id INTEGER REFERENCES applications(id),
  branch_id INTEGER NOT NULL,
  full_name TEXT NOT NULL,
  email TEXT,
  phone TEXT,
  household_size INTEGER,
  emergency_name TEXT,
  emergency_phone TEXT,
  status TEXT NOT NULL DEFAULT 'active',
  move_in TEXT,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS leases (
  id INTEGER PRIMARY KEY,
  reference TEXT UNIQUE NOT NULL,
  tenant_id INTEGER NOT NULL REFERENCES tenants(id),
  property_id INTEGER NOT NULL REFERENCES properties(id),
  branch_id INTEGER NOT NULL,
  start_date TEXT NOT NULL,
  end_date TEXT NOT NULL,
  rent_amount REAL NOT NULL,
  currency TEXT NOT NULL,
  deposit_amount REAL NOT NULL DEFAULT 0,
  frequency TEXT NOT NULL DEFAULT 'monthly',
  status TEXT NOT NULL DEFAULT 'active',
  terms TEXT,
  signed_at TEXT,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS invoices (
  id INTEGER PRIMARY KEY,
  reference TEXT UNIQUE NOT NULL,
  lease_id INTEGER NOT NULL REFERENCES leases(id),
  tenant_id INTEGER NOT NULL REFERENCES tenants(id),
  branch_id INTEGER NOT NULL,
  period_label TEXT NOT NULL,
  period_key TEXT NOT NULL,
  due_date TEXT NOT NULL,
  amount REAL NOT NULL,
  balance REAL NOT NULL,
  currency TEXT NOT NULL,
  status TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS payments (
  id INTEGER PRIMARY KEY,
  reference TEXT UNIQUE NOT NULL,
  invoice_id INTEGER NOT NULL REFERENCES invoices(id),
  tenant_id INTEGER NOT NULL,
  amount REAL NOT NULL,
  currency TEXT NOT NULL,
  method TEXT NOT NULL,
  provider TEXT NOT NULL,
  status TEXT NOT NULL,
  recorded_by INTEGER REFERENCES users(id),
  note TEXT,
  paid_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS deposits (
  id INTEGER PRIMARY KEY,
  lease_id INTEGER NOT NULL,
  amount REAL NOT NULL,
  currency TEXT NOT NULL,
  status TEXT NOT NULL,
  received_at TEXT,
  note TEXT
);
CREATE TABLE IF NOT EXISTS expenses (
  id INTEGER PRIMARY KEY,
  branch_id INTEGER NOT NULL,
  property_id INTEGER REFERENCES properties(id),
  category TEXT NOT NULL,
  description TEXT NOT NULL,
  amount REAL NOT NULL,
  currency TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  incurred_on TEXT NOT NULL,
  requested_by INTEGER REFERENCES users(id),
  approved_by INTEGER REFERENCES users(id),
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS maintenance_requests (
  id INTEGER PRIMARY KEY,
  reference TEXT UNIQUE NOT NULL,
  property_id INTEGER NOT NULL,
  tenant_id INTEGER REFERENCES tenants(id),
  branch_id INTEGER NOT NULL,
  category TEXT NOT NULL,
  priority TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT,
  status TEXT NOT NULL,
  assignee_id INTEGER REFERENCES users(id),
  scheduled_for TEXT,
  completed_at TEXT,
  cost REAL,
  currency TEXT,
  tenant_confirmed INTEGER NOT NULL DEFAULT 0,
  photo_url TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS inspections (
  id INTEGER PRIMARY KEY,
  property_id INTEGER NOT NULL,
  officer_id INTEGER NOT NULL,
  inspected_on TEXT NOT NULL,
  score INTEGER NOT NULL,
  findings TEXT,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS hardship_arrangements (
  id INTEGER PRIMARY KEY,
  lease_id INTEGER NOT NULL,
  type TEXT NOT NULL,
  status TEXT NOT NULL,
  note TEXT,
  requested_by INTEGER,
  approved_by INTEGER,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS documents (
  id INTEGER PRIMARY KEY,
  entity_type TEXT NOT NULL,
  entity_id INTEGER NOT NULL,
  stored_name TEXT NOT NULL,
  original_name TEXT NOT NULL,
  mime TEXT,
  size INTEGER,
  sensitivity TEXT NOT NULL DEFAULT 'private',
  uploaded_by INTEGER,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS enquiries (
  id INTEGER PRIMARY KEY,
  kind TEXT NOT NULL,
  user_id INTEGER,
  name TEXT,
  email TEXT,
  phone TEXT,
  subject TEXT,
  message TEXT NOT NULL,
  property_id INTEGER,
  branch_id INTEGER,
  status TEXT NOT NULL DEFAULT 'open',
  reply TEXT,
  replied_by INTEGER,
  assignee_id INTEGER,
  callback INTEGER NOT NULL DEFAULT 0,
  whatsapp TEXT,
  needs_transport INTEGER NOT NULL DEFAULT 0,
  auto_reply TEXT,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS property_transit (
  id INTEGER PRIMARY KEY,
  property_id INTEGER NOT NULL REFERENCES properties(id),
  mode TEXT NOT NULL,
  name TEXT NOT NULL,
  distance_m INTEGER,
  note TEXT
);
CREATE TABLE IF NOT EXISTS transport_jobs (
  id INTEGER PRIMARY KEY,
  reference TEXT UNIQUE NOT NULL,
  type TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'quote_requested',
  branch_id INTEGER,
  property_id INTEGER,
  requester_name TEXT,
  requester_email TEXT,
  requester_phone TEXT,
  user_id INTEGER,
  pickup TEXT,
  dropoff TEXT,
  details TEXT,
  window_text TEXT,
  urgency TEXT,
  fleet TEXT,
  provider TEXT,
  driver_name TEXT,
  vehicle TEXT,
  quoted_amount REAL,
  currency TEXT,
  charge_to TEXT,
  proof TEXT,
  scheduled_for TEXT,
  assignee_id INTEGER,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS transport_invoices (
  id INTEGER PRIMARY KEY,
  job_id INTEGER NOT NULL REFERENCES transport_jobs(id),
  reference TEXT UNIQUE NOT NULL,
  amount REAL NOT NULL,
  currency TEXT NOT NULL,
  charge_to TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open',
  note TEXT,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS notifications (
  id INTEGER PRIMARY KEY,
  user_id INTEGER NOT NULL,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  type TEXT NOT NULL,
  href TEXT,
  read INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS audit_logs (
  id INTEGER PRIMARY KEY,
  actor_id INTEGER,
  action TEXT NOT NULL,
  entity TEXT NOT NULL,
  entity_id INTEGER,
  detail TEXT,
  country_id INTEGER,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS consent_records (
  id INTEGER PRIMARY KEY,
  user_id INTEGER,
  email TEXT,
  purpose TEXT NOT NULL,
  granted INTEGER NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_prop_branch ON properties(branch_id, status);
CREATE INDEX IF NOT EXISTS idx_app_branch ON applications(branch_id, status);
CREATE INDEX IF NOT EXISTS idx_inv_status ON invoices(branch_id, status);
CREATE INDEX IF NOT EXISTS idx_notif_user ON notifications(user_id, read);
`;

function seed() {
  const hash = bcrypt.hashSync('Haven2026!', 8);
  const stamp = '2026-12-09T08:00:00.000Z';

  const countryRows = [
    ['GH', 'Ghana', 'GHS', 'en-GH', 'Africa/Accra', '["momo","bank","card","cash"]', '["en"]'],
    ['KE', 'Kenya', 'KES', 'en-KE', 'Africa/Nairobi', '["momo","bank","card","cash"]', '["en"]'],
    ['GB', 'United Kingdom', 'GBP', 'en-GB', 'Europe/London', '["card","bank"]', '["en"]'],
    ['US', 'United States', 'USD', 'en-US', 'America/Indiana/Indianapolis', '["card","bank"]', '["en"]']
  ];
  const countryId = {};
  countryRows.forEach((c) => {
    countryId[c[0]] = Number(run(
      `INSERT INTO countries (code, name, currency, locale, timezone, payment_methods, languages)
       VALUES (?, ?, ?, ?, ?, ?, ?)`, c
    ).lastInsertRowid);
  });

  const branchRows = [
    ['GH', 'Accra Central', 'Accra', '14 Independence Avenue, Accra', '+233 30 000 2100', 'accra@ihpms.demo'],
    ['GH', 'Kumasi', 'Kumasi', '8 Prempeh II Street, Kumasi', '+233 32 000 2100', 'kumasi@ihpms.demo'],
    ['KE', 'Nairobi', 'Nairobi', '42 Ngong Road, Nairobi', '+254 20 000 3100', 'nairobi@ihpms.demo'],
    ['GB', 'London', 'London', '18 Dalston Lane, London E8', '+44 20 7946 0990', 'london@ihpms.demo'],
    ['US', 'Whitestown', 'Whitestown', '5334 Maywood Dr, Whitestown, Indiana 46075', '+1 (484) 406-5788', 'manrealestate@manrealestateandlogisticsllc.com']
  ];
  const branchId = {};
  branchRows.forEach((b) => {
    branchId[b[1]] = Number(run(
      `INSERT INTO branches (country_id, name, city, address, phone, email) VALUES (?, ?, ?, ?, ?, ?)`,
      [countryId[b[0]], b[1], b[2], b[3], b[4], b[5]]
    ).lastInsertRowid);
  });

  [
    ['GHS', 'GBP', 0.055, '2026-12-01', 'IH-PMS reference rate'],
    ['KES', 'GBP', 0.0059, '2026-12-01', 'IH-PMS reference rate'],
    ['GBP', 'GBP', 1, '2026-12-01', 'identity'],
    ['USD', 'USD', 1, '2026-12-01', 'identity'],
    ['GBP', 'USD', 1.27, '2026-12-01', 'IH-PMS reference rate'],
    ['GHS', 'USD', 0.067, '2026-12-01', 'IH-PMS reference rate'],
    ['KES', 'USD', 0.0077, '2026-12-01', 'IH-PMS reference rate'],
    ['GHS', 'GBP', 0.052, '2026-09-01', 'IH-PMS reference rate']
  ].forEach((r) => run(
    `INSERT INTO exchange_rates (from_ccy, to_ccy, rate, as_of, source) VALUES (?, ?, ?, ?, ?)`, r
  ));

  Object.entries({
    org_name: 'Manrealestate and Logistics LLC',
    org_address: '5334 Maywood Dr, Whitestown, Indiana 46075',
    org_phone: '+1 (484) 406-5788',
    org_email: 'manrealestate@manrealestateandlogisticsllc.com',
    org_whatsapp: '+14844065788',
    enquiry_auto_reply: 'Thank you for reaching out to Manrealestate and Logistics LLC. Our team has received your request and will get back to you shortly. Need urgent help? Call or text +1 (484) 406-5788.',
    registration_open: 'false',
    owner_portal: 'false',
    reporting_currency: 'USD',
    management_fee_note: 'Owner statements use the fee agreed on each owner record. The seeded rate is 8%.'
  }).forEach(([k, v]) => run('INSERT INTO settings (key, value) VALUES (?, ?)', [k, v]));

  const users = [
    ['ada@ihpms.demo', 'Adaeze Okonkwo', 'super_admin', '+44 20 7946 0100', null, null],
    ['kwame@ihpms.demo', 'Kwame Mensah', 'managing_director', '+233 20 000 1100', null, null],
    ['ama@ihpms.demo', 'Ama Serwaa', 'country_manager', '+233 24 000 2201', 'Accra Central', 'GH'],
    ['efua@ihpms.demo', 'Efua Boateng', 'property_manager', '+233 24 000 2202', 'Accra Central', 'GH'],
    ['kofi@ihpms.demo', 'Kofi Asante', 'housing_officer', '+233 24 000 2203', 'Accra Central', 'GH'],
    ['yaw@ihpms.demo', 'Yaw Darko', 'finance_officer', '+233 24 000 2204', 'Accra Central', 'GH'],
    ['akua@ihpms.demo', 'Akua Sarpong', 'maintenance_officer', '+233 24 000 2205', 'Accra Central', 'GH'],
    ['adwoa@ihpms.demo', 'Adwoa Frimpong', 'social_support', '+233 24 000 2206', 'Accra Central', 'GH'],
    ['wanjiku@ihpms.demo', 'Wanjiku Kariuki', 'housing_officer', '+254 700 000 331', 'Nairobi', 'KE'],
    ['helen.staff@ihpms.demo', 'Helen Shaw', 'property_manager', '+44 20 7946 0188', 'London', 'GB'],
    ['jordan.hale@ihpms.demo', 'Jordan Hale', 'dispatch_officer', '+1 (484) 406-5788', 'Whitestown', 'US'],
    ['abena.mensah@ihpms.demo', 'Abena Mensah', 'tenant', '+233 24 411 2200', 'Accra Central', 'GH'],
    ['grace.addo@ihpms.demo', 'Grace Addo', 'tenant', '+233 24 411 2288', 'Accra Central', 'GH'],
    ['joseph.owusu@ihpms.demo', 'Joseph Owusu', 'tenant', '+233 24 511 1002', 'Kumasi', 'GH'],
    ['david.kamau@ihpms.demo', 'David Kamau', 'tenant', '+254 711 000 442', 'Nairobi', 'KE'],
    ['amira.hassan@ihpms.demo', 'Amira Hassan', 'tenant', '+44 7700 900128', 'London', 'GB'],
    ['nana.adjei@ihpms.demo', 'Nana Adjei', 'owner', '+233 20 555 0190', 'Accra Central', 'GH'],
    ['priya.shah@ihpms.demo', 'Priya Shah', 'owner', '+254 722 000 190', 'Nairobi', 'KE'],
    ['helen.croft@ihpms.demo', 'Helen Croft', 'owner', '+44 7700 900441', 'London', 'GB'],
    ['fatima.diallo@ihpms.demo', 'Fatima Diallo', 'applicant', '+233 55 010 1940', 'Accra Central', 'GH'],
    ['esi.boateng@ihpms.demo', 'Esi Boateng', 'applicant', '+233 55 010 1944', 'Accra Central', 'GH'],
    ['kojo.asante@ihpms.demo', 'Kojo Asante', 'applicant', '+233 55 010 1950', 'Accra Central', 'GH'],
    ['lydia.nyarko@ihpms.demo', 'Lydia Nyarko', 'applicant', '+233 55 010 1962', 'Accra Central', 'GH'],
    ['ibrahim.sule@ihpms.demo', 'Ibrahim Sule', 'applicant', '+233 55 010 1970', 'Accra Central', 'GH'],
    ['brian.otieno@ihpms.demo', 'Brian Otieno', 'applicant', '+254 701 222 018', 'Nairobi', 'KE'],
    ['sophie.clarke@ihpms.demo', 'Sophie Clarke', 'applicant', '+44 7700 900772', 'London', 'GB']
  ];
  const uid = {};
  users.forEach((u) => {
    uid[u[0]] = Number(run(
      `INSERT INTO users (email, password_hash, full_name, phone, role, branch_id, country_id, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'active', ?)`,
      [u[0], hash, u[1], u[3], u[2], u[4] ? branchId[u[4]] : null, u[5] ? countryId[u[5]] : null, '2026-01-15T09:00:00.000Z']
    ).lastInsertRowid);
  });

  const ownerId = {};
  [
    ['nana.adjei@ihpms.demo', 'Adjei Family Holdings', 'ghana_card', 'GHA-000441290', 'Accra Central', 8],
    ['priya.shah@ihpms.demo', 'Shah Homes', 'national_id', 'KE-2291844', 'Nairobi', 8],
    ['helen.croft@ihpms.demo', null, 'passport', 'GB-550192', 'London', 10]
  ].forEach((o) => {
    ownerId[o[0]] = Number(run(
      `INSERT INTO owners (user_id, organisation, id_type, id_ref, branch_id, fee_percent, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [uid[o[0]], o[1], o[2], o[3], branchId[o[4]], o[5], '2026-02-01T09:00:00.000Z']
    ).lastInsertRowid);
  });

  const partnerId = Number(run(
    `INSERT INTO partners (name, kind, country_id, branch_id) VALUES (?, ?, ?, ?)`,
    ['Nairobi Housing Trust', 'ngo', countryId.KE, branchId.Nairobi]
  ).lastInsertRowid);

  const photo = {
    labone: 'https://images.unsplash.com/photo-1600585154340-be6161a56a0c?auto=format&fit=crop&w=1600&q=80',
    adenta: 'https://images.unsplash.com/photo-1564013799919-ab600027ffc6?auto=format&fit=crop&w=1600&q=80',
    cantonments: 'https://images.unsplash.com/photo-1502672260266-1c1ef2d93688?auto=format&fit=crop&w=1600&q=80',
    tema: 'https://images.unsplash.com/photo-1570129477492-45c003edd2be?auto=format&fit=crop&w=1600&q=80',
    osu: 'https://images.unsplash.com/photo-1493809842364-78817add7ffb?auto=format&fit=crop&w=1600&q=80',
    eastlegon: 'https://images.unsplash.com/photo-1600596542815-ffad4c1539a9?auto=format&fit=crop&w=1600&q=80',
    dansoman: 'https://images.unsplash.com/photo-1600585154526-990dced4db0d?auto=format&fit=crop&w=1200&q=78&fm=webp',
    bantama: 'https://images.unsplash.com/photo-1605276374104-dee2a0ed3cd6?auto=format&fit=crop&w=1600&q=80',
    ahodwo: 'https://images.unsplash.com/photo-1600585154526-990dced4db0d?auto=format&fit=crop&w=1600&q=80',
    kilimani: 'https://images.unsplash.com/photo-1560448204-e02f11c3d0e2?auto=format&fit=crop&w=1600&q=80',
    embakasi: 'https://images.unsplash.com/photo-1600607687939-ce8a6c25118c?auto=format&fit=crop&w=1200&q=78&fm=webp',
    westlands: 'https://images.unsplash.com/photo-1600607687939-ce8a6c25118c?auto=format&fit=crop&w=1600&q=80',
    hackney: 'https://images.unsplash.com/photo-1600210492486-724fe5c67fb0?auto=format&fit=crop&w=1600&q=80',
    lewisham: 'https://images.unsplash.com/photo-1600585153490-76fb20a32601?auto=format&fit=crop&w=1600&q=80',
    brixton: 'https://images.unsplash.com/photo-1600573472591-ee6b68d14c68?auto=format&fit=crop&w=1600&q=80'
  };
  const alt = 'https://images.unsplash.com/photo-1600210492493-0946911123ea?auto=format&fit=crop&w=1200&q=80';

  const props = [
    ['IH-ACC-014', 'Accra Central', ownerId['nana.adjei@ihpms.demo'], null, 'Labone Court', 'apartment', 'commercial',
      'A second-floor apartment in Labone with a step-free lobby, wide doors and a lift. The access features were checked on site.',
      '8 Labone Crescent', 'Accra', 'Greater Accra', 2, 2, 86, 2800, 'GHS', 2800, 'monthly', 'rental', 'available', 'published', 'verified',
      '["wheelchair_entrance","step_free","wide_doorways"]', 'Efua Boateng', '2026-08-14',
      '["water storage","secure gate","ceiling fans","lift"]', photo.labone, 5.566, -0.17, 920000, '2024-04-12', 1, null, null, null],
    ['IH-ACC-021', 'Accra Central', ownerId['nana.adjei@ihpms.demo'], null, 'Adenta Family House', 'house', 'subsidised',
      'A ground-floor family house in Adenta with a fenced yard and a room that can be used for rest or study. Offered in the subsidised programme.',
      '22 Apple Street, Adenta', 'Accra', 'Greater Accra', 3, 2, 124, 1500, 'GHS', 750, 'monthly', 'rental', 'available', 'published', 'verified',
      '["ground_floor","child_safety","outdoor_space"]', null, null,
      '["fenced yard","water storage","secure gate"]', photo.adenta, 5.704, -0.151, 640000, '2023-11-02', 1,
      'Bathroom is a standard layout. Grab rails and a handheld shower were scoped by the Accra maintenance team. The figure is an estimate, not a confirmed quote.',
      1800, '2026-11-02'],
    ['IH-ACC-008', 'Accra Central', null, null, 'Cantonments Garden Flat', 'apartment', 'commercial',
      'A quiet two-bedroom flat opening onto a shared garden. Currently let to a household in good standing.',
      '4 Jungle Road, Cantonments', 'Accra', 'Greater Accra', 2, 1, 78, 4200, 'GHS', 4200, 'monthly', 'rental', 'occupied', 'unpublished', 'verified',
      '["outdoor_space"]', null, null, '["shared garden","security","fitted kitchen"]', photo.cantonments, 5.571, -0.163, 1100000, '2022-06-18', 0, null, null, null],
    ['IH-ACC-033', 'Accra Central', null, null, 'Tema Community 25 Home', 'house', 'subsidised',
      'A three-bedroom house used for longer-term family accommodation at a subsidised rent. The branch office is in Accra.',
      'Community 25, Tema', 'Tema', 'Greater Accra', 3, 2, 118, 1800, 'GHS', 900, 'fortnightly', 'rental', 'occupied', 'unpublished', 'verified',
      '["child_safety","outdoor_space"]', null, null, '["compound","water storage"]', photo.tema, 5.672, -0.02, 580000, '2024-01-20', 0, null, null, null],
    ['IH-ACC-041', 'Accra Central', null, null, 'Osu Short Stay', 'studio', 'commercial',
      'A furnished studio for a short stay while someone relocates for work. It is up a flight of stairs.',
      '15 Oxford Street, Osu', 'Accra', 'Greater Accra', 1, 1, 34, 2200, 'GHS', 1100, 'monthly', 'short_term', 'reserved', 'published', 'verified',
      '[]', null, null, '["furnished","wifi","security"]', photo.osu, 5.558, -0.182, 410000, '2025-02-11', 0,
      'First-floor walk-up. There is no lift, so this home is not a step-free option.', null, '2026-10-01'],
    ['IH-ACC-019', 'Accra Central', null, null, 'East Legon House', 'house', 'commercial',
      'A four-bedroom house currently closed for plumbing repairs after a repeat leak in the service courtyard.',
      '9 Lagos Avenue, East Legon', 'Accra', 'Greater Accra', 4, 3, 210, 6500, 'GHS', 6500, 'monthly', 'rental', 'maintenance', 'unpublished', 'verified',
      '["outdoor_space","wide_doorways"]', null, null, '["staff quarters","garden","generator"]', photo.eastlegon, 5.635, -0.151, 2400000, '2018-08-01', 0, null, null, null],
    ['IH-ACC-027', 'Accra Central', ownerId['nana.adjei@ihpms.demo'], null, 'Dansoman Courtyard', 'house', 'subsidised',
      'A two-bedroom courtyard house with a quiet rear room. Listed for the subsidised programme. Access features are described and not yet verified.',
      '3 Salem Road, Dansoman', 'Accra', 'Greater Accra', 2, 1, 82, 1300, 'GHS', 650, 'monthly', 'rental', 'available', 'published', 'verified',
      '["child_safety","quiet_room"]', null, null, '["courtyard","water storage"]', photo.dansoman, 5.538, -0.271, 390000, '2025-05-09', 0,
      'One step at the front door. A short ramp would be needed for wheelchair access and has not been costed.', null, '2026-09-18'],
    ['IH-KMS-006', 'Kumasi', null, null, 'Bantama Family Home', 'house', 'subsidised',
      'A modest family house in Bantama, let to a long-standing tenant. The lease reaches its end this month.',
      '17 Bantama High Street', 'Kumasi', 'Ashanti', 2, 1, 74, 900, 'GHS', 900, 'monthly', 'rental', 'occupied', 'unpublished', 'verified',
      '["ground_floor"]', null, null, '["compound"]', photo.bantama, 6.704, -1.629, 260000, '2021-03-14', 0, null, null, null],
    ['IH-KMS-011', 'Kumasi', ownerId['nana.adjei@ihpms.demo'], null, 'Ahodwo Duplex', 'duplex', 'commercial',
      'A four-bedroom duplex in Ahodwo with a small garden, managed for the owner.',
      '5 Ahodwo Road', 'Kumasi', 'Ashanti', 4, 3, 186, 3500, 'GHS', 3500, 'monthly', 'rental', 'available', 'published', 'verified',
      '["outdoor_space"]', null, null, '["garden","garage","security"]', photo.ahodwo, 6.672, -1.616, 980000, '2024-09-01', 1, null, null, null],
    ['IH-NBO-004', 'Nairobi', ownerId['priya.shah@ihpms.demo'], null, 'Kilimani Apartment', 'apartment', 'commercial',
      'A bright two-bedroom apartment in Kilimani, close to shops and a clinic. Managed for the owner.',
      'Kilimani, Argwings Kodhek Road', 'Nairobi', 'Nairobi', 2, 2, 92, 85000, 'KES', 85000, 'monthly', 'rental', 'available', 'published', 'verified',
      '["wide_doorways"]', null, null, '["lift","backup water","security"]', photo.kilimani, -1.292, 36.787, 14500000, '2023-07-22', 1, null, null, null],
    ['IH-NBO-009', 'Nairobi', null, partnerId, 'Embakasi Accessible Unit', 'apartment', 'sponsored',
      'A ground-floor three-bedroom unit sponsored with Nairobi Housing Trust. Bathroom access was checked by the Nairobi housing officer.',
      'Embakasi, Fedha Estate', 'Nairobi', 'Nairobi', 3, 2, 102, 35000, 'KES', 17500, 'monthly', 'rental', 'available', 'published', 'verified',
      '["step_free","accessible_bathroom","grab_rails","ground_floor"]', 'Wanjiku Kariuki', '2026-09-02',
      '["ground floor","water tank"]', photo.embakasi, -1.321, 36.894, 6200000, '2025-01-16', 1, null, null, null],
    ['IH-NBO-002', 'Nairobi', ownerId['priya.shah@ihpms.demo'], null, 'Westlands Corporate Let', 'apartment', 'corporate',
      'A corporate apartment in Westlands, let to an employer for a relocating member of staff.',
      'Waiyaki Way, Westlands', 'Nairobi', 'Nairobi', 2, 2, 110, 150000, 'KES', 150000, 'monthly', 'rental', 'occupied', 'unpublished', 'verified',
      '["wide_doorways"]', null, null, '["gym","backup power","security","parking"]', photo.westlands, -1.267, 36.806, 22000000, '2022-11-03', 0, null, null, null],
    ['IH-LON-007', 'London', ownerId['helen.croft@ihpms.demo'], null, 'Hackney Accessible Flat', 'apartment', 'subsidised',
      'A street-level flat in Hackney with a level entrance, an accessible bathroom and grab rails. Checked by the London property manager.',
      '12 Greenwood Road, Hackney', 'London', 'Hackney', 2, 1, 68, 1650, 'GBP', 1650, 'monthly', 'rental', 'available', 'published', 'verified',
      '["wheelchair_entrance","accessible_bathroom","grab_rails","ground_floor"]', 'Helen Shaw', '2026-07-19',
      '["level access","nearby bus"]', photo.hackney, 51.547, -0.055, 520000, '2021-05-30', 1, null, null, null],
    ['IH-LON-003', 'London', null, null, 'Lewisham Family House', 'house', 'commercial',
      'A three-bedroom terraced house in Lewisham, let to a family. The agreement ends this month.',
      '44 Ladywell Road, Lewisham', 'London', 'Lewisham', 3, 2, 104, 2100, 'GBP', 2100, 'monthly', 'rental', 'occupied', 'unpublished', 'verified',
      '["outdoor_space"]', null, null, '["garden","street parking"]', photo.lewisham, 51.456, -0.013, 610000, '2019-10-12', 0, null, null, null],
    ['IH-LON-012', 'London', null, null, 'Brixton Walk-up', 'apartment', 'commercial',
      'A one-bedroom walk-up currently closed while an electrical fault is repaired.',
      '9 Electric Avenue, Brixton', 'London', 'Lambeth', 1, 1, 42, 1400, 'GBP', 1400, 'monthly', 'rental', 'maintenance', 'unpublished', 'verified',
      '[]', null, null, '["near station"]', photo.brixton, 51.462, -0.114, 390000, '2020-02-02', 0, null, null, null]
  ];

  const pid = {};
  props.forEach((p) => {
    const id = Number(run(
      `INSERT INTO properties (
        code, branch_id, owner_id, partner_id, title, type, programme, description, address, city, region,
        bedrooms, bathrooms, size_sqm, rent_amount, currency, deposit_amount, frequency, tenure, status,
        listing_status, verification_status, accessibility, accessibility_verified_by, accessibility_verified_at,
        amenities, cover_image, lat, lng, valuation, acquired_on, featured, modification_note, modification_estimate,
        modification_noted_on, created_at, updated_at
      ) VALUES (${new Array(37).fill('?').join(',')})`,
      [p[0], branchId[p[1]], p[2], p[3], p[4], p[5], p[6], p[7], p[8], p[9], p[10], p[11], p[12], p[13], p[14], p[15], p[16], p[17], p[18], p[19], p[20], p[21], p[22], p[23], p[24], p[25], p[26], p[27], p[28], p[29], p[30], p[31], p[32], p[33], p[34], '2026-06-01T10:00:00.000Z', stamp]
    ).lastInsertRowid);
    pid[p[0]] = id;
    run(`INSERT INTO property_images (property_id, url, caption, sort_order) VALUES (?, ?, ?, 0)`, [id, p[26], 'Main photograph']);
    run(`INSERT INTO property_images (property_id, url, caption, sort_order) VALUES (?, ?, ?, 1)`, [id, alt, 'Interior']);
  });

  const apps = [
    ['IH-APP-2026-1042', 'fatima.diallo@ihpms.demo', 'Accra Central', 'Fatima Diallo', 'fatima.diallo@ihpms.demo', '+233 55 010 1940', 'refugee_document', null,
      'displaced_family', 'assessed', 4, 2, 2, 2200, 'GHS', 'Market trading', 'Staying with relatives in Madina after leaving Tamale',
      'Accra', 'house', 3, 1500, 'high', 'Step-free entrance and a ground-floor bathroom. A child uses a wheelchair.',
      'Our house in Tamale flooded in October. We are four people and need a ground-floor home near a school.',
      null, 'kofi@ihpms.demo', null, null, 'IH-ACC-021', '2026-11-18T09:12:00.000Z'],
    ['IH-APP-2026-1033', 'esi.boateng@ihpms.demo', 'Accra Central', 'Esi Boateng', 'esi.boateng@ihpms.demo', '+233 55 010 1944', 'ghana_card', null,
      'single_parent', 'approved', 3, 1, 2, 1900, 'GHS', 'School administrator', 'Renting a single room in Kaneshie',
      'Accra', 'house', 2, 1400, 'medium', 'A quiet room for homework and a secure compound.',
      'I am looking for a two-bedroom home I can afford on one income, with space for my children.',
      'Income and household size fit the subsidised programme in Accra. Waiting for a home offer. Decision made by a housing officer.',
      'kofi@ihpms.demo', 'ama@ihpms.demo', '2026-12-02T15:10:00.000Z', 'IH-ACC-027', '2026-11-02T11:00:00.000Z'],
    ['IH-APP-2026-1048', 'kojo.asante@ihpms.demo', 'Accra Central', 'Kojo Asante', 'kojo.asante@ihpms.demo', '+233 55 010 1950', 'ghana_card', null,
      'general', 'under_review', 2, 2, 0, 4800, 'GHS', 'Software engineer', 'Renting in Tema',
      'Accra', 'apartment', 2, 3000, 'low', '',
      'We are moving closer to work in Accra and can consider Labone or Cantonments.',
      null, 'kofi@ihpms.demo', null, null, 'IH-ACC-014', '2026-12-04T08:40:00.000Z'],
    ['IH-APP-2026-0991', null, 'Accra Central', 'Samuel Quaye', 'samuel.quaye@example.com', '+233 20 100 2200', 'ghana_card', null,
      'general', 'declined', 5, 2, 3, 800, 'GHS', 'Casual work', 'Sharing a room',
      'Accra', 'house', 3, 400, 'medium', '',
      'Asked for a three-bedroom house in Accra.',
      'No home currently in Accra meets this budget for the household size. The officer recorded a referral to the subsidised waitlist. This was a human decision, not an automated score.',
      'kofi@ihpms.demo', 'kofi@ihpms.demo', '2026-10-20T16:00:00.000Z', null, '2026-10-09T10:00:00.000Z'],
    ['IH-APP-2026-1102', null, 'Accra Central', 'Mariam Idrisu', 'mariam.idrissu@example.com', '+233 24 880 1140', 'none', null,
      'emergency', 'submitted', 5, 2, 3, 1600, 'GHS', 'Not currently employed', 'Displaced from a flooded room this week',
      'Accra', 'house', 3, 1600, 'emergency', 'Ground floor if possible.',
      'The family needs a place this week. A housing officer still has to review the application.',
      null, null, null, null, null, '2026-12-09T07:20:00.000Z'],
    ['IH-APP-2026-1019', 'lydia.nyarko@ihpms.demo', 'Accra Central', 'Lydia Nyarko', 'lydia.nyarko@ihpms.demo', '+233 55 010 1962', 'ghana_card', null,
      'special_needs', 'info_requested', 3, 2, 1, 2600, 'GHS', 'Nurse', 'Family house with stairs',
      'Accra', 'apartment', 2, 2000, 'medium', 'Step-free shower and grab rails.',
      'My father is moving in with us and cannot manage stairs.',
      null, 'adwoa@ihpms.demo', null, null, null, '2026-11-28T13:15:00.000Z'],
    ['IH-APP-2026-1088', 'ibrahim.sule@ihpms.demo', 'Accra Central', 'Ibrahim Sule', 'ibrahim.sule@ihpms.demo', '+233 55 010 1970', 'passport', null,
      'general', 'offered', 1, 1, 0, 3500, 'GHS', 'New role with a bank', 'Arriving from Kumasi',
      'Accra', 'studio', 1, 2200, 'medium', '',
      'I need a short stay in Osu from January while I find a longer lease.',
      'Short-stay studio matches the request. Offer sent for the applicant to accept. Not an automatic allocation.',
      'kofi@ihpms.demo', 'kofi@ihpms.demo', '2026-12-06T11:00:00.000Z', 'IH-ACC-041', '2026-12-05T09:00:00.000Z'],
    ['IH-APP-2026-0970', 'brian.otieno@ihpms.demo', 'Nairobi', 'Brian Otieno', 'brian.otieno@ihpms.demo', '+254 701 222 018', 'national_id', null,
      'low_income', 'assessed', 3, 2, 1, 42000, 'KES', 'Shop assistant', 'Single room in Pipeline',
      'Nairobi', 'apartment', 2, 40000, 'medium', '',
      'We need a two-bedroom home we can keep on one wage.',
      null, 'wanjiku@ihpms.demo', null, null, 'IH-NBO-009', '2026-11-21T08:00:00.000Z'],
    ['IH-APP-2026-0962', 'sophie.clarke@ihpms.demo', 'London', 'Sophie Clarke', 'sophie.clarke@ihpms.demo', '+44 7700 900772', 'none', null,
      'special_needs', 'under_review', 1, 1, 0, 2100, 'GBP', 'University technician', 'Staying with a friend',
      'London', 'apartment', 2, 1700, 'high', 'Wheelchair entrance and an accessible bathroom.',
      'I use a wheelchair and need a level entrance. I can view by video before travelling.',
      null, 'helen.staff@ihpms.demo', null, null, 'IH-LON-007', '2026-12-01T18:10:00.000Z'],
    ['IH-APP-2025-2210', 'abena.mensah@ihpms.demo', 'Accra Central', 'Abena Mensah', 'abena.mensah@ihpms.demo', '+233 24 411 2200', 'ghana_card', null,
      'general', 'allocated', 2, 2, 0, 7000, 'GHS', 'Architect', 'Previous flat in Osu',
      'Accra', 'apartment', 2, 4500, 'low', '',
      'Completed allocation. Kept so the household history stays intact.',
      'Allocated to Cantonments Garden Flat after a viewing.',
      'kofi@ihpms.demo', 'ama@ihpms.demo', '2026-02-20T10:00:00.000Z', 'IH-ACC-008', '2026-02-01T10:00:00.000Z']
  ];

  const aid = {};
  apps.forEach((a) => {
    const id = Number(run(
      `INSERT INTO applications (
        reference, user_id, branch_id, full_name, email, phone, id_type, id_ref, category, status,
        household_size, adults, children, income_monthly, currency, employment, current_housing,
        preferred_city, preferred_type, bedrooms_needed, budget, urgency, accessibility_needs, narrative,
        decision_reason, assigned_officer_id, decided_by, decided_at, property_interest_id, created_at, updated_at
      ) VALUES (${new Array(31).fill('?').join(',')})`,
      [a[0], a[1] ? uid[a[1]] : null, branchId[a[2]], a[3], a[4], a[5], a[6], a[7], a[8], a[9], a[10], a[11], a[12], a[13], a[14], a[15], a[16], a[17], a[18], a[19], a[20], a[21], a[22], a[23], a[24], a[25] ? uid[a[25]] : null, a[26] ? uid[a[26]] : null, a[27], a[28] ? pid[a[28]] : null, a[29], stamp]
    ).lastInsertRowid);
    aid[a[0]] = id;
  });

  [
    [aid['IH-APP-2026-1042'], 'partner', 'adult', null],
    [aid['IH-APP-2026-1042'], 'child', 'child', 'Uses a wheelchair. Recorded only so the home can be matched for step-free access.'],
    [aid['IH-APP-2026-1042'], 'child', 'child', null],
    [aid['IH-APP-2026-1033'], 'child', 'child', null],
    [aid['IH-APP-2026-1033'], 'child', 'youth', null],
    [aid['IH-APP-2026-1102'], 'partner', 'adult', null],
    [aid['IH-APP-2026-1102'], 'child', 'child', null],
    [aid['IH-APP-2026-1019'], 'parent', 'older', 'Cannot manage stairs. No diagnosis is stored.']
  ].forEach((m) => run(
    `INSERT INTO household_members (application_id, relationship, age_band, notes_restricted) VALUES (?, ?, ?, ?)`, m
  ));

  run(`INSERT INTO assessments (application_id, officer_id, affordability, suitability, summary, created_at) VALUES (?, ?, ?, ?, ?, ?)`,
    [aid['IH-APP-2026-1042'], uid['kofi@ihpms.demo'], 'within_budget',
      'Three bedrooms, ground floor and step-free access.',
      'Displacement followed flooding in Tamale. The budget fits a subsidised three-bedroom home at or under GHS 1,500. Adenta Family House is a candidate for the officer to consider. This note is advice, not a decision.',
      '2026-11-26T14:20:00.000Z']);
  run(`INSERT INTO assessments (application_id, officer_id, affordability, suitability, summary, created_at) VALUES (?, ?, ?, ?, ?, ?)`,
    [aid['IH-APP-2026-1033'], uid['kofi@ihpms.demo'], 'within_budget',
      'Two bedrooms, secure compound, space for children.',
      'Single income covers the subsidised rent band in Accra. Dansoman Courtyard is a possible fit if the household accepts the location.',
      '2026-11-20T10:00:00.000Z']);
  run(`INSERT INTO assessments (application_id, officer_id, affordability, suitability, summary, created_at) VALUES (?, ?, ?, ?, ?, ?)`,
    [aid['IH-APP-2026-0970'], uid['wanjiku@ihpms.demo'], 'stretched',
      'Two or three bedrooms in Nairobi under KES 40,000.',
      'Embakasi is inside the budget if the household accepts a sponsored unit. Kilimani is above budget. The officer should talk this through before any offer.',
      '2026-12-03T09:40:00.000Z']);
  run(`INSERT INTO assessments (application_id, officer_id, affordability, suitability, summary, created_at) VALUES (?, ?, ?, ?, ?, ?)`,
    [aid['IH-APP-2026-0991'], uid['kofi@ihpms.demo'], 'above_budget',
      'Three bedrooms in Accra.',
      'The stated budget does not reach any current three-bedroom home. Decline is recommended only as a human decision, with a referral.',
      '2026-10-18T12:00:00.000Z']);

  run(`INSERT INTO displacement_cases (reference, application_id, branch_id, officer_id, reason, previous_location, current_situation, immediate_needs, stage, next_follow_up, notes, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, [
    'IH-CASE-2026-014', aid['IH-APP-2026-1042'], branchId['Accra Central'], uid['kofi@ihpms.demo'],
    'Flooding', 'Tamale', 'Sharing two rooms with relatives in Madina',
    'Ground-floor family home, school place, a few weeks of stability',
    'temporary', '2026-12-12', 'Follow up before the weekend. Do not share the child note outside the housing and social-support team.',
    '2026-11-18T09:20:00.000Z', stamp
  ]);
  run(`INSERT INTO displacement_cases (reference, application_id, branch_id, officer_id, reason, previous_location, current_situation, immediate_needs, stage, next_follow_up, notes, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, [
    'IH-CASE-2026-021', aid['IH-APP-2026-1102'], branchId['Accra Central'], uid['adwoa@ihpms.demo'],
    'Flooding and eviction from a damaged room', 'Accra, Old Fadama', 'With a neighbour for a few nights',
    'Any safe family home this week',
    'intake', '2026-12-10', 'Emergency intake. A person still has to review the application before any offer.',
    '2026-12-09T07:30:00.000Z', stamp
  ]);

  run(`INSERT INTO application_messages (application_id, author_id, author_name, author_role, body, created_at) VALUES (?, ?, ?, ?, ?, ?)`,
    [aid['IH-APP-2026-1042'], uid['kofi@ihpms.demo'], 'Kofi Asante', 'housing_officer',
      'We have your application. A housing officer is comparing it with ground-floor homes in Accra. You do not need to send medical records.',
      '2026-11-19T08:00:00.000Z']);
  run(`INSERT INTO application_messages (application_id, author_id, author_name, author_role, body, created_at) VALUES (?, ?, ?, ?, ?, ?)`,
    [aid['IH-APP-2026-1019'], uid['adwoa@ihpms.demo'], 'Adwoa Frimpong', 'social_support',
      'Please tell us, in your own words, which parts of the home need to be step-free. You do not need to share a diagnosis.',
      '2026-12-01T09:05:00.000Z']);

  run(`INSERT INTO allocations (application_id, property_id, officer_id, status, notes, offered_at, responded_at) VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [aid['IH-APP-2026-1088'], pid['IH-ACC-041'], uid['kofi@ihpms.demo'], 'offered',
      'Short stay at Osu from 5 January 2026, subject to acceptance and the signed agreement.',
      '2026-12-06T11:05:00.000Z', null]);
  run(`INSERT INTO allocations (application_id, property_id, officer_id, status, notes, offered_at, responded_at) VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [aid['IH-APP-2025-2210'], pid['IH-ACC-008'], uid['kofi@ihpms.demo'], 'completed',
      'Accepted and moved in.', '2026-02-21T10:00:00.000Z', '2026-02-22T09:00:00.000Z']);

  const tenantSpecs = [
    ['abena.mensah@ihpms.demo', 'IH-APP-2025-2210', 'Accra Central', 2, 'Yaw Mensah', '+233 24 400 1100', '2026-03-01'],
    ['grace.addo@ihpms.demo', null, 'Accra Central', 4, 'Mary Addo', '+233 24 400 1180', '2026-06-01'],
    ['joseph.owusu@ihpms.demo', null, 'Kumasi', 3, 'Akosua Owusu', '+233 24 400 1190', '2026-01-15'],
    ['david.kamau@ihpms.demo', null, 'Nairobi', 2, 'Ann Kamau', '+254 700 111 220', '2026-04-01'],
    ['amira.hassan@ihpms.demo', null, 'London', 4, 'Yusuf Hassan', '+44 7700 900120', '2025-11-01']
  ];
  const tid = {};
  tenantSpecs.forEach((t) => {
    tid[t[0]] = Number(run(
      `INSERT INTO tenants (user_id, application_id, branch_id, full_name, email, phone, household_size, emergency_name, emergency_phone, status, move_in, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?)`,
      [uid[t[0]], t[1] ? aid[t[1]] : null, branchId[t[2]], users.find((u) => u[0] === t[0])[1], t[0], users.find((u) => u[0] === t[0])[3], t[3], t[4], t[5], t[6], t[6] + 'T09:00:00.000Z']
    ).lastInsertRowid);
  });

  const leaseSpecs = [
    ['IH-LSE-2026-014', 'abena.mensah@ihpms.demo', 'IH-ACC-008', 'Accra Central', '2026-03-01', '2027-02-28', 4200, 'GHS', 4200, 'monthly', 'active'],
    ['IH-LSE-2026-033', 'grace.addo@ihpms.demo', 'IH-ACC-033', 'Accra Central', '2026-06-01', '2027-05-31', 1800, 'GHS', 900, 'fortnightly', 'active'],
    ['IH-LSE-2026-006', 'joseph.owusu@ihpms.demo', 'IH-KMS-006', 'Kumasi', '2026-01-15', '2026-12-31', 900, 'GHS', 900, 'monthly', 'expiring'],
    ['IH-LSE-2026-002', 'david.kamau@ihpms.demo', 'IH-NBO-002', 'Nairobi', '2026-04-01', '2027-03-31', 150000, 'KES', 150000, 'monthly', 'active'],
    ['IH-LSE-2025-003', 'amira.hassan@ihpms.demo', 'IH-LON-003', 'London', '2025-11-01', '2026-12-20', 2100, 'GBP', 2100, 'monthly', 'expiring']
  ];
  const lid = {};
  leaseSpecs.forEach((l) => {
    lid[l[0]] = Number(run(
      `INSERT INTO leases (reference, tenant_id, property_id, branch_id, start_date, end_date, rent_amount, currency, deposit_amount, frequency, status, terms, signed_at, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [l[0], tid[l[1]], pid[l[2]], branchId[l[3]], l[4], l[5], l[6], l[7], l[8], l[9], l[10],
        'Rent is due on the 5th. The household may pay the monthly amount in smaller parts when the agreement says so. Repairs are requested in the tenant workspace. Ending the tenancy needs notice as agreed in this record.',
        l[4] + 'T12:00:00.000Z', l[4] + 'T12:00:00.000Z']
    ).lastInsertRowid);
    run(`INSERT INTO deposits (lease_id, amount, currency, status, received_at, note) VALUES (?, ?, ?, 'held', ?, ?)`,
      [lid[l[0]], l[8], l[7], l[4], 'Deposit held against the agreement.']);
  });

  const months = ['2026-07', '2026-08', '2026-09', '2026-10', '2026-11', '2026-12'];
  const monthName = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const payPlan = {
    'grace.addo@ihpms.demo': (ym) => (ym === '2026-12' ? 'partial' : 'paid'),
    'joseph.owusu@ihpms.demo': (ym) => (ym < '2026-11' ? 'paid' : ym === '2026-11' ? 'partial' : 'unpaid'),
    'amira.hassan@ihpms.demo': (ym) => (ym < '2026-12' ? 'paid' : 'unpaid')
  };
  let paySeq = 100;
  leaseSpecs.forEach((l) => {
    months.forEach((ym) => {
      if (ym + '-01' < l[4].slice(0, 7) + '-01' && ym < l[4].slice(0, 7)) return;
      if (ym < l[4].slice(0, 7)) return;
      const [y, m] = ym.split('-').map(Number);
      const label = `${monthName[m - 1]} ${y}`;
      const plan = (payPlan[l[1]] || (() => 'paid'))(ym);
      const amount = l[6];
      let paid = 0;
      let status = 'open';
      if (plan === 'paid') { paid = amount; status = 'paid'; }
      if (plan === 'partial') { paid = Math.round(amount * 0.55); status = 'partial'; }
      const balance = Math.round((amount - paid) * 100) / 100;
      const invId = Number(run(
        `INSERT INTO invoices (reference, lease_id, tenant_id, branch_id, period_label, period_key, due_date, amount, balance, currency, status, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [`IH-INV-${ym.replace('-', '')}-${l[0].slice(-3)}`, lid[l[0]], tid[l[1]], branchId[l[3]], label, ym, `${ym}-05`, amount, balance, l[7], status, `${ym}-01T08:00:00.000Z`]
      ).lastInsertRowid);
      if (paid > 0) {
        paySeq += 1;
        run(
          `INSERT INTO payments (reference, invoice_id, tenant_id, amount, currency, method, provider, status, recorded_by, note, paid_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, 'verified', ?, ?, ?)`,
          [`IH-PAY-${paySeq}`, invId, tid[l[1]], paid, l[7], l[7] === 'GBP' ? 'bank' : 'momo', 'manual', uid['yaw@ihpms.demo'],
            plan === 'partial' ? 'Part payment recorded by finance.' : 'Rent received.',
            ym === '2026-12' ? '2026-12-08T14:12:00.000Z' : `${ym}-06T10:00:00.000Z`]
        );
      }
    });
  });

  const exp = [
    ['Accra Central', 'IH-ACC-019', 'maintenance', 'Emergency plumbing call-out at East Legon', 2400, 'GHS', 'approved', '2026-11-20', 'akua@ihpms.demo', 'yaw@ihpms.demo'],
    ['Accra Central', 'IH-ACC-019', 'maintenance', 'Replacement of a damaged courtyard pipe', 6100, 'GHS', 'pending', '2026-12-07', 'akua@ihpms.demo', null],
    ['Accra Central', null, 'utilities', 'Accra office electricity and water, November', 1800, 'GHS', 'approved', '2026-11-30', 'yaw@ihpms.demo', 'ama@ihpms.demo'],
    ['Accra Central', 'IH-ACC-033', 'maintenance', 'Compound gate repair at Tema', 450, 'GHS', 'approved', '2026-10-14', 'akua@ihpms.demo', 'yaw@ihpms.demo'],
    ['London', 'IH-LON-012', 'maintenance', 'Electrician attendance at Brixton', 280, 'GBP', 'approved', '2026-12-04', 'helen.staff@ihpms.demo', 'helen.staff@ihpms.demo'],
    ['Nairobi', null, 'admin', 'Branch stationery and airtime', 12000, 'KES', 'approved', '2026-11-12', 'wanjiku@ihpms.demo', 'wanjiku@ihpms.demo']
  ];
  exp.forEach((e) => run(
    `INSERT INTO expenses (branch_id, property_id, category, description, amount, currency, status, incurred_on, requested_by, approved_by, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [branchId[e[0]], e[1] ? pid[e[1]] : null, e[2], e[3], e[4], e[5], e[6], e[7], uid[e[8]], e[9] ? uid[e[9]] : null, e[7] + 'T09:00:00.000Z']
  ));

  const maint = [
    ['IH-MNT-441', 'IH-ACC-019', null, 'Accra Central', 'plumbing', 'high', 'Courtyard pipe leaking again', 'Water is pooling by the outdoor tap. This is the second plumbing visit this quarter.', 'in_progress', 'akua@ihpms.demo', '2026-12-10', null, 6100, 'GHS', 0, '2026-12-06T08:00:00.000Z'],
    ['IH-MNT-438', 'IH-ACC-019', null, 'Accra Central', 'plumbing', 'medium', 'Earlier courtyard leak', 'First visit. Temporary repair only.', 'confirmed', 'akua@ihpms.demo', '2026-11-18', '2026-11-20T15:00:00.000Z', 2400, 'GHS', 1, '2026-11-16T08:00:00.000Z'],
    ['IH-MNT-450', 'IH-ACC-008', 'abena.mensah@ihpms.demo', 'Accra Central', 'painting', 'low', 'Flaking paint in the second bedroom', 'A patch of paint has lifted near the window.', 'confirmed', 'akua@ihpms.demo', '2026-10-02', '2026-10-08T16:00:00.000Z', 350, 'GHS', 1, '2026-09-28T11:00:00.000Z'],
    ['IH-MNT-462', 'IH-KMS-006', 'joseph.owusu@ihpms.demo', 'Kumasi', 'roofing', 'medium', 'Damp patch after rain', 'The ceiling in the rear room darkened after the last storm.', 'submitted', null, null, null, null, 'GHS', 0, '2026-12-08T19:10:00.000Z'],
    ['IH-MNT-470', 'IH-LON-012', null, 'London', 'electrical', 'high', 'Trip switch cuts the lights', 'The circuit trips when the kettle and heater run together.', 'assigned', 'helen.staff@ihpms.demo', '2026-12-11', null, 280, 'GBP', 0, '2026-12-03T09:40:00.000Z'],
    ['IH-MNT-455', 'IH-ACC-033', 'grace.addo@ihpms.demo', 'Accra Central', 'accessibility', 'medium', 'Grab rail by the entrance step', 'Grace asked for a rail at the front step. Not a medical request — a fitting only.', 'scheduled', 'akua@ihpms.demo', '2026-12-15', null, null, 'GHS', 0, '2026-12-05T10:12:00.000Z']
  ];
  maint.forEach((m) => run(
    `INSERT INTO maintenance_requests (reference, property_id, tenant_id, branch_id, category, priority, title, description, status, assignee_id, scheduled_for, completed_at, cost, currency, tenant_confirmed, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [m[0], pid[m[1]], m[2] ? tid[m[2]] : null, branchId[m[3]], m[4], m[5], m[6], m[7], m[8], m[9] ? uid[m[9]] : null, m[10], m[11], m[12], m[13], m[14], m[15], stamp]
  ));

  [
    ['IH-ACC-014', 'efua@ihpms.demo', '2026-08-14', 92, 'Step-free lobby and lift checked. Bathroom is standard and was not described as accessible.'],
    ['IH-ACC-021', 'efua@ihpms.demo', '2026-11-02', 84, 'Ground floor and yard in good order. Bathroom needs rails if a household requires them. Estimate recorded separately.'],
    ['IH-ACC-019', 'akua@ihpms.demo', '2026-12-06', 61, 'Active plumbing fault. Do not return this home to the available list until the pipe is signed off.'],
    ['IH-NBO-009', 'wanjiku@ihpms.demo', '2026-09-02', 90, 'Step-free entrance, rails and bathroom turning space checked with a tape, not assumed from the listing.'],
    ['IH-LON-007', 'helen.staff@ihpms.demo', '2026-07-19', 94, 'Level entrance and bathroom checked. Street parking is limited; say so at viewing.'],
    ['IH-LON-003', 'helen.staff@ihpms.demo', '2026-11-11', 80, 'Home is sound. Small area of pointing on the rear wall to watch next winter.']
  ].forEach((i) => run(
    `INSERT INTO inspections (property_id, officer_id, inspected_on, score, findings, created_at) VALUES (?, ?, ?, ?, ?, ?)`,
    [pid[i[0]], uid[i[1]], i[2], i[3], i[4], i[2] + 'T15:00:00.000Z']
  ));

  run(`INSERT INTO hardship_arrangements (lease_id, type, status, note, requested_by, approved_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [lid['IH-LSE-2026-033'], 'instalment', 'pending',
      'Grace can pay the December balance in two parts before the 28th. Arrears should stay visible.',
      uid['grace.addo@ihpms.demo'], null, '2026-12-08T18:00:00.000Z']);
  run(`INSERT INTO hardship_arrangements (lease_id, type, status, note, requested_by, approved_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [lid['IH-LSE-2026-006'], 'grace', 'approved',
      'Approved grace until 20 December. The unpaid balance remains on the account and is not written off.',
      uid['joseph.owusu@ihpms.demo'], uid['ama@ihpms.demo'], '2026-12-04T10:00:00.000Z']);

  [
    ['contact', null, 'Selorm Agbeko', 'selorm@example.com', '+233 24 222 0188', 'Partnership question', 'Our clinic in Accra sometimes meets families who need a ground-floor home. Who should we speak with?', null, 'Accra Central', 'open', '2026-12-07T11:24:00.000Z'],
    ['viewing', 'kojo.asante@ihpms.demo', 'Kojo Asante', 'kojo.asante@ihpms.demo', '+233 55 010 1950', 'Viewing request', 'Could I see Labone Court on Saturday morning?', 'IH-ACC-014', 'Accra Central', 'open', '2026-12-08T16:02:00.000Z'],
    ['support', 'abena.mensah@ihpms.demo', 'Abena Mensah', 'abena.mensah@ihpms.demo', '+233 24 411 2200', 'Gate remote', 'The pedestrian gate remote stopped working. The painted room is fine.', null, 'Accra Central', 'replied', '2026-12-02T09:12:00.000Z']
  ].forEach((e) => {
    const id = Number(run(
      `INSERT INTO enquiries (kind, user_id, name, email, phone, subject, message, property_id, branch_id, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [e[0], e[1] ? uid[e[1]] : null, e[2], e[3], e[4], e[5], e[6], e[7] ? pid[e[7]] : null, branchId[e[8]], e[9], e[10]]
    ).lastInsertRowid);
    if (e[5] === 'Gate remote') {
      run(`UPDATE enquiries SET reply = ?, replied_by = ?, status = 'replied' WHERE id = ?`,
        ['We have logged a replacement remote with the Cantonments security desk. It will be at the gate from Thursday.', uid['efua@ihpms.demo'], id]);
    }
  });

  const notes = [
    ['kofi@ihpms.demo', 'New emergency application', 'Mariam Idrisu submitted an emergency application this morning. A person still needs to review it.', 'application', '#/applications'],
    ['kofi@ihpms.demo', 'Follow-up due', 'Fatima Diallo’s displacement case is due for a follow-up on 12 December.', 'case', '#/cases'],
    ['adwoa@ihpms.demo', 'Waiting on Lydia', 'Lydia Nyarko has been asked for a plain-language access note. No diagnosis is required.', 'application', '#/applications'],
    ['yaw@ihpms.demo', 'Expense waiting', 'Akua submitted a GHS 6,100 pipe replacement at East Legon for approval.', 'finance', '#/finance'],
    ['yaw@ihpms.demo', 'Part payment', 'Grace Addo paid part of the December rent and asked for an instalment plan.', 'payment', '#/payments'],
    ['akua@ihpms.demo', 'Work in progress', 'East Legon plumbing is still open. A second visit is booked for 10 December.', 'maintenance', '#/maintenance'],
    ['ama@ihpms.demo', 'Lease ending', 'Joseph Owusu’s Kumasi lease ends on 31 December.', 'lease', '#/leases'],
    ['kwame@ihpms.demo', 'Monthly close', 'December rent is still arriving. Arrears are visible by branch and currency.', 'report', '#/reports'],
    ['abena.mensah@ihpms.demo', 'December receipt', 'Your December rent is recorded. The receipt is in Payments.', 'payment', '#/payments'],
    ['grace.addo@ihpms.demo', 'Balance remaining', 'December still has a balance. Your instalment request is with finance.', 'payment', '#/payments'],
    ['fatima.diallo@ihpms.demo', 'Assessment recorded', 'A housing officer has assessed your application. No offer has been made yet.', 'application', '#/applications'],
    ['ibrahim.sule@ihpms.demo', 'Home offer', 'Osu Short Stay has been offered. You can accept or decline it in your application.', 'application', '#/applications'],
    ['nana.adjei@ihpms.demo', 'November statement', 'Your November owner statement is ready to download.', 'statement', '#/statements'],
    ['efua@ihpms.demo', 'Viewing request', 'Kojo Asante asked to view Labone Court.', 'enquiry', '#/enquiries'],
    ['helen.staff@ihpms.demo', 'Electrical fault', 'Brixton Walk-up is assigned and still open.', 'maintenance', '#/maintenance']
  ];
  notes.forEach((n, i) => run(
    `INSERT INTO notifications (user_id, title, body, type, href, read, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [uid[n[0]], n[1], n[2], n[3], n[4], i % 4 === 0 ? 1 : 0, `2026-12-0${8 + (i % 2)}T${String(8 + (i % 10)).padStart(2, '0')}:15:00.000Z`]
  ));

  const audits = [
    ['kofi@ihpms.demo', 'application.assessment', 'application', aid['IH-APP-2026-1042'], 'Needs assessment recorded for Fatima Diallo. No decision was made by the system.', 'GH', '2026-11-26T14:20:00.000Z'],
    ['ama@ihpms.demo', 'application.approve', 'application', aid['IH-APP-2026-1033'], 'Esi Boateng approved for the subsidised programme. A home has not been allocated yet.', 'GH', '2026-12-02T15:10:00.000Z'],
    ['kofi@ihpms.demo', 'application.decline', 'application', aid['IH-APP-2026-0991'], 'Samuel Quaye declined after a human review. Budget did not meet a three-bedroom home.', 'GH', '2026-10-20T16:00:00.000Z'],
    ['kofi@ihpms.demo', 'application.allocate', 'application', aid['IH-APP-2026-1088'], 'Offer issued for Osu Short Stay. Property reserved, not occupied.', 'GH', '2026-12-06T11:05:00.000Z'],
    ['yaw@ihpms.demo', 'payment.record', 'invoice', null, 'December part-payment recorded for Grace Addo.', 'GH', '2026-12-08T14:12:00.000Z'],
    ['ama@ihpms.demo', 'hardship.approve', 'lease', lid['IH-LSE-2026-006'], 'Grace period approved for Joseph Owusu. Balance remains visible.', 'GH', '2026-12-04T10:00:00.000Z'],
    ['efua@ihpms.demo', 'inspection.record', 'property', pid['IH-ACC-014'], 'Labone Court access features verified on site.', 'GH', '2026-08-14T15:00:00.000Z']
  ];
  audits.forEach((a) => run(
    `INSERT INTO audit_logs (actor_id, action, entity, entity_id, detail, country_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [uid[a[0]], a[1], a[2], a[3], a[4], countryId[a[5]], a[6]]
  ));

  run(`INSERT INTO consent_records (user_id, email, purpose, granted, created_at) VALUES (?, ?, ?, 1, ?)`,
    [uid['fatima.diallo@ihpms.demo'], 'fatima.diallo@ihpms.demo', 'Use household details to arrange suitable accommodation, limited to staff with that role.', '2026-11-18T09:12:00.000Z']);
  run(`INSERT INTO consent_records (user_id, email, purpose, granted, created_at) VALUES (?, ?, ?, 1, ?)`,
    [uid['esi.boateng@ihpms.demo'], 'esi.boateng@ihpms.demo', 'Use household details to arrange suitable accommodation, limited to staff with that role.', '2026-11-02T11:00:00.000Z']);
}

function columnNames(table) {
  return all(`PRAGMA table_info(${table})`).map((row) => row.name);
}

function ensureColumn(table, name, definition) {
  if (!columnNames(table).includes(name)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${definition}`);
}

function migrate() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS property_transit (
      id INTEGER PRIMARY KEY,
      property_id INTEGER NOT NULL REFERENCES properties(id),
      mode TEXT NOT NULL,
      name TEXT NOT NULL,
      distance_m INTEGER,
      note TEXT
    );
    CREATE TABLE IF NOT EXISTS transport_jobs (
      id INTEGER PRIMARY KEY,
      reference TEXT UNIQUE NOT NULL,
      type TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'quote_requested',
      branch_id INTEGER,
      property_id INTEGER,
      requester_name TEXT,
      requester_email TEXT,
      requester_phone TEXT,
      user_id INTEGER,
      pickup TEXT,
      dropoff TEXT,
      details TEXT,
      window_text TEXT,
      urgency TEXT,
      fleet TEXT,
      provider TEXT,
      driver_name TEXT,
      vehicle TEXT,
      quoted_amount REAL,
      currency TEXT,
      charge_to TEXT,
      proof TEXT,
      scheduled_for TEXT,
      assignee_id INTEGER,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS transport_invoices (
      id INTEGER PRIMARY KEY,
      job_id INTEGER NOT NULL REFERENCES transport_jobs(id),
      reference TEXT UNIQUE NOT NULL,
      amount REAL NOT NULL,
      currency TEXT NOT NULL,
      charge_to TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'open',
      note TEXT,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS transport_events (
      id INTEGER PRIMARY KEY,
      job_id INTEGER NOT NULL REFERENCES transport_jobs(id) ON DELETE CASCADE,
      status TEXT NOT NULL,
      location TEXT,
      note TEXT NOT NULL,
      actor_name TEXT,
      created_at TEXT NOT NULL
    );
  `);
  if (!get("SELECT name FROM sqlite_master WHERE type='table' AND name='users'")) return;
  ensureColumn('users', 'avatar_url', 'avatar_url TEXT');
  ensureColumn('applications', 'needs_transport', 'needs_transport INTEGER NOT NULL DEFAULT 0');
  ensureColumn('applications', 'commute_note', 'commute_note TEXT');
  ensureColumn('applications', 'client_type', 'client_type TEXT');
  ensureColumn('applications', 'housing_tier', 'housing_tier TEXT');
  ensureColumn('applications', 'preferences', 'preferences TEXT');
  ensureColumn('enquiries', 'assignee_id', 'assignee_id INTEGER');
  ensureColumn('enquiries', 'callback', 'callback INTEGER NOT NULL DEFAULT 0');
  ensureColumn('enquiries', 'whatsapp', 'whatsapp TEXT');
  ensureColumn('enquiries', 'needs_transport', 'needs_transport INTEGER NOT NULL DEFAULT 0');
  ensureColumn('enquiries', 'auto_reply', 'auto_reply TEXT');
  ensureColumn('enquiries', 'client_type', 'client_type TEXT');
  ensureColumn('enquiries', 'recipient_type', 'recipient_type TEXT');
  ensureColumn('enquiries', 'sms_opt_in', 'sms_opt_in INTEGER NOT NULL DEFAULT 0');
  ensureColumn('enquiries', 'external_message_id', 'external_message_id TEXT');
  db.exec('CREATE INDEX IF NOT EXISTS idx_enquiries_ext_msg ON enquiries(external_message_id)');

  const officialEmail = 'manrealestate@manrealestateandlogisticsllc.com';
  const company = {
    org_name: 'Manrealestate and Logistics LLC',
    org_address: '5334 Maywood Dr, Whitestown, Indiana 46075',
    org_phone: '+1 (484) 406-5788',
    org_email: officialEmail,
    org_whatsapp: '+14844065788',
    enquiry_auto_reply: 'Thank you for reaching out to Manrealestate and Logistics LLC. Our team has received your request and will get back to you shortly. Need urgent help? Call or text +1 (484) 406-5788.',
    registration_open: 'false',
    owner_portal: 'false',
    reporting_currency: 'USD'
  };
  Object.entries(company).forEach(([key, value]) => {
    run('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', [key, value]);
  });

  const messagingDefaults = {
    sms_phone: '+1 (484) 406-5788',
    sms_provider: 'direct_device',
    sms_template: 'Hello Manrealestate and Logistics LLC, I need assistance with furnished housing or expedited freight.',
    whatsapp_template: 'Hello Manrealestate and Logistics LLC, I am reaching out regarding your housing / logistics services.',
    twilio_sid: '',
    twilio_from: ''
  };
  Object.entries(messagingDefaults).forEach(([key, value]) => {
    run('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO NOTHING', [key, value]);
  });

  let us = get("SELECT id FROM countries WHERE code = 'US'");
  if (!us) {
    const id = Number(run(
      `INSERT INTO countries (code, name, currency, locale, timezone, payment_methods, languages)
       VALUES ('US', 'United States', 'USD', 'en-US', 'America/Indiana/Indianapolis', '["card","bank"]', '["en","fr","es"]')`
    ).lastInsertRowid);
    us = { id };
  }
  let branch = get("SELECT id FROM branches WHERE name = 'Whitestown'");
  if (!branch) {
    const id = Number(run(
      `INSERT INTO branches (country_id, name, city, address, phone, email) VALUES (?, 'Whitestown', 'Whitestown', ?, ?, ?)`,
      [us.id, '5334 Maywood Dr, Whitestown, Indiana 46075', '+1 (484) 406-5788', officialEmail]
    ).lastInsertRowid);
    branch = { id };
  } else {
    run(
      `UPDATE branches SET address = ?, phone = ?, email = ? WHERE id = ?`,
      ['5334 Maywood Dr, Whitestown, Indiana 46075', '+1 (484) 406-5788', officialEmail, branch.id]
    );
  }
  run(
    "UPDATE settings SET value = ? WHERE key = 'org_email' AND (value = '' OR value = 'info@manrealestate.com')",
    [officialEmail]
  );
  run(
    "INSERT INTO settings (key, value) VALUES ('org_email', ?) ON CONFLICT(key) DO NOTHING",
    [officialEmail]
  );
  [
    ['USD', 'USD', 1],
    ['GBP', 'USD', 1.27],
    ['GHS', 'USD', 0.067],
    ['KES', 'USD', 0.0077]
  ].forEach(([from, to, rate]) => {
    const exists = get('SELECT id FROM exchange_rates WHERE from_ccy = ? AND to_ccy = ? AND as_of = ?', [from, to, '2026-12-01']);
    if (!exists) run(
      `INSERT INTO exchange_rates (from_ccy, to_ccy, rate, as_of, source) VALUES (?, ?, ?, '2026-12-01', 'Reference rate')`,
      [from, to, rate]
    );
  });
  const bcrypt = require('bcryptjs');
  const targetAdminEmail = officialEmail;
  const targetAdminHash = bcrypt.hashSync(process.env.ADMIN_INITIAL_PASSWORD || officialEmail, 8);
  const existingOfficial = get('SELECT id FROM users WHERE email = ?', [targetAdminEmail]);
  const legacyAdmin = get("SELECT id FROM users WHERE email IN ('samfine@gmail.com', 'admin@manrealestate.com') ORDER BY id LIMIT 1");
  if (!existingOfficial && legacyAdmin) {
    run(
      `UPDATE users SET email = ?, password_hash = ?, full_name = 'Man Real Estate Admin', phone = '+1 (484) 406-5788', status = 'active', role = 'super_admin' WHERE id = ?`,
      [targetAdminEmail, targetAdminHash, legacyAdmin.id]
    );
  } else if (!existingOfficial) {
    run(
      `INSERT INTO users (email, password_hash, full_name, phone, role, branch_id, country_id, status, created_at)
       VALUES (?, ?, 'Man Real Estate Admin', '+1 (484) 406-5788', 'super_admin', ?, ?, 'active', ?)`,
      [targetAdminEmail, targetAdminHash, branch.id, us.id, '2026-12-09T08:00:00.000Z']
    );
  }
  // Ensure legacy demo admin logins cannot sign in as super_admin once replaced by official email
  run(
    `UPDATE users SET status = 'disabled' WHERE role = 'super_admin' AND email != ?`,
    [targetAdminEmail]
  );
  // Sync env-provided Supabase & official GoDaddy Business Email settings into SQLite settings when present
  const envDefaults = [
    ['supabase_url', process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || ''],
    ['supabase_anon_key', process.env.SUPABASE_ANON_KEY || process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || ''],
    ['supabase_service_role_key', process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY || ''],
    ['supabase_enabled', process.env.SUPABASE_ENABLED || ''],
    ['supabase_auto_sync', process.env.SUPABASE_AUTO_SYNC || ''],
    ['email_from_name', process.env.EMAIL_FROM_NAME || 'Man Real Estate'],
    ['email_from_address', process.env.EMAIL_FROM_ADDRESS || officialEmail],
    ['email_reply_to', process.env.EMAIL_REPLY_TO || officialEmail],
    ['email_admin_to', process.env.EMAIL_ADMIN_TO || officialEmail],
    ['email_provider', process.env.EMAIL_PROVIDER || 'smtp'],
    ['smtp_host', process.env.SMTP_HOST || 'smtp.office365.com'],
    ['smtp_port', process.env.SMTP_PORT || '587'],
    ['smtp_secure', process.env.SMTP_SECURE || 'false'],
    ['smtp_user', process.env.SMTP_USER || officialEmail],
    ['smtp_pass', process.env.SMTP_PASS || ''],
    ['imap_host', process.env.IMAP_HOST || 'outlook.office365.com'],
    ['imap_port', process.env.IMAP_PORT || '993'],
    ['imap_user', process.env.IMAP_USER || process.env.SMTP_USER || officialEmail],
    ['imap_pass', process.env.IMAP_PASS || ''],
    ['email_enabled', process.env.EMAIL_ENABLED || (process.env.SMTP_PASS ? 'true' : '')],
  ];
  envDefaults.forEach(([k, v]) => {
    if (!v) return;
    const cur = get('SELECT value FROM settings WHERE key = ?', [k]);
    if (!cur || !cur.value || cur.value === 'info@manrealestate.com' || (k === 'smtp_host' && cur.value === 'smtp.gmail.com')) {
      run('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', [k, v]);
    }
  });
  // Apply requested Sender Name & Office 365 STARTTLS settings
  run(
    "UPDATE settings SET value = 'Man Real Estate' WHERE key = 'email_from_name' AND (value = '' OR value = 'Manrealestate and Logistics LLC')"
  );
  // Ensure any previously seeded legacy email addresses are upgraded to the official GoDaddy email
  ['org_email', 'email_from_address', 'email_reply_to', 'email_admin_to', 'smtp_user', 'imap_user'].forEach((k) => {
    run(
      "UPDATE settings SET value = ? WHERE key = ? AND (value = '' OR value = 'info@manrealestate.com' OR value = 'admin@manrealestate.com' OR value = 'samfine@gmail.com')",
      [officialEmail, k]
    );
  });
  // Align GoDaddy Microsoft 365 SMTP port to 587 (STARTTLS) when migrated from legacy 465 default
  const curSmtpHost = get("SELECT value FROM settings WHERE key = 'smtp_host'")?.value;
  const curSmtpPort = get("SELECT value FROM settings WHERE key = 'smtp_port'")?.value;
  if (curSmtpHost === 'smtp.office365.com' && curSmtpPort === '465') {
    run("UPDATE settings SET value = '587' WHERE key = 'smtp_port'");
    run("UPDATE settings SET value = 'false' WHERE key = 'smtp_secure'");
  }
  if (!get("SELECT id FROM users WHERE email = 'jordan.hale@ihpms.demo'")) {
    run(
      `INSERT INTO users (email, password_hash, full_name, phone, role, branch_id, country_id, status, created_at)
       VALUES ('jordan.hale@ihpms.demo', ?, 'Jordan Hale', '+1 (484) 406-5788', 'dispatch_officer', ?, ?, 'active', ?)`,
      [bcrypt.hashSync('Haven2026!', 8), branch.id, us.id, '2026-12-09T08:00:00.000Z']
    );
  }

  // Ensure US property owners and move-in-ready furnished US properties exist
  const usOwners = [
    ['marcus.bennett@manrealestate.com', 'Marcus Bennett', '+1 (317) 555-0142', 'Midwest Furnished Homes LLC'],
    ['claire.harrison@manrealestate.com', 'Claire Harrison', '+1 (317) 555-0189', 'Harrison Executive Stays'],
    ['david.carter@manrealestate.com', 'David Carter', '+1 (484) 406-5788', 'Manrealestate & Logistics Portfolio']
  ];
  const usOwnerIds = {};
  usOwners.forEach(([email, fullName, phone, org]) => {
    let u = get('SELECT id FROM users WHERE email = ?', [email]);
    if (!u) {
      const uidNew = Number(run(
        `INSERT INTO users (email, password_hash, full_name, phone, role, branch_id, country_id, status, created_at)
         VALUES (?, ?, ?, ?, 'owner', ?, ?, 'active', ?)`,
        [email, bcrypt.hashSync('Haven2026!', 8), fullName, phone, branch.id, us.id, '2026-12-01T09:00:00.000Z']
      ).lastInsertRowid);
      u = { id: uidNew };
    }
    let o = get('SELECT id FROM owners WHERE user_id = ?', [u.id]);
    if (!o) {
      const oidNew = Number(run(
        `INSERT INTO owners (user_id, organisation, id_type, id_ref, branch_id, fee_percent, created_at)
         VALUES (?, ?, 'state_id', 'IN-VERIFIED', ?, 8, ?)`,
        [u.id, org, branch.id, '2026-12-01T09:00:00.000Z']
      ).lastInsertRowid);
      o = { id: oidNew };
    }
    usOwnerIds[email] = o.id;
  });

  const usProps = [
    ['MRL-IN-101', usOwnerIds['david.carter@manrealestate.com'], 'Maywood Furnished Family Residence', 'house', 'subsidised',
      'Move-in-ready 4-bedroom furnished home in Whitestown designed for displaced families and insurance ALE placements. Full kitchenware, high-speed Wi-Fi, fenced backyard, washer/dryer, and flexible monthly stays.',
      '5340 Maywood Dr', 'Whitestown', 'Indiana', 4, 3, 215, 2650, 'USD', 1000, 'monthly', 'rental', 'available', 'published', 'verified',
      '["ground_floor","step_free","child_safety","outdoor_space"]', 'System Administrator', '2026-12-05',
      '["fully furnished","high-speed wifi","utilities included","washer & dryer","2-car garage","insurance billing ready"]',
      'https://images.unsplash.com/photo-1600585154340-be6161a56a0c?auto=format&fit=crop&w=1600&q=80',
      'https://images.unsplash.com/photo-1600210492493-0946911123ea?auto=format&fit=crop&w=1200&q=80',
      39.998, -86.345, 1],
    ['MRL-IN-102', usOwnerIds['claire.harrison@manrealestate.com'], 'Carmel Luxury Executive Townhome', 'duplex', 'corporate',
      'Upscale fully furnished 3-bedroom luxury townhome minutes from Indianapolis corporate corridors. Ideal for corporate relocations, business teams, and insurance policyholders seeking turnkey comfort.',
      '1420 City Center Dr', 'Carmel', 'Indiana', 3, 3, 185, 3400, 'USD', 1500, 'monthly', 'rental', 'available', 'published', 'verified',
      '["wide_doorways","quiet_room","outdoor_space"]', 'System Administrator', '2026-12-06',
      '["fully furnished","luxury finishes","dedicated workspace","smart tv","utilities included","private patio"]',
      'https://images.unsplash.com/photo-1600596542815-ffad4c1539a9?auto=format&fit=crop&w=1600&q=80',
      'https://images.unsplash.com/photo-1600607687939-ce8a6c25118c?auto=format&fit=crop&w=1200&q=80',
      39.978, -86.118, 1],
    ['MRL-IN-103', usOwnerIds['marcus.bennett@manrealestate.com'], 'Indianapolis Midtown Accessible Suite', 'apartment', 'subsidised',
      'Bright, affordable 2-bedroom move-in-ready furnished apartment with verified step-free lobby, wide doorways, and accessible bathroom. Ready for immediate placement for individuals or displaced households.',
      '2810 N Meridian St', 'Indianapolis', 'Indiana', 2, 2, 108, 1750, 'USD', 750, 'monthly', 'rental', 'available', 'published', 'verified',
      '["wheelchair_entrance","step_free","accessible_bathroom","grab_rails","wide_doorways"]', 'System Administrator', '2026-12-04',
      '["fully furnished","step-free elevator","utilities included","pet friendly","on-site parking","24/7 support"]',
      'https://images.unsplash.com/photo-1502672260266-1c1ef2d93688?auto=format&fit=crop&w=1600&q=80',
      'https://images.unsplash.com/photo-1560448204-e02f11c3d0e2?auto=format&fit=crop&w=1200&q=80',
      39.808, -86.156, 1],
    ['MRL-IN-104', usOwnerIds['marcus.bennett@manrealestate.com'], 'Fishers Lakeview Furnished Home', 'house', 'commercial',
      'Spacious 3-bedroom ranch-style furnished home near Geist Reservoir. Single-level floor plan, stocked kitchen, linens provided, and fast turnaround for emergency displacement or family transitions.',
      '9812 Lantern Rd', 'Fishers', 'Indiana', 3, 2, 168, 2350, 'USD', 1000, 'monthly', 'rental', 'available', 'published', 'verified',
      '["ground_floor","child_safety","outdoor_space","quiet_room"]', 'System Administrator', '2026-12-03',
      '["fully furnished","single-level","fenced yard","high-speed wifi","laundry room","flexible lease"]',
      'https://images.unsplash.com/photo-1564013799919-ab600027ffc6?auto=format&fit=crop&w=1600&q=80',
      'https://images.unsplash.com/photo-1600585154526-990dced4db0d?auto=format&fit=crop&w=1200&q=80',
      39.956, -86.013, 1],
    ['MRL-OH-105', usOwnerIds['claire.harrison@manrealestate.com'], 'Columbus Short North Corporate Loft', 'apartment', 'corporate',
      'Modern turnkey 2-bedroom furnished loft tailored for visiting executives, healthcare professionals, and insurance-covered stays across Ohio. Walkable dining and transit right outside.',
      '715 N High St', 'Columbus', 'Ohio', 2, 2, 114, 2450, 'USD', 1000, 'monthly', 'rental', 'available', 'published', 'verified',
      '["step_free","wide_doorways"]', 'System Administrator', '2026-12-07',
      '["fully furnished","concierge access","fiber internet","gym access","secured garage"]',
      'https://images.unsplash.com/photo-1600607687939-ce8a6c25118c?auto=format&fit=crop&w=1200&q=78&fm=webp',
      'https://images.unsplash.com/photo-1600210492486-724fe5c67fb0?auto=format&fit=crop&w=1200&q=78&fm=webp',
      39.977, -83.003, 1],
    ['MRL-IL-106', usOwnerIds['david.carter@manrealestate.com'], 'Chicago West Loop Turnkey Studio', 'studio', 'commercial',
      'Affordable, smartly furnished move-in-ready studio apartment in West Loop. Ideal for solo business travelers, displaced individuals, or short-to-mid-term transitions with zero setup hassle.',
      '910 W Madison St', 'Chicago', 'Illinois', 1, 1, 56, 1650, 'USD', 600, 'monthly', 'short_term', 'available', 'published', 'verified',
      '["step_free"]', 'System Administrator', '2026-12-08',
      '["fully furnished","all utilities included","high-speed wifi","work desk","transit nearby"]',
      'https://images.unsplash.com/photo-1493809842364-78817add7ffb?auto=format&fit=crop&w=1600&q=80',
      'https://images.unsplash.com/photo-1600585153490-76fb20a32601?auto=format&fit=crop&w=1200&q=80',
      41.882, -87.650, 1]
  ];
  usProps.forEach((p) => {
    if (get('SELECT id FROM properties WHERE code = ?', [p[0]])) return;
    const pidNew = Number(run(
      `INSERT INTO properties (
        code, branch_id, owner_id, title, type, programme, description, address, city, region,
        bedrooms, bathrooms, size_sqm, rent_amount, currency, deposit_amount, frequency, tenure, status,
        listing_status, verification_status, accessibility, accessibility_verified_by, accessibility_verified_at,
        amenities, cover_image, lat, lng, featured, created_at, updated_at
      ) VALUES (${new Array(31).fill('?').join(',')})`,
      [p[0], branch.id, p[1], p[2], p[3], p[4], p[5], p[6], p[7], p[8], p[9], p[10], p[11], p[12], p[13], p[14], p[15], p[16], p[17], p[18], p[19], p[20], p[21], p[22], p[23], p[24], p[26], p[27], p[28], '2026-12-01T10:00:00.000Z', '2026-12-09T08:00:00.000Z']
    ).lastInsertRowid);
    run('INSERT INTO property_images (property_id, url, caption, sort_order) VALUES (?, ?, ?, 0)', [pidNew, p[24], 'Main view']);
    run('INSERT INTO property_images (property_id, url, caption, sort_order) VALUES (?, ?, ?, 1)', [pidNew, p[25], 'Furnished interior']);
    run('INSERT INTO property_transit (property_id, mode, name, distance_m, note) VALUES (?, ?, ?, ?, ?)',
      [pidNew, 'highway', `${p[7]} Main Corridor`, 450, 'Quick access to major routes, schools, and local amenities.']);
  });
  // Unpublish non-US legacy properties so the public site is 100% United States focused
  run(
    `UPDATE properties SET listing_status = 'unpublished', featured = 0
     WHERE branch_id IN (SELECT id FROM branches WHERE country_id != ?)`,
    [us.id]
  );

  // Additional US cities furnished properties
  const extraUsProps = [
    ['MRL-TX-107', usOwnerIds['claire.harrison@manrealestate.com'], 'Dallas Uptown Luxury Furnished Villa', 'house', 'corporate',
      'Turnkey 4-bedroom luxury furnished home in Uptown Dallas designed for displaced families, insurance ALE claims, and executive stays. Utilities, fiber Wi-Fi, and private yard included.',
      '3120 McKinney Ave', 'Dallas', 'Texas', 4, 3, 232, 3650, 'USD', 1500, 'monthly', 'rental', 'available', 'published', 'verified',
      '["ground_floor","step_free","child_safety","outdoor_space"]', 'System Administrator', '2026-12-09',
      '["fully furnished","luxury finishes","utilities included","high-speed wifi","2-car garage","insurance billing ready"]',
      'https://images.unsplash.com/photo-1600585154526-990dced4db0d?auto=format&fit=crop&w=1200&q=78&fm=webp',
      'https://images.unsplash.com/photo-1600210492493-0946911123ea?auto=format&fit=crop&w=1200&q=78&fm=webp',
      32.802, -96.801, 1],
    ['MRL-GA-108', usOwnerIds['marcus.bennett@manrealestate.com'], 'Atlanta Buckhead Move-in-Ready Residence', 'apartment', 'subsidised',
      'Affordable, bright 3-bedroom furnished apartment in Buckhead with step-free elevator access, stocked kitchen, and flexible monthly stays for families and insurance placements.',
      '3340 Peachtree Rd NE', 'Atlanta', 'Georgia', 3, 2, 138, 2250, 'USD', 900, 'monthly', 'rental', 'available', 'published', 'verified',
      '["step_free","wide_doorways","wheelchair_entrance"]', 'System Administrator', '2026-12-09',
      '["fully furnished","step-free elevator","utilities included","pet friendly","washer & dryer"]',
      'https://images.unsplash.com/photo-1605276374104-dee2a0ed3cd6?auto=format&fit=crop&w=1600&q=80',
      'https://images.unsplash.com/photo-1560448204-e02f11c3d0e2?auto=format&fit=crop&w=1200&q=80',
      33.846, -84.369, 1]
  ];
  extraUsProps.forEach((p) => {
    if (get('SELECT id FROM properties WHERE code = ?', [p[0]])) return;
    const pidNew = Number(run(
      `INSERT INTO properties (
        code, branch_id, owner_id, title, type, programme, description, address, city, region,
        bedrooms, bathrooms, size_sqm, rent_amount, currency, deposit_amount, frequency, tenure, status,
        listing_status, verification_status, accessibility, accessibility_verified_by, accessibility_verified_at,
        amenities, cover_image, lat, lng, featured, created_at, updated_at
      ) VALUES (${new Array(31).fill('?').join(',')})`,
      [p[0], branch.id, p[1], p[2], p[3], p[4], p[5], p[6], p[7], p[8], p[9], p[10], p[11], p[12], p[13], p[14], p[15], p[16], p[17], p[18], p[19], p[20], p[21], p[22], p[23], p[24], p[26], p[27], p[28], '2026-12-01T10:00:00.000Z', '2026-12-09T08:00:00.000Z']
    ).lastInsertRowid);
    run('INSERT INTO property_images (property_id, url, caption, sort_order) VALUES (?, ?, ?, 0)', [pidNew, p[24], 'Main view']);
    run('INSERT INTO property_images (property_id, url, caption, sort_order) VALUES (?, ?, ?, 1)', [pidNew, p[25], 'Furnished interior']);
    run('INSERT INTO property_transit (property_id, mode, name, distance_m, note) VALUES (?, ?, ?, ?, ?)',
      [pidNew, 'highway', `${p[7]} Main Corridor`, 420, 'Direct highway & metro access nearby.']);
  });

  // Repair any existing rows still pointing to deprecated/404 Unsplash image URLs
  const brokenUrlReplacements = [
    ['photo-1600566753086-00f18fb6b717', 'https://images.unsplash.com/photo-1600607687939-ce8a6c25118c?auto=format&fit=crop&w=1200&q=78&fm=webp'],
    ['photo-1600047509807-ba8f99d2cdbc', 'https://images.unsplash.com/photo-1600585154526-990dced4db0d?auto=format&fit=crop&w=1200&q=78&fm=webp']
  ];
  brokenUrlReplacements.forEach(([brokenId, workingUrl]) => {
    run('UPDATE properties SET cover_image = ? WHERE cover_image LIKE ?', [workingUrl, `%${brokenId}%`]);
    run('UPDATE property_images SET url = ? WHERE url LIKE ?', [workingUrl, `%${brokenId}%`]);
  });

  if (!get('SELECT id FROM property_transit LIMIT 1')) {
    const homes = all("SELECT id, code FROM properties WHERE code IN ('IH-ACC-014', 'IH-LON-007', 'IH-NBO-004')");
    const links = {
      'IH-ACC-014': ['bus', 'Labone junction', 280, 'A short walk to the main road.'],
      'IH-LON-007': ['station', 'Hackney Central', 640, 'Overground station.'],
      'IH-NBO-004': ['taxi', 'Kilimani rank', 350, 'Taxi rank on Argwings Kodhek.']
    };
    homes.forEach((home) => {
      const link = links[home.code];
      if (!link) return;
      run('INSERT INTO property_transit (property_id, mode, name, distance_m, note) VALUES (?, ?, ?, ?, ?)', [home.id, ...link]);
    });
  }
  if (!get('SELECT id FROM transport_jobs LIMIT 1')) {
    const accra = get("SELECT id FROM branches WHERE name = 'Accra Central'");
    const stamp = '2026-12-09T09:00:00.000Z';
    if (accra) {
      run(
        `INSERT INTO transport_jobs (reference, type, status, branch_id, requester_name, requester_email, pickup, dropoff, details, window_text, urgency, currency, charge_to, created_at, updated_at)
         VALUES ('IH-TRN-1001', 'move_in', 'quote_requested', ?, 'Grace Addo', 'grace.addo@ihpms.demo', 'Tema Community 25', 'A new branch home', 'Household move for a tenant. Cost can be charged to the tenant or covered by a programme.', 'Weekday morning', 'medium', 'GHS', 'tenant', ?, ?)`,
        [accra.id, stamp, stamp]
      );
    }
  }
  if (!get("SELECT id FROM transport_jobs WHERE reference = 'MRL-TRN-2026-01'")) {
    const stamp = '2026-12-10T09:00:00.000Z';
    const jid = Number(run(
      `INSERT INTO transport_jobs (reference, type, status, branch_id, requester_name, requester_email, requester_phone, pickup, dropoff, details, window_text, urgency, fleet, provider, driver_name, vehicle, quoted_amount, currency, charge_to, scheduled_for, created_at, updated_at)
       VALUES ('MRL-TRN-2026-01', 'logistics', 'in_transit', ?, 'Midwest Medical Supply Co.', 'dispatch@midwestmed.example', '+1 (317) 555-0148', 'Whitestown, IN (Logistics Park)', 'Chicago, IL (West Loop Hub)', '4 pallets of temperature-safe clinic equipment — direct dedicated Sprinter van run.', 'Same-day by 5:30 PM', 'high', 'company', 'Manrealestate and Logistics LLC', 'Marcus Cole', '2025 Mercedes Sprinter 3500 (#MRL-04)', 680, 'USD', 'customer', '2026-12-11 08:30 AM', ?, ?)`,
      [branch.id, stamp, stamp]
    ).lastInsertRowid);
    [
      ['quote_requested', 'Whitestown, IN', 'Urgent freight dispatch requested online.', 'Client Portal', '2026-12-10T09:00:00.000Z'],
      ['quoted', 'Whitestown Dispatch Desk', 'Direct dedicated van quoted at $680 USD.', 'System Administrator', '2026-12-10T09:20:00.000Z'],
      ['assigned', 'Whitestown, IN Yard', 'Assigned driver Marcus Cole · Sprinter #MRL-04.', 'System Administrator', '2026-12-10T10:05:00.000Z'],
      ['in_transit', 'I-65 Northbound · Lafayette, IN', 'Loaded & departed Whitestown dock on schedule. ETA 4:45 PM.', 'Marcus Cole', '2026-12-11T08:45:00.000Z']
    ].forEach((ev) => {
      run('INSERT INTO transport_events (job_id, status, location, note, actor_name, created_at) VALUES (?, ?, ?, ?, ?, ?)', [jid, ...ev]);
    });
  }
  db.exec(`
    CREATE TABLE IF NOT EXISTS communication_logs (
      id INTEGER PRIMARY KEY,
      channel TEXT NOT NULL,
      direction TEXT NOT NULL DEFAULT 'outbound',
      recipient TEXT NOT NULL,
      subject TEXT,
      body TEXT NOT NULL,
      provider TEXT,
      status TEXT NOT NULL DEFAULT 'sent',
      error_message TEXT,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS sms_configurations (
      id INTEGER PRIMARY KEY,
      org_id INTEGER NOT NULL DEFAULT 0 UNIQUE,
      scope TEXT NOT NULL DEFAULT 'platform',
      provider TEXT NOT NULL DEFAULT 'direct_device',
      enabled INTEGER NOT NULL DEFAULT 1,
      default_country_code TEXT NOT NULL DEFAULT '+1',
      twilio_account_sid_enc TEXT,
      twilio_auth_token_enc TEXT,
      twilio_from_number TEXT,
      status_callback_url TEXT,
      connection_status TEXT NOT NULL DEFAULT 'ready',
      last_tested_at TEXT,
      last_error TEXT,
      updated_by INTEGER REFERENCES users(id),
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS sms_templates (
      id INTEGER PRIMARY KEY,
      org_id INTEGER NOT NULL DEFAULT 0,
      category TEXT NOT NULL,
      name TEXT NOT NULL,
      body TEXT NOT NULL,
      placeholders TEXT NOT NULL DEFAULT '[]',
      is_system INTEGER NOT NULL DEFAULT 0,
      active INTEGER NOT NULL DEFAULT 1,
      created_by INTEGER REFERENCES users(id),
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS sms_messages (
      id INTEGER PRIMARY KEY,
      org_id INTEGER NOT NULL DEFAULT 0,
      provider TEXT NOT NULL,
      recipient_raw TEXT,
      recipient_e164 TEXT NOT NULL,
      sender TEXT,
      template_id INTEGER REFERENCES sms_templates(id),
      body TEXT NOT NULL,
      segments INTEGER NOT NULL DEFAULT 1,
      provider_message_id TEXT,
      status TEXT NOT NULL DEFAULT 'queued',
      error_code TEXT,
      error_message TEXT,
      estimated_cost_usd REAL NOT NULL DEFAULT 0,
      actual_cost_usd REAL,
      retry_count INTEGER NOT NULL DEFAULT 0,
      parent_message_id INTEGER REFERENCES sms_messages(id),
      initiated_by INTEGER REFERENCES users(id),
      delivered_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS sms_config_audit (
      id INTEGER PRIMARY KEY,
      org_id INTEGER NOT NULL DEFAULT 0,
      actor_id INTEGER REFERENCES users(id),
      action TEXT NOT NULL,
      summary TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_sms_messages_org_status ON sms_messages (org_id, status, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_sms_messages_sid ON sms_messages (provider_message_id);
  `);

  // Seed default platform SMS configuration (Direct Device SMS Links enabled out of the box)
  const nowStamp = new Date().toISOString();
  const defaultCallback = process.env.TWILIO_STATUS_CALLBACK_URL || 'https://manrealestateandlogisticsllc.com/api/webhooks/twilio/sms-status';
  if (!get('SELECT id FROM sms_configurations WHERE org_id = 0')) {
    const existingPhone = get("SELECT value FROM settings WHERE key = 'sms_phone'")?.value || '+14844065788';
    run(
      `INSERT INTO sms_configurations (org_id, scope, provider, enabled, default_country_code, twilio_from_number, status_callback_url, connection_status, created_at, updated_at)
       VALUES (0, 'platform', 'direct_device', 1, '+1', ?, ?, 'ready', ?, ?)`,
      [existingPhone, defaultCallback, nowStamp, nowStamp]
    );
  } else {
    run(
      `UPDATE sms_configurations SET status_callback_url = ? WHERE org_id = 0 AND (status_callback_url IS NULL OR status_callback_url = '')`,
      [defaultCallback]
    );
  }

  // Seed core SMS templates across all required operational categories
  if (!get('SELECT id FROM sms_templates LIMIT 1')) {
    const defaultTemplates = [
      ['rent_reminder', 'Rent Payment Reminder',
        'Hi {{tenant_name}}, friendly reminder from {{organisation_name}} that your rent of {{amount}} for {{property_name}} is due on {{due_date}}. Reply if you need assistance.',
        ['tenant_name', 'organisation_name', 'amount', 'property_name', 'due_date']],
      ['payment_confirmation', 'Payment Confirmation',
        'Thank you {{tenant_name}}! {{organisation_name}} confirmed receipt of {{amount}} for {{property_name}}. Your account is up to date.',
        ['tenant_name', 'organisation_name', 'amount', 'property_name']],
      ['lease_renewal', 'Lease Renewal Notice',
        'Hello {{tenant_name}}, your stay at {{property_name}} is approaching renewal on {{due_date}}. Contact {{organisation_name}} to extend or adjust your furnished housing dates.',
        ['tenant_name', 'property_name', 'due_date', 'organisation_name']],
      ['maintenance_update', 'Maintenance & Inspection Update',
        'Hi {{tenant_name}}, {{organisation_name}} has scheduled maintenance support for {{property_name}} on {{due_date}}. Reply if you need a different time.',
        ['tenant_name', 'organisation_name', 'property_name', 'due_date']],
      ['application_update', 'Housing Request Status Update',
        'Hello {{tenant_name}}, {{organisation_name}} has an update on your housing request for {{property_name}}. Please call or reply to review your move-in options.',
        ['tenant_name', 'organisation_name', 'property_name']],
      ['account_notification', 'Account & Dispatch Notification',
        'Notice from {{organisation_name}}: Hello {{tenant_name}}, your account/service details for {{property_name}} have been updated. Call +1 (484) 406-5788 with questions.',
        ['organisation_name', 'tenant_name', 'property_name']]
    ];
    defaultTemplates.forEach(([category, name, body, placeholders]) => {
      run(
        `INSERT INTO sms_templates (org_id, category, name, body, placeholders, is_system, active, created_at, updated_at)
         VALUES (0, ?, ?, ?, ?, 1, 1, ?, ?)`,
        [category, name, body, JSON.stringify(placeholders), nowStamp, nowStamp]
      );
    });
  }
}

function init() {
  const ready = get("SELECT name FROM sqlite_master WHERE type='table' AND name='users'");
  if (ready) return;
  db.exec('BEGIN');
  try {
    db.exec(SCHEMA);
    seed();
    db.exec('COMMIT');
  } catch (error) {
    try { db.exec('ROLLBACK'); } catch { /* ignore */ }
    throw error;
  }
}

init();
migrate();

module.exports = { db, all, get, run, dataDir, dbPath };
