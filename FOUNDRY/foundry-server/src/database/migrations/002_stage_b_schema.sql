-- Foundry Education Server — Migration 002: Stage B Schema
-- Campuses, Departments, Administrators, Invitations, and Policies

CREATE TABLE IF NOT EXISTS campuses (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL,
  name TEXT NOT NULL,
  code TEXT NOT NULL,
  type TEXT NOT NULL DEFAULT 'physical', -- physical, online, satellite, research
  address TEXT,
  timezone TEXT NOT NULL DEFAULT 'UTC',
  contact_json TEXT NOT NULL DEFAULT '{}',
  status TEXT NOT NULL DEFAULT 'active', -- active, archived, maintenance
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_campuses_org ON campuses(organization_id);

CREATE TABLE IF NOT EXISTS departments (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL,
  campus_id TEXT,
  name TEXT NOT NULL,
  code TEXT NOT NULL,
  description TEXT,
  department_head_id TEXT,
  parent_department_id TEXT,
  contact_json TEXT NOT NULL DEFAULT '{}',
  status TEXT NOT NULL DEFAULT 'active',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE,
  FOREIGN KEY (campus_id) REFERENCES campuses(id) ON DELETE SET NULL,
  FOREIGN KEY (parent_department_id) REFERENCES departments(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_departments_org ON departments(organization_id);
CREATE INDEX IF NOT EXISTS idx_departments_campus ON departments(campus_id);

CREATE TABLE IF NOT EXISTS account_invitations (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL,
  email TEXT NOT NULL,
  role TEXT NOT NULL,
  target_profile_type TEXT NOT NULL, -- student, educator, administrator
  token_hash TEXT NOT NULL UNIQUE,
  expires_at INTEGER NOT NULL,
  is_used INTEGER NOT NULL DEFAULT 0,
  created_by TEXT,
  created_at INTEGER NOT NULL,
  FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_invitations_org ON account_invitations(organization_id);
CREATE INDEX IF NOT EXISTS idx_invitations_token ON account_invitations(token_hash);

CREATE TABLE IF NOT EXISTS institution_policies (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL,
  policy_type TEXT NOT NULL, -- academic, ai, privacy
  settings_json TEXT NOT NULL DEFAULT '{}',
  updated_by TEXT,
  updated_at INTEGER NOT NULL,
  FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE,
  UNIQUE(organization_id, policy_type)
);

CREATE INDEX IF NOT EXISTS idx_policies_org ON institution_policies(organization_id);
