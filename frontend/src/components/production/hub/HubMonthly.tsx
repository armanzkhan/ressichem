"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { procurementFieldClass, procurementLabelClass, procurementPanelClass } from "@/components/procurement/procurementTheme";
import { productionApi, type HubMonth } from "@/lib/productionApi";

const PANEL = `${procurementPanelClass} rounded-xl p-4 dark:bg-[#0f172a]`;

const GROUPS: Record<string, string> = {
  SUR: "Suria",
  JUN: "Junejo",
  MTC: "M-Tec",
  TGP: "Packing",
  SDS: "Sand dry",
};

function showHubName(value: string) {
  return String(value || "")
    .replace(/silica sand/gi, "silica")
    .replace(/\bSand\b/g, "Silica")
    .replace(/\bsand\b/g, "silica");
}

function monthStart() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

function todayIso() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function eachDate(from: string, to: string) {
  const dates: string[] = [];
  const cursor = new Date(`${from}T00:00:00Z`);
  const end = new Date(`${to}T00:00:00Z`);
  while (cursor <= end) {
    dates.push(cursor.toISOString().slice(0, 10));
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return dates;
}

function lastDayOfMonth(month: string) {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

function displayDate(iso: string) {
  const [y, m, d] = iso.split("-");
  return `${d}-${m}-${y}`;
}

function fmt(value: number | undefined) {
  const n = Number(value) || 0;
  return n.toLocaleString(undefined, { maximumFractionDigits: 1 });
}

export function HubMonthly({ onError }: { onError: (message: string) => void }) {
  const [month, setMonth] = useState(monthStart);
  const [from, setFrom] = useState(`${monthStart()}-01`);
  const [to, setTo] = useState(todayIso);
  const [compare, setCompare] = useState("");
  const [report, setReport] = useState<HubMonth | null>(null);
  const [busy, setBusy] = useState(false);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [showMatrix, setShowMatrix] = useState(true);
  const [showRollups, setShowRollups] = useState(false);

  function applyMonth(value: string) {
    setMonth(value);
    const last = String(lastDayOfMonth(value)).padStart(2, "0");
    setFrom(`${value}-01`);
    setTo(`${value}-${last}`);
  }

  const query = useCallback(() => {
    const params = new URLSearchParams({ from, to });
    if (compare) params.set("compare", compare);
    return params.toString();
  }, [from, to, compare]);

  const load = useCallback(async () => {
    setBusy(true);
    try {
      const res = await productionApi.hubMonth(query());
      setReport(res.data);
    } catch (err) {
      onError(err instanceof Error ? err.message : "Could not load the report");
    } finally {
      setBusy(false);
    }
  }, [query, onError]);

  useEffect(() => {
    void load();
  }, [load]);

  const shown = report ? eachDate(report.from, report.to) : [];
  const hasData = Boolean(report && report.reports > 0);

  return (
    <div className="space-y-4">
      <section className={PANEL}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="text-lg font-semibold text-blue-950 dark:text-slate-50">Monthly report</h3>
            <p className="mt-1 max-w-2xl text-sm text-blue-700 dark:text-slate-300">
              Workbook-style sheet for the month. Only <span className="font-semibold">approved</span> daily reports are counted. Entry is on Daily, not here.
            </p>
          </div>
          <Link href="/production/hub" className="rounded-lg bg-blue-800 px-4 py-2 text-sm font-semibold text-white dark:bg-blue-600">
            Go to Daily entry
          </Link>
        </div>

        <div className="mt-4 flex flex-wrap items-end gap-3">
          <label className={procurementLabelClass}>
            Month
            <input className={procurementFieldClass} type="month" value={month} onChange={(e) => applyMonth(e.target.value)} />
          </label>
          <button
            type="button"
            className="text-sm font-medium text-blue-800 underline dark:text-slate-200"
            onClick={() => setShowAdvanced((v) => !v)}
          >
            {showAdvanced ? "Hide custom range" : "Custom range / compare"}
          </button>
          {showAdvanced ? (
            <>
              <label className={procurementLabelClass}>
                From
                <input className={procurementFieldClass} type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
              </label>
              <label className={procurementLabelClass}>
                To
                <input className={procurementFieldClass} type="date" value={to} onChange={(e) => setTo(e.target.value)} />
              </label>
              <label className={procurementLabelClass}>
                Compare
                <select className={procurementFieldClass} value={compare} onChange={(e) => setCompare(e.target.value)}>
                  <option value="">None</option>
                  <option value="previous">Previous period</option>
                  <option value="lastyear">Same period last year</option>
                </select>
              </label>
            </>
          ) : null}
          <button
            type="button"
            className="rounded-lg bg-blue-800 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50 dark:bg-blue-600"
            disabled={busy}
            onClick={load}
          >
            {busy ? "Loading…" : "Refresh"}
          </button>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className="rounded-lg border border-blue-200 px-3 py-2 text-sm text-blue-900 dark:border-slate-600 dark:text-slate-100"
              onClick={() => productionApi.exportHubMonth(query()).catch((err) => onError(err.message))}
            >
              Excel
            </button>
            <button
              type="button"
              className="rounded-lg border border-blue-200 px-3 py-2 text-sm text-blue-900 dark:border-slate-600 dark:text-slate-100"
              onClick={() => productionApi.exportHubMonth(query(), "csv").catch((err) => onError(err.message))}
            >
              CSV
            </button>
            <button
              type="button"
              className="rounded-lg border border-blue-200 px-3 py-2 text-sm text-blue-900 dark:border-slate-600 dark:text-slate-100"
              onClick={() => productionApi.exportHubPdf(query()).catch((err) => onError(err.message))}
            >
              PDF
            </button>
          </div>
        </div>
      </section>

      {!report && busy ? <p className="text-sm text-blue-700 dark:text-slate-300">Loading monthly sheet…</p> : null}

      {report && !hasData ? (
        <section className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-100">
          <p className="font-semibold">No approved days in this range</p>
          <p className="mt-1">Enter Suria, Junejo, M-Tec, packing, and sand on Daily, then Submit and Approve. Approved days fill this sheet.</p>
          <Link href="/production/hub" className="mt-3 inline-flex rounded-lg bg-blue-800 px-3 py-2 text-sm font-semibold text-white dark:bg-blue-600">
            Enter a daily report
          </Link>
        </section>
      ) : null}

      {report && hasData ? (
        <>
          <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            <div className={PANEL}>
              <p className="text-xs uppercase tracking-wide text-blue-600 dark:text-slate-400">Suria (DM-1)</p>
              <p className="mt-1 text-2xl font-bold tabular-nums text-blue-950 dark:text-slate-50">{fmt(report.summary.suriaBags)} bags</p>
              <p className="text-sm text-blue-700 dark:text-slate-300">{fmt(report.summary.suriaKg)} (kg)</p>
            </div>
            <div className={PANEL}>
              <p className="text-xs uppercase tracking-wide text-blue-600 dark:text-slate-400">Junejo</p>
              <p className="mt-1 text-2xl font-bold tabular-nums text-blue-950 dark:text-slate-50">{fmt(report.summary.junejoBags)} bags</p>
              <p className="text-sm text-blue-700 dark:text-slate-300">{fmt(report.summary.junejoKg)} (kg)</p>
            </div>
            <div className={PANEL}>
              <p className="text-xs uppercase tracking-wide text-blue-600 dark:text-slate-400">Tile adhesive total</p>
              <p className="mt-1 text-2xl font-bold tabular-nums text-blue-950 dark:text-slate-50">{fmt(report.summary.tileBags)} bags</p>
              <p className="text-sm text-blue-700 dark:text-slate-300">{fmt(report.summary.tileKg)} (kg)</p>
            </div>
            <div className={PANEL}>
              <p className="text-xs uppercase tracking-wide text-blue-600 dark:text-slate-400">M-Tec</p>
              <p className="mt-1 text-2xl font-bold tabular-nums text-blue-950 dark:text-slate-50">{fmt(report.summary.mtcKg)} (kg)</p>
            </div>
            <div className={PANEL}>
              <p className="text-xs uppercase tracking-wide text-blue-600 dark:text-slate-400">TG 810 packing</p>
              <p className="mt-1 text-2xl font-bold tabular-nums text-blue-950 dark:text-slate-50">{fmt(report.summary.tgpKg)} (kg)</p>
            </div>
            <div className={PANEL}>
              <p className="text-xs uppercase tracking-wide text-blue-600 dark:text-slate-400">Sand dry &amp; sieving</p>
              <p className="mt-1 text-2xl font-bold tabular-nums text-blue-950 dark:text-slate-50">{fmt(report.summary.sandKg)} kg</p>
            </div>
          </section>

          <section className={PANEL}>
            <h4 className="font-semibold text-blue-950 dark:text-slate-50">Period notes</h4>
            <div className="mt-2 grid gap-2 text-sm text-blue-800 dark:text-slate-200 md:grid-cols-2">
              <p>
                Production days <span className="font-semibold">{report.productionDays}</span> of {report.calendarDays}
              </p>
              <p>
                Rejects <span className="font-semibold">{fmt(report.rejects?.bags)}</span> bags ({fmt(report.rejects?.rate)}%)
              </p>
              <p>
                LPG tank 1 {fmt(report.gasMonth?.tank1)}%
                {report.gasKg?.tank1 == null ? "" : ` · ${fmt(report.gasKg.tank1)} (kg)`}
              </p>
              <p>
                LPG tank 2 {fmt(report.gasMonth?.tank2)}%
                {report.gasKg?.tank2 == null ? "" : ` · ${fmt(report.gasKg.tank2)} (kg)`}
              </p>
              {report.gasPerTonne != null ? <p>Gas per tonne sand {fmt(report.gasPerTonne)} kg</p> : null}
              {report.comparison ? (
                <p className="md:col-span-2">
                  vs {report.comparison.label}: Suria {fmt(report.comparison.summary.suriaBags)} bags, Junejo {fmt(report.comparison.summary.junejoBags)} bags, sand{" "}
                  {fmt(report.comparison.summary.sandKg)} kg
                </p>
              ) : null}
            </div>
            {report.missingDates?.length ? (
              <p className="mt-3 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-100">
                No submitted report: {report.missingDates.join(", ")}
              </p>
            ) : null}
          </section>

          {(report.sandByDryer?.length || report.sandByMaterial?.length || report.units?.length) ? (
            <section className={PANEL}>
              <button type="button" className="flex w-full items-center justify-between text-left" onClick={() => setShowRollups((v) => !v)}>
                <h4 className="font-semibold text-blue-950 dark:text-slate-50">Dryers, materials &amp; plant hours</h4>
                <span className="text-sm text-blue-700 dark:text-slate-300">{showRollups ? "Hide" : "Show"}</span>
              </button>
              {showRollups ? (
                <div className="mt-3 grid gap-2 text-sm text-blue-800 dark:text-slate-200 md:grid-cols-2">
                  {report.sandByDryer?.map((row) => (
                    <p key={row.code}>
                      {row.code}: {fmt(row.kg)} kg · {fmt(row.hours)} h run · {fmt(row.downtimeHours)} h down · {fmt(row.throughput)} kg/h
                    </p>
                  ))}
                  {report.sandByMaterial?.map((row) => (
                    <p key={row.material}>
                      {row.material}: {fmt(row.kg)} kg
                    </p>
                  ))}
                  {report.units?.map((row) => (
                    <p key={row.unit}>
                      {GROUPS[row.unit] || row.unit}: utilisation {fmt(row.utilisation)}% · {fmt(row.output)} / {fmt(row.manHours)} man-h ({fmt(row.perManHour)} each)
                    </p>
                  ))}
                </div>
              ) : null}
            </section>
          ) : null}

          {report.rollups?.byProduct?.length ? (
            <section className={PANEL}>
              <h4 className="font-semibold text-blue-950 dark:text-slate-50">Totals by product / shade / pack</h4>
              <div className="mt-3 overflow-x-auto">
                <table className="min-w-full text-xs">
                  <thead>
                    <tr className="text-left text-blue-700 dark:text-slate-300">
                      <th className="px-2 py-1">Level</th>
                      <th className="px-2 py-1">Plant</th>
                      <th className="px-2 py-1">Product</th>
                      <th className="px-2 py-1">Shade</th>
                      <th className="px-2 py-1">Pack</th>
                      <th className="px-2 py-1">Qty</th>
                      <th className="px-2 py-1">(kg)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {report.rollups.byProduct.map((row) => (
                      <tr key={`p-${row.unit}-${row.productName}`} className="border-t border-blue-50 dark:border-slate-800">
                        <td className="px-2 py-1">Product</td>
                        <td className="px-2 py-1">{GROUPS[row.unit] || row.unit}</td>
                        <td className="px-2 py-1">{row.productName}</td>
                        <td className="px-2 py-1">—</td>
                        <td className="px-2 py-1">—</td>
                        <td className="px-2 py-1 tabular-nums">{fmt(row.qty)}</td>
                        <td className="px-2 py-1 tabular-nums">{fmt(row.kg)}</td>
                      </tr>
                    ))}
                    {report.rollups.byShade.map((row) => (
                      <tr key={`s-${row.unit}-${row.productName}-${row.shade}`} className="border-t border-blue-50 dark:border-slate-800">
                        <td className="px-2 py-1">Shade</td>
                        <td className="px-2 py-1">{GROUPS[row.unit] || row.unit}</td>
                        <td className="px-2 py-1">{row.productName}</td>
                        <td className="px-2 py-1">{row.shade || "—"}</td>
                        <td className="px-2 py-1">—</td>
                        <td className="px-2 py-1 tabular-nums">{fmt(row.qty)}</td>
                        <td className="px-2 py-1 tabular-nums">{fmt(row.kg)}</td>
                      </tr>
                    ))}
                    {report.rollups.byPack.map((row) => (
                      <tr key={`k-${row.unit}-${row.productName}-${row.shade}-${row.packKg}`} className="border-t border-blue-50 dark:border-slate-800">
                        <td className="px-2 py-1">Pack</td>
                        <td className="px-2 py-1">{GROUPS[row.unit] || row.unit}</td>
                        <td className="px-2 py-1">{row.productName}</td>
                        <td className="px-2 py-1">{row.shade || "—"}</td>
                        <td className="px-2 py-1">{row.packKg}</td>
                        <td className="px-2 py-1 tabular-nums">{fmt(row.qty)}</td>
                        <td className="px-2 py-1 tabular-nums">{fmt(row.kg)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          ) : null}

          <section className={PANEL}>
            <button type="button" className="mb-3 flex w-full items-center justify-between text-left" onClick={() => setShowMatrix((v) => !v)}>
              <div>
                <h4 className="font-semibold text-blue-950 dark:text-slate-50">Day-by-day matrix</h4>
                <p className="text-xs text-blue-600 dark:text-slate-400">Same layout as Monthly report.xlsx — scroll sideways for all products</p>
              </div>
              <span className="text-sm text-blue-700 dark:text-slate-300">{showMatrix ? "Hide" : "Show"}</span>
            </button>
            {showMatrix ? (
              <div className="overflow-x-auto rounded-lg border border-blue-100 dark:border-slate-700">
                <table className="min-w-full text-xs">
                  <thead className="bg-blue-50 dark:bg-[#020617]">
                    <tr>
                      <th className="sticky left-0 z-10 bg-blue-50 px-2 py-1 text-left dark:bg-[#020617]">Sr</th>
                      <th className="sticky left-8 z-10 bg-blue-50 px-2 py-1 text-left dark:bg-[#020617]">Dated</th>
                      {report.columns.map((col, index) => {
                        const prev = report.columns[index - 1];
                        const label = !prev || prev.unit !== col.unit ? GROUPS[col.unit] || col.unit : "";
                        return (
                          <th key={`g-${col.key}`} className="px-2 py-1 text-left whitespace-nowrap">
                            {label}
                          </th>
                        );
                      })}
                    </tr>
                    <tr>
                      <th className="sticky left-0 z-10 bg-blue-50 px-2 py-1 dark:bg-[#020617]" />
                      <th className="sticky left-8 z-10 bg-blue-50 px-2 py-1 dark:bg-[#020617]" />
                      {report.columns.map((col) => (
                        <th key={`n-${col.key}`} className="px-2 py-1 text-left whitespace-nowrap font-medium">
                          {showHubName(col.productName)}
                        </th>
                      ))}
                    </tr>
                    <tr>
                      <th className="sticky left-0 z-10 bg-blue-50 px-2 py-1 dark:bg-[#020617]" />
                      <th className="sticky left-8 z-10 bg-blue-50 px-2 py-1 dark:bg-[#020617]" />
                      {report.columns.map((col) => (
                        <th key={`s-${col.key}`} className="px-2 py-1 text-left whitespace-nowrap text-blue-600 dark:text-slate-400">
                          {col.shade || ""}
                        </th>
                      ))}
                    </tr>
                    <tr>
                      <th className="sticky left-0 z-10 bg-blue-50 px-2 py-1 dark:bg-[#020617]" />
                      <th className="sticky left-8 z-10 bg-blue-50 px-2 py-1 text-left dark:bg-[#020617]">Pack (kg)</th>
                      {report.columns.map((col) => (
                        <th key={`p-${col.key}`} className="px-2 py-1 text-left tabular-nums">
                          {col.packKg || 1}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {shown.map((date, index) => (
                      <tr key={date} className={report.shaded?.[date] ? "bg-amber-50 dark:bg-amber-950/40" : "odd:bg-white even:bg-blue-50/40 dark:odd:bg-[#0f172a] dark:even:bg-[#020617]"}>
                        <td className="sticky left-0 z-10 bg-inherit px-2 py-1 tabular-nums">{index + 1}</td>
                        <td className="sticky left-8 z-10 bg-inherit px-2 py-1 whitespace-nowrap">
                          {displayDate(date)}
                          {report.shaded?.[date] ? ` ${report.shaded[date]}` : ""}
                        </td>
                        {report.columns.map((col) => (
                          <td key={col.key} className="px-2 py-1 tabular-nums">
                            {report.days[date]?.[col.key] || 0}
                          </td>
                        ))}
                      </tr>
                    ))}
                    <tr className="border-t border-blue-200 font-semibold dark:border-slate-600">
                      <td className="sticky left-0 z-10 bg-inherit px-2 py-1" />
                      <td className="sticky left-8 z-10 bg-inherit px-2 py-1">Total</td>
                      {report.columns.map((col) => (
                        <td key={col.key} className="px-2 py-1 tabular-nums">
                          {report.totals?.[col.key]?.qty || 0}
                        </td>
                      ))}
                    </tr>
                    <tr className="font-semibold">
                      <td className="sticky left-0 z-10 bg-inherit px-2 py-1" />
                      <td className="sticky left-8 z-10 bg-inherit px-2 py-1">Total (kg)</td>
                      {report.columns.map((col) => (
                        <td key={col.key} className="px-2 py-1 tabular-nums">
                          {report.totals?.[col.key]?.kg || 0}
                        </td>
                      ))}
                    </tr>
                  </tbody>
                </table>
              </div>
            ) : null}
          </section>
        </>
      ) : null}
    </div>
  );
}
