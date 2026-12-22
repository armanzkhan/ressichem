"use client";

import React, { useEffect, useMemo, useState } from "react";
import { procurementLabelClass } from "@/components/procurement/procurementTheme";
import { hrApi, type HrEmployee } from "@/lib/hrApi";
import { HrExportButtons } from "@/components/hr/HrExportButtons";
import { HrImportModal } from "@/components/hr/HrImportModal";
import { HrBadge, HrEmpty, HrPage, hrCard, hrInput, initials, personName } from "@/components/hr/hrUi";

const SITES = [
  { id: "all", label: "All sites" },
  { id: "hub", label: "Hub" },
  { id: "lahore", label: "Lahore" },
  { id: "site", label: "Site" },
] as const;

const SITE_LABEL: Record<string, string> = { hub: "Hub", lahore: "Lahore", site: "Site" };

const empty = {
  site: "hub", employeeCode: "", firstName: "", lastName: "", fatherName: "", department: "", designation: "", managerCode: "", email: "", phone: "",
  cnic: "", address: "", dateOfBirth: "", emergencyName: "", emergencyPhone: "", joinDate: "", status: "probation",
};

export default function HrEmployeesPage() {
  const [rows, setRows] = useState<HrEmployee[]>([]);
  const [form, setForm] = useState(empty);
  const [query, setQuery] = useState("");
  const [picture, setPicture] = useState<File | null>(null);
  const [documents, setDocuments] = useState<FileList | null>(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [open, setOpen] = useState(false);
  const [importing, setImporting] = useState(false);
  const [site, setSite] = useState<(typeof SITES)[number]["id"]>("all");
  const [selected, setSelected] = useState<HrEmployee | null>(null);

  const load = () => hrApi.employees().then((res) => setRows(res.data)).catch((err) => setError(err.message));
  useEffect(() => { void load(); }, []);

  const shown = useMemo(() => {
    const term = query.trim().toLowerCase();
    return rows.filter((row) => {
      if (site !== "all" && row.site !== site) return false;
      if (!term) return true;
      return `${row.employeeCode} ${row.empNo || ""} ${row.firstName} ${row.lastName} ${row.fatherName || ""} ${row.department} ${row.designation}`.toLowerCase().includes(term);
    });
  }, [rows, query, site]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setMessage("");
    const data = new FormData();
    Object.entries(form).forEach(([key, value]) => data.append(key, value));
    if (picture) data.append("picture", picture);
    if (documents) Array.from(documents).forEach((file) => data.append("documents", file));
    try {
      const res = await hrApi.createEmployee(data);
      setMessage(`${res.login.employeeCode} can sign in with temporary password ${res.login.temporaryPassword}`);
      setForm(empty);
      setPicture(null);
      setDocuments(null);
      setOpen(false);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create the employee");
    }
  };

  const field = (key: keyof typeof empty, label: string, type = "text") => (
    <label className={procurementLabelClass} key={key}>
      {label}
      <input className={hrInput} type={type} required={key === "firstName" || key === "joinDate"} value={form[key]} onChange={(e) => setForm({ ...form, [key]: e.target.value })} />
    </label>
  );

  return (
    <div>
      <HrPage title="People" text="Hub, Lahore, and Site each keep their own Emp #. Import uses the master-file columns for the site you choose.">
        <div className="flex flex-wrap gap-2">
          <HrExportButtons kind="employees" query={site === "all" ? "" : `site=${site}`} onError={setError} />
          <button type="button" className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-800" onClick={() => setImporting(true)}>
            Import
          </button>
          <button type="button" className="rounded-xl bg-slate-950 px-4 py-2 text-sm font-semibold text-white" onClick={() => setOpen((value) => !value)}>
            {open ? "Close form" : "Add employee"}
          </button>
        </div>
      </HrPage>
      {error ? <p className="mb-3 text-sm text-rose-700">{error}</p> : null}
      {message ? <p className="mb-3 rounded-xl bg-emerald-50 px-3 py-2 text-sm text-emerald-800">{message}</p> : null}
      {open ? (
        <form onSubmit={submit} className={`${hrCard} mb-4 grid gap-3 p-4 md:grid-cols-3`}>
          <p className="md:col-span-3 text-sm font-semibold text-slate-800 dark:text-slate-100">Work</p>
          <label className={procurementLabelClass}>Site
            <select className={hrInput} value={form.site} onChange={(e) => setForm({ ...form, site: e.target.value })}>
              <option value="hub">Hub</option>
              <option value="lahore">Lahore</option>
              <option value="site">Site</option>
            </select>
          </label>
          {field("employeeCode", "Emp #")}
          {field("firstName", "First name")}
          {field("lastName", "Last name")}
          {field("fatherName", "Father name")}
          {field("department", "Department")}
          {field("designation", "Designation")}
          {field("managerCode", "Manager ID")}
          {field("joinDate", "Joining date", "date")}
          <label className={procurementLabelClass}>Status
            <select className={hrInput} value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
              <option value="probation">Probation</option>
              <option value="confirmed">Confirmed</option>
            </select>
          </label>
          <p className="md:col-span-3 text-sm font-semibold text-slate-800 dark:text-slate-100">Personal</p>
          {field("email", "Email", "email")}
          {field("phone", "Phone")}
          {field("cnic", "CNIC")}
          {field("dateOfBirth", "Date of birth", "date")}
          {field("emergencyName", "Emergency contact")}
          {field("emergencyPhone", "Emergency phone")}
          <label className={`${procurementLabelClass} md:col-span-3`}>Address<input className={hrInput} value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} /></label>
          <label className={procurementLabelClass}>Picture<input className={hrInput} type="file" accept="image/*" onChange={(e) => setPicture(e.target.files?.[0] || null)} /></label>
          <label className={procurementLabelClass}>Documents<input className={hrInput} type="file" multiple onChange={(e) => setDocuments(e.target.files)} /></label>
          <div className="flex items-end"><button className="rounded-xl bg-blue-700 px-4 py-2.5 text-sm font-semibold text-white" type="submit">Create login</button></div>
        </form>
      ) : null}
      <div className="mb-4 flex flex-wrap items-center gap-2">
        {SITES.map((item) => (
          <button key={item.id} type="button" onClick={() => setSite(item.id)} className={`rounded-full px-3 py-1.5 text-sm font-semibold ${site === item.id ? "bg-slate-950 text-white" : "bg-white text-slate-700 ring-1 ring-slate-200"}`}>
            {item.label}
          </button>
        ))}
        <input className={`${hrInput} max-w-md`} placeholder="Search name, Emp #, or department" value={query} onChange={(e) => setQuery(e.target.value)} />
      </div>
      {shown.length === 0 ? <HrEmpty title="No people yet" text="Add the first employee to start attendance and leave." /> : (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {shown.map((row) => {
            const name = personName(row.firstName, row.lastName);
            return (
              <button key={row._id} type="button" onClick={() => setSelected(row)} className={`${hrCard} p-4 text-left transition hover:ring-2 hover:ring-blue-500`}>
                <div className="flex items-center gap-3">
                  <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-blue-600 text-sm font-semibold text-white">{initials(name)}</span>
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-slate-950 dark:text-white">{name}</p>
                    <p className="text-xs text-slate-500">{[SITE_LABEL[row.site || "site"] || "Site", row.unit, row.employeeCode].filter(Boolean).join(" · ")}</p>
                  </div>
                  <HrBadge tone={row.status === "confirmed" ? "green" : row.status === "inactive" ? "rose" : "amber"}>{row.status}</HrBadge>
                </div>
                <p className="mt-3 text-sm text-slate-700 dark:text-slate-200">{row.designation || "No designation"} · {row.department || "No department"}</p>
                <p className="mt-1 text-xs text-slate-500">Joined {row.joinDate || "—"} · Probation ends {row.probationEnd || "—"}</p>
              </button>
            );
          })}
        </div>
      )}
      {selected ? <PersonRecord person={selected} onClose={() => setSelected(null)} /> : null}
      {importing ? <HrImportModal kind="employees" title="Import people" initialSite={site === "all" ? "" : site} onClose={() => setImporting(false)} onImported={() => void load()} /> : null}
    </div>
  );
}

