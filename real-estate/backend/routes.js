const fs = require('fs');
const path = require('path');
const bcrypt = require('bcryptjs');
const multer = require('multer');
const { all, get, run, dbPath } = require('./db');
const {
  asyncRoute, fail, hasPerm, requireAuth, requirePerm, setSession, clearSession,
  text, num, oneOf, emailOf, passwordOk, like, pageParams, camel, parseJson,
  nowIso, today, addDays, ref, audit, notify, notifyRole, setting, userBundle,
  sendCsv, branchScope, canSeeSensitive, logCrossBorder, countryOfBranch, round2,
  ROLE_LABELS
} = require('./lib');
const { mountTransport, createTransportJob } = require('./transport');
const { mountSms } = require('./sms');
const {
  OFFICIAL_EMAIL, getIntegrationConfig, sendEmail, sendSms,
  testSupabaseConnection, syncToSupabase, pushRealtimeChanges, getLocalLiveVersion,
  syncGoDaddyInbox, dispatchMultiChannelAlert, logComm
} = require('./integrations');
const {
  shapeProperty, propertyHealth, loadApplication, presentApplication, matchApplication,
  assertTransition, recordPayment, generateInvoices, acceptOffer, declineOffer,
  buildDashboard, canAccessBranch
} = require('./workflows');

const isVercel = Boolean(process.env.VERCEL);
const uploadDir = isVercel ? path.join('/tmp', 'mrl-uploads') : path.join(__dirname, '..', 'uploads');
const publicMediaDir = path.join(uploadDir, 'public');
fs.mkdirSync(uploadDir, { recursive: true });
fs.mkdirSync(publicMediaDir, { recursive: true });
const upload = multer({ dest: uploadDir, limits: { fileSize: 5 * 1024 * 1024 } });
const mediaStorage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, publicMediaDir),
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    const safeExt = ['.jpg', '.jpeg', '.png', '.webp', '.gif', '.svg'].includes(ext) ? ext : '.jpg';
    cb(null, `${Date.now()}-${Math.random().toString(36).slice(2, 8)}${safeExt}`);
  }
});
const mediaUpload = multer({
  storage: mediaStorage,
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    if (['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/svg+xml'].includes(file.mimetype)) cb(null, true);
    else cb(Object.assign(new Error('Invalid image'), { status: 400, publicMessage: 'Upload a JPG, PNG, WEBP, or GIF image.' }));
  }
});
const attempts = new Map();

const CATEGORIES = ['displaced_individual', 'displaced_family', 'insurance_company', 'business', 'individual', 'low_income', 'single_parent', 'special_needs', 'general', 'emergency'];
const TYPES = ['apartment', 'house', 'duplex', 'studio'];
const PROGRAMMES = ['commercial', 'subsidised', 'sponsored', 'corporate'];
const URGENCIES = ['low', 'medium', 'high', 'emergency'];
const AGE_BANDS = ['infant', 'child', 'youth', 'adult', 'older'];
const RELATIONSHIPS = ['partner', 'child', 'parent', 'relative', 'other'];
const FREQUENCIES = ['weekly', 'fortnightly', 'monthly'];
const STATUSES = ['available', 'reserved', 'occupied', 'maintenance', 'archived'];

function limited(key) {
  const now = Date.now();
  const recent = (attempts.get(key) || []).filter((t) => now - t < 10 * 60 * 1000);
  recent.push(now);
  attempts.set(key, recent);
  return recent.length > 12;
}

function guardBranch(user, branchId) {
  if (!canAccessBranch(user, branchId)) fail(403, 'That record is outside your branch.');
}

function ownTenant(user) {
  return get('SELECT * FROM tenants WHERE user_id = ?', [user.id]);
}

function ownOwner(user) {
  return get('SELECT o.*, u.full_name, u.email FROM owners o JOIN users u ON u.id = o.user_id WHERE o.user_id = ?', [user.id]);
}

function canReadDocument(user, doc) {
  if (doc.uploaded_by === user.id) return true;
  if (doc.entity_type === 'application') {
    const app = get('SELECT user_id, branch_id FROM applications WHERE id = ?', [doc.entity_id]);
    if (!app) return false;
    if (app.user_id === user.id) return true;
    return canSeeSensitive(user) && hasPerm(user, 'applications.read') && canAccessBranch(user, app.branch_id);
  }
  if (doc.entity_type === 'maintenance') {
    const row = get('SELECT tenant_id, branch_id FROM maintenance_requests WHERE id = ?', [doc.entity_id]);
    if (!row) return false;
    const tenant = ownTenant(user);
    if (tenant && row.tenant_id === tenant.id) return true;
    return hasPerm(user, 'maintenance.read') && canAccessBranch(user, row.branch_id);
  }
  if (doc.entity_type === 'property') {
    const property = get('SELECT branch_id, owner_id FROM properties WHERE id = ?', [doc.entity_id]);
    if (!property) return false;
    const owner = ownOwner(user);
    if (owner && property.owner_id === owner.id) return true;
    return hasPerm(user, 'properties.read') && canAccessBranch(user, property.branch_id);
  }
  return false;
}

const DEFAULT_SITE_CONTENT = {
  announcementEnabled: false,
  announcementText: '24/7 Urgent Furnished Housing & Expedited US Freight Dispatch — Call or Text +1 (484) 406-5788',
  heroBadge: 'Whitestown, Indiana · Nationwide US Service',
  heroTitleA: 'Dependable Furnished Housing &',
  heroTitleB: 'Expedited Business Logistics',
  heroLede: 'Manrealestate and Logistics LLC bridges dependable housing and responsive business logistics across the United States. Reach out online or by phone — our team sorts out your placement or urgent freight directly.',
  heroImage: 'https://images.unsplash.com/photo-1600585154340-be6161a56a0c?auto=format&fit=crop&w=1400&q=80',
  heroSlides: [
    {
      url: 'https://images.unsplash.com/photo-1600585154340-be6161a56a0c?auto=format&fit=crop&w=1800&q=85',
      title: 'Turnkey Furnished Family Homes',
      subtitle: 'Move-in-ready residences for displaced families & insurance placements across the US',
      tag: 'Furnished Housing'
    },
    {
      url: 'https://images.unsplash.com/photo-1600596542815-ffad4c1539a9?auto=format&fit=crop&w=1800&q=85',
      title: 'Affordable & Luxury Executive Stays',
      subtitle: 'Fully stocked kitchens, high-speed Wi-Fi, utilities included & flexible stays',
      tag: 'Corporate & Individual'
    },
    {
      url: 'https://images.unsplash.com/photo-1586528116311-ad8dd3c8310d?auto=format&fit=crop&w=1800&q=85',
      title: 'Expedited Business Transportation',
      subtitle: 'Rapid, reliable delivery support with dedicated vehicles & drivers ready on standby',
      tag: 'Urgent US Freight'
    },
    {
      url: 'https://images.unsplash.com/photo-1600607687939-ce8a6c25118c?auto=format&fit=crop&w=1800&q=85',
      title: 'Verified Comfort, Direct Support',
      subtitle: 'Headquartered in Whitestown, Indiana — serving households & businesses nationwide',
      tag: 'Nationwide Reach'
    }
  ],
  heroCtaPrimary: 'Browse Properties',
  heroCtaSecondary: 'Request Housing',
  housingTitle: 'Furnished Housing Solutions',
  housingDesc: 'Affordable and luxury move-in-ready housing tailored for displaced families, accessible to insurance companies, businesses, and individuals.',
  housingBullets: [
    'Affordable & luxury turnkey furnished residences',
    'Rapid placement for displaced families & insurance ALE claims',
    'Flexible stays for corporate teams & individuals',
    'Direct owner info, verified access features & utilities ready'
  ],
  logisticsTitle: 'Expedited Business Transportation',
  logisticsDesc: 'Rapid, reliable delivery support backed by vehicles and drivers ready whenever urgent freight or logistics needs arise.',
  logisticsBullets: [
    'Urgent freight & time-critical business deliveries',
    'Ready vehicles and vetted drivers on standby',
    'Direct manual dispatch & transparent hand-priced quotes',
    'Clear milestone updates from pickup to proof of delivery'
  ],
  ctaTitle: 'Need move-in-ready housing or urgent transportation?',
  ctaSub: 'Contact Manrealestate and Logistics LLC today. Our Whitestown, Indiana team coordinates nationwide housing and expedited logistics.',
  aboutHeadline: 'Manrealestate and Logistics LLC',
  aboutSummary: 'Bridging dependable furnished housing and responsive business logistics across the United States from our headquarters in Whitestown, Indiana.',
  footerNote: 'Manrealestate and Logistics LLC · 5334 Maywood Dr, Whitestown, Indiana 46075 · Nationwide Furnished Housing & Expedited Business Logistics.',
  socialLinks: [
    { platform: 'facebook', url: 'https://www.facebook.com/manrealestateandlogistics', label: 'Facebook' },
    { platform: 'instagram', url: 'https://www.instagram.com/manrealestateandlogistics', label: 'Instagram' },
    { platform: 'linkedin', url: 'https://www.linkedin.com/company/manrealestate-and-logistics-llc', label: 'LinkedIn' },
    { platform: 'whatsapp', url: 'https://wa.me/14844065788', label: 'WhatsApp' }
  ],
  faqs: [
    {
      q: 'Do I need to create an account to request housing or transportation?',
      a: 'No. Visitors never need to register or log into a portal. Simply submit your request on our Housing Request, Property Enquiry, or Expedited Logistics form — or call/text +1 (484) 406-5788 — and our team handles everything directly.'
    },
    {
      q: 'Who can use Furnished Housing Solutions?',
      a: 'Our move-in-ready affordable and luxury furnished properties are tailored for displaced families and are accessible to insurance companies, businesses, corporate teams, and individuals across the United States.'
    },
    {
      q: 'How do I enquire about a listed property?',
      a: 'Click any property card on the Properties page to view complete property specifications and location details, then submit an enquiry directly to our housing coordination team — or call, WhatsApp, or email us at manrealestate@manrealestateandlogisticsllc.com.'
    },
    {
      q: 'How does Expedited Business Transportation work?',
      a: 'Submit your pickup location, destination, cargo details, and delivery window on our Logistics page. Our dispatch team quotes your run directly, assigns a ready vehicle and driver, and keeps you updated through proof of delivery.'
    },
    {
      q: 'Where is Manrealestate and Logistics LLC located?',
      a: 'Our office is at 5334 Maywood Dr, Whitestown, Indiana 46075, and we coordinate furnished housing and expedited transportation across the United States. Reach us anytime at +1 (484) 406-5788.'
    }
  ]
};

function siteContent() {
  const saved = parseJson(setting('site_content', '{}'), {});
  return {
    ...DEFAULT_SITE_CONTENT,
    ...saved,
    heroSlides: Array.isArray(saved.heroSlides) && saved.heroSlides.length ? saved.heroSlides : DEFAULT_SITE_CONTENT.heroSlides,
    socialLinks: Array.isArray(saved.socialLinks) ? saved.socialLinks : DEFAULT_SITE_CONTENT.socialLinks,
    housingBullets: Array.isArray(saved.housingBullets) && saved.housingBullets.length ? saved.housingBullets : DEFAULT_SITE_CONTENT.housingBullets,
    logisticsBullets: Array.isArray(saved.logisticsBullets) && saved.logisticsBullets.length ? saved.logisticsBullets : DEFAULT_SITE_CONTENT.logisticsBullets,
    faqs: Array.isArray(saved.faqs) && saved.faqs.length ? saved.faqs : DEFAULT_SITE_CONTENT.faqs
  };
}

function meta() {
  const countries = all("SELECT * FROM countries WHERE code = 'US' ORDER BY name").map((c) => ({
    ...camel(c),
    paymentMethods: parseJson(c.payment_methods, []),
    languages: parseJson(c.languages, []),
    branches: all('SELECT id, name, city, address, phone, email FROM branches WHERE country_id = ? ORDER BY name', [c.id]).map(camel)
  }));
  const usLocations = all(
    `SELECT DISTINCT p.city, p.region AS state
     FROM properties p
     JOIN branches b ON b.id = p.branch_id
     JOIN countries c ON c.id = b.country_id
     WHERE c.code = 'US' AND p.listing_status = 'published' AND p.verification_status = 'verified' AND p.status IN ('available', 'reserved')
     ORDER BY p.region, p.city`
  );
  const cities = [...new Set(usLocations.map((r) => r.city).filter(Boolean))];
  const states = [...new Set(usLocations.map((r) => r.state).filter(Boolean))];
  return {
    orgName: setting('org_name', 'Manrealestate and Logistics LLC'),
    company: {
      name: setting('org_name', 'Manrealestate and Logistics LLC'),
      address: setting('org_address', '5334 Maywood Dr, Whitestown, Indiana 46075'),
      phone: setting('org_phone', '+1 (484) 406-5788'),
      email: setting('org_email', 'manrealestate@manrealestateandlogisticsllc.com'),
      whatsapp: setting('org_whatsapp', '+14844065788')
    },
    messaging: {
      smsPhone: setting('sms_phone', setting('org_phone', '+1 (484) 406-5788')),
      smsProvider: setting('sms_provider', 'direct_device'),
      smsTemplate: setting('sms_template', 'Hello Manrealestate and Logistics LLC, I need assistance with furnished housing or expedited freight.'),
      whatsapp: setting('org_whatsapp', '+14844065788'),
      whatsappTemplate: setting('whatsapp_template', 'Hello Manrealestate and Logistics LLC, I am reaching out regarding your housing / logistics services.'),
      twilioSid: setting('twilio_sid', ''),
      twilioFrom: setting('twilio_from', '')
    },
    siteContent: siteContent(),
    registrationOpen: false,
    ownerPortal: false,
    reportingCurrency: setting('reporting_currency', 'USD'),
    enquiryAutoReply: setting('enquiry_auto_reply', ''),
    countries,
    cities,
    states,
    categories: CATEGORIES,
    propertyTypes: TYPES,
    programmes: PROGRAMMES
  };
}

function cleanMembers(body) {
  const members = Array.isArray(body.members) ? body.members.slice(0, 12) : [];
  return members.map((m) => ({
    relationship: oneOf(m.relationship, RELATIONSHIPS, 'relationship'),
    ageBand: oneOf(m.ageBand || m.age_band, AGE_BANDS, 'age band'),
    notes: text(m.notes, 240)
  })).filter((m) => m.relationship);
}

