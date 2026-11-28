import { type Db, ORG, one, run, transaction } from "./db";
import type { categories, classifications } from "@/lib/schemas";

const reps = [
  ["arjun", "Arjun", "Bengaluru", 1],
  ["priya", "Priya", "Mumbai", 1],
  ["karthik", "Karthik", "Chennai", 1],
  ["meera", "Meera", "Hyderabad", 0],
  ["rohan", "Rohan", "Pune", 0]
] as const;
const accounts = [
  ["lakeview", "Lakeview Diagnostics", "Bengaluru", "Diagnostic centre"],
  ["meridian", "Meridian Bay Hospital", "Mumbai", "Independent hospital"],
  ["seabreeze", "Seabreeze Medical Centre", "Chennai", "Independent hospital"],
  ["crestridge", "Crest Ridge Diagnostics", "Hyderabad", "Diagnostic centre"],
  ["bluegrove", "Blue Grove Hospital", "Pune", "Independent hospital"],
  ["nandi", "Nandi Valley Medical Centre", "Bengaluru", "Independent hospital"],
  ["saffron", "Saffron Gate Hospital", "Mumbai", "Independent hospital"],
  ["coral", "Coral Strand Diagnostics", "Chennai", "Diagnostic centre"],
  ["pearl", "Pearl Orchard Hospital", "Hyderabad", "Independent hospital"],
  ["deccan", "Deccan Willow Labs", "Pune", "Diagnostic centre"]
] as const;
const products = [
  ["dx200", "Aster Dx200"], ["lyra", "Lyra Panel One"], ["nova", "NovaBench 4"]
] as const;
const deals = [
  ["lakeview", "dx200", "arjun", "Demonstration", 1850000, "Dr. Ananya Rao"],
  ["meridian", "dx200", "priya", "Evaluation", 1920000, "Dr. Tara Desai"],
  ["seabreeze", "dx200", "karthik", "Evaluation", 1780000, "Dr. Ravi Venkatesh"],
  ["crestridge", "dx200", "meera", "Evaluation", 2040000, "Sana Reddy"],
  ["bluegrove", "dx200", "rohan", "Negotiation", 1950000, "Dr. Veer More"],
  ["nandi", "lyra", "arjun", "Qualified", null, "Vikram Hegde"],
  ["saffron", "nova", "priya", "New", null, "Leena Shah"],
  ["coral", "lyra", "karthik", "Qualified", 1220000, "Anitha Menon"],
  ["pearl", "nova", "meera", "Negotiation", 1420000, "Dr. Riya Jain"],
  ["deccan", "lyra", "rohan", "Evaluation", 1390000, "Nikhil Patil"],
  ["lakeview", "nova", "arjun", "New", null, null],
  ["meridian", "lyra", "priya", "Qualified", 1280000, null]
] as const;
type SeedObservation = [number, typeof categories[number], string, string[], string?, typeof classifications[number]?, string?];
const history: SeedObservation[] = [
  [0,"Pricing","The finance lead asked for an equipment quote that separates installation and training.",["upfront","quote"],"recurring","inconclusive","The quote request did not mention cartridges."],
  [1,"Pricing","Cartridge pricing came up twice. Procurement asked for the total cost per test before moving forward.",["cartridge","consumables","cost per test","recurring"],"recurring","supporting","Recurring costs affected the reported next procurement step."],
  [2,"Pricing","The lab manager asked whether the cartridge rate changes with monthly testing volume.",["cartridge","volume","cost per test","recurring"],"recurring","supporting","Volume-based cartridge pricing was part of the reported evaluation."],
  [3,"Pricing","Procurement requested a three-year operating cost estimate including cartridges and service.",["cartridge","lifecycle","recurring"],"recurring","supporting","Procurement requested recurring cost detail before evaluation."],
  [4,"Sales approaches","After the team showed a lifecycle cost comparison, procurement asked for a formal proposal.",["lifecycle","cost per test","cartridge"],"recurring","supporting","The representative reported progression after reviewing lifecycle costs."],
  [5,"Customer needs","The lab supervisor asked for two training sessions for technicians across shifts.",["training","handover"],"service","supporting","Shift coverage made training material to the evaluation."],
  [6,"Procurement","A finance committee decision was postponed until the next internal approval cycle.",["approval","committee"],"approvals","supporting","A committee delay was reported."],
  [7,"Service and training","An existing operator said their in-house trainers could support installation without vendor training.",["training","installation"],"service","contradictory","The team reported having internal training capacity."],
  [8,"Service and training","Facilities asked if engineer callouts were available outside weekday hours.",["service","downtime"],"service","supporting","Engineer coverage was raised explicitly."],
  [9,"Competition","The lead mentioned a competing analyser called VelaScan without sharing its quote.",["competitor","velascan"]],
  [0,"Competition","The lab is comparing our analyser with a system from Vela Diagnostics.",["competitor","evaluation"]],
  [1,"Pricing","The operations manager said reagent spending was already covered and only the upfront budget was constrained.",["consumables","upfront","budget"],"recurring","contradictory","Recurring spend was reported as covered in this earlier evaluation."],
  [2,"Procurement","The lab director said the purchase could be approved directly under its local spending limit.",["approval","budget"],"approvals","contradictory","Direct spending authority bypassed committee review."],
  [3,"Competition","An alternative supplier was mentioned, but the lab would not share its evaluation criteria.",["competitor","evaluation"]],
  [4,"Service and training","The procurement lead requested the warranty exclusions in writing.",["warranty","service"],"service","inconclusive","The effect of warranty on the selection is unclear."],
  [5,"Procurement","The administrator wants the installation estimate before sharing the internal review date.",["approval","installation"],"approvals","inconclusive","The length of approval is unknown."],
  [7,"Customer needs","The lab asked how operators learn to switch between common test panels.",["training","workflow"],"service","supporting","Operators explicitly sought training information."],
  [9,"Sales approaches","A per-test comparison helped the lab shortlist its options according to the representative.",["cost per test","lifecycle","comparison"]]
];
const hypothesisSeeds = [
  ["recurring", "Recurring consumables costs may delay procurement", "Smaller hospitals evaluating diagnostic equipment may slow or pause a purchase when cartridge and other recurring costs are unclear or exceed their expectations.", ["cartridge","recurring","consumables","cost per test","lifecycle"]],
  ["service", "Local service and training may influence equipment selection", "Vendor support, technician training and uptime expectations may shape which diagnostic equipment smaller facilities advance.", ["service","training","warranty","downtime"]],
  ["approvals", "Committee approval may lengthen buying cycles", "Multi-step procurement approvals may extend the time between evaluation and purchase.", ["approval","committee","procurement"]]
] as const;

