"use client";

import React, { useState } from "react";
import { Modal } from "@/components/procurement/procurement-ui";
import { hrApi } from "@/lib/hrApi";
import { hrInput } from "./hrUi";

const SITES = [
  { id: "hub", label: "Hub" },
  { id: "lahore", label: "Lahore" },
  { id: "site", label: "Site" },
];

const HELP = {
  employees: "Use the master file for the site you select. Columns: Emp #, Employee Name, Father Name, Designation, Department, Employee CNIC, Date of Birth, CNIC Expiry Date, License Expiry Date, Residential Address, New Residential Address, Personal Contact Number, Personal Contact Number (change), Company Contact Number, Emergency Contact Person, Emergency Contact Number, Appointment Date, Active, Employee Status, Marital Status, family details, and Remarks. Hub, Lahore Factory, Lahore Sales Office, and Site active or non-active sheets are all read. When two sheets use the same Emp #, the second sheet gets its own login, such as LHR-SO-1 for Lahore Sales Office. A blank password becomes Welcome@1234. The login is the site plus Emp #, such as HUB-93. A person with a name but no Emp # receives the next number for that site. Importing the same Emp # again updates the profile and keeps the password.",
  policies: "Title and Policy. A title that already exists is skipped.",
  attendance: "Employee ID, Date, Check In, Check Out. Late, early going, and overtime are calculated from the times.",
  leave: "Employee ID, Type (annual, casual, or sick), From, To, Reason, Status (pending or approved). Approved rows reduce the balance and mark those days as leave.",
};

export function HrImportModal({
  kind,
  title,
  initialSite = "",
  onClose,
  onImported,
}: {
  kind: keyof typeof HELP;
  title: string;
  initialSite?: string;
  onClose: () => void;
  onImported: () => void;
}) {
  const [file, setFile] = useState<File | null>(null);
  const [site, setSite] = useState(initialSite);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState("");
  const [rowErrors, setRowErrors] = useState<{ row: number; message: string }[]>([]);
  const [logins, setLogins] = useState<{ employeeCode: string; temporaryPassword: string }[]>([]);

  const upload = async () => {
    if (!file) {
      setError("Choose a CSV or Excel file");
      return;
    }
    if (kind === "employees" && !site) {
      setError("Choose Hub, Lahore, or Site before importing");
      return;
    }
    if (file.name.startsWith("~$")) {
      setError("That is Excel's temporary lock file, not the workbook. Close the file in Excel, then choose Master  File.xlsx. Do not choose the file that starts with ~$.");
      return;
    }
    setBusy(true);
    setError("");
    setResult("");
    setRowErrors([]);
    setLogins([]);
    try {
      const res = await hrApi.importFile(kind, file, kind === "employees" ? site : "");
      setResult(`${res.created} added. ${res.updated || 0} updated. ${res.skipped} skipped.`);
      setRowErrors(res.errors || []);
      setLogins(res.logins || []);
      if (res.created || res.updated) onImported();
    } catch (err) {
      const message = err instanceof Error ? err.message : "Import failed";
      setError(message === "Failed to fetch" ? "The file could not be uploaded. Close it in Excel, then choose the workbook itself, not the file that starts with ~$." : message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal title={title} onClose={onClose} wide>
      <div className="space-y-3 text-sm text-slate-800 dark:text-slate-100">
        <p>{HELP[kind]}</p>
        {kind === "employees" ? (
          <label className="block text-sm font-medium">
            Site
            <select className={`${hrInput} mt-1`} value={site} onChange={(e) => setSite(e.target.value)}>
              <option value="">Choose a site</option>
              {SITES.map((item) => (
                <option key={item.id} value={item.id}>{item.label}</option>
              ))}
            </select>
          </label>
        ) : null}
        <p>Dates can be YYYY-MM-DD, DD/MM/YYYY, or the date style already used in the master file. Blank rows are ignored.</p>
        <div className="flex flex-wrap gap-2">
          <button type="button" className="rounded-lg border border-slate-300 px-3 py-2" onClick={() => hrApi.importTemplate(kind, "xlsx").catch((err) => setError(err.message))}>
            Download Excel template
          </button>
          <button type="button" className="rounded-lg border border-slate-300 px-3 py-2" onClick={() => hrApi.importTemplate(kind, "csv").catch((err) => setError(err.message))}>
            Download CSV template
          </button>
        </div>
        <input className={hrInput} type="file" accept=".xlsx,.xls,.csv" onChange={(e) => setFile(e.target.files?.[0] || null)} />
        {error ? <p className="text-rose-700">{error}</p> : null}
        {result ? <p className="text-emerald-700">{result}</p> : null}
        {logins.length ? (
          <ul className="max-h-40 space-y-1 overflow-y-auto rounded-xl bg-slate-50 p-3 text-xs dark:bg-slate-800">
            {logins.map((login) => (
              <li key={login.employeeCode}>{login.employeeCode} · {login.temporaryPassword}</li>
            ))}
          </ul>
        ) : null}
        {rowErrors.length ? (
          <ul className="max-h-40 space-y-1 overflow-y-auto text-xs text-rose-700">
            {rowErrors.map((item) => (
              <li key={`${item.row}-${item.message}`}>Row {item.row}: {item.message}</li>
            ))}
          </ul>
        ) : null}
        <button type="button" disabled={busy} className="rounded-xl bg-slate-950 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50" onClick={() => void upload()}>
          {busy ? "Importing..." : "Import"}
        </button>
      </div>
    </Modal>
  );
}
