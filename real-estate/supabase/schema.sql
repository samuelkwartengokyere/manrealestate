-- =============================================================================
-- Manrealestate and Logistics LLC — Complete Supabase (PostgreSQL) Schema
-- Paste this entire file into Supabase Dashboard → SQL Editor → Run
-- =============================================================================

-- 1. COUNTRIES
CREATE TABLE IF NOT EXISTS public.countries (
  id BIGSERIAL PRIMARY KEY,
  code TEXT UNIQUE NOT NULL,                       -- e.g. 'US'
  name TEXT NOT NULL,                              -- e.g. 'United States'
  currency TEXT NOT NULL DEFAULT 'USD',
  locale TEXT NOT NULL DEFAULT 'en-US',
  timezone TEXT NOT NULL DEFAULT 'America/Indiana/Indianapolis',
  payment_methods JSONB NOT NULL DEFAULT '["bank","card","ach","check"]'::jsonb,
  languages JSONB NOT NULL DEFAULT '["en","es","fr","de","pt","ar"]'::jsonb
);

-- 2. BRANCHES / OFFICES
CREATE TABLE IF NOT EXISTS public.branches (
  id BIGSERIAL PRIMARY KEY,
  country_id BIGINT NOT NULL REFERENCES public.countries(id) ON DELETE RESTRICT,
  name TEXT NOT NULL,                              -- e.g. 'Whitestown'
  city TEXT NOT NULL,                              -- e.g. 'Whitestown'
  address TEXT,                                    -- e.g. '5334 Maywood Dr, Whitestown, Indiana 46075'
  phone TEXT,                                      -- e.g. '+1 (484) 406-5788'
  email TEXT                                       -- e.g. 'manrealestate@manrealestateandlogisticsllc.com'
);

