// Keyword research (AnswerThePublic-style, free autocomplete), keyword-based competitor discovery,
// competitive-advantage analysis per domain, and the World-Building content ecosystem.
// Everything here uses free, key-less sources; "demand" is an estimate from autocomplete signals, NOT search volume.
import * as cheerio from "cheerio";
import { safeFetchText } from "./net.js";
import { toks, searchSerp, NOT_COMP, brandOf, bingState, webState, braveState } from "./free.js";
import { UA } from "./net.js";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const uniq = (a) => [...new Set(a)];
const norm = (s) => ` ${String(s || "").toLowerCase().replace(/[^a-z0-9+#]+/g, " ").replace(/\s+/g, " ").trim()} `;
const stem = (w) => (w.length > 4 && w.endsWith("s") && !w.endsWith("ss") ? w.slice(0, -1) : w);
const title = (s) => String(s).replace(/\b([a-z])([a-z0-9]*)/g, (m, a, b) => (/^(vs|for|and|or|of|to|in|on|with|without|the|a|an)$/.test(m) ? m : a.toUpperCase() + b)).replace(/^./, (c) => c.toUpperCase());
const slugify = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 70);
async function pool(items, n, fn) { const out = []; let i = 0; await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => { while (i < items.length) { const k = i++; out[k] = await fn(items[k], k); } })); return out; }

/* ================= Homepage profile ================= */
const CTA_RE = /\b(get started|start (for )?free|free trial|try (it )?(for )?free|sign up|book a demo|request a demo|get a demo|talk to sales|contact sales|download|get the (guide|ebook|report|template)|watch (the )?(webinar|demo)|register|subscribe|free tool|calculator|get pricing|see pricing|start building|start your project)\b/i;
export async function homeProfile(host, { signal } = {}) {
  try {
    const { text, finalUrl } = await safeFetchText(`https://${host}/`, { signal, timeout: 10000, accept: "text/html" });
    const $ = cheerio.load(text.replace(/<br\s*\/?>/gi, " ").replace(/<\/(span|div|p|h[1-6]|a|li|strong|em|b|i)>/gi, "$& "));
    const forms = $("form"); const emailForms = forms.filter((_, f) => $(f).find('input[type="email"], input[name*="email" i]').length > 0).length;
    const embeds = /hsforms|hbspt\.forms|mktoForm|marketo|pardot|typeform|calendly/i.test(text);
    const t = $("head title").first().text().replace(/\s+/g, " ").trim();
    const desc = ($('meta[name="description"]').attr("content") || $('meta[property="og:description"]').attr("content") || "").trim();
    const h1 = $("h1").map((_, e) => $(e).text().replace(/\s+/g, " ").trim()).get().filter(Boolean).slice(0, 3);
    const h2 = $("h2").map((_, e) => $(e).text().replace(/\s+/g, " ").trim()).get().filter((x) => x && x.length < 120).slice(0, 15);
    const links = []; const ctas = new Set();
    $("a[href], button").each((_, e) => {
      const tx = $(e).text().replace(/\s+/g, " ").trim(); if (tx && tx.length < 60 && CTA_RE.test(tx)) ctas.add(tx);
      const h = $(e).attr("href"); if (!h) return;
      try { const u = new URL(h, finalUrl); if (!/^https?:/.test(u.protocol)) return; const fh = new URL(finalUrl).hostname.replace(/^www\./, ""); const uh = u.hostname.replace(/^www\./, ""); if (uh.endsWith(fh) || fh.endsWith(uh) || uh.endsWith(host.replace(/^www\./, ""))) links.push({ url: u.href.split("#")[0], text: tx.slice(0, 80) }); } catch {}
    });
    const seen = new Set();
    const commercial = links.some((l) => /\/(pricing|plans|price|signup|sign-up|demo|contact-sales|get-started|trial|free-trial)(\/|$|\?|-)/i.test(l.url)) || [...ctas].some((c) => /get started|start (for )?free|free trial|try (it )?(for )?free|sign up|demo|sales|pricing|start building|start your project/i.test(c));
    return { host: new URL(finalUrl).hostname.replace(/^www\./, ""), ok: true, commercial, title: t, desc, h1, h2, links: links.filter((l) => !seen.has(l.url) && seen.add(l.url)).slice(0, 400), ctas: [...ctas].slice(0, 20), forms: { count: forms.length, email: emailForms, embeds } };
  } catch (e) { return { host, ok: false, commercial: false, error: e.message, code: e.code, title: "", desc: "", h1: [], h2: [], links: [], ctas: [], forms: { count: 0, email: 0, embeds: false } }; }
}

