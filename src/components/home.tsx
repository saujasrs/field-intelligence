"use client";

import Link from "next/link";
import { useState } from "react";
import { AudioLines, BriefcaseBusiness, CalendarDays, Check, ClipboardList, FlaskConical, MapPin, Mic, Radio, Volume2, VolumeX, X } from "lucide-react";
import { dateLabel, type Workspace } from "@/lib/client";
import type { Meeting, Representative } from "@/server/repository";
import { Button } from "./ui/button";
import { Modal } from "./ui/modal";
import { Empty, Heading, PanelHeading, Source, VisitDate } from "./present";
import { usePlayback } from "./playback";

export function Home({ data, rep }: { data: Workspace; rep: Representative }) {
  const [visit, setVisit] = useState<Meeting | null>(null);
  const visits = data.meetings.filter(item => item.representative_id === rep.id && item.kind === "visit" && item.occurred_at > data.loadedAt).sort((a,b) => a.occurred_at.localeCompare(b.occurred_at));
  const tasks = data.tasks.filter(item => item.representative_id === rep.id);
  const questions = data.assignments.filter(item => item.representative_id === rep.id && !item.answered_meeting_id);
  const ownProducts = new Set(data.opportunities.filter(item => item.representative_id === rep.id).map(item => item.product_id));
  const signals = data.observations.filter(item => item.representative_id !== rep.id && ownProducts.has(item.product_id))
    .sort((a,b) => Number(b.tags.includes("cost per test")) - Number(a.tags.includes("cost per test"))).slice(0,2);
  return <>
    <Heading title={`Good to see you, ${rep.name}.`} subtitle="Here’s what’s ahead in your territory." action={<div className="date-chip"><CalendarDays size={16} />{dateLabel(data.loadedAt, { weekday: "long" })}</div>} />
    <section className="home-hero" aria-labelledby="debrief-title">
      <div className="hero-main"><div className="hero-label"><AudioLines size={18} /> Voice agent</div>
        <h2 id="debrief-title">Capture your last meeting</h2>
        <p>Talk through what happened. Get a CRM update and a clearer next step while the conversation is fresh.</p>
        <Link className="button button-white" href="/voice"><Mic size={18} /> Debrief a Meeting</Link>
      </div>
      <div className="hero-side"><div className="hero-flow">
        <div><span><Mic size={17} /></span><section><strong>Speak freely</strong><p>English, Hindi or Hinglish</p></section></div>
        <div><span><AudioLines size={17} /></span><section><strong>Follow the signal</strong><p>Answer focused follow-up questions</p></section></div>
        <div><span><Check size={17} /></span><section><strong>Review and save</strong><p>Confirm the CRM update</p></section></div>
      </div></div>
    </section>
    <div className="quick-stats">
      <div><span className="stat-icon"><CalendarDays size={19} /></span><section><strong>{visits.length}</strong><p>Upcoming visits</p></section></div>
      <div><span className="stat-icon violet"><ClipboardList size={19} /></span><section><strong>{tasks.length}</strong><p>Open follow-ups</p></section></div>
      <div><span className="stat-icon teal"><FlaskConical size={19} /></span><section><strong>{questions.length}</strong><p>Research assignments</p></section></div>
    </div>
    <div className="dashboard-grid">
      <section className="panel home-panel">
        <PanelHeading icon={<CalendarDays size={19} />} title="Upcoming visits" />
        {visits.length ? visits.map(item => <div className="visit-row" key={item.id}><VisitDate date={item.occurred_at} />
          <div><strong>{item.account}</strong><p>{item.summary}</p><span className="meta">{dateLabel(item.occurred_at, { day: undefined, month: undefined, hour: "numeric", minute: "2-digit" })} IST</span></div>
          <Button onClick={() => setVisit(item)}>Briefing</Button>
        </div>) : <Empty>No upcoming visits for {rep.name}.</Empty>}
      </section>
      <section className="panel home-panel">
        <PanelHeading icon={<ClipboardList size={19} />} title="Pending follow-ups" action={<Link className="text-link" href="/crm">View CRM</Link>} />
        {tasks.length ? tasks.map(item => <div className="task-row" key={item.id}><span className="task-mark" aria-hidden="true" />
          <div><strong>{item.title}</strong><p>{item.account || "CRM follow-up"} · {item.due_date ? `Due ${dateLabel(item.due_date)}` : "Date open"}</p></div>
        </div>) : <Empty>No open follow-ups.</Empty>}
      </section>
      <section className="panel home-panel">
        <PanelHeading icon={<Radio size={19} />} title="From the field" action={<Link className="text-link" href="/intelligence">View intelligence</Link>} />
        {signals.length ? signals.map(item => <Source key={item.id} item={item} />) : <Empty>No related observations yet.</Empty>}
      </section>
      <section className="panel home-panel">
        <PanelHeading icon={<FlaskConical size={19} />} title="Assigned research" action={<Link className="text-link" href="/research">View research</Link>} />
        {questions.length ? questions.map(item => <div className="task-row" key={item.id}><span className="stat-icon teal"><FlaskConical size={16} /></span>
          <div><strong>{item.question}</strong><p>{item.account} · {dateLabel(item.occurred_at)}</p></div>
        </div>) : <Empty>No assigned research questions.</Empty>}
      </section>
    </div>
    {visit && <Briefing data={data} visit={visit} close={() => setVisit(null)} />}
  </>;
}

