import assert from "node:assert/strict";
import { test } from "node:test";
import { crmSchema, hypothesisUpdateSchema } from "../src/lib/schemas";
import { config } from "../src/server/config";
import { actOnDebrief, beginDebrief, isSpokenApproval } from "../src/server/debrief";
import { one, openDb, run } from "../src/server/db";
import { seed } from "../src/server/seed";
import { hypotheses, session, snapshot, type Session } from "../src/server/repository";
import type { Reasoning } from "../src/server/providers";
import { demoDialogue, demoIntelligence } from "../src/server/demo";

const demo = config({});
const live = config({ APP_MODE: "live" });
const emptyCrm = {
  account_id: null, account_name: null, opportunity_id: null, product_name: null,
  stage: null, decision_maker: null, value_inr: null, objections: [], next_action: null, follow_up_date: null, summary: null
};

function fixture() {
  const db = openDb(":memory:");
  seed(db);
  return db;
}

async function sample(db: ReturnType<typeof fixture>, rep = "arjun") {
  let value = beginDebrief(db,demo,{ representativeId: rep, language: "en-IN" });
  for (let turn = 0; turn < 3; turn++) value = await actOnDebrief(db,demo,value.id,{action:"sample",revision:value.revision});
  return value;
}
const confirm = (db: ReturnType<typeof fixture>, value: Session) => actOnDebrief(db,demo,value.id,{action:"confirm",revision:value.revision});

test("CRM extraction rejects invalid stage, price, extra keys and impossible calendar dates", () => {
  assert.ok(crmSchema.safeParse(emptyCrm).success);
  for (const invalid of [{stage:"Closed"}, {value_inr:-1}, {value_inr:1.5}, {follow_up_date:"2026-02-30"}, {sql:"DELETE"}, {account_name:42}]) {
    assert.ok(!crmSchema.safeParse({ ...emptyCrm, ...invalid }).success);
  }
});

test("classification schema only accepts supported labels and valid observation indices", () => {
  const item = {hypothesis_id:"recurring",observation_index:0,classification:"inconclusive",rationale:"Only a quote was requested."};
  assert.ok(hypothesisUpdateSchema.safeParse(item).success);
  assert.ok(!hypothesisUpdateSchema.safeParse({...item,classification:"validated"}).success);
  assert.ok(!hypothesisUpdateSchema.safeParse({...item,observation_index:-1}).success);
});

test("seed covers expected account, opportunity, meeting and territory counts", () => {
  using db = fixture();
  const data = snapshot(db);
  assert.equal(data.representatives.length,3);
  assert.equal(data.accounts.length,10);
  assert.equal(data.opportunities.length,12);
  assert.equal(data.meetings.filter(x => x.kind === "debrief").length,18);
  assert.equal(new Set(data.observations.map(x => x.territory)).size,5);
  assert.equal(data.hypotheses.length,3);
});

test("confirmation is atomic and idempotent including concurrent retries", async () => {
  using db = fixture();
  const review = await sample(db);
  assert.equal(review.state,"review");
  const [first,second] = await Promise.all([confirm(db,review),confirm(db,review)]);
  assert.equal(first.state,"saved");
  assert.ok(first.meetingId);
  assert.equal(first.meetingId,second.meetingId);
  const data = snapshot(db);
  assert.equal(data.meetings.filter(x => x.session_id === review.id).length,1);
  assert.equal(data.tasks.filter(x => /monthly test volume/i.test(x.title)).length,1);
  assert.equal(one<{count:number}>(db,"SELECT count(*) count FROM audit_logs WHERE entity_id=?",first.meetingId)?.count,1);
  const meeting = data.meetings.find(x => x.id === first.meetingId)!;
  const observation = data.observations.find(x => x.meeting_id === meeting.id)!;
  const deal = data.opportunities.find(x => x.id === meeting.opportunity_id)!;
  assert.ok(meeting.transcript?.includes(observation.excerpt));
  assert.equal(observation.verification_status,"Representative reported");
  assert.equal(observation.source_mode,"demo");
  assert.ok(deal.objections.includes("Recurring cartridge pricing"));
  assert.equal(deal.value_inr,1850000);
  assert.ok(meeting.diagnosis?.recommended_actions.some(x => x.includes("cost per test")));
  assert.equal(new Set(meeting.diagnosis!.relevant_source_ids.map(id => data.observations.find(x => x.id === id)?.territory)).size,4);
});

