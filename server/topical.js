// Topical Authority planner: per keyword -> AI answer engines (pluggable, Grok first), SERP (Serper/Brave/Bing/DDG),
// autocomplete questions, page-type classification of who ranks, and a grounded content strategy + cluster map.
// Everything in the strategy is derived from observed results; every claim carries the URLs it came from.
import * as cheerio from "cheerio";
import { safeFetchText, apiJson, FetchError, assertPublicUrl, BROWSER_UA } from "./net.js";
import { searchBrave, searchDDG, braveState, toks } from "./free.js";
import { ENGINES, activeEngines, grokJson } from "./engines.js";
import FENDRA_SNAPSHOT from "./fendra-sitemap.json" with { type: "json" };
// Accept the key as SERPER_API_KEY, or as SERPER (the name used on Render).
const SERPER_KEY = () => process.env.SERPER_API_KEY || process.env.SERPER || "";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const uniq = (a) => [...new Set(a)];
const hostOf = (u) => { try { return new URL(u).hostname.replace(/^www\./, "").toLowerCase(); } catch { return ""; } };
const rootOf = (h) => { const p = h.split("."); const two = p.length > 2 && /^(co|com|org|net|gov|ac)$/.test(p[p.length - 2]) ? 3 : 2; return p.slice(-two).join("."); };
const titleCase = (s) => String(s).replace(/\b([a-z])([a-z0-9]*)/g, (m, a, b) => (/^(vs|for|and|or|of|to|in|on|with|without|the|a|an|is)$/.test(m) ? m : a.toUpperCase() + b)).replace(/^./, (c) => c.toUpperCase()).replace(/\bSap\b/g, "SAP").replace(/\bP2p\b/g, "P2P").replace(/\bAp\b/g, "AP").replace(/\bErp\b/g, "ERP").replace(/\bS\/4hana\b/gi, "S/4HANA");
const slugify = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 70);
const clean = (s) => String(s || "").replace(/\s+/g, " ").trim();
const stem = (w) => (w.length > 4 && w.endsWith("s") && !w.endsWith("ss") ? w.slice(0, -1) : w);
const ktoks = (s) => uniq(toks(String(s).replace(/[-\/]/g, " ")).map(stem));
async function pool(items, n, fn) { const out = []; let i = 0; await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => { while (i < items.length) { const k = i++; out[k] = await fn(items[k], k); } })); return out; }
const BUA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0 Safari/537.36";