/* ================= Seeds ================= */
const GEN = new Set("development develop data management manage system systems scale scaling millions weekend minutes seconds start ship grow love trusted join thousands creates create created world-class enterprise enterprises growth teams work works working next generation all-in-one home homepage welcome company official site website business businesses team teams world people everything anything free more online today solution solutions platform platforms software tool tools service services product products app apps way ways better best help helps lead leading modern powerful easy fast simple open source build builder developers developer customer customers".split(" "));
const MODS = new Set("how what why when where which who can could should does do is are vs versus or for without with best top alternative alternatives pricing price prices cost costs cheap free review reviews example examples tutorial guide login sign signup near me compare comparison meaning definition list".split(" "));
export function buildSeeds({ brand, home, siteKeywords = [] }) {
  const bTok = new Set(toks(brand));
  const sc = new Map(); const uni = new Map();
  const add = (s, w) => {
    const t = toks(s).filter((x) => !bTok.has(x) && x.length > 2 && !/^\d/.test(x));
    t.forEach((x) => { if (!GEN.has(x)) uni.set(x, (uni.get(x) || 0) + w); });
    for (let n = 2; n <= 3; n++) for (let i = 0; i + n <= t.length; i++) { const g = t.slice(i, i + n); if (GEN.has(g[0])) continue; if (g.filter((x) => !GEN.has(x)).length < 1 || new Set(g).size < n) continue; const k = g.join(" "); sc.set(k, (sc.get(k) || 0) + w * (n === 2 ? 1 : 0.8)); }
  };
  add(home?.title || "", 5); (home?.h1 || []).forEach((h) => add(h, 4)); add(home?.desc || "", 3); (home?.h2 || []).slice(0, 8).forEach((h) => add(h, 1.5));
  siteKeywords.filter((k) => k.keyword.includes(" ") && (k.posts?.length || 0) >= 2).slice(0, 8).forEach((k, i) => add(k.keyword, 1.5 - i * 0.1));
  siteKeywords.filter((k) => !k.keyword.includes(" ")).slice(0, 10).forEach((k, i) => { if (!bTok.has(k.keyword) && !GEN.has(k.keyword) && k.keyword.length > 2) uni.set(k.keyword, (uni.get(k.keyword) || 0) + 2 - i * 0.1); });
  const ranked = [...sc.entries()].filter(([, v]) => v >= 2.5).sort((a, b) => b[1] - a[1]);
  const category = [];
  for (const [k] of ranked) { if (category.some((c) => c.includes(k) || k.includes(c) || c.split(" ").filter((x) => k.split(" ").includes(x)).length >= 2)) continue; category.push(k); if (category.length >= 4) break; }
  const headTok = new Set(toks(`${home?.title || ""} ${(home?.h1 || []).join(" ")}`).filter((x) => !bTok.has(x) && !GEN.has(x) && x.length > 2));
  const siteUni = siteKeywords.filter((k) => !k.keyword.includes(" ") && !bTok.has(k.keyword) && !GEN.has(k.keyword) && k.keyword.length > 2).slice(0, 10).map((k) => k.keyword);
  const catStrong = category.flatMap((c) => c.split(" ")).filter((x) => !GEN.has(x));
  const vocab = new Set([...catStrong, ...headTok, ...siteUni].map(stem));
  const allowed = new Set([...category.flatMap((c) => c.split(" ")), ...vocab, ...siteUni].map(stem));
  const lead = catStrong[0] || siteUni[0];
  const seeds = uniq([brand, ...category.slice(0, 3), ...(lead ? [`${brand} ${lead}`] : [])]).slice(0, 5);
  return { seeds, category, vocab, allowed };
}

/* ================= Autocomplete expansion ================= */
const SUG_CACHE = new Map();
async function getJson(url, signal) { const r = await fetch(url, { signal: AbortSignal.any([signal, AbortSignal.timeout(7000)].filter(Boolean)), headers: { "user-agent": UA, accept: "application/json" } }); if (!r.ok) throw new Error(`HTTP ${r.status}`); return JSON.parse(await r.text()); }
const ENGINES = {
  google: async (q, s) => (await getJson(`https://suggestqueries.google.com/complete/search?client=firefox&hl=en&q=${encodeURIComponent(q)}`, s))[1] || [],
  bing: async (q, s) => (await getJson(`https://api.bing.com/osjson.aspx?query=${encodeURIComponent(q)}`, s))[1] || [],
  duckduckgo: async (q, s) => (await getJson(`https://duckduckgo.com/ac/?q=${encodeURIComponent(q)}&kl=us-en`, s)).map((x) => x.phrase || x).filter((x) => typeof x === "string"),
};
// corporate/investor/HR noise that is not content-marketing demand
const CORP_NOISE = /\b(careers?|jobs?|salary|salaries|hiring|intern(ship)?s?|logo|stock|share price|shares|investor|investors|ir|inc|ltd|llc|nasdaq|nyse|stock price|layoffs?|headquarters|office address|ceo|founder|net worth|revenue|glassdoor|wiki|wikipedia|png|svg)\b/;
const NAV_NOISE = /\b(login|log in|sign in|signin|portal|contact|phone|number|email|customer (service|care|support)|support|outage|down|status|address|near me|hours|app download|apk|account|dashboard|tracking|track|merchant id|routing number|swift code)\b/;
const PRE = ["how", "what is", "why", "can", "best"]; const SUF = ["vs", "for", "without", "alternatives", "pricing"];
export async function expandKeywords({ seeds, brand, vocab, signal, log, budgetMs = 45000, capPerEngine = Number(process.env.SUGGEST_CAP_PER_ENGINE || 110) }) {
  const queries = [];
  seeds.forEach((s, i) => { queries.push({ q: s, seed: s, mod: "" }); PRE.forEach((m) => queries.push({ q: `${m} ${s}`, seed: s, mod: m })); SUF.forEach((m) => queries.push({ q: `${s} ${m}`, seed: s, mod: m })); if (i === 0) "abcdefghijklmnopqrstuvwxyz".split("").forEach((c) => queries.push({ q: `${s} ${c}`, seed: s, mod: "a-z" })); });
  const t0 = Date.now(); const status = {}; const found = new Map(); const bTok = toks(brand);
  await Promise.all(Object.entries(ENGINES).map(async ([eng, fn]) => {
    let ok = 0, fail = 0, consecutive = 0; status[eng] = { state: "ok", queries: 0, results: 0 };
    await pool(queries.slice(0, capPerEngine), 3, async ({ q, seed, mod }) => {
      if (signal?.aborted || Date.now() - t0 > budgetMs || consecutive >= 4) return;
      const ck = `${eng}|${q}`; let list = SUG_CACHE.get(ck)?.v;
      if (!list) {
        try { list = await fn(q, signal); SUG_CACHE.set(ck, { t: Date.now(), v: list }); ok++; consecutive = 0; status[eng].queries++; await sleep(eng === "duckduckgo" ? 350 : 120); }
        catch (e) { if (signal?.aborted) return; fail++; consecutive++; return; }
      }
      list.slice(0, 10).forEach((raw, rank) => {
        const k = String(raw).toLowerCase().replace(/\s+/g, " ").trim(); if (!k || k.length > 90) return;
        const e = found.get(k) || { keyword: k, engines: new Set(), hits: 0, w: 0, seeds: new Set(), mods: new Set() };
        e.engines.add(eng); e.hits++; e.w += 1 - rank / 12; e.seeds.add(seed); if (mod) e.mods.add(mod); found.set(k, e); status[eng].results++;
      });
    });
    if (!ok && fail) status[eng].state = "blocked"; else if (consecutive >= 4) status[eng].state = "partial (blocked mid-run)";
    else if (Date.now() - t0 > budgetMs) status[eng].state = "partial (time budget)";
  }));
  for (const [k, v] of SUG_CACHE) if (Date.now() - v.t > 1800000) SUG_CACHE.delete(k);
  // relevance: multi-word, contains the brand or a product-vocabulary term
  const list = [];
  for (const e of found.values()) {
    const t = toks(e.keyword).map(stem); if (e.keyword.split(" ").length < 2) continue;
    const hasBrand = bTok.some((b) => e.keyword.includes(b)); const vHit = t.filter((x) => vocab.has(x)).length;
    if (!hasBrand && vHit < 1) continue;
    if (/[^\x00-\x7f]/.test(e.keyword)) continue;
    if (CORP_NOISE.test(e.keyword)) continue;
    if (!hasBrand && NAV_NOISE.test(e.keyword)) continue; // another company's login/support queries
    list.push({ keyword: e.keyword, engines: [...e.engines], hits: e.hits, w: e.w, seeds: [...e.seeds], mods: [...e.mods], hasBrand, vHit });
  }
  const max = Math.max(1, ...list.map((x) => x.w + 0.6 * (x.engines.length - 1)));
  list.forEach((x) => { x.demand = Math.max(1, Math.round(((x.w + 0.6 * (x.engines.length - 1)) / max) * 100)); });
  log?.(`   Autocomplete: ${Object.entries(status).map(([k, v]) => `${k} ${v.state} (${v.queries} queries)`).join(" · ")} · ${found.size} raw suggestions → ${list.length} on-topic`, list.length ? "info" : "warn");
  return { list: list.sort((a, b) => b.demand - a.demand), status, queries: queries.length };
}

