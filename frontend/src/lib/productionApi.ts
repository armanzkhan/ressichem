import { getBackendUrl } from "./getBackendUrl";

export type ProductionDepartment = "zrs" | "lms" | "drymix" | "bfs";
export type ProductionFactory = "hub" | "site" | "lahore";

export type MaterialLine = {
  name: string;
  code: string;
  lotNumber: string;
  qtyIssued: number;
  qtyConsumed: number;
  recipe?: string;
  actual?: string;
  supplier: string;
  qcStatus: string;
  source: "manual" | "sap" | "laboratory";
};

export type ProductionEntry = {
  _id: string;
  department: ProductionDepartment;
  factory: ProductionFactory;
  recordDate: string;
  grade: string;
  batchNumber: string;
  reactor: string;
  outputKg: number;
  plannedQtyKg: number;
  shift: string;
  operator: string;
  supervisor: string;
  startTime: string;
  endTime: string;
  durationMinutes: number;
  machine: string;
  temperature: string;
  mixingTime: string;
  speed: string;
  processNotes: string;
  recipeName: string;
  recipeRevision: string;
  materials: MaterialLine[];
  qcStatus: string;
  enteredQcStatus?: string;
  specCheck?: string;
  qcSource?: string;
  labReportRef: string;
  resinBatch: string;
  hardenerBatch: string;
  kitSizeKg: number;
  kitQuantity: number;
  numberOfPacks: number;
  finishedBatch: string;
  qtyPackedKg: number;
  balanceKg: number;
  releaseStatus: string;
  wipOpeningKg: number;
  wipClosingKg: number;
  wastageKg: number;
  rejectedKg: number;
  reworkKg: number;
  downtimeMinutes: number;
  downtimeReason: string;
  deviation: string;
  lossReason: string;
  formatNo?: string;
  srNo?: string;
  vesselNo?: string;
  sheetDepartment?: string;
  chargingDate?: string;
  drainingDate?: string;
  chargingOperator?: string;
  drainingOperator?: string;
  inputKg?: number;
  yieldPct?: number;
  totalHours?: string;
  workOrderNo?: string;
  rawWeights?: Record<string, string>;
  qcSample?: Record<string, string>;
  packaging?: Record<string, string>;
  tempLog?: { time: string; reactorTemp: string; heatingTemp: string; coolingTemp: string; setPoint: string; pressure: string; remarks: string }[];
  additionalRemarks?: string;
  signOff?: Record<string, string>;
  createdByName?: string;
  updatedByName?: string;
  updatedAt?: string;
  labStatus?: "none" | "pending" | "partial" | "approved" | "rejected";
  labRecords?: LabRecord[];
};

export type LabRecord = {
  id: string;
  batchNo: string;
  source: "QC Site" | "QC Hub";
  lab: string;
  area: string;
  productName: string;
  status: string;
  testDate?: string | null;
  href: string;
};

export type ProductionCatalog = {
  factories: { id: ProductionFactory; label: string }[];
  departments: { id: ProductionDepartment; label: string; log: string }[];
  shifts: string[];
  reactors: string[];
  kitSizesKg: number[];
  qcStatuses: string[];
  releaseStatuses: string[];
  grades: Record<ProductionDepartment, string[]>;
};

export const DEPARTMENT_META: Record<
  ProductionDepartment,
  { label: string; short: string; dateLabel: string; packing: boolean; reactor: boolean }
> = {
  zrs: { label: "Reactor Area", short: "Reactors", dateLabel: "Charging date", packing: false, reactor: true },
  drymix: { label: "Drymix", short: "Drymix", dateLabel: "Date", packing: false, reactor: false },
  lms: { label: "Liquid (LMS)", short: "LMS", dateLabel: "Date", packing: false, reactor: false },
  bfs: { label: "BFS Packing", short: "BFS", dateLabel: "Packing date", packing: true, reactor: false },
};

export const FACTORY_LABEL: Record<ProductionFactory, string> = {
  hub: "Hub Factory",
  site: "SITE Factory",
  lahore: "Lahore Factory",
};

const ALL_DEPARTMENTS: ProductionDepartment[] = ["zrs", "lms", "drymix", "bfs"];

export function storedProductionDepartments(): ProductionDepartment[] {
  if (typeof window === "undefined") return ALL_DEPARTMENTS;
  try {
    const parsed = JSON.parse(localStorage.getItem("productionDepartments") || "");
    const allowed = Array.isArray(parsed) ? parsed.filter((id) => ALL_DEPARTMENTS.includes(id)) : [];
    if (allowed.length) return allowed as ProductionDepartment[];
  } catch {
    /* keep the full list until the session is refreshed */
  }
  return ALL_DEPARTMENTS;
}

