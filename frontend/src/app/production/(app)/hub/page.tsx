"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { HubDailyForm } from "@/components/production/hub/HubDailyForm";
import { HubDashboard } from "@/components/production/hub/HubDashboard";
import { HubMasters } from "@/components/production/hub/HubMasters";
import { HubMonthly } from "@/components/production/hub/HubMonthly";
import { productionApi, type HubAccess, type HubCatalog, type HubDailyReport } from "@/lib/productionApi";

function today() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function n(value: number | string | undefined) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function blank(date: string, catalog: HubCatalog | null): HubDailyReport {
  return {
    reportDate: date,
    site: "Hub Plant",
    siteCode: "HUB",
    status: "draft",
    remarks: "",
    correctionReason: "",
    gasOverrideReason: "",
    shifts: [],
    inventory: {},
    production: [],
    dryers: (catalog?.dryers || []).map((dryer) => ({
      code: dryer.code, status: "Idle", runs: [], runningHours: 0, downtimeMinutes: 0, downtimeReason: "", material: "", outputKg: 0,
    })),
    hours: (catalog?.units || []).map((unit) => ({
      unit: unit.code, plannedHours: 0, actualHours: 0, stoppageHours: 0, stoppageReason: "", operators: 0, helpers: 0, supervisors: 0, overtimeHours: 0,
    })),
    rejects: [],
    attachments: [],
    receipts: {},
  };
}

function draftKey(date: string) {
  return `hub-draft:${date}`;
}

function withDefaults(date: string, catalog: HubCatalog | null, data: Partial<HubDailyReport> | null): HubDailyReport {
  const base = blank(date, catalog);
  if (!data) return base;
  const savedDryers = data.dryers || [];
  return {
    ...base,
    ...data,
    reportDate: date,
    site: data.site || base.site,
    siteCode: data.siteCode || base.siteCode,
    shifts: data.shifts || [],
    inventory: { ...base.inventory, ...(data.inventory || {}) },
    production: data.production || [],
    dryers: base.dryers.map((dryer) => {
      const saved = savedDryers.find((item) => item.code === dryer.code);
      return { ...dryer, ...(saved || {}), runs: saved?.runs || dryer.runs || [] };
    }),
    hours: data.hours && data.hours.length ? data.hours : base.hours,
    rejects: data.rejects || [],
    attachments: data.attachments || [],
    receipts: data.receipts || {},
  };
}

