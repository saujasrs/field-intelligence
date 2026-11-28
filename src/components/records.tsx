"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { Building2, CalendarDays, CheckCircle2, ClipboardList, FlaskConical, ListFilter, MapPin, Radio, Search, UserRound, X } from "lucide-react";
import { currency, dateLabel, type Workspace } from "@/lib/client";
import { categories, classifications, stages } from "@/lib/schemas";
import type { Meeting, Representative } from "@/server/repository";
import { Empty, Heading, MeetingLabel, PanelHeading, Source } from "./present";
import { Button } from "./ui/button";
import { Modal } from "./ui/modal";

export function Diagnosis({ meeting, data }: { meeting: Meeting; data: Workspace }) {
  const intelligence = meeting.diagnosis;
  if (!intelligence) return null;
  const report = intelligence.deal_diagnosis;
  const sections = [
    ["Reported customer statements", report.reported_customer_statements],
    ["Representative interpretations", report.representative_interpretations],
    ["AI hypotheses", report.ai_hypotheses],
    ["Missing information", report.missing_information],
    ["Potential deal risks", report.potential_deal_risks],
    ["Recommended next actions", intelligence.recommended_actions]
  ] as const;
  const sources = [...new Set(intelligence.relevant_source_ids)].map(id => data.observations.find(item => item.id === id)).filter(item => item !== undefined);
  return <section className="diagnosis">
    <PanelHeading icon={<Radio size={20} />} title="Deal diagnosis" />
    <div className="diagnosis-grid">{sections.map(([title, lines]) => <div key={title} className="diagnosis-cell"><h3>{title}</h3>
      {lines.length ? <ul>{lines.map((line,index) => <li key={index}>{line}</li>)}</ul> : <p className="meta">None recorded</p>}
    </div>)}</div>
    <h3>Relevant experiences from colleagues</h3>
    {sources.length ? sources.map(item => <Source key={item.id} item={item} />) : <Empty>No matching colleague observations were selected.</Empty>}
  </section>;
}

