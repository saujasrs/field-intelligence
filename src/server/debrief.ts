import { randomUUID } from "node:crypto";
import { crmSchema, dialogueSchema, intelligenceSchema, type CRM, type Dialogue, type Intelligence, type Language, type Scenario, type SessionAction } from "@/lib/schemas";
import type { RuntimeConfig } from "./config";
import { all, one, ORG, run, transaction, type Db } from "./db";
import { demoDialogue, demoIntelligence, demoTurns } from "./demo";
import { AppError } from "./errors";
import { OpenAIReasoning, type Reasoning } from "./providers";
import { accounts, addTurn, assignments, canonical, hypotheses, now, observations, opportunities, representatives, session, type Session, type Turn } from "./repository";
import { rankObservations, relevantHypotheses } from "./retrieval";
import { screenRecap } from "./privacy";
import { saveDebrief } from "./save-debrief";

export function beginDebrief(db: Db, settings: RuntimeConfig, input: { representativeId: string; language: Language; scenario?: Scenario }) {
  const rep = representatives(db).find(item => item.id === input.representativeId);
  if (!rep) throw new AppError("Select an available representative.");
  if (settings.mode === "live" && input.scenario) throw new AppError("Sample conversations are available in demo mode only.");
  const scenario = settings.mode === "demo" ? input.scenario ?? (rep.id === "priya" ? "counterpoint" : "cartridge") : null;
  if (scenario && ((scenario === "cartridge" && rep.id !== "arjun") || (scenario === "counterpoint" && rep.id !== "priya"))) {
    throw new AppError("Choose Arjun for the Lakeview sample or Priya for the Meridian sample.");
  }
  const id = randomUUID();
  const greetings: Record<Language, string> = {
    "en-IN": "Tell me which account you visited, what you discussed and what the buyer said.",
    "hi-IN": "बताइए आप किस ग्राहक से मिले, क्या चर्चा हुई और खरीदार ने क्या कहा।",
    hinglish: "बताइए, किस account पर गए, क्या discuss किया और buyer ने क्या कहा?",
    "kn-IN": "ನೀವು ಯಾವ ಗ್ರಾಹಕರನ್ನು ಭೇಟಿಯಾದಿರಿ, ಏನು ಚರ್ಚಿಸಿದಿರಿ ಮತ್ತು ಖರೀದಿದಾರರು ಏನು ಹೇಳಿದರು ಎಂದು ತಿಳಿಸಿ."
  };
  transaction(db, () => {
    run(db, "INSERT INTO debrief_sessions VALUES (?,?,?,?,?,?,?,?,?,?)", id, ORG, rep.id, settings.mode, scenario, input.language, "open", 0, null, now());
    addTurn(db, id, 0, "assistant", settings.mode === "demo" ? "Use the sample debrief to walk through a fictional meeting." : greetings[input.language]);
  });
  return session(db, id);
}

function assertRevision(current: Session, revision: number) {
  if (current.revision !== revision) throw new AppError("This debrief changed in another request. Reload the session and review it again.", 409, "revision_conflict");
}

function assertCrm(db: Db, draft: CRM, repId: string) {
  const opp = opportunities(db).find(item => item.id === draft.opportunity_id && item.representative_id === repId);
  const account = accounts(db).find(item => item.id === draft.account_id);
  if ((draft.opportunity_id && !opp) || (draft.account_id && !account)) {
    throw new AppError("The proposed CRM record falls outside this representative's available records. Review the transcript and retry.", 422, "invalid_reference");
  }
  if (opp && ((account && opp.account_id !== account.id) ||
      (draft.account_name && canonical(opp.account) !== canonical(draft.account_name)) ||
      (draft.product_name && canonical(opp.product) !== canonical(draft.product_name)))) {
    throw new AppError("The proposed account or product conflicts with the selected opportunity.", 422, "invalid_reference");
  }
  if (account && draft.account_name && canonical(account.name) !== canonical(draft.account_name)) {
    throw new AppError("The proposed account name conflicts with the selected account.", 422, "invalid_reference");
  }
  return Boolean(opp || ((account || draft.account_name) && draft.product_name));
}

