import React, { useMemo, useState } from "react";
import { Treemap, ResponsiveContainer, Tooltip } from "recharts";
import { Landmark, FileText, Magnet, Share2, ChevronRight, CheckCircle2, CircleDashed, AtSign, Briefcase } from "lucide-react";
import { card, tip, ExportBar, Badge, intentTone, SortTable, Ext, COLORS } from "./shared.jsx";

const Status = ({ s, url }) => s === "exists" ? <span className="inline-flex items-center gap-1 text-[11px] text-emerald-300"><CheckCircle2 className="h-3 w-3" aria-hidden="true" />{url ? <Ext href={url}>exists</Ext> : "exists"}</span>
  : s === "planned" ? <span className="text-[11px] text-zinc-500">planned</span> : <span className="inline-flex items-center gap-1 text-[11px] text-rose-300"><CircleDashed className="h-3 w-3" aria-hidden="true" />gap</span>;

function TreeCell(props) {
  const { x, y, width, height, name, index, size } = props;
  if (width < 4 || height < 4) return null;
  return (<g><rect x={x} y={y} width={width} height={height} rx={6} fill={COLORS[index % COLORS.length]} fillOpacity={0.22} stroke={COLORS[index % COLORS.length]} strokeOpacity={0.7} />
    {width > 70 && height > 26 && <text x={x + 8} y={y + 18} fill="#e4e4e7" fontSize={11}>{String(name).slice(0, Math.floor(width / 7))}</text>}
    {width > 70 && height > 42 && <text x={x + 8} y={y + 34} fill="#a1a1aa" fontSize={10}>{size} kw</text>}</g>);
}

const Col = ({ icon: Icon, title, color, children, count }) => (
  <div className="min-w-[15rem] flex-1">
    <p className={`mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider ${color}`}><Icon className="h-3.5 w-3.5" aria-hidden="true" />{title}{count != null && <span className="text-zinc-500">· {count}</span>}</p>
    <div className="space-y-2">{children}</div>
  </div>
);
const Arrow = () => <div className="hidden items-center lg:flex" aria-hidden="true"><ChevronRight className="h-5 w-5 text-zinc-600" /></div>;

