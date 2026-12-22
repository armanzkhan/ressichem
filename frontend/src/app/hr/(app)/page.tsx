"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { hrApi, type HrAttendance, type HrEmployee, type HrLeave } from "@/lib/hrApi";
import { HrBadge, HrEmpty, HrPage, HrStat, hoursLabel, hrCard, initials, personName } from "@/components/hr/hrUi";

type Notice = { employeeCode: string; name: string; date: string };

export default function HrDashboardPage() {
  const [error, setError] = useState("");
  const [master, setMaster] = useState<Record<string, unknown> | null>(null);
  const [employee, setEmployee] = useState<HrEmployee | null>(null);
  const [attendance, setAttendance] = useState<HrAttendance[]>([]);
  const [todayPunch, setTodayPunch] = useState<HrAttendance | null>(null);
  const [notices, setNotices] = useState<{ probation: Notice[]; fiveYear: Notice[]; policies: { _id: string; title: string }[] } | null>(null);
  const [clocking, setClocking] = useState(false);
  const [clockNote, setClockNote] = useState("");

  const load = () => {
    hrApi.dashboard().then((res) => {
      const data = res.data as {
        hrRole?: string;
        employee?: HrEmployee;
        attendance?: HrAttendance[];
        todayPunch?: HrAttendance | null;
      };
      if (data.hrRole === "employee") {
        setEmployee(data.employee || null);
        setAttendance(data.attendance || []);
        setTodayPunch(data.todayPunch || null);
        setMaster(null);
      } else {
        setMaster(res.data);
        setEmployee(null);
      }
    }).catch((err) => setError(err.message));
    hrApi.notices().then((res) => setNotices(res.data)).catch(() => undefined);
  };

  useEffect(() => { load(); }, []);

  const punch = async () => {
    setClocking(true);
    setClockNote("");
    setError("");
    try {
      const res = await hrApi.clock();
      setClockNote(res.action === "in" ? "Checked in. Late time is calculated from 09:15." : "Checked out. Early going and overtime are updated.");
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Clock punch failed");
    } finally {
      setClocking(false);
    }
  };

  if (employee) {
    const balance = employee.leaveBalance || { annual: 0, casual: 0, sick: 0 };
    return (
      <div>
        <HrPage title={`Hello, ${personName(employee.firstName, employee.lastName)}`} text={`${employee.employeeCode} · ${employee.designation || "Employee"} · ${employee.department || "No department"}`} />
        {employee.mustChangePassword ? (
          <p className="mb-4 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900">
            Your login was created automatically. <Link href="/hr/profile" className="font-semibold underline">Change the password</Link> before you keep using it.
          </p>
        ) : null}
        {error ? <p className="mb-3 text-sm text-rose-700">{error}</p> : null}
        {clockNote ? <p className="mb-3 text-sm text-emerald-700">{clockNote}</p> : null}
        <section className={`${hrCard} mb-4 flex flex-wrap items-center justify-between gap-4 p-5`}>
          <div>
            <p className="text-sm text-slate-500">Today</p>
            <p className="text-lg font-semibold text-slate-950 dark:text-white">{todayPunch?.checkIn ? `In ${todayPunch.checkIn}${todayPunch.checkOut ? ` · Out ${todayPunch.checkOut}` : ""}` : "Not clocked in"}</p>
            <div className="mt-2 flex flex-wrap gap-2">
              <HrBadge tone={todayPunch?.lateMinutes ? "amber" : "green"}>{todayPunch?.lateMinutes ? `Late ${todayPunch.lateMinutes}m` : "On time"}</HrBadge>
              {todayPunch?.earlyMinutes ? <HrBadge tone="rose">Early {todayPunch.earlyMinutes}m</HrBadge> : null}
              {todayPunch?.overtimeMinutes ? <HrBadge tone="blue">OT {hoursLabel(todayPunch.overtimeMinutes)}</HrBadge> : null}
            </div>
          </div>
          <button type="button" disabled={clocking || Boolean(todayPunch?.checkOut)} onClick={() => void punch()} className="rounded-2xl bg-slate-950 px-5 py-3 text-sm font-semibold text-white disabled:opacity-50">
            {clocking ? "Saving..." : todayPunch?.checkIn ? "Clock out" : "Clock in"}
          </button>
        </section>
        <div className="mb-4 grid gap-3 sm:grid-cols-3">
          <HrStat label="Annual leave" value={balance.annual} hint="days left" />
          <HrStat label="Casual leave" value={balance.casual} hint="days left" tone="teal" />
          <HrStat label="Sick leave" value={balance.sick} hint="days left" tone="amber" />
        </div>
        <Recent attendance={attendance.slice(0, 7)} />
        <Notices notices={notices} />
      </div>
    );
  }

  const pending = (master?.pending as HrLeave[]) || [];
  const week = (master?.week as { date: string; present: number; late: number }[]) || [];
  const departments = (master?.departments as { name: string; count: number }[]) || [];
  const sites = (master?.sites as { hub?: number; lahore?: number; site?: number }) || {};
  const weekHasRows = week.some((day) => day.present || day.late);
  const topDepartments = departments.slice(0, 8);
  const largestDepartment = topDepartments[0]?.count || 1;
  const ink = "currentColor";

  return (
    <div>
      <HrPage title="HR office" text="People at Hub, Lahore, and Site, with today's attendance and leave." />
      {error ? <p className="mb-3 text-sm text-rose-700">{error}</p> : null}
      <div className="mb-4 grid gap-3 sm:grid-cols-3">
        {[
          ["Hub", sites.hub || 0],
          ["Lahore", sites.lahore || 0],
          ["Site", sites.site || 0],
        ].map(([label, count]) => (
          <Link key={String(label)} href="/hr/employees" className={`${hrCard} flex items-center justify-between px-4 py-3`}>
            <span className="text-sm font-medium text-slate-600 dark:text-slate-300">{label}</span>
            <span className="text-2xl font-semibold text-slate-950 dark:text-white">{count}</span>
          </Link>
        ))}
      </div>
      <div className="mb-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <HrStat label="People" value={Number(master?.headcount || 0)} hint="Active" />
        <HrStat label="Present" value={Number(master?.presentToday || 0)} hint="Today" tone="teal" />
        <HrStat label="Late" value={Number(master?.lateToday || 0)} hint="After 09:15" tone="amber" />
        <HrStat label="Leave queue" value={Number(master?.pendingLeave || 0)} hint="Pending" tone="rose" />
      </div>
      <div className="mb-4 grid gap-4 lg:grid-cols-5">
        <section className={`${hrCard} p-4 text-slate-600 lg:col-span-3 dark:text-slate-300`}>
          <h3 className="mb-3 text-sm font-semibold text-slate-800 dark:text-slate-100">Attendance this week</h3>
          {weekHasRows ? (
            <div className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={week}>
                  <CartesianGrid stroke={ink} strokeOpacity={0.15} vertical={false} />
                  <XAxis dataKey="date" tick={{ fontSize: 11, fill: "currentColor" }} axisLine={false} tickLine={false} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: "currentColor" }} axisLine={false} tickLine={false} width={28} />
                  <Tooltip />
                  <Bar dataKey="present" fill="#1d4ed8" radius={[6, 6, 0, 0]} />
                  <Bar dataKey="late" fill="#d97706" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <p className="flex h-40 items-center justify-center text-sm text-slate-500">No attendance has been recorded this week.</p>
          )}
        </section>
        <section className={`${hrCard} p-4 lg:col-span-2`}>
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-800 dark:text-slate-100">Needs a decision</h3>
            <Link href="/hr/leave" className="text-xs font-semibold text-blue-700">Open leave</Link>
          </div>
          {pending.length === 0 ? <p className="text-sm text-slate-500">No leave is waiting.</p> : (
            <ul className="space-y-2">
              {pending.map((row) => (
                <li key={row._id} className="rounded-xl bg-slate-50 px-3 py-2 text-sm dark:bg-slate-800">
                  <p className="font-medium text-slate-900 dark:text-slate-50">{row.employeeName}</p>
                  <p className="text-slate-500">{row.type} · {row.days} day(s) · {row.from}</p>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
      <section className={`${hrCard} mb-4 p-4`}>
        <h3 className="mb-3 text-sm font-semibold text-slate-800 dark:text-slate-100">Largest departments</h3>
        {topDepartments.length === 0 ? <p className="text-sm text-slate-500">Add people to see departments.</p> : (
          <ul className="space-y-2">
            {topDepartments.map((row) => (
              <li key={row.name} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 text-sm">
                <div className="min-w-0">
                  <p className="truncate text-slate-800 dark:text-slate-100">{row.name}</p>
                  <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                    <div className="h-full rounded-full bg-blue-600" style={{ width: `${Math.max(8, Math.round((row.count / largestDepartment) * 100))}%` }} />
                  </div>
                </div>
                <span className="font-semibold text-slate-700 dark:text-slate-200">{row.count}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
      <Notices notices={notices} />
    </div>
  );
}

function Recent({ attendance }: { attendance: HrAttendance[] }) {
  if (!attendance.length) return <HrEmpty title="No punches yet" text="Clock in to start today's record." />;
  return (
    <section className={`${hrCard} mb-4 overflow-hidden`}>
      <table className="w-full text-left text-sm">
        <thead className="bg-slate-50 text-xs uppercase text-slate-500 dark:bg-slate-800">
          <tr>{["Date", "In", "Out", "Worked", "Late", "OT"].map((head) => <th key={head} className="px-3 py-2">{head}</th>)}</tr>
        </thead>
        <tbody>
          {attendance.map((row) => (
            <tr key={row._id} className="border-t border-slate-100 dark:border-slate-800">
              <td className="px-3 py-2">{row.date}</td>
              <td className="px-3 py-2">{row.checkIn || "—"}</td>
              <td className="px-3 py-2">{row.checkOut || "—"}</td>
              <td className="px-3 py-2">{hoursLabel(row.workedMinutes)}</td>
              <td className="px-3 py-2">{row.lateMinutes ? `${row.lateMinutes}m` : "—"}</td>
              <td className="px-3 py-2">{row.overtimeMinutes ? hoursLabel(row.overtimeMinutes) : "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

function Notices({ notices }: { notices: { probation: Notice[]; fiveYear: Notice[]; policies: { _id: string; title: string }[] } | null }) {
  if (!notices) return null;
  return (
    <div className="grid gap-3 lg:grid-cols-3">
      <NoticeCard title="Probation ending" rows={notices.probation} empty="No probation dates in the next month." />
      <NoticeCard title="Five years of service" rows={notices.fiveYear} empty="No five-year dates in the next month." />
      <section className={`${hrCard} p-4`}>
        <h3 className="font-semibold text-slate-900 dark:text-white">Policies</h3>
        {notices.policies.length === 0 ? <p className="mt-2 text-sm text-slate-500">Nothing published yet.</p> : (
          <ul className="mt-2 space-y-1 text-sm text-slate-700 dark:text-slate-200">
            {notices.policies.map((policy) => <li key={policy._id}>{policy.title}</li>)}
          </ul>
        )}
      </section>
    </div>
  );
}

function NoticeCard({ title, rows, empty }: { title: string; rows: Notice[]; empty: string }) {
  return (
    <section className={`${hrCard} p-4`}>
      <h3 className="font-semibold text-slate-900 dark:text-white">{title}</h3>
      {rows.length === 0 ? <p className="mt-2 text-sm text-slate-500">{empty}</p> : (
        <ul className="mt-2 space-y-2">
          {rows.slice(0, 5).map((row) => (
            <li key={`${row.employeeCode}-${row.date}`} className="flex items-center gap-2 text-sm">
              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-blue-100 text-xs font-semibold text-blue-800">{initials(row.name)}</span>
              <span>{row.name}<span className="block text-xs text-slate-500">{row.date}</span></span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
