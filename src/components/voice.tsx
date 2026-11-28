"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { AlertCircle, AudioLines, Check, CheckCircle2, ChevronDown, CircleHelp, ClipboardCheck, FlaskConical, LoaderCircle, LockKeyhole, Mic, Pencil, Play, RotateCcw, Send, Square, Volume2, VolumeX } from "lucide-react";
import { api, ClientError, currency, dateLabel, post, type Workspace } from "@/lib/client";
import type { CRM, Language, Scenario, SessionAction } from "@/lib/schemas";
import type { Representative, Session } from "@/server/repository";
import { Button } from "./ui/button";
import { Empty, Heading, PanelHeading } from "./present";
import { Diagnosis } from "./records";
import { usePlayback } from "./playback";

const languages: { value: Language; label: string }[] = [
  {value:"en-IN",label:"English"}, {value:"hi-IN",label:"Hindi"}, {value:"hinglish",label:"Hinglish"}, {value:"kn-IN",label:"Kannada · preview"}
];
type VoiceState = "Ready" | "Microphone permission" | "Listening" | "Transcribing" | "Thinking" | "Speaking" | "Review" | "Saved" | "Error";

function readout(crm: CRM, language: Language, existing?: { account: string; product: string }) {
  const labels = ({
    "en-IN": ["Account","Product","Stage","Decision-maker","Estimated value","Objections","Next action","Follow-up","Say yes, save it to confirm, or tell me what to correct."],
    "hi-IN": ["खाता","उत्पाद","चरण","निर्णय लेने वाले","अनुमानित मूल्य","आपत्तियाँ","अगला कदम","फ़ॉलो-अप","पुष्टि के लिए कहें हाँ, सेव करें। या सुधार बताएं।"],
    hinglish: ["Account","Product","Stage","Decision-maker","Estimated value","Objections","Next action","Follow-up","Confirm करने के लिए कहें हाँ, save करो। या correction बताएं।"],
    "kn-IN": ["ಖಾತೆ","ಉತ್ಪನ್ನ","ಹಂತ","ನಿರ್ಧಾರಕರು","ಅಂದಾಜು ಮೌಲ್ಯ","ಆಕ್ಷೇಪಣೆಗಳು","ಮುಂದಿನ ಕ್ರಮ","ಮುಂದಿನ ಭೇಟಿ","ಉಳಿಸಲು ಹೌದು ಉಳಿಸಿ ಎಂದು ಹೇಳಿ ಅಥವಾ ತಿದ್ದುಪಡಿ ತಿಳಿಸಿ."]
  } as const)[language];
  const values = [crm.account_name ?? existing?.account, crm.product_name ?? existing?.product, crm.stage, crm.decision_maker, crm.value_inr === null ? null : currency(crm.value_inr), crm.objections.join(", "), crm.next_action, crm.follow_up_date ? dateLabel(crm.follow_up_date) : null];
  return [...values.flatMap((item,i) => item ? [`${labels[i]}. ${item}.`] : []), labels[8]].join(" ");
}

function Review({ draft, data }: { draft: CRM; data: Workspace }) {
  const existing = data.opportunities.find(item => item.id === draft.opportunity_id);
  const account = data.accounts.find(item => item.id === draft.account_id);
  const fields = [
    ["Account", draft.account_name ?? existing?.account ?? account?.name], ["Product", draft.product_name ?? existing?.product],
    ["Stage", draft.stage], ["Decision-maker", draft.decision_maker],
    ["Estimated value", draft.value_inr === null ? null : currency(draft.value_inr)],
    ["Follow-up date", draft.follow_up_date ? dateLabel(draft.follow_up_date) : null],
    ["Next action", draft.next_action], ["Reported objections", draft.objections.join(" · ")]
  ];
  return <div className="review-card">
    <PanelHeading icon={<ClipboardCheck size={20} />} title="Proposed CRM update" />
    <div className="record-facts">{fields.map(([label,value]) => <div key={label}><small>{label}</small><strong>{value || "No change specified"}</strong></div>)}</div>
    {draft.summary && <p>{draft.summary}</p>}
  </div>;
}