/* ================= Classification ================= */
export function intentOf(k, brand) {
  if (/\b(pricing|price|prices|cost|costs|buy|purchase|plan|plans|subscription|discount|coupon|free trial|trial|sign ?up|download|quote|cheap|cheapest|license)\b/.test(k)) return "transactional";
  if (/\b(best|top|vs|versus|alternative|alternatives|compare|comparison|review|reviews|competitors?|similar to|like)\b/.test(k)) return "commercial";
  if (brand && new RegExp(`\\b${brand}\\b`).test(k) && /\b(login|log in|dashboard|docs|documentation|api|app|status|support|account|github|console|cli|download|careers|contact)\b/.test(k)) return "navigational";
  return "informational";
}
const HEAD_OK = new Set("pricing price alternative alternatives software platform platforms tool tools service services app apps api sdk cloud online free open source hosting hosted managed".split(" ").map(stem));
export function classify(list, { brand, category, vocab, allowed = new Set(), extra = [] }) {
  const catSet = new Set(category.flatMap((c) => c.split(" ")).map(stem));
  const all = new Map();
  for (const x of list) all.set(x.keyword, { ...x, source: "autocomplete" });
  for (const e of extra) if (!all.has(e.keyword) && e.keyword.split(" ").length >= 2) all.set(e.keyword, { keyword: e.keyword, engines: [], hits: 0, w: 0, demand: e.demand ?? 0, source: e.source, seeds: [], mods: [] });
  const out = [...all.values()].map((x) => {
    const words = x.keyword.split(" "); const core = toks(x.keyword).map(stem).filter((t) => t !== brand && !MODS.has(t));
    const isQ = /^(how|what|why|when|where|which|who|can|does|do|is|are|should)\b/.test(x.keyword);
    const catHit = core.filter((t) => catSet.has(t)).length; const vHit = core.filter((t) => vocab.has(t)).length;
    const intent = intentOf(x.keyword, brand);
    const foreign = words.map(stem).filter((t) => t !== brand && !allowed.has(t) && !HEAD_OK.has(t) && !vocab.has(t));
    const primaryLike = !isQ && words.length <= 3 && intent !== "navigational" && !/\b(a|an|the|of|to|in|with|on)\b/.test(x.keyword)
      && (category.includes(x.keyword) || (x.keyword.includes(brand) ? foreign.length === 0 : catHit >= 1 && foreign.length === 0));
    return { keyword: x.keyword, type: primaryLike ? "primary" : "secondary", intent, question: isQ, demand: x.demand || 0, engines: x.engines, source: x.source, seed: x.seeds?.[0] || "", core };
  });
  // cap primaries to the 30 highest-demand head terms
  const prim = out.filter((x) => x.type === "primary").sort((a, b) => b.demand - a.demand);
  prim.slice(30).forEach((x) => (x.type = "secondary"));
  return out.sort((a, b) => (a.type === b.type ? b.demand - a.demand : a.type === "primary" ? -1 : 1)).slice(0, 350);
}

