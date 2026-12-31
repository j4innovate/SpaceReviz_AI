-- SpaceReviz AI - Initial PostgreSQL + pgvector Schema
-- Matches the 8-page architecture blueprint (J4_Innovate)

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
-- Note: Enable pgvector extension once installed on PostgreSQL server:
-- CREATE EXTENSION IF NOT EXISTS "vector";

-- 1. Organisations (Builders / Design Firms)
CREATE TABLE IF NOT EXISTS organisations (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    name TEXT NOT NULL,
    token_limit INTEGER NOT NULL DEFAULT 500000,
    tokens_used INTEGER NOT NULL DEFAULT 0,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Users (builder, staff, designer, admin)
CREATE TABLE IF NOT EXISTS users (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    organisation_id UUID REFERENCES organisations(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    email TEXT UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL CHECK (role IN ('builder', 'staff', 'designer', 'admin')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. Projects (Buildings / Flats)
CREATE TABLE IF NOT EXISTS projects (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    organisation_id UUID NOT NULL REFERENCES organisations(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    unit_system TEXT NOT NULL DEFAULT 'feet' CHECK (unit_system IN ('feet', 'metres')),
    created_by UUID REFERENCES users(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. Rooms (Measurements, floor plan, optional photo)
CREATE TABLE IF NOT EXISTS rooms (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    room_type TEXT NOT NULL,
    length NUMERIC(10, 2) NOT NULL,
    width NUMERIC(10, 2) NOT NULL,
    height NUMERIC(10, 2) NOT NULL,
    doors_json JSONB NOT NULL DEFAULT '[]'::jsonb,
    windows_json JSONB NOT NULL DEFAULT '[]'::jsonb,
    floor_plan_key TEXT,
    photo_key TEXT,
    features_confirmed BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 5. Design Sessions (Preferences & conversation state)
CREATE TABLE IF NOT EXISTS design_sessions (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    room_id UUID NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
    created_by UUID REFERENCES users(id),
    status TEXT NOT NULL DEFAULT 'draft' CHECK (
        status IN ('draft', 'needs_input', 'awaiting_approval', 'approved', 'rendering', 'completed', 'failed')
    ),
    preferences_json JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 6. Design Versions (2D Layout JSON + revisions)
CREATE TABLE IF NOT EXISTS design_versions (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    session_id UUID NOT NULL REFERENCES design_sessions(id) ON DELETE CASCADE,
    parent_version_id UUID REFERENCES design_versions(id),
    version_number INTEGER NOT NULL,
    layout_2d_json JSONB NOT NULL,
    validation_passed BOOLEAN NOT NULL DEFAULT FALSE,
    validation_notes JSONB NOT NULL DEFAULT '[]'::jsonb,
    is_approved BOOLEAN NOT NULL DEFAULT FALSE,
    model_version TEXT,
    prompt_version TEXT,
    tokens_input INTEGER NOT NULL DEFAULT 0,
    tokens_output INTEGER NOT NULL DEFAULT 0,
    estimated_cost_usd NUMERIC(10, 6) NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 7. Render Jobs (Queue + GPU Blender renders + cost tracking)
CREATE TABLE IF NOT EXISTS render_jobs (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    version_id UUID NOT NULL REFERENCES design_versions(id) ON DELETE CASCADE,
    idempotency_key TEXT UNIQUE NOT NULL,
    status TEXT NOT NULL DEFAULT 'queued' CHECK (
        status IN ('queued', 'running', 'completed', 'failed', 'cancelled')
    ),
    retry_count INTEGER NOT NULL DEFAULT 0,
    output_360_keys JSONB NOT NULL DEFAULT '[]'::jsonb,
    thumbnail_key TEXT,
    glb_key TEXT,
    walkthrough_meta_json JSONB NOT NULL DEFAULT '{}'::jsonb,
    tokens_input INTEGER NOT NULL DEFAULT 0,
    tokens_output INTEGER NOT NULL DEFAULT 0,
    estimated_cost_usd NUMERIC(10, 4) NOT NULL DEFAULT 0,
    error_message TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 8. Catalogue Items (Furniture, wall finishes, floors, woods, fabrics, POP ceilings, lighting)
CREATE TABLE IF NOT EXISTS catalogue_items (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    category TEXT NOT NULL,
    name TEXT NOT NULL,
    theme TEXT,
    dimensions_json JSONB,
    asset_key TEXT,
    licence_type TEXT,
    price_band TEXT,
    approval_status TEXT NOT NULL DEFAULT 'pending' CHECK (approval_status IN ('pending', 'approved', 'rejected')),
    embedding JSONB, -- Replace with vector(1536) when pgvector is enabled
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 9. Private Share Links (Customer no-login view)
CREATE TABLE IF NOT EXISTS share_links (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    session_id UUID NOT NULL REFERENCES design_sessions(id) ON DELETE CASCADE,
    version_id UUID NOT NULL REFERENCES design_versions(id) ON DELETE CASCADE,
    token_hash TEXT UNIQUE NOT NULL,
    expires_at TIMESTAMPTZ,
    revoked_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 10. Audit Logs (Admin & cost tracking)
CREATE TABLE IF NOT EXISTS audit_logs (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    organisation_id UUID REFERENCES organisations(id) ON DELETE SET NULL,
    actor_id UUID REFERENCES users(id) ON DELETE SET NULL,
    action TEXT NOT NULL,
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
