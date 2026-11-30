import React, { useMemo, useState } from "react";
import { Download, FileSpreadsheet, FileJson, FileText, ArrowUpDown, ExternalLink } from "lucide-react";
import { exportXLSX, exportCSV, exportJSON } from "./exporters.js";

export const card = "rounded-2xl border border-zinc-800 bg-zinc-900/60 p-5";
export const tip = { contentStyle: { background: "#18181b", border: "1px solid #3f3f46", borderRadius: 8, fontSize: 12 }, labelStyle: { color: "#e4e4e7" }, itemStyle: { color: "#d4d4d8" } };
export const COLORS = ["#818cf8", "#f472b6", "#34d399", "#fbbf24", "#38bdf8", "#a78bfa", "#fb7185"];
const btn = "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium ring-1 transition focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400";

export function ExportBar({ research }) {
  const [busy, setBusy] = useState(false);
  if (!research) return null;
  return (
    <div className="flex flex-wrap items-center gap-2" aria-label="Export">
      <button type="button" disabled={busy} onClick={async () => { setBusy(true); try { await exportXLSX(research); } finally { setBusy(false); } }} className={`${btn} bg-emerald-500/15 text-emerald-200 ring-emerald-500/30 hover:bg-emerald-500/25`} data-testid="export-xlsx">
        <FileSpreadsheet className="h-3.5 w-3.5" aria-hidden="true" />{busy ? "Preparing…" : "Download XLSX"}
      </button>
      <button type="button" onClick={() => exportCSV(research, "ecosystem")} className={`${btn} bg-zinc-800 text-zinc-200 ring-zinc-700 hover:bg-zinc-700`}><FileText className="h-3.5 w-3.5" aria-hidden="true" />Ecosystem CSV</button>
      <button type="button" onClick={() => exportCSV(research, "keywords")} className={`${btn} bg-zinc-800 text-zinc-200 ring-zinc-700 hover:bg-zinc-700`}><Download className="h-3.5 w-3.5" aria-hidden="true" />Keywords CSV</button>
      <button type="button" onClick={() => exportJSON(research)} className={`${btn} bg-zinc-800 text-zinc-200 ring-zinc-700 hover:bg-zinc-700`}><FileJson className="h-3.5 w-3.5" aria-hidden="true" />JSON</button>
    </div>
  );
}

export function Badge({ children, tone = "zinc" }) {
  const t = { zinc: "bg-zinc-800 text-zinc-300 ring-zinc-700", green: "bg-emerald-500/15 text-emerald-300 ring-emerald-500/30", red: "bg-rose-500/15 text-rose-300 ring-rose-500/30", indigo: "bg-indigo-500/15 text-indigo-300 ring-indigo-500/30", amber: "bg-amber-500/15 text-amber-300 ring-amber-500/30", sky: "bg-sky-500/15 text-sky-300 ring-sky-500/30", fuchsia: "bg-fuchsia-500/15 text-fuchsia-300 ring-fuchsia-500/30" }[tone];
  return <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-medium ring-1 ${t}`}>{children}</span>;
}
export const intentTone = (i) => ({ informational: "sky", commercial: "fuchsia", transactional: "green", navigational: "amber" }[i] || "zinc");

/** Sortable table: cols = [{ key, label, render?, num? }] */
export function SortTable({ rows, cols, initial, max = 500, dense, filter }) {
  const [sort, setSort] = useState(initial || { key: cols[0].key, dir: "desc" });
  const [q, setQ] = useState("");
  const data = useMemo(() => {
    const qq = q.trim().toLowerCase();
    const f = qq ? rows.filter((r) => cols.some((c) => String(r[c.key] ?? "").toLowerCase().includes(qq))) : rows;
    return [...f].sort((a, b) => { const x = a[sort.key], y = b[sort.key]; const n = typeof x === "number" || typeof y === "number"; const v = n ? (x ?? -1) - (y ?? -1) : String(x ?? "").localeCompare(String(y ?? "")); return sort.dir === "asc" ? v : -v; }).slice(0, max);
  }, [rows, cols, sort, q, max]);
  return (
    <div>
      {filter && <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Filter…" aria-label="Filter table" className="mb-2 w-full max-w-xs rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-1.5 text-xs text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:ring-2 focus:ring-indigo-400" />}
      <div className="max-h-[28rem] overflow-auto rounded-xl border border-zinc-800">
        <table className="w-full text-xs">
          <thead className="sticky top-0 bg-zinc-900"><tr>{cols.map((c) => (
            <th key={c.key} scope="col" className={`px-2 py-2 font-medium text-zinc-400 ${c.num ? "text-right" : "text-left"}`}>
              <button type="button" className="inline-flex items-center gap-1 hover:text-zinc-100" onClick={() => setSort((s) => ({ key: c.key, dir: s.key === c.key && s.dir === "desc" ? "asc" : "desc" }))}>{c.label}<ArrowUpDown className={`h-3 w-3 ${sort.key === c.key ? "text-indigo-300" : "text-zinc-600"}`} aria-hidden="true" /></button>
            </th>))}</tr></thead>
          <tbody>{data.map((r, i) => (
            <tr key={i} className="border-t border-zinc-800/80 hover:bg-zinc-800/30">{cols.map((c) => <td key={c.key} className={`px-2 ${dense ? "py-1" : "py-1.5"} ${c.num ? "text-right font-mono tabular-nums" : ""} text-zinc-200`}>{c.render ? c.render(r) : r[c.key] ?? "–"}</td>)}</tr>
          ))}</tbody>
        </table>
        {!data.length && <p className="p-4 text-xs text-zinc-500">No rows.</p>}
      </div>
      {rows.length > max && <p className="mt-1 text-[11px] text-zinc-500">Showing {max} of {rows.length}. Download the XLSX for everything.</p>}
    </div>
  );
}
export const Ext = ({ href, children }) => <a href={href} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-indigo-300 hover:underline">{children}<ExternalLink className="h-3 w-3" aria-hidden="true" /></a>;
export const shortUrl = (u) => { try { const x = new URL(u); return `${x.hostname.replace(/^www\./, "")}${x.pathname}`.slice(0, 70); } catch { return u; } };
