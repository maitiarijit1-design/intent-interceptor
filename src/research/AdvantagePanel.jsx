import React, { useMemo, useState } from "react";
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Legend, CartesianGrid } from "recharts";
import { Swords, Plus, RefreshCw, TrendingUp, TrendingDown, Info, ShieldCheck, Lock } from "lucide-react";
import { card, tip, ExportBar, Badge, intentTone, SortTable, Ext, shortUrl } from "./shared.jsx";

export default function AdvantagePanel({ research: r, competitors, setCompetitors, onRerun, scanning }) {
  const [domSel, setDomSel] = useState(null);
  const [kwType, setKwType] = useState("all");
  const doms = r?.domains || [];
  const sel = doms.find((d) => d.domain === domSel) || doms[0];
  const kwRows = useMemo(() => (r?.keywords || []).filter((k) => kwType === "all" || k.type === kwType || k.intent === kwType).map((k) => ({ ...k, engines: (k.engines || []).join(", "), covered: (k.coveredBy || []).length, coveredByTxt: (k.coveredBy || []).join(", ") })), [r, kwType]);
  const addComp = (d) => { const list = competitors.split(/[,\s]+/).filter(Boolean); if (!list.includes(d)) setCompetitors([...list, d].slice(0, 5).join(", ")); };

  const compBox = (
    <section className={card} aria-label="Your competitors">
      <h2 className="flex items-center gap-2 text-sm font-semibold"><Swords className="h-4 w-4 text-fuchsia-300" aria-hidden="true" />Your competitors</h2>
      <p className="mt-1 text-xs text-zinc-500">Type up to 5 competitor domains (comma-separated), or pick from those found ranking for your keywords, then re-run the scan.</p>
      <div className="mt-3 flex flex-col gap-2 sm:flex-row">
        <label htmlFor="adv-competitors" className="sr-only">Competitor domains</label>
        <input id="adv-competitors" value={competitors} onChange={(e) => setCompetitors(e.target.value)} placeholder="neon.com, firebase.google.com, planetscale.com"
          className="min-w-0 flex-1 rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 font-mono text-sm text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:ring-2 focus:ring-indigo-400" />
        <button type="button" disabled={scanning} onClick={onRerun} className="inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-500 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-400 disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-300">
          <RefreshCw className={`h-4 w-4 ${scanning ? "animate-spin" : ""}`} aria-hidden="true" />{scanning ? "Scanning…" : "Re-run with these competitors"}
        </button>
      </div>
      {r?.discovery && (
        <div className="mt-3 space-y-2 text-xs">
          {r.discovery.candidates?.length > 0 && <div className="flex flex-wrap items-center gap-1.5"><span className="text-zinc-500">Found from keyword rankings:</span>{r.discovery.candidates.map((c) => (
            <button key={c.domain} type="button" onClick={() => addComp(c.domain)} title={`Ranks for: ${c.keywords.join(", ")}`} className="inline-flex items-center gap-1 rounded-full bg-fuchsia-500/10 px-2 py-0.5 text-fuchsia-200 ring-1 ring-fuchsia-500/30 hover:bg-fuchsia-500/20"><Plus className="h-3 w-3" aria-hidden="true" />{c.domain}<span className="text-fuchsia-400/70">{c.keywords.length} kw</span></button>))}</div>}
          {r.discovery.reference?.length > 0 && <p className="text-zinc-500">Non-commercial reference sites (not used as competitors): {r.discovery.reference.map((x) => x.domain).join(", ")}</p>}
          {r.discovery.aggregators?.length > 0 && <p className="text-zinc-500">Aggregators, media and social set aside: {r.discovery.aggregators.map((x) => `${x.domain} (${x.appearances})`).join(", ")}</p>}
          <p className="text-zinc-600">Discovery queries: {(r.discovery.queries || []).join(" · ")} {r.discovery.userSupplied ? "· competitors from your input" : ""}</p>
        </div>
      )}
    </section>
  );
  if (!r) return <div className="space-y-4">{compBox}<section className={card}><p className="text-sm text-zinc-400">Run a scan to see the competitive advantage dashboard: primary and secondary keyword counts per domain, keyword overlap, observed rankings, landing pages and lead magnets.</p></section></div>;

  const chart = doms.map((d) => ({ name: d.you ? `${d.domain} (you)` : d.domain, Primary: d.primary, Secondary: d.secondary, "Landing pages": d.landing.length, "Lead magnets": d.magnets.length, "Top-10": d.top10, Ranked: d.ranked }));
  const rows = doms.map((d) => ({ ...d, name: d.domain, lp: d.landing.length, lm: d.magnets.length, blog: d.volume.blog, docs: d.volume.docs, cases: d.volume["case study"] }));
  const engine = r.ranks?.engine || "n/a";
  const st = r.suggest?.status || {};

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">Competitive Advantage <span className="text-zinc-500">· {r.site} vs {doms.length - 1} competitor{doms.length === 2 ? "" : "s"}</span></h2>
          <p className="text-xs text-zinc-500">{r.keywords.length} keywords researched ({r.keywords.filter((k) => k.type === "primary").length} primary / {r.keywords.filter((k) => k.type === "secondary").length} secondary) · autocomplete {Object.entries(st).map(([k, v]) => `${k} ${v.state}`).join(", ")} · positions via {engine}</p>
        </div>
        <ExportBar research={r} />
      </div>

      <section className="grid gap-4 lg:grid-cols-2" aria-label="Charts">
        <div className={card}>
          <h3 className="text-sm font-semibold">Primary vs secondary keywords found on each domain</h3>
          <div className="mt-3 h-64"><ResponsiveContainer><BarChart data={chart} margin={{ left: -10 }}><CartesianGrid stroke="#27272a" vertical={false} /><XAxis dataKey="name" stroke="#71717a" fontSize={10} interval={0} angle={-12} textAnchor="end" height={50} /><YAxis stroke="#71717a" fontSize={11} /><Tooltip {...tip} cursor={{ fill: "#27272a55" }} /><Legend wrapperStyle={{ fontSize: 11 }} /><Bar dataKey="Primary" fill="#818cf8" radius={[4, 4, 0, 0]} /><Bar dataKey="Secondary" fill="#f472b6" radius={[4, 4, 0, 0]} /></BarChart></ResponsiveContainer></div>
        </div>
        <div className={card}>
          <h3 className="text-sm font-semibold">Landing pages, lead magnets and top-10 positions</h3>
          <div className="mt-3 h-64"><ResponsiveContainer><BarChart data={chart} margin={{ left: -10 }}><CartesianGrid stroke="#27272a" vertical={false} /><XAxis dataKey="name" stroke="#71717a" fontSize={10} interval={0} angle={-12} textAnchor="end" height={50} /><YAxis stroke="#71717a" fontSize={11} /><Tooltip {...tip} cursor={{ fill: "#27272a55" }} /><Legend wrapperStyle={{ fontSize: 11 }} /><Bar dataKey="Landing pages" fill="#38bdf8" radius={[4, 4, 0, 0]} /><Bar dataKey="Lead magnets" fill="#34d399" radius={[4, 4, 0, 0]} /><Bar dataKey="Top-10" fill="#fbbf24" radius={[4, 4, 0, 0]} /></BarChart></ResponsiveContainer></div>
          <p className="text-[11px] text-zinc-500">Landing pages and lead magnets come from sitemap URL patterns, homepage CTAs and form checks (capped at 60 each).</p>
        </div>
      </section>

      <section className="grid gap-4 md:grid-cols-2" aria-label="Summary">
        <div className={`${card} border-emerald-500/30`}>
          <h3 className="flex items-center gap-2 text-sm font-semibold text-emerald-300"><TrendingUp className="h-4 w-4" aria-hidden="true" />Your advantages</h3>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-zinc-200">{(r.compare?.advantages || []).map((a, i) => <li key={i}>{a}</li>)}{!r.compare?.advantages?.length && <li className="text-zinc-500">None detected in this scan.</li>}</ul>
        </div>
        <div className={`${card} border-rose-500/30`}>
          <h3 className="flex items-center gap-2 text-sm font-semibold text-rose-300"><TrendingDown className="h-4 w-4" aria-hidden="true" />Your weaknesses</h3>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-zinc-200">{(r.compare?.weaknesses || []).map((a, i) => <li key={i}>{a}</li>)}{!r.compare?.weaknesses?.length && <li className="text-zinc-500">None detected in this scan.</li>}</ul>
        </div>
      </section>

      <section className={card} aria-label="Domain comparison table">
        <h3 className="text-sm font-semibold">Domain comparison</h3>
        <div className="mt-3"><SortTable rows={rows} initial={{ key: "primary", dir: "desc" }} cols={[
          { key: "name", label: "Domain", render: (d) => <span className="font-medium">{d.domain}{d.you && <Badge tone="indigo">you</Badge>}</span> },
          { key: "primary", label: "Primary kw", num: true }, { key: "secondary", label: "Secondary kw", num: true },
          { key: "shared", label: "Shared w/ you", num: true, render: (d) => d.you ? "–" : d.shared }, { key: "unique", label: "Unique kw", num: true },
          { key: "top10", label: "Top-10", num: true }, { key: "avgPos", label: "Avg pos", num: true },
          { key: "lp", label: "Landing", num: true }, { key: "lm", label: "Lead magnets", num: true }, { key: "gatedCount", label: "Gated", num: true },
          { key: "blog", label: "Blog URLs", num: true }, { key: "docs", label: "Docs URLs", num: true }, { key: "sitemapUrls", label: "Sitemap URLs", num: true },
        ]} /></div>
      </section>

      {compBox}

      <section className="grid gap-4 lg:grid-cols-2">
        <div className={card}>
          <h3 className="text-sm font-semibold">Keyword gaps <span className="text-zinc-500">· competitors cover, you don't</span></h3>
          <div className="mt-3"><SortTable dense rows={(r.compare?.gapKeywords || []).map((k) => ({ ...k, by: k.coveredBy.join(", ") }))} initial={{ key: "demand", dir: "desc" }} cols={[
            { key: "keyword", label: "Keyword" }, { key: "type", label: "Type" }, { key: "intent", label: "Intent", render: (k) => <Badge tone={intentTone(k.intent)}>{k.intent}</Badge> }, { key: "demand", label: "Est. demand", num: true }, { key: "by", label: "Covered by" },
          ]} /></div>
        </div>
        <div className={card}>
          <h3 className="text-sm font-semibold">Observed rankings <span className="text-zinc-500">· {engine}, top 20, best effort</span></h3>
          <div className="mt-3 max-h-[28rem] overflow-auto rounded-xl border border-zinc-800"><table className="w-full text-xs"><thead className="sticky top-0 bg-zinc-900"><tr><th className="px-2 py-2 text-left text-zinc-400">Keyword</th>{(r.ranks?.domains || []).map((d) => <th key={d} className="px-2 py-2 text-right text-zinc-400">{d.replace(/\.(com|io|dev|org|tech|app)$/, "")}</th>)}</tr></thead>
            <tbody>{(r.ranks?.rows || []).map((x) => <tr key={x.keyword} className="border-t border-zinc-800/80"><td className="px-2 py-1 text-zinc-200">{x.keyword}{x.engine === "unavailable" && <span className="text-zinc-500"> (blocked)</span>}</td>{(r.ranks?.domains || []).map((d) => { const p = x.positions?.[d]; return <td key={d} className="px-2 py-1 text-right font-mono">{p ? <a href={x.urls?.[d]} target="_blank" rel="noreferrer" className={p <= 3 ? "text-emerald-300" : p <= 10 ? "text-amber-300" : "text-zinc-300"}>{p}</a> : <span className="text-zinc-700">–</span>}</td>; })}</tr>)}</tbody></table></div>
          <p className="mt-2 flex items-start gap-1.5 text-[11px] text-zinc-500"><Info className="mt-0.5 h-3 w-3 shrink-0" aria-hidden="true" />Positions come from free search pages, which often block servers. Rows marked "blocked" had no data. A free Brave Search API key makes this reliable.</p>
        </div>
      </section>

      <section className={card} aria-label="Landing pages and lead magnets">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold">Landing pages & lead magnets</h3>
          <div className="flex flex-wrap gap-1" role="tablist">{doms.map((d) => <button key={d.domain} role="tab" aria-selected={sel?.domain === d.domain} type="button" onClick={() => setDomSel(d.domain)} className={`rounded-lg px-2.5 py-1 text-xs ${sel?.domain === d.domain ? "bg-indigo-500 text-white" : "bg-zinc-800 text-zinc-300 hover:bg-zinc-700"}`}>{d.domain}</button>)}</div>
        </div>
        {sel && <div className="mt-3 grid gap-4 md:grid-cols-2">
          <div>
            <p className="text-xs text-zinc-400">Landing pages · {sel.landing.length} <span className="text-zinc-600">({sel.landingTypes.join(", ") || "none"})</span></p>
            <ul className="mt-2 max-h-72 space-y-1 overflow-auto text-xs">{sel.landing.map((l) => <li key={l.url} className="flex items-center gap-2"><Badge tone="sky">{l.type}</Badge><Ext href={l.url}>{shortUrl(l.url)}</Ext></li>)}{!sel.landing.length && <li className="text-zinc-500">None detected.</li>}</ul>
          </div>
          <div>
            <p className="text-xs text-zinc-400">Lead magnets · {sel.magnets.length} <span className="text-zinc-600">({sel.magnetTypes.join(", ") || "none"}) · {sel.gatedCount} gated of {sel.magnets.filter((m) => m.gated != null).length} checked</span></p>
            <ul className="mt-2 max-h-72 space-y-1 overflow-auto text-xs">{sel.magnets.map((m) => <li key={m.url} className="flex items-center gap-2"><Badge tone="green">{m.type}</Badge>{m.gated && <Lock className="h-3 w-3 text-amber-300" aria-label="gated by a form" />}<Ext href={m.url}>{shortUrl(m.url)}</Ext>{m.via !== "url pattern" && <span className="text-zinc-500">{m.via}</span>}</li>)}{!sel.magnets.length && <li className="text-zinc-500">None detected.</li>}</ul>
          </div>
          <div className="md:col-span-2 text-xs text-zinc-500"><ShieldCheck className="mr-1 inline h-3 w-3" aria-hidden="true" />Homepage CTAs: {sel.ctas?.length ? sel.ctas.join(" · ") : "none found"} · forms on homepage: {sel.forms?.count ?? 0} ({sel.forms?.email ?? 0} with an email field){sel.forms?.embeds ? " · marketing form embed detected" : ""}</div>
        </div>}
      </section>

      <section className={card} aria-label="All keywords">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold">All keywords <span className="text-zinc-500">· demand is an estimate from autocomplete signals, not search volume</span></h3>
          <div className="flex flex-wrap gap-1">{["all", "primary", "secondary", "informational", "commercial", "transactional", "navigational"].map((t) => <button key={t} type="button" onClick={() => setKwType(t)} className={`rounded-lg px-2.5 py-1 text-xs capitalize ${kwType === t ? "bg-indigo-500 text-white" : "bg-zinc-800 text-zinc-300 hover:bg-zinc-700"}`}>{t}</button>)}</div>
        </div>
        <div className="mt-3"><SortTable dense filter max={400} rows={kwRows} initial={{ key: "demand", dir: "desc" }} cols={[
          { key: "keyword", label: "Keyword" }, { key: "type", label: "Type", render: (k) => <Badge tone={k.type === "primary" ? "indigo" : "zinc"}>{k.type}</Badge> }, { key: "intent", label: "Intent", render: (k) => <Badge tone={intentTone(k.intent)}>{k.intent}</Badge> },
          { key: "demand", label: "Est. demand", num: true }, { key: "engines", label: "Engines" }, { key: "cluster", label: "Cluster" }, { key: "covered", label: "Domains using it", num: true, render: (k) => <span title={k.coveredByTxt}>{k.covered}</span> },
        ]} /></div>
      </section>
    </div>
  );
}
