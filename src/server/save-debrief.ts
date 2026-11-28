import { randomUUID } from "node:crypto";
import type { CRM, Intelligence } from "@/lib/schemas";
import { all, one, ORG, run, transaction, type Db } from "./db";
import { AppError } from "./errors";
import { addTurn, canonical, now, session, type Session } from "./repository";

function resolveOpportunity(db: Db, current: Session, crm: CRM) {
  type Deal = { id: string; account_id: string; product_id: string; objections: string };
  let deal = crm.opportunity_id ? one<Deal>(db, "SELECT * FROM opportunities WHERE organisation_id=? AND representative_id=? AND id=?", ORG, current.representative_id, crm.opportunity_id) : undefined;
  if (crm.opportunity_id && !deal) throw new AppError("This opportunity is no longer available.", 409);
  let account: string | null | undefined = deal?.account_id ?? crm.account_id;
  if (!account && crm.account_name) {
    account = one<{id: string}>(db, "SELECT id FROM accounts WHERE organisation_id=? AND name=? COLLATE NOCASE", ORG, crm.account_name)?.id;
    if (!account) {
      const rep = one<{ territory: string }>(db, "SELECT territory FROM representatives WHERE id=? AND organisation_id=?", current.representative_id, ORG);
      if (!rep) throw new AppError("Representative unavailable.", 409);
      account = randomUUID();
      run(db, "INSERT INTO accounts VALUES (?,?,?,?,?)", account, ORG, crm.account_name, rep.territory, null);
    }
  }
  let product = deal?.product_id;
  if (!product && crm.product_name) {
    product = one<{id: string}>(db, "SELECT id FROM products WHERE organisation_id=? AND name=? COLLATE NOCASE", ORG, crm.product_name)?.id;
    if (!product) {
      product = randomUUID();
      run(db, "INSERT INTO products VALUES (?,?,?)", product, ORG, crm.product_name);
    }
  }
  if (!account || !product) throw new AppError("Account and product are required before saving.");
  if (!deal) {
    const matches = all<Deal>(db, "SELECT * FROM opportunities WHERE organisation_id=? AND representative_id=? AND account_id=? AND product_id=?", ORG, current.representative_id, account, product);
    if (matches.length > 1) throw new AppError("More than one opportunity matches this account and product. Review the debrief and identify the deal.", 409);
    deal = matches[0];
  }
  let contact = null;
  if (crm.decision_maker) {
    contact = one<{id: string}>(db, "SELECT id FROM contacts WHERE organisation_id=? AND account_id=? AND name=? COLLATE NOCASE", ORG, account, crm.decision_maker)?.id;
    if (!contact) {
      contact = randomUUID();
      run(db, "INSERT INTO contacts VALUES (?,?,?,?,?)", contact, ORG, account, crm.decision_maker, null);
    }
  }
  const id = deal?.id ?? randomUUID();
  const objections = [...new Map([...(deal ? JSON.parse(deal.objections) as string[] : []), ...crm.objections].map(text => [canonical(text), text])).values()];
  if (deal) {
    run(db, `UPDATE opportunities SET stage=COALESCE(?,stage),value_inr=COALESCE(?,value_inr),
      decision_maker_id=COALESCE(?,decision_maker_id),objections=?,next_action=COALESCE(?,next_action),
      follow_up_date=COALESCE(?,follow_up_date) WHERE id=? AND organisation_id=?`,
      crm.stage,crm.value_inr,contact,JSON.stringify(objections),crm.next_action,crm.follow_up_date,id,ORG);
  } else {
    run(db, "INSERT INTO opportunities VALUES (?,?,?,?,?,?,?,?,?,?,?)", id, ORG, account, product, current.representative_id, contact, crm.stage ?? "New", crm.value_inr, JSON.stringify(objections), crm.next_action, crm.follow_up_date);
  }
  return { id, account, product };
}

