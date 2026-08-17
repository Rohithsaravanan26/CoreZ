-- ============================================================
-- CORE Z — Supabase PostgreSQL Schema
-- Run this in Supabase SQL Editor: https://supabase.com/dashboard
-- ============================================================

-- EXTENSIONS
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pg_trgm";  -- For fuzzy search

-- ─── ENUMS ─────────────────────────────────────────────────────────────────────

CREATE TYPE user_role AS ENUM ('client', 'editor', 'ops');
CREATE TYPE reputation_tier AS ENUM ('PROBATION', 'VERIFIED', 'ELITE');
CREATE TYPE project_status AS ENUM (
  'SUBMITTED', 'BIDDING', 'ASSIGNED', 'IN_PRODUCTION',
  'OPS_REVIEW', 'CLIENT_REVIEW', 'COMPLETED', 'SLA_BREACH', 'DISPUTED'
);
CREATE TYPE escrow_status AS ENUM ('LOCKED', 'RELEASED', 'REFUNDED');
CREATE TYPE payout_status AS ENUM ('UNPAID', 'REQUESTED', 'PAID', 'FAILED');
CREATE TYPE category_id AS ENUM (
  'events', 'realestate', 'captions', 'reels',
  'wedding', 'decor', 'youtube', 'motion'
);

-- ─── 1. PROFILES ───────────────────────────────────────────────────────────────
-- Mirrors auth.users — created automatically by trigger on signup.

CREATE TABLE profiles (
  id                        UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  role                      user_role NOT NULL DEFAULT 'client',
  full_name                 VARCHAR(255) NOT NULL DEFAULT '',
  email                     VARCHAR(255) UNIQUE NOT NULL,
  company_name              VARCHAR(255),
  country_code              VARCHAR(10)  DEFAULT 'US',
  currency_code             VARCHAR(10)  DEFAULT 'USD',
  selected_category         category_id  DEFAULT 'events',
  brand_color_hex           VARCHAR(10)  DEFAULT '#CBF300',
  avatar_url                TEXT         DEFAULT 'assets/logo.svg',
  software_stack            TEXT,                   -- Editor only
  upi_id                    VARCHAR(255),           -- Editor only (masked anonymity)
  trust_score               DECIMAL(5,2) DEFAULT 80.00,
  reputation_tier           reputation_tier DEFAULT 'VERIFIED',
  completed_projects_count  INT          DEFAULT 0,
  on_time_delivery_rate     DECIMAL(5,2) DEFAULT 100.00,
  sla_breaches              INT          DEFAULT 0,
  revisions_count           INT          DEFAULT 0,
  quality_score             DECIMAL(4,2) DEFAULT 4.8,
  deadline_score            DECIMAL(4,2) DEFAULT 4.9,
  rating                    DECIMAL(4,2) DEFAULT 4.8,
  years_exp                 INT          DEFAULT 1,
  likes_count               INT          DEFAULT 0,
  is_ops                    BOOLEAN      DEFAULT FALSE,
  created_at                TIMESTAMPTZ  DEFAULT NOW(),
  updated_at                TIMESTAMPTZ  DEFAULT NOW()
);

-- Auto-create profile on Supabase Auth signup
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER 
LANGUAGE plpgsql 
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
BEGIN
  INSERT INTO public.profiles (
    id,
    email,
    role,
    full_name,
    company_name,
    software_stack,
    upi_id,
    currency_code,
    selected_category
  )
  VALUES (
    NEW.id,
    NEW.email,
    COALESCE((NEW.raw_user_meta_data->>'role')::public.user_role, 'client'::public.user_role),
    COALESCE(NEW.raw_user_meta_data->>'full_name', split_part(NEW.email, '@', 1)),
    NEW.raw_user_meta_data->>'company_name',
    NEW.raw_user_meta_data->>'software_stack',
    NEW.raw_user_meta_data->>'upi_id',
    COALESCE(NEW.raw_user_meta_data->>'currency_code', 'USD'),
    COALESCE((NEW.raw_user_meta_data->>'selected_category')::public.category_id, 'events'::public.category_id)
  )
  ON CONFLICT (id) DO UPDATE SET
    role = EXCLUDED.role,
    full_name = EXCLUDED.full_name,
    company_name = COALESCE(EXCLUDED.company_name, public.profiles.company_name),
    software_stack = COALESCE(EXCLUDED.software_stack, public.profiles.software_stack),
    upi_id = COALESCE(EXCLUDED.upi_id, public.profiles.upi_id),
    currency_code = COALESCE(EXCLUDED.currency_code, public.profiles.currency_code),
    selected_category = COALESCE(EXCLUDED.selected_category, public.profiles.selected_category),
    updated_at = NOW();
  RETURN NEW;