function authHeaders(json = true): Record<string, string> {
  const token = typeof window !== "undefined" ? localStorage.getItem("token") : null;
  const company = typeof window !== "undefined" ? localStorage.getItem("company_id") || "RESSICHEM" : "RESSICHEM";
  const h: Record<string, string> = { "x-company-id": company };
  if (json) h["Content-Type"] = "application/json";
  if (token) h.Authorization = `Bearer ${token}`;
  return h;
}

function headers(): HeadersInit {
  return authHeaders(true);
}

async function downloadFile(path: string, filename: string) {
  const response = await fetch(`${getBackendUrl()}${path}`, { headers: authHeaders(false), cache: "no-store" });
  if (!response.ok) {
    const json = await response.json().catch(() => ({}));
    throw new Error((json as { message?: string }).message || "Download failed");
  }
  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const response = await fetch(`${getBackendUrl()}${path}`, {
    ...options,
    cache: "no-store",
    headers: { ...headers(), ...(options.headers || {}) },
  });
  if (path.endsWith("/export") && response.ok) return response as T;
  const json = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error((json as { message?: string }).message || `Request failed (${response.status})`);
  }
  return json as T;
}

export const productionApi = {
  catalog: () => request<{ success: boolean; data: ProductionCatalog }>("/api/production/catalog"),
  filters: () =>
    request<{
      success: boolean;
      data: {
        reactors: string[];
        grades: string[];
        batches: string[];
        byDepartment: Record<string, { reactors: string[]; grades: string[]; batches: string[] }>;
      };
    }>("/api/production/filters"),
  me: () => request<{ success: boolean; data: { email: string; departments: ProductionDepartment[] } }>("/api/production/auth/me"),
  lab: (query: { department: ProductionDepartment; batchNumber?: string; resinBatch?: string; hardenerBatch?: string }) => {
    const p = new URLSearchParams();
    p.set("department", query.department);
    const batches = [query.batchNumber, query.resinBatch, query.hardenerBatch].map((value) => String(value || "").trim()).filter(Boolean);
    if (batches.length) p.set("batches", batches.join(","));
    if (query.batchNumber) p.set("batchNumber", query.batchNumber);
    if (query.resinBatch) p.set("resinBatch", query.resinBatch);
    if (query.hardenerBatch) p.set("hardenerBatch", query.hardenerBatch);
    return request<{ success: boolean; data: LabRecord[]; labStatus: string; qcStatus: string; specCheck: string; labReportRef: string; qcSource: string }>(
      `/api/production/lab?${p.toString()}`
    );
  },
  list: (query: string) =>
    request<{ success: boolean; data: ProductionEntry[]; totals: { count: number; outputKg: number; plannedQtyKg: number; wastageKg: number; rejectedKg: number } }>(
      `/api/production/entries${query}`
    ),
  create: (body: Record<string, unknown>) =>
    request<{ success: boolean; data: ProductionEntry }>("/api/production/entries", { method: "POST", body: JSON.stringify(body) }),
  update: (id: string, body: Record<string, unknown>) =>
    request<{ success: boolean; data: ProductionEntry }>(`/api/production/entries/${id}`, { method: "PUT", body: JSON.stringify(body) }),
  remove: (id: string) => request<{ success: boolean }>(`/api/production/entries/${id}`, { method: "DELETE" }),
  summary: () =>
    request<{
      success: boolean;
      data: { _id: { department: ProductionDepartment; factory: ProductionFactory }; count: number; outputKg: number; plannedQtyKg: number; wastageKg: number; rejectedKg: number; pendingQc: number }[];
    }>("/api/production/summary"),
  dpr: (query: string) => request<{ success: boolean; data: DprRow[] }>(`/api/production/dpr${query}`),
  trace: (q: string) =>
    request<{ success: boolean; data: { production: ProductionEntry[]; packing: ProductionEntry[] } }>(
      `/api/production/trace?q=${encodeURIComponent(q)}`
    ),
  exportLog(query: string, format: "xlsx" | "csv" = "xlsx") {
    const joiner = query.includes("?") ? "&" : "?";
    const suffix = query ? `${query}${joiner}format=${format}` : `?format=${format}`;
    return downloadFile(`/api/production/entries/export${suffix}`, `production-log.${format}`);
  },
  exportCsv(query: string) {
    return productionApi.exportLog(query, "csv");
  },
  importTemplate(department: ProductionDepartment, format: "xlsx" | "csv") {
    return downloadFile(`/api/production/entries/import-template?department=${department}&format=${format}`, `production-${department}-template.${format}`);
  },
  async importFile(department: ProductionDepartment, file: File, factory: string) {
    const body = new FormData();
    body.set("department", department);
    body.set("factory", factory);
    body.set("file", file);
    const response = await fetch(`${getBackendUrl()}/api/production/entries/import`, {
      method: "POST",
      headers: authHeaders(false),
      body,
    });
    const json = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error((json as { message?: string }).message || "Import failed");
    return json as { success: boolean; createdCount: number; skippedCount: number; errorCount: number; errors: { row: number; message: string }[] };
  },
  hubCatalog: () => request<{ success: boolean; data: HubCatalog }>("/api/production/hub/catalog"),
  hubMasters: () => request<{ success: boolean; data: HubMasterData }>("/api/production/hub/masters"),
  saveHubMasters: (body: HubMasterData) => request<{ success: boolean; data: HubMasterData }>("/api/production/hub/masters", { method: "PUT", body: JSON.stringify(body) }),
  hubDay: (date: string) => request<{ success: boolean; data: HubDailyReport | null; suggested: { lpg1Start: number | string; lpg2Start: number | string; fromDate: string }; access: HubAccess; derived?: { movement?: Record<string, number> } | null }>(`/api/production/hub/daily?date=${date}`),
  saveHubDay: (body: HubDailyReport & { action?: string }) =>
    request<{ success: boolean; data: HubDailyReport; warnings?: string[]; notice?: { note?: string } | null; derived?: { movement?: Record<string, number> } | null }>("/api/production/hub/daily", { method: "POST", body: JSON.stringify(body) }),
  hubMonth: (query: string) => request<{ success: boolean; data: HubMonth }>(`/api/production/hub/report?${query}`),
  hubDashboard: (date: string) => request<{ success: boolean; data: HubDashboard }>(`/api/production/hub/dashboard?date=${date}`),
  hubAudit: (date: string) => request<{ success: boolean; data: { action: string; actor: string; createdAt: string; correctionReason?: string; notice?: { note?: string } }[] }>(`/api/production/hub/audit?date=${date}`),
  exportHubMonth: (query: string, format: "xlsx" | "csv" = "xlsx") => downloadFile(`/api/production/hub/monthly/export?${query}&format=${format}`, `hub-report.${format}`),
  exportHubPdf: (query: string) => downloadFile(`/api/production/hub/monthly/pdf?${query}`, "hub-report.pdf"),
  exportHubDailyPdf: (date: string) => downloadFile(`/api/production/hub/daily/pdf?date=${date}`, `hub-daily-${date}.pdf`),
  hubAttachment: (date: string, filename: string, originalName: string) =>
    downloadFile(`/api/production/hub/attachments/${date}/${encodeURIComponent(filename)}`, originalName || filename),
  importHub: async (file: File) => {
    const body = new FormData();
    body.append("file", file);
    const response = await fetch(`${getBackendUrl()}/api/production/hub/import`, { method: "POST", headers: authHeaders(false), body });
    const json = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error((json as { message?: string }).message || "Import failed");
    return json as { success: boolean; created: number; skipped: number; flags: string[] };
  },
  uploadHubFile: async (date: string, file: File) => {
    const body = new FormData();
    body.append("reportDate", date);
    body.append("file", file);
    const response = await fetch(`${getBackendUrl()}/api/production/hub/attachments`, { method: "POST", headers: authHeaders(false), body });
    const json = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error((json as { message?: string }).message || "Upload failed");
    return json as { success: boolean; data: HubDailyReport };
  },
  exportDpr(query: string, format: "xlsx" | "csv" = "xlsx") {
    const joiner = query.includes("?") ? "&" : "?";
    const suffix = query ? `${query}${joiner}format=${format}` : `?format=${format}`;
    return downloadFile(`/api/production/dpr/export${suffix}`, `daily-production-report.${format}`);
  },
};