test("database failure rolls back opportunity, meeting, evidence, tasks and audit", async () => {
  using db = fixture();
  const review = await sample(db);
  const before = snapshot(db);
  run(db,"CREATE TRIGGER fail_audit BEFORE INSERT ON audit_logs BEGIN SELECT RAISE(ABORT,'simulated failure'); END");
  await assert.rejects(confirm(db,review),/simulated failure/);
  assert.equal(session(db,review.id).state,"review");
  assert.deepEqual({ ...snapshot(db), loadedAt: before.loadedAt },before);
  run(db,"DROP TRIGGER fail_audit");
  assert.equal((await confirm(db,review)).state,"saved");
});

test("research counts come from stored links, then supporting and contradictory reports change them", async () => {
  using db = fixture();
  const recurring = () => hypotheses(db).find(item => item.id === "recurring")!;
  assert.deepEqual(recurring().counts, {supporting:4,contradictory:1,inconclusive:1});
  const initial = await sample(db);
  const approved = await actOnDebrief(db,demo,initial.id,{action:"turn",revision:initial.revision,text:"Yes, save it."});
  assert.equal(approved.state,"saved");
  assert.deepEqual(recurring().counts, {supporting:5,contradictory:1,inconclusive:1});
  const assigned = snapshot(db).assignments.find(item => item.hypothesis_id === "recurring");
  assert.equal(assigned?.representative,"Priya");
  assert.equal(assigned?.visit_id,"visit-meridian");
  assert.match(assigned!.question,/^How do you compare/i);
  const second = await confirm(db,await sample(db,"priya"));
  assert.deepEqual(recurring().counts, {supporting:5,contradictory:2,inconclusive:1});
  assert.equal(recurring().evidence.length,8);
  assert.equal(recurring().status,"Mixed evidence");
  assert.equal(snapshot(db).assignments.find(item => item.id === assigned?.id)?.answered_meeting_id,second.meetingId);
  assert.ok(recurring().evidence.some(item => item.meeting_id === second.meetingId && item.classification === "contradictory"));
});

test("transcript corrections remove unsupported evidence and require a current review", async () => {
  using db = fixture();
  const review = await sample(db);
  const turn = review.turns.filter(item => item.role === "representative")[1];
  const edited = await actOnDebrief(db,demo,review.id,{action:"correct",revision:review.revision,turnId:turn.id,text:"The doctor asked about installation."});
  await assert.rejects(confirm(db,review),/changed in another request/);
  const saved = await confirm(db,edited);
  const data = snapshot(db);
  assert.ok(!data.meetings.find(item => item.id === saved.meetingId)?.transcript?.includes("do baar"));
  assert.equal(data.hypotheses.find(x => x.id === "recurring")!.counts.inconclusive,2);
  seed(db,true);
  assert.equal(snapshot(db).opportunities.length,12);
  assert.equal(snapshot(db).observations.length,18);
});

test("live mode rejects sample output and a failed provider retry keeps the current revision", async () => {
  using db = fixture();
  const started = beginDebrief(db,live,{representativeId:"arjun",language:"en-IN"});
  await assert.rejects(actOnDebrief(db,live,started.id,{action:"sample",revision:0}),/only available in demo/);
  const input = {action:"turn",revision:0,text:"We discussed installation with a new customer."} as const;
  await assert.rejects(actOnDebrief(db,live,started.id,input),/OpenAI credentials are missing/);
  assert.equal(session(db,started.id).revision,0);
  assert.equal(snapshot(db).observations.length,18);
});

