# Search Intent Shift Interceptor (live)

Enter any site URL. The server finds its sitemap, scrapes the newest blog or guide posts, extracts their core technical topics, searches live developer conversations from the last 30 days (Reddit, GitHub issues, Hacker News, and X when a token is set), and scores how far each post has drifted from what developers are struggling with right now. Progress streams to the browser over Server-Sent Events.

## Run locally
```bash
npm install
cp .env.example .env    # optional: add keys
npm run build           # builds the React UI into dist/
npm start               # http://localhost:8787 (UI + API on one port)
```
Dev mode with hot reload: `npm start` in one terminal and `npm run dev` in another (Vite proxies `/api` to 8787).

## Pipeline
1. Sitemap ingestion and scraping of the newest posts (MAX_POSTS, default 15).
2. Topics: corpus TF-IDF keyphrases (or Grok when XAI_API_KEY is set).
3. Competitors: the optional "Competitors" input (comma-separated domains), else auto-discovered from web search (Brave, DuckDuckGo fallback), HN and Reddit ("brand alternatives / vs"), verified by homepage vocabulary. Their sitemaps are crawled (COMP_PAGES_PER_SITE, SSRF-guarded, low concurrency).
4. Social listening: web via Brave Search API when BRAVE_API_KEY is set (throttled to ~1 req/s, cached per scan, capped by BRAVE_MAX_QUERIES_PER_SCAN and BRAVE_MONTHLY_CAP, usage logged; the monthly counter resets on restart), else DuckDuckGo (polite, rate-limited); Stack Exchange API, dev.to, Reddit, GitHub, HN and X (if X_BEARER_TOKEN; capped by X_MAX_POSTS_PER_SCAN). Queries include competitor brands.
5. Strict relevance: hiring/Show HN/weekly-thread/spam blocklist, 90-day window, at least 2 topic-term hits, a product-context term, and a BM25 cosine threshold (MIN_SIMILARITY). Competitor pages need MIN_COMP_SIMILARITY.
6. Gap = 0.7 × competitor gap + 0.3 × social gap. Relevancy = 100 − gap. With nothing surviving, the post is marked "No active gap". Reasons and Markdown are extractive and cite the surviving URLs. Labelled "heuristic" unless Grok wrote them.

## API
- `GET /api/config`: which sources/keys are configured (never the values).
- `GET /api/scan?url=...&reddit=0&github=0&hn=0&x=0` is an SSE stream with these events: `log`, `step`, `meta`, `post` (one matrix row), `done`, `fail` (`code`: NO_SITEMAP, BLOCKED, RATE_LIMITED, SSRF_BLOCKED, BAD_URL, BUSY, CANCELLED).

## Public-use protections
Per-IP rate limit (`SCANS_PER_15MIN`, 1 concurrent scan per IP), global concurrency cap, 9 MB response cap, connect/header/body timeouts, a 4-minute scan timeout, cancel on client disconnect, http(s) only, and SSRF protection: every hostname is resolved and private, loopback, link-local, CGNAT, multicast and reserved IPs are refused at connect time (redirects are re-checked hop by hop).

## Deploy
- **Docker**: `docker build -t intent-interceptor . && docker run -p 8787:8787 --env-file .env intent-interceptor`
- **Render**: New Web Service from the repo → Runtime *Docker* (or Node with build `npm ci && npm run build`, start `npm start`). Add env vars. Render sets `PORT` automatically.
- **Railway**: New project from the repo. It detects the Dockerfile. Add variables. A public domain comes from Settings → Networking.
- **Fly.io**: `fly launch` (uses the Dockerfile, set internal port 8787), `fly secrets set XAI_API_KEY=... GITHUB_TOKEN=...`, `fly deploy`.
SSE needs a host that doesn't buffer responses. The server sends `X-Accel-Buffering: no` and a 15 s heartbeat.

## Limits
- Reddit often blocks or rate limits datacenter IPs (403/429). The app falls back to RSS and logs it when the source is skipped.
- Unauthenticated GitHub search allows 10 requests/min per IP. Set `GITHUB_TOKEN` for 30/min.
- Sites behind bot protection (Cloudflare challenges and similar) or without a sitemap can't be scanned. The UI shows a clear error.
- The heuristic mode is keyword-based. Grok mode gives much sharper topics, queries and gap copy.

## SEO & Keywords tab (free)
- **On-page audit** per scanned post: title/meta length, H1 & heading hierarchy, canonical, Open Graph, JSON-LD schema, image alt coverage, internal/external links, word count, Flesch readability, fetch time → 0–100 score with fix-it items.
- **Keywords**: TF-IDF over 1–3-word phrases (title/headings weighted), per post and site-wide, with body density.
- **Competitor overlap**: shared, competitor-only and you-only keywords, each linked to the page.
- **Keyword ideas**: autocomplete from Google suggest, DuckDuckGo and Bing; each source's status is shown, and the scan degrades gracefully if one is blocked.
- **Rank tracking**: the top `SEO_RANK_KEYWORDS` (default 10, max 20) keywords are checked for your domain and each competitor in Brave's top 20 (when `BRAVE_API_KEY` is set), otherwise DuckDuckGo, labeled *best effort*. No Google SERP scraping.
- **Rank history is stored in the browser's localStorage** (key `ii-rank-history:<site>`, last 30 scans), because Render's free plan has no persistent disk. History is per browser.