export function Crm({ data, rep }: { data: Workspace; rep: Representative }) {
  const params = useSearchParams();
  const linkedMeeting = data.meetings.find(item => item.id === params.get("meeting"));
  const [active, setActive] = useState<string | null>(null);
  const [tab, setTab] = useState<"opportunities" | "accounts" | "contacts">("opportunities");
  const [filter, setFilter] = useState("");
  const [stage, setStage] = useState("");
  const [mine, setMine] = useState(false);
  const [search, setSearch] = useState("");
  const keyword = search.toLowerCase().trim();
  const searched = (value: string) => value.toLowerCase().includes(keyword);
  const results = data.opportunities.filter(item => (!mine || item.representative_id === rep.id) && (!stage || item.stage === stage) && searched(`${item.account} ${item.product} ${item.representative}`));
  const opportunity = data.opportunities.find(item => item.id === (active ?? linkedMeeting?.opportunity_id));
  const related = opportunity ? data.meetings.filter(item => item.account_id === opportunity.account_id && item.kind === "debrief") : [];
  const contacts = opportunity ? data.contacts.filter(item => item.account_id === opportunity.account_id) : [];
  const accountName = (id: string) => data.accounts.find(account => account.id === id)?.name ?? "Account";

  return <>
    <Heading title="CRM" subtitle="Customer accounts, opportunities and field activity." action={<Link className="button button-primary" href="/voice">Debrief a Meeting</Link>} />
    {linkedMeeting && !active && <section className="panel record-panel" aria-label="Source meeting">
      <PanelHeading icon={<CalendarDays size={19} />} title="Source meeting" action={<Link className="text-link" href="/crm">Back to CRM</Link>} />
      <MeetingLabel meeting={linkedMeeting} /><p>{linkedMeeting.summary}</p>
      {linkedMeeting.transcript && <details className="transcript-details" open><summary>Reported transcript</summary><p>{linkedMeeting.transcript}</p></details>}
      <Diagnosis meeting={linkedMeeting} data={data} />
    </section>}
    <div className="tabs" aria-label="CRM views">
      {(["opportunities","accounts","contacts"] as const).map(item => <button key={item} className={tab === item ? "selected" : ""} aria-pressed={tab === item} onClick={() => { setTab(item); setFilter(""); setSearch(""); }}>{item[0].toUpperCase()+item.slice(1)}</button>)}
    </div>
    <section className="panel records-list">
      <div className="toolbar">
        <label className="searchbox"><Search size={18} /><input value={search} onChange={event => setSearch(event.target.value)} aria-label="Search CRM" placeholder={`Search ${tab}`} /></label>
        {tab === "opportunities" && <><label className="filter-select"><ListFilter size={17} /><select aria-label="Deal stage" value={stage} onChange={event => setStage(event.target.value)}><option value="">All stages</option>{stages.map(item => <option key={item}>{item}</option>)}</select></label>
        <label className="check-control"><input type="checkbox" checked={mine} onChange={event => setMine(event.target.checked)} /> My opportunities</label></>}
        {tab === "accounts" && <label className="filter-select"><MapPin size={17} /><select aria-label="Account territory" value={filter} onChange={event => setFilter(event.target.value)}><option value="">All territories</option>{[...new Set(data.accounts.map(item => item.territory))].sort().map(item => <option key={item}>{item}</option>)}</select></label>}
      </div>
      {tab === "opportunities" && (results.length ? <div className="table-scroll"><table>
        <thead><tr><th>Account / product</th><th>Stage</th><th>Representative</th><th>Estimated value</th><th>Follow-up</th></tr></thead>
        <tbody>{results.map(item => <tr key={item.id}><td><button className="table-link" onClick={() => setActive(item.id)}><strong>{item.account}</strong><small>{item.product}</small></button></td>
          <td><span className={`status-pill stage-${item.stage.toLowerCase()}`}>{item.stage}</span></td><td>{item.representative}</td><td>{currency(item.value_inr)}</td><td>{dateLabel(item.follow_up_date)}</td></tr>)}</tbody>
      </table></div> : <Empty>No opportunities match your filters.</Empty>)}
      {tab === "accounts" && <div className="entity-grid">{data.accounts.filter(item => (!filter || item.territory === filter) && searched(item.name)).map(item => <article key={item.id} className="entity">
        <Building2 size={19} /><div><h3>{item.name}</h3><p>{item.territory}{item.kind && ` · ${item.kind}`}</p>
          {data.opportunities.filter(opp => opp.account_id === item.id).map(opp => <button className="text-link" key={opp.id} onClick={() => setActive(opp.id)}>{opp.product} · {opp.stage}</button>)}
        </div></article>)}</div>}
      {tab === "contacts" && <div className="entity-grid">{data.contacts.filter(item => searched(`${item.name} ${accountName(item.account_id)}`)).map(item => <article key={item.id} className="entity">
        <UserRound size={19} /><div><h3>{item.name}</h3><p>{accountName(item.account_id)}{item.role && ` · ${item.role}`}</p></div>
      </article>)}</div>}
    </section>
    {opportunity && active && <Modal titleId="deal-title" close={() => setActive(null)}><div className="dialog-content">
      <div className="dialog-title"><div><span className="eyebrow"><Building2 size={17} /> Opportunity</span><h2 id="deal-title">{opportunity.account}</h2><p>{opportunity.product} · {opportunity.territory}</p></div><Button variant="ghost" className="icon-button" aria-label="Close opportunity" onClick={() => setActive(null)}><X size={22} /></Button></div>
      <div className="record-facts"><div><small>Stage</small><strong>{opportunity.stage}</strong></div><div><small>Representative</small><strong>{opportunity.representative}</strong></div>
        <div><small>Estimated deal value</small><strong>{currency(opportunity.value_inr)}</strong></div><div><small>Decision-maker</small><strong>{opportunity.decision_maker ?? "Not specified"}</strong></div>
        <div><small>Next action</small><strong>{opportunity.next_action ?? "Not specified"}</strong></div><div><small>Follow-up</small><strong>{dateLabel(opportunity.follow_up_date)}</strong></div></div>
      <h3>Reported objections</h3>{opportunity.objections.length ? <ul>{opportunity.objections.map(item => <li key={item}>{item}</li>)}</ul> : <Empty>No objections logged.</Empty>}
      <h3>Account contacts</h3>{contacts.length ? contacts.map(item => <p key={item.id}>{item.name}{item.role && ` · ${item.role}`}</p>) : <Empty>No contacts recorded.</Empty>}
      <h3>Account meeting history</h3>{related.length ? related.map(item => <details className="transcript-details" key={item.id}><summary>{dateLabel(item.occurred_at)} · {item.representative} · {item.source_mode === "demo" ? "Synthetic" : "Live"}</summary>
        <p>{item.summary}</p>{item.transcript && <blockquote>{item.transcript}</blockquote>}<Diagnosis meeting={item} data={data} />
      </details>) : <Empty>No meetings recorded.</Empty>}
    </div></Modal>}
  </>;
}

