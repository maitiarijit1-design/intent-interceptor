// Pluggable AI answer engines for the Topical Authority planner.
// Each engine is active only when its key is set in the environment (never logged or returned).
// run(prompt) -> { text, citations: [{ url, title }], model }
import { apiJson } from "./net.js";

const strip = (u) => String(u || "").replace(/[)\].,;]+$/, "");
const uniqBy = (arr, k) => { const s = new Set(); return arr.filter((x) => { const v = k(x); if (!v || s.has(v)) return false; s.add(v); return true; }); };
const inlineLinks = (text) => [...String(text || "").matchAll(/\]\((https?:\/\/[^)\s]+)\)/g)].map((m) => ({ url: strip(m[1]), title: "" }));

async function postJson(url, body, headers, signal, timeout = 120000) {
  const r = await apiJson(url, { method: "POST", signal, timeout, headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body) });
  if (!r.ok) { const msg = r.json?.error?.message || r.json?.error || r.json?.detail || r.text?.slice(0, 160) || ""; const e = new Error("HTTP " + r.status + (msg ? ": " + String(typeof msg === "string" ? msg : JSON.stringify(msg)).slice(0, 160) : "")); e.status = r.status; throw e; }
  return r.json;
}

export const ENGINES = {
  grok: {
    label: "Grok (xAI) with live web search", env: "XAI_API_KEY", docs: "https://docs.x.ai/developers/tools/web-search",
    model: () => process.env.XAI_SEARCH_MODEL || "grok-4.7",
    async run(prompt, { signal }) {
      // xAI Responses API with the server-side web_search tool; citations come back on response.citations
      // plus url_citation annotations / inline [[n]](url) links in the output text.
      const j = await postJson("https://api.x.ai/v1/responses", { model: this.model(), input: [{ role: "user", content: prompt }], tools: [{ type: "web_search" }] }, { authorization: "Bearer " + process.env.XAI_API_KEY }, signal);
      let text = ""; const cites = [];
      for (const it of j.output || []) if (it.type === "message") for (const c of it.content || []) if (c.type === "output_text") { text += c.text || ""; for (const a of c.annotations || []) if (a.url) cites.push({ url: strip(a.url), title: a.title || "" }); }
      if (!text && typeof j.output_text === "string") text = j.output_text;
      for (const u of j.citations || []) cites.push({ url: strip(typeof u === "string" ? u : u.url), title: (u && u.title) || "" });
      cites.push(...inlineLinks(text));
      return { text, citations: uniqBy(cites, (c) => c.url), model: j.model || this.model() };
    },
  },
  perplexity: {
    label: "Perplexity Sonar", env: "PERPLEXITY_API_KEY", docs: "https://docs.perplexity.ai",
    model: () => process.env.PERPLEXITY_MODEL || "sonar",
    async run(prompt, { signal }) {
      const j = await postJson("https://api.perplexity.ai/chat/completions", { model: this.model(), messages: [{ role: "user", content: prompt }] }, { authorization: "Bearer " + process.env.PERPLEXITY_API_KEY }, signal);
      const text = j.choices?.[0]?.message?.content || "";
      const cites = [...(j.search_results || []).map((s) => ({ url: s.url, title: s.title || "" })), ...(j.citations || []).map((u) => ({ url: u, title: "" })), ...inlineLinks(text)];
      return { text, citations: uniqBy(cites, (c) => c.url), model: j.model || this.model() };
    },
  },
  openai: {
    label: "OpenAI (Responses API + web_search)", env: "OPENAI_API_KEY", docs: "https://platform.openai.com/docs/guides/tools-web-search",
    model: () => process.env.OPENAI_SEARCH_MODEL || "gpt-4.1-mini",
    async run(prompt, { signal }) {
      const j = await postJson("https://api.openai.com/v1/responses", { model: this.model(), input: prompt, tools: [{ type: "web_search" }] }, { authorization: "Bearer " + process.env.OPENAI_API_KEY }, signal);
      let text = ""; const cites = [];
      for (const it of j.output || []) if (it.type === "message") for (const c of it.content || []) if (c.type === "output_text") { text += c.text || ""; for (const a of c.annotations || []) if (a.url) cites.push({ url: strip(a.url), title: a.title || "" }); }
      return { text, citations: uniqBy(cites, (c) => c.url), model: j.model || this.model() };
    },
  },
  gemini: {
    label: "Gemini (Google Search grounding)", env: "GEMINI_API_KEY", docs: "https://ai.google.dev/gemini-api/docs/google-search",
    model: () => process.env.GEMINI_MODEL || "gemini-2.5-flash",
    async run(prompt, { signal }) {
      const j = await postJson("https://generativelanguage.googleapis.com/v1beta/models/" + this.model() + ":generateContent", { contents: [{ parts: [{ text: prompt }] }], tools: [{ google_search: {} }] }, { "x-goog-api-key": process.env.GEMINI_API_KEY }, signal);
      const cand = j.candidates?.[0] || {};
      const text = (cand.content?.parts || []).map((p) => p.text || "").join("");
      const cites = (cand.groundingMetadata?.groundingChunks || []).map((g) => ({ url: g.web?.uri, title: g.web?.title || "" }));
      return { text, citations: uniqBy(cites, (c) => c.url), model: this.model() };
    },
  },
};

export function engineStatus() {
  return Object.entries(ENGINES).map(([id, e]) => ({ id, label: e.label, env: e.env, connected: !!process.env[e.env], model: process.env[e.env] ? e.model() : null, docs: e.docs }));
}
export const activeEngines = () => Object.entries(ENGINES).filter(([, e]) => !!process.env[e.env]).map(([id]) => id);

// Grok JSON helper (chat completions, no tools) for strategy synthesis and brand extraction.
export async function grokJson(system, user, { signal, maxTokens = 1800 } = {}) {
  const j = await postJson("https://api.x.ai/v1/chat/completions", { model: process.env.XAI_MODEL || "grok-4-fast-non-reasoning", temperature: 0.2, max_tokens: maxTokens, response_format: { type: "json_object" }, messages: [{ role: "system", content: system }, { role: "user", content: user }] }, { authorization: "Bearer " + process.env.XAI_API_KEY }, signal, 90000);
  const t = j.choices?.[0]?.message?.content || "{}";
  return JSON.parse(t.replace(/^```(json)?|```$/g, ""));
}
