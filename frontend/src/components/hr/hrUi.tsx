import React from "react";

export const hrCard = "rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-700 dark:bg-slate-900";
export const hrInput =
  "w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm text-slate-900 outline-none ring-blue-500 focus:bg-white focus:ring-2 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100";

export function hoursLabel(minutes: number) {
  const value = Number(minutes) || 0;
  const hours = Math.floor(value / 60);
  const mins = value % 60;
  if (!hours) return `${mins}m`;
  return `${hours}h ${mins}m`;
}

export function personName(first?: string, last?: string) {
  return [first, last].filter(Boolean).join(" ") || "Employee";
}

export function initials(name: string) {
  return name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("");
}

export function HrPage({ title, text, children }: { title: string; text?: string; children?: React.ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h2 className="text-2xl font-semibold tracking-tight text-slate-950 dark:text-white">{title}</h2>
        {text ? <p className="mt-1 max-w-2xl text-sm text-slate-600 dark:text-slate-300">{text}</p> : null}
      </div>
      {children}
    </div>
  );
}

export function HrStat({ label, value, hint, tone = "blue" }: { label: string; value: React.ReactNode; hint?: string; tone?: "blue" | "teal" | "amber" | "rose" }) {
  const tones = {
    blue: "from-blue-600 to-blue-800",
    teal: "from-teal-600 to-teal-800",
    amber: "from-amber-500 to-orange-600",
    rose: "from-rose-500 to-rose-700",
  };
  return (
    <article className={`rounded-2xl bg-gradient-to-br ${tones[tone]} p-4 text-white shadow-sm`}>
      <p className="text-xs font-medium uppercase tracking-wide text-white/80">{label}</p>
      <p className="mt-2 text-3xl font-semibold">{value}</p>
      {hint ? <p className="mt-1 text-xs text-white/80">{hint}</p> : null}
    </article>
  );
}

export function HrBadge({ children, tone = "slate" }: { children: React.ReactNode; tone?: "slate" | "green" | "amber" | "rose" | "blue" }) {
  const tones = {
    slate: "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200",
    green: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200",
    amber: "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-200",
    rose: "bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-200",
    blue: "bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-200",
  };
  return <span className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${tones[tone]}`}>{children}</span>;
}

export function HrEmpty({ title, text }: { title: string; text: string }) {
  return (
    <div className={`${hrCard} px-4 py-10 text-center`}>
      <p className="font-medium text-slate-800 dark:text-slate-100">{title}</p>
      <p className="mt-1 text-sm text-slate-500">{text}</p>
    </div>
  );
}