EXCEPTION WHEN OTHERS THEN
  INSERT INTO public.profiles (id, email, role, full_name)
  VALUES (NEW.id, NEW.email, 'client'::public.user_role, split_part(NEW.email, '@', 1))
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- ─── 2. SHOWCASE REELS ──────────────────────────────────────────────────────────

CREATE TABLE showcase_reels (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  editor_id       UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  slot_number     INT  NOT NULL CHECK (slot_number BETWEEN 1 AND 3),
  reel_title      VARCHAR(255) NOT NULL,
  category_id     category_id  NOT NULL,
  r2_object_key   TEXT,
  cdn_stream_url  TEXT NOT NULL,
  cf_video_uid    TEXT,
  is_live         BOOLEAN      DEFAULT TRUE,
  updated_at      TIMESTAMPTZ  DEFAULT NOW(),
  UNIQUE(editor_id, slot_number)
);

-- ─── 3. PROJECTS ────────────────────────────────────────────────────────────────

CREATE TABLE projects (
  id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id               UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  assigned_editor_id      UUID REFERENCES profiles(id) ON DELETE SET NULL,
  title                   VARCHAR(255) NOT NULL,
  category_id             category_id  NOT NULL,
  aspect_ratio            VARCHAR(20)  DEFAULT '9:16',
  turnaround_sla          VARCHAR(50)  DEFAULT 'Standard (48 hrs)',
  deadline_timestamp      TIMESTAMPTZ  NOT NULL,
  raw_footage_url         TEXT         NOT NULL,
  style_reference_url     TEXT,
  guidelines              TEXT,
  video_count             INT          DEFAULT 1,
  client_budget_local     DECIMAL(10,2) NOT NULL,
  client_budget_currency  VARCHAR(10)  DEFAULT 'USD',
  editor_payout_inr       DECIMAL(10,2) NOT NULL,
  platform_margin_inr     DECIMAL(10,2) NOT NULL,
  status                  project_status DEFAULT 'SUBMITTED',
  escrow_status           escrow_status  DEFAULT 'LOCKED',
  payout_status           payout_status  DEFAULT 'UNPAID',
  created_at              TIMESTAMPTZ  DEFAULT NOW(),
  updated_at              TIMESTAMPTZ  DEFAULT NOW()
);

CREATE INDEX idx_projects_client_id         ON projects(client_id);
CREATE INDEX idx_projects_editor_id         ON projects(assigned_editor_id);
CREATE INDEX idx_projects_status            ON projects(status);
CREATE INDEX idx_projects_category          ON projects(category_id);
CREATE INDEX idx_projects_deadline          ON projects(deadline_timestamp);

-- ─── 4. PROPOSALS ────────────────────────────────────────────────────────────────

CREATE TABLE proposals (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id  UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  editor_id   UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  pitch_text  TEXT NOT NULL,
  bid_score   DECIMAL(5,2) NOT NULL DEFAULT 0,
  is_assigned BOOLEAN DEFAULT FALSE,
  created_at  TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(project_id, editor_id)  -- one proposal per editor per project
);

CREATE INDEX idx_proposals_project_id ON proposals(project_id);
CREATE INDEX idx_proposals_bid_score  ON proposals(bid_score DESC);

-- ─── 5. DELIVERABLES ─────────────────────────────────────────────────────────────

CREATE TABLE deliverables (
  id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id           UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  version              INT  NOT NULL,
  r2_video_key         TEXT,
  cdn_watermarked_url  TEXT NOT NULL,
  master_download_url  TEXT,
  cf_video_uid         TEXT,
  ops_notes            TEXT,
  ops_approved         BOOLEAN DEFAULT FALSE,
  created_at           TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(project_id, version)
);

CREATE INDEX idx_deliverables_project_id ON deliverables(project_id);
CREATE INDEX idx_deliverables_ops_approved ON deliverables(ops_approved);