-- 3. SYSTEM SETTINGS (Company, Website CMS, Hero Slider, Social Links, Email, SMS, Supabase)
CREATE TABLE IF NOT EXISTS public.settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. USERS (System Administrators & Property Owner Accounts)
CREATE TABLE IF NOT EXISTS public.users (
  id BIGSERIAL PRIMARY KEY,
  email TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  full_name TEXT NOT NULL,
  phone TEXT,
  avatar_url TEXT,
  role TEXT NOT NULL DEFAULT 'super_admin',        -- 'super_admin' | 'owner'
  branch_id BIGINT REFERENCES public.branches(id) ON DELETE SET NULL,
  country_id BIGINT REFERENCES public.countries(id) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'active',           -- 'active' | 'inactive'
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 5. PROPERTY OWNERS
CREATE TABLE IF NOT EXISTS public.owners (
  id BIGSERIAL PRIMARY KEY,
  user_id BIGINT UNIQUE REFERENCES public.users(id) ON DELETE CASCADE,
  organisation TEXT,
  id_type TEXT,
  id_ref TEXT,
  branch_id BIGINT REFERENCES public.branches(id) ON DELETE SET NULL,
  fee_percent NUMERIC(5,2) NOT NULL DEFAULT 8.00,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 6. PROPERTIES (Furnished Housing Portfolio)
CREATE TABLE IF NOT EXISTS public.properties (
  id BIGSERIAL PRIMARY KEY,
  code TEXT UNIQUE NOT NULL,                       -- e.g. 'MRL-IN-101'
  branch_id BIGINT NOT NULL REFERENCES public.branches(id) ON DELETE RESTRICT,
  owner_id BIGINT REFERENCES public.owners(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  type TEXT NOT NULL,                              -- 'house' | 'apartment' | 'duplex' | 'studio'
  programme TEXT NOT NULL DEFAULT 'commercial',    -- 'subsidised' | 'corporate' | 'commercial' | 'sponsored'
  description TEXT,
  address TEXT,
  city TEXT NOT NULL,
  region TEXT,                                     -- US State e.g. 'Indiana', 'Ohio', 'Illinois', 'Texas', 'Georgia'
  bedrooms INTEGER NOT NULL DEFAULT 1,
  bathrooms INTEGER NOT NULL DEFAULT 1,
  size_sqm INTEGER,
  rent_amount NUMERIC(12,2) NOT NULL,
  currency TEXT NOT NULL DEFAULT 'USD',
  deposit_amount NUMERIC(12,2),
  frequency TEXT NOT NULL DEFAULT 'monthly',
  tenure TEXT NOT NULL DEFAULT 'rental',
  status TEXT NOT NULL DEFAULT 'available',        -- 'available' | 'reserved' | 'occupied' | 'maintenance' | 'archived'
  listing_status TEXT NOT NULL DEFAULT 'published',-- 'published' | 'unpublished'
  verification_status TEXT NOT NULL DEFAULT 'verified',
  accessibility JSONB NOT NULL DEFAULT '[]'::jsonb,
  accessibility_verified_by TEXT,
  accessibility_verified_at TEXT,
  amenities JSONB NOT NULL DEFAULT '[]'::jsonb,
  cover_image TEXT,
  lat DOUBLE PRECISION,
  lng DOUBLE PRECISION,
  valuation NUMERIC(14,2),
  acquired_on DATE,
  featured BOOLEAN NOT NULL DEFAULT FALSE,
  modification_note TEXT,
  modification_estimate NUMERIC(12,2),
  modification_noted_on TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 7. PROPERTY IMAGES (Gallery)
CREATE TABLE IF NOT EXISTS public.property_images (
  id BIGSERIAL PRIMARY KEY,
  property_id BIGINT NOT NULL REFERENCES public.properties(id) ON DELETE CASCADE,
  url TEXT NOT NULL,
  caption TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0
);

-- 8. PROPERTY TRANSIT / NEARBY CORRIDORS
CREATE TABLE IF NOT EXISTS public.property_transit (
  id BIGSERIAL PRIMARY KEY,
  property_id BIGINT NOT NULL REFERENCES public.properties(id) ON DELETE CASCADE,
  mode TEXT NOT NULL,                              -- 'highway' | 'bus' | 'station' | 'taxi'
  name TEXT NOT NULL,
  distance_m INTEGER,
  note TEXT
);

-- 9. PROPERTY INSPECTIONS
CREATE TABLE IF NOT EXISTS public.inspections (
  id BIGSERIAL PRIMARY KEY,
  property_id BIGINT NOT NULL REFERENCES public.properties(id) ON DELETE CASCADE,
  officer_id BIGINT REFERENCES public.users(id) ON DELETE SET NULL,
  inspected_on DATE NOT NULL DEFAULT CURRENT_DATE,
  score INTEGER NOT NULL CHECK (score >= 0 AND score <= 100),
  findings TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 10. HOUSING REQUESTS / APPLICATIONS
CREATE TABLE IF NOT EXISTS public.applications (
  id BIGSERIAL PRIMARY KEY,
  reference TEXT UNIQUE NOT NULL,                  -- e.g. 'MRL-REQ-2026-01'
  user_id BIGINT REFERENCES public.users(id) ON DELETE SET NULL,
  branch_id BIGINT NOT NULL REFERENCES public.branches(id) ON DELETE RESTRICT,
  full_name TEXT NOT NULL,
  email TEXT NOT NULL,
  phone TEXT,
  id_type TEXT,
  id_ref TEXT,
  category TEXT NOT NULL,                          -- 'displaced' | 'insurance' | 'corporate' | 'individual' | 'low_income'
  status TEXT NOT NULL DEFAULT 'submitted',        -- 'submitted' | 'under_review' | 'info_requested' | 'assessed' | 'approved' | 'offered' | 'allocated' | 'declined'
  household_size INTEGER NOT NULL DEFAULT 1,
  adults INTEGER,
  children INTEGER,
  income_monthly NUMERIC(12,2),
  currency TEXT NOT NULL DEFAULT 'USD',
  employment TEXT,
  current_housing TEXT,
  preferred_city TEXT,
  preferred_type TEXT,
  bedrooms_needed INTEGER,
  budget NUMERIC(12,2),
  needs_transport BOOLEAN NOT NULL DEFAULT FALSE,
  commute_note TEXT,
  urgency TEXT NOT NULL DEFAULT 'medium',          -- 'emergency' | 'high' | 'medium' | 'low'
  accessibility_needs TEXT,
  narrative TEXT,
  decision_reason TEXT,
  assigned_officer_id BIGINT REFERENCES public.users(id) ON DELETE SET NULL,
  decided_by BIGINT REFERENCES public.users(id) ON DELETE SET NULL,
  decided_at TIMESTAMPTZ,
  property_interest_id BIGINT REFERENCES public.properties(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 11. APPLICATION MESSAGES / NOTES
CREATE TABLE IF NOT EXISTS public.application_messages (
  id BIGSERIAL PRIMARY KEY,
  application_id BIGINT NOT NULL REFERENCES public.applications(id) ON DELETE CASCADE,
  author_id BIGINT REFERENCES public.users(id) ON DELETE SET NULL,
  author_name TEXT NOT NULL,
  author_role TEXT,
  body TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 12. DISPLACEMENT CASES (Displaced Families & Insurance ALE Tracking)
CREATE TABLE IF NOT EXISTS public.displacement_cases (
  id BIGSERIAL PRIMARY KEY,
  reference TEXT UNIQUE NOT NULL,
  application_id BIGINT REFERENCES public.applications(id) ON DELETE SET NULL,
  branch_id BIGINT NOT NULL REFERENCES public.branches(id) ON DELETE RESTRICT,
  officer_id BIGINT REFERENCES public.users(id) ON DELETE SET NULL,
  reason TEXT,
  previous_location TEXT,
  current_situation TEXT,
  immediate_needs TEXT,
  stage TEXT NOT NULL DEFAULT 'intake',            -- 'intake' | 'temporary' | 'transitioning' | 'permanent' | 'closed'
  next_follow_up DATE,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 13. ENQUIRIES, DIRECT OWNER MESSAGES & INBOUND EMAILS
CREATE TABLE IF NOT EXISTS public.enquiries (
  id BIGSERIAL PRIMARY KEY,
  kind TEXT NOT NULL,                              -- 'contact' | 'viewing' | 'housing_enquiry' | 'owner_message' | 'callback' | 'inbound_email'
  user_id BIGINT REFERENCES public.users(id) ON DELETE SET NULL,
  name TEXT,
  email TEXT,
  phone TEXT,
  subject TEXT,
  message TEXT NOT NULL,
  property_id BIGINT REFERENCES public.properties(id) ON DELETE SET NULL,
  branch_id BIGINT REFERENCES public.branches(id) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'open',             -- 'open' | 'replied' | 'closed'
  reply TEXT,
  replied_by BIGINT REFERENCES public.users(id) ON DELETE SET NULL,
  assignee_id BIGINT REFERENCES public.users(id) ON DELETE SET NULL,
  callback BOOLEAN NOT NULL DEFAULT FALSE,
  whatsapp TEXT,
  needs_transport BOOLEAN NOT NULL DEFAULT FALSE,
  auto_reply TEXT,
  client_type TEXT,
  recipient_type TEXT,                             -- 'owner' | 'organization'
  sms_opt_in BOOLEAN NOT NULL DEFAULT FALSE,
  external_message_id TEXT,                        -- deduplicates synced GoDaddy IMAP inbox emails
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE public.enquiries ADD COLUMN IF NOT EXISTS external_message_id TEXT;

-- 14. TRANSPORT & EXPEDITED LOGISTICS JOBS
CREATE TABLE IF NOT EXISTS public.transport_jobs (
  id BIGSERIAL PRIMARY KEY,
  reference TEXT UNIQUE NOT NULL,                  -- e.g. 'MRL-TRN-2026-01'
  type TEXT NOT NULL DEFAULT 'logistics',          -- 'logistics' | 'move_in' | 'viewing' | 'ride' | 'shuttle'
  status TEXT NOT NULL DEFAULT 'quote_requested',  -- 'quote_requested' | 'quoted' | 'assigned' | 'in_transit' | 'delivered' | 'cancelled'
  branch_id BIGINT REFERENCES public.branches(id) ON DELETE SET NULL,
  property_id BIGINT REFERENCES public.properties(id) ON DELETE SET NULL,
  requester_name TEXT,
  requester_email TEXT,
  requester_phone TEXT,
  user_id BIGINT REFERENCES public.users(id) ON DELETE SET NULL,
  pickup TEXT,
  dropoff TEXT,
  details TEXT,
  window_text TEXT,
  urgency TEXT DEFAULT 'high',                     -- 'emergency' | 'high' | 'medium' | 'low'
  fleet TEXT,                                      -- 'company' | 'subcontractor'
  provider TEXT,
  driver_name TEXT,
  vehicle TEXT,
  quoted_amount NUMERIC(12,2),
  currency TEXT DEFAULT 'USD',
  charge_to TEXT DEFAULT 'customer',
  proof TEXT,
  scheduled_for TEXT,
  assignee_id BIGINT REFERENCES public.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 15. TRANSPORT LIVE TRACKING CHECKPOINTS / EVENTS
CREATE TABLE IF NOT EXISTS public.transport_events (
  id BIGSERIAL PRIMARY KEY,
  job_id BIGINT NOT NULL REFERENCES public.transport_jobs(id) ON DELETE CASCADE,
  status TEXT NOT NULL,
  location TEXT,
  note TEXT NOT NULL,
  actor_name TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 16. ADMIN DASHBOARD NOTIFICATIONS
CREATE TABLE IF NOT EXISTS public.notifications (
  id BIGSERIAL PRIMARY KEY,
  user_id BIGINT NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  type TEXT NOT NULL,                              -- 'application' | 'transport' | 'enquiry' | 'email' | 'system'
  href TEXT,
  read BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 17. AUDIT LOGS & OUTBOUND COMMUNICATIONS LOG
CREATE TABLE IF NOT EXISTS public.audit_logs (
  id BIGSERIAL PRIMARY KEY,
  actor_id BIGINT REFERENCES public.users(id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  entity TEXT NOT NULL,
  entity_id BIGINT,
  detail TEXT,
  country_id BIGINT REFERENCES public.countries(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.communication_logs (
  id BIGSERIAL PRIMARY KEY,
  channel TEXT NOT NULL,                           -- 'email' | 'sms'
  direction TEXT NOT NULL DEFAULT 'outbound',      -- 'outbound' | 'inbound'
  recipient TEXT NOT NULL,
  subject TEXT,
  body TEXT NOT NULL,
  provider TEXT,                                   -- 'smtp' | 'resend' | 'sendgrid' | 'twilio_sms'
  status TEXT NOT NULL DEFAULT 'sent',             -- 'sent' | 'failed' | 'queued' | 'received'
  error_message TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 18. SMS PROVIDER CONFIGURATIONS (Multi-Organisation, Encrypted Twilio Credentials)
CREATE TABLE IF NOT EXISTS public.sms_configurations (
  id BIGSERIAL PRIMARY KEY,
  org_id BIGINT NOT NULL DEFAULT 0 UNIQUE,         -- 0 = platform default, else branches.id
  scope TEXT NOT NULL DEFAULT 'platform',          -- 'platform' | 'organisation'
  provider TEXT NOT NULL DEFAULT 'direct_device',  -- 'direct_device' | 'twilio'
  enabled BOOLEAN NOT NULL DEFAULT TRUE,
  default_country_code TEXT NOT NULL DEFAULT '+1',
  twilio_account_sid_enc TEXT,
  twilio_auth_token_enc TEXT,
  twilio_from_number TEXT,
  status_callback_url TEXT,
  connection_status TEXT NOT NULL DEFAULT 'ready', -- 'ready' | 'connected' | 'not_configured' | 'error'
  last_tested_at TIMESTAMPTZ,
  last_error TEXT,
  updated_by BIGINT REFERENCES public.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 19. SMS TEMPLATES (Dynamic Placeholders)
CREATE TABLE IF NOT EXISTS public.sms_templates (
  id BIGSERIAL PRIMARY KEY,
  org_id BIGINT NOT NULL DEFAULT 0,
  category TEXT NOT NULL,                          -- 'rent_reminder' | 'payment_confirmation' | 'lease_renewal' | 'maintenance_update' | 'application_update' | 'account_notification' | 'custom'
  name TEXT NOT NULL,
  body TEXT NOT NULL,
  placeholders JSONB NOT NULL DEFAULT '[]'::jsonb,
  is_system BOOLEAN NOT NULL DEFAULT FALSE,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_by BIGINT REFERENCES public.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 20. SMS DELIVERY LOGS & ANALYTICS TRANSACTIONS
CREATE TABLE IF NOT EXISTS public.sms_messages (
  id BIGSERIAL PRIMARY KEY,
  org_id BIGINT NOT NULL DEFAULT 0,
  provider TEXT NOT NULL,                          -- 'twilio' | 'direct_device'
  recipient_raw TEXT,
  recipient_e164 TEXT NOT NULL,
  sender TEXT,
  template_id BIGINT REFERENCES public.sms_templates(id) ON DELETE SET NULL,
  body TEXT NOT NULL,
  segments INTEGER NOT NULL DEFAULT 1,
  provider_message_id TEXT,
  status TEXT NOT NULL DEFAULT 'queued',           -- 'prepared' | 'queued' | 'accepted' | 'sent' | 'delivered' | 'undelivered' | 'failed'
  error_code TEXT,
  error_message TEXT,
  estimated_cost_usd NUMERIC(10,5) NOT NULL DEFAULT 0,
  actual_cost_usd NUMERIC(10,5),
  retry_count INTEGER NOT NULL DEFAULT 0,
  parent_message_id BIGINT REFERENCES public.sms_messages(id) ON DELETE SET NULL,
  initiated_by BIGINT REFERENCES public.users(id) ON DELETE SET NULL,
  delivered_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 21. SMS CONFIGURATION AUDIT HISTORY
CREATE TABLE IF NOT EXISTS public.sms_config_audit (
  id BIGSERIAL PRIMARY KEY,
  org_id BIGINT NOT NULL DEFAULT 0,
  actor_id BIGINT REFERENCES public.users(id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  summary TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- =============================================================================
-- PERFORMANCE INDEXES
-- =============================================================================
CREATE INDEX IF NOT EXISTS idx_properties_state_city ON public.properties (region, city);
CREATE INDEX IF NOT EXISTS idx_properties_listing ON public.properties (listing_status, status, featured);
CREATE INDEX IF NOT EXISTS idx_applications_status ON public.applications (status, urgency, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_enquiries_status ON public.enquiries (status, kind, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_enquiries_ext_msg ON public.enquiries (external_message_id);
CREATE INDEX IF NOT EXISTS idx_transport_status ON public.transport_jobs (status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_transport_events_job ON public.transport_events (job_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_notifications_user_read ON public.notifications (user_id, read, created_at DESC);

-- =============================================================================
-- DEFAULT US SEED RECORD (Manrealestate and Logistics LLC)
-- =============================================================================
INSERT INTO public.countries (code, name, currency, locale, timezone)
VALUES ('US', 'United States', 'USD', 'en-US', 'America/Indiana/Indianapolis')
ON CONFLICT (code) DO NOTHING;

INSERT INTO public.branches (country_id, name, city, address, phone, email)
SELECT id, 'Whitestown', 'Whitestown', '5334 Maywood Dr, Whitestown, Indiana 46075', '+1 (484) 406-5788', 'manrealestate@manrealestateandlogisticsllc.com'
FROM public.countries WHERE code = 'US'
AND NOT EXISTS (SELECT 1 FROM public.branches WHERE name = 'Whitestown');

UPDATE public.branches
SET email = 'manrealestate@manrealestateandlogisticsllc.com'
WHERE name = 'Whitestown';

INSERT INTO public.settings (key, value) VALUES
  ('org_name', 'Manrealestate and Logistics LLC'),
  ('org_address', '5334 Maywood Dr, Whitestown, Indiana 46075'),
  ('org_phone', '+1 (484) 406-5788'),
  ('org_email', 'manrealestate@manrealestateandlogisticsllc.com'),
  ('org_whatsapp', '+14844065788'),
  ('email_from_name', 'Man Real Estate'),
  ('email_from_address', 'manrealestate@manrealestateandlogisticsllc.com'),
  ('email_admin_to', 'manrealestate@manrealestateandlogisticsllc.com'),
  ('email_reply_to', 'manrealestate@manrealestateandlogisticsllc.com'),
  ('email_provider', 'smtp'),
  ('smtp_host', 'smtp.office365.com'),
  ('smtp_port', '587'),
  ('smtp_secure', 'false'),
  ('smtp_user', 'manrealestate@manrealestateandlogisticsllc.com'),
  ('imap_host', 'outlook.office365.com'),
  ('imap_port', '993')
ON CONFLICT (key) DO UPDATE SET
  value = CASE
    WHEN public.settings.value IN ('', 'info@manrealestate.com', 'admin@manrealestate.com', 'samfine@gmail.com', 'smtp.gmail.com')
      OR (public.settings.key = 'email_from_name' AND public.settings.value = 'Manrealestate and Logistics LLC')
      OR (public.settings.key = 'smtp_port' AND public.settings.value = '465' AND EXISTS (
        SELECT 1 FROM public.settings s2 WHERE s2.key = 'smtp_host' AND s2.value = 'smtp.office365.com'
      ))
    THEN EXCLUDED.value
    ELSE public.settings.value
  END,
  updated_at = NOW();