const approvals = /^(?:yes(?: please)?(?: save(?: it| the debrief)?)?|please save(?: it| the debrief)?|save(?: it| the debrief)?|confirm(?: and save)?|yes confirm|haan(?: save karo)?|save karo|हाँ(?: सेव करो| सेव करें| save करो| save करें| पुष्टि करें)?|सेव (?:करो|करें)|पुष्टि करें|ಹೌದು(?: ಉಳಿಸಿ)?|ಉಳಿಸಿ)$/u;
const reviewCommands = /^(?:review|review and save|review debrief|prepare review|show review|रिव्यू|समीक्षा दिखाइए|ಪರಿಶೀಲಿಸಿ)$/u;

export function isSpokenApproval(text: string) {
  return approvals.test(canonical(text));
}

function briefContext(db: Db, current: Session, turns: Turn[]) {
  const transcript = turns.filter(item => item.role === "representative").map(item => item.text).join("\n");
  const match = canonical(transcript);
  const ownOpps = opportunities(db).filter(item => item.representative_id === current.representative_id);
  const options = accounts(db).filter(item => match.includes(canonical(item.name)) || ownOpps.some(opp => opp.account_id === item.id)).slice(0,20);
  const products = all<{ name: string }>(db, "SELECT name FROM products WHERE organisation_id=? LIMIT 30", ORG);
  return {
    transcript,
    productHints: products.map(row => row.name),
    accounts: options.map(({ id, name }) => ({ id, name })),
    opportunities: ownOpps.slice(0,20).map(({id,account_id,account,product,stage}) => ({id,account_id,account,product,stage})),
    assignments: assignments(db).filter(x => x.representative_id === current.representative_id && !x.answered_meeting_id).slice(0,5).map(({ account, question, hypothesis_id }) => ({ account, question, hypothesis_id }))
  };
}

function intelligenceContext(db: Db, current: Session, crm: CRM) {
  const context = briefContext(db, current, current.turns);
  const product = one<{ id: string }>(db, "SELECT id FROM products WHERE organisation_id=? AND name=? COLLATE NOCASE", ORG, crm.product_name ?? "");
  const query = [context.transcript, ...crm.objections].join(" ");
  const sources = rankObservations(observations(db), query, product?.id, current.representative_id);
  const registry = relevantHypotheses(hypotheses(db), query);
  return { context, sources, registry };
}

function validateIntelligence(result: Intelligence, turns: Turn[], allowed: ReturnType<typeof intelligenceContext>) {
  const transcripts = turns.filter(turn => turn.role === "representative").map(turn => turn.text);
  const validIds = new Set(allowed.registry.map(item => item.id));
  const validSources = new Set(allowed.sources.map(item => item.id));
  const seen = new Set<string>();
  for (const obs of result.observations) {
    const key = `${obs.category}:${obs.excerpt}`;
    if (!transcripts.some(text => text.includes(obs.excerpt)) || seen.has(key)) {
      throw new AppError("The diagnosis contained an unverifiable or duplicate transcript citation. Retry confirmation.", 502, "invalid_evidence");
    }
    seen.add(key);
  }
  if (result.relevant_source_ids.some(id => !validSources.has(id)) ||
      result.hypothesis_updates.some(item => !validIds.has(item.hypothesis_id) || !result.observations[item.observation_index]) ||
      result.proposed_research_questions.some(item => !validIds.has(item.hypothesis_id)) ||
      (result.new_hypothesis && !result.observations[result.new_hypothesis.observation_index])) {
    throw new AppError("The diagnosis referenced unavailable evidence. Retry confirmation.", 502, "invalid_reference");
  }
  const evidenceKeys = result.hypothesis_updates.map(item => `${item.hypothesis_id}:${item.observation_index}`);
  if (new Set(evidenceKeys).size !== evidenceKeys.length) {
    throw new AppError("The diagnosis returned duplicate links to a hypothesis. Retry confirmation.", 502, "invalid_evidence");
  }
}

