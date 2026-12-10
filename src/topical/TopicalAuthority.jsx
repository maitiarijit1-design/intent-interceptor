import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Compass, Bot, Layers, Link2, Target, ListTree, Loader2, Play, Square, ExternalLink, Globe, HelpCircle, AlertTriangle, CheckCircle2, XCircle,
  ChevronDown, Radar, Terminal, FileSpreadsheet, FileJson, FileText, Building2, Quote, Sparkles, KeyRound,
} from "lucide-react";
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Cell } from "recharts";
import { exportTopicalXLSX, exportTopicalCSV, exportTopicalJSON } from "./exporters.js";

const card = "rounded-2xl border border-zinc-800 bg-zinc-900/60 p-5";
const focusRing = "focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 focus-visible:ring-offset-2 focus-visible:ring-offset-zinc-950";
const tip = { contentStyle: { background: "#18181b", border: "1px solid #3f3f46", borderRadius: 8, fontSize: 12 }, labelStyle: { color: "#e4e4e7" }, itemStyle: { color: "#d4d4d8" } };
const COLORS = ["#818cf8", "#f472b6", "#34d399", "#fbbf24", "#38bdf8", "#a78bfa", "#fb7185", "#4ade80", "#f97316", "#94a3b8"];
const ts = () => new Date().toLocaleTimeString([], { hour12: false });
const STEPS = [{ id: 1, label: "Reference site" }, { id: 2, label: "SERP · questions · pages · AI answers" }, { id: 3, label: "Strategy + cluster map" }];
const TIER_TONE = { primary: "indigo", secondary: "sky", tertiary: "zinc" };
const PRI_TONE = { High: "red", Medium: "amber", Low: "zinc" };
const TYPE_TONE = (t = "") => /glossary/.test(t) ? "sky" : /comparison/.test(t) ? "fuchsia" : /vendor|review/.test(t) ? "amber" : /how-to|tutorial|documentation/.test(t) ? "green" : /template/.test(t) ? "indigo" : /forum|video/.test(t) ? "red" : "zinc";
const DEFAULTS = { ref: "fendra.com", primary: "procure to pay SAP", secondary: "SAP Ariba alternatives\ninvoice automation SAP", tertiary: "what is three way matching" };

function Badge({ children, tone = "zinc", title }) {
  const t = { zinc: "bg-zinc-800 text-zinc-300 ring-zinc-700", green: "bg-emerald-500/15 text-emerald-300 ring-emerald-500/30", red: "bg-rose-500/15 text-rose-300 ring-rose-500/30", indigo: "bg-indigo-500/15 text-indigo-300 ring-indigo-500/30", amber: "bg-amber-500/15 text-amber-300 ring-amber-500/30", sky: "bg-sky-500/15 text-sky-300 ring-sky-500/30", fuchsia: "bg-fuchsia-500/15 text-fuchsia-300 ring-fuchsia-500/30" }[tone] || "bg-zinc-800 text-zinc-300 ring-zinc-700";
  return <span title={title} className={"inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-[10px] font-medium ring-1 " + t}>{children}</span>;
}
function Metric({ icon: Icon, label, value, hint, accent }) {
  return (
    <div className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-5">
      <div className="flex items-center justify-between"><p className="text-sm text-zinc-400">{label}</p><span className={"rounded-xl p-2 " + accent}><Icon className="h-4 w-4" aria-hidden="true" /></span></div>
      <p className="mt-3 text-3xl font-semibold tracking-tight text-zinc-50 tabular-nums">{value}</p>
      <p className="mt-1 text-xs text-zinc-500">{hint}</p>
    </div>
  );
}
const A = ({ href, children, className = "" }) => <a href={href} target="_blank" rel="noopener noreferrer" className={"text-indigo-300 underline-offset-2 hover:underline " + className}>{children}</a>;
const short = (u) => { try { const x = new URL(u); return x.hostname.replace(/^www\./, "") + (x.pathname.length > 1 ? x.pathname.slice(0, 50) + (x.pathname.length > 50 ? "…" : "") : ""); } catch { return u; } };

export function ModeSwitch({ active }) {
  const cls = (on) => "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm transition " + focusRing + " " + (on ? "bg-indigo-500 text-white shadow" : "text-zinc-400 hover:text-zinc-100");
  return (
    <nav aria-label="Mode" className="flex rounded-xl bg-zinc-900 p-1 ring-1 ring-zinc-800">
      <a href="/" className={cls(active === "radar")} aria-current={active === "radar" ? "page" : undefined}><Radar className="h-4 w-4" aria-hidden="true" />Content Radar</a>
      <a href="/topical" className={cls(active === "topical")} aria-current={active === "topical" ? "page" : undefined}><Compass className="h-4 w-4" aria-hidden="true" />Topical Authority</a>
    </nav>
  );
}

function KeywordBox({ id, label, hint, value, onChange, tone }) {
  const n = value.split(/[\n,;]+/).map((s) => s.trim()).filter(Boolean).length;
  return (
    <div>
      <div className="flex items-center justify-between"><label htmlFor={id} className="text-xs font-medium text-zinc-300">{label}</label><Badge tone={tone}>{n}</Badge></div>
      <textarea id={id} rows={4} value={value} onChange={(e) => onChange(e.target.value)} placeholder={hint} className="mt-1 w-full resize-y rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 font-mono text-sm text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:ring-2 focus:ring-indigo-400" />
    </div>
  );
}