export default function EcosystemPanel({ research: r }) {
  const [sel, setSel] = useState(0);
  const eco = r?.ecosystem || [];
  const c = eco[sel] || eco[0];
  const flat = useMemo(() => eco.flatMap((x) => [
    { cluster: x.name, level: "1 Pillar", title: x.pillar.title, keyword: x.pillar.keyword, intent: x.pillar.intent, status: x.pillar.status, url: x.pillar.url },
    ...x.blogs.map((b) => ({ cluster: x.name, level: "2 Blog", title: b.title, keyword: b.keyword, intent: b.intent, status: b.status, url: b.url })),
    ...x.leadMagnets.map((l) => ({ cluster: x.name, level: "3 Lead magnet", title: `${l.type}: ${l.title}`, keyword: l.captures, intent: l.intent, status: l.status, url: l.url })),
    ...x.social.map((s) => ({ cluster: x.name, level: `4 Social (${s.platform})`, title: s.hook, keyword: s.keyword, intent: "", status: s.status, url: null })),
  ]), [eco]);
  if (!r) return <section className={card}><p className="text-sm text-zinc-400">Run a scan to build the content ecosystem: topic clusters, each with a pillar page, blog pages, lead magnets and social posts, marked as existing or gap.</p></section>;
  if (!eco.length) return <section className={card}><p className="text-sm text-zinc-400">Not enough keywords were collected to build clusters (autocomplete may have been blocked). Try again in a few minutes.</p></section>;
  const tm = eco.map((x, i) => ({ name: x.name, size: x.size, index: i }));
  const totals = { pillars: eco.length, blogs: eco.reduce((a, x) => a + x.blogs.length, 0), lms: eco.reduce((a, x) => a + x.leadMagnets.length, 0), social: eco.reduce((a, x) => a + x.social.length, 0), exists: eco.reduce((a, x) => a + x.coverage.exists, 0), total: eco.reduce((a, x) => a + x.coverage.total, 0) };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">World-Building <span className="text-zinc-500">· content ecosystem for {r.site}</span></h2>
          <p className="text-xs text-zinc-500">{totals.pillars} clusters · {totals.blogs} blog pages · {totals.lms} lead magnets · {totals.social} social posts · {totals.exists}/{totals.total} pillar and blog pages already exist on your site</p>
        </div>
        <ExportBar research={r} />
      </div>

      <section className="grid gap-4 lg:grid-cols-[1fr_20rem]">
        <div className={card}>
          <h3 className="text-sm font-semibold">Topic cluster map <span className="text-zinc-500">· size = keywords in cluster · click to open</span></h3>
          <div className="mt-3 h-64"><ResponsiveContainer><Treemap data={tm} dataKey="size" stroke="#09090b" content={<TreeCell />} isAnimationActive={false} onClick={(n) => n?.index != null && setSel(n.index)}><Tooltip {...tip} formatter={(v) => [`${v} keywords`, "size"]} /></Treemap></ResponsiveContainer></div>
        </div>
        <div className={card}>
          <h3 className="text-sm font-semibold">Clusters</h3>
          <ul className="mt-2 max-h-64 space-y-1 overflow-auto">{eco.map((x, i) => (
            <li key={x.id}><button type="button" onClick={() => setSel(i)} aria-current={i === sel} className={`flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left text-xs ${i === sel ? "bg-indigo-500/20 text-indigo-100 ring-1 ring-indigo-500/40" : "text-zinc-300 hover:bg-zinc-800"}`}>
              <span className="truncate">{x.name}</span><span className="shrink-0 text-zinc-500">{x.size} kw · {x.coverage.exists}/{x.coverage.total}</span></button></li>))}</ul>
        </div>
      </section>

      {c && <section className={card} aria-label={`Cluster ${c.name}`}>
        <div className="flex flex-wrap items-center gap-2"><h3 className="text-base font-semibold">{c.name}</h3><Badge tone="indigo">{c.size} keywords</Badge><Badge>est. demand {c.demand}</Badge></div>
        <div className="mt-4 flex flex-col gap-4 lg:flex-row">
          <Col icon={Landmark} title="Pillar page" color="text-indigo-300">
            <div className="rounded-xl border border-indigo-500/40 bg-indigo-500/5 p-3">
              <p className="text-sm font-semibold text-zinc-100">{c.pillar.title}</p>
              <p className="mt-1 text-[11px] text-zinc-400">Target: <span className="text-zinc-200">{c.pillar.keyword}</span> · <code>{c.pillar.slug}</code></p>
              <ol className="mt-2 list-decimal space-y-0.5 pl-4 text-xs text-zinc-300">{c.pillar.h2.map((h) => <li key={h}>H2: {h}</li>)}</ol>
              <div className="mt-2"><Status s={c.pillar.status} url={c.pillar.url} /></div>
            </div>
          </Col>
          <Arrow />
          <Col icon={FileText} title="Blog pages" color="text-sky-300" count={c.blogs.length}>
            {c.blogs.map((b) => <div key={b.slug} className="rounded-xl border border-zinc-800 bg-zinc-950/60 p-2.5">
              <p className="text-xs font-medium text-zinc-100">{b.title}</p>
              <p className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-zinc-500"><span className="text-zinc-300">{b.keyword}</span><Badge tone={intentTone(b.intent)}>{b.intent}</Badge><span>→ {b.linksTo}</span></p>
              <Status s={b.status} url={b.url} />
            </div>)}
          </Col>
          <Arrow />
          <Col icon={Magnet} title="Lead magnets" color="text-emerald-300" count={c.leadMagnets.length}>
            {c.leadMagnets.map((l) => <div key={l.title} className="rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-2.5">
              <p className="text-xs font-medium text-zinc-100"><Badge tone="green">{l.type}</Badge> {l.title}</p>
              <p className="mt-1 text-[11px] text-zinc-500">Captures: <span className="text-zinc-300">{l.captures}</span> ({l.intent})</p>
              <Status s={l.status} url={l.url} />
              {l.competitorExample && <p className="mt-1 text-[11px] text-zinc-500">Competitor has: <Ext href={l.competitorExample.url}>{l.competitorExample.domain}</Ext> ({l.competitorExample.type})</p>}
            </div>)}
          </Col>
          <Arrow />
          <Col icon={Share2} title="Social posts" color="text-fuchsia-300" count={c.social.length}>
            {c.social.map((s, i) => <div key={i} className="rounded-xl border border-zinc-800 bg-zinc-950/60 p-2.5">
              <p className="flex items-center gap-1.5 text-[11px] font-semibold text-zinc-400">{s.platform === "X" ? <AtSign className="h-3 w-3" aria-hidden="true" /> : <Briefcase className="h-3 w-3" aria-hidden="true" />}{s.platform}</p>
              <p className="mt-1 text-xs text-zinc-200">{s.hook}</p>
              <p className="mt-1 text-[11px] text-zinc-500">links to {s.links}</p>
            </div>)}
          </Col>
        </div>
        <details className="mt-4 text-xs text-zinc-400"><summary className="cursor-pointer">All {c.keywords.length} keywords in this cluster</summary><p className="mt-2 leading-6">{c.keywords.join(" · ")}</p></details>
      </section>}

      <section className={card} aria-label="Ecosystem table">
        <h3 className="text-sm font-semibold">Full ecosystem table</h3>
        <div className="mt-3"><SortTable dense filter max={600} rows={flat} initial={{ key: "cluster", dir: "asc" }} cols={[
          { key: "cluster", label: "Cluster" }, { key: "level", label: "Level" }, { key: "title", label: "Title / hook" }, { key: "keyword", label: "Target keyword" },
          { key: "intent", label: "Intent", render: (x) => x.intent ? <Badge tone={intentTone(x.intent)}>{x.intent}</Badge> : "–" }, { key: "status", label: "Status", render: (x) => <Status s={x.status} url={x.url} /> },
        ]} /></div>
      </section>
    </div>
  );
}
