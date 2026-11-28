import { randomUUID } from "node:crypto";
import { all, one, ORG, run, type Db } from "./db";
import { AppError } from "./errors";
import type { Dialogue, Intelligence, Language, Scenario } from "@/lib/schemas";

export type Representative = { id: string; name: string; territory: string };
export type Account = { id: string; name: string; territory: string; kind: string | null };
export type Contact = { id: string; account_id: string; name: string; role: string | null };
export type Opportunity = {
  id: string; account_id: string; account: string; territory: string; product_id: string;
  product: string; representative_id: string; representative: string; stage: string;
  value_inr: number | null; decision_maker: string | null; objections: string[];
  next_action: string | null; follow_up_date: string | null;
};
export type Meeting = {
  id: string; account_id: string; account: string; representative_id: string; representative: string;
  opportunity_id: string | null; product: string | null; product_id: string | null;
  session_id: string | null; kind: "visit" | "debrief"; occurred_at: string; summary: string;
  transcript: string | null; diagnosis: Intelligence | null; source_mode: "demo" | "live";
};
export type Observation = {
  id: string; meeting_id: string; account_id: string; account: string; representative_id: string;
  representative: string; product_id: string; product: string; territory: string; observed_at: string;
  category: string; tags: string[]; text: string; excerpt: string; verification_status: string; source_mode: "demo" | "live";
};
type Classification = "supporting" | "contradictory" | "inconclusive";
export type Evidence = Observation & { classification: Classification; rationale: string };
export type Hypothesis = {
  id: string; title: string; description: string; tags: string[]; status: string; updated_at: string;
  evidence: Evidence[]; counts: Record<Classification, number>;
};
export type Assignment = {
  id: string; question: string; hypothesis_id: string; hypothesis: string; representative_id: string; representative: string;
  visit_id: string; account: string; occurred_at: string; assigned_at: string; answered_meeting_id: string | null;
};
export type Task = {
  id: string; representative_id: string; opportunity_id: string | null; title: string; due_date: string | null; account: string | null;
};
export type Turn = { id: string; role: "representative" | "assistant"; text: string };
export type Session = {
  id: string; representative_id: string; mode: "demo" | "live"; scenario: Scenario | null;
  language: Language; state: "open" | "review" | "saved"; revision: number; draft: Dialogue | null;
  turns: Turn[]; meetingId: string | null;
};

const opportunitySql = `SELECT o.*,a.name account,a.territory,p.name product,r.name representative,c.name decision_maker
  FROM opportunities o JOIN accounts a ON a.id=o.account_id JOIN products p ON p.id=o.product_id
  JOIN representatives r ON r.id=o.representative_id LEFT JOIN contacts c ON c.id=o.decision_maker_id`;
const meetingSql = `SELECT m.*,a.name account,r.name representative,p.name product,o.product_id
  FROM meetings m JOIN accounts a ON a.id=m.account_id JOIN representatives r ON r.id=m.representative_id
  LEFT JOIN opportunities o ON o.id=m.opportunity_id LEFT JOIN products p ON p.id=o.product_id`;
const observationSql = `SELECT o.id,o.meeting_id,o.account_id,a.name account,o.representative_id,
  r.name representative,o.product_id,p.name product,o.territory,o.observed_at,o.category,o.tags,
  o.text,o.excerpt,o.verification_status,m.source_mode`;
const observationJoins = `FROM observations o JOIN accounts a ON a.id=o.account_id
  JOIN representatives r ON r.id=o.representative_id JOIN products p ON p.id=o.product_id
  JOIN meetings m ON m.id=o.meeting_id`;

export const now = () => new Date().toISOString();
export const canonical = (text: string) => text.toLowerCase().normalize("NFKC").replace(/[^\p{L}\p{M}\p{N}]+/gu, " ").trim();

export function representatives(db: Db) {
  return all<Representative>(db, "SELECT id,name,territory FROM representatives WHERE organisation_id=? AND selectable=1 ORDER BY rowid", ORG);
}

export function accounts(db: Db) {
  return all<Account>(db, "SELECT id,name,territory,kind FROM accounts WHERE organisation_id=? ORDER BY name", ORG);
}

export function opportunities(db: Db) {
  const rows = all<Omit<Opportunity, "objections"> & { objections: string }>(db, `${opportunitySql} WHERE o.organisation_id=? ORDER BY o.rowid DESC`, ORG);
  return rows.map(row => ({ ...row, objections: JSON.parse(row.objections) as string[] }));
}

export function meetings(db: Db) {
  const rows = all<Omit<Meeting, "diagnosis"> & { diagnosis: string | null }>(db, `${meetingSql} WHERE m.organisation_id=? ORDER BY m.occurred_at DESC`, ORG);
  return rows.map(row => ({ ...row, diagnosis: row.diagnosis ? JSON.parse(row.diagnosis) as Intelligence : null }));
}