export function IntelligencePage({ data }: { data: Workspace }) {
  const [category, setCategory] = useState("");
  const [territory, setTerritory] = useState("");
  const [search, setSearch] = useState("");
  const territories = [...new Set(data.observations.map(item => item.territory))].sort();
  const observations = data.observations.filter(item => (!category || item.category === category) && (!territory || item.territory === territory) &&
    `${item.text} ${item.tags.join(" ")} ${item.account} ${item.product}`.toLowerCase().includes(search.trim().toLowerCase()));
  const pricingTags = new Map<string, number>();
  for (const item of data.observations.filter(item => item.category === "Pricing")) {
    for (const tag of new Set(item.tags)) pricingTags.set(tag, (pricingTags.get(tag) ?? 0) + 1);
  }
  const recurring = [...pricingTags.entries()].filter(([,count]) => count > 1).sort((a,b) => b[1] - a[1]).slice(0,4);
  const label = (value: string) => ({ Pricing: "Pricing objections", Competition: "Competitor mentions", "Customer needs": "Customer needs", "Sales approaches": "Sales approaches", Procurement: "Procurement", "Service and training": "Service and training" }[value] ?? value);
  return <>
    <Heading title="Collective intelligence" subtitle="Explore representative-reported signals and their source meetings across territories." />
    <div className="quick-stats intelligence-stats">
      <div><span className="stat-icon"><Radio size={19} /></span><section><strong>{data.observations.length}</strong><p>Field observations</p></section></div>
      <div><span className="stat-icon violet"><MapPin size={19} /></span><section><strong>{territories.length}</strong><p>Territories</p></section></div>
      <div><span className="stat-icon teal"><Building2 size={19} /></span><section><strong>{new Set(data.observations.map(item => item.account_id)).size}</strong><p>Source accounts</p></section></div>
    </div>
    {recurring.length > 0 && <section className="panel topic-panel" aria-label="Recurring pricing topics"><strong>Recurring pricing topics</strong>
      <div className="filter-chips">{recurring.map(([tag,count]) => <button key={tag} aria-pressed={search === tag && category === "Pricing"} onClick={() => { setSearch(tag);setCategory("Pricing");setTerritory(""); }}>{tag} · {count}</button>)}</div>
    </section>}
    <div className="filter-chips" aria-label="Observation categories"><button aria-pressed={!category} onClick={() => setCategory("")}>All signals</button>
      {categories.map(item => <button key={item} aria-pressed={category === item} onClick={() => setCategory(item)}>{label(item)}</button>)}</div>
    <section className="panel record-panel">
      <PanelHeading icon={<Radio size={19} />} title={category ? label(category) : "Field observations"} />
      <div className="toolbar"><label className="searchbox"><Search size={18} /><input aria-label="Search observations" value={search} onChange={event => setSearch(event.target.value)} placeholder="Search observations" /></label>
        <label className="filter-select"><MapPin size={17} /><select aria-label="Observation territory" value={territory} onChange={event => setTerritory(event.target.value)}><option value="">All territories</option>{territories.map(item => <option key={item}>{item}</option>)}</select></label></div>
      {observations.length ? observations.map(item => <Source key={item.id} item={item} />) : <Empty>No observations match your filters.</Empty>}
    </section>
  </>;
}

const classificationLabels = { supporting: "Supporting", contradictory: "Contradictory", inconclusive: "Inconclusive" };

