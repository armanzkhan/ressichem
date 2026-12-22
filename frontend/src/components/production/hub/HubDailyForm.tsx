"use client";

import React, { useMemo, useState } from "react";
import {
  procurementFieldClass,
  procurementLabelClass,
  procurementPanelClass,
} from "@/components/procurement/procurementTheme";
import { HubProductPicker } from "@/components/production/hub/HubProductPicker";
import type { HubAccess, HubCatalog, HubDailyReport, HubProduct } from "@/lib/productionApi";
import { productionApi } from "@/lib/productionApi";

const PANEL = `${procurementPanelClass} rounded-xl p-4 dark:bg-[#0f172a]`;
const BTN_SECONDARY =
  "rounded-lg border border-blue-300 px-4 py-2 text-sm font-medium text-blue-900 disabled:opacity-50 dark:border-slate-500 dark:text-blue-50 dark:hover:bg-slate-800";
const BTN_PRIMARY =
  "rounded-lg bg-blue-800 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50 dark:bg-blue-600";

const PLANT_UNITS = [
  { code: "SUR", title: "Suria Plant", hint: "DM-1 bags" },
  { code: "JUN", title: "Junejo Plant", hint: "Bags" },
  { code: "MTC", title: "M-Tec Plant", hint: "(kg) output" },
  { code: "TGP", title: "Tile Grout Packing", hint: "Packing (kg)" },
] as const;

const GAS_FIELDS = [
  ["lpg1Start", "Tank 1 open %"],
  ["lpg1End", "Tank 1 close %"],
  ["lpg1Refill", "Tank 1 refill %"],
  ["lpg2Start", "Tank 2 open %"],
  ["lpg2End", "Tank 2 close %"],
  ["lpg2Refill", "Tank 2 refill %"],
] as const;

const CEMENT_FIELDS = [
  ["greyCementSilo4", "Grey cement silo 4 (kg)"],
  ["greyCementSilo5", "Grey cement silo 5 (kg)"],
  ["whiteCement", "White cement (kg)"],
] as const;

const SAND_FIELDS = [
  ["whiteSandDumpers", "White silica dumpers"],
  ["redSandDumpers", "Red silica dumpers"],
  ["sievedSilo1", "Sieved silo 1 (kg)"],
  ["sievedSilo2", "Sieved silo 2 (kg)"],
  ["sievedSilo3", "Sieved silo 3 (kg)"],
] as const;

const OTHER_FIELDS = [
  ["emptyBags", "Empty bags"],
  ["hopperBatches", "Hopper batches"],
] as const;

const RECEIPT_FIELDS = [
  ["greyCementKg", "Grey cement (kg)"],
  ["whiteCementKg", "White cement (kg)"],
  ["whiteSandDumpers", "White silica dumpers"],
  ["redSandDumpers", "Red silica dumpers"],
] as const;