/* ================= Keyword-based competitor discovery ================= */
const AGG = /(^|\.)(wikipedia\.org|g2\.com|capterra\.com|getapp\.com|softwareadvice\.com|trustradius\.com|trustpilot\.com|gartner\.com|forbes\.com|techradar\.com|pcmag\.com|cnet\.com|zdnet\.com|techcrunch\.com|investopedia\.com|nerdwallet\.com|quora\.com|youtube\.com|reddit\.com|medium\.com|linkedin\.com|x\.com|twitter\.com|facebook\.com|instagram\.com|tiktok\.com|github\.com|stackoverflow\.com|dev\.to|producthunt\.com|alternativeto\.net|saasworthy\.com|slashdot\.org|sourceforge\.net|crozdesk\.com|financesonline\.com|selecthub\.com|geeksforgeeks\.org|w3schools\.com|tutorialspoint\.com|freecodecamp\.org|hackernoon\.com|baeldung\.com|amazon\.com|apple\.com|play\.google\.com|microsoft\.com|ibm\.com|oracle\.com|indeed\.com|glassdoor\.com|nytimes\.com|bbc\.co\.uk|cnbc\.com|businessinsider\.com|wikihow\.com|merriam-webster\.com|dictionary\.com|zhihu\.com|baidu\.com)$/i;
const BIG = new Set(["google.com", "amazon.com", "microsoft.com", "cloudflare.com", "oracle.com", "ibm.com", "salesforce.com", "adobe.com", "atlassian.com", "zoho.com", "intuit.com", "sap.com"]);
export function isAggregator(h) { const r = rootOf(h); const bigSub = BIG.has(h.split(".").slice(-2).join(".")) && r !== h.split(".").slice(-2).join("."); if (bigSub) return false; return AGG.test(r) || NOT_COMP.test(r) || /\.(gov|edu)$/.test(r); }
export function rootOf(h) { h = h.toLowerCase().replace(/^www\./, ""); const p = h.split("."); const two = /^(co|com|org|net|gov|ac)$/.test(p[p.length - 2]) && p.length > 2 ? 3 : 2; const root = p.slice(-two).join("."); return BIG.has(root) ? h : root; }
export async function discoverByKeywords(kws, { ownHost, brand, vsNames = [], signal, log, maxQueries = Number(process.env.DISCOVERY_QUERIES || 6) }) {
  const counts = new Map(); const kwset = new Map(); const agg = new Map(); const serps = []; const errors = [];
  for (const q of kws.slice(0, maxQueries)) {
    if (signal?.aborted) break;
    try {
      const { engine, results } = await searchSerp(q, { signal });
      serps.push({ keyword: q, engine, results: results.slice(0, 20).map((r, i) => ({ pos: i + 1, host: r.handle || (() => { try { return new URL(r.url).hostname.replace(/^www\./, ""); } catch { return ""; } })(), url: r.url, title: r.title })) });
      results.slice(0, 10).forEach((r, i) => {
        let h = ""; try { h = new URL(r.url).hostname.replace(/^www\./, "").toLowerCase(); } catch { return; }
        if (!h || h.endsWith(ownHost) || brandOf(h) === brand) return;
        const key = rootOf(h);
        if (isAggregator(key)) { const a = agg.get(key) || { domain: key, appearances: 0, keywords: new Set() }; a.appearances++; a.keywords.add(q); agg.set(key, a); return; }
        counts.set(key, (counts.get(key) || 0) + (11 - (i + 1)) / 10); if (!kwset.has(key)) kwset.set(key, new Set()); kwset.get(key).add(q);
      });
    } catch (e) { if (signal?.aborted) break; errors.push(e.message); if (/all search engines blocked/.test(e.message)) break; }
  }
  const vs = new Set(vsNames.map((n) => n.toLowerCase()));
  const need = serps.length >= 3 ? 2 : 1;
  const list = [...counts.entries()].map(([domain, score]) => ({ domain, score: +(score + (vs.has(brandOf(domain)) ? 2 : 0)).toFixed(2), keywords: [...kwset.get(domain)], vsHint: vs.has(brandOf(domain)) }))
    .filter((d) => d.keywords.length >= need || d.vsHint).sort((a, b) => b.score - a.score).slice(0, 12);
  if (errors.length) log?.(`   ⚠ SERP lookups: ${uniq(errors).slice(0, 2).join("; ")}`, "warn");
  return { candidates: list, aggregators: [...agg.values()].map((a) => ({ domain: a.domain, appearances: a.appearances, keywords: [...a.keywords] })).sort((a, b) => b.appearances - a.appearances).slice(0, 12), serps, errors: uniq(errors) };
}
// verify candidates share product vocabulary on their homepage
export async function verifyCandidates(cands, vocab, { signal, limit = 8 }) {
  const out = await pool(cands.slice(0, limit), 4, async (c) => { const h = await homeProfile(c.domain, { signal }); if (!h.ok) return null; const t = new Set(toks(`${h.title} ${h.desc} ${h.h1.join(" ")}`).map(stem)); const shared = [...t].filter((w) => vocab.has(w)); return shared.length >= 1 || c.vsHint ? { ...c, domain: rootOf(h.host), shared, commercial: h.commercial, home: h } : null; });
  const seen = new Set(); return out.filter(Boolean).filter((c) => !seen.has(c.domain) && seen.add(c.domain));
}

// resolve "brand vs X" autocomplete names to real domains (free: try common TLDs, verify homepage)
export async function resolveVsNames(names, vocab, { signal, ownHost, brand, limit = 8 }) {
  const SKIP = new Set(["sql", "server", "nosql", "excel", "code", "python", "java", "javascript", "node", "react", "free", "open", "cloud", "self", "local", "it", "the", "a", "reddit", "youtube", "github"]);
  const list = uniq(names.map((n) => n.toLowerCase().replace(/[^a-z0-9-]/g, ""))).filter((n) => n.length > 1 && !SKIP.has(n) && n !== brand).slice(0, limit);
  const out = await pool(list, 4, async (n) => {
    for (const tld of ["com", "io", "dev", "tech", "app", "ai", "co"]) {
      const h = await homeProfile(`${n}.${tld}`, { signal });
      if (!h.ok) { if (tld === "com" && (h.code === "BLOCKED" || h.code === "RATE_LIMITED" || h.code === "TIMEOUT")) return { domain: `${n}.com`, score: 2.5, keywords: [`${brand} vs ${n}`], vsHint: true, shared: [], commercial: true, home: h, via: "autocomplete vs (homepage blocks bots)" }; continue; }
      const host = rootOf(h.host); if (host.endsWith(ownHost) || isAggregator(host)) return null;
      const t = new Set(toks(`${h.title} ${h.desc} ${h.h1.join(" ")}`).map(stem)); const shared = [...t].filter((w) => vocab.has(w));
      if (!toks(`${h.title} ${h.desc}`).some((w) => w.includes(n))) continue; // parked or unrelated domain: brand name must appear in the page title/description
      return { domain: host, score: 3, keywords: [`${brand} vs ${n}`], vsHint: true, shared, commercial: h.commercial, home: h, via: "autocomplete vs" };
    }
    return null;
  });
  const seen = new Set(); return out.filter(Boolean).filter((c) => !seen.has(c.domain) && seen.add(c.domain));
}

