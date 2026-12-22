"use client";

import React, { useEffect, useState } from "react";
import { procurementFieldClass, procurementLabelClass, procurementPanelClass } from "@/components/procurement/procurementTheme";
import { productionApi, type HubMasterData, type HubProduct } from "@/lib/productionApi";

const PANEL = `${procurementPanelClass} rounded-xl p-4 dark:bg-[#0f172a]`;
const BTN_PRIMARY = "rounded-lg bg-blue-800 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50 dark:bg-blue-600";
const BTN_LINK = "text-sm font-medium text-blue-800 underline dark:text-slate-200";
const BTN_REMOVE =
  "shrink-0 rounded-lg border border-red-300 px-2.5 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50 dark:border-red-700 dark:text-red-300 dark:hover:bg-red-950/40";

const STOCK: { key: string; label: string; capacity: boolean }[] = [
  { key: "greyCementSilo4", label: "Grey cement silo 4", capacity: true },
  { key: "greyCementSilo5", label: "Grey cement silo 5", capacity: true },
  { key: "whiteCement", label: "White cement", capacity: true },
  { key: "sievedSilo1", label: "Sieved silica silo 1", capacity: true },
  { key: "sievedSilo2", label: "Sieved silica silo 2", capacity: true },
  { key: "sievedSilo3", label: "Sieved silica silo 3", capacity: true },
  { key: "emptyBags", label: "Empty bags", capacity: true },
  { key: "lpg1End", label: "LPG tank 1 (low %)", capacity: false },
  { key: "lpg2End", label: "LPG tank 2 (low %)", capacity: false },
];

const UNIT_OPTIONS = [
  { code: "SUR", label: "Suria" },
  { code: "JUN", label: "Junejo" },
  { code: "MTC", label: "M-Tec" },
  { code: "TGP", label: "Packing" },
];

const PACK_UNITS = ["bag", "kg", "pcs", "box"];

function numberMap(source: Record<string, number>, key: string, value: string) {
  const next = { ...source };
  if (value === "") delete next[key];
  else next[key] = Number(value);
  return next;
}

const empty = (): HubMasterData => ({
  products: [],
  shifts: [],
  sandMaterials: [],
  rejectReasons: [],
  stoppageReasons: [],
  downtimeReasons: [],
  holidays: [],
  sites: [{ code: "HUB", name: "Hub Plant" }],
  notifyEmails: [],
  notifyPhones: [],
  capacities: {},
  lowStock: {},
  importMap: {},
  lpgTank1Kg: null,
  lpgTank2Kg: null,
  gasRule: "hours",
});

function showHubName(value: string) {
  return String(value || "")
    .replace(/silica sand/gi, "silica")
    .replace(/\bSand\b/g, "Silica")
    .replace(/\bsand\b/g, "silica");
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
      <button type="button" className="flex w-full items-start justify-between gap-3 text-left" onClick={() => setOpen((v) => !v)} aria-expanded={open}>
        <div>
          <h3 className="font-semibold text-blue-950 dark:text-slate-50">{title}</h3>
          {summary ? <p className="mt-0.5 text-xs text-blue-600 dark:text-slate-400">{summary}</p> : null}
        </div>
        <span className="mt-0.5 text-sm text-blue-700 dark:text-slate-300">{open ? "Hide" : "Show"}</span>
      </button>
      {open ? <div className="mt-4">{children}</div> : null}
    </section>
  );
}