export type HubAccess = { canView: boolean; canEdit: boolean; canApprove: boolean; canMasters: boolean; canImport: boolean };

export type HubProduct = {
  code: string;
  name: string;
  units: string[];
  packKg: number;
  packUnit: string;
  shades: string[];
  bagsPerBatchMin: number | null;
  bagsPerBatchMax: number | null;
  densityKgPerLitre?: number | null;
  active?: boolean;
};

export type HubCatalog = {
  units: { code: string; name: string; outputUnit: string; packKg: number }[];
  dryers: { code: string; name: string }[];
  sandMaterials: string[];
  dryerStatuses: string[];
  rejectReasons: string[];
  stoppageReasons: string[];
  downtimeReasons: string[];
  shifts: { name: string; start: string; end: string }[];
  holidays: string[];
  sites: { code: string; name: string }[];
  products: HubProduct[];
  capacities: Record<string, number>;
  lowStock: Record<string, number>;
  importMap?: Record<string, string>;
  notifyEmails: string[];
  notifyPhones: string[];
  lpgTank1Kg?: number | null;
  lpgTank2Kg?: number | null;
  gasRule?: "hours" | "meter" | "plant";
  access?: HubAccess;
};

export type HubMasterData = {
  products: HubProduct[];
  shifts: { name: string; start: string; end: string }[];
  sandMaterials: string[];
  rejectReasons: string[];
  stoppageReasons: string[];
  downtimeReasons: string[];
  holidays: string[];
  sites: { code: string; name: string }[];
  notifyEmails: string[];
  notifyPhones: string[];
  capacities: Record<string, number>;
  lowStock: Record<string, number>;
  importMap?: Record<string, string>;
  lpgTank1Kg?: number | null;
  lpgTank2Kg?: number | null;
  gasRule?: "hours" | "meter" | "plant";
};

