"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { AudioLines, Building2, ChevronDown, CircleHelp, FlaskConical, House, MapPin, Mic, Radio, RotateCcw } from "lucide-react";
import { api, initials, post, type Workspace } from "@/lib/client";
import { Button } from "./ui/button";
import { Modal } from "./ui/modal";
import { Home } from "./home";
import { Voice } from "./voice";
import { Crm, IntelligencePage, Research } from "./records";

const navigation = [
  { href: "/", label: "Home", icon: House },
  { href: "/voice", label: "Voice Agent", icon: Mic },
  { href: "/crm", label: "CRM", icon: Building2 },
  { href: "/intelligence", label: "Intelligence", icon: Radio },
  { href: "/research", label: "Research", icon: FlaskConical }
];

export function WorkspaceShell() {
  const path = usePathname();
  const active = navigation.find(item => item.href === path) ?? navigation[0];
  const [data, setData] = useState<Workspace>();
  const [repId, setRepId] = useState("arjun");
  const [loadError, setLoadError] = useState("");
  const [reset, setReset] = useState(false);
  const [generation, setGeneration] = useState(0);
  const refresh = useCallback(async () => {
    try {
      const result = await api<Workspace>("/api/workspace");
      setData(result);
      setLoadError("");
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : "Could not load the workspace.");
    }
  }, []);
  useEffect(() => {
    void api<Workspace>("/api/workspace").then(result => {
      setData(result);
      const saved = localStorage.getItem("field-intelligence-rep");
      if (saved && result.representatives.some(rep => rep.id === saved)) setRepId(saved);
    }).catch(error => setLoadError(error.message));
  }, []);
  const rep = data?.representatives.find(item => item.id === repId) ?? data?.representatives[0];

  async function resetDemo() {
    try {
      await post("/api/reset", { confirm: true });
      for (const key of Object.keys(sessionStorage)) if (key.startsWith("field-debrief-")) sessionStorage.removeItem(key);
      setGeneration(value => value + 1);
      await refresh();
      setReset(false);
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : "Reset failed.");
    }
  }

  return <div className="workspace">
    <aside className="sidebar"><Link href="/" className="brand"><span><AudioLines size={23} /></span><div>Field Intelligence<small>Aster Diagnostic Systems</small></div></Link>
      <div className="nav-label">Workspace</div>
      <nav aria-label="Main navigation">{navigation.map(({ href, label, icon: Icon }) => <Link aria-current={href === path ? "page" : undefined} key={href} href={href}><Icon size={19} />{label}</Link>)}</nav>
      <div className="sidebar-bottom"><div className="sandbox-card"><CircleHelp size={16} /><div><strong>Fictional workspace</strong><p>Synthetic seed records for the demo.</p></div></div>
        {data?.settings.mode === "demo" && <Button className="reset-button" variant="ghost" onClick={() => setReset(true)}><RotateCcw size={16} /> Reset demo</Button>}
      </div>
    </aside>
    <div className="workspace-body">
      <header className="topbar"><div className="topbar-title"><span className="mobile-brand"><AudioLines size={23} /></span><span>{active.label}</span></div>
        <div className="topbar-controls">
          <span className={`mode-tag ${data?.settings.mode === "live" ? "live" : ""}`}><span />{data?.settings.mode === "live" ? "Live mode" : "Demo mode"}</span>
          {rep && <div className="profile"><span className="avatar">{initials(rep.name)}</span><div className="profile-text"><strong>{rep.name}</strong><small><MapPin size={12} /> {rep.territory}</small></div><ChevronDown size={16} /><select aria-label="Representative" value={rep.id} onChange={event => {
            setRepId(event.target.value);
            localStorage.setItem("field-intelligence-rep", event.target.value);
          }}>{data?.representatives.map(item => <option key={item.id} value={item.id}>{item.name} · {item.territory}</option>)}</select></div>}
        </div>
      </header>
      <main className="main-content">
        {loadError && <div className="error-box" role="alert">{loadError} <Button onClick={() => void refresh()}>Retry</Button></div>}
        {!data || !rep ? <p className="empty">Loading workspace…</p>
          : path === "/voice" ? <Voice key={`${rep.id}-${generation}`} data={data} rep={rep} refresh={refresh} />
          : path === "/crm" ? <Crm data={data} rep={rep} />
          : path === "/intelligence" ? <IntelligencePage data={data} />
          : path === "/research" ? <Research data={data} rep={rep} />
          : <Home key={rep.id} data={data} rep={rep} />}
        <footer className="workspace-footer"><span>Aster Diagnostic Systems · Fictional organisation and synthetic seed data</span>
          {data?.settings.mode === "demo" && <Button variant="ghost" className="mobile-reset" onClick={() => setReset(true)}><RotateCcw size={15} /> Reset demo</Button>}
        </footer>
      </main>
    </div>
    <nav className="mobile-nav" aria-label="Mobile navigation">{navigation.map(({ href, label, icon: Icon }) => <Link aria-current={href === path ? "page" : undefined} key={href} href={href}><Icon size={20} />{label}</Link>)}</nav>
    {reset && <Modal titleId="reset-title" className="small-dialog" close={() => setReset(false)}><div className="dialog-content">
      <h2 id="reset-title">Reset synthetic demo data?</h2><p>This removes saved sample debriefs and restores the starting CRM and research records.</p><div className="inline-actions"><Button onClick={() => setReset(false)}>Cancel</Button><Button variant="primary" onClick={() => void resetDemo()}>Reset demo data</Button></div>
    </div></Modal>}
  </div>;
}