function neutralQuestion(question: string | undefined) {
  return question?.endsWith("?") && !/\b(don't you agree|isn't it|wouldn't you|surely|obviously|why is .+ (?:too expensive|a barrier))\b/i.test(question)
    ? question : "What factors could move this purchase forward or cause the team to choose a different option?";
}

function updateResearch(
  db: Db, current: Session, deal: ReturnType<typeof resolveOpportunity>, meetingId: string,
  result: Intelligence, observationIds: string[], time: string
) {
  const links = [...result.hypothesis_updates];
  const questions = [...result.proposed_research_questions];
  const proposed = result.new_hypothesis;
  if (proposed) {
    const key = canonical(proposed.title);
    const tags = new Set(proposed.tags.map(canonical));
    const candidates = all<{ id: string; tags: string; canonical_key: string }>(db, "SELECT id,tags,canonical_key FROM hypotheses WHERE organisation_id=?", ORG);
    const duplicate = candidates.some(item => {
      const existing = JSON.parse(item.tags) as string[];
      const overlap = existing.map(canonical).filter(tag => tags.has(tag)).length;
      return item.canonical_key === key || (overlap >= 2 && overlap / Math.max(existing.length, tags.size) >= 0.67);
    });
    if (key && !duplicate) {
      const id = randomUUID();
      run(db, "INSERT INTO hypotheses VALUES (?,?,?,?,?,?,?,?)", id, ORG, proposed.title, key, proposed.description, JSON.stringify(proposed.tags), "Emerging", time);
      links.push({ hypothesis_id: id, observation_index: proposed.observation_index, classification: "inconclusive", rationale: proposed.rationale });
      questions.push({ hypothesis_id: id, question: proposed.question });
    }
  }
  const touched = new Set<string>();
  for (const link of links) {
    const exists = one(db, "SELECT id FROM hypotheses WHERE id=? AND organisation_id=? AND status!='Archived'", link.hypothesis_id, ORG);
    if (!exists || !observationIds[link.observation_index]) throw new AppError("A hypothesis changed before the debrief could be saved. Retry the review.", 409);
    run(db, "INSERT INTO hypothesis_evidence VALUES (?,?,?,?,?,?)", ORG, link.hypothesis_id, observationIds[link.observation_index], link.classification, link.rationale, time);
    touched.add(link.hypothesis_id);
  }
  for (const hypothesis of touched) {
    const count = one<{support: number; against: number; unknown: number}>(db, `SELECT
      count(CASE WHEN classification='supporting' THEN 1 END) support,
      count(CASE WHEN classification='contradictory' THEN 1 END) against,
      count(CASE WHEN classification='inconclusive' THEN 1 END) unknown
      FROM hypothesis_evidence WHERE organisation_id=? AND hypothesis_id=?`, ORG,hypothesis)!;
    const status = count.support && count.against ? "Mixed evidence" :
      count.support + count.against >= 3 ? "Requires further validation" :
      count.support + count.against + count.unknown > 1 ? "Investigating" : "Emerging";
    run(db, "UPDATE hypotheses SET status=?,updated_at=? WHERE id=? AND organisation_id=?", status,time,hypothesis,ORG);
    const directional = links.some(link => link.hypothesis_id === hypothesis && link.classification !== "inconclusive");
    if (directional) {
      run(db, `UPDATE research_assignments SET answered_meeting_id=? WHERE organisation_id=? AND representative_id=?
        AND answered_meeting_id IS NULL AND question_id IN (SELECT id FROM research_questions WHERE hypothesis_id=?)
        AND visit_id IN (SELECT id FROM meetings WHERE account_id=? AND opportunity_id=?)`, meetingId, ORG, current.representative_id, hypothesis, deal.account, deal.id);
    }
    const question = neutralQuestion(questions.find(item => item.hypothesis_id === hypothesis)?.question);
    const key = canonical(question);
    const questionId = one<{id: string}>(db, "SELECT id FROM research_questions WHERE hypothesis_id=? AND canonical_key=?", hypothesis, key)?.id ?? randomUUID();
    run(db, "INSERT INTO research_questions VALUES (?,?,?,?,?,?) ON CONFLICT(hypothesis_id,canonical_key) DO NOTHING",questionId,ORG,hypothesis,question,key,time);
    const next = one<{ id: string; representative_id: string }>(db, `
      SELECT m.id,m.representative_id FROM meetings m JOIN opportunities o ON o.id=m.opportunity_id
      JOIN representatives r ON r.id=m.representative_id
      WHERE m.organisation_id=? AND m.kind='visit' AND m.occurred_at>? AND m.representative_id<>? AND r.selectable=1
      AND o.product_id=? AND NOT EXISTS (
        SELECT 1 FROM research_assignments x JOIN research_questions q ON q.id=x.question_id
        WHERE x.visit_id=m.id AND q.hypothesis_id=?)
      ORDER BY m.occurred_at,m.id LIMIT 1`,ORG,time,current.representative_id,deal.product,hypothesis);
    if (next) {
      run(db, "INSERT INTO research_assignments VALUES (?,?,?,?,?,?,?)",randomUUID(),ORG,questionId,next.representative_id,next.id,time,null);
    }
  }
}

export function saveDebrief(db: Db, current: Session, crm: CRM, result: Intelligence, spokenText?: string) {
  return transaction(db, () => {
    const latest = session(db, current.id);
    if (latest.state === "saved") return latest;
    if (latest.state !== "review" || latest.revision !== current.revision) throw new AppError("The review changed before saving. Reload and confirm again.", 409);
    const deal = resolveOpportunity(db,current,crm);
    const time = now();
    const meeting = randomUUID();
    const transcript = current.turns.filter(item => item.role === "representative").map(item => item.text).join("\n");
    run(db, "INSERT INTO meetings VALUES (?,?,?,?,?,?,?,?,?,?,?,?)",meeting,ORG,deal.account,current.representative_id,deal.id,current.id,"debrief",time,crm.summary ?? transcript.slice(0,550),transcript,JSON.stringify(result),current.mode);
    if (crm.next_action) {
      run(db, "INSERT INTO tasks VALUES (?,?,?,?,?,?,?,?)",randomUUID(),ORG,current.representative_id,deal.id,meeting,crm.next_action,crm.follow_up_date,null);
    }
    const territory = one<{ territory: string }>(db, "SELECT territory FROM representatives WHERE id=? AND organisation_id=?", current.representative_id, ORG)!.territory;
    const observationIds = result.observations.map(obs => {
      const id = randomUUID();
      run(db, "INSERT INTO observations VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)",id,ORG,meeting,deal.account,current.representative_id,deal.product,territory,time,obs.category,JSON.stringify(obs.tags),obs.text,obs.excerpt,"Representative reported");
      return id;
    });
    updateResearch(db,current,deal,meeting,result,observationIds,time);
    if (spokenText) addTurn(db,current.id,current.turns.length,"representative",spokenText);
    run(db, "INSERT INTO audit_logs VALUES (?,?,?,?,?,?,?)",randomUUID(),ORG,current.representative_id,"meeting.confirmed",meeting,JSON.stringify({ opportunityId: deal.id, observationCount: observationIds.length, mode: current.mode }),time);
    run(db, "UPDATE debrief_sessions SET state='saved',revision=revision+1 WHERE id=? AND organisation_id=?",current.id,ORG);
    return session(db,current.id);
  });
}

