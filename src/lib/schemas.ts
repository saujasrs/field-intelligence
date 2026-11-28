import { z } from "zod";

export const stages = ["New", "Qualified", "Demonstration", "Evaluation", "Negotiation", "Won", "Lost"] as const;
export const languages = ["en-IN", "hi-IN", "hinglish", "kn-IN"] as const;
export const categories = ["Pricing", "Competition", "Customer needs", "Sales approaches", "Procurement", "Service and training"] as const;
export const classifications = ["supporting", "contradictory", "inconclusive"] as const;
export const scenarios = ["cartridge", "counterpoint"] as const;

export const languageSchema = z.enum(languages);
const short = z.string().trim().min(1).max(260);
const detail = z.string().trim().min(1).max(720);
const id = z.string().trim().min(1).max(90);
export const transcriptSchema = z.string().trim().min(1).max(4000);
const safeDate = z.iso.date();

export const crmSchema = z.strictObject({
  account_id: id.nullable(),
  account_name: short.nullable(),
  opportunity_id: id.nullable(),
  product_name: short.nullable(),
  stage: z.enum(stages).nullable(),
  decision_maker: short.nullable(),
  value_inr: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER).nullable(),
  objections: z.array(short).max(8),
  next_action: detail.nullable(),
  follow_up_date: safeDate.nullable(),
  summary: detail.nullable()
});

export const dialogueSchema = z.strictObject({
  response_text: detail,
  detected_intent: z.enum(["debrief", "correction", "review"]),
  proposed_crm_updates: crmSchema,
  missing_information: z.array(short).max(8),
  next_question: short.nullable(),
  ready_for_confirmation: z.boolean()
});

export const observationSchema = z.strictObject({
  category: z.enum(categories), text: detail, excerpt: detail, tags: z.array(short).min(1).max(7)
});

export const hypothesisUpdateSchema = z.strictObject({
  hypothesis_id: id,
  observation_index: z.number().int().min(0).max(7),
  classification: z.enum(classifications),
  rationale: detail
});

export const diagnosisSchema = z.strictObject({
  reported_customer_statements: z.array(detail).max(8),
  representative_interpretations: z.array(detail).max(8),
  ai_hypotheses: z.array(detail).max(8),
  missing_information: z.array(detail).max(8),
  potential_deal_risks: z.array(detail).max(8)
});

export const intelligenceSchema = z.strictObject({
  observations: z.array(observationSchema).min(1).max(8),
  deal_diagnosis: diagnosisSchema,
  recommended_actions: z.array(detail).max(6),
  relevant_source_ids: z.array(id).max(8),
  hypothesis_updates: z.array(hypothesisUpdateSchema).max(12),
  proposed_research_questions: z.array(z.strictObject({ hypothesis_id: id, question: short })).max(6),
  new_hypothesis: z.strictObject({
    title: short, description: detail, tags: z.array(short).min(1).max(6),
    observation_index: z.number().int().min(0).max(7), rationale: detail, question: short
  }).nullable()
});

export const createSessionSchema = z.strictObject({
  representativeId: id, language: languageSchema, scenario: z.enum(scenarios).optional()
});
export const actionSchema = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("turn"), text: transcriptSchema, revision: z.number().int().min(0) }),
  z.strictObject({ action: z.literal("sample"), revision: z.number().int().min(0) }),
  z.strictObject({ action: z.literal("review"), revision: z.number().int().min(0) }),
  z.strictObject({ action: z.literal("correct"), text: transcriptSchema, turnId: id, revision: z.number().int().min(0) }),
  z.strictObject({ action: z.literal("confirm"), revision: z.number().int().min(0), spokenText: transcriptSchema.optional() })
]);

export type CRM = z.infer<typeof crmSchema>;
export type Dialogue = z.infer<typeof dialogueSchema>;
export type Intelligence = z.infer<typeof intelligenceSchema>;
export type Language = z.infer<typeof languageSchema>;
export type Scenario = typeof scenarios[number];
export type SessionAction = z.infer<typeof actionSchema>;