function Briefing({ data, visit, close }: { data: Workspace; visit: Meeting; close: () => void }) {
  const playback = usePlayback(data.settings.mode);
  const prior = data.meetings.filter(item => item.account_id === visit.account_id && item.kind === "debrief").slice(0,3);
  const tasks = data.tasks.filter(item => item.opportunity_id === visit.opportunity_id);
  const opportunity = data.opportunities.find(item => item.id === visit.opportunity_id);
  const assigned = data.assignments.filter(item => item.visit_id === visit.id && !item.answered_meeting_id);
  const peer = data.observations.filter(item => item.product_id === visit.product_id && item.representative_id !== visit.representative_id).slice(0,3);
  const objectives = [opportunity?.next_action ?? "Agree on the buyer’s decision criteria and the next step.", assigned.length ? "Ask the assigned research questions and capture what the buyer says." : "Confirm who owns the next decision and when they expect to make it."];
  const text = [
    `Briefing for ${visit.account}. ${visit.summary}`, ...prior.map(item => item.summary),
    ...tasks.map(item => `Follow-up: ${item.title}`), ...(opportunity?.objections ?? []).map(item => `Reported objection: ${item}`),
    ...peer.map(item => `From ${item.territory}: ${item.text}`),
    ...assigned.map(item => item.question), ...objectives
  ].join(". ");
  return <Modal titleId="brief-title" close={close}>
    <div className="dialog-content"><div className="dialog-title"><div><span className="eyebrow"><BriefcaseBusiness size={16} /> Pre-meeting briefing</span><h2 id="brief-title">{visit.account}</h2><p><MapPin size={16} /> {visit.summary}</p></div>
      <Button className="icon-button" variant="ghost" onClick={close} aria-label="Close briefing"><X size={22} /></Button></div>
      <Button onClick={() => playback.playing ? playback.stop() : void playback.play(text,"en-IN")}>{playback.playing ? <VolumeX size={18} /> : <Volume2 size={18} />} {playback.playing ? "Stop playback" : "Read briefing aloud"}</Button>
      {(playback.provider || playback.playbackNotice) && <p className="meta">{playback.playbackNotice || playback.provider}</p>}
      <h3>Previous interactions</h3>{prior.length ? prior.map(item => <p key={item.id}><strong>{dateLabel(item.occurred_at)}</strong> {item.summary}</p>) : <Empty>No previous debriefs.</Empty>}
      <h3>Outstanding commitments</h3>{tasks.length ? tasks.map(item => <p key={item.id}>{item.title}</p>) : <Empty>No open commitments.</Empty>}
      <h3>Relevant objections</h3>{opportunity?.objections.length ? opportunity.objections.map(item => <p key={item}>{item}</p>) : <Empty>No objections logged on this opportunity.</Empty>}
      <h3>Colleague experiences</h3>{peer.length ? peer.map(item => <Source key={item.id} item={item} />) : <Empty>No related observations.</Empty>}
      <h3>Assigned research questions</h3>{assigned.length ? assigned.map(item => <p key={item.id}>{item.question}</p>) : <Empty>No questions assigned to this visit.</Empty>}
      <h3>Meeting objectives</h3><ul>{objectives.map(item => <li key={item}>{item}</li>)}</ul>
    </div>
  </Modal>;
}


