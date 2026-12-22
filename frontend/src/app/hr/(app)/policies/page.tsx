"use client";

import React, { useEffect, useState } from "react";
import { hrApi, hrRole, type HrPolicy } from "@/lib/hrApi";
import { HrExportButtons } from "@/components/hr/HrExportButtons";
import { HrImportModal } from "@/components/hr/HrImportModal";
import { HrEmpty, HrPage, hrCard, hrInput } from "@/components/hr/hrUi";

export default function HrPoliciesPage() {
  const [role, setRole] = useState<"master" | "employee">(() => (typeof window === "undefined" ? "master" : hrRole()));
  const [rows, setRows] = useState<HrPolicy[]>([]);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [error, setError] = useState("");
  const [importing, setImporting] = useState(false);

  const load = () => hrApi.policies().then((res) => setRows(res.data)).catch((err) => setError(err.message));
  useEffect(() => {
    setRole(hrRole());
    void load();
  }, []);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    try {
      await hrApi.savePolicy(title, body);
      setTitle("");
      setBody("");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Policy was not saved");
    }
  };

  return (
    <div>
      <HrPage title="Policies and standards" text="Published notes appear on every employee home screen.">
        {role === "master" ? (
          <div className="flex flex-wrap gap-2">
            <HrExportButtons kind="policies" onError={setError} />
            <button type="button" className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-800" onClick={() => setImporting(true)}>
              Import
            </button>
          </div>
        ) : null}
      </HrPage>
      {error ? <p className="mb-3 text-sm text-rose-700">{error}</p> : null}
      {role === "master" ? (
        <form onSubmit={save} className={`${hrCard} mb-4 space-y-3 p-4`}>
          <input className={hrInput} placeholder="Policy title" value={title} onChange={(e) => setTitle(e.target.value)} required />
          <textarea className={hrInput} rows={4} placeholder="Write the standard in plain language" value={body} onChange={(e) => setBody(e.target.value)} required />
          <button className="rounded-xl bg-slate-950 px-4 py-2 text-sm font-semibold text-white" type="submit">Publish</button>
        </form>
      ) : null}
      {rows.length === 0 ? <HrEmpty title="No policies yet" text="HR office can publish the first standard from this page." /> : (
        <div className="space-y-3">
          {rows.map((policy) => (
            <article key={policy._id} className={`${hrCard} p-5`}>
              <h3 className="text-lg font-semibold text-slate-950 dark:text-white">{policy.title}</h3>
              <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-slate-700 dark:text-slate-200">{policy.body}</p>
            </article>
          ))}
        </div>
      )}
      {importing ? <HrImportModal kind="policies" title="Import policies" onClose={() => setImporting(false)} onImported={() => void load()} /> : null}
    </div>
  );
}