function PersonRecord({ person, onClose }: { person: HrEmployee; onClose: () => void }) {
  const name = personName(person.firstName, person.lastName);
  const lines = [
    ["Login", person.employeeCode],
    ["Site", [SITE_LABEL[person.site || "site"], person.unit].filter(Boolean).join(" · ")],
    ["Father name", person.fatherName],
    ["Designation", person.designation],
    ["Department", person.department],
    ["CNIC", person.cnic],
    ["CNIC expiry", person.cnicExpiry],
    ["License expiry", person.licenseExpiry],
    ["Date of birth", person.dateOfBirth],
    ["Personal phone", person.phone],
    ["Other phone", person.phoneAlt],
    ["Company phone", person.companyPhone],
    ["Email", person.email],
    ["Address", person.address],
    ["New address", person.newAddress],
    ["Emergency contact", person.emergencyName],
    ["Emergency phone", person.emergencyPhone],
    ["Marital status", person.maritalStatus],
    ["Family", person.familyDetails],
    ["Family update", person.familyUpdate],
    ["Appointment date", person.joinDate],
    ["Employee status", person.employmentStatus || person.status],
    ["Remarks", person.remarks],
  ].filter(([, value]) => String(value || "").trim());

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-950/40" onClick={onClose}>
      <article className="h-full w-full max-w-lg overflow-y-auto bg-white p-5 pt-16 shadow-xl dark:bg-slate-900" onClick={(event) => event.stopPropagation()}>
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="text-xl font-semibold text-slate-950 dark:text-white">{name}</h3>
            <p className="text-sm text-slate-500">{person.employeeCode}</p>
          </div>
          <button type="button" className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm" onClick={onClose}>Close</button>
        </div>
        <dl className="mt-5 space-y-3">
          {lines.map(([label, value]) => (
            <div key={label}>
              <dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</dt>
              <dd className="whitespace-pre-wrap text-sm text-slate-900 dark:text-slate-100">{value}</dd>
            </div>
          ))}
        </dl>
      </article>
    </div>
  );
}
