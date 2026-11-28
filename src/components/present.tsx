import Link from "next/link";
import { Building2, CalendarDays, ExternalLink, Quote } from "lucide-react";
import { dateLabel } from "@/lib/client";
import type { Meeting, Observation } from "@/server/repository";

export function Heading({ title, subtitle, action }: { title: string; subtitle: string; action?: React.ReactNode }) {
  return <header className="page-heading"><div><h1>{title}</h1><p>{subtitle}</p></div>{action}</header>;
}

export function PanelHeading({ icon, title, action }: { icon?: React.ReactNode; title: string; action?: React.ReactNode }) {
  return <div className="panel-heading"><h2>{icon}{title}</h2>{action}</div>;
}

export function Empty({ children }: { children: React.ReactNode }) {
  return <p className="empty">{children}</p>;
}

export function Source({ item, rationale }: { item: Observation; rationale?: string }) {
  return <details className="source"><summary>
    <span><strong>{item.text}</strong><small>{item.account} · {item.territory} · {dateLabel(item.observed_at)} · {item.source_mode === "demo" ? "Synthetic" : "Live"}</small></span>
    <span className="source-expand" aria-hidden="true">+</span>
  </summary><div className="source-content">
    <blockquote><Quote size={15} aria-hidden="true" />{item.excerpt}</blockquote>
    {rationale && <p>{rationale}</p>}
    <div className="source-meta"><span>{item.verification_status} · {item.source_mode === "demo" ? "Synthetic source" : "Live debrief"} · {item.representative}</span>
      <Link href={`/crm?meeting=${encodeURIComponent(item.meeting_id)}`}>Source meeting <ExternalLink size={13} aria-hidden="true" /></Link></div>
  </div></details>;
}

export function VisitDate({ date }: { date: string }) {
  return <div className="visit-date"><span>{dateLabel(date, { day: undefined, month: "short" })}</span><strong>{dateLabel(date, { day: "numeric", month: undefined })}</strong></div>;
}

export function MeetingLabel({ meeting }: { meeting: Meeting }) {
  return <span className="meta meeting-meta"><Building2 size={15} aria-hidden="true" /> {meeting.account} <CalendarDays size={15} aria-hidden="true" /> {dateLabel(meeting.occurred_at)}</span>;
}