## Competitive Advantage + World-Building dashboards (free, no keys)

After the gap scan, every run also does:

1. **Keyword research (AnswerThePublic-style).** Seeds come from your brand, your homepage title/H1/description and multi-word phrases repeated across your posts (no single-word seeds). Each seed is expanded through Google, Bing and DuckDuckGo autocomplete with `how / what is / why / can / best` prefixes, `vs / for / without / alternatives / pricing` suffixes and a–z for the brand. Suggestions must contain your brand or a product-vocabulary term; HR/investor noise and other companies' login/support queries are dropped. Every keyword is classified **primary** (≤3-word head terms built only from category/product vocabulary) or **secondary** (long-tail/supporting), and by **intent** (informational, commercial, transactional, navigational). *Demand* is an **estimate** from autocomplete rank and cross-engine frequency (0–100). It is not search volume.
2. **Keyword-based competitor discovery.** The top non-branded primary keywords are searched (Brave if `BRAVE_API_KEY`, else Bing HTML, else DuckDuckGo). Domains that rank repeatedly are counted, aggregators/media/social are set aside, and `brand vs X` autocomplete names are resolved to real domains. Candidates must share product vocabulary and look commercial (pricing/sign-up/demo CTAs). Non-commercial reference sites are listed separately. User-supplied competitors always win.
3. **Competitive Advantage tab.** Per domain: primary/secondary keyword counts found on its pages + sitemap slugs, shared/unique keywords, observed positions (engine labelled, best effort), landing pages (pricing, vs/compare, alternatives, solutions, use-cases, industries, product, integrations, demo), lead magnets (ebook, whitepaper, template, webinar, calculator, free tool, checklist, report, kit, course) via URL patterns + homepage CTAs + gated-form checks, content volume by type, and an advantages/weaknesses summary. Includes an editable competitor box with re-run.
4. **World-Building tab.** Keywords are clustered on shared tokens (no embeddings). Each cluster gets a pillar page (title, H2 outline, primary keyword), 5–10 blog pages (secondary keyword, intent, internal link to the pillar), 2–3 lead magnets and 3–4 social posts (LinkedIn/X hooks). Pages are marked `exists` (with your URL) or `gap`. Shown as a treemap, a pillar → blogs → lead magnets → social flow, and a table.
5. **Exports (client-side).** XLSX (About, Keywords, Clusters, Pillars, Blogs, Lead Magnets, Social, Competitors, Landing & Magnet URLs, Rankings) via SheetJS, plus ecosystem CSV, keywords CSV and JSON.

Free-tier guards: per-engine autocomplete cap (`SUGGEST_CAP_PER_ENGINE`, default 110) and 45 s budget, `DISCOVERY_QUERIES` (6) + `RANK_QUERIES` (10) SERP lookups, Bing spacing (`BING_GAP_MS`, 2500), 3-minute cool-down when a search engine shows a bot check, competitor sitemap budget (15 sitemaps / 40 s), social-listening deadline (`SOCIAL_DEADLINE_S`, 270 s) so dashboards always finish inside the 8-minute scan limit.

## Topical Authority planner (`/topical`)

Enter keywords or prompts in three tiers (primary = pillars, secondary, tertiary). For each keyword the server streams (SSE, `GET /api/topical`):

1. **AI answers**: pluggable engines in `server/engines.js` (Grok via the xAI Responses API with the `web_search` tool; Perplexity, OpenAI and Gemini adapters are ready and switch on when their key is set). Cited URLs, named brands, and whether the reference site is mentioned or cited. With no key, the panel is labelled **"AI engine: not connected (fallback)"** and shows an extractive summary of the top-ranking pages.
2. **Rankings**: top 10–20 via Serper (Google, with People Also Ask) → Brave → Bing HTML → DuckDuckGo HTML. Each result is classified by page type (glossary, how-to, comparison, vendor product page, tutorial, docs, forum, review site, template, case study…), and the top pages are read for headings, length and schema.
3. **Questions**: Google and Bing autocomplete with question modifiers, plus People Also Ask and related searches when available.
4. **Strategy**: intent, winning page type and why, content gap versus who ranks and gets cited, recommended title and H2 outline (each H2 carries its source), priority, plus a cluster map with internal links and a whole-set gist. These come from rules over the observed results, or from Grok when `XAI_API_KEY` is set (constrained to the observed URLs).

Exports (XLSX, CSV, JSON) are generated in the browser. Caps: `TOPICAL_MAX_KEYWORDS` (20), `TOPICAL_MAX_PAGE_READS` (80), shared per-IP rate limit.