function HubPlantPage() {
  const [catalog, setCatalog] = useState<HubCatalog | null>(null);
  const [access, setAccess] = useState<HubAccess>({ canView: true, canEdit: true, canApprove: false, canMasters: false, canImport: false });
  const [date, setDate] = useState(today);
  const [form, setForm] = useState<HubDailyReport>(() => blank(today(), null));
  const router = useRouter();
  const searchParams = useSearchParams();
  const requestedTab = searchParams.get("tab");
  const tab = requestedTab === "monthly" || requestedTab === "dashboard" || requestedTab === "masters" ? requestedTab : "daily";
  function setTab(next: "daily" | "monthly" | "dashboard" | "masters") {
    router.replace(next === "daily" ? "/production/hub" : `/production/hub?tab=${next}`);
  }
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [warnings, setWarnings] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [audit, setAudit] = useState<{ action: string; actor: string; createdAt: string; notice?: { note?: string } }[]>([]);
  const [movement, setMovement] = useState<Record<string, number> | null>(null);
  const onError = useCallback((text: string) => setError(text), []);

  useEffect(() => {
    function syncDrafts() {
      for (let index = 0; index < localStorage.length; index += 1) {
        const key = localStorage.key(index);
        if (!key?.startsWith("hub-draft:")) continue;
        const raw = localStorage.getItem(key);
        if (!raw) continue;
        productionApi.saveHubDay({ ...JSON.parse(raw), action: "save" }).then(() => localStorage.removeItem(key)).catch(() => undefined);
      }
    }
    window.addEventListener("online", syncDrafts);
    if (navigator.onLine) syncDrafts();
    return () => window.removeEventListener("online", syncDrafts);
  }, []);

  useEffect(() => {
    productionApi.hubCatalog().then((res) => {
      setCatalog(res.data);
      if (res.data.access) setAccess(res.data.access);
    }).catch((err) => setError(err.message));
  }, []);

  useEffect(() => {
    if (!catalog) return;
    productionApi.hubDay(date).then((res) => {
      if (res.access) setAccess(res.access);
      if (res.data) {
        setForm(withDefaults(date, catalog, res.data));
        localStorage.removeItem(draftKey(date));
      } else {
        const stored = localStorage.getItem(draftKey(date));
        const next = stored ? withDefaults(date, catalog, JSON.parse(stored)) : blank(date, catalog);
        if (!stored && res.suggested?.fromDate) {
          next.inventory = { ...next.inventory, lpg1Start: n(res.suggested.lpg1Start), lpg2Start: n(res.suggested.lpg2Start) };
        }
        setForm(next);
      }
      setWarnings(res.data?.reviewFlags || []);
      setMovement(res.derived?.movement || null);
    }).catch(() => {
      const stored = localStorage.getItem(draftKey(date));
      if (stored) setForm(withDefaults(date, catalog, JSON.parse(stored)));
      setError("The report could not be loaded. A copy on this device is shown when one exists.");
    });
    productionApi.hubAudit(date).then((res) => setAudit(res.data || [])).catch(() => setAudit([]));
  }, [catalog, date]);

  const locked = form.status === "approved" && !access.canApprove;

  async function save(action: string) {
    setBusy(true);
    setError("");
    setMessage("");
    const payload = { ...form, reportDate: date, action };
    try {
      const res = await productionApi.saveHubDay(payload);
      setForm(withDefaults(date, catalog, res.data));
      setWarnings(res.warnings || []);
      setMovement(res.derived?.movement || null);
      localStorage.removeItem(draftKey(date));
      const note = res.notice?.note ? ` ${res.notice.note}` : "";
      setMessage(`${action === "approve" ? "Approved." : action === "submit" ? "Submitted." : action === "return" ? "Returned to draft." : "Saved."}${note}`);
      productionApi.hubAudit(date).then((rows) => setAudit(rows.data || [])).catch(() => undefined);
    } catch (err) {
      const text = err instanceof Error ? err.message : "Save failed";
      if (/failed to fetch|network|load/i.test(text)) {
        localStorage.setItem(draftKey(date), JSON.stringify(form));
        setMessage("Saved on this device. It will send the next time the connection works and you press Save.");
      }
      setError(text);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-blue-950 dark:text-blue-50">Hub Plant</h2>
          <p className="text-sm text-blue-700 dark:text-blue-200">
            Enter the day by plant, then sand drying. Monthly builds from approved days only.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {(["daily", "monthly", "dashboard"] as const).map((item) => (
            <button
              key={item}
              className={
                tab === item
                  ? "rounded-lg bg-blue-800 px-3 py-1.5 text-sm text-white dark:bg-blue-600"
                  : "rounded-lg border border-blue-200 px-3 py-1.5 text-sm text-blue-900 dark:border-slate-600 dark:text-blue-50"
              }
              onClick={() => setTab(item)}
              type="button"
            >
              {item[0].toUpperCase() + item.slice(1)}
            </button>
          ))}
          {access.canMasters ? (
            <button
              className={
                tab === "masters"
                  ? "rounded-lg bg-blue-800 px-3 py-1.5 text-sm text-white dark:bg-blue-600"
                  : "rounded-lg border border-blue-200 px-3 py-1.5 text-sm text-blue-900 dark:border-slate-600 dark:text-blue-50"
              }
              onClick={() => setTab("masters")}
              type="button"
            >
              Masters
            </button>
          ) : null}
        </div>
      </div>
      {error ? <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-950/40 dark:text-red-200">{error}</p> : null}
      {message ? <p className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200">{message}</p> : null}
      {warnings.length ? (
        <ul className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800 dark:bg-amber-950/40 dark:text-amber-100">
          {warnings.map((warning) => (
            <li key={warning}>{warning}</li>
          ))}
        </ul>
      ) : null}

      {tab === "monthly" ? <HubMonthly onError={onError} /> : null}
      {tab === "dashboard" ? <HubDashboard onError={onError} /> : null}
      {tab === "masters" && access.canMasters ? <HubMasters onError={onError} canImport={access.canImport} /> : null}

      {tab === "daily" ? (
        <HubDailyForm
          catalog={catalog}
          access={access}
          date={date}
          setDate={setDate}
          form={form}
          setForm={setForm}
          busy={busy}
          locked={locked}
          movement={movement}
          audit={audit}
          onSave={save}
          onError={setError}
          onMessage={setMessage}
        />
      ) : null}
    </div>
  );
}

export default function HubPlantPageGate() {
  return (
    <React.Suspense fallback={<p className="text-sm text-blue-700">Loading Hub Plant...</p>}>
      <HubPlantPage />
    </React.Suspense>
  );
}