function insertApplication(input, actor) {
  const branch = countryOfBranch(input.branchId);
  if (!branch) fail(400, 'Choose a branch.');
  const id = Number(run(
    `INSERT INTO applications (
      reference, user_id, branch_id, full_name, email, phone, id_type, id_ref, category, status,
      household_size, adults, children, income_monthly, currency, employment, current_housing,
      preferred_city, preferred_type, bedrooms_needed, budget, needs_transport, commute_note, urgency, accessibility_needs, narrative,
      property_interest_id, client_type, housing_tier, preferences, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'submitted', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [ref('MRL-REQ'), input.userId || null, input.branchId, input.fullName, input.email, input.phone || null,
      input.idType || null, input.idRef || null, input.category, input.householdSize, input.adults, input.children,
      input.income, branch.currency, input.employment, input.currentHousing, input.preferredCity, input.preferredType,
      input.bedrooms, input.budget, input.needsTransport ? 1 : 0, input.commuteNote || null, input.urgency, input.accessibility, input.narrative, input.propertyId || null,
      input.clientType || null, input.housingTier || null, JSON.stringify(input.preferences || []),
      nowIso(), nowIso()]
  ).lastInsertRowid);
  input.members.forEach((m) => run(
    'INSERT INTO household_members (application_id, relationship, age_band, notes_restricted) VALUES (?, ?, ?, ?)',
    [id, m.relationship, m.ageBand, m.notes || null]
  ));
  run('INSERT INTO consent_records (user_id, email, purpose, granted, created_at) VALUES (?, ?, ?, 1, ?)',
    [input.userId || null, input.email, 'Use details to coordinate furnished housing placement via Manrealestate and Logistics LLC.', nowIso()]);
  const app = get('SELECT reference, full_name FROM applications WHERE id = ?', [id]);
  if (['displaced_individual', 'displaced_family', 'emergency', 'insurance_company'].includes(input.category)) {
    const officer = get(
      `SELECT id FROM users WHERE status = 'active' AND role = 'super_admin' ORDER BY id LIMIT 1`
    );
    run(
      `INSERT INTO displacement_cases (reference, application_id, branch_id, officer_id, reason, previous_location, current_situation, immediate_needs, stage, next_follow_up, notes, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'intake', ?, ?, ?, ?)`,
      [ref('MRL-CASE'), id, input.branchId, officer?.id || null, input.category.replaceAll('_', ' '),
        input.currentHousing, input.currentHousing, input.accessibility || input.narrative,
        addDays(today(), input.urgency === 'emergency' ? 1 : 3),
        'Opened from website housing request. Admin team to coordinate placement.',
        nowIso(), nowIso()]
    );
  }
  if (input.needsTransport) {
    createTransportJob({
      type: 'move_in', branchId: input.branchId, name: input.fullName, email: input.email, phone: input.phone,
      userId: input.userId, pickup: input.currentHousing || input.preferredCity, dropoff: input.preferredCity,
      details: input.commuteNote || 'Client requested move-in or relocation transportation with housing.',
      urgency: input.urgency, currency: branch.currency, chargeTo: 'customer'
    });
  }
  notifyRole('super_admin', null, 'New housing request', `${app.full_name} · ${app.reference} (${input.preferredCity})`, 'application', `#/applications/${id}`);
  notifyRole('housing_officer', input.branchId, 'Application received', `${app.full_name} · ${app.reference}`, 'application', `#/applications/${id}`);
  audit(actor?.id || input.userId, 'application.create', 'application', id, `${app.reference} submitted via website.`, branch.id);
  return get('SELECT * FROM applications WHERE id = ?', [id]);
}

function readApplicationInput(body) {
  const whitestown = get("SELECT id FROM branches WHERE name = 'Whitestown' LIMIT 1");
  const branchId = num(body.branchId, { integer: true, min: 1, label: 'Branch' }) || whitestown?.id || get('SELECT id FROM branches ORDER BY id LIMIT 1').id;
  const category = oneOf(body.category || 'general', CATEGORIES, 'category');
  const householdSize = num(body.householdSize || 1, { required: true, integer: true, min: 1, max: 20, label: 'Household size' });
  const prefs = Array.isArray(body.preferences)
    ? body.preferences.map((p) => text(p, 60)).filter(Boolean).slice(0, 12)
    : (typeof body.preferences === 'string' && body.preferences ? body.preferences.split(',').map((p) => text(p, 60)).filter(Boolean) : []);
  return {
    branchId,
    category,
    clientType: text(body.clientType || category, 60),
    housingTier: text(body.housingTier, 40),
    preferences: prefs,
    fullName: text(body.fullName, 120, { required: true, label: 'Full name' }),
    email: emailOf(body.email),
    phone: text(body.phone, 40),
    idType: text(body.idType, 40),
    idRef: text(body.idRef, 60),
    householdSize,
    adults: num(body.adults, { integer: true, min: 0, max: 20, label: 'Adults' }) ?? 1,
    children: num(body.children, { integer: true, min: 0, max: 20, label: 'Children' }) ?? 0,
    income: num(body.income, { min: 0, label: 'Income' }),
    employment: text(body.employment, 120),
    currentHousing: text(body.currentHousing, 240),
    preferredCity: text(body.preferredCity, 80, { required: true, label: 'Preferred city' }),
    preferredType: body.preferredType ? oneOf(body.preferredType, TYPES, 'home type') : null,
    bedrooms: num(body.bedrooms ?? 2, { required: true, integer: true, min: 0, max: 12, label: 'Bedrooms' }),
    budget: num(body.budget ?? 0, { required: true, min: 0, label: 'Budget' }),
    urgency: oneOf(body.urgency || 'medium', URGENCIES, 'urgency'),
    accessibility: text(body.accessibility, 500),
    narrative: text(body.narrative, 1200, { required: true, label: 'Housing needs & details' }),
    needsTransport: body.needsTransport === true || body.needsTransport === 'true' || body.needsTransport === 'on',
    commuteNote: text(body.commuteNote, 400),
    propertyId: body.propertyId ? num(body.propertyId, { integer: true, min: 1, label: 'Property' }) : null,
    members: cleanMembers(body),
    consent: body.consent === true || body.consent === 'true' || body.consent === 'on'
  };
}

function invoiceDisplay(row) {
  const item = camel(row);
  if (['open', 'partial'].includes(item.status) && item.dueDate < today()) item.displayStatus = 'overdue';
  else item.displayStatus = item.status;
  return item;
}

function propertyWritable(body, existing) {
  const branchId = num(body.branchId ?? existing?.branch_id, { required: true, integer: true, min: 1, label: 'Branch' });
  const branch = countryOfBranch(branchId);
  if (!branch) fail(400, 'Choose a branch.');
  const status = oneOf(body.status ?? existing?.status ?? 'available', STATUSES, 'status');
  let listing = oneOf(body.listingStatus ?? existing?.listing_status ?? 'unpublished', ['published', 'unpublished'], 'listing');
  if (['occupied', 'maintenance', 'archived'].includes(status)) listing = 'unpublished';
  return {
    branchId,
    currency: branch.currency,
    title: text(body.title ?? existing?.title, 140, { required: true, label: 'Title' }),
    type: oneOf(body.type ?? existing?.type, TYPES, 'type'),
    programme: oneOf(body.programme ?? existing?.programme ?? 'commercial', PROGRAMMES, 'programme'),
    description: text(body.description ?? existing?.description, 2000),
    address: text(body.address ?? existing?.address, 180),
    city: text(body.city ?? existing?.city, 80, { required: true, label: 'City' }),
    region: text(body.region ?? existing?.region, 80),
    bedrooms: num(body.bedrooms ?? existing?.bedrooms, { required: true, integer: true, min: 0, max: 20, label: 'Bedrooms' }),
    bathrooms: num(body.bathrooms ?? existing?.bathrooms, { required: true, integer: true, min: 0, max: 20, label: 'Bathrooms' }),
    sizeSqm: num(body.sizeSqm ?? existing?.size_sqm, { integer: true, min: 0, max: 5000, label: 'Size' }),
    rentAmount: num(body.rentAmount ?? existing?.rent_amount, { required: true, min: 0, label: 'Rent' }),
    depositAmount: num(body.depositAmount ?? existing?.deposit_amount, { min: 0, label: 'Deposit' }) ?? 0,
    frequency: oneOf(body.frequency ?? existing?.frequency ?? 'monthly', FREQUENCIES, 'frequency'),
    tenure: oneOf(body.tenure ?? existing?.tenure ?? 'rental', ['rental', 'short_term', 'sale'], 'tenure'),
    status,
    listing,
    amenities: JSON.stringify(Array.isArray(body.amenities) ? body.amenities.map((a) => text(a, 40)).filter(Boolean).slice(0, 20) : parseJson(existing?.amenities, [])),
    accessibility: JSON.stringify(Array.isArray(body.accessibility) ? body.accessibility.map((a) => text(a, 40)).filter(Boolean).slice(0, 20) : parseJson(existing?.accessibility, [])),
    coverImage: text(body.coverImage ?? existing?.cover_image, 400),
    secondaryImage: text(body.secondaryImage, 400),
    featured: body.featured === undefined ? (existing?.featured ? 1 : 0) : (body.featured === true || body.featured === 'true' || body.featured === '1' || body.featured === 1 || body.featured === 'on' ? 1 : 0),
    ownerId: body.ownerId === '' ? null : (body.ownerId == null ? (existing?.owner_id ?? null) : num(body.ownerId, { integer: true, min: 1, label: 'Owner' })),
    modificationNote: text(body.modificationNote ?? existing?.modification_note, 500),
    modificationEstimate: body.modificationEstimate === '' || body.modificationEstimate == null
      ? (existing?.modification_estimate ?? null)
      : num(body.modificationEstimate, { min: 0, label: 'Modification estimate' })
  };
}

function mount(app) {
  app.get('/api/health', (req, res) => res.json({ ok: true, name: 'Manrealestate and Logistics LLC' }));

  const US_STATE_BY_CODE = {
    AL: 'Alabama', AK: 'Alaska', AZ: 'Arizona', AR: 'Arkansas', CA: 'California', CO: 'Colorado',
    CT: 'Connecticut', DE: 'Delaware', DC: 'District of Columbia', FL: 'Florida', GA: 'Georgia',
    HI: 'Hawaii', ID: 'Idaho', IL: 'Illinois', IN: 'Indiana', IA: 'Iowa', KS: 'Kansas',
    KY: 'Kentucky', LA: 'Louisiana', ME: 'Maine', MD: 'Maryland', MA: 'Massachusetts',
    MI: 'Michigan', MN: 'Minnesota', MS: 'Mississippi', MO: 'Missouri', MT: 'Montana',
    NE: 'Nebraska', NV: 'Nevada', NH: 'New Hampshire', NJ: 'New Jersey', NM: 'New Mexico',
    NY: 'New York', NC: 'North Carolina', ND: 'North Dakota', OH: 'Ohio', OK: 'Oklahoma',
    OR: 'Oregon', PA: 'Pennsylvania', RI: 'Rhode Island', SC: 'South Carolina', SD: 'South Dakota',
    TN: 'Tennessee', TX: 'Texas', UT: 'Utah', VT: 'Vermont', VA: 'Virginia', WA: 'Washington',
    WV: 'West Virginia', WI: 'Wisconsin', WY: 'Wyoming'
  };

  app.get('/api/public/geo/ip', asyncRoute(async (req, res) => {
    const vCity = req.headers['x-vercel-ip-city'] ? decodeURIComponent(String(req.headers['x-vercel-ip-city'])) : '';
    const vRegion = req.headers['x-vercel-ip-country-region'] ? String(req.headers['x-vercel-ip-country-region']).toUpperCase() : '';
    const vCountry = req.headers['x-vercel-ip-country'] ? String(req.headers['x-vercel-ip-country']).toUpperCase() : '';
    const vLat = req.headers['x-vercel-ip-latitude'] ? Number(req.headers['x-vercel-ip-latitude']) : null;
    const vLng = req.headers['x-vercel-ip-longitude'] ? Number(req.headers['x-vercel-ip-longitude']) : null;
    if (vCity || vRegion) {
      const state = US_STATE_BY_CODE[vRegion] || vRegion;
      const parts = [vCity, state, vCountry && vCountry !== 'US' ? vCountry : ''].filter(Boolean);
      return res.json({
        ok: true,
        source: 'network',
        city: vCity,
        state,
        stateCode: vRegion,
        country: vCountry || 'US',
        lat: Number.isFinite(vLat) ? vLat : null,
        lng: Number.isFinite(vLng) ? vLng : null,
        label: parts.join(', ')
      });
    }
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 3500);
      const r = await fetch('https://ipwho.is/', { signal: ctrl.signal });
      clearTimeout(timer);
      const d = await r.json().catch(() => null);
      if (d && d.success) {
        const state = d.region || US_STATE_BY_CODE[d.region_code] || '';
        const parts = [d.city, state, d.country_code && d.country_code !== 'US' ? d.country : ''].filter(Boolean);
        return res.json({
          ok: true,
          source: 'ip',
          city: d.city || '',
          state,
          stateCode: d.region_code || '',
          country: d.country_code || '',
          lat: typeof d.latitude === 'number' ? d.latitude : null,
          lng: typeof d.longitude === 'number' ? d.longitude : null,
          label: parts.join(', ')
        });
      }
    } catch { /* ignore fallback errors */ }
    res.json({ ok: false, label: '', city: '', state: '' });
  }));

  app.get('/api/public/geo/reverse', asyncRoute(async (req, res) => {
    const lat = Number(req.query.lat);
    const lon = Number(req.query.lon ?? req.query.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) {
      fail(400, 'Valid latitude and longitude are required.');
    }
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 5000);
      const r = await fetch(
        `https://nominatim.openstreetmap.org/reverse?format=jsonv2&addressdetails=1&lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lon)}`,
        {
          signal: ctrl.signal,
          headers: {
            'User-Agent': 'ManrealestateAndLogistics/1.0 (manrealestate@manrealestateandlogisticsllc.com)',
            'Accept-Language': 'en-US,en;q=0.9'
          }
        }
      );
      clearTimeout(timer);
      const d = await r.json().catch(() => null);
      const a = d?.address || {};
      const street = [a.house_number, a.road].filter(Boolean).join(' ');
      const city = a.city || a.town || a.village || a.suburb || a.hamlet || a.municipality || a.county || '';
      const state = a.state || '';
      const postcode = a.postcode || '';
      const countryCode = String(a.country_code || '').toUpperCase();
      const country = a.country || '';
      const compactParts = [street, city, state ? `${state}${postcode ? ` ${postcode}` : ''}` : postcode, countryCode && countryCode !== 'US' ? country : ''].filter(Boolean);
      const label = compactParts.join(', ') || d?.display_name || `${lat.toFixed(4)}, ${lon.toFixed(4)}`;
      return res.json({
        ok: true,
        source: 'gps',
        street,
        city,
        state,
        postcode,
        country: countryCode || country,
        lat,
        lng: lon,
        label
      });
    } catch {
      res.json({ ok: true, source: 'gps', city: '', state: '', lat, lng: lon, label: `${lat.toFixed(5)}, ${lon.toFixed(5)}` });
    }
  }));

  app.get('/api/public/geo/suggest', asyncRoute(async (req, res) => {
    const q = text(req.query.q, 100);
    if (!q || q.length < 2) return res.json({ suggestions: [] });
    const lat = Number(req.query.lat);
    const lon = Number(req.query.lon ?? req.query.lng);
    const viewbox = Number.isFinite(lat) && Number.isFinite(lon)
      ? `&viewbox=${(lon - 1.5).toFixed(3)},${(lat + 1.5).toFixed(3)},${(lon + 1.5).toFixed(3)},${(lat - 1.5).toFixed(3)}`
      : '';
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 4000);
      const r = await fetch(
        `https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1&countrycodes=us&limit=6&q=${encodeURIComponent(q)}${viewbox}`,
        {
          signal: ctrl.signal,
          headers: {
            'User-Agent': 'ManrealestateAndLogistics/1.0 (manrealestate@manrealestateandlogisticsllc.com)',
            'Accept-Language': 'en-US,en;q=0.9'
          }
        }
      );
      clearTimeout(timer);
      const items = await r.json().catch(() => []);
      const seen = new Set();
      const suggestions = (Array.isArray(items) ? items : []).map((item) => {
        const a = item.address || {};
        const city = a.city || a.town || a.village || a.suburb || a.hamlet || a.county || item.name || '';
        const state = a.state || '';
        const postcode = a.postcode || '';
        const street = [a.house_number, a.road].filter(Boolean).join(' ');
        const label = [street, city, state, postcode].filter(Boolean).join(', ') || item.display_name;
        return { label, city, state, postcode };
      }).filter((s) => {
        const key = s.label.toLowerCase();
        if (!key || seen.has(key)) return false;
        seen.add(key);
        return true;
      });
      return res.json({ suggestions });
    } catch {
      res.json({ suggestions: [] });
    }
  }));
  app.get('/api/public/version', (req, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    res.json({ version: getLocalLiveVersion() });
  });
  app.get('/api/public/meta', asyncRoute((req, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    res.json({ ...meta(), liveVersion: getLocalLiveVersion() });
  }));
  app.get('/api/public/site-content', asyncRoute((req, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    res.json(siteContent());
  }));

  app.patch('/api/admin/site-content', requirePerm('settings.manage'), asyncRoute(async (req, res) => {
    const current = siteContent();
    const body = req.body || {};
    const next = { ...current };
    const textFields = [
      'announcementText', 'heroBadge', 'heroTitleA', 'heroTitleB', 'heroLede', 'heroImage',
      'heroCtaPrimary', 'heroCtaSecondary', 'housingTitle', 'housingDesc',
      'logisticsTitle', 'logisticsDesc', 'ctaTitle', 'ctaSub',
      'aboutHeadline', 'aboutSummary', 'footerNote'
    ];
    textFields.forEach((k) => {
      if (body[k] !== undefined) next[k] = text(body[k], 600);
    });
    if (body.announcementEnabled !== undefined) {
      next.announcementEnabled = body.announcementEnabled === true || body.announcementEnabled === 'true' || body.announcementEnabled === 'on';
    }
    if (Array.isArray(body.housingBullets)) {
      next.housingBullets = body.housingBullets.map((s) => text(s, 180)).filter(Boolean).slice(0, 8);
    }
    if (Array.isArray(body.logisticsBullets)) {
      next.logisticsBullets = body.logisticsBullets.map((s) => text(s, 180)).filter(Boolean).slice(0, 8);
    }
    if (Array.isArray(body.heroSlides)) {
      next.heroSlides = body.heroSlides
        .map((s) => ({
          url: text(s?.url, 500),
          title: text(s?.title, 120),
          subtitle: text(s?.subtitle, 220),
          tag: text(s?.tag, 50)
        }))
        .filter((s) => s.url)
        .slice(0, 10);
    }
    if (Array.isArray(body.socialLinks)) {
      next.socialLinks = body.socialLinks
        .map((s) => ({
          platform: text(s?.platform || 'website', 30).toLowerCase(),
          url: text(s?.url, 400),
          label: text(s?.label, 60)
        }))
        .filter((s) => s.url)
        .slice(0, 12);
    }
    if (Array.isArray(body.faqs)) {
      next.faqs = body.faqs
        .map((f) => ({ q: text(f?.q, 240), a: text(f?.a, 1000) }))
        .filter((f) => f.q && f.a)
        .slice(0, 20);
    }
    run('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', ['site_content', JSON.stringify(next)]);
    audit(req.user.id, 'site_content.update', 'settings', null, 'Public website content updated.');
    await pushRealtimeChanges();
    res.json(next);
  }));

  app.post('/api/admin/site-content/reset', requirePerm('settings.manage'), asyncRoute(async (req, res) => {
    run('DELETE FROM settings WHERE key = ?', ['site_content']);
    audit(req.user.id, 'site_content.reset', 'settings', null, 'Public website content reset to defaults.');
    await pushRealtimeChanges();
    res.json(DEFAULT_SITE_CONTENT);
  }));

  app.get('/api/admin/overview', requirePerm('dashboard.view'), asyncRoute((req, res) => {
    const props = get(`
      SELECT
        COUNT(*) AS total,
        SUM(CASE WHEN status = 'available' AND listing_status = 'published' THEN 1 ELSE 0 END) AS available,
        SUM(CASE WHEN featured = 1 AND listing_status = 'published' THEN 1 ELSE 0 END) AS featured,
        SUM(CASE WHEN status = 'reserved' THEN 1 ELSE 0 END) AS reserved,
        SUM(CASE WHEN status = 'occupied' THEN 1 ELSE 0 END) AS occupied
      FROM properties WHERE status != 'archived'
    `);
    const reqs = get(`
      SELECT
        COUNT(*) AS total,
        SUM(CASE WHEN status IN ('submitted','under_review','info_requested','assessed') THEN 1 ELSE 0 END) AS open_count,
        SUM(CASE WHEN urgency IN ('emergency','high') AND status NOT IN ('declined','withdrawn','allocated') THEN 1 ELSE 0 END) AS urgent_count
      FROM applications
    `);
    const logistics = get(`
      SELECT
        COUNT(*) AS total,
        SUM(CASE WHEN status IN ('quote_requested','quoted','assigned','in_transit') THEN 1 ELSE 0 END) AS active_count,
        SUM(CASE WHEN status = 'delivered' THEN 1 ELSE 0 END) AS delivered_count
      FROM transport_jobs
    `);
    const enqs = get(`
      SELECT
        COUNT(*) AS total,
        SUM(CASE WHEN status = 'open' THEN 1 ELSE 0 END) AS open_count,
        SUM(CASE WHEN kind = 'owner_message' THEN 1 ELSE 0 END) AS owner_messages
      FROM enquiries
    `);
    const ownersCount = get('SELECT COUNT(*) AS count FROM owners').count;
    const casesOpen = get(`SELECT COUNT(*) AS count FROM displacement_cases WHERE stage NOT IN ('closed','permanent')`).count;

    const requestsByCategory = all('SELECT category, COUNT(*) AS count FROM applications GROUP BY category ORDER BY count DESC').map(camel);
    const logisticsByStatus = all('SELECT status, COUNT(*) AS count FROM transport_jobs GROUP BY status ORDER BY count DESC').map(camel);

    const recentRequests = all(
      `SELECT id, reference, full_name, email, phone, category, urgency, preferred_city, bedrooms_needed, budget, currency, status, created_at
       FROM applications ORDER BY id DESC LIMIT 6`
    ).map(camel);
    const recentLogistics = all(
      `SELECT id, reference, requester_name, pickup, dropoff, urgency, status, quoted_amount, currency, created_at
       FROM transport_jobs ORDER BY id DESC LIMIT 6`
    ).map(camel);
    const recentEnquiries = all(
      `SELECT e.id, e.kind, e.name, e.email, e.phone, e.subject, e.message, e.status, e.callback, e.sms_opt_in, e.created_at,
              p.title AS property_title, ou.full_name AS owner_name
       FROM enquiries e
       LEFT JOIN properties p ON p.id = e.property_id
       LEFT JOIN owners o ON o.id = p.owner_id
       LEFT JOIN users ou ON ou.id = o.user_id
       ORDER BY e.id DESC LIMIT 6`
    ).map(camel);

    res.json({
      kpis: {
        availableProperties: props.available || 0,
        totalProperties: props.total || 0,
        featuredProperties: props.featured || 0,
        openRequests: reqs.open_count || 0,
        urgentRequests: reqs.urgent_count || 0,
        activeLogistics: logistics.active_count || 0,
        deliveredLogistics: logistics.delivered_count || 0,
        openEnquiries: enqs.open_count || 0,
        ownerMessages: enqs.owner_messages || 0,
        ownersCount,
        casesOpen
      },
      requestsByCategory,
      logisticsByStatus,
      recentRequests,
      recentLogistics,
      recentEnquiries
    });
  }));

  app.get('/api/public/stats', asyncRoute((req, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    const homes = get(`SELECT COUNT(*) AS count FROM properties WHERE listing_status = 'published' AND verification_status = 'verified' AND status = 'available'`);
    const households = get(`SELECT COUNT(*) AS count FROM tenants WHERE status = 'active'`);
    const cities = get(`SELECT COUNT(DISTINCT city) AS count FROM properties WHERE listing_status = 'published'`);
    res.json({
      homes: homes.count, households: households.count, cities: cities.count,
      countries: get('SELECT COUNT(*) AS count FROM countries').count
    });
  }));

  app.get('/api/public/properties', asyncRoute((req, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    const where = ["c.code = 'US'", "p.listing_status = 'published'", "p.verification_status = 'verified'", "p.status IN ('available', 'reserved')"];
    const params = [];
    if (req.query.state) { where.push('LOWER(p.region) = LOWER(?)'); params.push(text(req.query.state, 80)); }
    if (req.query.city) { where.push('LOWER(p.city) = LOWER(?)'); params.push(text(req.query.city, 80)); }
    if (req.query.type) { where.push('p.type = ?'); params.push(oneOf(req.query.type, TYPES, 'type')); }
    if (req.query.programme) { where.push('p.programme = ?'); params.push(oneOf(req.query.programme, PROGRAMMES, 'programme')); }
    if (req.query.beds) { where.push('p.bedrooms >= ?'); params.push(num(req.query.beds, { integer: true, min: 0, label: 'Bedrooms' })); }
    if (req.query.baths) { where.push('p.bathrooms >= ?'); params.push(num(req.query.baths, { integer: true, min: 0, label: 'Bathrooms' })); }
    if (req.query.min) { where.push('p.rent_amount >= ?'); params.push(num(req.query.min, { min: 0, label: 'Minimum rent' })); }
    if (req.query.max) { where.push('p.rent_amount <= ?'); params.push(num(req.query.max, { min: 0, label: 'Maximum rent' })); }
    if (req.query.accessibility) { where.push('p.accessibility LIKE ?'); params.push(like(`"${req.query.accessibility}"`)); }
    if (req.query.furnished === '1' || req.query.furnished === 'on') {
      where.push("LOWER(p.amenities) LIKE '%furnished%'");
    }
    if (req.query.stepFree === '1' || req.query.stepFree === 'on') {
      where.push("(p.accessibility LIKE '%step_free%' OR p.accessibility LIKE '%wheelchair_entrance%' OR p.accessibility LIKE '%ground_floor%')");
    }
    if (req.query.nearTransit === '1' || req.query.nearTransit === 'on') {
      where.push('EXISTS (SELECT 1 FROM property_transit t WHERE t.property_id = p.id)');
    }
    if (req.query.q) {
      where.push('(p.title LIKE ? OR p.city LIKE ? OR p.region LIKE ? OR p.code LIKE ? OR p.description LIKE ?)');
      const q = like(req.query.q);
      params.push(q, q, q, q, q);
    }
    if (req.query.featured === '1') where.push('p.featured = 1');
    const orderMap = {
      rent_asc: 'p.rent_amount ASC, p.id DESC',
      rent_desc: 'p.rent_amount DESC, p.id DESC',
      rent: 'p.rent_amount ASC, p.id DESC',
      beds: 'p.bedrooms DESC, p.id DESC',
      newest: 'p.id DESC',
      featured: "CASE WHEN c.code = 'US' THEN 0 ELSE 1 END ASC, p.featured DESC, p.id DESC"
    };
    const order = orderMap[req.query.sort] || orderMap.featured;
    const page = pageParams(req);
    const total = get(`SELECT COUNT(*) AS count FROM properties p JOIN branches b ON b.id = p.branch_id JOIN countries c ON c.id = b.country_id WHERE ${where.join(' AND ')}`, params).count;
    const rows = all(
      `SELECT p.*, b.name AS branch_name, c.code AS country_code, c.name AS country_name,
              ou.full_name AS owner_name, o.organisation AS owner_organisation
       FROM properties p
       JOIN branches b ON b.id = p.branch_id
       JOIN countries c ON c.id = b.country_id
       LEFT JOIN owners o ON o.id = p.owner_id
       LEFT JOIN users ou ON ou.id = o.user_id
       WHERE ${where.join(' AND ')} ORDER BY ${order} LIMIT ? OFFSET ?`,
      [...params, page.pageSize, page.offset]
    ).map((row) => shapeProperty(row));
    res.json({ data: rows, total, ...page });
  }));

  app.get('/api/public/properties/:id', asyncRoute((req, res) => {
    const row = get(
      `SELECT p.*, b.name AS branch_name, b.address AS branch_address, b.phone AS branch_phone, b.email AS branch_email,
              c.code AS country_code, c.name AS country_name,
              o.organisation AS owner_org, ou.full_name AS owner_name, ou.phone AS owner_phone, ou.email AS owner_email,
              pt.name AS partner_name
       FROM properties p
       JOIN branches b ON b.id = p.branch_id
       JOIN countries c ON c.id = b.country_id
       LEFT JOIN owners o ON o.id = p.owner_id
       LEFT JOIN users ou ON ou.id = o.user_id
       LEFT JOIN partners pt ON pt.id = p.partner_id
       WHERE (p.id = ? OR p.code = ?) AND p.listing_status = 'published' AND p.verification_status = 'verified'
         AND p.status IN ('available', 'reserved')`,
      [req.params.id, req.params.id]
    );
    if (!row) fail(404, 'That property is not currently listed.');
    const images = all('SELECT url, caption FROM property_images WHERE property_id = ? ORDER BY sort_order', [row.id]).map(camel);
    const transit = all('SELECT mode, name, distance_m, note FROM property_transit WHERE property_id = ? ORDER BY distance_m', [row.id]).map(camel);
    const fallbackPhone = setting('org_phone', '+1 (484) 406-5788');
    const fallbackEmail = setting('org_email', OFFICIAL_EMAIL);
    const companyWhatsapp = setting('org_whatsapp', '+14844065788');
    const operatorContact = {
      name: setting('org_name', 'Manrealestate and Logistics LLC'),
      organisation: 'Housing Coordination Desk',
      role: 'Direct Coordination',
      phone: fallbackPhone,
      email: fallbackEmail,
      whatsapp: String(companyWhatsapp || fallbackPhone).replace(/[^\d+]/g, ''),
      verified: true,
      branchName: row.branch_name || 'Whitestown, IN',
      branchAddress: row.branch_address || setting('org_address', '5334 Maywood Dr, Whitestown, Indiana 46075'),
      companyPhone: fallbackPhone
    };
    const shaped = shapeProperty(row);
    delete shaped.ownerPhone;
    delete shaped.ownerEmail;
    delete shaped.ownerOrg;
    delete shaped.ownerName;
    res.json({ ...shaped, images, transit, operator: operatorContact, owner: operatorContact, health: undefined });
  }));

  app.post('/api/public/enquiries', asyncRoute(async (req, res) => {
    if (limited(`enq:${req.ip}`)) fail(429, 'Please wait a few minutes before sending another message.');
    const name = text(req.body.name, 120, { required: true, label: 'Name' });
    const email = emailOf(req.body.email);
    const message = text(req.body.message, 2000, { required: true, label: 'Message' });
    const propertyId = req.body.propertyId ? num(req.body.propertyId, { integer: true, min: 1, label: 'Property' }) : null;
    const propRow = propertyId ? get('SELECT branch_id, title, city FROM properties WHERE id = ?', [propertyId]) : null;
    const whitestown = get("SELECT id FROM branches WHERE name = 'Whitestown' LIMIT 1");
    const branchId = num(req.body.branchId, { integer: true, min: 1, label: 'Branch' })
      || propRow?.branch_id
      || whitestown?.id
      || get('SELECT id FROM branches ORDER BY id LIMIT 1').id;
    const kind = oneOf(req.body.kind || 'contact', ['contact', 'viewing', 'support', 'callback', 'owner_message', 'housing_enquiry'], 'topic');
    const needsTransport = req.body.needsTransport === true || req.body.needsTransport === 'true' || req.body.needsTransport === 'on';
    const callback = kind === 'callback' || req.body.callback === true || req.body.callback === 'on' || req.body.callback === 'true';
    const smsOptIn = req.body.smsOptIn === true || req.body.smsOptIn === 'true' || req.body.smsOptIn === 'on';
    const clientType = text(req.body.clientType, 60);
    const recipientType = text(req.body.recipientType || (kind === 'owner_message' ? 'owner' : 'organization'), 40);
    const auto = kind === 'owner_message'
      ? 'Your message has been delivered to the property owner and logged with Manrealestate and Logistics LLC. You can also text or call directly using the owner phone number shown.'
      : setting('enquiry_auto_reply', 'Thank you for reaching out to Manrealestate and Logistics LLC. Our team will contact you shortly.');
    const assignee = get(`SELECT id FROM users WHERE status = 'active' AND role = 'super_admin' ORDER BY id LIMIT 1`);
    const createdAt = nowIso();
    const defaultSubject = kind === 'owner_message'
      ? `Message to owner${propRow ? `: ${propRow.title}` : ''}`
      : kind === 'viewing'
        ? `Viewing / Enquiry${propRow ? `: ${propRow.title}` : ''}`
        : kind === 'housing_enquiry'
          ? `Property Enquiry${propRow ? `: ${propRow.title}` : ''}`
          : 'Website enquiry';
    const id = Number(run(
      `INSERT INTO enquiries (kind, user_id, name, email, phone, subject, message, property_id, branch_id, status, assignee_id, callback, whatsapp, needs_transport, auto_reply, client_type, recipient_type, sms_opt_in, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'open', ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [callback && kind === 'contact' ? 'callback' : kind, req.user?.id || null, name, email, text(req.body.phone, 40),
        text(req.body.subject, 140) || defaultSubject, message, propertyId, branchId, assignee?.id || null,
        callback ? 1 : 0, text(req.body.whatsapp, 40), needsTransport ? 1 : 0, auto, clientType || null, recipientType, smsOptIn ? 1 : 0, createdAt]
    ).lastInsertRowid);
    if (needsTransport) {
      createTransportJob({
        type: kind === 'viewing' ? 'viewing' : 'move_in',
        branchId, propertyId, name, email, phone: text(req.body.phone, 40), userId: req.user?.id,
        pickup: text(req.body.pickup, 180) || 'To be confirmed',
        dropoff: propRow ? `${propRow.title}, ${propRow.city}` : text(req.body.dropoff, 180),
        details: message, urgency: 'medium', currency: countryOfBranch(branchId)?.currency || 'USD', chargeTo: 'customer'
      });
    }
    const notifTitle = kind === 'owner_message' ? 'Direct message to property owner' : (callback ? 'Callback requested' : (kind === 'viewing' || kind === 'housing_enquiry' ? 'Property enquiry' : 'New website enquiry'));
    notifyRole('super_admin', null, notifTitle, `${name}${propRow ? ` (${propRow.title})` : ''}: ${message.slice(0, 120)}`, 'enquiry', '#/enquiries');
    await dispatchMultiChannelAlert({
      subject: `${notifTitle} — ${name}`,
      textBody: `From: ${name} (${email || 'no email'}${req.body.phone ? `, ${req.body.phone}` : ''})\n${propRow ? `Property: ${propRow.title} (${propRow.city})\n` : ''}Message:\n${message}`,
      clientEmail: email,
      clientName: name,
      clientConfirmBody: auto
    });
    res.status(201).json({ id, kind, message: auto, createdAt });
  }));

  app.post('/api/public/applications', asyncRoute(async (req, res) => {
    if (limited(`app:${req.ip}`)) fail(429, 'Please wait a few minutes before submitting again.');
    const input = readApplicationInput(req.body);
    if (!input.consent) fail(400, 'Please confirm consent so our team can coordinate your housing request.');
    input.userId = null;
    const appRow = insertApplication(input, null);
    const confirmMsg = `Your furnished housing request (${appRow.reference}) has been received. Our team at Manrealestate and Logistics LLC will review your needs and reach out promptly. For urgent placement call +1 (484) 406-5788.`;
    const summaryText = [
      `Reference: ${appRow.reference}`,
      `Client: ${input.fullName} (${input.email}${input.phone ? `, ${input.phone}` : ''})`,
      `Category: ${input.category} | Housing Tier: ${input.housingTier || 'any'} | Urgency: ${input.urgency}`,
      `Occupants: ${input.householdSize} (Adults: ${input.adults ?? '—'}, Children: ${input.children ?? '—'})`,
      `Current Location: ${input.currentHousing || 'Not specified'}`,
      `Preferred Location: ${input.preferredCity}`,
      `Property Type: ${input.preferredType || 'any'} | Bedrooms: ${input.bedrooms} | Monthly Budget: $${input.budget} ${appRow.currency || 'USD'}`,
      input.accessibility ? `Accessibility / Notes: ${input.accessibility}` : '',
      `Move-in Details:\n${input.narrative || ''}`
    ].filter(Boolean).join('\n');

    // Also place a copy directly into Admin Dashboard → Enquiries, Emails & Messages so every form submission appears there too
    const adminUser = get("SELECT id FROM users WHERE status = 'active' AND role = 'super_admin' ORDER BY id LIMIT 1");
    run(
      `INSERT INTO enquiries (kind, name, email, phone, subject, message, property_id, branch_id, status, assignee_id, needs_transport, auto_reply, client_type, recipient_type, created_at)
       VALUES ('housing_enquiry', ?, ?, ?, ?, ?, ?, ?, 'open', ?, ?, ?, ?, 'organization', ?)`,
      [input.fullName, input.email, input.phone || null, `Housing Request (${appRow.reference}) — ${input.preferredCity}`,
        summaryText, input.propertyId || null, input.branchId, adminUser?.id || null,
        input.needsTransport ? 1 : 0, confirmMsg, input.category, nowIso()]
    );

    await dispatchMultiChannelAlert({
      subject: `New Housing Request (${appRow.reference}) — ${input.fullName}`,
      textBody: summaryText,
      clientEmail: input.email,
      clientName: input.fullName,
      clientConfirmBody: confirmMsg
    });
    res.status(201).json({
      reference: appRow.reference,
      id: appRow.id,
      message: confirmMsg
    });
  }));

  app.post('/api/auth/login', asyncRoute(async (req, res) => {
    const email = emailOf(req.body.email || '');
    if (limited(`login:${req.ip}:${email}`)) fail(429, 'Too many sign-in attempts. Wait a few minutes.');
    const user = get('SELECT * FROM users WHERE email = ?', [email]);
    if (!user || user.status !== 'active' || !bcrypt.compareSync(String(req.body.password || ''), user.password_hash)) {
      fail(401, 'Email or password is incorrect.');
    }
    if (user.role !== 'super_admin') {
      fail(403, 'Only System Administrators sign in to the dashboard. Clients can submit housing or logistics requests directly on the website.');
    }
    setSession(res, user.id);
    const loginTime = nowIso();
    const loginIp = String(req.headers['x-forwarded-for'] || req.ip || 'Unknown').split(',')[0].trim();
    const loginCity = req.headers['x-vercel-ip-city'] ? decodeURIComponent(String(req.headers['x-vercel-ip-city'])) : '';
    const loginRegion = req.headers['x-vercel-ip-country-region'] ? String(req.headers['x-vercel-ip-country-region']) : '';
    const loginCountry = req.headers['x-vercel-ip-country'] ? String(req.headers['x-vercel-ip-country']) : '';
    const loginPlace = [loginCity, loginRegion, loginCountry].filter(Boolean).join(', ') || 'Direct / Local';
    const loginAgent = String(req.headers['user-agent'] || 'Unknown device').slice(0, 220);

    audit(user.id, 'auth.login', 'user', user.id, `System Administrator signed in from ${loginIp} (${loginPlace}).`);
    notify(user.id, 'Admin Dashboard Sign-In', `Signed in as ${user.email} from ${loginIp} (${loginPlace}).`, 'system', '#/notifications');

    // Always notify official email on every admin login
    const emailCfg = getIntegrationConfig({ maskSecrets: false }).email;
    const alertTo = emailCfg.adminTo || OFFICIAL_EMAIL;
    const loginSubject = `Admin Login Alert · Manrealestate and Logistics LLC`;
    const loginBody = [
      'A System Administrator just signed in to the Manrealestate and Logistics LLC Admin Dashboard.',
      '',
      `Account: ${user.email}`,
      `Name: ${user.full_name}`,
      `Time (UTC): ${loginTime}`,
      `IP Address: ${loginIp}`,
      `Location: ${loginPlace}`,
      `Device / Browser: ${loginAgent}`,
      '',
      'If this was not you, sign in immediately and change your admin password.'
    ].join('\n');

    if (emailCfg.enabled && alertTo) {
      await Promise.race([
        sendEmail({ to: alertTo, subject: loginSubject, textBody: loginBody, replyTo: OFFICIAL_EMAIL }).catch(() => {}),
        new Promise((resolve) => setTimeout(resolve, 6500))
      ]);
    } else {
      logComm('email', 'outbound', alertTo, loginSubject, loginBody, emailCfg.provider || 'smtp', 'queued_in_dashboard', 'Set SMTP_PASS in Vercel/Admin Settings to deliver live login alert emails.');
    }

    res.json({ user: userBundle(user) });
  }));

  app.post('/api/auth/logout', (req, res) => {
    clearSession(res);
    res.json({ ok: true });
  });

  app.get('/api/auth/me', requireAuth, asyncRoute((req, res) => {
    if (req.user.role !== 'super_admin') {
      clearSession(res);
      fail(403, 'System Administrator access required.');
    }
    const unread = get('SELECT COUNT(*) AS count FROM notifications WHERE user_id = ? AND read = 0', [req.user.id]).count;
    res.json({ user: { ...userBundle(req.user), unread } });
  }));

  app.post('/api/auth/register', asyncRoute((req, res) => {
    fail(403, 'Public accounts are not required. Please submit your housing or transportation request directly through the website.');
  }));

  app.post('/api/auth/forgot', asyncRoute((req, res) => {
    const email = emailOf(req.body.email || '');
    const user = get('SELECT * FROM users WHERE email = ?', [email]);
    if (user) {
      all(`SELECT id FROM users WHERE role = 'super_admin' AND status = 'active'`).forEach((admin) => {
        notify(admin.id, 'Password reset requested', `${user.full_name} asked to reset a password. Set a temporary one from Staff.`, 'security', '#/staff');
      });
      if (user.country_id) {
        all(`SELECT id FROM users WHERE role = 'country_manager' AND country_id = ? AND status = 'active'`, [user.country_id]).forEach((manager) => {
          notify(manager.id, 'Password reset requested', `${user.full_name} asked to reset a password.`, 'security', '#/staff');
        });
      }
      audit(user.id, 'auth.forgot', 'user', user.id, 'Password reset requested.');
    }
    res.json({ message: 'If that email has an account, your branch office can set a temporary password.' });
  }));

  app.post('/api/auth/password', requireAuth, asyncRoute(async (req, res) => {
    if (!bcrypt.compareSync(String(req.body.current || ''), req.user.password_hash)) fail(400, 'Current password is incorrect.');
    const next = passwordOk(req.body.next);
    run('UPDATE users SET password_hash = ? WHERE id = ?', [bcrypt.hashSync(next, 8), req.user.id]);
    audit(req.user.id, 'auth.password', 'user', req.user.id, 'Password changed.');
    await pushRealtimeChanges();
    res.json({ ok: true });
  }));

  app.get('/api/dashboard', requirePerm('dashboard.view'), asyncRoute((req, res) => {
    const from = req.query.from || `${today().slice(0, 7)}-01`;
    const to = req.query.to || today();
    res.json(buildDashboard(req.user, from, to));
  }));

  app.get('/api/search', requirePerm('search'), asyncRoute((req, res) => {
    const q = like(text(req.query.q, 80, { required: true, label: 'Search' }));
    const scope = branchScope(req.user, 'x');
    const properties = all(
      `SELECT id, code, title, city, status FROM properties x
       WHERE (title LIKE ? OR code LIKE ? OR city LIKE ?) AND ${scope.sql} ORDER BY id DESC LIMIT 6`,
      [q, q, q, ...scope.params]
    ).map(camel);
    const applications = hasPerm(req.user, 'applications.read') ? all(
      `SELECT id, reference, full_name, status FROM applications x
       WHERE (full_name LIKE ? OR reference LIKE ? OR email LIKE ?) AND ${scope.sql} ORDER BY id DESC LIMIT 6`,
      [q, q, q, ...scope.params]
    ).map(camel) : [];
    const tenants = hasPerm(req.user, 'tenants.read') ? all(
      `SELECT id, full_name, email, status FROM tenants x
       WHERE (full_name LIKE ? OR email LIKE ?) AND ${scope.sql} ORDER BY id DESC LIMIT 6`,
      [q, q, ...scope.params]
    ).map(camel) : [];
    const transport = all(
      `SELECT id, reference, requester_name, pickup, dropoff, status FROM transport_jobs
       WHERE reference LIKE ? OR requester_name LIKE ? OR pickup LIKE ? OR dropoff LIKE ? ORDER BY id DESC LIMIT 6`,
      [q, q, q, q]
    ).map(camel);
    const enquiries = all(
      `SELECT id, name, subject, kind, status FROM enquiries
       WHERE name LIKE ? OR subject LIKE ? OR message LIKE ? ORDER BY id DESC LIMIT 6`,
      [q, q, q]
    ).map(camel);
    res.json({ properties, applications, tenants, transport, enquiries });
  }));

  app.get('/api/notifications', requireAuth, asyncRoute((req, res) => {
    const rows = all('SELECT * FROM notifications WHERE user_id = ? ORDER BY id DESC LIMIT 30', [req.user.id]).map(camel);
    const unread = get('SELECT COUNT(*) AS count FROM notifications WHERE user_id = ? AND read = 0', [req.user.id]).count;
    res.json({ data: rows, unread });
  }));

  app.post('/api/notifications/read', requireAuth, asyncRoute((req, res) => {
    const ids = Array.isArray(req.body.ids) ? req.body.ids.map((id) => Number(id)).filter(Boolean) : [];
    if (!ids.length) run('UPDATE notifications SET read = 1 WHERE user_id = ?', [req.user.id]);
    else run(`UPDATE notifications SET read = 1 WHERE user_id = ? AND id IN (${ids.map(() => '?').join(',')})`, [req.user.id, ...ids]);
    res.json({ ok: true });
  }));

  app.get('/api/properties', requirePerm('properties.read'), asyncRoute((req, res) => {
    const where = [branchScope(req.user, 'p').sql];
    const params = [...branchScope(req.user, 'p').params];
    if (req.query.status) { where.push('p.status = ?'); params.push(oneOf(req.query.status, STATUSES, 'status')); }
    if (req.query.city) { where.push('p.city = ?'); params.push(text(req.query.city, 80)); }
    if (req.query.programme) { where.push('p.programme = ?'); params.push(oneOf(req.query.programme, PROGRAMMES, 'programme')); }
    if (req.query.listing) { where.push('p.listing_status = ?'); params.push(oneOf(req.query.listing, ['published', 'unpublished'], 'listing')); }
    if (req.query.verification) { where.push('p.verification_status = ?'); params.push(oneOf(req.query.verification, ['pending', 'verified', 'rejected'], 'verification')); }
    if (req.query.q) {
      where.push('(p.title LIKE ? OR p.code LIKE ? OR p.city LIKE ?)');
      const q = like(req.query.q); params.push(q, q, q);
    }
    const sortMap = { rent: 'p.rent_amount', city: 'p.city', beds: 'p.bedrooms', title: 'p.title', newest: 'p.id' };
    const sort = sortMap[req.query.sort] || 'p.id';
    const dir = req.query.dir === 'asc' ? 'ASC' : 'DESC';
    const total = get(`SELECT COUNT(*) AS count FROM properties p WHERE ${where.join(' AND ')}`, params).count;
    if (req.query.format === 'csv') {
      const data = all(`SELECT * FROM properties p WHERE ${where.join(' AND ')} ORDER BY ${sort} ${dir} LIMIT 2000`, params);
      return sendCsv(res, 'properties.csv', data, [
        { label: 'Code', value: (r) => r.code }, { label: 'Title', value: (r) => r.title },
        { label: 'City', value: (r) => r.city }, { label: 'Status', value: (r) => r.status },
        { label: 'Rent', value: (r) => r.rent_amount }, { label: 'Currency', value: (r) => r.currency },
        { label: 'Programme', value: (r) => r.programme }
      ]);
    }
    const page = pageParams(req);
    const data = all(
      `SELECT p.*, b.name AS branch_name, c.code AS country_code, u.full_name AS owner_name
       FROM properties p JOIN branches b ON b.id = p.branch_id JOIN countries c ON c.id = b.country_id
       LEFT JOIN owners o ON o.id = p.owner_id LEFT JOIN users u ON u.id = o.user_id
       WHERE ${where.join(' AND ')} ORDER BY ${sort} ${dir} LIMIT ? OFFSET ?`,
      [...params, page.pageSize, page.offset]
    ).map((row) => shapeProperty(row));
    res.json({ data, total, ...page });
  }));

  app.post('/api/properties', requirePerm('properties.write'), asyncRoute(async (req, res) => {
    const input = propertyWritable(req.body);
    guardBranch(req.user, input.branchId);
    if (input.listing === 'published' && !hasPerm(req.user, 'properties.publish')) fail(403, 'You cannot publish a listing.');
    const code = ref('MRL-PROP');
    const id = Number(run(
      `INSERT INTO properties (code, branch_id, owner_id, title, type, programme, description, address, city, region,
        bedrooms, bathrooms, size_sqm, rent_amount, currency, deposit_amount, frequency, tenure, status, listing_status,
        verification_status, accessibility, amenities, cover_image, featured, modification_note, modification_estimate, modification_noted_on, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'verified', ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [code, input.branchId, input.ownerId, input.title, input.type, input.programme, input.description, input.address, input.city, input.region,
        input.bedrooms, input.bathrooms, input.sizeSqm, input.rentAmount, input.currency, input.depositAmount, input.frequency, input.tenure,
        input.status, input.listing, input.accessibility, input.amenities, input.coverImage, input.featured, input.modificationNote, input.modificationEstimate,
        input.modificationEstimate ? today() : null, nowIso(), nowIso()]
    ).lastInsertRowid);
    if (input.coverImage) run('INSERT INTO property_images (property_id, url, caption, sort_order) VALUES (?, ?, ?, 0)', [id, input.coverImage, 'Cover']);
    if (input.secondaryImage) run('INSERT INTO property_images (property_id, url, caption, sort_order) VALUES (?, ?, ?, 1)', [id, input.secondaryImage, 'Interior']);
    audit(req.user.id, 'property.create', 'property', id, `${code} created.`);
    await pushRealtimeChanges();
    res.status(201).json(shapeProperty(get('SELECT * FROM properties WHERE id = ?', [id])));
  }));

  app.get('/api/properties/:id', requirePerm('properties.read'), asyncRoute((req, res) => {
    const row = get(
      `SELECT p.*, b.name AS branch_name, c.code AS country_code, c.id AS country_id, u.full_name AS owner_name
       FROM properties p JOIN branches b ON b.id = p.branch_id JOIN countries c ON c.id = b.country_id
       LEFT JOIN owners o ON o.id = p.owner_id LEFT JOIN users u ON u.id = o.user_id WHERE p.id = ?`,
      [req.params.id]
    );
    if (!row) fail(404, 'Property not found.');
    guardBranch(req.user, row.branch_id);
    const images = all('SELECT * FROM property_images WHERE property_id = ? ORDER BY sort_order', [row.id]).map(camel);
    const inspections = all(
      `SELECT i.*, u.full_name AS officer_name FROM inspections i JOIN users u ON u.id = i.officer_id
       WHERE i.property_id = ? ORDER BY i.inspected_on DESC`, [row.id]
    ).map(camel);
    const maintenance = all('SELECT id, reference, title, status, category, priority, created_at FROM maintenance_requests WHERE property_id = ? ORDER BY id DESC LIMIT 8', [row.id]).map(camel);
    res.json({ ...shapeProperty(row), images, inspections, maintenance, health: propertyHealth(row.id) });
  }));

  app.patch('/api/properties/:id', requirePerm('properties.write'), asyncRoute(async (req, res) => {
    const existing = get('SELECT * FROM properties WHERE id = ?', [req.params.id]);
    if (!existing) fail(404, 'Property not found.');
    guardBranch(req.user, existing.branch_id);
    const input = propertyWritable(req.body, existing);
    guardBranch(req.user, input.branchId);
    if (input.listing === 'published' && existing.verification_status !== 'verified') fail(400, 'Verify the home before publishing it.');
    if (input.listing !== existing.listing_status && !hasPerm(req.user, 'properties.publish')) fail(403, 'You cannot change the public listing.');
    run(
      `UPDATE properties SET branch_id=?, owner_id=?, title=?, type=?, programme=?, description=?, address=?, city=?, region=?,
        bedrooms=?, bathrooms=?, size_sqm=?, rent_amount=?, currency=?, deposit_amount=?, frequency=?, tenure=?, status=?, listing_status=?,
        accessibility=?, amenities=?, cover_image=?, featured=?, modification_note=?, modification_estimate=?, modification_noted_on=?, updated_at=? WHERE id=?`,
      [input.branchId, input.ownerId, input.title, input.type, input.programme, input.description, input.address, input.city, input.region,
        input.bedrooms, input.bathrooms, input.sizeSqm, input.rentAmount, input.currency, input.depositAmount, input.frequency, input.tenure,
        input.status, input.listing, input.accessibility, input.amenities, input.coverImage, input.featured, input.modificationNote, input.modificationEstimate,
        input.modificationNote ? (existing.modification_noted_on || today()) : existing.modification_noted_on, nowIso(), existing.id]
    );
    if (input.coverImage) {
      const firstImg = get('SELECT id FROM property_images WHERE property_id = ? ORDER BY sort_order LIMIT 1', [existing.id]);
      if (firstImg) run('UPDATE property_images SET url = ? WHERE id = ?', [input.coverImage, firstImg.id]);
      else run('INSERT INTO property_images (property_id, url, caption, sort_order) VALUES (?, ?, ?, 0)', [existing.id, input.coverImage, 'Cover']);
    }
    if (input.secondaryImage) {
      const imgs = all('SELECT id FROM property_images WHERE property_id = ? ORDER BY sort_order', [existing.id]);
      if (imgs[1]) run('UPDATE property_images SET url = ? WHERE id = ?', [input.secondaryImage, imgs[1].id]);
      else run('INSERT INTO property_images (property_id, url, caption, sort_order) VALUES (?, ?, ?, 1)', [existing.id, input.secondaryImage, 'Interior']);
    }
    audit(req.user.id, 'property.update', 'property', existing.id, `${existing.code} updated.`);
    await pushRealtimeChanges();
    res.json(shapeProperty(get('SELECT * FROM properties WHERE id = ?', [existing.id])));
  }));

  app.delete('/api/properties/:id', requirePerm('properties.write'), asyncRoute(async (req, res) => {
    const existing = get('SELECT * FROM properties WHERE id = ?', [req.params.id]);
    if (!existing) fail(404, 'Property not found.');
    run(`UPDATE properties SET status = 'archived', listing_status = 'unpublished', featured = 0, updated_at = ? WHERE id = ?`, [nowIso(), existing.id]);
    audit(req.user.id, 'property.archive', 'property', existing.id, `${existing.code} archived by admin.`);
    await pushRealtimeChanges();
    res.json({ ok: true });
  }));

  app.post('/api/properties/:id/verification', requirePerm('properties.write'), asyncRoute(async (req, res) => {
    const property = get('SELECT * FROM properties WHERE id = ?', [req.params.id]);
    if (!property) fail(404, 'Property not found.');
    guardBranch(req.user, property.branch_id);
    const decision = oneOf(req.body.decision, ['verified', 'rejected'], 'decision');
    const note = text(req.body.note, 400, { required: true, label: 'Note' });
    run(`UPDATE properties SET verification_status = ?, listing_status = CASE WHEN ? = 'rejected' THEN 'unpublished' ELSE listing_status END, updated_at = ? WHERE id = ?`,
      [decision, decision, nowIso(), property.id]);
    audit(req.user.id, 'property.verify', 'property', property.id, `${decision}: ${note}`);
    const owner = property.owner_id ? get('SELECT user_id FROM owners WHERE id = ?', [property.owner_id]) : null;
    if (owner) notify(owner.user_id, decision === 'verified' ? 'Home verified' : 'Home needs changes', note, 'property', '#/properties');
    res.json({ ok: true });
  }));

  app.post('/api/properties/:id/inspections', requirePerm('inspections.write'), asyncRoute((req, res) => {
    const property = get('SELECT * FROM properties WHERE id = ?', [req.params.id]);
    if (!property) fail(404, 'Property not found.');
    guardBranch(req.user, property.branch_id);
    const score = num(req.body.score, { required: true, integer: true, min: 0, max: 100, label: 'Score' });
    const findings = text(req.body.findings, 1000, { required: true, label: 'Findings' });
    const inspectedOn = text(req.body.inspectedOn, 10) || today();
    run('INSERT INTO inspections (property_id, officer_id, inspected_on, score, findings, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      [property.id, req.user.id, inspectedOn, score, findings, nowIso()]);
    audit(req.user.id, 'inspection.record', 'property', property.id, `Inspection score ${score}.`);
    res.status(201).json({ health: propertyHealth(property.id) });
  }));

  app.get('/api/applications', requirePerm('applications.read'), asyncRoute((req, res) => {
    const scope = branchScope(req.user, 'a');
    const where = [scope.sql];
    const params = [...scope.params];
    if (req.query.status) { where.push('a.status = ?'); params.push(text(req.query.status, 40)); }
    if (req.query.category) { where.push('a.category = ?'); params.push(oneOf(req.query.category, CATEGORIES, 'category')); }
    if (req.query.urgency) { where.push('a.urgency = ?'); params.push(oneOf(req.query.urgency, URGENCIES, 'urgency')); }
    if (req.query.q) {
      where.push('(a.full_name LIKE ? OR a.reference LIKE ? OR a.email LIKE ? OR a.preferred_city LIKE ?)');
      const q = like(req.query.q); params.push(q, q, q, q);
    }
    const total = get(`SELECT COUNT(*) AS count FROM applications a WHERE ${where.join(' AND ')}`, params).count;
    if (req.query.format === 'csv') {
      const data = all(`SELECT * FROM applications a WHERE ${where.join(' AND ')} ORDER BY a.id DESC LIMIT 2000`, params);
      return sendCsv(res, 'applications.csv', data, [
        { label: 'Reference', value: (r) => r.reference }, { label: 'Name', value: (r) => r.full_name },
        { label: 'Category', value: (r) => r.category }, { label: 'Status', value: (r) => r.status },
        { label: 'City', value: (r) => r.preferred_city }, { label: 'Budget', value: (r) => r.budget },
        { label: 'Currency', value: (r) => r.currency }
      ]);
    }
    const page = pageParams(req);
    const sort = req.query.sort === 'name' ? 'a.full_name' : req.query.sort === 'budget' ? 'a.budget' : 'a.id';
    const dir = req.query.dir === 'asc' ? 'ASC' : 'DESC';
    const data = all(
      `SELECT a.id, a.reference, a.full_name, a.category, a.status, a.urgency, a.preferred_city, a.budget, a.currency,
              a.household_size, a.bedrooms_needed, a.created_at, a.branch_id, b.name AS branch_name
       FROM applications a JOIN branches b ON b.id = a.branch_id
       WHERE ${where.join(' AND ')} ORDER BY ${sort} ${dir} LIMIT ? OFFSET ?`,
      [...params, page.pageSize, page.offset]
    ).map(camel);
    res.json({ data, total, ...page });
  }));

  app.post('/api/applications', requirePerm('applications.review'), asyncRoute((req, res) => {
    const input = readApplicationInput(req.body);
    if (!input.consent) fail(400, 'Record the household’s consent before saving.');
    guardBranch(req.user, input.branchId);
    const appRow = insertApplication(input, req.user);
    res.status(201).json(camel(appRow));
  }));

  app.get('/api/applications/:id', requirePerm('applications.read'), asyncRoute((req, res) => {
    const row = loadApplication(req.params.id);
    if (!row) fail(404, 'Application not found.');
    guardBranch(req.user, row.branch_id);
    if (['displaced_family', 'displaced_individual', 'special_needs', 'emergency'].includes(row.category)) {
      logCrossBorder(req.user, row.country_id, 'application', row.id, `sensitive application ${row.reference}`);
    }
    res.json(presentApplication(row, req.user));
  }));

  app.get('/api/applications/:id/matches', requirePerm('applications.read'), asyncRoute((req, res) => {
    const row = loadApplication(req.params.id);
    if (!row) fail(404, 'Application not found.');
    guardBranch(req.user, row.branch_id);
    res.json({
      data: matchApplication(row),
      note: 'These suggestions explain a possible fit. They do not approve, rank a person, or allocate a home.'
    });
  }));

  app.post('/api/applications/:id/review', requirePerm('applications.review'), asyncRoute((req, res) => {
    const row = loadApplication(req.params.id);
    if (!row) fail(404, 'Application not found.');
    guardBranch(req.user, row.branch_id);
    assertTransition(row, ['submitted', 'info_requested'], 'Begin review from a submitted application, or after the household replies.');
    run(`UPDATE applications SET status = 'under_review', assigned_officer_id = ?, updated_at = ? WHERE id = ?`, [req.user.id, nowIso(), row.id]);
    audit(req.user.id, 'application.review', 'application', row.id, `${req.user.full_name} started a human review.`);
    res.json({ ok: true });
  }));

  app.patch('/api/applications/:id/status', requirePerm('applications.review'), asyncRoute((req, res) => {
    const row = loadApplication(req.params.id);
    if (!row) fail(404, 'Housing request not found.');
    const status = oneOf(req.body.status, ['submitted', 'under_review', 'info_requested', 'assessed', 'approved', 'offered', 'allocated', 'declined', 'withdrawn'], 'status');
    const note = text(req.body.note, 600);
    run(`UPDATE applications SET status = ?, decision_reason = COALESCE(NULLIF(?, ''), decision_reason), assigned_officer_id = ?, updated_at = ? WHERE id = ?`,
      [status, note, req.user.id, nowIso(), row.id]);
    if (note) {
      run('INSERT INTO application_messages (application_id, author_id, author_name, author_role, body, created_at) VALUES (?, ?, ?, ?, ?, ?)',
        [row.id, req.user.id, req.user.full_name, req.user.role, note, nowIso()]);
    }
    audit(req.user.id, 'application.status', 'application', row.id, `Status changed to ${status}. ${note}`);
    res.json({ ok: true });
  }));

  app.post('/api/applications/:id/info-request', requirePerm('applications.review'), asyncRoute((req, res) => {
    const row = loadApplication(req.params.id);
    if (!row) fail(404, 'Application not found.');
    guardBranch(req.user, row.branch_id);
    const message = text(req.body.message, 1000, { required: true, label: 'Message' });
    run(`UPDATE applications SET status = 'info_requested', assigned_officer_id = ?, updated_at = ? WHERE id = ?`, [req.user.id, nowIso(), row.id]);
    run('INSERT INTO application_messages (application_id, author_id, author_name, author_role, body, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      [row.id, req.user.id, req.user.full_name, req.user.role, message, nowIso()]);
    if (row.user_id) notify(row.user_id, 'More information needed', message, 'application', `#/applications/${row.id}`);
    audit(req.user.id, 'application.info_request', 'application', row.id, message);
    res.json({ ok: true });
  }));

  app.post('/api/applications/:id/messages', requirePerm('applications.review'), asyncRoute((req, res) => {
    const row = loadApplication(req.params.id);
    if (!row) fail(404, 'Application not found.');
    guardBranch(req.user, row.branch_id);
    const body = text(req.body.body, 1000, { required: true, label: 'Message' });
    run('INSERT INTO application_messages (application_id, author_id, author_name, author_role, body, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      [row.id, req.user.id, req.user.full_name, req.user.role, body, nowIso()]);
    res.status(201).json({ ok: true });
  }));

  app.post('/api/applications/:id/assessment', requirePerm('applications.review'), asyncRoute((req, res) => {
    const row = loadApplication(req.params.id);
    if (!row) fail(404, 'Application not found.');
    guardBranch(req.user, row.branch_id);
    assertTransition(row, ['under_review', 'assessed', 'info_requested']);
    const affordability = oneOf(req.body.affordability, ['within_budget', 'stretched', 'above_budget'], 'affordability');
    const suitability = text(req.body.suitability, 300, { required: true, label: 'Suitability' });
    const summary = text(req.body.summary, 1200, { required: true, label: 'Summary' });
    if (summary.length < 20) fail(400, 'Write a short assessment a colleague can understand.');
    run('INSERT INTO assessments (application_id, officer_id, affordability, suitability, summary, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      [row.id, req.user.id, affordability, suitability, summary, nowIso()]);
    run(`UPDATE applications SET status = 'assessed', assigned_officer_id = ?, updated_at = ? WHERE id = ?`, [req.user.id, nowIso(), row.id]);
    audit(req.user.id, 'application.assessment', 'application', row.id, 'Needs assessment recorded. No decision was made by the system.');
    res.status(201).json({ ok: true });
  }));

  app.post('/api/applications/:id/decision', requirePerm('applications.decide'), asyncRoute((req, res) => {
    const row = loadApplication(req.params.id);
    if (!row) fail(404, 'Application not found.');
    guardBranch(req.user, row.branch_id);
    assertTransition(row, ['assessed'], 'Record an assessment before a decision.');
    if (!get('SELECT id FROM assessments WHERE application_id = ?', [row.id])) fail(400, 'An assessment is required before a decision.');
    const decision = oneOf(req.body.decision, ['approved', 'declined'], 'decision');
    const reason = text(req.body.reason, 1000, { required: true, label: 'Reason' });
    if (reason.length < 20) fail(400, 'Write the reason in a sentence a household could read.');
    run(`UPDATE applications SET status = ?, decision_reason = ?, decided_by = ?, decided_at = ?, updated_at = ? WHERE id = ?`,
      [decision, reason, req.user.id, nowIso(), nowIso(), row.id]);
    if (row.user_id) notify(row.user_id, decision === 'approved' ? 'Application approved' : 'Application update', reason, 'application', `#/applications/${row.id}`);
    audit(req.user.id, decision === 'approved' ? 'application.approve' : 'application.decline', 'application', row.id, reason, row.country_id);
    res.json({ ok: true });
  }));

  app.post('/api/applications/:id/allocate', requirePerm('applications.allocate'), asyncRoute((req, res) => {
    const row = loadApplication(req.params.id);
    if (!row) fail(404, 'Application not found.');
    guardBranch(req.user, row.branch_id);
    assertTransition(row, ['approved'], 'Approve the application before offering a home.');
    const property = get('SELECT * FROM properties WHERE id = ?', [req.body.propertyId]);
    if (!property) fail(404, 'Property not found.');
    if (property.status !== 'available' || property.verification_status !== 'verified') fail(400, 'Choose a verified home that is available.');
    const propertyCountry = countryOfBranch(property.branch_id);
    if (propertyCountry.id !== row.country_id) fail(400, 'Offer a home in the same country as the application.');
    const notes = text(req.body.notes, 500) || `Offer for ${property.title}. The household still has to accept.`;
    run('INSERT INTO allocations (application_id, property_id, officer_id, status, notes, offered_at) VALUES (?, ?, ?, ?, ?, ?)',
      [row.id, property.id, req.user.id, 'offered', notes, nowIso()]);
    run(`UPDATE properties SET status = 'reserved', updated_at = ? WHERE id = ?`, [nowIso(), property.id]);
    run(`UPDATE applications SET status = 'offered', updated_at = ? WHERE id = ?`, [nowIso(), row.id]);
    if (row.user_id) notify(row.user_id, 'A home has been offered', `${property.title} in ${property.city}. Accept or decline it in your application.`, 'application', `#/applications/${row.id}`);
    audit(req.user.id, 'application.allocate', 'application', row.id, notes, row.country_id);
    res.json({ ok: true });
  }));

  app.post('/api/allocations/:id/accept', requirePerm('applications.allocate'), asyncRoute((req, res) => {
    const allocation = get('SELECT * FROM allocations WHERE id = ?', [req.params.id]);
    if (!allocation) fail(404, 'Offer not found.');
    const appRow = loadApplication(allocation.application_id);
    guardBranch(req.user, appRow.branch_id);
    const result = acceptOffer({
      allocation,
      actor: req.user,
      startDate: text(req.body.startDate, 10) || undefined,
      endDate: text(req.body.endDate, 10) || undefined
    });
    res.json(result);
  }));

  app.post('/api/allocations/:id/decline', requirePerm('applications.allocate'), asyncRoute((req, res) => {
    const allocation = get('SELECT * FROM allocations WHERE id = ?', [req.params.id]);
    if (!allocation) fail(404, 'Offer not found.');
    const appRow = loadApplication(allocation.application_id);
    guardBranch(req.user, appRow.branch_id);
    declineOffer({ allocation, actor: req.user, reason: text(req.body.reason, 400, { required: true, label: 'Reason' }) });
    res.json({ ok: true });
  }));

  app.get('/api/cases', requirePerm('cases.read'), asyncRoute((req, res) => {
    const scope = branchScope(req.user, 'c');
    const where = [scope.sql];
    const params = [...scope.params];
    if (req.query.stage) { where.push('c.stage = ?'); params.push(text(req.query.stage, 40)); }
    if (req.query.q) { where.push('(c.reference LIKE ? OR a.full_name LIKE ?)'); const q = like(req.query.q); params.push(q, q); }
    const page = pageParams(req);
    const total = get(`SELECT COUNT(*) AS count FROM displacement_cases c LEFT JOIN applications a ON a.id = c.application_id WHERE ${where.join(' AND ')}`, params).count;
    const data = all(
      `SELECT c.*, a.full_name, a.reference AS application_reference, a.category, u.full_name AS officer_name
       FROM displacement_cases c
       LEFT JOIN applications a ON a.id = c.application_id
       LEFT JOIN users u ON u.id = c.officer_id
       WHERE ${where.join(' AND ')} ORDER BY c.next_follow_up IS NULL, c.next_follow_up, c.id DESC LIMIT ? OFFSET ?`,
      [...params, page.pageSize, page.offset]
    ).map((row) => {
      const item = camel(row);
      if (!canSeeSensitive(req.user)) item.notes = 'Case notes are limited to the housing and support team.';
      return item;
    });
    res.json({ data, total, ...page });
  }));

  app.patch('/api/cases/:id', requirePerm('cases.write'), asyncRoute((req, res) => {
    const row = get('SELECT c.*, b.country_id FROM displacement_cases c JOIN branches b ON b.id = c.branch_id WHERE c.id = ?', [req.params.id]);
    if (!row) fail(404, 'Case not found.');
    guardBranch(req.user, row.branch_id);
    const stage = oneOf(req.body.stage || row.stage, ['intake', 'temporary', 'transitioning', 'permanent', 'closed'], 'stage');
    const notes = text(req.body.notes ?? row.notes, 1000);
    const follow = text(req.body.nextFollowUp ?? row.next_follow_up, 10);
    run('UPDATE displacement_cases SET stage = ?, notes = ?, next_follow_up = ?, officer_id = ?, updated_at = ? WHERE id = ?',
      [stage, notes, follow || null, req.user.id, nowIso(), row.id]);
    logCrossBorder(req.user, row.country_id, 'case', row.id, `displacement case ${row.reference}`);
    audit(req.user.id, 'case.update', 'case', row.id, `Stage set to ${stage}.`, row.country_id);
    res.json({ ok: true });
  }));

  app.get('/api/tenants', requirePerm('tenants.read'), asyncRoute((req, res) => {
    const scope = branchScope(req.user, 't');
    const where = [scope.sql];
    const params = [...scope.params];
    if (req.query.status) { where.push('t.status = ?'); params.push(oneOf(req.query.status, ['active', 'exited'], 'status')); }
    if (req.query.q) { where.push('(t.full_name LIKE ? OR t.email LIKE ?)'); const q = like(req.query.q); params.push(q, q); }
    const total = get(`SELECT COUNT(*) AS count FROM tenants t WHERE ${where.join(' AND ')}`, params).count;
    if (req.query.format === 'csv') {
      const data = all(`SELECT * FROM tenants t WHERE ${where.join(' AND ')} ORDER BY t.full_name LIMIT 2000`, params);
      return sendCsv(res, 'tenants.csv', data, [
        { label: 'Name', value: (r) => r.full_name }, { label: 'Email', value: (r) => r.email },
        { label: 'Status', value: (r) => r.status }, { label: 'Move in', value: (r) => r.move_in }
      ]);
    }
    const page = pageParams(req);
    const data = all(
      `SELECT t.*, p.title AS property_title, p.city, l.reference AS lease_reference, l.end_date, l.rent_amount, l.currency, l.status AS lease_status
       FROM tenants t
       LEFT JOIN leases l ON l.tenant_id = t.id AND l.status IN ('active', 'expiring')
       LEFT JOIN properties p ON p.id = l.property_id
       WHERE ${where.join(' AND ')} ORDER BY t.full_name LIMIT ? OFFSET ?`,
      [...params, page.pageSize, page.offset]
    ).map(camel);
    res.json({ data, total, ...page });
  }));

  app.get('/api/tenants/:id', requirePerm('tenants.read'), asyncRoute((req, res) => {
    const tenant = get('SELECT * FROM tenants WHERE id = ?', [req.params.id]);
    if (!tenant) fail(404, 'Tenant not found.');
    guardBranch(req.user, tenant.branch_id);
    const leases = all(
      `SELECT l.*, p.title, p.city, p.code FROM leases l JOIN properties p ON p.id = l.property_id WHERE l.tenant_id = ? ORDER BY l.id DESC`,
      [tenant.id]
    ).map(camel);
    const invoices = all('SELECT * FROM invoices WHERE tenant_id = ? ORDER BY due_date DESC LIMIT 12', [tenant.id]).map(invoiceDisplay);
    const maintenance = all('SELECT * FROM maintenance_requests WHERE tenant_id = ? ORDER BY id DESC LIMIT 8', [tenant.id]).map(camel);
    res.json({ ...camel(tenant), leases, invoices, maintenance });
  }));

  app.post('/api/tenants/:id/exit', requirePerm('tenants.write'), asyncRoute((req, res) => {
    const tenant = get('SELECT * FROM tenants WHERE id = ?', [req.params.id]);
    if (!tenant) fail(404, 'Tenant not found.');
    guardBranch(req.user, tenant.branch_id);
    const reason = text(req.body.reason, 400, { required: true, label: 'Reason' });
    const lease = get(`SELECT * FROM leases WHERE tenant_id = ? AND status IN ('active', 'expiring') ORDER BY id DESC LIMIT 1`, [tenant.id]);
    if (lease) {
      run(`UPDATE leases SET status = 'ended' WHERE id = ?`, [lease.id]);
      run(`UPDATE properties SET status = 'available', listing_status = 'unpublished', updated_at = ? WHERE id = ?`, [nowIso(), lease.property_id]);
    }
    run(`UPDATE tenants SET status = 'exited' WHERE id = ?`, [tenant.id]);
    audit(req.user.id, 'tenancy.exit', 'tenant', tenant.id, reason);
    res.json({ ok: true });
  }));

  app.get('/api/leases', requirePerm('leases.read'), asyncRoute((req, res) => {
    const scope = branchScope(req.user, 'l');
    const where = [scope.sql];
    const params = [...scope.params];
    if (req.query.status) { where.push('l.status = ?'); params.push(text(req.query.status, 40)); }
    if (req.query.q) { where.push('(l.reference LIKE ? OR t.full_name LIKE ? OR p.title LIKE ?)'); const q = like(req.query.q); params.push(q, q, q); }
    const page = pageParams(req);
    const total = get(`SELECT COUNT(*) AS count FROM leases l JOIN tenants t ON t.id = l.tenant_id JOIN properties p ON p.id = l.property_id WHERE ${where.join(' AND ')}`, params).count;
    const data = all(
      `SELECT l.*, t.full_name, p.title, p.city FROM leases l
       JOIN tenants t ON t.id = l.tenant_id JOIN properties p ON p.id = l.property_id
       WHERE ${where.join(' AND ')} ORDER BY l.end_date LIMIT ? OFFSET ?`,
      [...params, page.pageSize, page.offset]
    ).map(camel);
    res.json({ data, total, ...page });
  }));

  app.post('/api/leases/:id/renew', requirePerm('leases.write'), asyncRoute((req, res) => {
    const lease = get('SELECT * FROM leases WHERE id = ?', [req.params.id]);
    if (!lease) fail(404, 'Lease not found.');
    guardBranch(req.user, lease.branch_id);
    const end = text(req.body.endDate, 10) || addDays(lease.end_date > today() ? lease.end_date : today(), 365);
    run(`UPDATE leases SET end_date = ?, status = 'active', signed_at = ? WHERE id = ?`, [end, nowIso(), lease.id]);
    audit(req.user.id, 'lease.renew', 'lease', lease.id, `Extended to ${end}.`);
    const tenant = get('SELECT user_id FROM tenants WHERE id = ?', [lease.tenant_id]);
    if (tenant?.user_id) notify(tenant.user_id, 'Lease extended', `Your agreement now runs to ${end}.`, 'tenancy', '#/tenancy');
    res.json({ ok: true, endDate: end });
  }));

  app.get('/api/invoices', requirePerm('finance.read'), asyncRoute((req, res) => {
    const scope = branchScope(req.user, 'i');
    const where = [scope.sql];
    const params = [...scope.params];
    if (req.query.currency) { where.push('i.currency = ?'); params.push(text(req.query.currency, 8)); }
    if (req.query.q) { where.push('(i.reference LIKE ? OR t.full_name LIKE ? OR i.period_label LIKE ?)'); const q = like(req.query.q); params.push(q, q, q); }
    if (req.query.status === 'overdue') {
      where.push(`i.status IN ('open', 'partial') AND i.due_date < ?`);
      params.push(today());
    } else if (req.query.status) {
      where.push('i.status = ?');
      params.push(oneOf(req.query.status, ['open', 'partial', 'paid', 'void'], 'status'));
    }
    const total = get(
      `SELECT COUNT(*) AS count FROM invoices i JOIN tenants t ON t.id = i.tenant_id WHERE ${where.join(' AND ')}`,
      params
    ).count;
    if (req.query.format === 'csv') {
      const data = all(
        `SELECT i.*, t.full_name FROM invoices i JOIN tenants t ON t.id = i.tenant_id WHERE ${where.join(' AND ')} ORDER BY i.due_date DESC LIMIT 2000`,
        params
      ).map((row) => ({ ...row, display_status: invoiceDisplay(row).displayStatus }));
      return sendCsv(res, 'invoices.csv', data, [
        { label: 'Reference', value: (r) => r.reference }, { label: 'Tenant', value: (r) => r.full_name },
        { label: 'Period', value: (r) => r.period_label }, { label: 'Amount', value: (r) => r.amount },
        { label: 'Balance', value: (r) => r.balance }, { label: 'Currency', value: (r) => r.currency },
        { label: 'Status', value: (r) => r.display_status }
      ]);
    }
    const page = pageParams(req);
    const data = all(
      `SELECT i.*, t.full_name AS tenant_name, p.title AS property_title
       FROM invoices i JOIN tenants t ON t.id = i.tenant_id
       JOIN leases l ON l.id = i.lease_id JOIN properties p ON p.id = l.property_id
       WHERE ${where.join(' AND ')} ORDER BY i.due_date DESC, i.id DESC LIMIT ? OFFSET ?`,
      [...params, page.pageSize, page.offset]
    ).map(invoiceDisplay);
    res.json({ data, total, ...page });
  }));

  app.post('/api/invoices/generate', requirePerm('finance.write'), asyncRoute((req, res) => {
    const scope = branchScope(req.user);
    const count = generateInvoices(req.user, scope.sql, scope.params);
    res.json({ created: count, message: count ? `${count} invoice${count === 1 ? '' : 's'} created for this month.` : 'This month’s invoices are already in place.' });
  }));

  app.post('/api/invoices/:id/payments', requirePerm('finance.write'), asyncRoute((req, res) => {
    const invoice = get('SELECT * FROM invoices WHERE id = ?', [req.params.id]);
    if (!invoice) fail(404, 'Invoice not found.');
    guardBranch(req.user, invoice.branch_id);
    const payment = recordPayment({
      invoice, amount: req.body.amount, method: oneOf(req.body.method, ['momo', 'bank', 'card', 'cash'], 'method'),
      provider: 'manual', user: req.user, note: text(req.body.note, 240)
    });
    res.status(201).json(camel(payment));
  }));

  app.post('/api/invoices/:id/adjust', requirePerm('finance.approve'), asyncRoute((req, res) => {
    const invoice = get('SELECT * FROM invoices WHERE id = ?', [req.params.id]);
    if (!invoice) fail(404, 'Invoice not found.');
    guardBranch(req.user, invoice.branch_id);
    const reason = text(req.body.reason, 300, { required: true, label: 'Reason' });
    const payment = recordPayment({
      invoice, amount: req.body.amount, method: 'adjustment', provider: 'adjustment', user: req.user, note: reason
    });
    audit(req.user.id, 'invoice.adjust', 'invoice', invoice.id, reason);
    res.json(camel(payment));
  }));

  app.post('/api/invoices/:id/void', requirePerm('finance.approve'), asyncRoute((req, res) => {
    const invoice = get('SELECT * FROM invoices WHERE id = ?', [req.params.id]);
    if (!invoice) fail(404, 'Invoice not found.');
    guardBranch(req.user, invoice.branch_id);
    if (invoice.status !== 'open') fail(400, 'Only an unpaid invoice with no payments can be voided. Use an adjustment for the rest.');
    const reason = text(req.body.reason, 300, { required: true, label: 'Reason' });
    run(`UPDATE invoices SET status = 'void', balance = 0 WHERE id = ?`, [invoice.id]);
    audit(req.user.id, 'invoice.void', 'invoice', invoice.id, reason);
    res.json({ ok: true });
  }));

  app.get('/api/expenses', requirePerm('finance.read'), asyncRoute((req, res) => {
    const scope = branchScope(req.user, 'e');
    const where = [scope.sql];
    const params = [...scope.params];
    if (req.query.status) { where.push('e.status = ?'); params.push(oneOf(req.query.status, ['pending', 'approved', 'rejected'], 'status')); }
    const page = pageParams(req);
    const total = get(`SELECT COUNT(*) AS count FROM expenses e WHERE ${where.join(' AND ')}`, params).count;
    const data = all(
      `SELECT e.*, p.title AS property_title, u.full_name AS requested_name
       FROM expenses e LEFT JOIN properties p ON p.id = e.property_id LEFT JOIN users u ON u.id = e.requested_by
       WHERE ${where.join(' AND ')} ORDER BY e.incurred_on DESC LIMIT ? OFFSET ?`,
      [...params, page.pageSize, page.offset]
    ).map(camel);
    res.json({ data, total, ...page });
  }));

  app.post('/api/expenses', requirePerm('finance.write'), asyncRoute((req, res) => {
    const branchId = num(req.body.branchId, { required: true, integer: true, min: 1, label: 'Branch' });
    guardBranch(req.user, branchId);
    const branch = countryOfBranch(branchId);
    const id = Number(run(
      `INSERT INTO expenses (branch_id, property_id, category, description, amount, currency, status, incurred_on, requested_by, created_at)
       VALUES (?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?)`,
      [branchId, req.body.propertyId ? num(req.body.propertyId, { integer: true, min: 1 }) : null,
        oneOf(req.body.category, ['maintenance', 'utilities', 'admin', 'acquisition', 'renovation', 'staff'], 'category'),
        text(req.body.description, 240, { required: true, label: 'Description' }),
        num(req.body.amount, { required: true, min: 0.01, label: 'Amount' }),
        branch.currency, text(req.body.incurredOn, 10) || today(), req.user.id, nowIso()]
    ).lastInsertRowid);
    audit(req.user.id, 'expense.create', 'expense', id, 'Expense submitted for approval.');
    res.status(201).json({ id });
  }));

  app.post('/api/expenses/:id/decision', requirePerm('finance.approve'), asyncRoute((req, res) => {
    const expense = get('SELECT * FROM expenses WHERE id = ?', [req.params.id]);
    if (!expense) fail(404, 'Expense not found.');
    guardBranch(req.user, expense.branch_id);
    const decision = oneOf(req.body.decision, ['approved', 'rejected'], 'decision');
    run('UPDATE expenses SET status = ?, approved_by = ? WHERE id = ?', [decision, req.user.id, expense.id]);
    audit(req.user.id, 'expense.decision', 'expense', expense.id, decision);
    res.json({ ok: true });
  }));

  app.get('/api/hardship', requirePerm('finance.read'), asyncRoute((req, res) => {
    const scope = branchScope(req.user, 'l');
    const data = all(
      `SELECT h.*, t.full_name, l.reference AS lease_reference, l.currency, p.title
       FROM hardship_arrangements h JOIN leases l ON l.id = h.lease_id
       JOIN tenants t ON t.id = l.tenant_id JOIN properties p ON p.id = l.property_id
       WHERE ${scope.sql} ORDER BY h.id DESC LIMIT 50`,
      scope.params
    ).map(camel);
    res.json({ data });
  }));

  app.post('/api/hardship/:id/decision', requirePerm('finance.approve'), asyncRoute((req, res) => {
    const row = get(
      `SELECT h.*, l.branch_id, l.tenant_id FROM hardship_arrangements h JOIN leases l ON l.id = h.lease_id WHERE h.id = ?`,
      [req.params.id]
    );
    if (!row) fail(404, 'Arrangement not found.');
    guardBranch(req.user, row.branch_id);
    const decision = oneOf(req.body.decision, ['approved', 'rejected'], 'decision');
    const note = text(req.body.note, 400) || row.note;
    run('UPDATE hardship_arrangements SET status = ?, approved_by = ?, note = ? WHERE id = ?', [decision, req.user.id, note, row.id]);
    const tenant = get('SELECT user_id FROM tenants WHERE id = ?', [row.tenant_id]);
    if (tenant?.user_id) notify(tenant.user_id, `Payment plan ${decision}`, 'Any unpaid balance stays visible on the account.', 'payment', '#/payments');
    audit(req.user.id, 'hardship.decision', 'lease', row.lease_id, `${decision}. ${note || ''}`);
    res.json({ ok: true });
  }));

  app.get('/api/maintenance', requirePerm('maintenance.read'), asyncRoute((req, res) => {
    const scope = branchScope(req.user, 'm');
    const where = [scope.sql];
    const params = [...scope.params];
    if (req.query.status) { where.push('m.status = ?'); params.push(text(req.query.status, 40)); }
    if (req.query.priority) { where.push('m.priority = ?'); params.push(oneOf(req.query.priority, ['low', 'medium', 'high', 'urgent'], 'priority')); }
    if (req.query.q) { where.push('(m.title LIKE ? OR m.reference LIKE ? OR p.title LIKE ?)'); const q = like(req.query.q); params.push(q, q, q); }
    const page = pageParams(req);
    const total = get(`SELECT COUNT(*) AS count FROM maintenance_requests m JOIN properties p ON p.id = m.property_id WHERE ${where.join(' AND ')}`, params).count;
    if (req.query.format === 'csv') {
      const data = all(`SELECT m.*, p.title AS property_title FROM maintenance_requests m JOIN properties p ON p.id = m.property_id WHERE ${where.join(' AND ')} ORDER BY m.id DESC LIMIT 2000`, params);
      return sendCsv(res, 'maintenance.csv', data, [
        { label: 'Reference', value: (r) => r.reference }, { label: 'Property', value: (r) => r.property_title },
        { label: 'Title', value: (r) => r.title }, { label: 'Status', value: (r) => r.status },
        { label: 'Priority', value: (r) => r.priority }, { label: 'Category', value: (r) => r.category }
      ]);
    }
    const data = all(
      `SELECT m.*, p.title AS property_title, p.city, t.full_name AS tenant_name, u.full_name AS assignee_name
       FROM maintenance_requests m JOIN properties p ON p.id = m.property_id
       LEFT JOIN tenants t ON t.id = m.tenant_id LEFT JOIN users u ON u.id = m.assignee_id
       WHERE ${where.join(' AND ')} ORDER BY m.id DESC LIMIT ? OFFSET ?`,
      [...params, page.pageSize, page.offset]
    ).map(camel);
    res.json({ data, total, ...page });
  }));

  app.post('/api/maintenance', requirePerm('maintenance.write'), asyncRoute((req, res) => {
    const property = get('SELECT * FROM properties WHERE id = ?', [req.body.propertyId]);
    if (!property) fail(404, 'Property not found.');
    guardBranch(req.user, property.branch_id);
    const id = Number(run(
      `INSERT INTO maintenance_requests (reference, property_id, tenant_id, branch_id, category, priority, title, description, status, assignee_id, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'submitted', ?, ?, ?)`,
      [ref('IH-MNT'), property.id, req.body.tenantId || null, property.branch_id,
        oneOf(req.body.category, ['plumbing', 'electrical', 'roofing', 'painting', 'structural', 'cleaning', 'security', 'accessibility'], 'category'),
        oneOf(req.body.priority || 'medium', ['low', 'medium', 'high', 'urgent'], 'priority'),
        text(req.body.title, 140, { required: true, label: 'Title' }), text(req.body.description, 1000),
        req.body.assigneeId || null, nowIso(), nowIso()]
    ).lastInsertRowid);
    audit(req.user.id, 'maintenance.create', 'maintenance', id, 'Request opened.');
    res.status(201).json({ id });
  }));

  app.patch('/api/maintenance/:id', requirePerm('maintenance.write'), asyncRoute((req, res) => {
    const row = get('SELECT * FROM maintenance_requests WHERE id = ?', [req.params.id]);
    if (!row) fail(404, 'Request not found.');
    guardBranch(req.user, row.branch_id);
    const status = oneOf(req.body.status || row.status, ['submitted', 'reviewed', 'assigned', 'scheduled', 'in_progress', 'completed', 'confirmed'], 'status');
    const assignee = req.body.assigneeId === undefined ? row.assignee_id : (req.body.assigneeId || null);
    if (assignee && !hasPerm(req.user, 'maintenance.assign') && assignee !== row.assignee_id) fail(403, 'You cannot assign this request.');
    run(
      `UPDATE maintenance_requests SET status = ?, assignee_id = ?, scheduled_for = ?, cost = ?, completed_at = ?, updated_at = ? WHERE id = ?`,
      [status, assignee, text(req.body.scheduledFor ?? row.scheduled_for, 10) || null,
        req.body.cost == null || req.body.cost === '' ? row.cost : num(req.body.cost, { min: 0, label: 'Cost' }),
        status === 'completed' || status === 'confirmed' ? (row.completed_at || nowIso()) : row.completed_at,
        nowIso(), row.id]
    );
    const tenant = row.tenant_id ? get('SELECT user_id FROM tenants WHERE id = ?', [row.tenant_id]) : null;
    if (tenant?.user_id) notify(tenant.user_id, 'Maintenance update', `${row.title} is now ${status.replaceAll('_', ' ')}.`, 'maintenance', '#/maintenance');
    audit(req.user.id, 'maintenance.update', 'maintenance', row.id, status);
    res.json({ ok: true });
  }));

  app.get('/api/owners', requirePerm('owners.read'), asyncRoute((req, res) => {
    const scope = branchScope(req.user, 'o');
    const data = all(
      `SELECT o.*, u.full_name, u.email, u.phone, b.name AS branch_name,
        (SELECT COUNT(*) FROM properties p WHERE p.owner_id = o.id AND p.status != 'archived') AS properties
       FROM owners o JOIN users u ON u.id = o.user_id LEFT JOIN branches b ON b.id = o.branch_id WHERE ${scope.sql} ORDER BY u.full_name`,
      scope.params
    ).map(camel);
    res.json({ data });
  }));

  app.post('/api/owners', requirePerm('owners.write'), asyncRoute((req, res) => {
    const fullName = text(req.body.fullName, 120, { required: true, label: 'Owner name' });
    const email = emailOf(req.body.email);
    const phone = text(req.body.phone, 40, { required: true, label: 'Phone number' });
    const organisation = text(req.body.organisation, 140) || null;
    const feePercent = num(req.body.feePercent ?? 8, { min: 0, max: 50, label: 'Management fee' });
    const whitestown = get("SELECT id, country_id FROM branches WHERE name = 'Whitestown' LIMIT 1");
    const branchId = num(req.body.branchId, { integer: true, min: 1, label: 'Branch' }) || whitestown?.id || get('SELECT id FROM branches ORDER BY id LIMIT 1').id;
    const branch = countryOfBranch(branchId);
    if (get('SELECT id FROM users WHERE email = ?', [email])) fail(409, 'An owner or user with that email already exists.');
    const userId = Number(run(
      `INSERT INTO users (email, password_hash, full_name, phone, role, branch_id, country_id, status, created_at)
       VALUES (?, ?, ?, ?, 'owner', ?, ?, 'active', ?)`,
      [email, bcrypt.hashSync(`Owner${Date.now()}a`, 8), fullName, phone, branchId, branch?.id || null, nowIso()]
    ).lastInsertRowid);
    const ownerId = Number(run(
      `INSERT INTO owners (user_id, organisation, branch_id, fee_percent, created_at) VALUES (?, ?, ?, ?, ?)`,
      [userId, organisation, branchId, feePercent, nowIso()]
    ).lastInsertRowid);
    audit(req.user.id, 'owner.create', 'owner', ownerId, `Owner ${fullName} added.`);
    res.status(201).json({ id: ownerId });
  }));

  app.patch('/api/owners/:id', requirePerm('owners.write'), asyncRoute((req, res) => {
    const owner = get('SELECT o.*, u.full_name, u.email, u.phone FROM owners o JOIN users u ON u.id = o.user_id WHERE o.id = ?', [req.params.id]);
    if (!owner) fail(404, 'Owner not found.');
    const fullName = text(req.body.fullName ?? owner.full_name, 120, { required: true, label: 'Owner name' });
    const email = emailOf(req.body.email ?? owner.email);
    const phone = text(req.body.phone ?? owner.phone, 40, { required: true, label: 'Phone number' });
    const organisation = req.body.organisation === undefined ? owner.organisation : (text(req.body.organisation, 140) || null);
    const feePercent = req.body.feePercent === undefined || req.body.feePercent === '' ? owner.fee_percent : num(req.body.feePercent, { min: 0, max: 50, label: 'Fee' });
    const dupe = get('SELECT id FROM users WHERE email = ? AND id != ?', [email, owner.user_id]);
    if (dupe) fail(409, 'Another record already uses that email.');
    run('UPDATE users SET full_name = ?, email = ?, phone = ? WHERE id = ?', [fullName, email, phone, owner.user_id]);
    run('UPDATE owners SET organisation = ?, fee_percent = ? WHERE id = ?', [organisation, feePercent, owner.id]);
    audit(req.user.id, 'owner.update', 'owner', owner.id, `Owner ${fullName} updated.`);
    res.json({ ok: true });
  }));

  app.get('/api/owners/:id/statement', requirePerm('owners.read'), asyncRoute((req, res) => {
    const owner = get('SELECT o.*, u.full_name, u.email FROM owners o JOIN users u ON u.id = o.user_id WHERE o.id = ?', [req.params.id]);
    if (!owner) fail(404, 'Owner not found.');
    guardBranch(req.user, owner.branch_id);
    res.json(ownerStatement(owner, req.query.from || `${today().slice(0, 4)}-01-01`, req.query.to || today()));
  }));

  app.get('/api/staff', requirePerm('staff.read'), asyncRoute((req, res) => {
    const scope = branchScope(req.user, 'u');
    const roles = ['super_admin', 'managing_director', 'country_manager', 'property_manager', 'housing_officer', 'finance_officer', 'maintenance_officer', 'social_support', 'staff'];
    const data = all(
      `SELECT u.id, u.full_name, u.email, u.phone, u.role, u.status, u.branch_id, u.country_id, b.name AS branch_name
       FROM users u LEFT JOIN branches b ON b.id = u.branch_id
       WHERE u.role IN (${roles.map(() => '?').join(',')}) AND ${scope.sql}
       ORDER BY u.full_name`,
      [...roles, ...scope.params]
    ).map((row) => ({ ...camel(row), roleLabel: ROLE_LABELS[row.role] }));
    res.json({ data });
  }));

  app.post('/api/staff', requirePerm('staff.write'), asyncRoute((req, res) => {
    const role = oneOf(req.body.role, ['country_manager', 'property_manager', 'housing_officer', 'finance_officer', 'maintenance_officer', 'social_support', 'dispatch_officer', 'staff', 'managing_director'], 'role');
    if (req.user.role !== 'super_admin' && ['country_manager', 'managing_director'].includes(role)) {
      fail(403, 'Only a super administrator can create that role.');
    }
    const email = emailOf(req.body.email);
    if (get('SELECT id FROM users WHERE email = ?', [email])) fail(409, 'That email is already in use.');
    const branchId = role === 'managing_director' ? null : num(req.body.branchId, { required: true, integer: true, min: 1, label: 'Branch' });
    if (branchId) guardBranch(req.user, branchId);
    const branch = branchId ? countryOfBranch(branchId) : null;
    const temp = text(req.body.password, 80) || `Welcome${Math.floor(1000 + Math.random() * 9000)}a`;
    passwordOk(temp);
    const id = Number(run(
      `INSERT INTO users (email, password_hash, full_name, phone, role, branch_id, country_id, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'active', ?)`,
      [email, bcrypt.hashSync(temp, 8), text(req.body.fullName, 120, { required: true, label: 'Name' }), text(req.body.phone, 40),
        role, branchId, branch?.id || null, nowIso()]
    ).lastInsertRowid);
    audit(req.user.id, 'staff.create', 'user', id, `${email} joined as ${role}.`);
    res.status(201).json({ id, temporaryPassword: temp });
  }));

  app.post('/api/staff/:id/reset', requirePerm('staff.write'), asyncRoute((req, res) => {
    const target = get('SELECT * FROM users WHERE id = ?', [req.params.id]);
    if (!target) fail(404, 'Person not found.');
    if (target.role === 'super_admin' || (req.user.role !== 'super_admin' && ['managing_director', 'country_manager'].includes(target.role))) {
      fail(403, 'You cannot reset that account.');
    }
    if (target.branch_id) guardBranch(req.user, target.branch_id);
    const temp = `Reset${Math.floor(1000 + Math.random() * 9000)}a`;
    run('UPDATE users SET password_hash = ? WHERE id = ?', [bcrypt.hashSync(temp, 8), target.id]);
    audit(req.user.id, 'staff.reset', 'user', target.id, 'Temporary password issued.');
    res.json({ temporaryPassword: temp });
  }));

  app.post('/api/staff/:id/status', requirePerm('staff.write'), asyncRoute((req, res) => {
    const target = get('SELECT * FROM users WHERE id = ?', [req.params.id]);
    if (!target) fail(404, 'Person not found.');
    if (target.id === req.user.id) fail(400, 'You cannot disable your own account.');
    if (target.branch_id) guardBranch(req.user, target.branch_id);
    const status = oneOf(req.body.status, ['active', 'disabled'], 'status');
    run('UPDATE users SET status = ? WHERE id = ?', [status, target.id]);
    audit(req.user.id, 'staff.status', 'user', target.id, status);
    res.json({ ok: true });
  }));

  app.get('/api/enquiries', requirePerm('enquiries.read'), asyncRoute((req, res) => {
    const scope = branchScope(req.user, 'e');
    const page = pageParams(req);
    const where = [scope.sql];
    const params = [...scope.params];
    if (req.query.status) { where.push('e.status = ?'); params.push(text(req.query.status, 20)); }
    if (req.query.kind) { where.push('e.kind = ?'); params.push(text(req.query.kind, 30)); }
    if (req.query.q) {
      where.push('(e.name LIKE ? OR e.email LIKE ? OR e.subject LIKE ? OR e.message LIKE ?)');
      const q = like(req.query.q);
      params.push(q, q, q, q);
    }
    const total = get(`SELECT COUNT(*) AS count FROM enquiries e WHERE ${where.join(' AND ')}`, params).count;
    const data = all(
      `SELECT e.*, p.title AS property_title, p.code AS property_code, ou.full_name AS owner_name
       FROM enquiries e
       LEFT JOIN properties p ON p.id = e.property_id
       LEFT JOIN owners o ON o.id = p.owner_id
       LEFT JOIN users ou ON ou.id = o.user_id
       WHERE ${where.join(' AND ')} ORDER BY e.id DESC LIMIT ? OFFSET ?`,
      [...params, page.pageSize, page.offset]
    ).map(camel);
    res.json({ data, total, ...page });
  }));

  app.post('/api/enquiries/:id/reply', requirePerm('enquiries.reply'), asyncRoute(async (req, res) => {
    const row = get('SELECT * FROM enquiries WHERE id = ?', [req.params.id]);
    if (!row) fail(404, 'Enquiry not found.');
    if (row.branch_id) guardBranch(req.user, row.branch_id);
    const reply = text(req.body.reply, 2000, { required: true, label: 'Reply' });
    run(`UPDATE enquiries SET reply = ?, replied_by = ?, status = 'replied' WHERE id = ?`, [reply, req.user.id, row.id]);
    if (row.user_id) notify(row.user_id, 'Reply to your message', reply, 'support', '#/support');
    let emailSent = false;
    const cfg = getIntegrationConfig({ maskSecrets: false }).email;
    if (cfg.enabled && row.email) {
      try {
        await sendEmail({
          to: row.email,
          replyTo: OFFICIAL_EMAIL,
          subject: `Re: ${row.subject || 'Your enquiry with Manrealestate and Logistics LLC'}`,
          textBody: `Hello ${row.name || 'there'},\n\n${reply}\n\nBest regards,\nManrealestate and Logistics LLC\n5334 Maywood Dr, Whitestown, Indiana 46075\nEmail: ${OFFICIAL_EMAIL}\nPhone: +1 (484) 406-5788`
        });
        emailSent = true;
      } catch { /* failure already recorded in communication_logs */ }
    }
    audit(req.user.id, 'enquiry.reply', 'enquiry', row.id, reply.slice(0, 180));
    await pushRealtimeChanges();
    res.json({ ok: true, emailSent });
  }));

  app.patch('/api/enquiries/:id/status', requirePerm('enquiries.reply'), asyncRoute(async (req, res) => {
    const row = get('SELECT * FROM enquiries WHERE id = ?', [req.params.id]);
    if (!row) fail(404, 'Enquiry not found.');
    const status = oneOf(req.body.status, ['open', 'replied', 'closed'], 'status');
    run('UPDATE enquiries SET status = ? WHERE id = ?', [status, row.id]);
    audit(req.user.id, 'enquiry.status', 'enquiry', row.id, `Marked ${status}.`);
    await pushRealtimeChanges();
    res.json({ ok: true });
  }));

  app.delete('/api/enquiries/:id', requirePerm('enquiries.reply'), asyncRoute((req, res) => {
    const row = get('SELECT * FROM enquiries WHERE id = ?', [req.params.id]);
    if (!row) fail(404, 'Enquiry not found.');
    run('DELETE FROM enquiries WHERE id = ?', [row.id]);
    audit(req.user.id, 'enquiry.delete', 'enquiry', row.id, `Deleted enquiry from ${row.name}.`);
    res.json({ ok: true });
  }));

  app.get('/api/impact', requirePerm('impact.view'), asyncRoute((req, res) => {
    const scope = branchScope(req.user, 'x');
    const housed = get(`SELECT COUNT(*) AS count FROM tenants x WHERE status = 'active' AND ${scope.sql}`, scope.params).count;
    const days = get(
      `SELECT AVG(julianday(al.responded_at) - julianday(a.created_at)) AS days
       FROM allocations al JOIN applications a ON a.id = al.application_id
       WHERE al.status = 'completed' AND al.responded_at IS NOT NULL AND ${scope.sql.replaceAll('x.branch_id', 'a.branch_id')}`,
      scope.params
    );
    const stages = all(`SELECT stage, COUNT(*) AS count FROM displacement_cases x WHERE ${scope.sql} GROUP BY stage`, scope.params).map(camel);
    const programmes = all(
      `SELECT programme, currency, status, COUNT(*) AS count, AVG(rent_amount) AS avg_rent
       FROM properties x WHERE status != 'archived' AND ${scope.sql} GROUP BY programme, currency, status`,
      scope.params
    ).map(camel);
    const fairness = all(
      `SELECT category,
         COUNT(*) AS total,
         SUM(CASE WHEN status IN ('approved','offered','allocated') THEN 1 ELSE 0 END) AS approved,
         SUM(CASE WHEN status = 'declined' THEN 1 ELSE 0 END) AS declined,
         AVG(CASE WHEN decided_at IS NOT NULL THEN julianday(decided_at) - julianday(created_at) END) AS avg_days
       FROM applications x WHERE ${scope.sql} GROUP BY category`,
      scope.params
    ).map(camel);
    res.json({
      householdsHoused: housed,
      avgDaysToAllocation: days?.days == null ? null : Math.round(days.days),
      stages,
      programmes,
      fairness,
      note: 'Impact figures are counted separately from rent. Subsidised and sponsored homes are not added to commercial revenue.'
    });
  }));

  app.get('/api/reports', requirePerm('reports.view'), asyncRoute((req, res) => {
    const from = req.query.from || `${today().slice(0, 4)}-01-01`;
    const to = req.query.to || today();
    res.json(buildDashboard(req.user, from, to));
  }));

  app.get('/api/audit', requirePerm('audit.view'), asyncRoute((req, res) => {
    const where = ['1=1'];
    const params = [];
    if (req.user.role === 'country_manager') {
      where.push('(a.country_id = ? OR a.country_id IS NULL)');
      params.push(req.user.country_id);
    }
    if (req.query.q) { where.push('(a.action LIKE ? OR a.detail LIKE ?)'); const q = like(req.query.q); params.push(q, q); }
    const page = pageParams(req);
    const total = get(`SELECT COUNT(*) AS count FROM audit_logs a WHERE ${where.join(' AND ')}`, params).count;
    const data = all(
      `SELECT a.*, u.full_name AS actor_name FROM audit_logs a LEFT JOIN users u ON u.id = a.actor_id
       WHERE ${where.join(' AND ')} ORDER BY a.id DESC LIMIT ? OFFSET ?`,
      [...params, page.pageSize, page.offset]
    ).map(camel);
    res.json({ data, total, ...page });
  }));

  app.get('/api/settings', requirePerm('settings.view'), asyncRoute((req, res) => {
    const sizeBytes = fs.existsSync(dbPath) ? fs.statSync(dbPath).size : 0;
    const tables = {
      properties: get('SELECT COUNT(*) AS count FROM properties').count,
      owners: get('SELECT COUNT(*) AS count FROM owners').count,
      applications: get('SELECT COUNT(*) AS count FROM applications').count,
      transportJobs: get('SELECT COUNT(*) AS count FROM transport_jobs').count,
      transportEvents: get('SELECT COUNT(*) AS count FROM transport_events').count,
      enquiries: get('SELECT COUNT(*) AS count FROM enquiries').count,
      users: get('SELECT COUNT(*) AS count FROM users').count,
      auditLogs: get('SELECT COUNT(*) AS count FROM audit_logs').count
    };
    res.json({
      ...meta(),
      database: { fileName: 'ihpms.db', sizeBytes, tables },
      integrations: getIntegrationConfig({ maskSecrets: true }),
      commLogs: all('SELECT * FROM communication_logs ORDER BY id DESC LIMIT 15').map(camel),
      rates: all('SELECT * FROM exchange_rates ORDER BY as_of DESC, id DESC LIMIT 20').map(camel),
      partners: all('SELECT p.*, c.name AS country_name FROM partners p LEFT JOIN countries c ON c.id = p.country_id').map(camel)
    });
  }));

  app.patch('/api/settings', requirePerm('settings.manage'), asyncRoute(async (req, res) => {
    const allowed = [
      'org_name', 'org_address', 'org_phone', 'org_email', 'org_whatsapp',
      'enquiry_auto_reply', 'registration_open', 'owner_portal', 'reporting_currency',
      'sms_phone', 'sms_provider', 'sms_template', 'whatsapp_template', 'twilio_sid', 'twilio_from',
      'twilio_auth_token', 'sms_api_enabled',
      'email_enabled', 'email_provider', 'email_from_name', 'email_from_address', 'email_admin_to', 'email_reply_to',
      'smtp_host', 'smtp_port', 'smtp_secure', 'smtp_user', 'smtp_pass',
      'imap_host', 'imap_port', 'imap_user', 'imap_pass',
      'resend_api_key', 'sendgrid_api_key', 'inbound_email_secret',
      'supabase_enabled', 'supabase_auto_sync', 'supabase_url', 'supabase_anon_key', 'supabase_service_role_key', 'supabase_db_url'
    ];
    const secretKeys = [
      'smtp_pass', 'imap_pass', 'resend_api_key', 'sendgrid_api_key', 'inbound_email_secret',
      'twilio_auth_token',
      'supabase_anon_key', 'supabase_service_role_key', 'supabase_db_url'
    ];
    const requiredKeys = ['org_name', 'org_address', 'org_phone', 'org_email', 'reporting_currency'];
    Object.entries(req.body || {}).forEach(([key, value]) => {
      if (!allowed.includes(key)) return;
      const raw = value == null ? '' : String(value).trim();
      // Keep existing stored secret if left blank or still masked with bullets
      if (secretKeys.includes(key) && (!raw || raw.includes('••••'))) return;
      const clean = text(raw, 1200, { required: requiredKeys.includes(key), label: key });
      if (key === 'reporting_currency' && !/^[A-Z]{3}$/.test(clean)) fail(400, 'Use a three-letter currency code.');
      if (['registration_open', 'owner_portal', 'email_enabled', 'smtp_secure', 'sms_api_enabled', 'supabase_enabled', 'supabase_auto_sync'].includes(key) && !['true', 'false'].includes(clean)) {
        fail(400, `Choose true or false for ${key}.`);
      }
      run('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', [key, clean]);
    });
    audit(req.user.id, 'settings.update', 'settings', null, 'System & integration configurations updated.');
    await pushRealtimeChanges();
    res.json({ ok: true, integrations: getIntegrationConfig({ maskSecrets: true }) });
  }));

  app.post('/api/admin/integrations/test-email', requirePerm('settings.manage'), asyncRoute(async (req, res) => {
    const to = emailOf(req.body?.to || setting('email_admin_to', setting('org_email', OFFICIAL_EMAIL)));
    const result = await sendEmail({
      to,
      subject: 'Test Email · Manrealestate and Logistics LLC',
      textBody: `This is a live test email from your Manrealestate and Logistics LLC System Admin Dashboard.\n\nOfficial Mailbox: ${OFFICIAL_EMAIL}\nTimestamp: ${nowIso()}\nIf you received this, your outbound email configuration is working cleanly.`
    });
    audit(req.user.id, 'integration.test_email', 'settings', null, `Sent test email to ${to} via ${result.provider}.`);
    res.json({ ok: true, message: `Test email sent to ${to} via ${result.provider.toUpperCase()}!` });
  }));

  app.post('/api/admin/integrations/sync-inbox', requirePerm('enquiries.read'), asyncRoute(async (req, res) => {
    const result = await syncGoDaddyInbox({ limit: 15 });
    audit(req.user.id, 'integration.sync_inbox', 'enquiries', null, `Synced GoDaddy inbox: ${result.imported} new, ${result.skipped} existing.`);
    res.json({
      ok: true,
      ...result,
      message: result.imported > 0
        ? `Imported ${result.imported} new email${result.imported === 1 ? '' : 's'} from ${OFFICIAL_EMAIL} into your Admin Dashboard.`
        : `Inbox is up to date (${result.totalInbox} messages in mailbox).`
    });
  }));

  app.post('/api/admin/integrations/test-sms', requirePerm('settings.manage'), asyncRoute(async (req, res) => {
    const to = text(req.body?.to || setting('sms_phone', '+14844065788'), 40, { required: true, label: 'SMS phone' });
    const result = await sendSms({
      to,
      body: `Manrealestate and Logistics LLC: Live SMS gateway test succeeded (${today()}).`
    });
    audit(req.user.id, 'integration.test_sms', 'settings', null, `Sent test SMS to ${to} via ${result.provider}.`);
    res.json({ ok: true, message: `Test SMS sent to ${to}!` });
  }));

  app.post('/api/admin/integrations/test-supabase', requirePerm('settings.manage'), asyncRoute(async (req, res) => {
    const result = await testSupabaseConnection();
    res.json(result);
  }));

  app.post('/api/admin/integrations/sync-supabase', requirePerm('settings.manage'), asyncRoute(async (req, res) => {
    const counts = await syncToSupabase();
    audit(req.user.id, 'integration.sync_supabase', 'database', null, `Synced records to Supabase: ${JSON.stringify(counts)}`);
    res.json({ ok: true, counts, message: 'Data synced to Supabase PostgreSQL successfully!' });
  }));

  app.get('/api/admin/supabase/schema', requirePerm('settings.manage'), asyncRoute((req, res) => {
    const schemaPath = path.join(__dirname, '..', 'supabase', 'schema.sql');
    if (!fs.existsSync(schemaPath)) fail(404, 'Supabase schema file not found.');
    res.download(schemaPath, 'manrealestate-supabase-schema.sql');
  }));

  // Inbound Email Receiver Webhook (Compatible with Resend Inbound, SendGrid Inbound Parse, Mailgun, Postmark, Cloudflare Email Workers)
  app.post('/api/webhooks/inbound-email', asyncRoute((req, res) => {
    const expected = setting('inbound_email_secret', process.env.INBOUND_EMAIL_SECRET || 'mrl-inbound-secret');
    const provided = req.headers['x-webhook-secret'] || req.query.secret || req.body?.secret || '';
    if (expected && provided !== expected) fail(401, 'Invalid inbound email webhook secret.');

    const fromRaw = String(req.body?.from || req.body?.sender || req.body?.From || 'Unknown Sender').trim();
    const emailMatch = fromRaw.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i);
    const senderEmail = emailMatch ? emailMatch[0].toLowerCase() : 'inbound@external.email';
    const senderName = fromRaw.replace(/<[^>]+>/g, '').replace(senderEmail, '').replace(/["']/g, '').trim() || senderEmail;
    const subject = text(req.body?.subject || req.body?.Subject || 'Inbound Email', 180);
    const body = text(req.body?.text || req.body?.['body-plain'] || req.body?.TextBody || req.body?.html || '(Empty email body)', 4000, { required: true, label: 'Email body' });

    const whitestown = get("SELECT id FROM branches WHERE name = 'Whitestown' LIMIT 1") || get('SELECT id FROM branches ORDER BY id LIMIT 1');
    const admin = get("SELECT id FROM users WHERE role = 'super_admin' AND status = 'active' ORDER BY id LIMIT 1");
    const id = Number(run(
      `INSERT INTO enquiries (kind, name, email, subject, message, branch_id, status, assignee_id, recipient_type, created_at)
       VALUES ('inbound_email', ?, ?, ?, ?, ?, 'open', ?, 'organization', ?)`,
      [senderName, senderEmail, subject, body, whitestown?.id || null, admin?.id || null, nowIso()]
    ).lastInsertRowid);

    logComm('email', 'inbound', senderEmail, subject, body, 'inbound_webhook', 'received');
    notifyRole('super_admin', null, `Inbound Email: ${subject}`, `From ${senderName} (${senderEmail}): ${body.slice(0, 120)}`, 'email', '#/enquiries');
    res.status(201).json({ ok: true, id, receivedAt: nowIso() });
  }));

  app.get('/api/admin/db/backup', requirePerm('settings.manage'), asyncRoute((req, res) => {
    if (!fs.existsSync(dbPath)) fail(404, 'Database file not found.');
    audit(req.user.id, 'db.backup', 'database', null, 'Downloaded SQLite database backup.');
    res.download(dbPath, `manrealestate-backup-${today()}.db`);
  }));

  app.get('/api/admin/db/export', requirePerm('settings.manage'), asyncRoute((req, res) => {
    const snapshot = {
      exportedAt: nowIso(),
      company: meta().company,
      siteContent: siteContent(),
      properties: all('SELECT * FROM properties').map(camel),
      owners: all('SELECT o.*, u.full_name, u.email, u.phone FROM owners o JOIN users u ON u.id = o.user_id').map(camel),
      housingRequests: all('SELECT * FROM applications').map(camel),
      transportJobs: all('SELECT * FROM transport_jobs').map(camel),
      transportEvents: all('SELECT * FROM transport_events').map(camel),
      enquiries: all('SELECT * FROM enquiries').map(camel)
    };
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Content-Disposition', `attachment; filename="manrealestate-export-${today()}.json"`);
    res.send(JSON.stringify(snapshot, null, 2));
  }));

  app.post('/api/admin/branches', requirePerm('settings.manage'), asyncRoute((req, res) => {
    const countryId = num(req.body.countryId, { integer: true, min: 1, label: 'Country' })
      || get("SELECT id FROM countries WHERE code = 'US' LIMIT 1")?.id
      || get('SELECT id FROM countries ORDER BY id LIMIT 1').id;
    const name = text(req.body.name, 100, { required: true, label: 'Office name' });
    const city = text(req.body.city, 80, { required: true, label: 'City' });
    const address = text(req.body.address, 220);
    const phone = text(req.body.phone, 40) || setting('org_phone', '+1 (484) 406-5788');
    const email = emailOf(req.body.email || setting('org_email', 'manrealestate@manrealestateandlogisticsllc.com'), { required: false });
    const id = Number(run(
      'INSERT INTO branches (country_id, name, city, address, phone, email) VALUES (?, ?, ?, ?, ?, ?)',
      [countryId, name, city, address || null, phone, email || null]
    ).lastInsertRowid);
    audit(req.user.id, 'branch.create', 'branch', id, `Added office ${name} (${city}).`);
    res.status(201).json({ id });
  }));

  app.post('/api/admin/upload', requirePerm('settings.manage'), mediaUpload.single('file'), asyncRoute((req, res) => {
    if (!req.file) fail(400, 'Choose an image file to upload.');
    res.status(201).json({ url: `/media/${req.file.filename}`, name: req.file.originalname });
  }));

  app.post('/api/me/avatar', requireAuth, mediaUpload.single('file'), asyncRoute((req, res) => {
    let url = null;
    if (req.file) {
      url = `/media/${req.file.filename}`;
    } else if (req.body?.avatarUrl) {
      url = text(req.body.avatarUrl, 500, { required: true, label: 'Image URL' });
    } else {
      fail(400, 'Upload an image file or enter an image URL.');
    }
    run('UPDATE users SET avatar_url = ? WHERE id = ?', [url, req.user.id]);
    audit(req.user.id, 'profile.avatar', 'user', req.user.id, 'Updated admin profile image.');
    res.json({ avatarUrl: url, user: userBundle(get('SELECT * FROM users WHERE id = ?', [req.user.id])) });
  }));

  app.delete('/api/me/avatar', requireAuth, asyncRoute((req, res) => {
    run('UPDATE users SET avatar_url = NULL WHERE id = ?', [req.user.id]);
    audit(req.user.id, 'profile.avatar.remove', 'user', req.user.id, 'Removed admin profile image.');
    res.json({ user: userBundle(get('SELECT * FROM users WHERE id = ?', [req.user.id])) });
  }));

  app.post('/api/settings/exchange-rates', requirePerm('settings.manage'), asyncRoute((req, res) => {
    const from = text(req.body.from, 3, { required: true, label: 'From currency' }).toUpperCase();
    const to = text(req.body.to, 3, { required: true, label: 'To currency' }).toUpperCase();
    const rate = num(req.body.rate, { required: true, min: 0.0000001, label: 'Rate' });
    const source = text(req.body.source, 80) || 'Manual entry';
    run('INSERT INTO exchange_rates (from_ccy, to_ccy, rate, as_of, source) VALUES (?, ?, ?, ?, ?)', [from, to, rate, today(), source]);
    audit(req.user.id, 'rate.add', 'exchange_rate', null, `${from} to ${to} at ${rate} on ${today()}. Previous rates are kept.`);
    res.status(201).json({ ok: true });
  }));

  app.post('/api/documents', requireAuth, upload.single('file'), asyncRoute((req, res) => {
    if (!req.file) fail(400, 'Choose a file.');
    const allowed = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];
    if (!allowed.includes(req.file.mimetype)) {
      fs.rmSync(req.file.path, { force: true });
      fail(400, 'Upload a JPG, PNG, WEBP or PDF.');
    }
    const entityType = oneOf(req.body.entityType, ['application', 'property', 'maintenance'], 'record type');
    const entityId = num(req.body.entityId, { required: true, integer: true, min: 1, label: 'Record' });
    const id = Number(run(
      `INSERT INTO documents (entity_type, entity_id, stored_name, original_name, mime, size, sensitivity, uploaded_by, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [entityType, entityId, req.file.filename, req.file.originalname.slice(0, 180), req.file.mimetype, req.file.size,
        entityType === 'application' ? 'sensitive' : 'private', req.user.id, nowIso()]
    ).lastInsertRowid);
    res.status(201).json({ id, name: req.file.originalname });
  }));

  app.get('/api/documents/:id', requireAuth, asyncRoute((req, res) => {
    const doc = get('SELECT * FROM documents WHERE id = ?', [req.params.id]);
    if (!doc) fail(404, 'File not found.');
    if (!canReadDocument(req.user, doc)) fail(403, 'You cannot open this file.');
    const file = path.join(uploadDir, doc.stored_name);
    if (!file.startsWith(uploadDir) || !fs.existsSync(file)) fail(404, 'File not found.');
    res.download(file, doc.original_name);
  }));

  app.get('/api/me/dashboard', requireAuth, asyncRoute((req, res) => {
    if (req.user.role === 'tenant') return res.json({ kind: 'tenant', ...tenantHome(req.user) });
    if (req.user.role === 'owner') return res.json({ kind: 'owner', ...ownerHome(req.user) });
    if (req.user.role === 'applicant') return res.json({ kind: 'applicant', applications: myApplications(req.user) });
    res.json({ kind: 'staff' });
  }));

  app.get('/api/me/applications', requireAuth, asyncRoute((req, res) => {
    res.json({ data: myApplications(req.user) });
  }));

  app.get('/api/me/applications/:id', requireAuth, asyncRoute((req, res) => {
    const row = loadApplication(req.params.id);
    if (!row || row.user_id !== req.user.id) fail(404, 'Application not found.');
    const presented = presentApplication(row, req.user);
    res.json(presented);
  }));

  app.post('/api/me/applications/:id/messages', requireAuth, asyncRoute((req, res) => {
    const row = loadApplication(req.params.id);
    if (!row || row.user_id !== req.user.id) fail(404, 'Application not found.');
    const body = text(req.body.body, 1000, { required: true, label: 'Message' });
    run('INSERT INTO application_messages (application_id, author_id, author_name, author_role, body, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      [row.id, req.user.id, req.user.full_name, req.user.role, body, nowIso()]);
    if (row.status === 'info_requested') run(`UPDATE applications SET status = 'under_review', updated_at = ? WHERE id = ?`, [nowIso(), row.id]);
    if (row.assigned_officer_id) notify(row.assigned_officer_id, 'Applicant replied', `${row.full_name} wrote on ${row.reference}.`, 'application', `#/applications/${row.id}`);
    res.status(201).json({ ok: true });
  }));

  app.post('/api/me/applications/:id/withdraw', requireAuth, asyncRoute((req, res) => {
    const row = loadApplication(req.params.id);
    if (!row || row.user_id !== req.user.id) fail(404, 'Application not found.');
    assertTransition(row, ['submitted', 'info_requested', 'under_review', 'assessed', 'approved', 'offered']);
    if (row.status === 'offered') {
      const allocation = get(`SELECT * FROM allocations WHERE application_id = ? AND status = 'offered'`, [row.id]);
      if (allocation) declineOffer({ allocation, actor: req.user, reason: 'Withdrawn by the applicant.' });
    }
    run(`UPDATE applications SET status = 'withdrawn', updated_at = ? WHERE id = ?`, [nowIso(), row.id]);
    audit(req.user.id, 'application.withdraw', 'application', row.id, 'Withdrawn by the applicant.');
    res.json({ ok: true });
  }));

  app.post('/api/me/allocations/:id/respond', requireAuth, asyncRoute((req, res) => {
    const allocation = get('SELECT * FROM allocations WHERE id = ?', [req.params.id]);
    if (!allocation) fail(404, 'Offer not found.');
    const appRow = loadApplication(allocation.application_id);
    if (!appRow || appRow.user_id !== req.user.id) fail(403, 'This offer is not yours.');
    const decision = oneOf(req.body.decision, ['accept', 'decline'], 'decision');
    if (decision === 'accept') res.json(acceptOffer({ allocation, actor: req.user }));
    else {
      declineOffer({ allocation, actor: req.user, reason: text(req.body.reason, 400) || 'Declined by the household.' });
      res.json({ ok: true });
    }
  }));

  app.get('/api/me/tenancy', requireAuth, asyncRoute((req, res) => {
    if (req.user.role !== 'tenant') fail(403, 'Tenancy records are in the tenant workspace.');
    res.json(tenantHome(req.user));
  }));

  app.post('/api/me/invoices/:id/pay', requireAuth, asyncRoute((req, res) => {
    const tenant = ownTenant(req.user);
    if (!tenant) fail(403, 'No tenancy is linked to this account.');
    const invoice = get('SELECT * FROM invoices WHERE id = ? AND tenant_id = ?', [req.params.id, tenant.id]);
    if (!invoice) fail(404, 'Invoice not found.');
    const payment = recordPayment({
      invoice,
      amount: req.body.amount || invoice.balance,
      method: oneOf(req.body.method, ['momo', 'bank', 'card'], 'method'),
      provider: 'demo',
      user: req.user,
      note: 'Paid from the tenant workspace through the demo payment adapter.'
    });
    res.status(201).json(camel(payment));
  }));

  app.post('/api/me/maintenance', requireAuth, asyncRoute((req, res) => {
    const tenant = ownTenant(req.user);
    if (!tenant) fail(403, 'A tenancy is required before a repair can be logged.');
    const lease = get(`SELECT * FROM leases WHERE tenant_id = ? AND status IN ('active','expiring') ORDER BY id DESC LIMIT 1`, [tenant.id]);
    if (!lease) fail(400, 'There is no active home on this account.');
    const id = Number(run(
      `INSERT INTO maintenance_requests (reference, property_id, tenant_id, branch_id, category, priority, title, description, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'submitted', ?, ?)`,
      [ref('IH-MNT'), lease.property_id, tenant.id, lease.branch_id,
        oneOf(req.body.category, ['plumbing', 'electrical', 'roofing', 'painting', 'structural', 'cleaning', 'security', 'accessibility'], 'category'),
        oneOf(req.body.priority || 'medium', ['low', 'medium', 'high', 'urgent'], 'priority'),
        text(req.body.title, 140, { required: true, label: 'Title' }),
        text(req.body.description, 1000, { required: true, label: 'Description' }), nowIso(), nowIso()]
    ).lastInsertRowid);
    notifyRole('maintenance_officer', lease.branch_id, 'Repair request', `${tenant.full_name}: ${req.body.title}`, 'maintenance', '#/maintenance');
    res.status(201).json({ id, reference: get('SELECT reference FROM maintenance_requests WHERE id = ?', [id]).reference });
  }));

  app.post('/api/me/maintenance/:id/confirm', requireAuth, asyncRoute((req, res) => {
    const tenant = ownTenant(req.user);
    const row = get('SELECT * FROM maintenance_requests WHERE id = ? AND tenant_id = ?', [req.params.id, tenant?.id || 0]);
    if (!row) fail(404, 'Request not found.');
    if (row.status !== 'completed') fail(400, 'Confirm the repair after the team marks it complete.');
    run(`UPDATE maintenance_requests SET status = 'confirmed', tenant_confirmed = 1, updated_at = ? WHERE id = ?`, [nowIso(), row.id]);
    res.json({ ok: true });
  }));

  app.get('/api/me/enquiries', requireAuth, asyncRoute((req, res) => {
    res.json({ data: all('SELECT * FROM enquiries WHERE user_id = ? ORDER BY id DESC', [req.user.id]).map(camel) });
  }));

  app.post('/api/me/enquiries', requireAuth, asyncRoute((req, res) => {
    const message = text(req.body.message, 2000, { required: true, label: 'Message' });
    const branchId = req.user.branch_id || get('SELECT id FROM branches ORDER BY id LIMIT 1').id;
    const id = Number(run(
      `INSERT INTO enquiries (kind, user_id, name, email, phone, subject, message, branch_id, status, created_at)
       VALUES ('support', ?, ?, ?, ?, ?, ?, ?, 'open', ?)`,
      [req.user.id, req.user.full_name, req.user.email, req.user.phone, text(req.body.subject, 140, { required: true, label: 'Subject' }), message, branchId, nowIso()]
    ).lastInsertRowid);
    notifyRole('property_manager', branchId, 'Support message', `${req.user.full_name}: ${message.slice(0, 140)}`, 'support', '#/enquiries');
    res.status(201).json({ id });
  }));

  app.post('/api/me/hardship', requireAuth, asyncRoute((req, res) => {
    const tenant = ownTenant(req.user);
    const lease = tenant && get(`SELECT * FROM leases WHERE tenant_id = ? AND status IN ('active','expiring') ORDER BY id DESC LIMIT 1`, [tenant.id]);
    if (!lease) fail(400, 'There is no active agreement to attach a plan to.');
    if (get(`SELECT id FROM hardship_arrangements WHERE lease_id = ? AND status = 'pending'`, [lease.id])) {
      fail(400, 'A plan is already waiting for finance.');
    }
    const type = oneOf(req.body.type, ['grace', 'instalment', 'fortnightly'], 'plan');
    const note = text(req.body.note, 500, { required: true, label: 'Note' });
    run('INSERT INTO hardship_arrangements (lease_id, type, status, note, requested_by, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      [lease.id, type, 'pending', note, req.user.id, nowIso()]);
    notifyRole('finance_officer', lease.branch_id, 'Payment plan requested', `${tenant.full_name} asked for a ${type} arrangement. The balance stays visible.`, 'payment', '#/finance');
    res.status(201).json({ ok: true });
  }));

  app.get('/api/me/properties', requireAuth, asyncRoute((req, res) => {
    const owner = ownOwner(req.user);
    if (!owner) fail(403, 'This workspace is for property owners.');
    const data = all('SELECT * FROM properties WHERE owner_id = ? ORDER BY id DESC', [owner.id]).map((row) => shapeProperty(row));
    res.json({ data });
  }));

  app.post('/api/me/properties', requireAuth, asyncRoute((req, res) => {
    const owner = ownOwner(req.user);
    if (!owner) fail(403, 'This workspace is for property owners.');
    const input = propertyWritable({ ...req.body, branchId: req.body.branchId || owner.branch_id, listingStatus: 'unpublished', status: 'available' });
    const home = countryOfBranch(owner.branch_id);
    const target = countryOfBranch(input.branchId);
    if (!target || target.id !== home.id) fail(400, 'Submit a home in your country of registration.');
    const id = Number(run(
      `INSERT INTO properties (code, branch_id, owner_id, title, type, programme, description, address, city, region, bedrooms, bathrooms,
        size_sqm, rent_amount, currency, deposit_amount, frequency, tenure, status, listing_status, verification_status, accessibility, amenities, cover_image, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, 'commercial', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'rental', 'available', 'unpublished', 'pending', ?, ?, ?, ?, ?)`,
      [ref('IH-HOME'), input.branchId, owner.id, input.title, input.type, input.description, input.address, input.city, input.region,
        input.bedrooms, input.bathrooms, input.sizeSqm, input.rentAmount, input.currency, input.depositAmount, input.frequency,
        input.accessibility, input.amenities, input.coverImage, nowIso(), nowIso()]
    ).lastInsertRowid);
    notifyRole('property_manager', input.branchId, 'Property submitted', `${owner.full_name} submitted ${input.title} for verification.`, 'property', `#/properties/${id}`);
    audit(req.user.id, 'property.submit', 'property', id, 'Owner submission awaiting verification.');
    res.status(201).json({ id });
  }));

  app.get('/api/me/statement', requireAuth, asyncRoute((req, res) => {
    const owner = ownOwner(req.user);
    if (!owner) fail(403, 'Statements are available to owners.');
    res.json(ownerStatement(owner, req.query.from || `${today().slice(0, 4)}-01-01`, req.query.to || today()));
  }));

  app.patch('/api/me/profile', requireAuth, asyncRoute((req, res) => {
    const fullName = text(req.body.fullName || req.user.full_name, 120, { required: true, label: 'Name' });
    const phone = text(req.body.phone ?? req.user.phone, 40);
    run('UPDATE users SET full_name = ?, phone = ? WHERE id = ?', [fullName, phone, req.user.id]);
    if (req.user.role === 'tenant') run('UPDATE tenants SET full_name = ?, phone = ? WHERE user_id = ?', [fullName, phone, req.user.id]);
    res.json({ user: userBundle(get('SELECT * FROM users WHERE id = ?', [req.user.id])) });
  }));

  mountTransport(app);
  mountSms(app);
}

function myApplications(user) {
  return all(
    `SELECT id, reference, category, status, preferred_city, budget, currency, urgency, created_at, updated_at
     FROM applications WHERE user_id = ? ORDER BY id DESC`,
    [user.id]
  ).map(camel);
}

function tenantHome(user) {
  const tenant = ownTenant(user);
  if (!tenant) return { tenant: null };
  const lease = get(
    `SELECT l.*, p.title, p.city, p.address, p.cover_image, p.bedrooms, p.bathrooms, p.code, p.amenities, p.accessibility
     FROM leases l JOIN properties p ON p.id = l.property_id
     WHERE l.tenant_id = ? ORDER BY l.id DESC LIMIT 1`,
    [tenant.id]
  );
  const invoices = all('SELECT * FROM invoices WHERE tenant_id = ? ORDER BY due_date DESC LIMIT 18', [tenant.id]).map(invoiceDisplay);
  const maintenance = all('SELECT * FROM maintenance_requests WHERE tenant_id = ? ORDER BY id DESC LIMIT 10', [tenant.id]).map(camel);
  const hardship = lease ? all('SELECT * FROM hardship_arrangements WHERE lease_id = ? ORDER BY id DESC', [lease.id]).map(camel) : [];
  const open = invoices.filter((i) => ['open', 'partial', 'overdue'].includes(i.displayStatus));
  return {
    tenant: camel(tenant),
    lease: lease ? shapeProperty(lease) : null,
    invoices,
    maintenance,
    hardship,
    balance: open.reduce((sum, i) => sum + i.balance, 0),
    currency: lease?.currency || null
  };
}

function ownerHome(user) {
  const owner = ownOwner(user);
  if (!owner) return { owner: null };
  const properties = all('SELECT * FROM properties WHERE owner_id = ?', [owner.id]).map((row) => shapeProperty(row));
  return { owner: camel(owner), properties, statement: ownerStatement(owner, `${today().slice(0, 4)}-01-01`, today()) };
}

function ownerStatement(owner, from, to) {
  const properties = all('SELECT id, title, city, currency, status, rent_amount FROM properties WHERE owner_id = ?', [owner.id]);
  const currencies = {};
  const lines = [];
  properties.forEach((property) => {
    const collectedRow = get(
      `SELECT COALESCE(SUM(pay.amount), 0) AS amount
       FROM payments pay JOIN invoices i ON i.id = pay.invoice_id JOIN leases l ON l.id = i.lease_id
       WHERE l.property_id = ? AND substr(pay.paid_at, 1, 10) >= ? AND substr(pay.paid_at, 1, 10) <= ? AND pay.method != 'adjustment'`,
      [property.id, from, to]
    );
    const expenseRow = get(
      `SELECT COALESCE(SUM(amount), 0) AS amount FROM expenses
       WHERE property_id = ? AND status = 'approved' AND incurred_on >= ? AND incurred_on <= ?`,
      [property.id, from, to]
    );
    const collected = round2(collectedRow.amount || 0);
    const expenses = round2(expenseRow.amount || 0);
    const fee = round2(collected * (owner.fee_percent || 0) / 100);
    const payout = round2(collected - fee - expenses);
    const currency = property.currency;
    if (!currencies[currency]) currencies[currency] = { currency, collected: 0, fees: 0, expenses: 0, payout: 0 };
    currencies[currency].collected = round2(currencies[currency].collected + collected);
    currencies[currency].fees = round2(currencies[currency].fees + fee);
    currencies[currency].expenses = round2(currencies[currency].expenses + expenses);
    currencies[currency].payout = round2(currencies[currency].payout + payout);
    lines.push({ ...camel(property), collected, expenses, fee, payout, feePercent: owner.fee_percent });
  });
  return {
    owner: owner.full_name,
    from,
    to,
    feePercent: owner.fee_percent,
    lines,
    totals: Object.values(currencies),
    note: 'Each currency is kept separate. Management fees are calculated on rent collected in the period, not on unpaid invoices.'
  };
}

module.exports = { mount };