-- ─── 6. VIDEO TIMESTAMP FEEDBACK ──────────────────────────────────────────────

CREATE TABLE video_feedback (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  deliverable_id   UUID NOT NULL REFERENCES deliverables(id) ON DELETE CASCADE,
  author_id        UUID REFERENCES profiles(id) ON DELETE SET NULL,
  timestamp_marker VARCHAR(20) NOT NULL,
  comment_text     TEXT NOT NULL,
  created_at       TIMESTAMPTZ DEFAULT NOW()
);

-- ─── 7. PROJECT MESSAGES ───────────────────────────────────────────────────────

CREATE TABLE project_messages (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id      UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  sender_id       UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  original_text   TEXT NOT NULL,
  sanitized_text  TEXT NOT NULL,
  is_blocked      BOOLEAN DEFAULT FALSE,
  created_at      TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_messages_project_id ON project_messages(project_id);
CREATE INDEX idx_messages_blocked    ON project_messages(is_blocked) WHERE is_blocked = TRUE;

-- ─── 8. PAYOUT REQUESTS ────────────────────────────────────────────────────────

CREATE TABLE payout_requests (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  editor_id    UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  project_ids  UUID[] NOT NULL,
  amount_inr   DECIMAL(10,2) NOT NULL,
  upi_id       VARCHAR(255) NOT NULL,
  status       payout_status DEFAULT 'REQUESTED',
  ops_notes    TEXT,
  created_at   TIMESTAMPTZ DEFAULT NOW(),
  processed_at TIMESTAMPTZ
);

CREATE INDEX idx_payout_requests_editor_id ON payout_requests(editor_id);
CREATE INDEX idx_payout_requests_status    ON payout_requests(status);

-- ─── 9. DISCOVER FEED VIEW ─────────────────────────────────────────────────────

CREATE OR REPLACE VIEW v_discover_feed AS
  -- Showcase reels from editor portfolios
  SELECT
    sr.id            AS feed_id,
    sr.reel_title    AS title,
    sr.category_id   AS category,
    sr.cdn_stream_url AS video_url,
    sr.cf_video_uid,
    sr.likes_count,
    p.full_name      AS editor_name,
    p.avatar_url     AS editor_avatar,
    p.trust_score,
    p.reputation_tier,
    'SHOWCASE_REEL'  AS source_type,
    sr.updated_at    AS published_at
  FROM showcase_reels sr
  JOIN profiles p ON sr.editor_id = p.id
  WHERE sr.is_live = TRUE AND p.role = 'editor'

  UNION ALL

  -- Completed & Ops-approved deliverables
  SELECT
    d.id             AS feed_id,
    proj.title,
    proj.category_id AS category,
    d.cdn_watermarked_url AS video_url,
    d.cf_video_uid,
    p.full_name      AS editor_name,
    p.avatar_url     AS editor_avatar,
    p.trust_score,
    p.reputation_tier,
    'PAST_CLIENT_WORK' AS source_type,
    d.created_at     AS published_at
  FROM projects proj
  JOIN deliverables d ON proj.id = d.project_id AND d.ops_approved = TRUE
  JOIN profiles p     ON proj.assigned_editor_id = p.id
  WHERE proj.status = 'COMPLETED';

-- ─── 10. ROW LEVEL SECURITY ────────────────────────────────────────────────────

ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;
-- SECURITY DEFINER avoids policy recursion when checking the Ops flag.
CREATE OR REPLACE FUNCTION public.is_ops()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles WHERE id = auth.uid() AND is_ops = TRUE
  );
$$;

CREATE POLICY "profiles_self_rw"  ON profiles USING (id = auth.uid()) WITH CHECK (id = auth.uid());
CREATE POLICY "profiles_ops_read" ON profiles FOR SELECT USING (
  public.is_ops()
);
CREATE POLICY "profiles_editor_public_read" ON profiles FOR SELECT USING (role = 'editor');

ALTER TABLE projects ENABLE ROW LEVEL SECURITY;
CREATE POLICY "projects_client_own"     ON projects FOR ALL    USING (client_id = auth.uid());
CREATE POLICY "projects_editor_bidding" ON projects FOR SELECT USING (status IN ('SUBMITTED','BIDDING'));
CREATE POLICY "projects_editor_assigned" ON projects FOR SELECT USING (assigned_editor_id = auth.uid());
CREATE POLICY "projects_ops_all"        ON projects USING (
  public.is_ops()
);

