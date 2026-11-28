import { type CRM, type Dialogue, type Intelligence, type Scenario } from "@/lib/schemas";
import { AppError } from "./errors";
import type { Observation, Turn } from "./repository";

export const demoTurns: Record<Scenario, string[]> = {
  cartridge: [
    "Aaj Lakeview Diagnostics mein Aster Dx200 ka demo diya. Doctor ko machine pasand aayi, lekin bola ki price zyada hai. Competitor ka bhi evaluation chal raha hai.",
    "Actually doctor ne cartridge pricing ke baare mein do baar poocha. They want to know what each test would cost.",
    "No, we didn't establish monthly test volume. I will confirm monthly test volume and prepare a cost-per-test comparison before discussing any discount."
  ],
  counterpoint: [
    "I met the procurement team at Meridian Bay Hospital about the Aster Dx200. They said the equipment purchase cap is stopping the evaluation.",
    "The procurement lead said cartridge spending is already budgeted and it is not a barrier. The equipment approval limit is the only obstacle they raised.",
    "They didn't share their upfront approval limit. I will ask who can approve additional equipment budget."
  ]
};

const neutralQuestion = "How do you compare equipment, consumables and service costs when choosing a new system, and what other factors might matter more?";

export function demoDialogue(scenario: Scenario, turns: Turn[], review: boolean): Dialogue {
  const lines = turns.filter(turn => turn.role === "representative").map(turn => turn.text);
  const counter = scenario === "counterpoint";
  const account = counter ? "Meridian Bay Hospital" : "Lakeview Diagnostics";
  const joined = lines.join(" ");
  const cost = counter ? /purchase cap|approval limit|equipment budget/i : /cartridge|cost-per-test|cost per test/i;
  const missing = counter ? "Upfront approval limit and who can approve additional budget" : "Monthly testing volume";
  const commitment = [...lines].reverse().join(" ").match(/\bI will ([^.!?]+)/i)?.[1] ?? null;
  const crm: CRM = {
    account_id: joined.toLowerCase().includes(account.toLowerCase()) ? (counter ? "meridian" : "lakeview") : null,
    account_name: joined.toLowerCase().includes(account.toLowerCase()) ? account : null,
    opportunity_id: joined.toLowerCase().includes(account.toLowerCase()) && /dx200/i.test(joined) ? (counter ? "deal-1" : "deal-0") : null,
    product_name: /dx200/i.test(joined) ? "Aster Dx200" : null,
    stage: !counter && /\bdemo\b/i.test(joined) ? "Demonstration" : null,
    decision_maker: null, value_inr: null, follow_up_date: null,
    objections: cost.test(joined) ? [counter ? "Equipment purchase cap" : "Recurring cartridge pricing"] : /price|expensive|zyada/i.test(joined) ? ["Price concern raised"] : [],
    next_action: commitment,
    summary: lines.map(line => line.slice(0, 210)).slice(-3).join(" ").slice(0, 680) || null
  };
  const ready = Boolean(crm.account_name && crm.product_name && (review || lines.length >= 3));
  const nextQuestion = ready ? null : lines.length >= 3 || review ? `Which account and product did you discuss? This sample uses ${account} and Aster Dx200.` : lines.length === 1
    ? counter ? "How did procurement weigh its equipment budget against cartridge or other operating costs?" : "Was the concern about the upfront machine price or its recurring operating costs?"
    : counter ? "Did they share the approval limit or say who can approve an exception?" : "Did you establish how many tests the hospital performs every month?";
  return {
    response_text: ready
      ? `Ready to save the ${account} debrief. ${crm.objections.length ? `I recorded ${crm.objections[0].toLowerCase()} as the reported objection. ` : ""}${missing} remains a follow-up question. Confirm the review to save it.`
      : nextQuestion ?? "Tell me what happened at the meeting.",
    detected_intent: ready ? "review" : "debrief",
    proposed_crm_updates: crm, missing_information: [missing], next_question: nextQuestion, ready_for_confirmation: ready
  };
}

export function demoIntelligence(scenario: Scenario, turns: Turn[], sources: Observation[]): Intelligence {
  const notes = turns.filter(turn => turn.role === "representative").map(turn => turn.text);
  const counter = scenario === "counterpoint";
  const excerpt = notes.flatMap(line => line.split(/(?<=[.!?])\s+/))
    .find(line => counter ? /cartridge spending/i.test(line) : /cartridge pricing/i.test(line));
  const first = notes[0]?.slice(0, 650);
  if (!first) throw new AppError("Add a meeting recap before saving.");
  const quoted = excerpt?.slice(0,650) ?? first;
  const aligned = counter ? Boolean(excerpt && /not a barrier|budgeted and/i.test(excerpt)) : Boolean(excerpt && /do baar|twice|barrier|concern/i.test(excerpt));
  const observation = excerpt && aligned
    ? counter ? "Procurement reported that cartridge costs were already budgeted and did not block evaluation." : "The doctor raised cartridge pricing repeatedly during the equipment evaluation."
    : quoted;
  return {
    observations: [{
      category: "Pricing", text: observation, excerpt: quoted, tags: ["cartridge", "consumables", "cost per test", "recurring"]
    }],
    deal_diagnosis: {
      reported_customer_statements: [observation],
      representative_interpretations: (notes.some(text => /only obstacle/i.test(text)) && counter) ? ["The representative described the equipment approval cap as the only obstacle the buyer raised."] : [],
      ai_hypotheses: [counter ? "An equipment funding limit may be more important than recurring costs at this site." : "The apparent capital price objection may reflect concern over lifetime running costs."],
      missing_information: [counter ? "Upfront purchase approval limit and escalation owner." : "Monthly testing volume and the buyer's acceptable cost per test."],
      potential_deal_risks: [counter ? "The purchase may stall while budget authority is unclear." : "A discount discussion could start before the buyer's cost per test is understood."]
    },
    recommended_actions: [
      counter ? "Ask procurement to explain the capital approval threshold and the escalation path." : "Establish monthly testing volume and calculate cost per test before negotiating a discount."
    ],
    relevant_source_ids: sources.map(item => item.id),
    hypothesis_updates: [{
      hypothesis_id: "recurring", observation_index: 0,
      classification: aligned ? (counter ? "contradictory" : "supporting") : "inconclusive",
      rationale: aligned ? (counter ? "Procurement explicitly described recurring costs as budgeted and outside the blocker." : "Repeated cartridge price questions suggest recurring spend is influencing the reported evaluation.") : "The corrected sample does not establish how recurring costs affected the evaluation."
    }],
    proposed_research_questions: [{ hypothesis_id: "recurring", question: neutralQuestion }],
    new_hypothesis: null
  };
}