export function observations(db: Db) {
  const rows = all<Omit<Observation, "tags"> & { tags: string }>(db, `${observationSql} ${observationJoins} WHERE o.organisation_id=? ORDER BY o.observed_at DESC`, ORG);
  return rows.map(row => ({ ...row, tags: JSON.parse(row.tags) as string[] }));
}

export function hypotheses(db: Db) {
  const rows = all<Omit<Hypothesis, "tags" | "evidence" | "counts"> & { tags: string }>(db,
    "SELECT id,title,description,tags,status,updated_at FROM hypotheses WHERE organisation_id=? ORDER BY updated_at DESC,rowid", ORG);
  const evidence = all<Omit<Evidence, "tags"> & { tags: string; hypothesis_id: string }>(db, `
    ${observationSql},e.hypothesis_id,e.classification,e.rationale ${observationJoins}
    JOIN hypothesis_evidence e ON e.observation_id=o.id WHERE o.organisation_id=? ORDER BY o.observed_at DESC`, ORG);
  return rows.map(row => {
    const items = evidence.filter(item => item.hypothesis_id === row.id).map(item => ({ ...item, tags: JSON.parse(item.tags) as string[] }));
    const counts = { supporting: 0, contradictory: 0, inconclusive: 0 };
    for (const item of items) counts[item.classification]++;
    return { ...row, evidence: items, counts, tags: JSON.parse(row.tags) as string[] };
  });
}

export function assignments(db: Db) {
  return all<Assignment>(db, `SELECT x.id,q.question,h.id hypothesis_id,h.title hypothesis,x.representative_id,r.name representative,
    x.visit_id,a.name account,m.occurred_at,x.assigned_at,x.answered_meeting_id
    FROM research_assignments x JOIN research_questions q ON q.id=x.question_id JOIN hypotheses h ON h.id=q.hypothesis_id
    JOIN representatives r ON r.id=x.representative_id JOIN meetings m ON m.id=x.visit_id JOIN accounts a ON a.id=m.account_id
    WHERE x.organisation_id=? ORDER BY x.assigned_at DESC,m.occurred_at`, ORG);
}

export function unassignedQuestions(db: Db) {
  return all<{ id: string; hypothesis_id: string; question: string }>(db, `
    SELECT q.id,q.hypothesis_id,q.question FROM research_questions q
    WHERE q.organisation_id=? AND NOT EXISTS (SELECT 1 FROM research_assignments x WHERE x.question_id=q.id)
    ORDER BY q.created_at DESC`, ORG);
}

export function snapshot(db: Db) {
  return {
    loadedAt: now(), representatives: representatives(db), accounts: accounts(db), opportunities: opportunities(db),
    meetings: meetings(db), observations: observations(db), hypotheses: hypotheses(db), assignments: assignments(db), unassignedQuestions: unassignedQuestions(db),
    contacts: all<Contact>(db, "SELECT id,account_id,name,role FROM contacts WHERE organisation_id=? ORDER BY name", ORG),
    tasks: all<Task>(db, `SELECT t.id,t.representative_id,t.opportunity_id,t.title,t.due_date,a.name account
      FROM tasks t LEFT JOIN opportunities o ON o.id=t.opportunity_id LEFT JOIN accounts a ON a.id=o.account_id
      WHERE t.organisation_id=? AND t.completed_at IS NULL ORDER BY t.due_date IS NULL,t.due_date`, ORG),
  };
}
export type Snapshot = ReturnType<typeof snapshot>;

export function session(db: Db, id: string): Session {
  const row = one<Omit<Session, "turns" | "meetingId" | "draft"> & { draft: string | null; meetingId: string | null }>(db, `
    SELECT s.id,s.representative_id,s.mode,s.scenario,s.language,s.state,s.revision,s.draft,m.id meetingId
    FROM debrief_sessions s LEFT JOIN meetings m ON m.session_id=s.id WHERE s.id=? AND s.organisation_id=?`, id, ORG);
  if (!row) throw new AppError("This debrief could not be found.", 404);
  return {
    ...row, draft: row.draft ? JSON.parse(row.draft) as Dialogue : null,
    turns: all<Turn>(db, "SELECT id,role,text FROM conversation_turns WHERE organisation_id=? AND session_id=? ORDER BY ordinal", ORG,id)
  };
}

export function addTurn(db: Db, sessionId: string, ordinal: number, role: Turn["role"], text: string) {
  run(db, "INSERT INTO conversation_turns VALUES (?,?,?,?,?,?,?)", randomUUID(), ORG, sessionId, ordinal, role, text, now());
}


