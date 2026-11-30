// Client-side exports (no server storage): XLSX via SheetJS, CSV and JSON.
const stamp = () => new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-");
const base = (r) => `intent-interceptor-${(r?.site || "site").replace(/[^a-z0-9.-]/gi, "")}-${stamp()}`;

export function sheetsFrom(r) {
  const kw = (r.keywords || []).map((k) => ({ Keyword: k.keyword, Type: k.type, Intent: k.intent, Question: k.question ? "yes" : "", "Est. relative demand (0-100, autocomplete signal, not search volume)": k.demand, Engines: (k.engines || []).join(", "), Source: k.source, Seed: k.seed, Cluster: k.cluster, "Found on domains": (k.coveredBy || []).join(", ") }));
  const eco = r.ecosystem || [];
  const clusters = eco.map((c) => ({ Cluster: c.name, "Head keyword": c.keyword, Keywords: c.size, "Est. demand (sum)": c.demand, "Pages existing": c.coverage.exists, "Pages planned": c.coverage.total, "All keywords": c.keywords.join("; ") }));
  const pillars = eco.map((c) => ({ Cluster: c.name, "Pillar title": c.pillar.title, "Target primary keyword": c.pillar.keyword, Intent: c.pillar.intent, Slug: c.pillar.slug, "H2 outline": c.pillar.h2.join(" | "), Status: c.pillar.status, "Existing URL": c.pillar.url || "" }));
  const blogs = eco.flatMap((c) => c.blogs.map((b) => ({ Cluster: c.name, "Blog title": b.title, "Target secondary keyword": b.keyword, Intent: b.intent, "Est. demand": b.demand, Slug: b.slug, "Internal link to pillar": b.linksTo, Status: b.status, "Existing URL": b.url || "" })));
  const lms = eco.flatMap((c) => c.leadMagnets.map((l) => ({ Cluster: c.name, Type: l.type, Title: l.title, "Captures keyword": l.captures, Intent: l.intent, Status: l.status, "Existing URL": l.url || "", "Competitor example": l.competitorExample ? `${l.competitorExample.domain}: ${l.competitorExample.url}` : "" })));
  const social = eco.flatMap((c) => c.social.map((s) => ({ Cluster: c.name, Platform: s.platform, Hook: s.hook, Keyword: s.keyword, "Links to": s.links, Status: s.status })));
  const comps = (r.domains || []).map((d) => ({ Domain: d.domain, Role: d.you ? "you" : "competitor", "Primary keywords": d.primary, "Secondary keywords": d.secondary, "Shared with you": d.shared ?? "", Unique: d.unique, "Tracked keywords ranked (top 20)": d.ranked, "Top-10 positions": d.top10, "Avg position": d.avgPos ?? "", "Landing pages": d.landing.length, "Landing types": d.landingTypes.join(", "), "Lead magnets": d.magnets.length, "Lead magnet types": d.magnetTypes.join(", "), "Gated (checked)": d.gatedCount, "Blog URLs": d.volume.blog, "Docs URLs": d.volume.docs, "Case studies": d.volume["case study"], "Sitemap URLs": d.sitemapUrls, "Homepage CTAs": (d.ctas || []).join("; ") }));
  const pages = (r.domains || []).flatMap((d) => [...d.landing.map((l) => ({ Domain: d.domain, Kind: "landing page", Type: l.type, URL: l.url, Gated: "", Detected: "url pattern" })), ...d.magnets.map((m) => ({ Domain: d.domain, Kind: "lead magnet", Type: m.type, URL: m.url, Gated: m.gated == null ? "" : m.gated ? "yes" : "no", Detected: m.via }))]);
  const doms = r.ranks?.domains || [];
  const ranks = (r.ranks?.rows || []).map((x) => ({ Keyword: x.keyword, Engine: x.engine, ...Object.fromEntries(doms.map((d) => [d, x.positions?.[d] ?? ""])) }));
  return { Keywords: kw, Clusters: clusters, Pillars: pillars, Blogs: blogs, "Lead Magnets": lms, Social: social, Competitors: comps, "Landing & Magnet URLs": pages, Rankings: ranks };
}
function save(blob, name) { const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500); }
export async function exportXLSX(r) {
  const XLSX = await import("xlsx");
  const wb = XLSX.utils.book_new(); const S = sheetsFrom(r);
  const about = [{ Field: "Site", Value: r.site }, { Field: "Generated", Value: new Date(r.at || Date.now()).toISOString() }, { Field: "Seeds", Value: (r.seeds || []).join(", ") }, { Field: "Competitors", Value: (r.discovery?.used || []).join(", ") }, { Field: "Demand note", Value: "Demand is an estimate from free autocomplete signals (rank and frequency across Google, Bing and DuckDuckGo suggest). It is not search volume." }, { Field: "Positions note", Value: `Observed via ${r.ranks?.engine || "n/a"} (top 20, best effort).` }];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(about), "About");
  for (const [name, rows] of Object.entries(S)) { const ws = XLSX.utils.json_to_sheet(rows.length ? rows : [{ note: "no data" }]); ws["!cols"] = Object.keys(rows[0] || { note: 1 }).map((k) => ({ wch: Math.min(60, Math.max(10, k.length + 2)) })); XLSX.utils.book_append_sheet(wb, ws, name.slice(0, 31)); }
  const out = XLSX.write(wb, { bookType: "xlsx", type: "array" });
  save(new Blob([out], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }), `${base(r)}.xlsx`);
}
const csvCell = (v) => { const s = v == null ? "" : String(v); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
const toCSV = (rows) => { if (!rows.length) return ""; const cols = [...new Set(rows.flatMap((r) => Object.keys(r)))]; return [cols.join(","), ...rows.map((r) => cols.map((c) => csvCell(r[c])).join(","))].join("\n"); };
export function exportCSV(r, which = "ecosystem") {
  const S = sheetsFrom(r);
  const rows = which === "keywords" ? S.Keywords : which === "competitors" ? S.Competitors : [
    ...S.Pillars.map((p) => ({ Cluster: p.Cluster, Level: "1 Pillar", Title: p["Pillar title"], Keyword: p["Target primary keyword"], Intent: p.Intent, Detail: p["H2 outline"], Status: p.Status, URL: p["Existing URL"] || p.Slug })),
    ...S.Blogs.map((b) => ({ Cluster: b.Cluster, Level: "2 Blog", Title: b["Blog title"], Keyword: b["Target secondary keyword"], Intent: b.Intent, Detail: `links to ${b["Internal link to pillar"]}`, Status: b.Status, URL: b["Existing URL"] || b.Slug })),
    ...S["Lead Magnets"].map((l) => ({ Cluster: l.Cluster, Level: "3 Lead magnet", Title: l.Title, Keyword: l["Captures keyword"], Intent: l.Intent, Detail: l.Type, Status: l.Status, URL: l["Existing URL"] })),
    ...S.Social.map((s) => ({ Cluster: s.Cluster, Level: "4 Social", Title: s.Hook, Keyword: s.Keyword, Intent: "", Detail: s.Platform, Status: s.Status, URL: s["Links to"] })),
  ].sort((a, b) => a.Cluster.localeCompare(b.Cluster) || a.Level.localeCompare(b.Level));
  save(new Blob(["\ufeff" + toCSV(rows)], { type: "text/csv;charset=utf-8" }), `${base(r)}-${which}.csv`);
}
export function exportJSON(r) { save(new Blob([JSON.stringify(r, null, 2)], { type: "application/json" }), `${base(r)}.json`); }