test("live confirmation creates new account, product, opportunity and reviewable research hypothesis", async () => {
  using db = fixture();
  const recap = "I visited Juniper Point Labs about the Elm Reader. Their lab lead requested overnight calibration support.";
  const reasoning: Reasoning = {
    async dialogue() {
      return { ...demoDialogue("cartridge", [], false), response_text:"Review the Juniper Point Labs recap.", detected_intent:"review",
        proposed_crm_updates:{...emptyCrm,account_name:"Juniper Point Labs",product_name:"Elm Reader",summary:recap}, next_question:null,ready_for_confirmation:true };
    },
    async intelligence() {
      return { ...demoIntelligence("cartridge", [{id:"t",role:"representative",text:recap}], []),
        observations:[{category:"Service and training",text:"Overnight calibration support requested.",excerpt:"Their lab lead requested overnight calibration support.",tags:["overnight","calibration"]}],
        hypothesis_updates:[], proposed_research_questions:[],
        new_hypothesis:{title:"Overnight calibration may affect buyer choice",description:"Investigate overnight support as a purchasing criterion.",tags:["overnight","calibration"],observation_index:0,rationale:"One buyer requested overnight support.",question:"Which service hours matter and when would on-site help be unnecessary?"}
      };
    }
  };
  const started = beginDebrief(db,live,{representativeId:"arjun",language:"en-IN"});
  const reviewed = await actOnDebrief(db,live,started.id,{action:"turn",revision:0,text:recap},reasoning);
  const saved = await actOnDebrief(db,live,started.id,{action:"confirm",revision:reviewed.revision},reasoning);
  const deal = snapshot(db).opportunities.find(item => item.account === "Juniper Point Labs")!;
  assert.equal(saved.state,"saved");
  assert.equal(deal.product,"Elm Reader");
  assert.equal(deal.value_inr,null);
  assert.equal(deal.decision_maker,null);
  assert.equal(deal.follow_up_date,null);
  const hypothesis = hypotheses(db).find(item => item.title === "Overnight calibration may affect buyer choice")!;
  assert.deepEqual(hypothesis.counts,{supporting:0,contradictory:0,inconclusive:1});
  assert.equal(hypothesis.evidence[0].source_mode,"live");
});

test("live intelligence cannot persist fabricated source references or evidence excerpts", async () => {
  using db = fixture();
  const started = beginDebrief(db,live,{representativeId:"arjun",language:"en-IN"});
  const recap = "Lakeview Diagnostics had an Aster Dx200 demo.";
  const reasoning: Reasoning = {
    async dialogue() { return { ...demoDialogue("cartridge", [{id:"t",role:"representative",text:recap}], true), ready_for_confirmation:true }; },
    async intelligence() {
      const result = demoIntelligence("cartridge", [{id:"t",role:"representative",text:recap}],[]);
      return {...result,relevant_source_ids:["invented"]};
    }
  };
  const review = await actOnDebrief(db,live,started.id,{action:"turn",revision:0,text:recap},reasoning);
  await assert.rejects(actOnDebrief(db,live,started.id,{action:"confirm",revision:review.revision},reasoning),/unavailable evidence/);
  reasoning.intelligence = async () => {
    const result = demoIntelligence("cartridge", [{id:"t",role:"representative",text:recap}],[]);
    return {...result,observations:[{...result.observations[0],excerpt:"invented quote"}]};
  };
  await assert.rejects(actOnDebrief(db,live,started.id,{action:"confirm",revision:review.revision},reasoning),/unverifiable/);
  assert.equal(snapshot(db).observations.length,18);
});

test("voice commands require an unambiguous affirmative phrase", () => {
  for (const text of ["Yes, save it.","हाँ, सेव करें।","ಹೌದು ಉಳಿಸಿ","Confirm and save"]) assert.ok(isSpokenApproval(text));
  for (const text of ["Don't save it.","Yes, but correct the amount","Save it next week","No"]) assert.ok(!isSpokenApproval(text));
});


test("explicit patient identifiers are rejected before reaching live reasoning or SQLite", async () => {
  using db = fixture();
  const started = beginDebrief(db,live,{representativeId:"arjun",language:"en-IN"});
  await assert.rejects(actOnDebrief(db,live,started.id,{action:"turn",revision:0,text:"The patient name: Demo Person"}),{code:"patient_identifier"});
  assert.equal(session(db,started.id).turns.length,1);
});
