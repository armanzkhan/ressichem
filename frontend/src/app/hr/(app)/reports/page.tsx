"use client";

import React, { useMemo, useState } from "react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { HrExportButtons } from "@/components/hr/HrExportButtons";
import { hrApi } from "@/lib/hrApi";
import { HrPage, HrStat, hrCard, hrInput } from "@/components/hr/hrUi";

function monthStart() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-01`;
}
function today() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

type Row = { employeeCode: string; name: string; department: string; present: number; leave: number; late: number; early: number; overtimeHours: number };

export default function HrReportsPage() {
  const [from, setFrom] = useState(monthStart);
  const [to, setTo] = useState(today);
  const [department, setDepartment] = useState("");
  const [rows, setRows] = useState<Row[]>([]);
  const [error, setError] = useState("");
  const [ran, setRan] = useState(false);

  const run = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setError("");
    const params = new URLSearchParams({ from, to });
    if (department) params.set("department", department);
    try {
      const res = await hrApi.report(params.toString());
      setRows(res.data);
      setRan(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Report failed");
    }
  };

  const totals = useMemo(() => rows.reduce((sum, row) => ({
    present: sum.present + row.present,
    leave: sum.leave + row.leave,
    late: sum.late + row.late,
    early: sum.early + row.early,
    overtime: sum.overtime + row.overtimeHours,
  }), { present: 0, leave: 0, late: 0, early: 0, overtime: 0 }), [rows]);

  const lateBars = [...rows].filter((row) => row.late).sort((a, b) => b.late - a.late).slice(0, 8).map((row) => ({ name: row.name || row.employeeCode, Late: row.late }));
  const otBars = [...rows].filter((row) => row.overtimeHours).sort((a, b) => b.overtimeHours - a.overtimeHours).slice(0, 8).map((row) => ({ name: row.name || row.employeeCode, Overtime: row.overtimeHours }));

  return (
    <div>
      <HrPage title="Reports" text="Attendance, late arrivals, early going, leave, and overtime for the dates you choose.">
        <div className="flex flex-wrap gap-2">
          <HrExportButtons
            kind="report"
            query={new URLSearchParams({ from, to, ...(department ? { department } : {}) }).toString()}
            onError={setError}
          />
        </div>
      </HrPage>
      <form onSubmit={run} className={`${hrCard} mb-4 grid gap-3 p-4 md:grid-cols-4`}>
        <input type="date" className={hrInput} value={from} onChange={(e) => setFrom(e.target.value)} />
        <input type="date" className={hrInput} value={to} onChange={(e) => setTo(e.target.value)} />
        <input className={hrInput} value={department} onChange={(e) => setDepartment(e.target.value)} placeholder="Department, or leave blank" />
        <button className="rounded-xl bg-slate-950 px-4 py-2 text-sm font-semibold text-white" type="submit">Run report</button>
      </form>
      {error ? <p className="mb-3 text-sm text-rose-700">{error}</p> : null}
      {ran ? (
        <div className="mb-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
          <HrStat label="Present days" value={totals.present} />
          <HrStat label="Leave days" value={totals.leave} tone="teal" />
          <HrStat label="Late days" value={totals.late} tone="amber" />
          <HrStat label="Early days" value={totals.early} tone="rose" />
          <HrStat label="Overtime hours" value={totals.overtime.toFixed(1)} />
        </div>
      ) : null}
      {lateBars.length || otBars.length ? (
        <div className="mb-4 grid gap-4 lg:grid-cols-2">
          <Chart title="Late arrivals" data={lateBars} color="#d97706" dataKey="Late" />
          <Chart title="Overtime hours" data={otBars} color="#0f766e" dataKey="Overtime" />
        </div>
      ) : null}
      {ran ? (
        <div className={`${hrCard} overflow-hidden`}>
          <table className="w-full table-fixed text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500 dark:bg-slate-800">
              <tr>{["Employee", "Department", "Present", "Leave", "Late", "Early", "OT h"].map((head) => <th key={head} className="px-3 py-2">{head}</th>)}</tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.employeeCode} className="border-t border-slate-100 dark:border-slate-800">
                  <td className="break-words px-3 py-2">{row.employeeCode} {row.name}</td>
                  <td className="break-words px-3 py-2">{row.department || "—"}</td>
                  <td className="px-3 py-2">{row.present}</td>
                  <td className="px-3 py-2">{row.leave}</td>
                  <td className="px-3 py-2">{row.late}</td>
                  <td className="px-3 py-2">{row.early}</td>
                  <td className="px-3 py-2">{row.overtimeHours}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </div>
  );
}

function Chart({ title, data, color, dataKey }: { title: string; data: { name: string }[]; color: string; dataKey: string }) {
  if (!data.length) return null;
  return (
    <section className={`${hrCard} p-4`}>
      <h3 className="mb-2 text-sm font-semibold text-slate-800 dark:text-slate-100">{title}</h3>
      <div className="overflow-hidden" style={{ height: Math.max(180, data.length * 36) }}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} layout="vertical" margin={{ left: 8, right: 12, top: 4, bottom: 4 }}>
            <CartesianGrid strokeDasharray="3 3" opacity={0.25} horizontal={false} />
            <XAxis type="number" tick={{ fontSize: 11 }} />
            <YAxis type="category" dataKey="name" width={120} tick={{ fontSize: 11 }} />
            <Tooltip />
            <Bar dataKey={dataKey} fill={color} radius={[0, 6, 6, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </section>
  );
}