/* ================= SERP providers ================= */
export const serpState = { bing: { status: null, until: 0, queries: 0 }, serper: { status: null, queries: 0 }, ddg: { status: null } };
let bingLast = 0; let bingChain = Promise.resolve();
function bingSlot(ms = Number(process.env.BING_GAP_MS || 2500)) { const p = bingChain.then(async () => { const w = bingLast + ms - Date.now(); if (w > 0) await sleep(w); bingLast = Date.now(); }); bingChain = p.catch(() => {}); return p; }
function bingReal(h) { try { const u = new URL(h, "https://www.bing.com"); if (!/bing\.com$/.test(u.hostname)) return u.href; const enc = u.searchParams.get("u"); if (!enc) return null; const b = enc.replace(/^a1/, "").replace(/-/g, "+").replace(/_/g, "/"); return Buffer.from(b, "base64").toString("utf8"); } catch { return null; } }
const MUA = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1";
async function bingPage(q, first, signal, uas = [BUA, MUA]) {
  if (serpState.bing.status === "blocked" && Date.now() < serpState.bing.until) throw new FetchError("Bing paused after repeated empty pages (bot check), retry in a few minutes", "BLOCKED");
  let html = "";
  for (const ua of uas) {
    await bingSlot(); serpState.bing.queries++;
    try { const r = await fetch("https://www.bing.com/search?" + new URLSearchParams({ q, setlang: "en", cc: "us", count: "10", ...(first > 1 ? { first: String(first) } : {}) }), { signal: AbortSignal.any([signal, AbortSignal.timeout(12000)].filter(Boolean)), headers: { "user-agent": ua, "accept-language": "en-US,en;q=0.9", accept: "text/html" } }); if (r.ok) html = await r.text(); }
    catch (e) { if (signal?.aborted) throw new FetchError("aborted", "ABORTED"); }
    if (/class="b_algo"/.test(html)) break;
  }
  if (!/class="b_algo"/.test(html)) { serpState.bing.fails = (serpState.bing.fails || 0) + 1; if (serpState.bing.fails >= 3) { serpState.bing.status = "blocked"; serpState.bing.until = Date.now() + 2 * 60000; serpState.bing.fails = 0; } throw new FetchError("Bing returned an empty results page (soft bot block)", "BLOCKED"); }
  serpState.bing.status = "ok"; serpState.bing.fails = 0;
  const $ = cheerio.load(html); const organic = [];
  $("li.b_algo").each((_, el) => {
    const a = $(el).find("h2 a").first(); const url = bingReal(a.attr("href")); if (!url || !/^https?:\/\//.test(url)) return;
    organic.push({ title: clean(a.text()), url, snippet: clean($(el).find(".b_caption p, .b_lineclamp2, .b_lineclamp3, .b_lineclamp4, .b_algoSlug").first().text()).slice(0, 320) });
  });
  const related = uniq($(".b_rs li a, #brsv3 a, .b_rrsr a").map((_, a) => clean($(a).text())).get().filter((x) => x && x.length < 90));
  const paa = uniq($(".df_qntext, [data-tag='RelatedQnA.Item'] .b_1linetrunc, .rqnaContainer .b_1linetrunc").map((_, a) => clean($(a).text())).get().filter((x) => x && x.length < 140));
  return { organic, related, paa };
}
async function serpBing(q, { signal, max, uas }) {
  const p1 = await bingPage(q, 1, signal, uas); let organic = p1.organic;
  if (serpRelevance(q, organic).share < 0.4) return { engine: "bing", label: "Bing (HTML, best effort)", organic, paa: [], related: [], aiOverview: null };
  if (max > 10 && serpRelevance(q, organic).share >= 0.4) { try { const p2 = await bingPage(q, 11, signal, uas); const seen = new Set(organic.map((o) => o.url)); organic = organic.concat(p2.organic.filter((o) => !seen.has(o.url))); } catch (e) { if (e.code === "ABORTED") throw e; } }
  return { engine: "bing", label: "Bing (HTML, best effort)", organic: organic.slice(0, max), paa: p1.paa.map((q) => ({ question: q, source: "bing" })), related: p1.related, aiOverview: null };
}
async function serpSerper(q, { signal, max }) {
  const r = await apiJson("https://google.serper.dev/search", { method: "POST", signal, timeout: 15000, headers: { "content-type": "application/json", "x-api-key": SERPER_KEY() }, body: JSON.stringify({ q, num: max, gl: process.env.SERP_GL || "us", hl: "en" }) });
  serpState.serper.queries++;
  if (!r.ok) { const msg = String(r.json?.message || r.json?.error || "").slice(0, 120); serpState.serper.status = r.status === 401 || r.status === 403 ? "auth" : r.status === 429 ? "quota" : "error"; const reason = serpState.serper.status === "auth" ? "key rejected (HTTP " + r.status + ")" : serpState.serper.status === "quota" ? "quota or rate limit (HTTP 429)" : "HTTP " + r.status; throw new FetchError("Serper " + reason + (msg ? ": " + msg : ""), serpState.serper.status.toUpperCase(), r.status); }
  serpState.serper.status = "ok"; let j = r.json || {};
  if (max > 10 && (j.organic || []).length < max) {
    try {
      const r2 = await apiJson("https://google.serper.dev/search", { method: "POST", signal, timeout: 15000, headers: { "content-type": "application/json", "x-api-key": SERPER_KEY() }, body: JSON.stringify({ q, num: 10, page: 2, gl: process.env.SERP_GL || "us", hl: "en" }) });
      serpState.serper.queries++;
      if (r2.ok && Array.isArray(r2.json?.organic)) { const seen = new Set((j.organic || []).map((o) => o.link)); j = { ...j, organic: [...(j.organic || []), ...r2.json.organic.filter((o) => !seen.has(o.link))] }; }
    } catch (e) { if (signal?.aborted) throw e; }
  }
  const ao = j.aiOverview || j.ai_overview || null;
  return {
    engine: "serper", label: "Google via Serper.dev",
    organic: (j.organic || []).map((o) => ({ title: clean(o.title), url: o.link, snippet: clean(o.snippet).slice(0, 320), date: o.date || null })).slice(0, max),
    paa: (j.peopleAlsoAsk || []).map((p) => ({ question: p.question, answer: clean(p.snippet).slice(0, 300), url: p.link || null, source: "google-paa" })),
    related: (j.relatedSearches || []).map((x) => x.query).filter(Boolean),
    answerBox: j.answerBox ? { title: j.answerBox.title, snippet: j.answerBox.snippet || j.answerBox.answer, url: j.answerBox.link } : null,
    aiOverview: ao ? { text: clean(typeof ao === "string" ? ao : ao.text || (ao.text_blocks || []).map((b) => b.snippet || b.text || "").join(" ")).slice(0, 2000), references: (ao.references || ao.sources || []).map((s) => ({ url: s.link || s.url, title: s.title || "" })).filter((s) => s.url) } : null,
  };
}
async function serpBrave(q, { signal, max }) {
  const res = await searchBrave(q, { signal, recent: false });
  return { engine: "brave", label: "Brave Search API", organic: res.slice(0, max).map((r) => ({ title: r.title, url: r.url, snippet: r.text.slice(0, 320) })), paa: [], related: [], aiOverview: null };
}
async function serpMojeek(q, { signal, max }) {
  let html = "";
  try { const r = await fetch("https://www.mojeek.com/search?" + new URLSearchParams({ q }), { signal: AbortSignal.any([signal, AbortSignal.timeout(12000)].filter(Boolean)), headers: { "user-agent": BUA, "accept-language": "en-US,en;q=0.9", accept: "text/html" } }); if (r.ok) html = await r.text(); }
  catch (e) { if (signal?.aborted) throw new FetchError("aborted", "ABORTED"); }
  const $ = cheerio.load(html); const organic = [];
  $("ul.results-standard > li").each((_, el) => { const a = $(el).find("h2 a, a.title").first(); const url = a.attr("href"); if (!url || !/^https?:\/\//.test(url)) return; organic.push({ title: clean(a.text()), url, snippet: clean($(el).find("p.s").first().text()).slice(0, 320) }); });
  if (!organic.length) throw new FetchError("Mojeek returned no parsable results (likely a bot check)", "BLOCKED");
  return { engine: "mojeek", label: "Mojeek (HTML, best effort)", organic: organic.slice(0, max), paa: [], related: [], aiOverview: null };
}
async function serpDDG(q, { signal, max }) {
  const res = await searchDDG(q, { signal, recent: false });
  return { engine: "duckduckgo", label: "DuckDuckGo (HTML, best effort)", organic: res.slice(0, max).map((r) => ({ title: r.title, url: r.url, snippet: r.text })), paa: [], related: [], aiOverview: null };
}
// Free HTML engines sometimes answer bots with unrelated "decoy" results (e.g. lyrics or dictionary pages),
// so every SERP must pass a relevance check before it is used.
export function serpRelevance(q, organic) {
  const kt = ktoks(q); if (!kt.length) return { share: 1, relevant: organic.length };
  const need = Math.max(1, Math.ceil(kt.length * 0.6));
  const top = organic.slice(0, 10);
  const rel = top.filter((o) => { let path = ""; try { path = decodeURIComponent(new URL(o.url).pathname + " " + new URL(o.url).hostname); } catch {} const t = ktoks(o.title + " " + o.snippet + " " + path.replace(/[-_/.]/g, " ")); return kt.filter((x) => t.includes(x)).length >= need; }).length;
  return { share: top.length ? rel / top.length : 0, relevant: rel };
}
export async function getSerp(q, { signal, max = 20 }) {
  const attempts = [];
  if (!SERPER_KEY()) attempts.push({ source: "Serper.dev (Google)", reason: "no key", detail: "neither SERPER_API_KEY nor SERPER is set on the server" });
  else if (serpState.serper.status === "auth") attempts.push({ source: "Serper.dev (Google)", reason: "key rejected", detail: "Serper rejected the API key" });
  const braveNoKey = !process.env.BRAVE_API_KEY;
  const order = [SERPER_KEY() && serpState.serper.status !== "auth" && ["Serper", serpSerper], process.env.BRAVE_API_KEY && braveState.status !== "auth" && ["Brave", serpBrave], ["Bing", (q, o) => serpBing(q, { ...o, uas: [BUA] })], ["Bing mobile", (q, o) => serpBing(q, { ...o, uas: [MUA] })], ["DuckDuckGo", serpDDG], ["Mojeek", serpMojeek]].filter(Boolean);
  const errs = [];
  const minShare = Number(process.env.SERP_MIN_RELEVANCE || 0.4);
  for (const [name, fn] of order) {
    const label = { Serper: "Serper.dev (Google)", Brave: "Brave Search API", Bing: "Bing (HTML)", "Bing mobile": "Bing mobile (HTML)", DuckDuckGo: "DuckDuckGo (HTML)", Mojeek: "Mojeek (HTML)" }[name] || name;
    try {
      const r = await fn(q, { signal, max });
      if (!r.organic.length) { errs.push(name + ": 0 results"); attempts.push({ source: label, reason: "0 results", detail: "the source answered but listed no organic results" }); continue; }
      const rel = serpRelevance(q, r.organic);
      if (rel.share < minShare && !/Serper|Brave/.test(name)) { errs.push(name + ": decoy/irrelevant results rejected (" + rel.relevant + " of " + Math.min(10, r.organic.length) + " on-topic)"); attempts.push({ source: label, reason: "irrelevant results rejected", detail: "only " + rel.relevant + " of " + Math.min(10, r.organic.length) + " results were about the keyword (bot decoy page)" }); continue; }
      return { ...r, relevance: rel, fallbacks: errs, attempts: [...attempts, { source: label, reason: "ok", detail: r.organic.length + " results" }] };
    } catch (e) {
      if (e.code === "ABORTED" || signal?.aborted) throw e;
      const m = String(e.message || "");
      const reason = /429|quota|rate limit/i.test(m) || e.code === "RATE_LIMITED" ? "quota / rate limit" : /key rejected|401|403|auth/i.test(m) || e.code === "AUTH" ? "key rejected" : /bot|blocked|captcha|empty results/i.test(m) || e.code === "BLOCKED" ? "blocked" : /timed out|timeout/i.test(m) ? "timed out" : "error";
      errs.push(name + ": " + m); attempts.push({ source: label, reason, detail: m.slice(0, 160) });
    }
  }
  if (braveNoKey) attempts.push({ source: "Brave Search API", reason: "no key", detail: "BRAVE_API_KEY is not set on the server" });
  return { engine: "unavailable", label: "No search engine reachable", organic: [], paa: [], related: [], aiOverview: null, fallbacks: errs, attempts };
}

/* ================= Autocomplete (Google + Bing suggest) ================= */
const SUG = new Map();
const SUGGEST = {
  google: async (q, s) => { const r = await fetch("https://suggestqueries.google.com/complete/search?client=firefox&hl=en&q=" + encodeURIComponent(q), { signal: AbortSignal.any([s, AbortSignal.timeout(7000)].filter(Boolean)), headers: { "user-agent": BUA } }); if (!r.ok) throw new Error("HTTP " + r.status); return JSON.parse(await r.text())[1] || []; },
  bing: async (q, s) => { const r = await fetch("https://api.bing.com/osjson.aspx?query=" + encodeURIComponent(q), { signal: AbortSignal.any([s, AbortSignal.timeout(7000)].filter(Boolean)), headers: { "user-agent": BUA } }); if (!r.ok) throw new Error("HTTP " + r.status); return JSON.parse(await r.text())[1] || []; },
};
const Q_PRE = ["what is", "how to", "how does", "why", "is", "can", "best"]; const Q_SUF = ["vs", "for", "process", "steps", "examples", "software"];
export const suggestState = { google: "unused", bing: "unused" };
export async function questionsFor(kw, { signal }) {
  const qs = [kw, ...Q_PRE.map((m) => m + " " + kw), ...Q_SUF.map((m) => kw + " " + m)];
  const found = new Map();
  for (const [eng, fn] of Object.entries(SUGGEST)) {
    let fails = 0;
    await pool(qs, 3, async (q) => {
      if (signal?.aborted || fails >= 3) return;
      const ck = eng + "|" + q; let list = SUG.get(ck);
      if (!list) { try { list = await fn(q, signal); SUG.set(ck, list); suggestState[eng] = "ok"; } catch { fails++; if (fails >= 3) suggestState[eng] = "blocked"; return; } await sleep(120); }
      list.slice(0, 10).forEach((raw, i) => { const k = clean(String(raw).toLowerCase()); if (!k || k === kw.toLowerCase() || k.length > 110 || /[^\x00-\x7f]/.test(k)) return; const e = found.get(k) || { text: k, engines: new Set(), w: 0, mod: q === kw ? "" : q.replace(kw, "").trim() }; e.engines.add(eng); e.w += 1 - i / 12; found.set(k, e); });
    });
  }
  const kt = ktoks(kw);
  const all = [...found.values()].filter((e) => { const t = ktoks(e.text); return kt.filter((x) => t.includes(x)).length >= Math.min(2, kt.length); })
    .map((e) => ({ text: e.text, engines: [...e.engines], weight: Math.round(e.w * 10) / 10, modifier: e.mod, question: /^(what|how|why|is|can|does|do|are|which|when|where|who|should)\b/.test(e.text) }))
    .sort((a, b) => b.weight - a.weight);
  return { questions: all.filter((x) => x.question).slice(0, 25), expansions: all.filter((x) => !x.question).slice(0, 30) };
}

/* ================= Page reading + classification ================= */
const fetchCache = new Map();
export async function readPage(url, { signal }) {
  if (fetchCache.has(url)) return fetchCache.get(url);
  const p = (async () => {
    try {
      const { text, finalUrl, contentType } = await safeFetchText(url, { signal, timeout: 10000, accept: "text/html" });
      if (!/html/i.test(contentType) && !/<html/i.test(text.slice(0, 2000))) return { ok: false, error: "not html (" + (contentType || "unknown") + ")" };
      const $ = cheerio.load(text);
      const types = new Set();
      $('script[type="application/ld+json"]').each((_, s) => { try { const walk = (o) => { if (!o || typeof o !== "object") return; if (Array.isArray(o)) return o.forEach(walk); const t = o["@type"]; (Array.isArray(t) ? t : [t]).filter(Boolean).forEach((x) => types.add(String(x))); if (o["@graph"]) walk(o["@graph"]); }; walk(JSON.parse($(s).html())); } catch {} });
      $("script, style, noscript, svg, nav, footer, header, form, iframe").remove();
      const heads = (sel) => $(sel).map((_, e) => clean($(e).text())).get().filter((x) => x && x.length > 2 && x.length < 140);
      const body = clean($("main").text() || $("article").text() || $("body").text());
      const paras = $("p").map((_, e) => clean($(e).text())).get().filter((x) => x.length > 60 && x.length < 900).slice(0, 60);
      return { ok: true, finalUrl, title: clean($("title").first().text()).slice(0, 200), h1: heads("h1").slice(0, 2), h2: uniq(heads("h2")).slice(0, 30), h3: uniq(heads("h3")).slice(0, 40), words: body.split(" ").length, schema: [...types].slice(0, 12), tables: $("table").length, lists: $("ol, ul").length, paras, date: $('meta[property="article:published_time"]').attr("content") || $('meta[property="article:modified_time"]').attr("content") || $("time[datetime]").first().attr("datetime") || null };
    } catch (e) { return { ok: false, error: e.message }; }
  })();
  fetchCache.set(url, p); if (fetchCache.size > 400) fetchCache.delete(fetchCache.keys().next().value);
  return p;
}

const FORUM = /(^|\.)(reddit\.com|quora\.com|stackoverflow\.com|stackexchange\.com|community\.sap\.com|answers\.sap\.com|spiceworks\.com|tek-tips\.com)$/;
const REVIEW = /(^|\.)(g2\.com|capterra\.com|gartner\.com|trustradius\.com|softwareadvice\.com|getapp\.com|peerspot\.com|selecthub\.com|softwareconnect\.com|technologyevaluation\.com)$/;
const VIDEO = /(^|\.)(youtube\.com|youtu\.be|vimeo\.com)$/;
const ENCYC = /(^|\.)(wikipedia\.org|investopedia\.com|techtarget\.com|britannica\.com)$/;
const TRAINING = /(^|\.)(guru99\.com|tutorialspoint\.com|udemy\.com|coursera\.org|learning\.sap\.com|erp-information\.com|sapspot\.com|saponlinetutorials\.com|stechies\.com|zarantech\.com|sap-tutorials\.com|geeksforgeeks\.org)$/;
const DOCS = /(^|\.)(help\.sap\.com|docs\.|learn\.microsoft\.com|support\.)/;
const NEWS = /(^|\.)(reuters\.com|forbes\.com|cnbc\.com|bloomberg\.com|businesswire\.com|prnewswire\.com|globenewswire\.com|zdnet\.com|cio\.com|spendmatters\.com|supplychaindive\.com)$/;
const INDUSTRY = /\b(manufacturing|retail|healthcare|hospital|construction|hospitality|education|higher ed|government|public sector|logistics|automotive|pharma|life sciences|oil and gas|energy|utilities|banking|insurance|real estate|nonprofit|distribution|wholesale|food and beverage|cpg|smb|small business|mid-?market)\b/i;
export function classifyPage(r, page) {
  const h = hostOf(r.url); const u = r.url.toLowerCase(); let path = ""; try { path = new URL(r.url).pathname.toLowerCase(); } catch {}
  const t = (r.title + " " + (page?.h1?.[0] || "")).toLowerCase(); const schema = (page?.schema || []).join(" ");
  const out = (type, why) => ({ type, why });
  if (VIDEO.test(h)) return out("video", "video host");
  if (FORUM.test(h) || /\/(forum|forums|community|questions|thread|discussion)s?\//.test(path)) return out("forum / community", "community/Q&A site");
  if (REVIEW.test(h)) return out("review site / directory", "software review/directory site");
  if (/\b(vs\.?|versus|alternatives?|compared?|comparison|competitors)\b/.test(t) || /-vs-|alternatives|comparison|compare/.test(path) || /\b(best|top \d+)\b.*\b(software|tools|solutions|platforms|vendors|systems)\b/.test(t)) return out("comparison / alternatives", "title/URL compares options");
  if (DOCS.test(h)) return out("documentation", "docs/help site");
  if (/\b(template|checklist|ebook|e-book|whitepaper|white paper|calculator|toolkit|download)\b/.test(t) || /\.pdf($|\?)/.test(u) || /\/(templates?|ebooks?|whitepapers?|downloads?)\//.test(path)) return out("template / lead magnet", "downloadable/template asset");
  if (/\/(case-stud|customer-stor|customers\/)/.test(path) || /\bcase study\b/.test(t)) return out("case study", "case study URL/title");
  if (ENCYC.test(h) || /\/(glossary|definition|definitions|terms|dictionary|wiki)\//.test(path) || /^what (is|are)\b/.test(t) || /\b(definition|meaning|defined)\b/.test(t) || /what-is|what-are/.test(path) || schema.includes("DefinedTerm")) return out("glossary / definition", "definition-led title/URL");
  if (TRAINING.test(h) || /\b(tutorial|t-?codes?|tcodes?|training|course|certification|step[- ]by[- ]step|configuration|config)\b/.test(t)) return out("tutorial / training", "tutorial/training content");
  if (DOCS.test(h) || /\/(docs|documentation|help|kb|knowledge-base)\//.test(path)) return out("documentation", "docs/help URL");
  if (/\b(how to|guide|steps|process|explained|cycle|overview|best practices|tips|workflow)\b/.test(t)) return out("how-to / guide", "guide/how-to title");
  if (/\/(industr(y|ies)|use-cases?)\//.test(path) || (INDUSTRY.test(t) && /\b(for|in)\b/.test(t))) return out("industry / use-case page", "industry/use-case page");
  if (NEWS.test(h) || /\/(news|press|press-releases?)\//.test(path)) return out("news", "news/press");
  if (/\/(products?|solutions?|software|platform|features?|pricing|modules?|capabilities)(\/|$)/.test(path) || /SoftwareApplication|Product\b/.test(schema)) return out("vendor product page", "product/solution URL");
  if (/\/(blog|blogs|insights|resources|articles?|posts?|learn|library|hub)\//.test(path) || /Article|BlogPosting/.test(schema)) return out("blog article", "blog/resource URL");
  if (path.split("/").filter(Boolean).length <= 1) return out("vendor product page", "top-level page on a vendor site");
  return out("blog article", "default (editorial page)");
}

/* ================= Brands ================= */
const KNOWN = ["SAP", "SAP Ariba", "SAP Concur", "SAP Fieldglass", "SAP S/4HANA", "Oracle", "Oracle NetSuite", "NetSuite", "Microsoft Dynamics", "Workday", "Coupa", "Basware", "Tipalti", "Stampli", "Medius", "Esker", "Kofax", "Tungsten Automation", "Zycus", "Jaggaer", "Ivalua", "GEP", "Vic.ai", "Ramp", "Brex", "BILL", "Bill.com", "Precoro", "Procurify", "Tradeshift", "Taulia", "Billtrust", "AvidXchange", "Yooz", "Rossum", "ABBYY", "UiPath", "OpenText", "Vendr", "Spendesk", "Pleo", "Payhawk", "Amazon Business", "Infor", "Epicor", "Sage", "QuickBooks", "Xero", "Fendra", "Proactis", "Synertrade", "Corcentric", "Emburse", "Airbase", "Fairmarkit", "Globality", "Keelvar", "Sievo", "Simfoni", "Suplari", "Levelpath", "Omnea", "Tonkean", "Deloitte", "Accenture", "KPMG", "PwC", "IBM", "Capgemini", "Infosys", "TCS", "Wipro", "Gartner", "Forrester", "Hackett Group", "APQC", "Doxis", "Serrala", "Kissflow", "Planergy", "Volopay", "Paystand", "Bottomline", "HighRadius", "Ardent Partners", "Spend Matters", "Celonis", "Signavio"];
const reEsc = (s) => s.replace(/[.*+?^$\x7b\x7d()|[\]\\]/g, "\\$&");
export function brandsIn(text, extra = []) {
  const T = " " + String(text || "") + " ";
  const cands = uniq([...KNOWN, ...extra]).filter((b) => b && b.length > 1);
  const hits = new Map();
  for (const b of cands) { const n = (T.match(new RegExp("(?<![A-Za-z0-9])" + reEsc(b) + "(?![A-Za-z0-9])", b.length <= 4 ? "g" : "gi")) || []).length; if (n) hits.set(b, n); }
  return [...hits.entries()].sort((a, b) => b[1] - a[1]).map(([name, count]) => ({ name, count }));
}
const GENERIC_HOST = /^(wikipedia|investopedia|youtube|reddit|quora|linkedin|medium|google|bing|amazon|forbes|techtarget|guru99|tutorialspoint|udemy|coursera)$/i;
const brandFromHost = (h) => { const r = rootOf(h).split(".")[0]; if (!r || GENERIC_HOST.test(r) || /-/.test(r)) return null; return r.length <= 3 ? r.toUpperCase() : r.charAt(0).toUpperCase() + r.slice(1); };

/* ================= AI answers ================= */
const AI_PROMPT = (kw) => "A B2B buyer typed this into an AI search engine: \"" + kw + "\". Answer it the way you normally would for that searcher, using live web search. Name the specific companies, products and sources you rely on, and cite your sources inline.";
function sentences(t) { return String(t).split(/(?<=[.!?])\s+(?=[A-Z0-9])/).map(clean).filter((s) => s.length > 50 && s.length < 360); }
export function fallbackAnswer(kw, pages) {
  const kt = ktoks(kw); const picked = []; const scored = [];
  pages.forEach((p, idx) => { if (!p.page?.ok) return; for (const s of sentences((p.page.paras || []).join(" ")).slice(0, 80)) { const st = ktoks(s); const ov = kt.filter((x) => st.includes(x)).length / Math.max(1, kt.length); const defn = /\b(is|are|refers to|means|involves|consists of|is the process)\b/i.test(s) ? 0.25 : 0; const sc = ov + defn + (1 - Math.min(idx, 9) / 10) * 0.3 - (/cookie|subscribe|newsletter|sign up|click here|privacy|get expert|learn more|discover|download|contact us|our (team|experts)|\?$/i.test(s) ? 1 : 0); if (ov >= 0.5 && (defn || ov >= 0.67)) scored.push({ s, sc, idx, url: p.url, domain: p.domain }); } });
  scored.sort((a, b) => b.sc - a.sc);
  const usedPages = new Set();
  for (const x of scored) { if (picked.length >= 5) break; if (usedPages.has(x.idx)) continue; usedPages.add(x.idx); picked.push(x); }
  return { text: picked.map((x, i) => x.s + " [" + (i + 1) + "]").join(" "), sources: picked.map((x) => ({ url: x.url, title: pages[x.idx].title, domain: x.domain })) };
}
export async function aiAnswers(kw, { signal, pages, serp, log, ref }) {
  const engines = activeEngines(); const out = [];
  const extra = uniq([...(serp.organic || []).map((o) => brandFromHost(hostOf(o.url))), ref.brand].filter(Boolean));
  const fl = (brands, cites) => ({ mentioned: !!ref.brand && brands.some((b) => b.name.toLowerCase() === ref.brand.toLowerCase()), cited: !!ref.root && cites.some((c) => !!c.domain && rootOf(c.domain) === ref.root) });
  for (const id of engines) {
    const E = ENGINES[id];
    try {
      const r = await E.run(AI_PROMPT(kw), { signal });
      const cites = r.citations.map((c) => ({ ...c, domain: hostOf(c.url) })).filter((c) => c.domain);
      let brands = brandsIn(r.text, extra);
      if (id === "grok") {
        try { const j = await grokJson("Extract every company, vendor, product or brand named in the text. Return JSON {\"brands\":[{\"name\":string,\"count\":number}]}. Only names that literally appear in the text.", r.text.slice(0, 8000), { signal, maxTokens: 600 }); const m = new Map(brands.map((b) => [b.name.toLowerCase(), b])); (j.brands || []).filter((b) => b?.name && r.text.toLowerCase().includes(String(b.name).toLowerCase())).forEach((b) => { if (!m.has(b.name.toLowerCase())) m.set(b.name.toLowerCase(), { name: b.name, count: b.count || 1 }); }); brands = [...m.values()]; } catch {}
      }
      out.push({ engine: id, label: E.label, model: r.model, mode: "live", text: r.text.slice(0, 6000), citations: cites.slice(0, 30), brands: brands.slice(0, 25), fendra: fl(brands, cites) });
    } catch (e) {
      if (signal?.aborted) throw e;
      log?.("   ⚠ " + E.label + " failed for \"" + kw + "\": " + String(e.message).slice(0, 120), "warn");
      out.push({ engine: id, label: E.label, mode: "error", error: String(e.message).slice(0, 160), text: "", citations: [], brands: [] });
    }
  }
  if (serp.aiOverview?.text) {
    const cites = (serp.aiOverview.references || []).map((c) => ({ ...c, domain: hostOf(c.url) }));
    const brands = brandsIn(serp.aiOverview.text, extra);
    out.push({ engine: "google-ai-overview", label: "Google AI Overview (via Serper)", mode: "live", text: serp.aiOverview.text, citations: cites, brands, fendra: fl(brands, cites) });
  }
  if (!out.some((x) => x.mode === "live")) {
    const fb = fallbackAnswer(kw, pages);
    const brands = brandsIn(pages.filter((p) => p.page?.ok).slice(0, 6).map((p) => p.title + " " + (p.page.paras || []).slice(0, 25).join(" ")).join(" "), extra);
    out.push({ engine: "fallback", label: "AI engine: not connected (fallback)", mode: "fallback", note: "No AI answer engine key is set, so this is an extractive summary of the top-ranking pages: the material answer engines most likely draw from. It is not an AI engine's output.", text: fb.text, citations: fb.sources, brands: brands.slice(0, 20), fendra: fl(brands, fb.sources) });
  }
  return out;
}

/* ================= Strategy (deterministic, grounded) ================= */
const HEAD_NOISE = /^(table of contents|contents|related (posts|articles|resources)|share|subscribe|newsletter|about the author|author|conclusion|final thoughts|summary|faqs?|frequently asked questions|recent posts|you may also like|categories|tags|comments?|leave a reply|get started|contact us|book a demo|request a demo|key takeaways|in this article|introduction|resources|footer|menu|search|follow us|popular posts|latest posts|more from|read more|explore more|recommended|related|sources|references|stay (up to date|informed)|join|sign up|thank you|cookie|privacy|we value your privacy|ready to)\b/i;
function normHead(h) { return clean(h.replace(/^\d+[.)]\s*|^step \d+[:.]?\s*/i, "").replace(/[?:!]+$/, "")).toLowerCase(); }
export function themesFrom(pages, kw) {
  const kt = new Set(ktoks(kw)); const map = new Map();
  pages.forEach((p) => { if (!p.page?.ok) return; const seen = new Set(); for (const h of [...p.page.h2, ...p.page.h3.slice(0, 15)]) { const n = normHead(h); if (n.length < 4 || n.length > 90 || HEAD_NOISE.test(n)) continue; const all = ktoks(n); const key = all.filter((x) => !kt.has(x)).sort().join(" ") || all.sort().join(" "); if (!key || seen.has(key)) continue; seen.add(key); const e = map.get(key) || { label: h.replace(/[:]+$/, ""), key, domains: new Set(), urls: new Set() }; e.domains.add(p.domain); e.urls.add(p.url); map.set(key, e); } });
  const list = [...map.values()].sort((a, b) => b.domains.size - a.domains.size);
  const merged = [];
  for (const e of list) { const et = e.key.split(" "); const m = merged.find((x) => { const xt = x.key.split(" "); const ov = et.filter((t) => xt.includes(t)).length; return ov >= 1 && ov >= Math.min(2, et.length, xt.length); }); if (m) { e.domains.forEach((d) => m.domains.add(d)); e.urls.forEach((u) => m.urls.add(u)); } else merged.push({ ...e, domains: new Set(e.domains), urls: new Set(e.urls) }); }
  return merged.map((e) => ({ label: e.label, domains: [...e.domains], urls: [...e.urls].slice(0, 4), count: e.domains.size })).sort((a, b) => b.count - a.count);
}
export function intentOf(kw, typeShares) {
  const k = kw.toLowerCase(); const s = (t) => typeShares[t] || 0;
  if (/^(what (is|are)|define|definition|meaning)\b|\b(meaning|definition)\b/.test(k)) return { intent: "informational (definitional)", basis: "keyword modifier" };
  if (/\b(vs|versus|alternatives?|competitors?|compare|comparison|best|top \d+|reviews?)\b/.test(k)) return { intent: "commercial investigation", basis: "keyword modifier" };
  if (/\b(pricing|price|cost|demo|buy|vendors?|software|tools?|platform|solutions?)\b/.test(k)) return { intent: "commercial", basis: "keyword modifier" };
  if (/^(how|why|when|can|does|is)\b|\b(how to|steps|process|cycle|guide|tutorial|t-?codes?|configuration|setup|workflow)\b/.test(k)) return { intent: "informational (how-to)", basis: "keyword modifier" };
  if (s("vendor product page") + s("comparison / alternatives") + s("review site / directory") >= 0.5) return { intent: "commercial", basis: "SERP mix (vendor/comparison pages dominate)" };
  if (s("glossary / definition") >= 0.35) return { intent: "informational (definitional)", basis: "SERP mix (definition pages dominate)" };
  if (s("how-to / guide") + s("tutorial / training") + s("documentation") >= 0.4) return { intent: "informational (how-to)", basis: "SERP mix (guides/tutorials dominate)" };
  return { intent: "informational", basis: "SERP mix" };
}
export function recommendType(kw, tier, intent, shares, top) {
  if (!top.length) { const r = recommendType0(kw, tier, intent); return { ...r, why: r.why + " (No ranking data came back for this keyword, so this is based on the keyword's wording only.)" }; }
  return recommendType0(kw, tier, intent, shares, top);
}
function recommendType0(kw, tier, intent, shares = {}, top = []) {
  const k = kw.toLowerCase(); const s = (t) => shares[t] || 0; const pct = (t) => Math.round(s(t) * 100) + "%";
  const ev = (...ts) => top.slice(0, 10).filter((x) => ts.includes(x.type)).slice(0, 3).map((x) => x.domain);
  const pillarDepth = top.slice(0, 10).filter((x) => (x.words || 0) >= 2500 && (x.h2Count || 0) >= 6);
  const eg = (...ts) => { const d = ev(...ts); return d.length ? " (" + d.join(", ") + ")" : ""; };
  if (!top.length) { if (/\b(vs|versus|alternatives?|competitors?|compare|comparison)\b/.test(k)) return { type: "Comparison / alternatives page", why: "The keyword asks for options." }; if (/definitional/.test(intent)) return { type: "Glossary page", why: "The keyword asks for a definition." }; if (/how-to/.test(intent)) return { type: "How-to guide", why: "The keyword asks how something works." }; if (/commercial/.test(intent)) return { type: "Decision / evaluation page", why: "The keyword signals a buyer evaluating solutions." }; return { type: tier === "primary" ? "Pillar page" : "Supporting blog article", why: tier === "primary" ? "Primary head term." : "Supporting term." }; }
  if (/\b(vs|versus|alternatives?|competitors?|compare|comparison)\b/.test(k) || s("comparison / alternatives") >= 0.3) return { type: "Comparison / alternatives page", why: "Comparison pages are " + pct("comparison / alternatives") + " of the top 10" + eg("comparison / alternatives") + (/\b(vs|alternatives?|competitors?)\b/.test(k) ? ", and the keyword itself asks for options." : ".") };
  if (/\b(template|checklist|sample|calculator|format)\b/.test(k) || s("template / lead magnet") >= 0.25) return { type: "Template / lead magnet", why: "Searchers want a usable asset; template/download pages are " + pct("template / lead magnet") + " of the top 10" + eg("template / lead magnet") + "." };
  if (INDUSTRY.test(k) && /\b(for|in)\b/.test(k)) return { type: "Use-case / industry page", why: "The keyword names an industry or segment; industry pages are " + pct("industry / use-case page") + " of the top 10." };
  if (/definitional/.test(intent) || s("glossary / definition") >= 0.3) {
    if (tier === "primary" && pillarDepth.length >= 2) return { type: "Pillar page (definition-led)", why: "Definition pages are " + pct("glossary / definition") + " of the top 10, and " + pillarDepth.length + " ranking pages are long-form (2,500+ words, 6+ H2s: " + pillarDepth.slice(0, 3).map((x) => x.domain).join(", ") + "), so a definition-led pillar matches the depth." };
    return { type: "Glossary page", why: "Definition pages are " + pct("glossary / definition") + " of the top 10" + eg("glossary / definition") + "; a concise glossary entry linked into the pillar fits." };
  }
  if (s("vendor product page") + s("review site / directory") >= 0.4 || intent === "commercial") return { type: "Decision / evaluation page", why: "Vendor product and review pages are " + Math.round((s("vendor product page") + s("review site / directory")) * 100) + "% of the top 10" + eg("vendor product page", "review site / directory") + "; buyers are evaluating, so an evaluation page (criteria, fit, integration, proof) fits better than a blog post." };
  if (tier === "primary") return { type: "Pillar page", why: "Primary head term with mostly informational results (" + Object.entries(shares).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([t, v]) => t + " " + Math.round(v * 100) + "%").join(", ") + ")" + (pillarDepth.length ? "; " + pillarDepth.length + " long-form pages rank (" + pillarDepth.slice(0, 3).map((x) => x.domain).join(", ") + ")" : "") + ". A pillar that covers the whole topic anchors the cluster." };
  const howShare = s("how-to / guide") + s("tutorial / training") + s("documentation");
  if (howShare >= 0.35 || /how-to/.test(intent)) return { type: "How-to guide", why: "Guides, tutorials and docs are " + Math.round(howShare * 100) + "% of the top 10" + eg("how-to / guide", "tutorial / training", "documentation") + "." };
  return { type: "Supporting blog article", why: "Mixed editorial results; a focused supporting article linked to the pillar fits." };
}
const FACETS = ["process", "steps", "stages", "cycle", "documents", "t-codes", "transaction codes", "software", "automation", "benefits", "challenges", "best practices", "examples", "roles", "integration", "configuration", "costs", "pricing", "kpis", "metrics", "workflow", "tools", "vendors", "types", "features", "implementation", "controls", "compliance", "fraud", "exceptions", "tolerances", "audit", "approvals"];
export function facetsFrom(themes, questions, top) {
  const txt = [...themes.map((t) => t.label + " ".repeat(1)), ...questions.map((q) => q.text), ...top.slice(0, 10).map((x) => x.title)].join(" | ").toLowerCase().replace(/tcodes?|t codes?/g, "t-codes");
  return FACETS.map((f) => ({ f, n: (txt.match(new RegExp("\\b" + f.replace(/s$/, "") + "s?\\b", "g")) || []).length })).filter((x) => x.n >= 2).sort((a, b) => b.n - a.n).map((x) => x.f);
}
const joinNice = (a) => a.length <= 1 ? (a[0] || "") : a.slice(0, -1).join(", ") + " and " + a[a.length - 1];
const fcase = (f) => f === "t-codes" ? "T-Codes" : f === "kpis" ? "KPIs" : titleCase(f);
const cleanTheme = (l) => l.replace(/^(what|how|why) (is|are|does|do|to)\s+/i, "").replace(/[?:]+$/, "");
const TITLES = {
  "Pillar page": (K, th, b, fx) => K + ": " + (fx.length ? joinNice(fx.slice(0, 3).map(fcase)) : "The Complete Process"),
  "Pillar page (definition-led)": (K, th, b, fx) => "What Is " + K + "? " + (fx.length ? joinNice(fx.slice(0, 3).map(fcase)) : "Definition and Process"),
  "Glossary page": (K) => (/^what (is|are)/i.test(K) ? K.replace(/^what (is|are)/i, (m) => titleCase(m)) + "?" : "What Is " + K + "?") + " Definition and Example",
  "Comparison / alternatives page": (K, th, brands) => K + (brands.length ? ": " + brands.slice(0, 4).join(", ") + " Compared" : ": Options Compared"),
  "Decision / evaluation page": (K, th, b, fx) => K + ": How to Evaluate " + (fx.includes("software") || fx.includes("tools") ? "Software" : "Solutions") + (b.length ? " (" + b.slice(0, 3).join(", ") + ")" : ""),
  "How-to guide": (K, th, b, fx) => (/^how/i.test(K) ? K : K) + ": " + (fx.length ? joinNice(fx.slice(0, 3).map(fcase)) : "Step-by-Step Guide"),
  "Use-case / industry page": (K) => K,
  "Template / lead magnet": (K) => K + " (Template)",
  "Supporting blog article": (K, th, b, fx) => K + (fx.length ? ": " + joinNice(fx.slice(0, 2).map(fcase)) : ""),
};
const stripNum = (h) => clean(String(h).replace(/^\s*(\d+[.):]|step \d+[:.]?)\s*/i, ""));
export function outlineFor(kw, rec, themes, questions, paa, brands, refBrand, top = []) {
  const K = titleCase(kw); const out = []; const fx = facetsFrom(themes, questions, top);
  const add = (h2, basis, urls = []) => { if (out.some((o) => o.h2.toLowerCase() === h2.toLowerCase())) return; out.push({ h2, basis, urls }); };
  if (/Pillar|Glossary/i.test(rec.type) && !/^what (is|are)/i.test(kw)) add("What is " + kw + "?", "definition intent (SERP/questions)");
  if (/Comparison/.test(rec.type)) add("How the options were compared", "comparison pages in the SERP state their criteria");
  if (/Decision/.test(rec.type)) add("Evaluation criteria for " + kw, "commercial SERP: buyers evaluate vendors");
  const nTheme = /Glossary/.test(rec.type) ? 3 : 6;
  themes.filter((t) => t.count >= 2).slice(0, nTheme).forEach((t) => add(titleCase(stripNum(t.label)), "covered by " + t.count + " ranking pages: " + t.domains.slice(0, 3).join(", "), t.urls));
  if (out.length < 4) themes.slice(0, 4 - out.length + 1).forEach((t) => add(titleCase(stripNum(t.label)), "heading on " + t.domains[0], t.urls));
  if (/Comparison/.test(rec.type)) brands.slice(0, 5).forEach((b) => add(b + ": fit and limits", "brand named in AI answer / top pages"));
  const qs = [...paa.map((p) => ({ q: p.question, src: p.source === "google-paa" ? "Google People Also Ask" : "Bing related questions", url: p.url })), ...questions.slice(0, 10).map((q) => ({ q: q.text, src: "autocomplete (" + q.engines.join("+") + ")" }))];
  const kt0 = ktoks(kw); const seenExtra = [];
  const distinct = qs.filter((x) => { const qt = ktoks(x.q); const extra = qt.filter((w) => !kt0.includes(w) && !/^(what|how|why|does|do|is|are|can|which|when|where|who|should|work|works|mean)$/.test(w)); if (!extra.length) return false; const key = extra.sort().join(" "); if (seenExtra.some((e) => { const et = e.split(" "); return extra.filter((w) => et.includes(w)).length >= Math.max(1, Math.min(extra.length, et.length)); })) return false; seenExtra.push(key); return true; });
  const unanswered = distinct.filter((x) => { const qt = ktoks(x.q); return !themes.some((t) => { const tt = ktoks(t.label); return qt.filter((w) => tt.includes(w)).length >= Math.max(2, Math.min(3, qt.length - 1)); }); });
  unanswered.slice(0, 3).forEach((x) => add(x.q.charAt(0).toUpperCase() + x.q.slice(1) + (x.q.endsWith("?") ? "" : "?"), "no top page uses this as a heading; asked via " + x.src));
  if (refBrand) add("Where " + refBrand + " fits", "add only verified " + refBrand + " capabilities and proof; nothing generated");
  add("FAQ", "from People Also Ask / autocomplete questions");
  return { title: (TITLES[rec.type] || TITLES["Supporting blog article"])(K, themes.filter((t) => t.count >= 2), brands, fx), h2: out, unanswered: unanswered.slice(0, 6), facets: fx };
}
export function gapFor(kw, { top, themes, ai, ref, refMatches, outline }) {
  const g = []; const B = ref.brand || "The reference site";
  const inSerp = top.find((x) => x.isRef);
  g.push(!top.length ? { kind: "visibility", text: "Ranking visibility not measured: no search engine returned results for this keyword." } : inSerp ? { kind: "visibility", text: B + " ranks #" + inSerp.pos + " (" + inSerp.url + ")." } : { kind: "visibility", text: B + " is not in the top " + top.length + " results." });
  const live = ai.filter((a) => a.mode === "live");
  if (live.length) { const c = live.filter((a) => a.fendra?.cited || a.fendra?.mentioned); g.push({ kind: "ai", text: B + (c.length ? " is mentioned or cited by " + c.map((a) => a.label).join(", ") : " is not mentioned or cited by " + live.map((a) => a.label).join(", ")) + "." }); }
  else g.push({ kind: "ai", text: "AI answer visibility not measured (no AI engine key). The fallback shows the ranking pages answer engines most likely draw from." });
  g.push(refMatches.length ? { kind: "existing", text: B + " already has related pages: " + refMatches.slice(0, 3).map((m) => m.url).join(", ") + ". Update or expand rather than duplicate." } : { kind: "existing", text: "No matching page on " + (ref.host || "the reference site") + " (checked " + (ref.urlCount || 0) + " sitemap and homepage URLs)." });
  const stake = themes.filter((t) => t.count >= 3).slice(0, 5);
  if (stake.length) g.push({ kind: "table-stakes", text: "Sections most ranking pages include (3+ pages): " + stake.map((t) => "\"" + t.label + "\" (" + t.domains.slice(0, 3).join(", ") + ")").join("; ") + "." });
  if (outline.unanswered.length) g.push({ kind: "unanswered", text: "Questions searchers ask that no top page uses as a heading: " + outline.unanswered.slice(0, 4).map((q) => "\"" + q.q + "\"").join(", ") + "." });
  const read = top.filter((x) => x.read); if (read.length) {
    const faq = read.filter((x) => x.schema.some((s) => /FAQPage/.test(s))).length; const tbl = read.filter((x) => x.tables > 0).length;
    const words = read.map((x) => x.words).sort((a, b) => a - b); const med = words[Math.floor(words.length / 2)];
    g.push({ kind: "format", text: "Of " + read.length + " top pages read: median about " + med.toLocaleString("en-US") + " words, " + tbl + " use tables, " + faq + " have FAQ schema." + (faq === 0 ? " FAQ schema is an open format gap." : "") + (tbl <= 1 ? " Few use tables, so a comparison or step table would stand out." : "") });
  }
  return g;
}

/* ================= Reference site ================= */
export async function referenceProfile(input, { signal, log }) {
  const host = String(input || "").trim().replace(/^https?:\/\//i, "").replace(/\/.*$/, "").toLowerCase().replace(/^www\./, "");
  if (!host) return { host: "", brand: "", ok: false, urls: [], urlCount: 0 };
  assertPublicUrl("https://" + host + "/");
  const prof = { host, root: rootOf(host), brand: brandFromHost(host) || host.split(".")[0], ok: false, title: "", desc: "", h1: [], h2: [], urls: [], urlCount: 0 };
  const siteName = (h) => { const m = h.match(/<meta[^>]+property=["']og:site_name["'][^>]+content=["']([^"']+)["']/i) || h.match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:site_name["']/i); const n = m ? clean(m[1]) : ""; return n && n.length <= 30 && n.split(" ").length <= 3 ? n : ""; };
  try {
    const { text } = await safeFetchText("https://" + host + "/", { signal, timeout: 12000, accept: "text/html", ua: BROWSER_UA });
    const $ = cheerio.load(text);
    if (/sgcaptcha|captcha|challenge-platform/i.test(text) && !/<title>[^<]{3,}/i.test(text)) throw new Error("bot-check page returned (sitemap still used)");
    prof.ok = true; if (siteName(text)) prof.brand = siteName(text); prof.title = clean($("title").first().text()); prof.desc = clean($('meta[name="description"]').attr("content") || $('meta[property="og:description"]').attr("content") || "");
    prof.h1 = $("h1").map((_, e) => clean($(e).text())).get().filter(Boolean).slice(0, 3); prof.h2 = $("h2").map((_, e) => clean($(e).text())).get().filter((x) => x && x.length < 120).slice(0, 20);
    $("a[href]").each((_, a) => { try { const u = new URL($(a).attr("href"), "https://" + host + "/"); if (hostOf(u.href).endsWith(host)) prof.urls.push({ url: u.href.split("#")[0], text: clean($(a).text()).slice(0, 80) }); } catch {} });
  } catch (e) { log?.("   ⚠ Reference homepage: " + e.message, "warn"); }
  const locs = []; const smErrors = [];
  for (const sm of ["https://" + host + "/sitemap.xml", "https://" + host + "/sitemap_index.xml"]) {
    try { const { text } = await safeFetchText(sm, { signal, timeout: 10000, accept: "application/xml,text/xml", ua: BROWSER_UA }); const l = [...text.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/g)].map((m) => m[1]); if (/<sitemapindex/i.test(text)) { for (const child of l.slice(0, 8)) { try { const r = await safeFetchText(child, { signal, timeout: 10000, ua: BROWSER_UA }); locs.push(...[...r.text.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/g)].map((m) => m[1])); } catch (e) { smErrors.push(sm.replace("https://" + host, "") + ": " + e.message); } } } else locs.push(...l); if (locs.length) break; } catch (e) { smErrors.push(sm.replace("https://" + host, "") + ": " + e.message); }
  }
  if (!locs.length && prof.root === "fendra.com") { locs.push(...FENDRA_SNAPSHOT.urls); prof.sitemapSource = "bundled snapshot of fendra.com/sitemap.xml (" + FENDRA_SNAPSHOT.captured + "), live sitemap not reachable from this server" + (smErrors.length ? ": " + smErrors.join("; ") : ""); }
  else prof.sitemapSource = locs.length ? "live sitemap" : "none" + (smErrors.length ? " (" + smErrors.join("; ") + ")" : "");
  const seen = new Set(); prof.urls = [...prof.urls, ...locs.map((u) => ({ url: u, text: "" }))].filter((x) => !seen.has(x.url) && seen.add(x.url)).slice(0, 2000);
  prof.urlCount = prof.urls.length;
  return prof;
}
function refMatchesFor(kw, ref) {
  const kt = ktoks(kw); if (!kt.length || !ref.urls?.length) return [];
  return ref.urls.map((u) => { let path = ""; try { path = decodeURIComponent(new URL(u.url).pathname); } catch {} const t = ktoks(path.replace(/[-_/]/g, " ") + " " + u.text); const ov = kt.filter((x) => t.includes(x)).length; return { ...u, ov }; }).filter((x) => x.ov >= Math.max(2, Math.ceil(kt.length * 0.6))).sort((a, b) => b.ov - a.ov).slice(0, 5);
}

/* ================= Per-keyword analysis ================= */
export async function analyzeKeyword({ keyword, tier }, { signal, log, ref, max = 20, readN = 6, budget }) {
  const t0 = Date.now();
  const [serp, qs] = await Promise.all([getSerp(keyword, { signal, max }), questionsFor(keyword, { signal })]);
  if (serp.fallbacks?.length) log("   ↪ \"" + keyword + "\" search fallbacks: " + serp.fallbacks.join(" · ").slice(0, 220), "warn");
  const organic = serp.organic.map((o, i) => ({ ...o, pos: i + 1, domain: hostOf(o.url) })).filter((o) => o.domain);
  const n = Math.max(0, Math.min(readN, budget.left())); budget.take(n);
  const pages = await pool(organic.slice(0, n), 4, async (o) => ({ ...o, page: await readPage(o.url, { signal }) }));
  const pageBy = new Map(pages.map((p) => [p.url, p.page]));
  const top = organic.map((o) => { const pg = pageBy.get(o.url); const ok = !!pg?.ok; const c = classifyPage(o, ok ? pg : null); return { pos: o.pos, domain: o.domain, title: o.title, url: o.url, snippet: o.snippet, type: c.type, typeWhy: c.why, read: ok, words: ok ? pg.words : null, h2Count: ok ? pg.h2.length : null, h2: ok ? pg.h2.slice(0, 12) : [], schema: ok ? pg.schema : [], tables: ok ? pg.tables : 0, isRef: !!ref.root && rootOf(o.domain) === ref.root }; });
  const top10 = top.slice(0, 10); const shares = {}; top10.forEach((x) => { shares[x.type] = (shares[x.type] || 0) + 1 / Math.max(1, top10.length); });
  const ai = await aiAnswers(keyword, { signal, pages, serp, log, ref });
  const themes = themesFrom(pages, keyword);
  const { intent, basis } = intentOf(keyword, shares);
  const rec = recommendType(keyword, tier, intent, shares, top);
  const aiBrands = uniq(ai.flatMap((a) => a.brands.map((b) => b.name))).filter((b) => b.toLowerCase() !== (ref.brand || "").toLowerCase());
  const outline = outlineFor(keyword, rec, themes, qs.questions, serp.paa, aiBrands, ref.brand, top);
  const refMatches = refMatchesFor(keyword, ref);
  const gap = gapFor(keyword, { top, themes, ai, ref, refMatches, outline });
  const vendorShare = (shares["vendor product page"] || 0) + (shares["review site / directory"] || 0);
  const big = top10.filter((x) => /(^|\.)(sap\.com|oracle\.com|microsoft\.com|ibm\.com|wikipedia\.org|investopedia\.com|gartner\.com|g2\.com|techtarget\.com)$/.test(x.domain)).length;
  const difficulty = big >= 5 ? "hard" : big >= 3 || vendorShare >= 0.5 ? "medium" : "approachable";
  const tierW = { primary: 3, secondary: 2, tertiary: 1 }[tier] || 1;
  const refIn = top.some((x) => x.isRef);
  const demand = qs.questions.length + qs.expansions.length;
  const score = tierW * 2 + (refIn ? 0 : 2) + (refMatches.length ? 0 : 1) + (difficulty === "approachable" ? 2 : difficulty === "medium" ? 1 : 0) + Math.min(2, demand / 15);
  const priority = score >= 9 ? "High" : score >= 6.5 ? "Medium" : "Low";
  let strategy = { mode: "rules", intent, intentBasis: basis, pageType: rec.type, why: rec.why, title: outline.title, slug: "/" + slugify(keyword) + "/", outline: outline.h2, gap, difficulty, priority, priorityWhy: tier + " keyword" + (refIn ? "" : ", " + (ref.brand || "reference site") + " not ranking") + (refMatches.length ? ", existing page to update" : ", no existing page") + ", competition " + difficulty + ", " + demand + " autocomplete variations" };
  if (process.env.XAI_API_KEY) {
    try {
      const allowed = new Set([...top.map((x) => x.url), ...ai.flatMap((a) => a.citations.map((c) => c.url))]);
      const j = await grokJson("You are a B2B SEO content strategist. Use ONLY the observed data. Never invent statistics, customers or product capabilities. Every claim must reference one of the provided URLs. Return JSON: {\"intent\":string,\"pageType\":one of [Pillar page, Pillar page (definition-led), Glossary page, Decision / evaluation page, Comparison / alternatives page, How-to guide, Use-case / industry page, Template / lead magnet, Supporting blog article],\"why\":string,\"title\":string,\"outline\":[{\"h2\":string,\"basis\":string,\"urls\":[string]}],\"gap\":[{\"kind\":string,\"text\":string}]}",
        JSON.stringify({ keyword, tier, reference: { brand: ref.brand, host: ref.host, existingPages: refMatches.map((m) => m.url) }, serp: top10.map((x) => ({ pos: x.pos, domain: x.domain, title: x.title, url: x.url, type: x.type, words: x.words, h2: x.h2 })), questions: [...serp.paa.map((p) => p.question), ...qs.questions.slice(0, 10).map((q) => q.text)], ai: ai.map((a) => ({ engine: a.label, mode: a.mode, text: a.text.slice(0, 1500), citations: a.citations.slice(0, 10).map((c) => c.url), brands: a.brands.slice(0, 10).map((b) => b.name) })), rulesDraft: { pageType: rec.type, why: rec.why, outline: outline.h2.map((o) => o.h2) } }), { signal, maxTokens: 2000 });
      if (j && j.pageType && Array.isArray(j.outline) && j.outline.length >= 3) strategy = { ...strategy, mode: "grok", intent: j.intent || intent, pageType: j.pageType, why: j.why || rec.why, title: j.title || outline.title, outline: j.outline.slice(0, 12).map((o) => ({ h2: String(o.h2 || ""), basis: String(o.basis || ""), urls: (o.urls || []).filter((u) => allowed.has(u)) })), gap: Array.isArray(j.gap) && j.gap.length ? [...gap.slice(0, 3), ...j.gap.slice(0, 5).map((x) => ({ kind: String(x.kind || "ai"), text: String(x.text || "") }))] : gap, rulesDraft: { pageType: rec.type, why: rec.why } };
    } catch (e) { if (signal?.aborted) throw e; log("   ⚠ Grok strategy failed (" + String(e.message).slice(0, 80) + "); using rule-based strategy", "warn"); }
  }
  return { keyword, tier, ms: Date.now() - t0, serp: { engine: serp.engine, label: serp.label, fallbacks: serp.fallbacks || [], attempts: serp.attempts || [], answerBox: serp.answerBox || null, related: serp.related.slice(0, 12) }, top, typeShares: Object.fromEntries(Object.entries(shares).map(([k, v]) => [k, Math.round(v * 100)])), paa: serp.paa, questions: qs.questions, expansions: qs.expansions, ai, themes: themes.slice(0, 12), refMatches, strategy };
}

/* ================= Clusters + whole-set plan ================= */
export function buildPlan(results, ref) {
  const pillars = results.filter((r) => r.tier === "primary"); const rest = results.filter((r) => r.tier !== "primary");
  if (!pillars.length && rest.length) pillars.push(rest.shift());
  const urlSet = (r) => new Set(r.top.slice(0, 10).map((x) => x.url)); const domSet = (r) => new Set(r.top.slice(0, 10).map((x) => x.domain));
  const sim = (a, b) => { const at = ktoks(a.keyword), bt = ktoks(b.keyword); const jac = at.filter((x) => bt.includes(x)).length / Math.max(1, new Set([...at, ...bt]).size); const ua = urlSet(a), ub = urlSet(b); const su = [...ua].filter((x) => ub.has(x)).length; const da = domSet(a), db = domSet(b); const sd = [...da].filter((x) => db.has(x)).length; return { score: jac + 0.15 * su + 0.04 * sd, sharedUrls: su, sharedDomains: sd, jac }; };
  const clusters = pillars.map((p) => ({ pillar: p.keyword, pillarType: p.strategy.pageType, pillarTitle: p.strategy.title, pillarSlug: p.strategy.slug, priority: p.strategy.priority, members: [] }));
  for (const r of rest) { let best = null; pillars.forEach((p, i) => { const s = sim(r, p); if (!best || s.score > best.s.score) best = { i, s }; }); if (best) clusters[best.i].members.push({ keyword: r.keyword, tier: r.tier, pageType: r.strategy.pageType, title: r.strategy.title, slug: r.strategy.slug, priority: r.strategy.priority, fit: Math.round(best.s.score * 100) / 100, basis: "keyword overlap " + Math.round(best.s.jac * 100) + "%, " + best.s.sharedUrls + " shared ranking URLs, " + best.s.sharedDomains + " shared ranking domains" }); }
  const links = [];
  for (const c of clusters) {
    for (const m of c.members) { links.push({ from: m.slug, to: c.pillarSlug, anchor: c.pillar, kind: "supporting → pillar" }); links.push({ from: c.pillarSlug, to: m.slug, anchor: m.keyword, kind: "pillar → supporting" }); }
    for (let i = 0; i < c.members.length; i++) for (let j = i + 1; j < c.members.length; j++) { const a = results.find((r) => r.keyword === c.members[i].keyword), b = results.find((r) => r.keyword === c.members[j].keyword); const s = sim(a, b); if (s.sharedUrls >= 1 || s.jac >= 0.25 || s.sharedDomains >= 3) { links.push({ from: c.members[i].slug, to: c.members[j].slug, anchor: c.members[j].keyword, kind: "sibling" }); links.push({ from: c.members[j].slug, to: c.members[i].slug, anchor: c.members[i].keyword, kind: "sibling" }); } }
  }
  for (let i = 0; i < clusters.length; i++) for (let j = i + 1; j < clusters.length; j++) { const a = results.find((r) => r.keyword === clusters[i].pillar), b = results.find((r) => r.keyword === clusters[j].pillar); if (sim(a, b).score >= 0.2) { links.push({ from: clusters[i].pillarSlug, to: clusters[j].pillarSlug, anchor: clusters[j].pillar, kind: "pillar ↔ pillar" }); links.push({ from: clusters[j].pillarSlug, to: clusters[i].pillarSlug, anchor: clusters[i].pillar, kind: "pillar ↔ pillar" }); } }
  const domStats = new Map();
  results.forEach((r) => r.top.forEach((x) => { const e = domStats.get(x.domain) || { domain: x.domain, keywords: new Set(), positions: [], types: new Map(), top3: 0 }; e.keywords.add(r.keyword); e.positions.push(x.pos); e.types.set(x.type, (e.types.get(x.type) || 0) + 1); if (x.pos <= 3) e.top3++; domStats.set(x.domain, e); }));
  const domains = [...domStats.values()].map((e) => ({ domain: e.domain, keywords: e.keywords.size, appearances: e.positions.length, avgPos: Math.round((e.positions.reduce((a, b) => a + b, 0) / e.positions.length) * 10) / 10, bestPos: Math.min(...e.positions), top3: e.top3, mainType: [...e.types.entries()].sort((a, b) => b[1] - a[1])[0][0], isRef: !!ref.root && rootOf(e.domain) === ref.root })).sort((a, b) => b.keywords - a.keywords || a.avgPos - b.avgPos);
  const citeStats = new Map(); const brandStats = new Map();
  results.forEach((r) => r.ai.forEach((a) => { a.citations.forEach((c) => { const e = citeStats.get(c.url) || { url: c.url, domain: c.domain || hostOf(c.url), title: c.title || "", keywords: new Set(), engines: new Set() }; e.keywords.add(r.keyword); e.engines.add(a.label); citeStats.set(c.url, e); }); a.brands.forEach((b) => { const e = brandStats.get(b.name) || { name: b.name, keywords: new Set(), mentions: 0, modes: new Set() }; e.keywords.add(r.keyword); e.mentions += b.count || 1; e.modes.add(a.mode); brandStats.set(b.name, e); }); }));
  const citations = [...citeStats.values()].map((e) => ({ ...e, keywords: [...e.keywords], engines: [...e.engines] })).sort((a, b) => b.keywords.length - a.keywords.length);
  const brands = [...brandStats.values()].map((e) => ({ name: e.name, keywords: e.keywords.size, mentions: e.mentions, modes: [...e.modes] })).sort((a, b) => b.keywords - a.keywords || b.mentions - a.mentions);
  const typeMix = {}; results.forEach((r) => r.top.slice(0, 10).forEach((x) => { typeMix[x.type] = (typeMix[x.type] || 0) + 1; }));
  const recMix = {}; results.forEach((r) => { recMix[r.strategy.pageType] = (recMix[r.strategy.pageType] || 0) + 1; });
  const P = { High: 0, Medium: 1, Low: 2 };
  const pages = results.map((r) => { const c = clusters.find((c) => c.pillar === r.keyword || c.members.some((m) => m.keyword === r.keyword)); return { keyword: r.keyword, tier: r.tier, cluster: c?.pillar || "", role: c?.pillar === r.keyword ? "pillar" : "supporting", pageType: r.strategy.pageType, title: r.strategy.title, slug: r.strategy.slug, priority: r.strategy.priority, difficulty: r.strategy.difficulty, existing: r.refMatches[0]?.url || "", action: r.refMatches.length ? "update / expand existing page" : "create new page", intent: r.strategy.intent, refRank: r.top.find((x) => x.isRef)?.pos || null }; })
    .sort((a, b) => P[a.priority] - P[b.priority] || (a.role === "pillar" ? -1 : 1) - (b.role === "pillar" ? -1 : 1));
  const aiLive = results.some((r) => r.ai.some((a) => a.mode === "live"));
  const refSerp = results.filter((r) => r.top.some((x) => x.isRef)).length; const serpMeasured = results.filter((r) => r.top.length).length; const refAi = results.filter((r) => r.ai.some((a) => a.mode === "live" && (a.fendra?.cited || a.fendra?.mentioned))).length;
  const topTypes = Object.entries(typeMix).sort((a, b) => b[1] - a[1]); const totalTop = topTypes.reduce((a, b) => a + b[1], 0) || 1;
  const B = ref.brand || "The reference site";
  const gist = [
    "Analysed " + results.length + " keyword" + (results.length === 1 ? "" : "s") + " (" + ["primary", "secondary", "tertiary"].map((t) => results.filter((r) => r.tier === t).length + " " + t).join(", ") + ") with " + uniq(results.map((r) => r.serp.label)).join(" / ") + ".",
    domains.length ? "Most visible domains: " + domains.slice(0, 5).map((d) => d.domain + " (" + d.keywords + " keyword" + (d.keywords > 1 ? "s" : "") + ", avg #" + d.avgPos + ")").join(", ") + "." : "No ranking data came back.",
    topTypes.length ? "What fills the top 10: " + topTypes.slice(0, 4).map(([t, n]) => t + " " + Math.round((n / totalTop) * 100) + "%").join(", ") + "." : "",
    ref.host ? (serpMeasured ? B + " ranks for " + refSerp + " of " + serpMeasured + " keyword" + (serpMeasured === 1 ? "" : "s") + " with ranking data" + (serpMeasured < results.length ? " (" + (results.length - serpMeasured) + " not measured: no search results returned)" : "") : B + "'s ranking visibility was not measured: no search engine returned usable results") + (aiLive ? " and is mentioned or cited in AI answers for " + refAi + "." : "; AI answer visibility was not measured (no AI engine key).") : "",
    brands.length ? (aiLive ? "Brands AI answers name most: " : "Brands named most on top-ranking pages (fallback, not AI output): ") + brands.slice(0, 8).map((b) => b.name).join(", ") + "." : "",
    "Recommended formats: " + Object.entries(recMix).sort((a, b) => b[1] - a[1]).map(([t, n]) => n + "× " + t).join(", ") + ".",
    pages.filter((p) => p.priority === "High").length ? "Build first: " + pages.filter((p) => p.priority === "High").slice(0, 5).map((p) => "\"" + p.title + "\" (" + p.pageType + ")").join("; ") + "." : "",
  ].filter(Boolean);
  return { clusters, links, domains: domains.slice(0, 60), citations: citations.slice(0, 80), brands: brands.slice(0, 40), typeMix, recMix, pages, gist, visibility: { serp: refSerp, serpMeasured, ai: refAi, aiMeasured: aiLive, total: results.length } };
}
