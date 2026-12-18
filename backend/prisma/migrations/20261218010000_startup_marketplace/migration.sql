CREATE TYPE "StartupStage" AS ENUM ('IDEA', 'PROTOTYPE', 'MVP', 'EARLY_STAGE', 'REVENUE_GENERATING');
CREATE TYPE "StartupStatus" AS ENUM ('DRAFT', 'PUBLISHED', 'ARCHIVED');
CREATE TYPE "StartupVisibility" AS ENUM ('PRIVATE', 'PUBLIC');
CREATE TYPE "StartupImageKind" AS ENUM ('LOGO', 'COVER', 'SCREENSHOT');

CREATE TABLE startups (
  id UUID PRIMARY KEY,
  owner_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE ON UPDATE CASCADE,
  name TEXT NOT NULL,
  tagline TEXT NOT NULL DEFAULT '',
  industry TEXT,
  stage "StartupStage",
  problem TEXT NOT NULL DEFAULT '',
  solution TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  business_model TEXT NOT NULL DEFAULT '',
  target_customers TEXT NOT NULL DEFAULT '',
  tech_stack TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  founder_info TEXT NOT NULL DEFAULT '',
  team_size INTEGER,
  traction TEXT NOT NULL DEFAULT '',
  revenue TEXT NOT NULL DEFAULT '',
  demo_url TEXT NOT NULL DEFAULT '',
  website_url TEXT NOT NULL DEFAULT '',
  status "StartupStatus" NOT NULL DEFAULT 'DRAFT',
  visibility "StartupVisibility" NOT NULL DEFAULT 'PRIVATE',
  is_demo BOOLEAN NOT NULL DEFAULT false,
  published_at TIMESTAMPTZ(3),
  archived_at TIMESTAMPTZ(3),
  created_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ(3) NOT NULL,
  search_document tsvector GENERATED ALWAYS AS (
     setweight(to_tsvector('simple', name || ' ' || tagline), 'A') ||
     setweight(to_tsvector('simple', COALESCE(industry, '') || ' ' || replace(COALESCE(industry, ''), '_', ' ')), 'B') ||
     setweight(to_tsvector('simple', description || ' ' || problem || ' ' || solution || ' ' || target_customers), 'C')
  ) STORED,
  CONSTRAINT startups_team_size_positive CHECK (team_size IS NULL OR team_size > 0),
  CONSTRAINT startups_publication_state CHECK (
    (status = 'DRAFT' AND published_at IS NULL AND archived_at IS NULL) OR
    (status = 'PUBLISHED' AND visibility = 'PUBLIC' AND published_at IS NOT NULL AND archived_at IS NULL) OR
    (status = 'ARCHIVED' AND published_at IS NOT NULL AND archived_at IS NOT NULL)
  )
);

CREATE INDEX startups_owner_id_updated_at_idx ON startups (owner_id, updated_at DESC);
CREATE INDEX startups_status_visibility_published_at_idx ON startups (status, visibility, published_at DESC);
CREATE INDEX startups_search_idx ON startups USING gin(search_document)
WHERE status = 'PUBLISHED' AND visibility = 'PUBLIC';

CREATE TABLE startup_images (
  id UUID PRIMARY KEY,
  startup_id UUID NOT NULL REFERENCES startups(id) ON DELETE CASCADE ON UPDATE CASCADE,
  kind "StartupImageKind" NOT NULL,
  position INTEGER NOT NULL,
  public_id TEXT NOT NULL,
  CONSTRAINT startup_images_slot_check CHECK (
    (kind = 'SCREENSHOT' AND position BETWEEN 0 AND 4) OR
    (kind IN ('LOGO', 'COVER') AND position = 0)
  )
);

CREATE UNIQUE INDEX startup_images_startup_id_kind_position_key ON startup_images (startup_id, kind, position);
CREATE UNIQUE INDEX startup_images_public_id_key ON startup_images (public_id);