/** Editable list with Add + Remove per row (feeds Daily dropdowns). */
function StringListEditor({
  label,
  values,
  onChange,
  placeholder = "Value",
  inputType = "text",
}: {
  label: string;
  values: string[];
  onChange: (next: string[]) => void;
  placeholder?: string;
  inputType?: string;
}) {
  const rows = values.length ? values : [""];
  return (
    <div>
      <div className="mb-2 flex items-center justify-between gap-2">
        <p className="text-sm font-medium text-blue-800 dark:text-slate-200">{label}</p>
        <button type="button" className={BTN_LINK} onClick={() => onChange([...values, ""])}>
          Add line
        </button>
      </div>
      <div className="space-y-2">
        {rows.map((value, index) => (
          <div key={index} className="flex gap-2">
            <input
              className={`${procurementFieldClass} !mt-0`}
              type={inputType}
              placeholder={placeholder}
              value={value}
              onChange={(e) => {
                const next = values.length ? [...values] : [""];
                next[index] = e.target.value;
                onChange(next);
              }}
            />
            <button
              type="button"
              className={BTN_REMOVE}
              onClick={() => {
                if (!values.length) {
                  onChange([]);
                  return;
                }
                onChange(values.filter((_, i) => i !== index));
              }}
            >
              Remove
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}

export function HubMasters({ onError, canImport }: { onError: (message: string) => void; canImport: boolean }) {
  const [form, setForm] = useState<HubMasterData>(empty);
  const [filter, setFilter] = useState("");
  const [message, setMessage] = useState("");
  const [flags, setFlags] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    productionApi
      .hubMasters()
      .then((res) => setForm({ ...empty(), ...res.data }))
      .catch((err) => onError(err.message));
  }, [onError]);

  function patchProduct(index: number, patch: Partial<HubProduct>) {
    setForm((current) => {
      const products = [...current.products];
      products[index] = { ...products[index], ...patch };
      return { ...current, products };
    });
  }

  function setList(key: "sandMaterials" | "rejectReasons" | "stoppageReasons" | "downtimeReasons" | "holidays" | "notifyEmails" | "notifyPhones", next: string[]) {
    setForm((c) => ({ ...c, [key]: next }));
  }

  function cleanLists(data: HubMasterData): HubMasterData {
    const clean = (list: string[]) => list.map((item) => item.trim()).filter(Boolean);
    const importMap: Record<string, string> = {};
    for (const [k, v] of Object.entries(data.importMap || {})) {
      if (!k.trim() || k.startsWith("__blank_")) continue;
      importMap[k.trim()] = String(v || "").trim();
    }
    return {
      ...data,
      sandMaterials: clean(data.sandMaterials),
      rejectReasons: clean(data.rejectReasons),
      stoppageReasons: clean(data.stoppageReasons),
      downtimeReasons: clean(data.downtimeReasons),
      holidays: clean(data.holidays),
      notifyEmails: clean(data.notifyEmails),
      notifyPhones: clean(data.notifyPhones),
      products: data.products
        .filter((p) => p.code.trim() || p.name.trim())
        .map((p) => ({ ...p, name: showHubName(p.name), shades: (p.shades || []).map((s) => s.trim()).filter(Boolean) })),
      sites: (data.sites || []).filter((s) => s.code.trim() || s.name.trim()),
      shifts: data.shifts.filter((s) => s.name.trim()),
      importMap,
    };
  }

  async function save() {
    setBusy(true);
    setMessage("");
    try {
      const res = await productionApi.saveHubMasters(cleanLists(form));
      setForm({ ...empty(), ...res.data });
      setMessage("Masters saved.");
    } catch (err) {
      onError(err instanceof Error ? err.message : "Could not save masters");
    } finally {
      setBusy(false);
    }
  }

  const importRows = Object.entries(form.importMap || {});
  const shown = form.products
    .map((product, index) => ({ product, index }))
    .filter(({ product }) => `${product.code} ${product.name}`.toLowerCase().includes(filter.toLowerCase()));

  return (
    <div className="space-y-4 pb-24">
      <section className={PANEL}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="text-lg font-semibold text-blue-950 dark:text-slate-50">Masters</h3>
            <p className="mt-1 max-w-2xl text-sm text-blue-700 dark:text-slate-300">
              Setup for Daily: products, shifts, gas, stock alerts, and lists. Use dropdowns where shown. Remove any line you do not need, then Save.
            </p>
          </div>
          <button type="button" className={BTN_PRIMARY} disabled={busy} onClick={save}>
            {busy ? "Saving…" : "Save masters"}
          </button>
        </div>
        {message ? <p className="mt-3 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200">{message}</p> : null}
        <nav className="mt-4 flex gap-2 overflow-x-auto pb-1">
          {[
            ["masters-gas", "1. Gas & stock"],
            ["masters-lists", "2. Reason lists"],
            ["masters-shifts", "3. Shifts & sites"],
            ["masters-products", "4. Products"],
            ["masters-import", "5. Import"],
          ].map(([id, label]) => (
            <a
              key={id}
              href={`#${id}`}
              className="shrink-0 rounded-full border border-blue-200 bg-white px-3 py-1.5 text-xs font-medium text-blue-800 dark:border-slate-600 dark:bg-[#020617] dark:text-slate-100"
            >
              {label}
            </a>
          ))}
        </nav>
      </section>

      <Collapsible id="masters-gas" title="Gas & low-stock alerts" summary="LPG tank capacity and minimum stock levels for Dashboard warnings" defaultOpen>
        <div className="grid gap-3 md:grid-cols-3">
          <label className={procurementLabelClass}>
            LPG tank 1 capacity (kg)
            <input
              className={procurementFieldClass}
              type="number"
              value={form.lpgTank1Kg ?? ""}
              onChange={(e) => setForm({ ...form, lpgTank1Kg: e.target.value === "" ? null : Number(e.target.value) })}
            />
          </label>
          <label className={procurementLabelClass}>
            LPG tank 2 capacity (kg)
            <input
              className={procurementFieldClass}
              type="number"
              value={form.lpgTank2Kg ?? ""}
              onChange={(e) => setForm({ ...form, lpgTank2Kg: e.target.value === "" ? null : Number(e.target.value) })}
            />
          </label>
          <label className={procurementLabelClass}>
            How gas is split
            <select
              className={procurementFieldClass}
              value={form.gasRule || "hours"}
              onChange={(e) => setForm({ ...form, gasRule: e.target.value as HubMasterData["gasRule"] })}
            >
              <option value="hours">By dryer running hours</option>
              <option value="meter">Meter on each dryer</option>
              <option value="plant">Plant total only</option>
            </select>
          </label>
        </div>
        <p className="mt-2 text-xs text-blue-600 dark:text-slate-400">Leave tank (kg) blank until Production confirms capacity — gas stays in % until then.</p>
        <h4 className="mb-2 mt-4 text-sm font-semibold text-blue-950 dark:text-slate-50">Capacity &amp; low-stock minimums</h4>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {STOCK.map((item) => (
            <div key={item.key} className="rounded-lg border border-blue-100 p-3 dark:border-slate-700">
              <p className="text-sm font-medium text-blue-900 dark:text-slate-100">{item.label}</p>
              {item.capacity ? (
                <label className={`${procurementLabelClass} mt-2`}>
                  Capacity
                  <input
                    className={procurementFieldClass}
                    type="number"
                    value={form.capacities[item.key] ?? ""}
                    onChange={(e) => setForm((current) => ({ ...current, capacities: numberMap(current.capacities, item.key, e.target.value) }))}
                  />
                </label>
              ) : null}
              <label className={`${procurementLabelClass} mt-2`}>
                Alert when at or below
                <input
                  className={procurementFieldClass}
                  type="number"
                  value={form.lowStock[item.key] ?? ""}
                  onChange={(e) => setForm((current) => ({ ...current, lowStock: numberMap(current.lowStock, item.key, e.target.value) }))}
                />
              </label>
            </div>
          ))}
        </div>
      </Collapsible>

      <Collapsible id="masters-lists" title="Materials & reason lists" summary="Reason lines are suggestions on Daily. A reason can still be typed." defaultOpen>
        <div className="grid gap-6 md:grid-cols-2">
          <StringListEditor label="Silica materials" values={form.sandMaterials} onChange={(next) => setList("sandMaterials", next)} placeholder="e.g. White silica" />
          <StringListEditor label="Reject reasons" values={form.rejectReasons} onChange={(next) => setList("rejectReasons", next)} placeholder="e.g. Broken bag" />
          <StringListEditor label="Plant stoppage reasons" values={form.stoppageReasons} onChange={(next) => setList("stoppageReasons", next)} placeholder="e.g. Power cut" />
          <StringListEditor label="Dryer downtime reasons" values={form.downtimeReasons} onChange={(next) => setList("downtimeReasons", next)} placeholder="e.g. Burner fault" />
          <StringListEditor label="Holidays" values={form.holidays} onChange={(next) => setList("holidays", next)} placeholder="YYYY-MM-DD" inputType="date" />
          <StringListEditor label="Email after approval" values={form.notifyEmails} onChange={(next) => setList("notifyEmails", next)} placeholder="name@company.com" inputType="email" />
          <StringListEditor label="WhatsApp numbers" values={form.notifyPhones} onChange={(next) => setList("notifyPhones", next)} placeholder="+92…" />
        </div>
      </Collapsible>

      <Collapsible id="masters-shifts" title="Shifts & sites" summary="Add or remove sites and shifts" defaultOpen>
        <h4 className="mb-2 text-sm font-semibold text-blue-950 dark:text-slate-50">Sites</h4>
        <div className="space-y-2">
          {(form.sites || []).map((site, index) => (
            <div key={index} className="flex flex-wrap items-end gap-2 rounded-lg border border-blue-100 p-2 dark:border-slate-700">
              <label className={`${procurementLabelClass} min-w-[6rem] flex-1`}>
                Code
                <input
                  className={procurementFieldClass}
                  value={site.code}
                  onChange={(e) =>
                    setForm((c) => {
                      const sites = [...(c.sites || [])];
                      sites[index] = { ...site, code: e.target.value };
                      return { ...c, sites };
                    })
                  }
                />
              </label>
              <label className={`${procurementLabelClass} min-w-[10rem] flex-[2]`}>
                Name
                <input
                  className={procurementFieldClass}
                  value={site.name}
                  onChange={(e) =>
                    setForm((c) => {
                      const sites = [...(c.sites || [])];
                      sites[index] = { ...site, name: e.target.value };
                      return { ...c, sites };
                    })
                  }
                />
              </label>
              <button
                type="button"
                className={BTN_REMOVE}
                onClick={() => setForm((c) => ({ ...c, sites: (c.sites || []).filter((_, i) => i !== index) }))}
              >
                Remove
              </button>
            </div>
          ))}
        </div>
        <button type="button" className={`${BTN_LINK} mt-2`} onClick={() => setForm((c) => ({ ...c, sites: [...(c.sites || []), { code: "", name: "" }] }))}>
          Add site
        </button>

        <h4 className="mb-2 mt-5 text-sm font-semibold text-blue-950 dark:text-slate-50">Shifts</h4>
        <div className="space-y-2">
          {form.shifts.map((shift, index) => (
            <div key={index} className="flex flex-wrap items-end gap-2 rounded-lg border border-blue-100 p-2 dark:border-slate-700">
              <label className={`${procurementLabelClass} min-w-[8rem] flex-1`}>
                Name
                <input
                  className={procurementFieldClass}
                  value={shift.name}
                  onChange={(e) =>
                    setForm((c) => {
                      const shifts = [...c.shifts];
                      shifts[index] = { ...shift, name: e.target.value };
                      return { ...c, shifts };
                    })
                  }
                />
              </label>
              <label className={procurementLabelClass}>
                Start
                <input
                  className={procurementFieldClass}
                  type="time"
                  value={shift.start}
                  onChange={(e) =>
                    setForm((c) => {
                      const shifts = [...c.shifts];
                      shifts[index] = { ...shift, start: e.target.value };
                      return { ...c, shifts };
                    })
                  }
                />
              </label>
              <label className={procurementLabelClass}>
                End
                <input
                  className={procurementFieldClass}
                  type="time"
                  value={shift.end}
                  onChange={(e) =>
                    setForm((c) => {
                      const shifts = [...c.shifts];
                      shifts[index] = { ...shift, end: e.target.value };
                      return { ...c, shifts };
                    })
                  }
                />
              </label>
              <button
                type="button"
                className={BTN_REMOVE}
                onClick={() => setForm((c) => ({ ...c, shifts: c.shifts.filter((_, i) => i !== index) }))}
              >
                Remove
              </button>
            </div>
          ))}
        </div>
        <button type="button" className={`${BTN_LINK} mt-2`} onClick={() => setForm((c) => ({ ...c, shifts: [...c.shifts, { name: "", start: "08:00", end: "20:00" }] }))}>
          Add shift
        </button>
      </Collapsible>

      <section id="masters-products" className={PANEL}>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h3 className="font-semibold text-blue-950 dark:text-slate-50">Products</h3>
            <p className="text-xs text-blue-600 dark:text-slate-400">{form.products.length} products · use dropdowns for pack unit and plants · Remove unused rows</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <label className={procurementLabelClass}>
              Find product
              <input className={procurementFieldClass} placeholder="Code or name" value={filter} onChange={(e) => setFilter(e.target.value)} />
            </label>
            <button
              type="button"
              className={BTN_PRIMARY}
              onClick={() =>
                setForm((c) => ({
                  ...c,
                  products: [
                    ...c.products,
                    { code: "", name: "", units: ["SUR"], packKg: 20, packUnit: "bag", shades: [], bagsPerBatchMin: null, bagsPerBatchMax: null },
                  ],
                }))
              }
            >
              Add product
            </button>
          </div>
        </div>
        <div className="mt-4 max-h-[36rem] space-y-3 overflow-auto pr-1">
          {shown.length === 0 ? (
            <p className="rounded-lg border border-dashed border-blue-200 px-3 py-6 text-center text-sm text-blue-600 dark:border-slate-600 dark:text-slate-400">
              No products match. Clear the search or add a product.
            </p>
          ) : (
            shown.map(({ product, index }) => (
              <div key={`${product.code}-${index}`} className="rounded-xl border border-blue-100 p-3 dark:border-slate-700">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <p className="text-xs font-medium text-blue-700 dark:text-slate-300">
                    Product {index + 1}
                    {product.name ? ` · ${product.name}` : ""}
                  </p>
                  <button
                    type="button"
                    className={BTN_REMOVE}
                    onClick={() => setForm((c) => ({ ...c, products: c.products.filter((_, i) => i !== index) }))}
                  >
                    Remove
                  </button>
                </div>
                <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                  <label className={procurementLabelClass}>
                    Code
                    <input className={procurementFieldClass} value={product.code} onChange={(e) => patchProduct(index, { code: e.target.value })} />
                  </label>
                  <label className={`${procurementLabelClass} lg:col-span-2`}>
                    Name
                    <input className={procurementFieldClass} value={product.name} onChange={(e) => patchProduct(index, { name: e.target.value })} />
                  </label>
                  <label className={procurementLabelClass}>
                    Pack (kg)
                    <select
                      className={procurementFieldClass}
                      value={String(product.packKg)}
                      onChange={(e) => patchProduct(index, { packKg: Number(e.target.value) || 0 })}
                    >
                      {[1, 5, 10, 20, 25, 40, 50].map((kg) => (
                        <option key={kg} value={kg}>
                          {kg} (kg)
                        </option>
                      ))}
                      {!([1, 5, 10, 20, 25, 40, 50] as number[]).includes(Number(product.packKg)) ? (
                        <option value={product.packKg}>{product.packKg} (kg) (custom)</option>
                      ) : null}
                    </select>
                  </label>
                  <label className={procurementLabelClass}>
                    Or type pack (kg)
                    <input className={procurementFieldClass} type="number" value={product.packKg} onChange={(e) => patchProduct(index, { packKg: Number(e.target.value) || 0 })} />
                  </label>
                  <label className={procurementLabelClass}>
                    Pack unit
                    <select className={procurementFieldClass} value={product.packUnit || "bag"} onChange={(e) => patchProduct(index, { packUnit: e.target.value })}>
                      {PACK_UNITS.map((unit) => (
                        <option key={unit} value={unit}>
                          {unit === "kg" ? "(kg)" : unit}
                        </option>
                      ))}
                      {product.packUnit && !PACK_UNITS.includes(product.packUnit) ? <option value={product.packUnit}>{product.packUnit}</option> : null}
                    </select>
                  </label>
                  <label className={procurementLabelClass}>
                    Primary plant
                    <select
                      className={procurementFieldClass}
                      value={product.units[0] || "SUR"}
                      onChange={(e) => {
                        const primary = e.target.value;
                        const rest = product.units.filter((u) => u !== primary);
                        patchProduct(index, { units: [primary, ...rest] });
                      }}
                    >
                      {UNIT_OPTIONS.map((unit) => (
                        <option key={unit.code} value={unit.code}>
                          {unit.label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className={`${procurementLabelClass} lg:col-span-2`}>
                    Also available on (hold Ctrl/Cmd for several)
                    <select
                      className={procurementFieldClass}
                      multiple
                      size={4}
                      value={product.units}
                      onChange={(e) => {
                        const selected = Array.from(e.target.selectedOptions).map((opt) => opt.value);
                        patchProduct(index, { units: selected.length ? selected : ["SUR"] });
                      }}
                    >
                      {UNIT_OPTIONS.map((unit) => (
                        <option key={unit.code} value={unit.code}>
                          {unit.label}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
                <div className="mt-3">
                  <div className="mb-2 flex items-center justify-between">
                    <p className="text-xs font-medium text-blue-700 dark:text-slate-300">Shades</p>
                    <button
                      type="button"
                      className={BTN_LINK}
                      onClick={() => patchProduct(index, { shades: [...(product.shades || []), ""] })}
                    >
                      Add shade
                    </button>
                  </div>
                  {(product.shades || []).length === 0 ? (
                    <p className="text-xs text-blue-600 dark:text-slate-400">No shades — Add shade if this product has colours.</p>
                  ) : (
                    <div className="space-y-2">
                      {(product.shades || []).map((shade, shadeIndex) => (
                        <div key={shadeIndex} className="flex gap-2">
                          <input
                            className={`${procurementFieldClass} !mt-0`}
                            value={shade}
                            placeholder="Shade name"
                            onChange={(e) => {
                              const shades = [...(product.shades || [])];
                              shades[shadeIndex] = e.target.value;
                              patchProduct(index, { shades });
                            }}
                          />
                          <button
                            type="button"
                            className={BTN_REMOVE}
                            onClick={() => patchProduct(index, { shades: (product.shades || []).filter((_, i) => i !== shadeIndex) })}
                          >
                            Remove
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      </section>

      <Collapsible id="masters-import" title="Import spelling map & workbook" summary="Map old Excel names — Add/Remove rows">
        <div className="mb-2 flex items-center justify-between gap-2">
          <p className="text-sm font-medium text-blue-800 dark:text-slate-200">Spelling map</p>
          <button
            type="button"
            className={BTN_LINK}
            onClick={() => {
              const rows = [...importRows, [`__blank_${Date.now()}`, ""]];
              const map: Record<string, string> = {};
              rows.forEach(([k, v]) => {
                map[k] = v;
              });
              setForm((c) => ({ ...c, importMap: map }));
            }}
          >
            Add mapping
          </button>
        </div>
        <div className="space-y-2">
          {(importRows.length ? importRows : [["__blank_0", ""]] as [string, string][]).map(([from, to], index) => (
            <div key={index} className="flex flex-wrap items-end gap-2">
              <label className={`${procurementLabelClass} min-w-[8rem] flex-1`}>
                Old name
                <input
                  className={procurementFieldClass}
                  value={from.startsWith("__blank_") ? "" : from}
                  placeholder="OLD spelling"
                  onChange={(e) => {
                    const rows = importRows.length ? [...importRows] : [["__blank_0", ""]];
                    rows[index] = [e.target.value.trim() ? e.target.value : `__blank_${index}`, to];
                    const map: Record<string, string> = {};
                    rows.forEach(([k, v], i) => {
                      map[k.trim() || `__blank_${i}`] = v;
                    });
                    setForm((c) => ({ ...c, importMap: map }));
                  }}
                />
              </label>
              <label className={`${procurementLabelClass} min-w-[8rem] flex-1`}>
                Official name
                <input
                  className={procurementFieldClass}
                  value={to}
                  placeholder="Official product name"
                  onChange={(e) => {
                    const rows = importRows.length ? [...importRows] : [["__blank_0", ""]];
                    rows[index] = [from, e.target.value];
                    const map: Record<string, string> = {};
                    rows.forEach(([k, v], i) => {
                      map[k.trim() || `__blank_${i}`] = v;
                    });
                    setForm((c) => ({ ...c, importMap: map }));
                  }}
                />
              </label>
              <button
                type="button"
                className={BTN_REMOVE}
                onClick={() => {
                  const rows = importRows.filter((_, i) => i !== index);
                  const map: Record<string, string> = {};
                  for (const [k, v] of rows) {
                    if (k.startsWith("__blank_")) continue;
                    if (k.trim()) map[k.trim()] = v;
                  }
                  setForm((c) => ({ ...c, importMap: map }));
                }}
              >
                Remove
              </button>
            </div>
          ))}
        </div>
        <p className="mt-1 text-xs text-blue-600 dark:text-slate-400">Blank old-name rows are dropped on Save. Production should sign this off before history import.</p>
        {canImport ? (
          <div className="mt-4 rounded-lg border border-blue-100 p-3 dark:border-slate-700">
            <h4 className="text-sm font-semibold text-blue-950 dark:text-slate-50">Import monthly workbook</h4>
            <p className="mt-1 text-sm text-blue-700 dark:text-slate-300">
              Loads Jan–Oct history as drafts. Days already typed here are left alone. Imported days stay unapproved until checked.
            </p>
            <input
              className={`${procurementFieldClass} mt-2`}
              type="file"
              accept=".xlsx,.xls"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                try {
                  const payload = cleanLists({
                    ...form,
                    importMap: Object.fromEntries(
                      Object.entries(form.importMap || {}).filter(([k]) => k.trim() && !k.startsWith("__blank_"))
                    ),
                  });
                  await productionApi.saveHubMasters(payload);
                  const res = await productionApi.importHub(file);
                  setFlags(res.flags || []);
                  setMessage(`Imported ${res.created} days. Skipped ${res.skipped}.`);
                } catch (err) {
                  onError(err instanceof Error ? err.message : "Import failed");
                }
              }}
            />
            {flags.length ? (
              <ul className="mt-2 max-h-40 overflow-auto text-xs text-amber-800 dark:text-amber-200">
                {flags.map((flag) => (
                  <li key={flag}>{flag}</li>
                ))}
              </ul>
            ) : null}
          </div>
        ) : (
          <p className="mt-3 text-sm text-blue-700 dark:text-slate-300">Workbook import needs import permission on your account.</p>
        )}
      </Collapsible>

      <div className="fixed inset-x-0 bottom-0 z-40 border-t border-blue-100 bg-white px-4 py-3 shadow-lg dark:border-slate-700 dark:bg-[#0f172a] lg:left-72">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2">
          <p className="text-sm text-blue-800 dark:text-slate-200">
            {form.products.length} products · {form.shifts.length} shifts · {form.sandMaterials.filter(Boolean).length} silica materials
          </p>
          <button type="button" className={BTN_PRIMARY} disabled={busy} onClick={save}>
            {busy ? "Saving…" : "Save masters"}
          </button>
        </div>
      </div>
    </div>
  );
}