function ReasonInput({
  value,
  suggestions,
  listId,
  onChange,
  placeholder = "Type or pick a reason",
}: {
  value: string;
  suggestions: string[];
  listId: string;
  onChange: (value: string) => void;
  placeholder?: string;
}) {
  return (
    <>
      <input
        className={procurementFieldClass}
        list={listId}
        placeholder={placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
      <datalist id={listId}>
        {suggestions.filter(Boolean).map((reason) => (
          <option key={reason} value={reason} />
        ))}
      </datalist>
    </>
  );
}

function showHubName(value: string) {
  return String(value || "")
    .replace(/silica sand/gi, "silica")
    .replace(/\bSand\b/g, "Silica")
    .replace(/\bsand\b/g, "silica");
}

function n(value: number | string | undefined) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function blankLine(unit: string) {
  return {
    unit,
    productCode: "",
    productName: "",
    shade: "",
    packKg: unit === "MTC" || unit === "TGP" ? 1 : 20,
    batches: 0,
    quantity: 0,
    sample: false,
    remarks: "",
  };
}

function SectionNav({
  items,
}: {
  items: { id: string; label: string; count?: number }[];
}) {
  return (
    <nav className="flex gap-2 overflow-x-auto pb-1">
      {items.map((item) => (
        <a
          key={item.id}
          href={`#${item.id}`}
          className="shrink-0 rounded-full border border-blue-200 bg-white px-3 py-1.5 text-xs font-medium text-blue-800 hover:bg-blue-50 dark:border-slate-600 dark:bg-slate-900 dark:text-blue-100 dark:hover:bg-slate-800"
        >
          {item.label}
          {item.count != null && item.count > 0 ? (
            <span className="ml-1 rounded-full bg-blue-100 px-1.5 text-[10px] text-blue-900 dark:bg-slate-700 dark:text-blue-50">{item.count}</span>
          ) : null}
        </a>
      ))}
    </nav>
  );
}

function Collapsible({
  id,
  title,
  summary,
  defaultOpen = false,
  children,
}: {
  id: string;
  title: string;
  summary?: string;
  defaultOpen?: boolean;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <section id={id} className={PANEL}>
      <button
        type="button"
        className="flex w-full items-start justify-between gap-3 text-left"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
      >
        <div>
          <h3 className="font-semibold text-blue-950 dark:text-blue-50">{title}</h3>
          {summary ? <p className="mt-0.5 text-xs text-blue-600 dark:text-blue-300">{summary}</p> : null}
        </div>
        <span className="mt-0.5 text-sm text-blue-700 dark:text-blue-200">{open ? "Hide" : "Show"}</span>
      </button>
      {open ? <div className="mt-4">{children}</div> : null}
    </section>
  );
}

function ProductionLineCard({
  line,
  displayIndex,
  globalIndex,
  products,
  onChange,
  onRemove,
}: {
  line: HubDailyReport["production"][number];
  displayIndex: number;
  globalIndex: number;
  products: HubProduct[];
  onChange: (index: number, next: HubDailyReport["production"][number]) => void;
  onRemove: (index: number) => void;
}) {
  const product = products.find((item) => item.code === line.productCode);
  const kg = line.sample ? 0 : n(line.quantity) * (n(line.packKg) || 0);

  return (
    <div className="rounded-xl border border-blue-100 bg-blue-50/40 p-3 dark:border-slate-700 dark:bg-[#020617]">
      <div className="mb-2 flex items-center justify-between gap-2">
        <p className="text-xs font-medium text-blue-700 dark:text-blue-300">Line {displayIndex + 1}</p>
        <button type="button" className="text-xs text-red-600 hover:underline" onClick={() => onRemove(globalIndex)}>
          Remove
        </button>
      </div>
      <HubProductPicker
        products={products}
        valueCode={line.productCode}
        valueName={line.productName}
        onChange={(picked) => {
          if (!picked) {
            onChange(globalIndex, { ...line, productCode: "", productName: "" });
            return;
          }
          onChange(globalIndex, {
            ...line,
            productCode: picked.code,
            productName: picked.name,
            packKg: picked.packKg ?? line.packKg,
            shade: picked.shades?.includes(line.shade) ? line.shade : "",
          });
        }}
      />
      <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
        {product?.shades?.length ? (
          <label className={procurementLabelClass}>
            Shade
            <select className={procurementFieldClass} value={line.shade} onChange={(e) => onChange(globalIndex, { ...line, shade: e.target.value })}>
              <option value="">—</option>
              {product.shades.map((shade) => (
                <option key={shade}>{shade}</option>
              ))}
            </select>
          </label>
        ) : (
          <label className={procurementLabelClass}>
            Shade
            <input className={procurementFieldClass} value={line.shade} onChange={(e) => onChange(globalIndex, { ...line, shade: e.target.value })} />
          </label>
        )}
        <label className={procurementLabelClass}>
          Pack (kg)
          <input className={procurementFieldClass} type="number" value={line.packKg} onChange={(e) => onChange(globalIndex, { ...line, packKg: Number(e.target.value) || 0 })} />
        </label>
        <label className={procurementLabelClass}>
          Batches
          <input className={procurementFieldClass} type="number" value={line.batches} onChange={(e) => onChange(globalIndex, { ...line, batches: Number(e.target.value) || 0 })} />
        </label>
        <label className={procurementLabelClass}>
          Qty
          <input className={procurementFieldClass} type="number" value={line.quantity} onChange={(e) => onChange(globalIndex, { ...line, quantity: Number(e.target.value) || 0 })} />
        </label>
      </div>
      <div className="mt-2 flex items-center justify-between text-sm">
        <span className="font-medium text-blue-900 dark:text-blue-100">{kg} (kg)</span>
        <label className="flex items-center gap-2 text-sm text-blue-900 dark:text-blue-100">
          <input type="checkbox" checked={line.sample} onChange={(e) => onChange(globalIndex, { ...line, sample: e.target.checked })} />
          Sample — no (kg)
        </label>
      </div>
    </div>
  );
}

export function HubDailyForm({
  catalog,
  access,
  date,
  setDate,
  form,
  setForm,
  busy,
  locked,
  movement,
  audit,
  onSave,
  onError,
  onMessage,
}: {
  catalog: HubCatalog | null;
  access: HubAccess;
  date: string;
  setDate: (value: string) => void;
  form: HubDailyReport;
  setForm: React.Dispatch<React.SetStateAction<HubDailyReport>>;
  busy: boolean;
  locked: boolean;
  movement: Record<string, number> | null;
  audit: { action: string; actor: string; createdAt: string; notice?: { note?: string } }[];
  onSave: (action: string) => void;
  onError: (message: string) => void;
  onMessage: (message: string) => void;
}) {
  const gas1 = n(form.inventory.lpg1Start) - n(form.inventory.lpg1End) + n(form.inventory.lpg1Refill);
  const gas2 = n(form.inventory.lpg2Start) - n(form.inventory.lpg2End) + n(form.inventory.lpg2Refill);
  const gas1Kg = catalog?.lpgTank1Kg ? (gas1 / 100) * catalog.lpgTank1Kg : null;
  const gas2Kg = catalog?.lpgTank2Kg ? (gas2 / 100) * catalog.lpgTank2Kg : null;
  const sandKg = form.dryers.reduce((sum, dryer) => sum + n(dryer.outputKg), 0);
  const gasKg = gas1Kg == null && gas2Kg == null ? null : (gas1Kg || 0) + (gas2Kg || 0);
  const perTonne = gasKg != null && sandKg > 0 ? gasKg / (sandKg / 1000) : null;

  const unitName = useMemo(() => {
    const map = new Map((catalog?.units || []).map((u) => [u.code, u.name]));
    return (code: string) => map.get(code) || code;
  }, [catalog]);

  const dryerName = useMemo(() => {
    const map = new Map((catalog?.dryers || []).map((d) => [d.code, d.name]));
    return (code: string) => map.get(code) || code;
  }, [catalog]);

  function productsFor(unit: string) {
    return (catalog?.products || []).filter((product) => !product.units?.length || product.units.includes(unit));
  }

  function applyShifts(names: string[]) {
    let planned = 0;
    for (const name of names) {
      const shift = catalog?.shifts.find((item) => item.name === name);
      if (!shift?.start || !shift?.end) continue;
      const [sh, sm] = shift.start.split(":").map(Number);
      const [eh, em] = shift.end.split(":").map(Number);
      const minutes = eh * 60 + em - (sh * 60 + sm);
      if (minutes > 0) planned += minutes / 60;
    }
    setForm((current) => ({
      ...current,
      shifts: names,
      hours: current.hours.map((row) => ({ ...row, plannedHours: planned })),
    }));
  }

  function updateProduction(globalIndex: number, next: HubDailyReport["production"][number]) {
    setForm((c) => {
      const production = [...c.production];
      production[globalIndex] = next;
      return { ...c, production };
    });
  }

  function removeProduction(globalIndex: number) {
    setForm((c) => ({ ...c, production: c.production.filter((_, i) => i !== globalIndex) }));
  }

  function addProduction(unit: string) {
    setForm((c) => ({ ...c, production: [...c.production, blankLine(unit)] }));
  }

  const statusTone =
    form.status === "approved"
      ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200"
      : form.status === "submitted"
        ? "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-100"
        : "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200";

  const productionCount = form.production.length;
  const sandActive = form.dryers.filter((d) => n(d.outputKg) > 0 || d.status === "Running").length;
  const showStopReason = form.hours.some((row) => n(row.stoppageHours) > 0);

  return (
    <div className="space-y-4 pb-24">
      <section className={`${PANEL} sticky top-0 z-30 dark:bg-[#0f172a]`}>
        <div className="flex flex-wrap items-end gap-3">
          <label className={procurementLabelClass}>
            Report date
            <input className={procurementFieldClass} type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </label>
          <label className={procurementLabelClass}>
            Site
            <select
              className={procurementFieldClass}
              value={form.siteCode || "HUB"}
              onChange={(e) => {
                const site = (catalog?.sites || []).find((item) => item.code === e.target.value);
                setForm((c) => ({ ...c, siteCode: e.target.value, site: site?.name || "Hub Plant" }));
              }}
            >
              {(catalog?.sites || [{ code: "HUB", name: "Hub Plant" }]).map((site) => (
                <option key={site.code} value={site.code}>
                  {site.name}
                </option>
              ))}
            </select>
          </label>
          <div>
            <p className="text-sm font-medium text-blue-800 dark:text-blue-200">Status</p>
            <p className={`mt-1 inline-flex rounded-lg px-3 py-2 text-sm font-semibold capitalize ${statusTone}`}>{form.status}</p>
          </div>
          <div className="ml-auto flex flex-wrap gap-2">
            <button type="button" disabled={busy || locked || !access.canEdit} className={BTN_PRIMARY} onClick={() => onSave("save")}>
              Save draft
            </button>
            <button
              type="button"
              disabled={busy || !access.canEdit || form.status === "approved"}
              className={BTN_SECONDARY}
              onClick={() => onSave("submit")}
            >
              Submit
            </button>
            {access.canApprove ? (
              <>
                <button
                  type="button"
                  disabled={busy || form.status !== "submitted"}
                  className="rounded-lg border border-emerald-400 px-4 py-2 text-sm font-medium text-emerald-800 disabled:opacity-50 dark:border-emerald-500 dark:text-emerald-200"
                  onClick={() => onSave("approve")}
                >
                  Approve
                </button>
                <button type="button" disabled={busy || form.status !== "submitted"} className={BTN_SECONDARY} onClick={() => onSave("return")}>
                  Return
                </button>
              </>
            ) : null}
            <button
              type="button"
              className={BTN_SECONDARY}
              onClick={() => productionApi.exportHubDailyPdf(date).catch((err) => onError(err.message))}
            >
              PDF
            </button>
          </div>
        </div>
        <div className="mt-3">
          <p className="mb-1 text-xs font-medium text-blue-700 dark:text-blue-300">Shifts worked</p>
          <div className="flex flex-wrap gap-2">
            {(catalog?.shifts || []).map((shift) => {
              const checked = (form.shifts || []).includes(shift.name);
              return (
                <label
                  key={shift.name}
                  className={`inline-flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-1.5 text-sm ${
                    checked
                      ? "border-blue-500 bg-blue-50 text-blue-900 dark:border-blue-400 dark:bg-slate-800 dark:text-blue-50"
                      : "border-blue-100 text-blue-800 dark:border-slate-700 dark:text-blue-100"
                  }`}
                >
                  <input
                    type="checkbox"
                    className="sr-only"
                    checked={checked}
                    onChange={(e) =>
                      applyShifts(
                        e.target.checked
                          ? [...(form.shifts || []), shift.name]
                          : (form.shifts || []).filter((name) => name !== shift.name)
                      )
                    }
                  />
                  {shift.name}
                  <span className="text-xs text-blue-600 dark:text-blue-300">
                    {shift.start}–{shift.end}
                  </span>
                </label>
              );
            })}
          </div>
        </div>
        <p className="mt-3 text-xs text-blue-700 dark:text-blue-300">
          Gas today: tank 1 {gas1.toFixed(1)}%{gas1Kg == null ? "" : ` ${gas1Kg.toFixed(0)} (kg)`}, tank 2 {gas2.toFixed(1)}%
          {gas2Kg == null ? "" : ` ${gas2Kg.toFixed(0)} (kg)`}
          {perTonne == null ? "" : ` · ${perTonne.toFixed(1)} kg gas / tonne sand`}
          {sandKg ? ` · sand ${sandKg} kg` : ""}
        </p>
        <div className="mt-3">
          <SectionNav
            items={[
              { id: "hub-production", label: "1. Production", count: productionCount },
              { id: "hub-sand", label: "2. Sand drying", count: sandActive },
              { id: "hub-stock", label: "3. Stock & gas" },
              { id: "hub-hours", label: "4. Hours & crew" },
              { id: "hub-finish", label: "5. Finish" },
            ]}
          />
        </div>
      </section>

      <section id="hub-production" className="space-y-3">
        <div>
          <h3 className="text-lg font-semibold text-blue-950 dark:text-blue-50">Production</h3>
          <p className="text-sm text-blue-700 dark:text-blue-200">
            Enter each plant separately. Add a product, search it, then qty. Sand drying is the next section.
          </p>
        </div>
        {PLANT_UNITS.map((plant) => {
          const lines = form.production
            .map((line, index) => ({ line, index }))
            .filter(({ line }) => line.unit === plant.code);
          const plantKg = lines.reduce(
            (sum, { line }) => sum + (line.sample ? 0 : n(line.quantity) * (n(line.packKg) || 0)),
            0
          );
          return (
            <div key={plant.code} className={PANEL}>
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h4 className="font-semibold text-blue-950 dark:text-blue-50">{plant.title}</h4>
                  <p className="text-xs text-blue-600 dark:text-blue-300">
                    {plant.hint} · {lines.length} line{lines.length === 1 ? "" : "s"} · {plantKg} (kg)
                  </p>
                </div>
                <button
                  type="button"
                  className="rounded-lg bg-blue-800 px-3 py-1.5 text-sm font-medium text-white"
                  onClick={() => addProduction(plant.code)}
                >
                  Add Product
                </button>
              </div>
              {lines.length === 0 ? (
                <p className="rounded-lg border border-dashed border-blue-200 px-3 py-6 text-center text-sm text-blue-600 dark:border-slate-600 dark:text-blue-300">
                  No output for {plant.title} today. Tap Add Product if this plant ran.
                </p>
              ) : (
                <div className="space-y-3">
                  {lines.map(({ line, index }, displayIndex) => (
                    <ProductionLineCard
                      key={`${plant.code}-${index}`}
                      line={line}
                      displayIndex={displayIndex}
                      globalIndex={index}
                      products={productsFor(plant.code)}
                      onChange={updateProduction}
                      onRemove={removeProduction}
                    />
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </section>

      <section id="hub-sand" className={PANEL}>
        <div className="mb-3">
          <h3 className="font-semibold text-blue-950 dark:text-blue-50">Sand drying & sieving</h3>
          <p className="text-sm text-blue-700 dark:text-blue-200">
            Fill each dryer that ran. Net running hours are calculated from run times when you save.
          </p>
        </div>
        <div className="grid gap-3 lg:grid-cols-2">
          {form.dryers.map((dryer, index) => {
            const throughput = dryer.runningHours > 0 ? (n(dryer.outputKg) / n(dryer.runningHours)).toFixed(1) : "0";
            return (
              <div key={dryer.code} className="rounded-xl border border-blue-100 p-3 dark:border-slate-700">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <div>
                    <p className="font-semibold text-blue-950 dark:text-blue-50">{dryerName(dryer.code)}</p>
                    <p className="text-xs text-blue-600 dark:text-blue-300">{dryer.code}</p>
                  </div>
                  <select
                    className={procurementFieldClass + " !mt-0 max-w-[9rem]"}
                    value={dryer.status}
                    onChange={(e) =>
                      setForm((c) => {
                        const dryers = [...c.dryers];
                        dryers[index] = { ...dryer, status: e.target.value };
                        return { ...c, dryers };
                      })
                    }
                  >
                    {(catalog?.dryerStatuses || []).map((status) => (
                      <option key={status}>{status}</option>
                    ))}
                  </select>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <label className={procurementLabelClass}>
                    Material
                    <select
                      className={procurementFieldClass}
                      value={dryer.material}
                      onChange={(e) =>
                        setForm((c) => {
                          const dryers = [...c.dryers];
                          dryers[index] = { ...dryer, material: e.target.value };
                          return { ...c, dryers };
                        })
                      }
                    >
                      <option value="">—</option>
                      {dryer.material && !(catalog?.sandMaterials || []).includes(dryer.material) ? (
                        <option value={dryer.material}>{dryer.material}</option>
                      ) : null}
                      {(catalog?.sandMaterials || []).map((name) => (
                        <option key={name} value={name}>
                          {name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className={procurementLabelClass}>
                    Output kg
                    <input
                      className={procurementFieldClass}
                      type="number"
                      value={dryer.outputKg}
                      onChange={(e) =>
                        setForm((c) => {
                          const dryers = [...c.dryers];
                          dryers[index] = { ...dryer, outputKg: Number(e.target.value) || 0 };
                          return { ...c, dryers };
                        })
                      }
                    />
                  </label>
                  {catalog?.gasRule === "meter" ? (
                    <label className={procurementLabelClass}>
                      Gas kg
                      <input
                        className={procurementFieldClass}
                        type="number"
                        value={dryer.gasKg || ""}
                        onChange={(e) =>
                          setForm((c) => {
                            const dryers = [...c.dryers];
                            dryers[index] = { ...dryer, gasKg: Number(e.target.value) || 0 };
                            return { ...c, dryers };
                          })
                        }
                      />
                    </label>
                  ) : null}
                  <label className={procurementLabelClass}>
                    Downtime min
                    <input
                      className={procurementFieldClass}
                      type="number"
                      value={dryer.downtimeMinutes}
                      onChange={(e) =>
                        setForm((c) => {
                          const dryers = [...c.dryers];
                          dryers[index] = { ...dryer, downtimeMinutes: Number(e.target.value) || 0 };
                          return { ...c, dryers };
                        })
                      }
                    />
                  </label>
                  <label className={`${procurementLabelClass} col-span-2`}>
                    Downtime reason
                    <ReasonInput
                      listId={`hub-dryer-reason-${dryer.code}`}
                      suggestions={catalog?.downtimeReasons || []}
                      value={dryer.downtimeReason}
                      onChange={(reason) =>
                        setForm((c) => {
                          const dryers = [...c.dryers];
                          dryers[index] = { ...dryer, downtimeReason: reason };
                          return { ...c, dryers };
                        })
                      }
                    />
                  </label>
                </div>
                {(dryer.runs || []).map((run, runIndex) => (
                  <div key={runIndex} className="mt-2 grid grid-cols-2 gap-2">
                    <label className={procurementLabelClass}>
                      Start
                      <input
                        className={procurementFieldClass}
                        type="time"
                        value={run.start}
                        onChange={(e) =>
                          setForm((c) => {
                            const dryers = [...c.dryers];
                            const runs = [...(dryer.runs || [])];
                            runs[runIndex] = { ...run, start: e.target.value };
                            dryers[index] = { ...dryer, runs };
                            return { ...c, dryers };
                          })
                        }
                      />
                    </label>
                    <label className={procurementLabelClass}>
                      Stop
                      <input
                        className={procurementFieldClass}
                        type="time"
                        value={run.stop}
                        onChange={(e) =>
                          setForm((c) => {
                            const dryers = [...c.dryers];
                            const runs = [...(dryer.runs || [])];
                            runs[runIndex] = { ...run, stop: e.target.value };
                            dryers[index] = { ...dryer, runs };
                            return { ...c, dryers };
                          })
                        }
                      />
                    </label>
                  </div>
                ))}
                <div className="mt-2 flex items-center justify-between gap-2 text-xs text-blue-700 dark:text-blue-300">
                  <button
                    type="button"
                    className="font-medium text-blue-800 underline dark:text-blue-200"
                    onClick={() =>
                      setForm((c) => {
                        const dryers = [...c.dryers];
                        dryers[index] = { ...dryer, runs: [...(dryer.runs || []), { start: "", stop: "" }] };
                        return { ...c, dryers };
                      })
                    }
                  >
                    Add run time
                  </button>
                  <span>
                    Saved: {dryer.runningHours} h · {throughput} kg/h
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      <Collapsible
        id="hub-stock"
        title="Stock, gas & receipts"
        summary="Opening/closing levels and what arrived today. Open only when you need to enter them."
      >
        <div className="space-y-4">
          <div>
            <h4 className="mb-2 text-sm font-semibold text-blue-950 dark:text-blue-50">LPG tanks</h4>
            <div className="grid gap-3 sm:grid-cols-3">
              {GAS_FIELDS.map(([key, label]) => (
                <label key={key} className={procurementLabelClass}>
                  {label}
                  <input
                    className={procurementFieldClass}
                    type="number"
                    value={form.inventory[key] ?? ""}
                    onChange={(e) =>
                      setForm((c) => ({ ...c, inventory: { ...c.inventory, [key]: Number(e.target.value) || 0 } }))
                    }
                  />
                </label>
              ))}
            </div>
            <label className={`${procurementLabelClass} mt-2`}>
              Reason if opening gas differs from yesterday’s close
              <input
                className={procurementFieldClass}
                value={form.gasOverrideReason || ""}
                onChange={(e) => setForm((c) => ({ ...c, gasOverrideReason: e.target.value }))}
              />
            </label>
          </div>
          <div>
            <h4 className="mb-2 text-sm font-semibold text-blue-950 dark:text-blue-50">Cement stock</h4>
            <div className="grid gap-3 sm:grid-cols-3">
              {CEMENT_FIELDS.map(([key, label]) => (
                <label key={key} className={procurementLabelClass}>
                  {label}
                  <input
                    className={procurementFieldClass}
                    type="number"
                    value={form.inventory[key] ?? ""}
                    onChange={(e) =>
                      setForm((c) => ({ ...c, inventory: { ...c.inventory, [key]: Number(e.target.value) || 0 } }))
                    }
                  />
                </label>
              ))}
            </div>
          </div>
          <div>
            <h4 className="mb-2 text-sm font-semibold text-blue-950 dark:text-blue-50">Silica stock</h4>
            <div className="grid gap-3 sm:grid-cols-3">
              {SAND_FIELDS.map(([key, label]) => (
                <label key={key} className={procurementLabelClass}>
                  {label}
                  <input
                    className={procurementFieldClass}
                    type="number"
                    value={form.inventory[key] ?? ""}
                    onChange={(e) =>
                      setForm((c) => ({ ...c, inventory: { ...c.inventory, [key]: Number(e.target.value) || 0 } }))
                    }
                  />
                </label>
              ))}
              {(["sievedSilo1Material", "sievedSilo2Material", "sievedSilo3Material"] as const).map((key, index) => (
                <label key={key} className={procurementLabelClass}>
                  Silo {index + 1} material
                  <select
                    className={procurementFieldClass}
                    value={String(form.inventory[key] || "")}
                    onChange={(e) =>
                      setForm((c) => ({ ...c, inventory: { ...c.inventory, [key]: e.target.value } }))
                    }
                  >
                    <option value="">—</option>
                    {String(form.inventory[key] || "") &&
                    !(catalog?.sandMaterials || []).includes(String(form.inventory[key] || "")) ? (
                      <option value={String(form.inventory[key] || "")}>{showHubName(String(form.inventory[key] || ""))}</option>
                    ) : null}
                    {(catalog?.sandMaterials || []).map((name) => (
                      <option key={name} value={name}>
                        {showHubName(name)}
                      </option>
                    ))}
                  </select>
                </label>
              ))}
            </div>
          </div>
          <div>
            <h4 className="mb-2 text-sm font-semibold text-blue-950 dark:text-blue-50">Bags & hopper</h4>
            <div className="grid gap-3 sm:grid-cols-3">
              {OTHER_FIELDS.map(([key, label]) => (
                <label key={key} className={procurementLabelClass}>
                  {label}
                  <input
                    className={procurementFieldClass}
                    type="number"
                    value={form.inventory[key] ?? ""}
                    onChange={(e) =>
                      setForm((c) => ({ ...c, inventory: { ...c.inventory, [key]: Number(e.target.value) || 0 } }))
                    }
                  />
                </label>
              ))}
            </div>
          </div>
          <div>
            <h4 className="mb-2 text-sm font-semibold text-blue-950 dark:text-blue-50">Received today</h4>
            <div className="grid gap-3 sm:grid-cols-3">
              {RECEIPT_FIELDS.map(([key, label]) => (
                <label key={key} className={procurementLabelClass}>
                  {label}
                  <input
                    className={procurementFieldClass}
                    type="number"
                    value={form.receipts?.[key] ?? ""}
                    onChange={(e) =>
                      setForm((c) => ({
                        ...c,
                        receipts: { ...(c.receipts || {}), [key]: Number(e.target.value) || 0 },
                      }))
                    }
                  />
                </label>
              ))}
            </div>
            <p className="mt-2 text-xs text-blue-700 dark:text-blue-300">
              Use = yesterday stock + received − today stock.
              {movement
                ? ` Grey ${movement.greyCement || 0}, white cement ${movement.whiteCement || 0}, white silica ${movement.whiteSand || 0}, red silica ${movement.redSand || 0}, sieved ${movement.sievedSand || 0}, bags ${movement.emptyBags || 0}.`
                : ""}
            </p>
          </div>
        </div>
      </Collapsible>

      <Collapsible id="hub-hours" title="Plant hours & crew" summary="Planned vs actual hours, stoppages, and headcount per line.">
        <div className="overflow-x-auto">
          <table className="min-w-full text-sm">
            <thead>
              <tr className="text-left text-xs text-blue-700 dark:text-blue-300">
                <th className="px-1 py-1">Plant</th>
                <th className="px-1 py-1">Planned</th>
                <th className="px-1 py-1">Actual</th>
                <th className="px-1 py-1">Stop</th>
                {showStopReason ? <th className="px-1 py-1">Reason</th> : null}
                <th className="px-1 py-1">Ops</th>
                <th className="px-1 py-1">Helpers</th>
                <th className="px-1 py-1">Sup</th>
                <th className="px-1 py-1">OT</th>
                <th className="px-1 py-1">Man-h</th>
              </tr>
            </thead>
            <tbody>
              {form.hours.map((row, index) => (
                <tr key={row.unit} className="align-top">
                  <td className="px-1 py-1 text-xs font-medium text-blue-900 dark:text-blue-100">{unitName(row.unit)}</td>
                  {(["plannedHours", "actualHours", "stoppageHours"] as const).map((field) => (
                    <td key={field} className="px-1 py-1">
                      <input
                        className={procurementFieldClass}
                        type="number"
                        value={row[field]}
                        onChange={(e) =>
                          setForm((c) => {
                            const hours = [...c.hours];
                            const amount = Number(e.target.value) || 0;
                            hours[index] = {
                              ...row,
                              [field]: amount,
                              ...(field === "stoppageHours" && amount <= 0 ? { stoppageReason: "" } : {}),
                            };
                            return { ...c, hours };
                          })
                        }
                      />
                    </td>
                  ))}
                  {showStopReason ? (
                    <td className="px-1 py-1">
                      {n(row.stoppageHours) > 0 ? (
                        <ReasonInput
                          listId={`hub-stop-reason-${row.unit}`}
                          suggestions={catalog?.stoppageReasons || []}
                          value={row.stoppageReason}
                          onChange={(reason) =>
                            setForm((c) => {
                              const hours = [...c.hours];
                              hours[index] = { ...row, stoppageReason: reason };
                              return { ...c, hours };
                            })
                          }
                        />
                      ) : null}
                    </td>
                  ) : null}
                  {(["operators", "helpers", "supervisors", "overtimeHours"] as const).map((field) => (
                    <td key={field} className="px-1 py-1">
                      <input
                        className={procurementFieldClass}
                        type="number"
                        value={row[field]}
                        onChange={(e) =>
                          setForm((c) => {
                            const hours = [...c.hours];
                            hours[index] = { ...row, [field]: Number(e.target.value) || 0 };
                            return { ...c, hours };
                          })
                        }
                      />
                    </td>
                  ))}
                  <td className="px-1 py-2 text-xs text-blue-900 dark:text-blue-100">
                    {(n(row.operators) + n(row.helpers) + n(row.supervisors)) * n(row.actualHours) + n(row.overtimeHours)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Collapsible>

      <section id="hub-finish" className={PANEL}>
        <h3 className="mb-3 font-semibold text-blue-950 dark:text-blue-50">Finish</h3>
        <div className="mb-3 flex items-center justify-between gap-2">
          <h4 className="text-sm font-semibold text-blue-950 dark:text-blue-50">Rejects</h4>
          <button
            type="button"
            className="text-sm font-medium text-blue-800 underline dark:text-blue-200"
            onClick={() =>
              setForm((c) => ({
                ...c,
                rejects: [
                  ...c.rejects,
                  { unit: "SUR", productName: "", weightProblem: 0, brokenBags: 0, bagProblem: 0, otherQty: 0, otherReason: "" },
                ],
              }))
            }
          >
            Add reject
          </button>
        </div>
        {form.rejects.length === 0 ? (
          <p className="mb-3 text-sm text-blue-600 dark:text-blue-300">No rejects recorded.</p>
        ) : (
          <div className="mb-4 space-y-2">
            {form.rejects.map((row, index) => (
              <div key={index} className="grid gap-2 rounded-lg border border-blue-100 p-2 dark:border-slate-700 md:grid-cols-7">
                <select
                  className={procurementFieldClass}
                  value={row.unit}
                  onChange={(e) =>
                    setForm((c) => {
                      const rejects = [...c.rejects];
                      rejects[index] = { ...row, unit: e.target.value };
                      return { ...c, rejects };
                    })
                  }
                >
                  {(catalog?.units || []).map((unit) => (
                    <option key={unit.code} value={unit.code}>
                      {unit.name}
                    </option>
                  ))}
                </select>
                <input
                  className={procurementFieldClass}
                  placeholder="Product"
                  value={row.productName}
                  onChange={(e) =>
                    setForm((c) => {
                      const rejects = [...c.rejects];
                      rejects[index] = { ...row, productName: e.target.value };
                      return { ...c, rejects };
                    })
                  }
                />
                <input
                  className={procurementFieldClass}
                  type="number"
                  placeholder="Weight"
                  value={row.weightProblem}
                  onChange={(e) =>
                    setForm((c) => {
                      const rejects = [...c.rejects];
                      rejects[index] = { ...row, weightProblem: Number(e.target.value) || 0 };
                      return { ...c, rejects };
                    })
                  }
                />
                <input
                  className={procurementFieldClass}
                  type="number"
                  placeholder="Broken"
                  value={row.brokenBags}
                  onChange={(e) =>
                    setForm((c) => {
                      const rejects = [...c.rejects];
                      rejects[index] = { ...row, brokenBags: Number(e.target.value) || 0 };
                      return { ...c, rejects };
                    })
                  }
                />
                <input
                  className={procurementFieldClass}
                  type="number"
                  placeholder="Bag"
                  value={row.bagProblem}
                  onChange={(e) =>
                    setForm((c) => {
                      const rejects = [...c.rejects];
                      rejects[index] = { ...row, bagProblem: Number(e.target.value) || 0 };
                      return { ...c, rejects };
                    })
                  }
                />
                <input
                  className={procurementFieldClass}
                  type="number"
                  placeholder="Other"
                  value={row.otherQty}
                  onChange={(e) =>
                    setForm((c) => {
                      const rejects = [...c.rejects];
                      rejects[index] = { ...row, otherQty: Number(e.target.value) || 0 };
                      return { ...c, rejects };
                    })
                  }
                />
                <ReasonInput
                  listId={`hub-reject-reason-${index}`}
                  suggestions={catalog?.rejectReasons || []}
                  placeholder="Type or pick a reason"
                  value={row.otherReason}
                  onChange={(reason) =>
                    setForm((c) => {
                      const rejects = [...c.rejects];
                      rejects[index] = { ...row, otherReason: reason };
                      return { ...c, rejects };
                    })
                  }
                />
              </div>
            ))}
          </div>
        )}

        <label className={procurementLabelClass}>
          Remarks
          <textarea
            className={procurementFieldClass}
            rows={3}
            value={form.remarks}
            onChange={(e) => setForm((c) => ({ ...c, remarks: e.target.value }))}
          />
        </label>
        <label className={`${procurementLabelClass} mt-2`}>
          Photos or files
          <input
            className={procurementFieldClass}
            type="file"
            accept="image/*,.pdf"
            onChange={async (e) => {
              const file = e.target.files?.[0];
              if (!file) return;
              try {
                const res = await productionApi.uploadHubFile(date, file);
                setForm((c) => ({ ...c, attachments: res.data.attachments || [] }));
                onMessage("File attached.");
              } catch (err) {
                onError(err instanceof Error ? err.message : "Upload failed");
              }
            }}
          />
        </label>
        <ul className="mt-2 text-sm">
          {(form.attachments || []).map((file) => (
            <li key={file.filename}>
              <button
                type="button"
                className="text-blue-800 underline dark:text-blue-200"
                onClick={() =>
                  productionApi.hubAttachment(date, file.filename, file.originalName).catch((err) => onError(err.message))
                }
              >
                {file.originalName || file.filename}
              </button>
            </li>
          ))}
        </ul>
        {form.status === "approved" ? (
          <label className={`${procurementLabelClass} mt-2`}>
            Correction reason
            <input
              className={procurementFieldClass}
              value={form.correctionReason || ""}
              onChange={(e) => setForm((c) => ({ ...c, correctionReason: e.target.value }))}
            />
          </label>
        ) : null}

        <div className="mt-4 flex flex-wrap gap-2">
          <button type="button" disabled={busy || locked || !access.canEdit} className={BTN_PRIMARY} onClick={() => onSave("save")}>
            Save draft
          </button>
          <button
            type="button"
            disabled={busy || !access.canEdit || form.status === "approved"}
            className={BTN_SECONDARY}
            onClick={() => onSave("submit")}
          >
            Submit for approval
          </button>
        </div>

        {audit.length ? (
          <ul className="mt-4 space-y-1 border-t border-blue-100 pt-3 text-xs text-blue-700 dark:border-slate-700 dark:text-blue-300">
            {audit.slice(0, 8).map((row, index) => (
              <li key={`${row.createdAt}-${index}`}>
                {row.createdAt?.slice(0, 16).replace("T", " ")} · {row.actor} · {row.action}
                {row.notice?.note ? ` — ${row.notice.note}` : ""}
              </li>
            ))}
          </ul>
        ) : null}
      </section>

      <div className="fixed inset-x-0 bottom-0 z-40 border-t border-blue-100 bg-white px-4 py-3 shadow-lg dark:border-slate-700 dark:bg-[#0f172a] lg:left-72">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2">
          <p className="text-sm text-blue-800 dark:text-blue-200">
            {date} · <span className="capitalize">{form.status}</span> · {productionCount} production line
            {productionCount === 1 ? "" : "s"} · sand {sandKg} kg
          </p>
          <div className="flex gap-2">
            <button type="button" disabled={busy || locked || !access.canEdit} className={BTN_PRIMARY} onClick={() => onSave("save")}>
              Save
            </button>
            <button
              type="button"
              disabled={busy || !access.canEdit || form.status === "approved"}
              className={BTN_SECONDARY}
              onClick={() => onSave("submit")}
            >
              Submit
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