export type HubLine = {
  unit: string;
  productCode: string;
  productName: string;
  shade: string;
  packKg: number;
  batches: number;
  quantity: number;
  sample: boolean;
  remarks: string;
};

export type HubDryer = {
  code: string;
  status: string;
  runs: { start: string; stop: string }[];
  runningHours: number;
  downtimeMinutes: number;
  downtimeReason: string;
  material: string;
  outputKg: number;
  gasKg?: number;
};

export type HubDailyReport = {
  reportDate: string;
  site?: string;
  siteCode?: string;
  status: "draft" | "submitted" | "approved";
  remarks: string;
  correctionReason?: string;
  gasOverrideReason?: string;
  shifts: string[];
  reviewFlags?: string[];
  inventory: Record<string, number | string>;
  production: HubLine[];
  dryers: HubDryer[];
  hours: { unit: string; plannedHours: number; actualHours: number; stoppageHours: number; stoppageReason: string; operators: number; helpers: number; supervisors: number; overtimeHours: number; manHours?: number }[];
  rejects: { unit: string; productName: string; weightProblem: number; brokenBags: number; bagProblem: number; otherQty: number; otherReason: string }[];
  attachments?: { filename: string; originalName: string }[];
  receipts?: Record<string, number>;
};

export type HubMonth = {
  from: string;
  to: string;
  days: Record<string, Record<string, number>>;
  shaded: Record<string, string>;
  columns: { key: string; unit: string; productName: string; shade: string; packKg: number }[];
  totals: Record<string, { qty: number; kg: number }>;
  summary: Record<string, number>;
  sandByDryer: { code: string; kg: number; hours: number; downtimeHours: number; throughput: number }[];
  sandByMaterial: { material: string; kg: number }[];
  units: { unit: string; planned: number; actual: number; stoppage: number; utilisation: number; manHours: number; output: number; perManHour: number }[];
  gasMonth: { tank1: number; tank2: number };
  rejects: { bags: number; producedBags: number; rate: number };
  productionDays: number;
  calendarDays: number;
  missingDates: string[];
  reports: number;
  comparison?: { label: string; from: string; to: string; summary: Record<string, number> };
  gasKg?: { tank1: number | null; tank2: number | null };
  gasPerTonne?: number | null;
  rollups?: {
    byProduct: { unit: string; productName: string; qty: number; kg: number }[];
    byShade: { unit: string; productName: string; shade: string; qty: number; kg: number }[];
    byPack: { unit: string; productName: string; shade: string; packKg: number; qty: number; kg: number }[];
  };
};

export type HubDashboard = {
  date: string;
  today: Record<string, number>;
  yesterday: Record<string, number>;
  average: Record<string, number>;
  inventory: Record<string, number | string>;
  inventoryDate: string;
  lowStock: { key: string; level: number; limit: number }[];
  missingDates?: string[];
};

export type DprRow = {
  date: string;
  period?: string;
  dateStart?: string;
  dateEnd?: string;
  batch?: string;
  reactor?: string;
  factory: ProductionFactory;
  department: ProductionDepartment;
  shift: string;
  grade: string;
  machine: string;
  kitSize?: string;
  records: number;
  plannedQtyKg: number;
  outputKg: number;
  packingKg: number;
  materialConsumed: number;
  wastageKg: number;
  rejectedKg: number;
  reworkKg: number;
  downtimeMinutes: number;
  wipOpeningKg: number;
  wipClosingKg: number;
  pendingQc: number;
  operators: string[];
  yieldPct: number | null;
};