ALTER TABLE proposals ENABLE ROW LEVEL SECURITY;
CREATE POLICY "proposals_editor_own" ON proposals USING (editor_id = auth.uid());
CREATE POLICY "proposals_ops_all"    ON proposals USING (
  public.is_ops()
);

ALTER TABLE deliverables ENABLE ROW LEVEL SECURITY;
CREATE POLICY "deliverables_project_parties" ON deliverables FOR SELECT USING (
  EXISTS (
    SELECT 1 FROM projects
    WHERE projects.id = deliverables.project_id
    AND (projects.client_id = auth.uid() OR projects.assigned_editor_id = auth.uid())
  )
);
CREATE POLICY "deliverables_ops_all" ON deliverables USING (
  public.is_ops()
);

ALTER TABLE project_messages ENABLE ROW LEVEL SECURITY;
CREATE POLICY "messages_project_parties" ON project_messages USING (
  EXISTS (
    SELECT 1 FROM projects
    WHERE projects.id = project_messages.project_id
    AND (projects.client_id = auth.uid() OR projects.assigned_editor_id = auth.uid())
  )
);
CREATE POLICY "messages_ops_all" ON project_messages USING (
  public.is_ops()
);

ALTER TABLE payout_requests ENABLE ROW LEVEL SECURITY;
CREATE POLICY "payouts_editor_own" ON payout_requests USING (editor_id = auth.uid());
CREATE POLICY "payouts_ops_all"    ON payout_requests USING (
  public.is_ops()
);

-- ─── 11. REALTIME ──────────────────────────────────────────────────────────────
-- Enable Supabase Realtime on key tables for live project status updates

ALTER PUBLICATION supabase_realtime ADD TABLE projects;
ALTER PUBLICATION supabase_realtime ADD TABLE project_messages;
ALTER PUBLICATION supabase_realtime ADD TABLE deliverables;
ALTER PUBLICATION supabase_realtime ADD TABLE proposals;

-- ─── DONE ──────────────────────────────────────────────────────────────────────
-- After running this schema:
-- 1. Go to Authentication > Providers and enable Email auth
-- 2. Copy your project URL and anon key to .env
-- 3. Copy your service role key to .env (server-side only)
-- 4. Test with: POST /api/auth/register

-- ─── 12. REEL LIKES ────────────────────────────────────────────────────────────

CREATE TABLE reel_likes (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reel_id     UUID NOT NULL REFERENCES showcase_reels(id) ON DELETE CASCADE,
  user_id     UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  created_at  TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(reel_id, user_id)
);

ALTER TABLE showcase_reels ADD COLUMN IF NOT EXISTS likes_count INT DEFAULT 0;

-- ─── 13. VIEWS ────────────────────────────────────────────────────────────

CREATE OR REPLACE VIEW v_discover_feed AS
  -- Showcase reels from editor portfolios
  SELECT
    sr.id            AS feed_id,
    sr.reel_title    AS title,
    sr.category_id   AS category,
    sr.cdn_stream_url AS video_url,
    sr.cf_video_uid,
    sr.likes_count,
    p.full_name      AS editor_name,
    p.avatar_url     AS editor_avatar,
    p.trust_score,
    p.reputation_tier,
    'SHOWCASE_REEL'  AS source_type,
    sr.updated_at    AS published_at
  FROM showcase_reels sr
  JOIN profiles p ON sr.editor_id = p.id
  WHERE sr.is_live = TRUE AND p.role = 'editor'

  UNION ALL

  -- Completed & Ops-approved deliverables
  SELECT
    d.id             AS feed_id,
    proj.title,
    proj.category_id AS category,
    d.cdn_watermarked_url AS video_url,
    d.cf_video_uid,
    NULL             AS likes_count,
    p.full_name      AS editor_name,
    p.avatar_url     AS editor_avatar,
    p.trust_score,
    p.reputation_tier,
    'PAST_CLIENT_WORK' AS source_type,
    d.created_at     AS published_at
  FROM projects proj
  JOIN deliverables d ON proj.id = d.project_id AND d.ops_approved = TRUE
  JOIN profiles p     ON proj.assigned_editor_id = p.id
  WHERE proj.status = 'COMPLETED';