/* ================= Rank observations ================= */
export async function observeRanks(keywords, domains, { serps = [], signal, log, cap = Number(process.env.RANK_QUERIES || 10) }) {
  const have = new Map(serps.map((s) => [s.keyword, s])); const rows = []; let extra = 0; const engines = new Set();
  for (const kw of keywords) {
    let s = have.get(kw);
    if (!s && extra < cap && !signal?.aborted) {
      extra++;
      try { const r = await searchSerp(kw, { signal }); s = { keyword: kw, engine: r.engine, results: r.results.slice(0, 20).map((x, i) => ({ pos: i + 1, host: (() => { try { return new URL(x.url).hostname.replace(/^www\./, ""); } catch { return ""; } })(), url: x.url, title: x.title })) }; }
      catch (e) { if (signal?.aborted) break; rows.push({ keyword: kw, engine: "unavailable", positions: {}, urls: {} }); continue; }
    }
    if (!s) continue;
    engines.add(s.engine);
    const positions = {}, urls = {};
    for (const d of domains) { const hit = s.results.find((r) => r.host && (r.host === d || r.host.endsWith(`.${d}`))); positions[d] = hit ? hit.pos : null; if (hit) urls[d] = hit.url; }
    rows.push({ keyword: kw, engine: s.engine, bestEffort: s.engine !== "brave", results: s.results.length, positions, urls });
  }
  const engine = engines.size ? [...engines].join("+") : "unavailable";
  return { engine, rows };
}

