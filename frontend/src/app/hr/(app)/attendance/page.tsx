"use client";

import React, { useEffect, useState } from "react";
import { hrApi, hrRole, type HrAttendance } from "@/lib/hrApi";
import { HrExportButtons } from "@/components/hr/HrExportButtons";
import { HrImportModal } from "@/components/hr/HrImportModal";
import { HrBadge, HrEmpty, HrPage, hoursLabel, hrCard, hrInput } from "@/components/hr/hrUi";

function today() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export default function HrAttendancePage() {
  const [role, setRole] = useState<"master" | "employee">("master");
  const [rows, setRows] = useState<HrAttendance[]>([]);
  const [form, setForm] = useState({ employeeCode: "", date: today(), checkIn: "09:00", checkOut: "17:30" });
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [clocking, setClocking] = useState(false);
  const [importing, setImporting] = useState(false);

  const load = () => hrApi.attendance().then((res) => setRows(res.data)).catch((err) => setError(err.message));
  useEffect(() => {
    setRole(hrRole());
    void load();
  }, []);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setMessage("");
    try {
      await hrApi.markAttendance(form);
      setMessage("Punch saved. Late, early going, and overtime were calculated.");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Attendance was not saved");
    }
  };

  const punch = async () => {
    setClocking(true);
    setError("");
    setMessage("");
    try {
      const res = await hrApi.clock();
      setMessage(res.action === "in" ? "Checked in." : "Checked out.");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Clock punch failed");
    } finally {
      setClocking(false);
    }
  };

  const present = rows.filter((row) => row.status === "present").length;
  const late = rows.filter((row) => row.lateMinutes > 0).length;

  return (
    <div>
      <HrPage title={role === "employee" ? "My time" : "Time & attendance"} text="The day runs 09:00 to 17:30. After 09:15 is late. Leaving before 17:30 is early. Time past 8.5 hours is overtime.">
        <div className="flex flex-wrap gap-2">
          {role === "master" ? (
            <>
              <HrExportButtons kind="attendance" onError={setError} />
              <button type="button" className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-800" onClick={() => setImporting(true)}>
                Import
              </button>
            </>
          ) : null}
          {role === "employee" ? (
            <button type="button" disabled={clocking} onClick={() => void punch()} className="rounded-xl bg-slate-950 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">
              {clocking ? "Saving..." : "Clock now"}
            </button>
          ) : null}
        </div>
      </HrPage>
      {error ? <p className="mb-3 text-sm text-rose-700">{error}</p> : null}
      {message ? <p className="mb-3 text-sm text-emerald-700">{message}</p> : null}
      <div className="mb-4 flex flex-wrap gap-2">
        <HrBadge tone="blue">{present} present rows</HrBadge>
        <HrBadge tone="amber">{late} late rows</HrBadge>
      </div>
      {role === "master" ? (
        <form onSubmit={save} className={`${hrCard} mb-4 grid gap-3 p-4 md:grid-cols-5`}>
          <input className={hrInput} placeholder="Employee ID" value={form.employeeCode} onChange={(e) => setForm({ ...form, employeeCode: e.target.value })} required />
          <input type="date" className={hrInput} value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} required />
          <input type="time" className={hrInput} value={form.checkIn} onChange={(e) => setForm({ ...form, checkIn: e.target.value })} />
          <input type="time" className={hrInput} value={form.checkOut} onChange={(e) => setForm({ ...form, checkOut: e.target.value })} />
          <button className="rounded-xl bg-blue-700 px-4 py-2 text-sm font-semibold text-white" type="submit">Save punch</button>
        </form>
      ) : null}
      {rows.length === 0 ? <HrEmpty title="No attendance yet" text="A clock punch or an office entry will show up here." /> : (
        <div className={`${hrCard} overflow-hidden`}>
          <table className="w-full table-fixed text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500 dark:bg-slate-800">
              <tr>{["Date", "ID", "In", "Out", "Worked", "Flags", "Source"].map((head) => <th key={head} className="px-3 py-2">{head}</th>)}</tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row._id} className="border-t border-slate-100 dark:border-slate-800">
                  <td className="px-3 py-2">{row.date}</td>
                  <td className="px-3 py-2">{row.employeeCode}</td>
                  <td className="px-3 py-2">{row.checkIn || "—"}</td>
                  <td className="px-3 py-2">{row.checkOut || "—"}</td>
                  <td className="px-3 py-2">{hoursLabel(row.workedMinutes)}</td>
                  <td className="px-3 py-2">
                    <span className="flex flex-wrap gap-1">
                      {row.status === "leave" ? <HrBadge tone="blue">Leave</HrBadge> : null}
                      {row.lateMinutes ? <HrBadge tone="amber">Late {row.lateMinutes}m</HrBadge> : null}
                      {row.earlyMinutes ? <HrBadge tone="rose">Early {row.earlyMinutes}m</HrBadge> : null}
                      {row.overtimeMinutes ? <HrBadge tone="green">OT {hoursLabel(row.overtimeMinutes)}</HrBadge> : null}
                      {!row.lateMinutes && !row.earlyMinutes && row.status !== "leave" ? <HrBadge>Clear</HrBadge> : null}
                    </span>
                  </td>
                  <td className="px-3 py-2 capitalize">{row.source}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {importing ? <HrImportModal kind="attendance" title="Import attendance" onClose={() => setImporting(false)} onImported={() => void load()} /> : null}
    </div>
  );
}