export async function actOnDebrief(
  db: Db, settings: RuntimeConfig, id: string, input: SessionAction, provider: Reasoning = new OpenAIReasoning(settings)
) {
  const current = session(db, id);
  if (current.state === "saved" && input.action === "confirm") return current;
  assertRevision(current, input.revision);
  if (current.state === "saved") throw new AppError("This debrief is already saved.", 409);
  if (current.mode !== settings.mode) throw new AppError("The app mode changed. Start a new debrief.", 409);

  if (input.action === "confirm" || (input.action === "turn" && current.state === "review" && isSpokenApproval(input.text))) {
    const spokenText = input.action === "confirm" ? input.spokenText : input.text;
    if (spokenText && !isSpokenApproval(spokenText)) throw new AppError("Use a clear confirmation such as “Yes, save it”, or say what needs correcting.");
    if (current.state !== "review" || !current.draft?.ready_for_confirmation) throw new AppError("Review the proposed CRM updates before saving.");
    const crm = crmSchema.parse(current.draft.proposed_crm_updates);
    if (!assertCrm(db, crm, current.representative_id)) throw new AppError("The debrief needs an account and product.");
    const allowed = intelligenceContext(db, current, crm);
    const result = intelligenceSchema.parse(current.scenario ? demoIntelligence(current.scenario, current.turns, allowed.sources) : await provider.intelligence({
      crm, language: current.language, representative_turns: current.turns.filter(t => t.role === "representative").map(t => t.text),
      sources: allowed.sources.map(({id,text,tags,territory,verification_status,source_mode}) => ({id,text,tags,territory,verification_status,source_mode})),
      hypotheses: allowed.registry.map(({id,title,description,tags}) => ({id,title,description,tags})),
      assignments: allowed.context.assignments
    }));
    validateIntelligence(result, current.turns, allowed);
    return saveDebrief(db, current, crm, result, spokenText);
  }

  const representativeTurns = current.turns.filter(item => item.role === "representative");
  if (input.action === "review" && !representativeTurns.length) throw new AppError("Add a meeting recap first.");
  const askedReview = input.action === "review" || (input.action === "turn" && representativeTurns.length > 0 && reviewCommands.test(canonical(input.text)));
  let text: string | null = input.action === "turn" && !askedReview ? input.text : null;
  if (input.action === "sample") {
    if (!current.scenario) throw new AppError("Sample turns are only available in demo mode.");
    text = demoTurns[current.scenario][representativeTurns.length] ?? null;
    if (!text) throw new AppError("The sample turns are finished. Review the proposed update.");
  }
  if (text && representativeTurns.length >= 12) throw new AppError("This debrief has reached 12 turns. Edit an earlier transcript or review the session.");
  const correction = input.action === "correct" ? representativeTurns.find(item => item.id === input.turnId) : null;
  if (input.action === "correct" && !correction) throw new AppError("The selected transcript turn could not be edited.", 404);
  if (current.mode === "live") {
    if (text) screenRecap(text);
    if (input.action === "correct") screenRecap(input.text);
  }
  const turns = current.turns.map(item => item.id === correction?.id && input.action === "correct" ? { ...item, text: input.text } : item);
  if (text) turns.push({ id: "", role: "representative", text });
  const context = briefContext(db, current, turns);
  let draft: Dialogue = dialogueSchema.parse(current.scenario ? demoDialogue(current.scenario, turns, askedReview || current.state === "review") :
    await provider.dialogue({
      language: current.language, india_date: new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", dateStyle: "short" }).format(new Date()),
      review_requested: askedReview, correcting: Boolean(correction) || current.state === "review",
      turns: turns.slice(-25).map(({role,text}) => ({role,text})), accounts: context.accounts,
      opportunities: context.opportunities, products: context.productHints, assignments: context.assignments
    }));
  const identified = assertCrm(db, draft.proposed_crm_updates, current.representative_id);
  if (draft.ready_for_confirmation && !identified) {
    draft = { ...draft, ready_for_confirmation: false };
    if (!draft.next_question) throw new AppError("The agent couldn't ground the account or product. Add the customer and product names, then retry.", 422);
  }

  return transaction(db, () => {
    assertRevision(session(db, id), input.revision);
    if (correction && input.action === "correct") {
      run(db, "UPDATE conversation_turns SET text=? WHERE id=? AND session_id=? AND organisation_id=?", input.text, correction.id, id, ORG);
    }
    if (text) addTurn(db, id, current.turns.length, "representative", text);
    addTurn(db, id, turns.length, "assistant", draft.response_text);
    run(db, "UPDATE debrief_sessions SET state=?,draft=?,revision=revision+1 WHERE id=? AND organisation_id=?", draft.ready_for_confirmation ? "review" : "open", JSON.stringify(draft), id, ORG);
    return session(db, id);
  });
}

