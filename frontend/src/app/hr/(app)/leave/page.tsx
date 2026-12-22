"use client";

import React, { useEffect, useMemo, useState } from "react";
import { hrApi, hrRole, type HrLeave } from "@/lib/hrApi";
import { HrExportButtons } from "@/components/hr/HrExportButtons";
import { HrImportModal } from "@/components/hr/HrImportModal";
import { HrBadge, HrEmpty, HrPage, hrCard, hrInput } from "@/components/hr/hrUi";

function daysBetween(from: string, to: string) {
  if (!from || !to || to < from) return 0;
  const start = new Date(`${from}T00:00:00Z`).getTime();
  const end = new Date(`${to}T00:00:00Z`).getTime();
  return Math.round((end - start) / 86400000) + 1;
}

export default function HrLeavePage() {
  const [role, setRole] = useState<"master" | "employee">(() => (typeof window === "undefined" ? "master" : hrRole()));
  const [mine, setMine] = useState("");
  const [rows, setRows] = useState<HrLeave[]>([]);
  const [form, setForm] = useState({ type: "annual", from: "", to: "", reason: "" });
  const [error, setError] = useState("");
  const [balances, setBalances] = useState<{ annual: number; casual: number; sick: number } | null>(null);
  const [importing, setImporting] = useState(false);

  const load = () => hrApi.leave().then((res) => setRows(res.data)).catch((err) => setError(err.message));
  useEffect(() => {
    setRole(hrRole());
    setMine(localStorage.getItem("hrEmployeeCode") || "");
    void load();
    if (hrRole() === "employee") {
      hrApi.dashboard().then((res) => {
        const employee = (res.data as { employee?: { leaveBalance?: { annual: number; casual: number; sick: number } } }).employee;
        if (employee?.leaveBalance) setBalances(employee.leaveBalance);
      }).catch(() => undefined);
    }
  }, []);

  const requested = useMemo(() => daysBetween(form.from, form.to), [form.from, form.to]);
  const pending = rows.filter((row) => row.status === "pending");

  const apply = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    try {
      await hrApi.applyLeave(form);
      setForm({ type: "annual", from: "", to: "", reason: "" });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Leave was not submitted");
    }
  };

  const review = async (id: string, decision: "approved" | "rejected") => {
    setError("");
    try {
      await hrApi.reviewLeave(id, decision, decision === "approved" ? "Approved" : "Rejected");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Leave was not updated");
    }
  };

  return (
    <div>
      <HrPage title="Leave" text="Apply here. Approval reduces the balance and marks each day as leave on attendance.">
        {role === "master" ? (
          <div className="flex flex-wrap gap-2">
            <HrExportButtons kind="leave" onError={setError} />
            <button type="button" className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-800" onClick={() => setImporting(true)}>
              Import
            </button>
          </div>
        ) : null}
      </HrPage>
      {error ? <p className="mb-3 text-sm text-rose-700">{error}</p> : null}
      {balances ? (
        <div className="mb-4 grid gap-3 sm:grid-cols-3">
          {(["annual", "casual", "sick"] as const).map((key) => (
            <article key={key} className={`${hrCard} p-4`}>
              <p className="text-xs uppercase tracking-wide text-slate-500">{key}</p>
              <p className="text-2xl font-semibold text-slate-950 dark:text-white">{balances[key]} <span className="text-sm font-normal text-slate-500">left</span></p>
            </article>
          ))}
        </div>
      ) : null}
      <form onSubmit={apply} className={`${hrCard} mb-4 grid gap-3 p-4 md:grid-cols-5`}>
        <select className={hrInput} value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })}>
          <option value="annual">Annual</option>
          <option value="casual">Casual</option>
          <option value="sick">Sick</option>
        </select>
        <input type="date" required className={hrInput} value={form.from} onChange={(e) => setForm({ ...form, from: e.target.value })} />
        <input type="date" required className={hrInput} value={form.to} onChange={(e) => setForm({ ...form, to: e.target.value })} />
        <input className={hrInput} placeholder="Reason" value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} />
        <button className="rounded-xl bg-blue-700 px-4 py-2 text-sm font-semibold text-white" type="submit">Apply {requested ? `${requested} day(s)` : ""}</button>
      </form>
      {pending.length ? (
        <div className="mb-4 grid gap-3 md:grid-cols-2">
          {pending.map((row) => {
            const canDecide = role === "master" || row.employeeCode !== mine;
            return (
              <article key={row._id} className={`${hrCard} p-4`}>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-semibold text-slate-950 dark:text-white">{row.employeeName}</p>
                    <p className="text-sm text-slate-500">{row.employeeCode} · {row.type} · {row.days} day(s)</p>
                    <p className="text-sm text-slate-600">{row.from} to {row.to}</p>
                    {row.reason ? <p className="mt-1 text-sm text-slate-500">{row.reason}</p> : null}
                  </div>
                  <HrBadge tone="amber">Pending</HrBadge>
                </div>
                {canDecide ? (
                  <div className="mt-3 flex gap-2">
                    <button type="button" className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white" onClick={() => void review(row._id, "approved")}>Approve</button>
                    <button type="button" className="rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white" onClick={() => void review(row._id, "rejected")}>Reject</button>
                  </div>
                ) : null}
              </article>
            );
          })}
        </div>
      ) : null}
      {rows.filter((row) => row.status !== "pending").length === 0 && pending.length === 0 ? <HrEmpty title="No leave requests" text="Choose dates and apply. The day count is filled in for you." /> : (
        <div className={`${hrCard} overflow-hidden`}>
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500 dark:bg-slate-800">
              <tr>{["Employee", "Type", "Dates", "Days", "Status"].map((head) => <th key={head} className="px-3 py-2">{head}</th>)}</tr>
            </thead>
            <tbody>
              {rows.filter((row) => row.status !== "pending").map((row) => (
                <tr key={row._id} className="border-t border-slate-100 dark:border-slate-800">
                  <td className="px-3 py-2">{row.employeeCode} {row.employeeName}</td>
                  <td className="px-3 py-2 capitalize">{row.type}</td>
                  <td className="px-3 py-2">{row.from} to {row.to}</td>
                  <td className="px-3 py-2">{row.days}</td>
                  <td className="px-3 py-2"><HrBadge tone={row.status === "approved" ? "green" : "rose"}>{row.status}</HrBadge></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {importing ? <HrImportModal kind="leave" title="Import leave" onClose={() => setImporting(false)} onImported={() => void load()} /> : null}
    </div>
  );
}