/* ================= Per-domain competitive analysis ================= */
const LP = [["pricing", /\/(pricing|plans|price|prices|cost)(\/|$|-)/i], ["comparison", /(\/(vs|compare|comparison|versus)(\/|$)|^\/[^/]*-vs-[^/]*\/?$|\/(compare|alternatives|vs)\/[^/]+)/i], ["alternatives", /alternative/i], ["solutions", /\/solutions?\//i], ["use-cases", /\/use-?cases?\//i], ["industries", /\/(industries|industry|for)\//i], ["product", /^\/(products?|platform|features?)(\/|$)/i], ["integrations", /\/(integrations?|partners|marketplace|apps)\//i], ["demo", /\/(demo|get-a-demo|request-demo|book-a-demo|contact-sales)(\/|$)/i]];
const LM = [["ebook", /(e-?books?|\/guides?\/download|handbook)/i], ["whitepaper", /white-?papers?/i], ["template", /templates?/i], ["webinar", /(webinars?|on-demand|virtual-event|live-event)/i], ["calculator", /calculators?/i], ["free tool", /(\/free-tools?|\/tools\/|-generator|-checker|-grader|\/free-)/i], ["checklist", /checklists?/i], ["report", /(\/reports?\/|-report|state-of|benchmarks?|surveys?|research\/)/i], ["toolkit/kit", /(toolkit|-kit\b|\/kits?\/|playbooks?|workbooks?)/i], ["course", /(\/courses?\/|\/academy\/|certification|bootcamp)/i]];
const CASE = /\/(customers?|case-stud(y|ies)|success-stor(y|ies)|testimonials)\//i;
const BLOG = /\/(blog|posts?|articles?|news|insights|stories|engineering|learn|resources|guides?|tutorials?)\//i;
const DOCS = /(^|\/)(docs|documentation|reference|api-reference|developers?|help|support|kb|knowledge-base)\//i;
const CONTENT_SEG = /^(blog|blogs|posts?|articles?|news|insights|stories|engineering|learn|tutorials?|tutorial|guides?|changelog|updates|press|events?|community|about|wiki|kb|knowledge-base|forum|forums|discussions?|questions|answers|careers|jobs|legal|policies|author|authors|tag|tags|category)$/;
const DOCS_SEG = /^(docs|documentation|reference|api-reference|api|developers?|help|support|manual|handbook|guides)$/;
function classifyUrl(u) {
  let p = ""; try { p = new URL(u).pathname.toLowerCase(); } catch { return null; }
  if (/\.(png|jpe?g|gif|svg|webp|mp4|css|js|xml|json)$/i.test(p)) return null;
  const segs = p.split("/").filter(Boolean); const s0 = segs[0] || "";
  if (/^[a-z]{2}(-[a-z]{2})?$/.test(s0) && segs.length > 1) segs.shift(); // locale prefix
  const first = segs[0] || "";
  if (DOCS_SEG.test(first)) return { kind: "docs", sub: "docs" };
  if (CONTENT_SEG.test(first) && !/^(resources)$/.test(first)) { if (/^(events?)$/.test(first) && /webinar/.test(p)) return { kind: "lead magnet", sub: "webinar" }; return { kind: "blog", sub: "blog" }; }
  if (segs.length <= 3) {
    for (const [t, re] of LM) if (re.test(p)) return { kind: "lead magnet", sub: t };
    for (const [t, re] of LP) if (re.test(p)) return { kind: "landing page", sub: t };
  }
  if (CASE.test(p)) return { kind: "case study", sub: "case study" };
  if (DOCS.test(p)) return { kind: "docs", sub: "docs" };
  if (BLOG.test(p)) return { kind: "blog", sub: "blog" };
  return { kind: "other", sub: "other" };
}
const slugText = (u) => { try { return decodeURIComponent(new URL(u).pathname).replace(/[\/_.-]+/g, " ").toLowerCase(); } catch { return ""; } };
async function gatedCheck(urls, { signal }) {
  return (await pool(urls.slice(0, 3), 3, async (u) => {
    try { const { text } = await safeFetchText(u, { signal, timeout: 8000, accept: "text/html" }); const $ = cheerio.load(text); const email = $("form").filter((_, f) => $(f).find('input[type="email"], input[name*="email" i]').length > 0).length; const embed = /hsforms|hbspt\.forms|mktoForm|marketo|pardot|typeform|gated/i.test(text); return { url: u, gated: email > 0 || embed, form: email > 0 ? "email form" : embed ? "form embed (HubSpot/Marketo/etc.)" : "none" }; }
    catch { return { url: u, gated: null, form: "unreachable" }; }
  }));
}
export async function analyzeDomain({ domain, isYou, allUrls = [], pages = [], home }, kws, { brands = [], signal, ranks, vocab = new Set() }) {
  const urls = uniq([...allUrls, ...(home?.links || []).map((l) => l.url)]).slice(0, 20000);
  const volume = { blog: 0, docs: 0, "landing page": 0, "lead magnet": 0, "case study": 0, other: 0 };
  const landing = [], magnets = [];
  for (const u of urls) { const c = classifyUrl(u); if (!c) continue; volume[c.kind]++; if (c.kind === "landing page" && landing.length < 60) landing.push({ url: u, type: c.sub }); if (c.kind === "lead magnet" && magnets.length < 60) magnets.push({ url: u, type: c.sub, via: "url pattern" }); }
  // CTA-based lead magnets on the homepage
  for (const l of home?.links || []) if (/\b(download|ebook|e-book|whitepaper|template|webinar|calculator|free tool|checklist|report|toolkit|playbook)\b/i.test(l.text) && !magnets.some((m) => m.url === l.url)) magnets.push({ url: l.url, type: (LM.find(([, re]) => re.test(l.text.toLowerCase().replace(/\s+/g, "-"))) || ["cta"])[0], via: `CTA: "${l.text}"` });
  const gate = await gatedCheck(magnets.filter((m) => !/\/(tag|category)\//.test(m.url)).map((m) => m.url), { signal });
  gate.forEach((g) => { const m = magnets.find((x) => x.url === g.url); if (m) { m.gated = g.gated; m.form = g.form; } });
  // keyword presence
  const docs = [
    ...pages.map((p) => ({ text: norm(`${p.title} ${(p.headers || []).join(" ")} ${p.description || ""} ${(p.bodyText || "").slice(0, 30000)}`), url: p.url })),
    ...(home?.ok ? [{ text: norm(`${home.title} ${home.desc} ${home.h1.join(" ")} ${home.h2.join(" ")} ${home.links.map((l) => l.text).join(" ")}`), url: `https://${domain}/` }] : []),
    ...urls.slice(0, 20000).map((u) => ({ text: norm(slugText(u)), url: u, slug: true })),
  ];
  const brandRe = new RegExp(`\\b(${uniq(brands.filter(Boolean)).map((b) => b.replace(/[.+#]/g, "\\$&")).join("|") || "zzzz"})\\b`, "g");
  const found = [];
  for (const k of kws) {
    const stripped = k.keyword.replace(brandRe, " ").replace(/\b(how|what|why|can|is|are|does|do|best|vs|versus|for|without|alternatives?|pricing|to|a|an|the|of|in|on|with|and|or)\b/g, " ").replace(/\s+/g, " ").trim();
    const t = stripped.split(" ").filter((x) => x.length > 1);
    if (!t.length || (t.length === 1 && (k.type !== "primary" || t[0].length < 4 || !vocab.has(stem(t[0]))))) continue;
    const phrase = ` ${t.join(" ")} `; const tset = t.map(stem);
    const hit = docs.find((d) => d.text.includes(phrase)) || (t.length >= 2 ? docs.find((d) => !d.slug && tset.every((x) => d.text.includes(` ${x}`))) : null);
    if (hit) found.push({ keyword: k.keyword, type: k.type, intent: k.intent, demand: k.demand, url: hit.url });
  }
  const pos = (ranks?.rows || []).map((r) => r.positions?.[domain]).filter((x) => x);
  return {
    domain, you: !!isYou, homeOk: !!home?.ok, homeTitle: home?.title || "", ctas: home?.ctas || [], forms: home?.forms || {},
    sitemapUrls: allUrls.length, crawled: pages.length, volume,
    primary: found.filter((f) => f.type === "primary").length, secondary: found.filter((f) => f.type === "secondary").length, keywords: found,
    landing, landingTypes: uniq(landing.map((l) => l.type)), magnets, magnetTypes: uniq(magnets.map((m) => m.type)), gatedCount: magnets.filter((m) => m.gated).length,
    ranked: pos.length, top10: pos.filter((p) => p <= 10).length, top3: pos.filter((p) => p <= 3).length, avgPos: pos.length ? +(pos.reduce((a, b) => a + b, 0) / pos.length).toFixed(1) : null,
  };
}
export function compare(domains, kws) {
  const you = domains.find((d) => d.you); const comps = domains.filter((d) => !d.you);
  const ySet = new Set(you?.keywords.map((k) => k.keyword) || []);
  for (const d of domains) { const s = new Set(d.keywords.map((k) => k.keyword)); d.shared = d.you ? null : [...s].filter((k) => ySet.has(k)).length; d.unique = d.you ? [...s].filter((k) => !comps.some((c) => c.keywords.some((x) => x.keyword === k))).length : [...s].filter((k) => !ySet.has(k)).length; }
  const adv = [], weak = [];
  if (you && comps.length) {
    const best = (f) => comps.reduce((a, b) => (f(b) > f(a) ? b : a), comps[0]);
    const bp = best((d) => d.primary); if (you.primary >= bp.primary) adv.push(`You cover ${you.primary} primary keywords on your pages, the most of any domain scanned (next: ${bp.domain} with ${bp.primary}).`); else weak.push(`${bp.domain} covers ${bp.primary} primary keywords vs your ${you.primary}.`);
    const bs = best((d) => d.secondary); if (you.secondary >= bs.secondary) adv.push(`You cover ${you.secondary} secondary (long-tail) keywords, ahead of ${bs.domain} (${bs.secondary}).`); else weak.push(`${bs.domain} covers ${bs.secondary} secondary keywords vs your ${you.secondary}.`);
    const bm = best((d) => d.magnets.length); if (you.magnets.length >= bm.magnets.length) adv.push(`You have ${you.magnets.length} detected lead magnets, the most among scanned domains.`); else weak.push(`${bm.domain} has ${bm.magnets.length} detected lead magnets (${bm.magnetTypes.slice(0, 4).join(", ") || "various"}) vs your ${you.magnets.length}.`);
    const missingLM = uniq(comps.flatMap((c) => c.magnetTypes)).filter((t) => !you.magnetTypes.includes(t) && t !== "cta"); if (missingLM.length) weak.push(`Lead-magnet types competitors use that you don't: ${missingLM.join(", ")}.`);
    const missingLP = uniq(comps.flatMap((c) => c.landingTypes)).filter((t) => !you.landingTypes.includes(t)); if (missingLP.length) weak.push(`Landing-page types competitors have that weren't found on your site: ${missingLP.join(", ")}.`);
    const yourLP = you.landingTypes.filter((t) => !comps.some((c) => c.landingTypes.includes(t))); if (yourLP.length) adv.push(`Landing-page types only you have: ${yourLP.join(", ")}.`);
    const bt = best((d) => d.top10); if (you.top10 >= bt.top10 && you.top10 > 0) adv.push(`You hold ${you.top10} top-10 positions on tracked keywords, the most observed.`); else if (bt.top10 > you.top10) weak.push(`${bt.domain} holds ${bt.top10} top-10 positions on tracked keywords vs your ${you.top10}.`);
    if (you.unique > 0) adv.push(`${you.unique} keywords appear only on your pages (no scanned competitor covers them).`);
  }
  const gapKeywords = kws.filter((k) => k.intent !== "navigational" && !ySet.has(k.keyword) && comps.some((c) => c.keywords.some((x) => x.keyword === k.keyword))).sort((a, b) => b.demand - a.demand).slice(0, 25).map((k) => ({ ...k, coveredBy: comps.filter((c) => c.keywords.some((x) => x.keyword === k.keyword)).map((c) => c.domain) }));
  return { advantages: adv, weaknesses: weak, gapKeywords };
}

/* ================= World-Building ecosystem ================= */
function blogTitle(k, head) {
  const K = k.keyword;
  if (/^(how|what|why|when|where|which|who|can|does|do|is|are|should)\b/.test(K)) return K.charAt(0).toUpperCase() + K.slice(1).replace(/\?*$/, "?");
  const vs = K.match(/^(.+?)\s+(?:vs\.?|versus)\s+(.+)$/); if (vs) return `${title(vs[1])} vs ${title(vs[2])}: Key Differences`;
  if (/alternatives?$/.test(K)) return `${title(K.replace(/\s*alternatives?$/, ""))} Alternatives Compared`;
  if (/(pricing|price|cost)s?$/.test(K)) return `${title(K.replace(/\s*(pricing|price|cost)s?$/, ""))} Pricing Explained`;
  if (/^best\s/.test(K)) return `${title(K)}: What to Look For`;
  const f = K.match(/^(.+?)\s+for\s+(.+)$/); if (f) return `${title(f[1])} for ${title(f[2])}: A Practical Guide`;
  return `${title(K)}: A Practical Guide`;
}
function matchOwn(core, ownDocs) {
  if (!core.length) return null; let best = null;
  for (const d of ownDocs) { const hit = core.filter((t) => d.text.includes(` ${t}`)).length; if (hit === core.length && (!best || d.url.length < best.url.length)) best = d; }
  return best;
}
export function buildEcosystem(kws, { brand, category = [], ownDocs = [], ownMagnets = [], compMagnets = [] }) {
  const usable = kws.filter((k) => k.core.length);
  const heads = [];
  const prim = usable.filter((k) => k.type === "primary").sort((a, b) => b.demand - a.demand);
  const pushHead = (k) => { const cs = new Set(k.core); if (heads.some((h) => { const inter = h.core.filter((t) => cs.has(t)).length; return inter / Math.min(h.core.length, cs.size) >= 0.99 || inter / new Set([...h.core, ...cs]).size >= 0.5; })) return; heads.push({ ...k }); };
  const headable = (k) => k.intent === "informational" && !k.keyword.split(" ").some((w) => w !== brand && (MODS.has(w) || MODS.has(stem(w))));
  prim.filter(headable).forEach((k) => heads.length < 8 && pushHead(k));
  if (heads.length < 3) prim.forEach((k) => heads.length < 8 && pushHead(k));
  if (heads.length < 3) category.forEach((c) => heads.length < 8 && pushHead({ keyword: c, core: toks(c).map(stem).filter((t) => t !== brand && !MODS.has(t)), type: "primary", intent: "informational", demand: 0, source: "homepage" }));
  const clusters = heads.map((h) => ({ head: h, items: [] })); const left = [];
  for (const k of usable) {
    if (heads.some((h) => h.keyword === k.keyword)) continue;
    let best = null, bs = 0;
    for (const c of clusters) { if (c.items.length >= 24) continue; const inter = c.head.core.filter((t) => k.core.includes(t)).length; const s = inter / c.head.core.length + (inter / Math.max(1, k.core.length)) * 0.01; if (s > bs || (s === bs && s > 0 && c.head.core.length > (best?.head.core.length || 0))) { bs = s; best = c; } }
    const need = best ? (best.head.core.length <= 2 ? 1 : 0.66) : 1;
    if (best && bs >= need) best.items.push(k); else left.push(k);
  }
  // spill-over clusters from the most common token among unassigned keywords
  while (clusters.length < 10) {
    const freq = new Map(); left.forEach((k) => k.core.forEach((t) => freq.set(t, (freq.get(t) || 0) + 1)));
    const top = [...freq.entries()].filter(([t]) => t.length > 2).sort((a, b) => b[1] - a[1])[0]; if (!top || top[1] < 4) break;
    const members = left.filter((k) => k.core.includes(top[0])).sort((a, b) => b.demand - a.demand).slice(0, 25); const head = [...members].sort((a, b) => a.keyword.split(" ").length - b.keyword.split(" ").length || b.demand - a.demand)[0];
    if (clusters.some((c) => c.head.keyword === head.keyword)) { members.forEach((m) => left.splice(left.indexOf(m), 1)); continue; }
    clusters.push({ head: { ...head, core: [top[0]] }, items: members.filter((m) => m !== head) });
    members.forEach((m) => left.splice(left.indexOf(m), 1));
  }
  const status = (core) => { const m = matchOwn(core, ownDocs); return m ? { status: "exists", url: m.url } : { status: "gap", url: null }; };
  const out = clusters.filter((c) => c.items.length >= 1 || c.head.demand > 0).map((c, ci) => {
    const H = title(c.head.keyword.replace(new RegExp(`^${brand}\\s+`), (m) => m)); const items = c.items.sort((a, b) => b.demand - a.demand);
    const qs = items.filter((k) => k.question).slice(0, 4); const com = items.filter((k) => k.intent === "commercial"); const tra = items.filter((k) => k.intent === "transactional");
    const pillarSlug = `/${slugify(c.head.keyword)}`;
    const qd = []; for (const q of items.filter((k) => k.question)) { if (/^what (is|are)\b/.test(q.keyword)) continue; if (qd.some((x) => x.core.filter((t) => q.core.includes(t)).length >= Math.min(x.core.length, q.core.length))) continue; qd.push(q); if (qd.length >= 4) break; }
    const outline = uniq([`What is ${H}?`, `How ${H} works`, ...qd.map((q) => blogTitle(q, H)), `${H} use cases`, ...(com.length ? [`${H} vs alternatives`] : []), ...(tra.length ? [`${H} pricing and plans`] : []), `Getting started with ${H}`, "FAQ"]).slice(0, 9);
    const pst = status(c.head.core);
    const pillar = { title: `${H}: The Complete Guide`, h2: outline, keyword: c.head.keyword, intent: c.head.intent, demand: c.head.demand, slug: pillarSlug, ...pst };
    let blogItems = items.filter((k) => k.type === "secondary").slice(0, 10); if (blogItems.length < 5) blogItems = uniq([...blogItems, ...items.filter((k) => !blogItems.includes(k))]).slice(0, 10);
    const blogs = blogItems.map((k) => ({ title: blogTitle(k, H), keyword: k.keyword, intent: k.intent, demand: k.demand, slug: `${pillarSlug}/${slugify(k.keyword)}`, linksTo: pillarSlug, ...status(k.core) }));
    const coreRe = (u) => c.head.core.some((t) => slugText(u).includes(t));
    const lmDefs = [];
    if (com.length) lmDefs.push({ type: "Checklist", title: `${H} Buyer's Checklist`, captures: com[0].keyword, intent: "commercial" });
    if (tra.length) lmDefs.push({ type: "Calculator", title: `${H} Cost Calculator`, captures: tra[0].keyword, intent: "transactional" });
    const how = items.find((k) => /^how\b/.test(k.keyword)); lmDefs.push({ type: "Template", title: `${H} Starter Template`, captures: how?.keyword || c.head.keyword, intent: "informational" });
    if (lmDefs.length < 3) lmDefs.push({ type: "Ebook", title: `${H} Handbook (PDF)`, captures: c.head.keyword, intent: c.head.intent });
    const leadMagnets = lmDefs.slice(0, 3).map((l) => { const TY = { Checklist: /checklist/, Calculator: /calculator|free tool/, Template: /template|kit/, Ebook: /ebook|whitepaper|report|course/ }[l.type] || /./; const own = ownMagnets.find((m) => coreRe(m.url) && TY.test(m.type)); const comp = compMagnets.find((m) => coreRe(m.url) && TY.test(m.type)) || compMagnets.find((m) => coreRe(m.url)); return { ...l, status: own ? "exists" : "gap", url: own?.url || null, competitorExample: comp ? { domain: comp.domain, url: comp.url, type: comp.type } : null }; });
    const vs = items.find((k) => /\bvs\b/.test(k.keyword)); const q1 = qs[0]; const q2 = qs[1];
    const social = [
      { platform: "LinkedIn", hook: q1 ? `"${blogTitle(q1, H)}" is one of the most-asked ${H.toLowerCase()} questions. Here's a clear answer in three points.` : `What teams should know about ${H.toLowerCase()} before they commit. Three points from our guide.`, links: pillarSlug, keyword: q1?.keyword || c.head.keyword },
      { platform: "X", hook: vs ? `${blogTitle(vs, H).replace(/: Key Differences$/, "")}: the differences that matter in practice. Thread.` : `${H} in 5 posts: what it is, when to use it, and what to avoid. Thread.`, links: vs ? `${pillarSlug}/${slugify(vs.keyword)}` : pillarSlug, keyword: vs?.keyword || c.head.keyword },
      { platform: "LinkedIn", hook: `Free ${leadMagnets[0].type.toLowerCase()}: ${leadMagnets[0].title}. Built for teams researching "${leadMagnets[0].captures}".`, links: "lead magnet", keyword: leadMagnets[0].captures },
      ...(q2 ? [{ platform: "X", hook: `${blogTitle(q2, H)} Short answer below, full guide linked.`, links: `${pillarSlug}/${slugify(q2.keyword)}`, keyword: q2.keyword }] : []),
    ].map((s) => ({ ...s, status: "planned" }));
    return { id: `c${ci}`, name: H, keyword: c.head.keyword, size: items.length + 1, demand: Math.round([c.head, ...items].reduce((a, b) => a + (b.demand || 0), 0)), keywords: [c.head.keyword, ...items.map((k) => k.keyword)], pillar, blogs, leadMagnets, social, coverage: { exists: [pst, ...blogs].filter((x) => x.status === "exists").length, total: 1 + blogs.length } };
  }).sort((a, b) => b.demand - a.demand);
  const map = new Map(); out.forEach((c) => c.keywords.forEach((k) => map.set(k, c.name)));
  return { clusters: out, keywordCluster: Object.fromEntries(map) };
}

export const engineStatus = () => ({ brave: process.env.BRAVE_API_KEY ? braveState.status || "ready" : "no key", bing: bingState.status || "unused", duckduckgo: webState.status || "unused" });

export function ownDocsFrom(posts = [], allUrls = []) {
  return [...posts.map((p) => ({ url: p.url, text: norm(`${p.title} ${(p.headers || []).slice(0, 15).join(" ")}`) })), ...allUrls.slice(0, 20000).map((u) => ({ url: u, text: norm(slugText(u)) }))];
}