function AiPanel({ ai, brand }) {
  return (
    <div className="space-y-3">
      {ai.map((a, i) => (
        <div key={i} className={"rounded-xl p-3 ring-1 " + (a.mode === "live" ? "bg-emerald-500/5 ring-emerald-500/20" : a.mode === "error" ? "bg-rose-500/5 ring-rose-500/20" : "bg-zinc-950 ring-zinc-800")} data-testid="ai-answer">
          <div className="flex flex-wrap items-center gap-2">
            <Bot className="h-4 w-4 text-zinc-400" aria-hidden="true" />
            <p className="text-sm font-medium text-zinc-100">{a.label}</p>
            {a.model && <Badge>{a.model}</Badge>}
            {a.mode === "fallback" && <Badge tone="amber">not an AI output</Badge>}
            {a.fendra && <Badge tone={a.fendra.mentioned || a.fendra.cited ? "green" : "red"}>{brand || "Reference"}: {a.fendra.cited ? "cited" : a.fendra.mentioned ? "mentioned" : "absent"}</Badge>}
          </div>
          {a.note && <p className="mt-1 text-[11px] text-amber-200/80">{a.note}</p>}
          {a.error && <p className="mt-1 text-xs text-rose-300">{a.error}</p>}
          {a.text ? <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-zinc-300">{a.text.length > 1400 ? a.text.slice(0, 1400) + "…" : a.text}</p> : !a.error && <p className="mt-2 text-xs text-zinc-500">No summary could be extracted from the pages that were read.</p>}
          {a.citations?.length > 0 && (
            <div className="mt-2"><p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500">{a.mode === "fallback" ? "Sources summarised" : "Cited URLs"}</p>
              <ol className="mt-1 list-decimal space-y-0.5 pl-5 text-xs">{a.citations.slice(0, 12).map((c, j) => <li key={j}><A href={c.url}>{c.title || short(c.url)}</A> <span className="text-zinc-500">{c.domain}</span></li>)}</ol>
            </div>
          )}
          {a.brands?.length > 0 && (
            <div className="mt-2 flex flex-wrap items-center gap-1"><span className="text-[11px] text-zinc-500">{a.mode === "fallback" ? "Brands on these pages:" : "Brands named:"}</span>{a.brands.slice(0, 14).map((b) => <Badge key={b.name} tone={brand && b.name.toLowerCase() === brand.toLowerCase() ? "green" : "zinc"}>{b.name} ×{b.count}</Badge>)}</div>
          )}
        </div>
      ))}
    </div>
  );
}

function SourceAttempts({ attempts = [], compact }) {
  if (!attempts.length) return null;
  const tone = (r) => r === "ok" ? "green" : r === "no key" ? "zinc" : "red";
  return (
    <ul className={"space-y-0.5 " + (compact ? "text-[11px]" : "text-xs")} data-testid="source-attempts">
      {attempts.map((a, i) => <li key={i} className="flex flex-wrap items-center gap-1.5"><Badge tone={tone(a.reason)}>{a.reason}</Badge><span className="font-medium text-zinc-200">{a.source}</span><span className="text-zinc-400">{a.detail}</span></li>)}
    </ul>
  );
}

function KeywordCard({ r, open, onToggle, brand }) {
  const s = r.strategy;
  return (
    <div className="rounded-2xl border border-zinc-800 bg-zinc-900/60" data-testid="keyword-card">
      <button type="button" onClick={onToggle} aria-expanded={open} className={"flex w-full flex-wrap items-center gap-2 px-5 py-4 text-left " + focusRing}>
        <ChevronDown className={"h-4 w-4 shrink-0 text-zinc-500 transition " + (open ? "rotate-180" : "")} aria-hidden="true" />
        <span className="font-medium text-zinc-100">{r.keyword}</span>
        <Badge tone={TIER_TONE[r.tier]}>{r.tier}</Badge>
        <Badge>{s.intent}</Badge>
        <Badge tone="indigo">{s.pageType}</Badge>
        <Badge tone={PRI_TONE[s.priority]}>{s.priority} priority</Badge>
        <span className="ml-auto text-xs text-zinc-500">{r.top.length} results · {r.serp.label}{s.mode === "grok" ? " · Grok strategy" : ""}</span>
      </button>
      {open && (
        <div className="grid gap-4 border-t border-zinc-800 p-5 lg:grid-cols-2">
          <section aria-label="Strategy" className="lg:col-span-2 rounded-xl bg-indigo-500/5 p-4 ring-1 ring-indigo-500/20">
            <p className="text-xs font-semibold uppercase tracking-wider text-indigo-300">4 · Strategy</p>
            <p className="mt-2 text-lg font-semibold text-zinc-50">{s.title}</p>
            <p className="font-mono text-xs text-zinc-500">{s.slug}</p>
            <p className="mt-2 text-sm text-zinc-300"><strong className="text-zinc-100">{s.pageType}.</strong> {s.why}</p>
            <p className="mt-1 text-xs text-zinc-500">Intent: {s.intent} ({s.intentBasis}) · Competition: {s.difficulty} · Priority {s.priority}: {s.priorityWhy}</p>
            <div className="mt-3 grid gap-4 md:grid-cols-2">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500">Recommended H2 outline</p>
                <ol className="mt-1 space-y-1.5 text-sm">{s.outline.map((o, i) => <li key={i} className="text-zinc-200"><span className="text-zinc-500 tabular-nums">{i + 1}.</span> {o.h2}<p className="pl-4 text-[11px] text-zinc-500">{o.basis}{o.urls?.length ? " · " : ""}{(o.urls || []).slice(0, 2).map((u, j) => <A key={j} href={u} className="mr-2">{short(u)}</A>)}</p></li>)}</ol>
              </div>
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500">Content gap vs who ranks and gets cited</p>
                <ul className="mt-1 space-y-1.5 text-sm text-zinc-300">{s.gap.map((g, i) => <li key={i} className="flex gap-2"><AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-400" aria-hidden="true" /><span><span className="text-[10px] uppercase text-zinc-500">{g.kind} · </span>{g.text}</span></li>)}</ul>
                {r.refMatches?.length > 0 && <p className="mt-2 text-xs text-zinc-400">Existing reference pages: {r.refMatches.map((m, i) => <A key={i} href={m.url} className="mr-2">{short(m.url)}</A>)}</p>}
              </div>
            </div>
          </section>
          <section aria-label="AI answers">
            <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-emerald-300">1 · AI search engine outputs</p>
            <AiPanel ai={r.ai} brand={brand} />
          </section>
          <section aria-label="Rankings">
            <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-sky-300">2 · Who ranks ({r.serp.label})</p>
            {r.top.length > 0 && r.serp.attempts?.some((a) => a.reason !== "ok") && <div className="mb-2"><p className="text-[11px] text-zinc-500">Sources tried before {r.serp.label}:</p><SourceAttempts attempts={r.serp.attempts.filter((a) => a.reason !== "ok")} compact /></div>}
            {r.top.length ? (
              <div className="overflow-x-auto rounded-xl ring-1 ring-zinc-800">
                <table className="w-full text-left text-xs">
                  <thead className="bg-zinc-950 text-zinc-500"><tr><th className="px-2 py-1.5">#</th><th className="px-2 py-1.5">Page</th><th className="px-2 py-1.5">Type</th></tr></thead>
                  <tbody>{r.top.map((x) => (
                    <tr key={x.url} className={"border-t border-zinc-800 " + (x.isRef ? "bg-emerald-500/10" : "")}>
                      <td className="px-2 py-1.5 tabular-nums text-zinc-400">{x.pos}</td>
                      <td className="px-2 py-1.5"><A href={x.url}>{x.title || short(x.url)}</A><p className="text-[11px] text-zinc-500">{x.domain}{x.read ? " · " + x.words.toLocaleString() + " words · " + x.h2Count + " H2s" : ""}</p></td>
                      <td className="px-2 py-1.5"><Badge tone={TYPE_TONE(x.type)} title={x.typeWhy}>{x.type}</Badge></td>
                    </tr>))}</tbody>
                </table>
              </div>
            ) : (
              <div className="rounded-xl bg-rose-500/5 p-3 ring-1 ring-rose-500/30" data-testid="rankings-error">
                <p className="flex items-center gap-1.5 text-sm font-semibold text-rose-200"><XCircle className="h-4 w-4" aria-hidden="true" /> Rankings could not be fetched for "{r.keyword}"</p>
                <div className="mt-2"><SourceAttempts attempts={r.serp.attempts || []} /></div>
                {!(r.serp.attempts || []).length && <p className="text-xs text-zinc-400">No search source returned results, and no source details were recorded.</p>}
                {(r.serp.attempts || []).some((a) => a.reason === "no key" && /Serper/.test(a.source)) && <p className="mt-2 text-xs text-zinc-400">Fix: set <code className="font-mono">SERPER_API_KEY</code> (Google results + People Also Ask) on the server.</p>}
              </div>
            )}
            {r.serp.answerBox && <p className="mt-2 text-xs text-zinc-400">Answer box: {r.serp.answerBox.snippet} {r.serp.answerBox.url && <A href={r.serp.answerBox.url}>source</A>}</p>}
          </section>
          <section aria-label="Questions" className="lg:col-span-2">
            <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-fuchsia-300">3 · Related prompts and questions people ask</p>
            <div className="grid gap-3 md:grid-cols-3">
              <div className="rounded-xl bg-zinc-950 p-3 ring-1 ring-zinc-800"><p className="text-[11px] font-semibold text-zinc-400">People Also Ask {r.paa.length ? "" : "(needs Serper key)"}</p><ul className="mt-1 space-y-1 text-sm text-zinc-300">{r.paa.length ? r.paa.map((p, i) => <li key={i}>{p.question}{p.url && <> · <A href={p.url}>src</A></>}</li>) : <li className="text-xs text-zinc-500">Not available from the free sources.</li>}</ul></div>
              <div className="rounded-xl bg-zinc-950 p-3 ring-1 ring-zinc-800"><p className="text-[11px] font-semibold text-zinc-400">Questions (Google/Bing autocomplete)</p><ul className="mt-1 space-y-1 text-sm text-zinc-300">{r.questions.slice(0, 12).map((q, i) => <li key={i}>{q.text} <span className="text-[10px] text-zinc-500">{q.engines.join("+")}</span></li>)}{!r.questions.length && <li className="text-xs text-zinc-500">None returned.</li>}</ul></div>
              <div className="rounded-xl bg-zinc-950 p-3 ring-1 ring-zinc-800"><p className="text-[11px] font-semibold text-zinc-400">Prompt expansions{r.serp.related?.length ? " + related searches" : ""}</p><ul className="mt-1 space-y-1 text-sm text-zinc-300">{[...r.expansions.slice(0, 12).map((q) => q.text), ...(r.serp.related || []).slice(0, 6)].map((q, i) => <li key={i}>{q}</li>)}{!r.expansions.length && <li className="text-xs text-zinc-500">None returned.</li>}</ul></div>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}

function ClusterMap({ plan }) {
  return (
    <div className="space-y-5">
      {plan.clusters.map((c) => (
        <div key={c.pillar} className={card} data-testid="cluster">
          <div className="mx-auto max-w-xl rounded-xl bg-indigo-500/15 p-4 text-center ring-1 ring-indigo-500/40">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-indigo-300">Pillar · {c.pillarType}</p>
            <p className="mt-1 font-semibold text-zinc-50">{c.pillarTitle}</p>
            <p className="font-mono text-[11px] text-zinc-400">{c.pillarSlug} · <span className="text-zinc-300">"{c.pillar}"</span></p>
            <div className="mt-1"><Badge tone={PRI_TONE[c.priority]}>{c.priority}</Badge></div>
          </div>
          {c.members.length > 0 && <div className="mx-auto h-5 w-px bg-zinc-700" aria-hidden="true" />}
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {c.members.map((m) => (
              <div key={m.keyword} className="rounded-xl bg-zinc-950 p-3 ring-1 ring-zinc-800">
                <div className="flex flex-wrap gap-1"><Badge tone={TIER_TONE[m.tier]}>{m.tier}</Badge><Badge tone="indigo">{m.pageType}</Badge><Badge tone={PRI_TONE[m.priority]}>{m.priority}</Badge></div>
                <p className="mt-1.5 text-sm font-medium text-zinc-100">{m.title}</p>
                <p className="font-mono text-[11px] text-zinc-500">{m.slug}</p>
                <p className="mt-1 text-[11px] text-zinc-500"><Link2 className="mr-1 inline h-3 w-3" aria-hidden="true" />links up to the pillar with anchor "{c.pillar}" · {m.basis}</p>
              </div>
            ))}
          </div>
        </div>
      ))}
      <div className={card}>
        <p className="text-sm font-semibold text-zinc-100">Internal links ({plan.links.length})</p>
        <div className="mt-2 max-h-80 overflow-auto rounded-xl ring-1 ring-zinc-800">
          <table className="w-full text-left text-xs"><thead className="sticky top-0 bg-zinc-950 text-zinc-500"><tr><th className="px-2 py-1.5">From</th><th className="px-2 py-1.5">To</th><th className="px-2 py-1.5">Anchor</th><th className="px-2 py-1.5">Kind</th></tr></thead>
            <tbody>{plan.links.map((l, i) => <tr key={i} className="border-t border-zinc-800"><td className="px-2 py-1 font-mono text-zinc-300">{l.from}</td><td className="px-2 py-1 font-mono text-zinc-300">{l.to}</td><td className="px-2 py-1 text-zinc-300">{l.anchor}</td><td className="px-2 py-1 text-zinc-500">{l.kind}</td></tr>)}</tbody></table>
        </div>
      </div>
    </div>
  );
}

function ExportBar({ data }) {
  const [busy, setBusy] = useState(false);
  const b = "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium ring-1 transition " + focusRing;
  return (
    <div className="flex flex-wrap items-center gap-2" aria-label="Export">
      <button type="button" disabled={busy} data-testid="topical-xlsx" onClick={async () => { setBusy(true); try { await exportTopicalXLSX(data); } finally { setBusy(false); } }} className={b + " bg-emerald-500/15 text-emerald-200 ring-emerald-500/30 hover:bg-emerald-500/25"}><FileSpreadsheet className="h-3.5 w-3.5" aria-hidden="true" />{busy ? "Preparing…" : "Download XLSX"}</button>
      <button type="button" data-testid="topical-csv" onClick={() => exportTopicalCSV(data, "Page Plan")} className={b + " bg-zinc-800 text-zinc-200 ring-zinc-700 hover:bg-zinc-700"}><FileText className="h-3.5 w-3.5" aria-hidden="true" />Page plan CSV</button>
      <button type="button" onClick={() => exportTopicalCSV(data, "Rankings")} className={b + " bg-zinc-800 text-zinc-200 ring-zinc-700 hover:bg-zinc-700"}><FileText className="h-3.5 w-3.5" aria-hidden="true" />Rankings CSV</button>
      <button type="button" data-testid="topical-json" onClick={() => exportTopicalJSON(data)} className={b + " bg-zinc-800 text-zinc-200 ring-zinc-700 hover:bg-zinc-700"}><FileJson className="h-3.5 w-3.5" aria-hidden="true" />JSON</button>
    </div>
  );
}

export default function TopicalAuthority() {
  const params = useMemo(() => new URLSearchParams(window.location.search), []);
  const [ref, setRef] = useState(params.get("ref") ?? DEFAULTS.ref);
  const [primary, setPrimary] = useState(params.get("primary") ?? DEFAULTS.primary);
  const [secondary, setSecondary] = useState(params.get("secondary") ?? DEFAULTS.secondary);
  const [tertiary, setTertiary] = useState(params.get("tertiary") ?? DEFAULTS.tertiary);
  const [nResults, setNResults] = useState(Number(params.get("results")) || 20);
  const [nRead, setNRead] = useState(Number(params.get("read") ?? 6));
  const [conc, setConc] = useState(Number(params.get("concurrency")) || 2);
  const [config, setConfig] = useState(null);
  const [running, setRunning] = useState(false);
  const [logs, setLogs] = useState([{ t: ts(), text: "Ready. Enter keywords or prompts by tier, then press Analyse.", kind: "muted" }]);
  const [steps, setSteps] = useState(STEPS.map(() => "pending"));
  const [progress, setProgress] = useState({ done: 0, total: 0 });
  const [results, setResults] = useState([]);
  const [done, setDone] = useState(null);
  const [refInfo, setRefInfo] = useState(null);
  const [error, setError] = useState(null);
  const [tab, setTab] = useState("gist");
  const [open, setOpen] = useState(null);
  const es = useRef(null); const logRef = useRef(null);
  useEffect(() => { fetch("/api/topical/config").then((r) => r.json()).then(setConfig).catch(() => {}); }, []);
  useEffect(() => { if (logRef.current) logRef.current.scrollTop = logRef.current.scrollHeight; }, [logs]);
  useEffect(() => { if (params.get("autorun") === "1") run(); return () => es.current?.close(); }, []); // eslint-disable-line
  const addLog = (text, kind = "info") => setLogs((l) => [...l.slice(-400), { t: ts(), text, kind }]);
  const finish = () => { es.current?.close(); es.current = null; setRunning(false); };
  function run() {
    if (running) return;
    setError(null); setResults([]); setDone(null); setRefInfo(null); setOpen(null); setSteps(STEPS.map(() => "pending")); setProgress({ done: 0, total: 0 }); setTab("gist");
    setLogs([{ t: ts(), text: "Connecting…", kind: "muted" }]); setRunning(true);
    const q = new URLSearchParams({ ref, primary, secondary, tertiary, results: String(nResults), read: String(nRead), concurrency: String(conc) });
    const s = new EventSource("/api/topical?" + q); es.current = s;
    s.addEventListener("log", (e) => { const d = JSON.parse(e.data); addLog(d.text, d.kind); });
    s.addEventListener("step", (e) => { const d = JSON.parse(e.data); setSteps((st) => st.map((x, i) => (i === d.id - 1 ? d.state : x))); });
    s.addEventListener("ref", (e) => setRefInfo(JSON.parse(e.data)));
    s.addEventListener("progress", (e) => setProgress(JSON.parse(e.data)));
    s.addEventListener("keyword", (e) => { const d = JSON.parse(e.data); setResults((r) => [...r, d]); });
    s.addEventListener("done", (e) => { const d = JSON.parse(e.data); setDone(d); setResults((r) => { const o = new Map(d.keywords.map((k, i) => [k.keyword, i])); return [...r].sort((a, b) => o.get(a.keyword) - o.get(b.keyword)); }); addLog("Done in " + Math.round(d.ms / 1000) + "s. Open the tabs below for the gist, keywords, cluster map and sources.", "muted"); finish(); });
    s.addEventListener("fail", (e) => { const d = JSON.parse(e.data); setError(d); addLog("✗ " + d.message, "error"); finish(); });
    s.onerror = () => { if (es.current) { setError({ code: "NETWORK", message: "Connection lost. The server may be waking up (free plan); try again in a minute." }); addLog("✗ Connection lost", "error"); finish(); } };
  }
  const cancel = () => { finish(); addLog("Cancelled.", "warn"); };
  const plan = done?.plan; const brand = refInfo?.brand || done?.ref?.brand;
  const data = useMemo(() => done ? { at: done.at, ref: done.ref, plan: done.plan, engines: done.engines, results } : null, [done, results]);
  const aiConnected = (config?.ai || []).filter((e) => e.connected);
  const total = progress.total || 0; const pct = total ? Math.round((progress.done / total) * 100) : running ? 3 : done ? 100 : 0;
  const domainsChart = (plan?.domains || []).slice(0, 10).map((d) => ({ name: d.domain, keywords: d.keywords, avg: d.avgPos }));
  const typeChart = Object.entries(plan?.typeMix || {}).sort((a, b) => b[1] - a[1]).map(([name, v]) => ({ name, v }));
  const TABS = [{ id: "gist", label: "Gist & plan", Icon: Sparkles }, { id: "keywords", label: "Keywords", Icon: Target, badge: results.length || null }, { id: "clusters", label: "Cluster map", Icon: ListTree, badge: plan?.clusters?.length || null }, { id: "sources", label: "Domains & citations", Icon: Globe }];

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100 antialiased">
      <header className="sticky top-0 z-10 border-b border-zinc-800/80 bg-zinc-950/80 backdrop-blur">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <span className="grid h-9 w-9 place-items-center rounded-xl bg-gradient-to-br from-indigo-500 to-violet-600 shadow-lg shadow-indigo-900/40"><Compass className="h-5 w-5 text-white" aria-hidden="true" /></span>
            <div><p className="text-sm font-semibold leading-tight">Topical Authority Planner</p><p className="text-[11px] text-zinc-500">AI answers · rankings · questions · page strategy</p></div>
          </div>
          <ModeSwitch active="topical" />
        </div>
      </header>
      <main className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">What do AI engines and search results show for your topics?</h1>
          <p className="mt-1 text-sm text-zinc-400">Enter keywords or prompts by tier. For each one you get the AI answers and the URLs and brands they cite, who ranks and with what page type, the questions people ask, and the page that should win, with an outline and a cluster map. Web only.</p>
        </div>

        <section className={card} aria-label="Input">
          <form onSubmit={(e) => { e.preventDefault(); run(); }} noValidate>
            <div className="grid gap-4 md:grid-cols-3">
              <KeywordBox id="primary" label="Primary keywords (pillars)" hint={"procure to pay SAP"} value={primary} onChange={setPrimary} tone="indigo" />
              <KeywordBox id="secondary" label="Secondary keywords" hint={"SAP Ariba alternatives\ninvoice automation SAP"} value={secondary} onChange={setSecondary} tone="sky" />
              <KeywordBox id="tertiary" label="Tertiary keywords / prompts" hint={"what is three way matching"} value={tertiary} onChange={setTertiary} tone="zinc" />
            </div>
            <div className="mt-4 grid gap-3 md:grid-cols-[1fr_auto_auto_auto_auto] md:items-end">
              <div><label htmlFor="ref" className="text-xs text-zinc-400">Reference site (used only to check existing coverage and flag presence)</label>
                <input id="ref" value={ref} onChange={(e) => setRef(e.target.value)} placeholder="fendra.com" className="mt-1 w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 font-mono text-sm text-zinc-100 focus:outline-none focus:ring-2 focus:ring-indigo-400" /></div>
              <div><label htmlFor="nres" className="text-xs text-zinc-400">Results / keyword</label><select id="nres" value={nResults} onChange={(e) => setNResults(Number(e.target.value))} className="mt-1 block rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm">{[10, 20].map((n) => <option key={n}>{n}</option>)}</select></div>
              <div><label htmlFor="nread" className="text-xs text-zinc-400">Pages read / keyword</label><select id="nread" value={nRead} onChange={(e) => setNRead(Number(e.target.value))} className="mt-1 block rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm">{[3, 4, 6, 8, 10].map((n) => <option key={n}>{n}</option>)}</select></div>
              <div><label htmlFor="conc" className="text-xs text-zinc-400">Parallel</label><select id="conc" value={conc} onChange={(e) => setConc(Number(e.target.value))} className="mt-1 block rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm">{[1, 2, 3].map((n) => <option key={n}>{n}</option>)}</select></div>
              {running ? <button type="button" onClick={cancel} className={"inline-flex items-center justify-center gap-2 rounded-xl bg-zinc-800 px-5 py-2.5 text-sm font-semibold ring-1 ring-zinc-700 hover:bg-zinc-700 " + focusRing}><Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />Cancel<Square className="h-3.5 w-3.5" aria-hidden="true" /></button>
                : <button type="submit" data-testid="run-topical" className={"inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-500 px-5 py-2.5 text-sm font-semibold text-white hover:bg-indigo-400 " + focusRing}><Play className="h-4 w-4" aria-hidden="true" />Analyse</button>}
            </div>
          </form>
          <div className="mt-3 flex flex-wrap items-center gap-2 text-[11px]">
            <span className="text-zinc-500">AI engines:</span>
            {(config?.ai || []).map((e) => <Badge key={e.id} tone={e.connected ? "green" : "zinc"} title={e.connected ? e.model : "Set " + e.env + " on the server to enable"}>{e.connected ? <CheckCircle2 className="h-3 w-3" /> : <KeyRound className="h-3 w-3" />}{e.label.split(" (")[0].split(" with")[0]}{e.connected ? "" : " · not connected"}</Badge>)}
            <span className="ml-2 text-zinc-500">SERP:</span>{(config?.serp?.order || []).map((s, i) => <Badge key={i} tone={i === 0 && /Serper|Brave/.test(s) ? "green" : "zinc"}>{s}</Badge>)}
            <span className="ml-2 text-zinc-500">Strategy:</span><Badge tone={config?.strategy === "grok" ? "green" : "zinc"}>{config?.strategy === "grok" ? "Grok (grounded)" : "rules over observed results"}</Badge>
            <span className="ml-2 text-zinc-500">Max {config?.limits?.maxKeywords || 20} keywords per run</span>
          </div>
          {!aiConnected.length && config && <p className="mt-2 text-xs text-amber-300/80">AI engine: not connected (fallback). Without an AI key, the AI panel shows an extractive summary of the top-ranking pages, labelled as such, not a real AI answer.</p>}
          {error && <div role="alert" className="mt-3 flex items-start gap-2 rounded-xl bg-rose-500/10 p-3 text-sm text-rose-200 ring-1 ring-rose-500/30"><XCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" /><span>{error.message}</span></div>}
        </section>

        {(running || results.length > 0 || done) && (
          <section className="grid gap-4 lg:grid-cols-[1fr_2fr]" aria-label="Progress">
            <div className={card}>
              <p className="text-sm font-semibold">Progress</p>
              <div className="mt-3 h-2 rounded-full bg-zinc-800" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}><div className="h-2 rounded-full bg-indigo-500 transition-all" style={{ width: pct + "%" }} /></div>
              <p className="mt-1 text-right text-xs tabular-nums text-zinc-500">{progress.done}/{total || "–"} keywords</p>
              <ol className="mt-3 space-y-2 text-sm">{STEPS.map((s, i) => <li key={s.id} className="flex items-center gap-2">{steps[i] === "done" ? <CheckCircle2 className="h-4 w-4 text-emerald-400" /> : steps[i] === "active" ? <Loader2 className="h-4 w-4 animate-spin text-indigo-300" /> : <span className="h-4 w-4 rounded-full border border-zinc-700" />}<span className={steps[i] === "pending" ? "text-zinc-500" : "text-zinc-200"}>{s.label}</span></li>)}</ol>
              {refInfo?.host && <p className="mt-3 text-xs text-zinc-400"><Building2 className="mr-1 inline h-3 w-3" />{refInfo.host}: {refInfo.title || (refInfo.urlCount ? "homepage blocked by a bot check" : "homepage unreachable")} · {refInfo.urlCount} URLs checked{refInfo.sitemapSource && refInfo.sitemapSource !== "live sitemap" ? " (" + refInfo.sitemapSource + ")" : ""}</p>}
            </div>
            <div className={card + " min-w-0"}>
              <p className="flex items-center gap-2 text-sm font-semibold"><Terminal className="h-4 w-4 text-zinc-400" />Pipeline log</p>
              <div ref={logRef} role="log" aria-live="polite" className="mt-3 h-56 overflow-auto rounded-xl bg-black/60 p-3 font-mono text-[11px] leading-relaxed">
                {logs.map((l, i) => <p key={i} className={l.kind === "error" ? "text-rose-300" : l.kind === "warn" ? "text-amber-300" : l.kind === "muted" ? "text-zinc-500" : "text-zinc-200"}><span className="text-zinc-600">{l.t}</span> {l.text}</p>)}
              </div>
            </div>
          </section>
        )}

        {(results.length > 0 || done) && (
          <>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <nav aria-label="Results" className="flex flex-wrap rounded-xl bg-zinc-900 p-1 ring-1 ring-zinc-800">
                {TABS.map(({ id, label, Icon, badge }) => <button key={id} type="button" onClick={() => setTab(id)} aria-current={tab === id ? "page" : undefined} className={"inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm transition " + focusRing + " " + (tab === id ? "bg-indigo-500 text-white shadow" : "text-zinc-400 hover:text-zinc-100")}><Icon className="h-4 w-4" aria-hidden="true" />{label}{badge && <span className="rounded-full bg-white/15 px-1.5 text-[10px] tabular-nums">{badge}</span>}</button>)}
              </nav>
              {data && <ExportBar data={data} />}
            </div>

            {results.some((r) => !r.top.length) && (() => {
              const bad = results.filter((r) => !r.top.length);
              const agg = new Map();
              bad.forEach((r) => (r.serp.attempts || []).forEach((a) => { const k = a.source + "|" + a.reason; const e = agg.get(k) || { source: a.source, reason: a.reason, detail: a.detail, n: 0 }; e.n++; agg.set(k, e); }));
              const rows = [...agg.values()].map((a) => ({ ...a, detail: a.detail + " (" + a.n + " keyword" + (a.n === 1 ? "" : "s") + ")" }));
              return (
              <div role="alert" className="flex items-start gap-2 rounded-xl bg-rose-500/10 p-3 text-sm text-rose-100 ring-1 ring-rose-500/30" data-testid="serp-warning">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-300" aria-hidden="true" />
                <div className="min-w-0 flex-1">
                  <p><strong className="font-semibold">Rankings could not be fetched for {bad.length} of {results.length} keywords:</strong> {bad.map((r) => '"' + r.keyword + '"').join(", ")}.</p>
                  <div className="mt-2"><SourceAttempts attempts={rows} /></div>
                  <p className="mt-2 text-xs text-rose-200/80">Strategy for those keywords uses only the keyword wording and autocomplete questions. Nothing is shown as a ranking unless a source returned on-topic results.</p>
                </div>
              </div>
              );
            })()}
            {tab === "gist" && (plan ? (
              <div className="space-y-5" data-testid="gist">
                <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  <Metric icon={Target} label="Keywords analysed" value={results.length} hint={["primary", "secondary", "tertiary"].map((t) => results.filter((r) => r.tier === t).length + " " + t).join(" · ")} accent="bg-indigo-500/15 text-indigo-300" />
                  <Metric icon={Globe} label="Ranking domains" value={plan.domains.length} hint={"Top: " + (plan.domains[0]?.domain || "–")} accent="bg-sky-500/15 text-sky-300" />
                  <Metric icon={Building2} label={(brand || "Reference") + " visibility"} value={plan.visibility.serpMeasured ? plan.visibility.serp + "/" + plan.visibility.serpMeasured : "Not measured"} hint={plan.visibility.serpMeasured ? "keywords where " + (brand || "the reference site") + " ranks in the top results" + (plan.visibility.serpMeasured < plan.visibility.total ? " · " + (plan.visibility.total - plan.visibility.serpMeasured) + " keyword(s) without ranking data" : "") + " · " + (plan.visibility.aiMeasured ? "AI mentions/citations " + plan.visibility.ai + "/" + plan.visibility.total : "AI not measured") : "no usable search results came back" + (plan.visibility.aiMeasured ? "" : " · AI not measured")} accent="bg-emerald-500/15 text-emerald-300" />
                  <Metric icon={Bot} label="AI engine" value={plan.visibility.aiMeasured ? "Live" : "Fallback"} hint={plan.visibility.aiMeasured ? aiConnected.map((e) => e.label).join(", ") : "AI engine: not connected (fallback)"} accent="bg-fuchsia-500/15 text-fuchsia-300" />
                </section>
                <section className={card}>
                  <p className="flex items-center gap-2 text-sm font-semibold"><Sparkles className="h-4 w-4 text-indigo-300" />The gist</p>
                  <ul className="mt-2 space-y-1.5 text-sm text-zinc-300">{plan.gist.map((g, i) => <li key={i} className="flex gap-2"><span className="text-indigo-400">•</span><span>{g}</span></li>)}</ul>
                </section>
                <section className="grid gap-4 lg:grid-cols-2">
                  <div className={card}><p className="text-sm font-semibold">Most visible domains (keywords ranked for)</p>
                    <div className="mt-3 h-72"><ResponsiveContainer width="100%" height="100%"><BarChart data={domainsChart} layout="vertical" margin={{ left: 10, right: 10 }}><XAxis type="number" allowDecimals={false} stroke="#71717a" fontSize={11} /><YAxis type="category" dataKey="name" width={150} stroke="#a1a1aa" fontSize={11} /><Tooltip {...tip} /><Bar dataKey="keywords" name="Keywords" radius={[0, 4, 4, 0]}>{domainsChart.map((d, i) => <Cell key={i} fill={brand && d.name.includes((refInfo?.host || "~~")) ? "#34d399" : COLORS[0]} />)}</Bar></BarChart></ResponsiveContainer></div></div>
                  <div className={card}><p className="text-sm font-semibold">What page types fill the top 10</p>
                    <div className="mt-3 h-72"><ResponsiveContainer width="100%" height="100%"><BarChart data={typeChart} layout="vertical" margin={{ left: 10, right: 10 }}><XAxis type="number" allowDecimals={false} stroke="#71717a" fontSize={11} /><YAxis type="category" dataKey="name" width={170} stroke="#a1a1aa" fontSize={11} /><Tooltip {...tip} /><Bar dataKey="v" name="Results" radius={[0, 4, 4, 0]}>{typeChart.map((d, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}</Bar></BarChart></ResponsiveContainer></div></div>
                </section>
                <section className={card}>
                  <p className="flex items-center gap-2 text-sm font-semibold"><Layers className="h-4 w-4 text-indigo-300" />Topical authority plan: pages to build, in priority order</p>
                  <div className="mt-3 overflow-x-auto rounded-xl ring-1 ring-zinc-800">
                    <table className="w-full text-left text-xs" data-testid="page-plan"><thead className="bg-zinc-950 text-zinc-500"><tr>{["Priority", "Cluster / role", "Keyword", "Page type", "Recommended title", "Action"].map((h) => <th key={h} className="px-2 py-1.5">{h}</th>)}</tr></thead>
                      <tbody>{plan.pages.map((p) => <tr key={p.keyword} className="border-t border-zinc-800 align-top"><td className="px-2 py-1.5"><Badge tone={PRI_TONE[p.priority]}>{p.priority}</Badge></td><td className="px-2 py-1.5 text-zinc-400">{p.cluster}<br /><span className="text-zinc-500">{p.role}</span></td><td className="px-2 py-1.5 text-zinc-200">{p.keyword} <Badge tone={TIER_TONE[p.tier]}>{p.tier}</Badge></td><td className="px-2 py-1.5"><Badge tone="indigo">{p.pageType}</Badge></td><td className="px-2 py-1.5 text-zinc-200">{p.title}<p className="font-mono text-[10px] text-zinc-500">{p.slug}</p></td><td className="px-2 py-1.5 text-zinc-400">{p.action}{p.existing && <><br /><A href={p.existing}>{short(p.existing)}</A></>}</td></tr>)}</tbody></table>
                  </div>
                </section>
                <section className="grid gap-4 lg:grid-cols-2">
                  <div className={card}><p className="text-sm font-semibold">{plan.visibility.aiMeasured ? "Brands AI answers name" : "Brands named on top-ranking pages (fallback)"}</p>
                    <div className="mt-2 flex flex-wrap gap-1.5">{plan.brands.slice(0, 30).map((b) => <Badge key={b.name} tone={brand && b.name.toLowerCase() === brand.toLowerCase() ? "green" : "zinc"}>{b.name} · {b.keywords} kw</Badge>)}{!plan.brands.length && <span className="text-xs text-zinc-500">None detected.</span>}</div></div>
                  <div className={card}><p className="text-sm font-semibold">{plan.visibility.aiMeasured ? "Most-cited URLs in AI answers" : "Pages the fallback drew from"}</p>
                    <ul className="mt-2 space-y-1 text-xs">{plan.citations.slice(0, 12).map((c) => <li key={c.url}><A href={c.url}>{c.title || short(c.url)}</A> <span className="text-zinc-500">· {c.keywords.length} kw</span></li>)}{!plan.citations.length && <li className="text-zinc-500">None.</li>}</ul></div>
                </section>
              </div>
            ) : <p className="text-sm text-zinc-400">The gist appears when the run finishes. Keyword results stream into the Keywords tab as they complete.</p>)}

            {tab === "keywords" && <div className="space-y-3">{results.map((r) => <KeywordCard key={r.keyword} r={r} brand={brand} open={open === r.keyword} onToggle={() => setOpen(open === r.keyword ? null : r.keyword)} />)}</div>}
            {tab === "clusters" && (plan ? <ClusterMap plan={plan} /> : <p className="text-sm text-zinc-400">The cluster map appears when the run finishes.</p>)}
            {tab === "sources" && (plan ? (
              <div className="grid gap-4 lg:grid-cols-2">
                <div className={card}><p className="text-sm font-semibold">Ranking domains across all keywords</p>
                  <div className="mt-2 max-h-[32rem] overflow-auto rounded-xl ring-1 ring-zinc-800"><table className="w-full text-left text-xs"><thead className="sticky top-0 bg-zinc-950 text-zinc-500"><tr>{["Domain", "Keywords", "Avg pos", "Top 3", "Main type"].map((h) => <th key={h} className="px-2 py-1.5">{h}</th>)}</tr></thead>
                    <tbody>{plan.domains.map((d) => <tr key={d.domain} className={"border-t border-zinc-800 " + (d.isRef ? "bg-emerald-500/10" : "")}><td className="px-2 py-1 text-zinc-200">{d.domain}</td><td className="px-2 py-1 tabular-nums">{d.keywords}</td><td className="px-2 py-1 tabular-nums">{d.avgPos}</td><td className="px-2 py-1 tabular-nums">{d.top3}</td><td className="px-2 py-1"><Badge tone={TYPE_TONE(d.mainType)}>{d.mainType}</Badge></td></tr>)}</tbody></table></div></div>
                <div className={card}><p className="text-sm font-semibold">{plan.visibility.aiMeasured ? "AI-cited URLs" : "Fallback source URLs"}</p>
                  <div className="mt-2 max-h-[32rem] overflow-auto rounded-xl ring-1 ring-zinc-800"><table className="w-full text-left text-xs"><thead className="sticky top-0 bg-zinc-950 text-zinc-500"><tr>{["URL", "Keywords", "Engine"].map((h) => <th key={h} className="px-2 py-1.5">{h}</th>)}</tr></thead>
                    <tbody>{plan.citations.map((c) => <tr key={c.url} className="border-t border-zinc-800"><td className="px-2 py-1"><A href={c.url}>{c.title || short(c.url)}</A><p className="text-[10px] text-zinc-500">{c.domain}</p></td><td className="px-2 py-1 text-zinc-400">{c.keywords.join(", ")}</td><td className="px-2 py-1 text-zinc-500">{c.engines.join(", ")}</td></tr>)}</tbody></table></div></div>
              </div>
            ) : <p className="text-sm text-zinc-400">Available when the run finishes.</p>)}
          </>
        )}
        <footer className="pb-6 text-[11px] text-zinc-600">Rankings and questions are observed live at run time; free search engines can block automated queries, so each keyword shows its source. Strategy is derived from the observed results; verify product claims before publishing.</footer>
      </main>
    </div>
  );
}