export function Voice({ data, rep, refresh }: { data: Workspace; rep: Representative; refresh: () => Promise<void> }) {
  const mode = data.settings.mode;
  const cache = `field-debrief-${mode}-${rep.id}`;
  const [current, setCurrent] = useState<Session | null>(null);
  const [language, setLanguage] = useState<Language>(mode === "demo" ? "en-IN" : "hinglish");
  const [consent, setConsent] = useState(false);
  const [autoplay, setAutoplay] = useState(mode === "live");
  const [stage, setStage] = useState<VoiceState>("Ready");
  const [elapsed, setElapsed] = useState(0);
  const [error, setError] = useState("");
  const [candidate, setCandidate] = useState("");
  const [editingId, setEditingId] = useState("");
  const [showText, setShowText] = useState(false);
  const playback = usePlayback(mode);
  const alive = useRef(true);
  const lock = useRef(false);
  const capturing = useRef<MediaRecorder | null>(null);
  const history = useRef<HTMLDivElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const clock = useRef<ReturnType<typeof setInterval> | null>(null);
  const timeout = useRef<ReturnType<typeof setTimeout> | null>(null);

  const retry = useRef<(() => Promise<void>) | null>(null);

  function releaseMic() {
    if (clock.current) clearInterval(clock.current);
    if (timeout.current) clearTimeout(timeout.current);
    clock.current = null;
    timeout.current = null;
    streamRef.current?.getTracks().forEach(track => track.stop());
    streamRef.current = null;
  }

  useEffect(() => {
    alive.current = true;
    const id = sessionStorage.getItem(cache);
    if (id) {
      void api<Session>(`/api/sessions/${id}`).then(item => {
        if (!alive.current || lock.current) return;
        setCurrent(item);
        setLanguage(item.language);
      }).catch(() => sessionStorage.removeItem(cache));
    }
    return () => {
      alive.current = false;
      if (capturing.current) {
        capturing.current.onstop = null;
        if (capturing.current.state !== "inactive") capturing.current.stop();
      }
      capturing.current = null;
      releaseMic();
    };
  }, [cache]);

  useEffect(() => {
    const element = history.current;
    if (element) element.scrollTop = element.scrollHeight;
  }, [current?.revision]); 
  const busy = stage === "Transcribing" || stage === "Thinking" || stage === "Microphone permission";
  const state: VoiceState = stage === "Error" ? stage : busy || stage === "Listening" ? stage : playback.playing ? "Speaking" :
    current?.state === "saved" ? "Saved" : current?.state === "review" ? "Review" : "Ready";
  const latest = current?.turns.filter(item => item.role === "assistant").at(-1);
  const canDemo = mode === "demo" && (rep.id === "arjun" || rep.id === "priya");
  const scenario: Scenario = rep.id === "priya" ? "counterpoint" : "cartridge";
  const demoTitle = scenario === "counterpoint" ? "Meridian Bay Hospital" : "Lakeview Diagnostics";
  const meeting = data.meetings.find(item => item.id === current?.meetingId);
  const reviewDraft = current?.state === "review" ? current.draft?.proposed_crm_updates : null;
  const replayText = reviewDraft
    ? readout(reviewDraft,language,data.opportunities.find(item => item.id === reviewDraft.opportunity_id))
    : latest?.text;

  async function execute(work: () => Promise<void>, phase: VoiceState = "Thinking") {
    if (lock.current) return;
    lock.current = true;
    retry.current = () => execute(work, phase);
    setError("");
    setStage(phase);
    try {
      await work();
      if (alive.current) {
        retry.current = null;
        setStage("Ready");
      }
    } catch (failure) {
      if (!alive.current) return;
      if (failure instanceof ClientError && failure.code === "revision_conflict" && current) {
        const newer = await api<Session>(`/api/sessions/${current.id}`).catch(() => null);
        if (newer && alive.current) setCurrent(newer);
        retry.current = null;
      }
      setError(failure instanceof Error ? failure.message : "Something went wrong. Try again.");
      setStage("Error");
    } finally {
      lock.current = false;
    }
  }

  async function begin() {
    playback.stop();
    await execute(async () => {
      const next = await post<Session>("/api/sessions", { representativeId: rep.id, language, ...(mode === "demo" ? { scenario } : {}) });
      if (!alive.current) return;
      setCurrent(next);
      sessionStorage.setItem(cache,next.id);
      if (autoplay) void playback.play(next.turns[0].text,next.language);
    });
  }

  async function submit(action: SessionAction, context = current) {
    if (!context) return;
    const next = await post<Session>(`/api/sessions/${context.id}`,action);
    if (!alive.current) return;
    setCurrent(next);
    setCandidate("");
    setEditingId("");

    if (next.state === "saved") {
      await refresh();
      return;
    }
    const turn = next.turns.at(-1);
    if (autoplay && turn?.role === "assistant") {
      const draft = next.draft?.proposed_crm_updates;
      const spoken = next.state === "review" && draft
        ? readout(draft,next.language,data.opportunities.find(item => item.id === draft.opportunity_id))
        : turn.text;
      void playback.play(spoken,next.language);
    }
  }

  function action(input: SessionAction) {
    playback.stop();
    void execute(() => submit(input));
  }

  function haltRecording() {
    const recorder = capturing.current;
    if (recorder && recorder.state !== "inactive") recorder.stop();
    releaseMic();
  }

  async function transcribe(blob: Blob, context: Session) {

    await execute(async () => {
      if (!blob.size) throw new Error("No audio was captured. Record again or use the text transcript.");
      if (blob.size > data.settings.maxBytes) throw new Error("This audio clip exceeds the upload limit. Record a shorter reply.");
      const result = await api<{ transcript: string }>("/api/transcribe", {
        method: "POST", body: blob,
        headers: { "Content-Type": blob.type, "x-voice-language": context.language, "x-recording-consent": "yes" }
      });
      if (!alive.current) return;
      setCandidate(result.transcript);
      setShowText(true);
      setStage("Thinking");
      const send = () => submit({ action: "turn", revision: context.revision, text: result.transcript },context);
      retry.current = () => execute(send);
      await send();
    },"Transcribing");
  }

  async function record() {
    if (!current || !consent || lock.current || mode !== "live" || current.state === "saved") return;
    if (capturing.current) { haltRecording(); return; }
    playback.stop();
    setError("");
    setEditingId("");
    retry.current = null;
    lock.current = true;
    try {
      if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
        throw new Error("Microphone capture requires a supported browser on localhost or HTTPS. You can enter a transcript instead.");
      }
      setStage("Microphone permission");
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true } });
      if (!alive.current) { stream.getTracks().forEach(track => track.stop()); return; }
      streamRef.current = stream;
      const preferred = ["audio/webm;codecs=opus","audio/mp4","audio/ogg;codecs=opus"].find(item => MediaRecorder.isTypeSupported(item));
      const recorder = new MediaRecorder(stream, preferred ? { mimeType: preferred } : undefined);
      const chunks: Blob[] = [];
      recorder.ondataavailable = event => { if (event.data.size) chunks.push(event.data); };
      recorder.onstop = () => {
        releaseMic();
        capturing.current = null;
        if (alive.current) void transcribe(new Blob(chunks,{type: recorder.mimeType || chunks[0]?.type}),current);
      };
      recorder.onerror = () => {
        recorder.onstop = null;
        haltRecording();
        capturing.current = null;
        if (!alive.current) return;
        setError("Recording stopped unexpectedly. Try again or use a text transcript.");
        setStage("Error");
      };
      recorder.start();
      capturing.current = recorder;
      setElapsed(0);
      setStage("Listening");
      clock.current = setInterval(() => setElapsed(value => value + 1),1000);
      timeout.current = setTimeout(haltRecording,data.settings.maxSeconds * 1000);
    } catch (failure) {
      releaseMic();
      if (!alive.current) return;
      const denied = failure instanceof DOMException && ["NotAllowedError","SecurityError"].includes(failure.name);
      setError(denied ? "Microphone access was denied. Allow it in browser settings or use the text transcript." :
        failure instanceof DOMException ? "The microphone is unavailable. Check the device or use the text transcript." :
        failure instanceof Error ? failure.message : "Microphone access failed.");
      setStage("Error");
      setShowText(true);
    } finally {
      lock.current = false;
    }
  }

  function startOver() {
    playback.stop();
    setCurrent(null);
    setStage("Ready");
    setError("");
    setCandidate("");
    setEditingId("");
    setShowText(false);
    retry.current = null;
    sessionStorage.removeItem(cache);
  }

  return <>
    <Heading title="Voice Agent" subtitle="Debrief a customer meeting and review the proposed changes." action={current && <Button onClick={startOver} disabled={busy || stage === "Listening"}><RotateCcw size={16} /> New debrief</Button>} />
    <div className="voice-layout">
      <section className="panel voice-panel">
        <div className="voice-banner"><span className="stat-icon"><AudioLines size={23} /></span><div><h2>Meeting debrief</h2><p>{mode === "demo" ? "Synthetic sample conversation" : `${rep.territory} · ${rep.name}`}</p></div>
          <span className={`voice-status voice-${state.toLowerCase()}`} role="status">{busy && <LoaderCircle size={14} className="spin" />}{state === "Saved" && <Check size={15} />}{state}</span></div>
        {error && <div className="error-box voice-error" role="alert"><AlertCircle size={18} /><span><strong>{mode === "live" ? "Degraded mode. " : ""}</strong>{error}</span>
          {retry.current && <Button onClick={() => void retry.current?.()}><RotateCcw size={15} /> Retry</Button>}</div>}
        {!current ? <div className="voice-intro">
          <div className="voice-seal"><Mic size={33} /></div>
          <h2>{mode === "demo" ? canDemo ? demoTitle : "Choose a sample representative" : "Start a voice debrief"}</h2>
          <p>{mode === "demo" ? canDemo ? (scenario === "counterpoint" ? "Explore an equipment budget objection and record contrary evidence about recurring costs." : "Follow an apparent price objection through to cartridge costs and a cross-territory research assignment.") : "Choose Arjun or Priya above to run a fictional sample. Karthik’s profile has CRM, visits and assigned research." : "Speak about your meeting as you remember it. You can correct your transcript at any point before saving."}</p>
          {mode === "live" && <label className="filter-select"><select aria-label="Debrief language" value={language} onChange={event => setLanguage(event.target.value as Language)}>{languages.map(item => <option key={item.value} value={item.value}>{item.label}</option>)}</select><ChevronDown size={17} /></label>}
          {mode === "demo" && rep.id === "arjun" && <details className="sample-audio"><summary>Backup audio · synthetic recap</summary><audio controls preload="none" src="/samples/lakeview-recap.wav" aria-label="Fictional Lakeview recap recording" /></details>}
          {(mode === "live" || canDemo) && <Button variant="primary" disabled={busy} onClick={() => void begin()}>{mode === "demo" ? <Play size={17} /> : <Mic size={18} />}{mode === "demo" ? "Start sample debrief" : "Start debrief"}</Button>}
          {mode === "live" && (!data.settings.speechAvailable || !data.settings.reasoningAvailable) && <p className="meta">Degraded mode · {data.settings.speechAvailable ? "" : "Sarvam key missing. "}{data.settings.reasoningAvailable ? "" : "OpenAI key missing."}</p>}
        </div> : <>
          <div ref={history} className="conversation" aria-label="Conversation history" aria-live="polite">
            {current.turns.map(item => <div className={`turn turn-${item.role}`} key={item.id}>
              <span className="turn-icon">{item.role === "assistant" ? <AudioLines size={18} /> : rep.name[0]}</span>
              <div><div className="turn-label">{item.role === "assistant" ? "Field agent" : rep.name}{item.role === "representative" && current.state !== "saved" && <button className="edit-turn" disabled={busy || state === "Listening"} aria-label="Edit transcript turn" onClick={() => { setEditingId(item.id);setCandidate(item.text);setShowText(true); }}><Pencil size={14} /></button>}</div><p>{item.text}</p></div>
            </div>)}
          </div>
          <div className="voice-controls">
            {playback.playbackNotice && <p className="meta" role="status">{mode === "live" ? "Degraded playback · " : ""}{playback.playbackNotice}</p>}
            <div className="inline-actions playback-tools">
              {replayText && <Button variant="ghost" disabled={stage === "Listening" || busy} onClick={() => playback.playing ? playback.stop() : void playback.play(replayText,language)}>
                {playback.playing ? <VolumeX size={17} /> : <Volume2 size={17} />}{playback.playing ? "Stop playback" : reviewDraft ? "Read review aloud" : "Read aloud"}
              </Button>}
              {playback.provider && <span className="meta">{playback.provider}</span>}
              {current.state !== "saved" && <label className="check-control"><input type="checkbox" checked={autoplay} onChange={event => setAutoplay(event.target.checked)} /> Auto-play responses</label>}
            </div>
            {reviewDraft && <Review draft={reviewDraft} data={data} />}
            {current.state !== "saved" && <>
              {mode === "live" && <div className="record-area">
                <label className="check-control consent"><input type="checkbox" checked={consent} disabled={state === "Listening" || busy} onChange={event => setConsent(event.target.checked)} />
                  I consent to record my own recap for transcription. I will exclude patient information.</label>
                <Button variant="primary" className={state === "Listening" ? "recording" : ""} disabled={!consent || busy || !data.settings.speechAvailable} onClick={() => void record()}>
                  {state === "Listening" ? <Square size={18} /> : <Mic size={19} />} {state === "Listening" ? `Stop and send · ${elapsed}s` : reviewDraft ? "Speak confirmation or correction" : "Push to talk"}
                </Button>
                <p className="meta">{reviewDraft ? "Say “Yes, save it” or tell the agent what to correct." : `Tap to start, tap again to send. Up to ${data.settings.maxSeconds}s per turn.`}</p>
              </div>}
              <div className="inline-actions">
                {mode === "demo" && !reviewDraft && current.turns.filter(item => item.role === "representative").length < 3 && <Button variant="primary" disabled={busy} onClick={() => action({action:"sample",revision:current.revision})}><Play size={17} /> {current.revision === 0 ? "Use sample recap" : "Use sample reply"}</Button>}
                {reviewDraft && <Button variant="primary" disabled={busy || stage === "Listening"} onClick={() => action({action:"confirm",revision:current.revision})}><CheckCircle2 size={18} /> Confirm and save</Button>}
                {!reviewDraft && current.turns.some(item => item.role === "representative") && <Button disabled={busy || stage === "Listening"} onClick={() => action({action:"review",revision:current.revision})}><ClipboardCheck size={17} /> Prepare review</Button>}
                {mode === "live" && <Button variant="ghost" disabled={busy || stage === "Listening"} onClick={() => setShowText(value => !value)}>{showText ? "Hide text input" : "Use text instead"}</Button>}
              </div>
              {showText && <form className="transcript-form" onSubmit={event => {
                event.preventDefault();
                if (!candidate.trim()) return;
                action(editingId ? { action:"correct", turnId:editingId, revision:current.revision,text:candidate } : { action:"turn", revision:current.revision,text:candidate });
              }}><label htmlFor="transcript">{editingId ? "Correct transcript" : "Transcript or typed reply"}</label>
                <textarea value={candidate} id="transcript" maxLength={4000} onChange={event => setCandidate(event.target.value)} rows={3} />
                <div className="inline-actions"><Button type="submit" disabled={!candidate.trim() || busy || stage === "Listening"}><Send size={16} /> {editingId ? "Apply correction" : "Send transcript"}</Button>
                  {editingId && <Button variant="ghost" onClick={() => { setEditingId("");setCandidate(""); }}>Cancel edit</Button>}
                </div></form>}
            </>}
            {current.state === "saved" && <div className="saved-box"><CheckCircle2 size={25} /><div><h3>Debrief saved</h3><p>CRM, field observations and research evidence are up to date.</p><div className="inline-actions">
              <Link className="button button-secondary" href={`/crm?meeting=${current.meetingId}`}>View saved meeting</Link><Link className="button button-primary" href="/research">Open research</Link>
            </div></div></div>}
          </div>
        </>}
      </section>
      <aside className="voice-aside">
        <section className="panel guidance"><PanelHeading icon={<CircleHelp size={19} />} title="What to cover" />
          <ul><li>Who you met and what they evaluated</li><li>What the buyer said in their own words</li><li>Objections, open questions and commitments</li></ul>
          <div className="privacy-note"><LockKeyhole size={18} /><p>Record only your own recap. Raw audio is discarded by the app after transcription.</p></div>
        </section>
        <section className="panel guidance"><PanelHeading icon={<FlaskConical size={19} />} title="Research for your visits" />
          {data.assignments.filter(item => item.representative_id === rep.id && !item.answered_meeting_id).slice(0,3).map(item => <div className="question-note" key={item.id}><p>{item.question}</p><small>{item.account}</small></div>)}
          {!data.assignments.some(item => item.representative_id === rep.id && !item.answered_meeting_id) && <Empty>No open assignments.</Empty>}
        </section>
      </aside>
    </div>
    {meeting?.diagnosis && <section className="panel record-panel voice-diagnosis"><Diagnosis meeting={meeting} data={data} /></section>}
  </>;
}