export function Research({ data, rep }: { data: Workspace; rep: Representative }) {
  const [selection, setSelection] = useState("");
  const [classification, setClassification] = useState<typeof classifications[number] | "">("");
  const [mine, setMine] = useState(false);
  const active = data.hypotheses.find(item => item.id === selection) ?? data.hypotheses[0];
  const questions = data.assignments.filter(item => (!mine || item.representative_id === rep.id) && (active ? item.hypothesis_id === active.id : true));
  return <>
    <Heading title="Market research" subtitle="Track working hypotheses, compare field evidence and plan what to ask next." />
    <div className="quick-stats research-stats">
      <div><span className="stat-icon"><FlaskConical size={19} /></span><section><strong>{data.hypotheses.filter(item => item.status !== "Archived").length}</strong><p>Active hypotheses</p></section></div>
      <div><span className="stat-icon violet"><ClipboardList size={19} /></span><section><strong>{data.assignments.filter(item => !item.answered_meeting_id).length}</strong><p>Open research assignments</p></section></div>
      <div><span className="stat-icon teal"><CheckCircle2 size={19} /></span><section><strong>{data.assignments.filter(item => item.answered_meeting_id).length}</strong><p>Assignments answered</p></section></div>
    </div>
    <div className="research-layout">
      <aside className="panel hypothesis-list" aria-label="Hypotheses">
        <PanelHeading icon={<FlaskConical size={18} />} title="Hypotheses" />
        {data.hypotheses.map(item => <button className="hypothesis-option" aria-pressed={active?.id === item.id} key={item.id} onClick={() => { setSelection(item.id);setClassification(""); }}>
          <span className="status-pill">{item.status}</span><strong>{item.title}</strong><small>{item.evidence.length} evidence links</small>
        </button>)}
      </aside>
      {active && <div className="research-detail">
        <section className="panel record-panel">
          <span className="status-pill">{active.status}</span><h2>{active.title}</h2><p>{active.description}</p>
          <p className="meta">Updated {dateLabel(active.updated_at)} · {[...new Set(active.evidence.map(item => item.account_id))].length} accounts · {[...new Set(active.evidence.map(item => item.territory))].length} territories</p>
          <div className="evidence-counters">{classifications.map(item => <button key={item} className={item} aria-pressed={classification === item} onClick={() => setClassification(classification === item ? "" : item)}>
            <strong data-testid={`evidence-${item}`}>{active.counts[item]}</strong><small>{classificationLabels[item]}</small>
          </button>)}</div>
          <PanelHeading title={classification ? `${classificationLabels[classification]} evidence` : "Evidence from meetings"} />
          {active.evidence.some(item => !classification || item.classification === classification) ? active.evidence.filter(item => !classification || item.classification === classification).map(item => <div key={item.id} className="evidence-line">
            <span className={`evidence-label ${item.classification}`}>{classificationLabels[item.classification]}</span><Source item={item} rationale={item.rationale} />
          </div>) : <Empty>No evidence in this category yet.</Empty>}
        </section>
        <section className="panel record-panel"><PanelHeading icon={<ClipboardList size={19} />} title="Research assignments"
          action={<label className="check-control"><input type="checkbox" checked={mine} onChange={event => setMine(event.target.checked)} /> Mine</label>} />
          {questions.length ? questions.map(item => <article className="assignment" key={item.id}>
            <div><strong>{item.question}</strong><p>{item.representative} · {item.account} · {dateLabel(item.occurred_at)}</p></div>
            {item.answered_meeting_id ? <Link className="status-pill stage-won" href={`/crm?meeting=${item.answered_meeting_id}`}>Answered</Link> : <span className="status-pill stage-evaluation">Assigned</span>}
          </article>) : <Empty>No visit assignments for this view.</Empty>}
          {!mine && data.unassignedQuestions.filter(item => item.hypothesis_id === active.id).map(item => <article className="assignment" key={item.id}><div><strong>{item.question}</strong><p>Awaiting a relevant visit</p></div><span className="status-pill">Unassigned</span></article>)}
        </section>
      </div>}
    </div>
  </>;
}


