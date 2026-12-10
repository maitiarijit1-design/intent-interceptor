import * as T from "../server/topical.js";
const log = (m, k) => console.log(k || "info", m);
const ref = await T.referenceProfile("fendra.ai", { log });
console.log("ref", ref.ok, ref.title, ref.urlCount);
let left = 40; const budget = { left: () => left, take: (n) => { left -= n; } };
const kws = (process.argv[2] || "procure to pay SAP|primary").split(",").map((s) => { const [keyword, tier] = s.split("|"); return { keyword, tier }; });
const res = [];
for (const k of kws) { const r = await T.analyzeKeyword(k, { log, ref, budget, max: 20, readN: 6 }); res.push(r);
  console.log("==", r.keyword, r.serp.label, r.ms + "ms", "top", r.top.length);
  r.top.slice(0, 12).forEach((x) => console.log(" ", x.pos, x.domain, "|", x.type, "|", x.title.slice(0, 70), x.read ? x.words + "w" : ""));
  console.log(" paa", r.paa.map((p) => p.question).slice(0,5), "related", r.serp.related.slice(0,5));
  console.log(" questions", r.questions.slice(0, 8).map((q) => q.text));
  console.log(" ai", r.ai.map((a) => a.label + ": " + a.text.slice(0, 400) + " | cites " + a.citations.map((c) => c.domain).join(",") + " | brands " + a.brands.map((b) => b.name).join(",")));
  console.log(" themes", r.themes.slice(0, 8).map((t) => t.label + "(" + t.count + ")"));
  console.log(" strategy", JSON.stringify(r.strategy, null, 1).slice(0, 2500));
}
const plan = T.buildPlan(res, ref); console.log(JSON.stringify({ gist: plan.gist, clusters: plan.clusters, links: plan.links.length }, null, 1));
