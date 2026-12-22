"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { procurementFieldClass, procurementLabelClass, procurementPanelClass } from "@/components/procurement/procurementTheme";
import { productionApi, type HubDashboard } from "@/lib/productionApi";

const PANEL = `${procurementPanelClass} rounded-xl p-4 dark:bg-[#0f172a]`;

const KPIS: { key: string; label: string; hint: string }[] = [
  { key: "bags", label: "Bags", hint: "Suria + Junejo bags" },
  { key: "kg", label: "Output (kg)", hint: "All plants + packing" },
  { key: "dryerHours", label: "Dryer hours", hint: "Sand drying run time" },
  { key: "gas", label: "LPG used %", hint: "Tank drop today" },
  { key: "manHours", label: "Man-hours", hint: "Crew × hours" },
  { key: "rejects", label: "Reject bags", hint: "Quality rejects" },
];

const STOCK_KEYS: { key: string; label: string }[] = [
  { key: "greyCementSilo4", label: "Grey silo 4" },
  { key: "greyCementSilo5", label: "Grey silo 5" },
  { key: "whiteCement", label: "White cement" },
  { key: "sievedSilo1", label: "Sieved silo 1" },
  { key: "sievedSilo2", label: "Sieved silo 2" },
  { key: "sievedSilo3", label: "Sieved silo 3" },
  { key: "emptyBags", label: "Empty bags" },
  { key: "lpg1End", label: "LPG tank 1 %" },
  { key: "lpg2End", label: "LPG tank 2 %" },
];

function n(value: number | string | undefined) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function fmt(value: number) {
  if (Math.abs(value) >= 1000) return value.toLocaleString(undefined, { maximumFractionDigits: 0 });
  return value.toLocaleString(undefined, { maximumFractionDigits: 1 });
}

function Delta({ today, compare, label }: { today: number; compare: number; label: string }) {
  if (!compare && !today) return <span className="text-xs text-blue-600 dark:text-slate-400">vs {label}: —</span>;
  const diff = today - compare;
  const pct = compare ? (diff / compare) * 100 : null;
  const up = diff > 0;
  const flat = Math.abs(diff) < 0.05;
  return (
    <span className={`text-xs ${flat ? "text-blue-600 dark:text-slate-400" : up ? "text-emerald-700 dark:text-emerald-300" : "text-amber-700 dark:text-amber-200"}`}>
      {flat ? "Same as" : up ? "↑" : "↓"} {label}
      {flat ? "" : ` ${fmt(Math.abs(diff))}${pct == null ? "" : ` (${pct > 0 ? "+" : ""}${pct.toFixed(0)}%)`}`}
    </span>
  );
}