export function dayFromNow(days: number, hour = 5) {
  const date = new Date();
  date.setUTCHours(hour, 30, 0, 0);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString();
}
export function hasSeed(db: Db) {
  return Boolean(one(db, "SELECT id FROM organisations WHERE id = ?", ORG));
}

export function seed(db: Db, reset = false) {
  transaction(db, () => {
    if (hasSeed(db) && !reset) return;
    if (reset) {
      const tables = ["audit_logs","research_assignments","research_questions","hypothesis_evidence","hypotheses","tasks","observations","meetings","conversation_turns","debrief_sessions","opportunities","contacts","accounts","products","representatives"];
      for (const table of tables) run(db, `DELETE FROM ${table} WHERE organisation_id = ?`, ORG);
      run(db, "DELETE FROM organisations WHERE id = ?", ORG);
    }
    run(db, "INSERT INTO organisations VALUES (?, ?)", ORG, "Aster Diagnostic Systems");
    for (const [id, name, territory, selectable] of reps) run(db, "INSERT INTO representatives VALUES (?,?,?,?,?)", id, ORG, name, territory, selectable);
    for (const [id, name, territory, kind] of accounts) run(db, "INSERT INTO accounts VALUES (?,?,?,?,?)", id, ORG, name, territory, kind);
    for (const [id, name] of products) run(db, "INSERT INTO products VALUES (?,?,?)", id, ORG, name);
    deals.forEach(([account, product, rep, stage, value, person], i) => {
      const contact = person ? `contact-${i}` : null;
      if (person) run(db, "INSERT INTO contacts VALUES (?,?,?,?,?)", contact, ORG, account, person, person.startsWith("Dr.") ? "Clinical lead" : "Procurement lead");
      run(db, "INSERT INTO opportunities VALUES (?,?,?,?,?,?,?,?,?,?,?)", `deal-${i}`, ORG, account, product, rep, contact, stage, value, "[]", i === 0 ? "Send equipment comparison sheet" : null, i === 0 ? dayFromNow(2).slice(0,10) : null);
    });
    for (const [id, title, description, tags] of hypothesisSeeds) {
      run(db, "INSERT INTO hypotheses VALUES (?,?,?,?,?,?,?,?)", id, ORG, title, id, description, JSON.stringify(tags), "Mixed evidence", dayFromNow(-2));
    }
    history.forEach(([i, category, statement, tags, hypothesis, classification, rationale], n) => {
      const [account, product, rep] = deals[i];
      const territory = accounts[i][2];
      const time = dayFromNow(n - history.length - 1);
      const meeting = `historical-${n}`;
      const observation = `observation-${n}`;
      run(db, "INSERT INTO meetings VALUES (?,?,?,?,?,?,?,?,?,?,?,?)", meeting, ORG, account, rep, `deal-${i}`, null, "debrief", time, statement, statement, null, "demo");
      run(db, "INSERT INTO observations VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)", observation, ORG, meeting, account, rep, product, territory, time, category, JSON.stringify(tags), statement, statement, "Representative reported");
      if (hypothesis && classification && rationale) {
        run(db, "INSERT INTO hypothesis_evidence VALUES (?,?,?,?,?,?)", ORG, hypothesis, observation, classification, rationale, time);
      }
    });
    const visits = [
      ["visit-lakeview",0,1,"Follow-up discussion with Dr. Ananya Rao"],
      ["visit-meridian",1,1,"Procurement evaluation with Dr. Tara Desai"],
      ["visit-seabreeze",2,2,"Lab workflow and equipment evaluation"],
      ["visit-nandi",5,4,"Site visit and technician introduction"],
      ["visit-saffron",6,5,"Introductory call with procurement"],
      ["visit-coral",7,6,"Test menu and training discussion"]
    ] as const;
    for (const [visit,i,days,summary] of visits) {
      const [account,,rep] = deals[i];
      run(db, "INSERT INTO meetings VALUES (?,?,?,?,?,?,?,?,?,?,?,?)", visit, ORG, account, rep, `deal-${i}`, null, "visit", dayFromNow(days, i % 2 ? 7 : 5), summary, null, null, "demo");
    }
    const tasks = [
      ["arjun",0,"Send equipment comparison sheet",1],
      ["arjun",5,"Confirm the technician attendees",3],
      ["priya",1,"Share the evaluation checklist",2],
      ["karthik",2,"Send the test menu and training outline",2]
    ] as const;
    tasks.forEach(([rep,i,title,due],n) => {
      run(db, "INSERT INTO tasks VALUES (?,?,?,?,?,?,?,?)", `task-${n}`, ORG, rep, `deal-${i}`, null, title, dayFromNow(due).slice(0,10), null);
    });
    const research = [
      ["q-service","service","What service or training would each shift need to use the equipment?", "arjun", "visit-nandi"],
      ["q-approval","approvals","Which approval steps apply to this purchase, and what could change the timeline?", "karthik", "visit-seabreeze"]
    ];
    for (const [id,hypothesis,question,rep,visit] of research) {
      run(db, "INSERT INTO research_questions VALUES (?,?,?,?,?,?)", id, ORG, hypothesis, question, id, dayFromNow(-3));
      run(db, "INSERT INTO research_assignments VALUES (?,?,?,?,?,?,?)", `assign-${id}`, ORG, id, rep, visit, dayFromNow(-3), null);
    }
  });
}
