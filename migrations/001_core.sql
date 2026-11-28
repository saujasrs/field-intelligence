CREATE TABLE organisations (
  id TEXT PRIMARY KEY, name TEXT NOT NULL
);
CREATE TABLE representatives (
  id TEXT PRIMARY KEY, organisation_id TEXT NOT NULL REFERENCES organisations(id),
  name TEXT NOT NULL, territory TEXT NOT NULL, selectable INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE accounts (
  id TEXT PRIMARY KEY, organisation_id TEXT NOT NULL REFERENCES organisations(id),
  name TEXT NOT NULL, territory TEXT NOT NULL, kind TEXT,
  UNIQUE (organisation_id, name COLLATE NOCASE)
);
CREATE TABLE contacts (
  id TEXT PRIMARY KEY, organisation_id TEXT NOT NULL REFERENCES organisations(id),
  account_id TEXT NOT NULL REFERENCES accounts(id), name TEXT NOT NULL, role TEXT,
  UNIQUE (account_id, name COLLATE NOCASE)
);
CREATE TABLE products (
  id TEXT PRIMARY KEY, organisation_id TEXT NOT NULL REFERENCES organisations(id),
  name TEXT NOT NULL, UNIQUE (organisation_id, name COLLATE NOCASE)
);
CREATE TABLE opportunities (
  id TEXT PRIMARY KEY, organisation_id TEXT NOT NULL REFERENCES organisations(id),
  account_id TEXT NOT NULL REFERENCES accounts(id), product_id TEXT NOT NULL REFERENCES products(id),
  representative_id TEXT NOT NULL REFERENCES representatives(id), decision_maker_id TEXT REFERENCES contacts(id),
  stage TEXT NOT NULL CHECK (stage IN ('New','Qualified','Demonstration','Evaluation','Negotiation','Won','Lost')),
  value_inr INTEGER CHECK (value_inr >= 0), objections TEXT NOT NULL DEFAULT '[]',
  next_action TEXT, follow_up_date TEXT
);
CREATE TABLE debrief_sessions (
  id TEXT PRIMARY KEY, organisation_id TEXT NOT NULL REFERENCES organisations(id),
  representative_id TEXT NOT NULL REFERENCES representatives(id), mode TEXT NOT NULL CHECK(mode IN ('demo','live')),
  scenario TEXT, language TEXT NOT NULL, state TEXT NOT NULL CHECK (state IN ('open','review','saved')),
  revision INTEGER NOT NULL DEFAULT 0, draft TEXT, created_at TEXT NOT NULL
);
CREATE TABLE meetings (
  id TEXT PRIMARY KEY, organisation_id TEXT NOT NULL REFERENCES organisations(id),
  account_id TEXT NOT NULL REFERENCES accounts(id), representative_id TEXT NOT NULL REFERENCES representatives(id),
  opportunity_id TEXT REFERENCES opportunities(id), session_id TEXT UNIQUE REFERENCES debrief_sessions(id),
  kind TEXT NOT NULL CHECK (kind IN ('visit','debrief')), occurred_at TEXT NOT NULL,
  summary TEXT NOT NULL, transcript TEXT, diagnosis TEXT, source_mode TEXT NOT NULL
);
CREATE TABLE conversation_turns (
  id TEXT PRIMARY KEY, organisation_id TEXT NOT NULL REFERENCES organisations(id),
  session_id TEXT NOT NULL REFERENCES debrief_sessions(id) ON DELETE CASCADE,
  ordinal INTEGER NOT NULL, role TEXT NOT NULL CHECK (role IN ('representative','assistant')),
  text TEXT NOT NULL, created_at TEXT NOT NULL, UNIQUE (session_id, ordinal)
);
CREATE TABLE observations (
  id TEXT PRIMARY KEY, organisation_id TEXT NOT NULL REFERENCES organisations(id),
  meeting_id TEXT NOT NULL REFERENCES meetings(id), account_id TEXT NOT NULL REFERENCES accounts(id),
  representative_id TEXT NOT NULL REFERENCES representatives(id), product_id TEXT NOT NULL REFERENCES products(id),
  territory TEXT NOT NULL, observed_at TEXT NOT NULL, category TEXT NOT NULL,
  tags TEXT NOT NULL, text TEXT NOT NULL, excerpt TEXT NOT NULL,
  verification_status TEXT NOT NULL DEFAULT 'Representative reported',
  UNIQUE (meeting_id, category, excerpt)
);
CREATE TABLE tasks (
  id TEXT PRIMARY KEY, organisation_id TEXT NOT NULL REFERENCES organisations(id),
  representative_id TEXT NOT NULL REFERENCES representatives(id), opportunity_id TEXT REFERENCES opportunities(id),
  meeting_id TEXT REFERENCES meetings(id), title TEXT NOT NULL, due_date TEXT, completed_at TEXT,
  UNIQUE (meeting_id, title)
);
CREATE TABLE hypotheses (
  id TEXT PRIMARY KEY, organisation_id TEXT NOT NULL REFERENCES organisations(id),
  title TEXT NOT NULL, canonical_key TEXT NOT NULL, description TEXT NOT NULL, tags TEXT NOT NULL,
  status TEXT NOT NULL CHECK(status IN ('Emerging','Investigating','Mixed evidence','Requires further validation','Archived')),
  updated_at TEXT NOT NULL, UNIQUE (organisation_id, canonical_key)
);
CREATE TABLE hypothesis_evidence (
  organisation_id TEXT NOT NULL REFERENCES organisations(id),
  hypothesis_id TEXT NOT NULL REFERENCES hypotheses(id), observation_id TEXT NOT NULL REFERENCES observations(id),
  classification TEXT NOT NULL CHECK (classification IN ('supporting','contradictory','inconclusive')),
  rationale TEXT NOT NULL, created_at TEXT NOT NULL, PRIMARY KEY (hypothesis_id, observation_id)
);
CREATE TABLE research_questions (
  id TEXT PRIMARY KEY, organisation_id TEXT NOT NULL REFERENCES organisations(id),
  hypothesis_id TEXT NOT NULL REFERENCES hypotheses(id), question TEXT NOT NULL,
  canonical_key TEXT NOT NULL, created_at TEXT NOT NULL, UNIQUE(hypothesis_id, canonical_key)
);
CREATE TABLE research_assignments (
  id TEXT PRIMARY KEY, organisation_id TEXT NOT NULL REFERENCES organisations(id),
  question_id TEXT NOT NULL REFERENCES research_questions(id), representative_id TEXT NOT NULL REFERENCES representatives(id),
  visit_id TEXT NOT NULL REFERENCES meetings(id), assigned_at TEXT NOT NULL, answered_meeting_id TEXT REFERENCES meetings(id),
  UNIQUE(question_id, visit_id)
);
CREATE TABLE audit_logs (
  id TEXT PRIMARY KEY, organisation_id TEXT NOT NULL REFERENCES organisations(id),
  representative_id TEXT NOT NULL REFERENCES representatives(id), action TEXT NOT NULL,
  entity_id TEXT NOT NULL, details TEXT NOT NULL, created_at TEXT NOT NULL
);

CREATE INDEX accounts_org_territory ON accounts(organisation_id, territory);
CREATE INDEX opportunities_rep ON opportunities(organisation_id, representative_id);
CREATE INDEX meetings_rep_date ON meetings(organisation_id, representative_id, kind, occurred_at);
CREATE INDEX meetings_opp_date ON meetings(opportunity_id, occurred_at);
CREATE INDEX meetings_account_date ON meetings(account_id, occurred_at);
CREATE INDEX observations_org_category ON observations(organisation_id, category, observed_at);
CREATE INDEX observations_meeting ON observations(meeting_id);
CREATE INDEX evidence_observation ON hypothesis_evidence(observation_id);
CREATE INDEX tasks_rep_due ON tasks(organisation_id, representative_id, completed_at, due_date);
CREATE INDEX assignments_rep ON research_assignments(organisation_id, representative_id, answered_meeting_id);