export function HubDashboard({ onError }: { onError: (message: string) => void }) {
  const [date, setDate] = useState(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  });
  const [data, setData] = useState<HubDashboard | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setBusy(true);
    productionApi
      .hubDashboard(date)
      .then((res) => setData(res.data))
      .catch((err) => onError(err.message))
      .finally(() => setBusy(false));
  }, [date, onError]);

  const missing = data?.missingDates?.length || 0;
  const low = data?.lowStock?.length || 0;

  return (
    <div className="space-y-4">
      <section className={PANEL}>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h3 className="text-lg font-semibold text-blue-950 dark:text-slate-50">Today at a glance</h3>
            <p className="text-sm text-blue-700 dark:text-slate-300">Compare this day with yesterday and the last 30 days. Enter the day on Daily, then approve it for Monthly.</p>
          </div>
          <div className="flex flex-wrap items-end gap-2">
            <label className={procurementLabelClass}>
              Date
              <input className={procurementFieldClass} type="date" value={date} onChange={(e) => setDate(e.target.value)} />
            </label>
            <Link href="/production/hub" className="rounded-lg bg-blue-800 px-4 py-2 text-sm font-semibold text-white dark:bg-blue-600">
              Open daily entry
            </Link>
            <Link href="/production/hub?tab=monthly" className="rounded-lg border border-blue-200 px-4 py-2 text-sm font-medium text-blue-900 dark:border-slate-600 dark:text-slate-100">
              Monthly sheet
            </Link>
          </div>
        </div>
        {busy && !data ? <p className="mt-3 text-sm text-blue-700 dark:text-slate-300">Loading…</p> : null}
      </section>

      {data ? (
        <>
          <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {KPIS.map((kpi) => {
              const today = n(data.today[kpi.key]);
              const yesterday = n(data.yesterday[kpi.key]);
              const average = n(data.average[kpi.key]);
              return (
                <div key={kpi.key} className={PANEL}>
                  <p className="text-xs font-medium uppercase tracking-wide text-blue-600 dark:text-slate-400">{kpi.label}</p>
                  <p className="mt-1 text-3xl font-bold tabular-nums text-blue-950 dark:text-slate-50">{fmt(today)}</p>
                  <p className="mt-1 text-xs text-blue-600 dark:text-slate-400">{kpi.hint}</p>
                  <div className="mt-3 space-y-1 border-t border-blue-100 pt-2 dark:border-slate-700">
                    <div className="flex items-center justify-between gap-2 text-sm">
                      <span className="text-blue-700 dark:text-slate-300">Yesterday {fmt(yesterday)}</span>
                      <Delta today={today} compare={yesterday} label="yday" />
                    </div>
                    <div className="flex items-center justify-between gap-2 text-sm">
                      <span className="text-blue-700 dark:text-slate-300">30-day avg {fmt(average)}</span>
                      <Delta today={today} compare={average} label="avg" />
                    </div>
                  </div>
                </div>
              );
            })}
          </section>

          <section className="grid gap-3 lg:grid-cols-2">
            <div className={PANEL}>
              <h4 className="font-semibold text-blue-950 dark:text-slate-50">Report status</h4>
              <div className="mt-3 space-y-2 text-sm">
                {missing ? (
                  <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-amber-900 dark:border-amber-700 dark:bg-amber-950/50 dark:text-amber-100">
                    <p className="font-medium">{missing} working day{missing === 1 ? "" : "s"} missing a submitted report</p>
                    <p className="mt-1 text-xs opacity-90">{data.missingDates?.slice(0, 8).join(", ")}{missing > 8 ? "…" : ""}</p>
                    <Link href="/production/hub" className="mt-2 inline-block text-sm font-semibold underline">
                      Enter missing days
                    </Link>
                  </div>
                ) : (
                  <div className="rounded-lg border border-emerald-300 bg-emerald-50 p-3 text-emerald-900 dark:border-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-100">
                    Every working day up to this date has a submitted report.
                  </div>
                )}
                {low ? (
                  <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-amber-900 dark:border-amber-700 dark:bg-amber-950/50 dark:text-amber-100">
                    <p className="font-medium">{low} low-stock alert{low === 1 ? "" : "s"}</p>
                    <ul className="mt-1 list-disc pl-4 text-xs">
                      {data.lowStock.map((row) => (
                        <li key={row.key}>
                          {row.key}: {row.level} (min {row.limit})
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : (
                  <p className="text-blue-700 dark:text-slate-300">No low-stock alerts. Set minimums in Masters if you want these warnings.</p>
                )}
              </div>
            </div>

            <div className={PANEL}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="font-semibold text-blue-950 dark:text-slate-50">Stock snapshot</h4>
                <p className="text-xs text-blue-600 dark:text-slate-400">From {data.inventoryDate || "no report yet"}</p>
              </div>
              {data.inventoryDate ? (
                <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {STOCK_KEYS.map((item) => (
                    <div key={item.key} className="rounded-lg border border-blue-100 px-2 py-2 dark:border-slate-700">
                      <p className="text-[11px] text-blue-600 dark:text-slate-400">{item.label}</p>
                      <p className="text-sm font-semibold tabular-nums text-blue-950 dark:text-slate-50">{fmt(n(data.inventory?.[item.key]))}</p>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="mt-3 text-sm text-blue-700 dark:text-slate-300">No stock yet for this date. Save a daily report first.</p>
              )}
            </div>
          </section>
        </>
      ) : null}
    </div>
  );
}
