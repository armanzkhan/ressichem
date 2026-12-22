const fs = require("fs");
const path = require("path");
const catalog = require("../data/hubPlantCatalog");
const HubMaster = require("../models/HubMaster");
const HubDailyReport = require("../models/HubDailyReport");
const HubReportAudit = require("../models/HubReportAudit");
const { isProductionAdmin, isProductionOperator, canUseProduction } = require("../utils/productionAccess");

const GROUPS = { SUR: "SURIA Plant", JUN: "JUNEJO Plant", MTC: "M Tec Plant", TGP: "TG 810 PACKING", SDS: "SAND DRY & SIEVING" };
const PERCENT_KEYS = ["lpg1Start", "lpg1End", "lpg1Refill", "lpg2Start", "lpg2End", "lpg2Refill"];
const STOCK_KEYS = ["greyCementSilo4", "greyCementSilo5", "whiteCement", "whiteSandDumpers", "redSandDumpers", "sievedSilo1", "sievedSilo2", "sievedSilo3", "emptyBags", "hopperBatches"];

function num(value) {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

function dayKey(value) {
  const text = String(value || "").slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(text) ? text : "";
}

function addDays(iso, days) {
  const date = new Date(`${iso}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function weekday(iso) {
  return new Date(`${iso}T00:00:00Z`).getUTCDay();
}

function minutesOf(value) {
  const match = String(value || "").match(/^(\d{1,2}):(\d{2})$/);
  if (!match) return null;
  const hours = Number(match[1]);
  const mins = Number(match[2]);
  if (hours > 23 || mins > 59) return null;
  return hours * 60 + mins;
}

function round2(value) {
  return Math.round(num(value) * 100) / 100;
}

function actorName(user) {
  if (!user) return "";
  return [user.firstName, user.lastName].filter(Boolean).join(" ").trim() || user.email || "";
}

function accessFor(user) {
  const role = String(user?.role || "").toLowerCase();
  const admin = isProductionAdmin(user);
  const plantHead = role.includes("head") || role.includes("management");
  const manager = admin || (role.includes("manager") && !plantHead);
  const editor = !plantHead && (admin || manager || isProductionOperator(user) || role.includes("supervisor"));
  const viewer = editor || manager || plantHead || canUseProduction(user);
  return {
    canView: viewer,
    canEdit: editor,
    canApprove: manager,
    canMasters: admin,
    canImport: admin || manager,
  };
}

function seedProduct(product) {
  const code = product.code;
  const name = product.name;
  let units = ["MTC"];
  let packKg = 1;
  let packUnit = "kg";
  const shades = [];
  let bagsPerBatchMin = null;
  let bagsPerBatchMax = null;
  if (code.startsWith("TGM-")) {
    const index = Number(code.slice(4));
    if (index <= 17) {
      units = ["SUR", "JUN"];
      packKg = 20;
      packUnit = "bag";
    } else {
      units = ["TGP", "MTC"];
      packKg = 1;
      packUnit = "kg";
    }
  } else if (code.startsWith("BCM-")) units = ["MTC", "TGP"];
  else if (code.startsWith("SF-")) {
    if (/zero dana/i.test(name)) units = ["SDS"];
    else if (/^RPR/.test(name)) units = ["JUN", "MTC"];
    else units = ["MTC"];
  }
  if (code.startsWith("TGM-") && packUnit === "bag") {
    bagsPerBatchMin = code === "TGM-01" ? 120 : 100;
    bagsPerBatchMax = code === "TGM-01" ? 130 : 140;
  }
  if (code === "TGM-18") shades.push("9111", "5110", "0001", "1110", "9200", "6110");
  if (code === "TGM-33") {
    packKg = 1.5;
    packUnit = "kit";
    units = ["TGP"];
  }
  if (code === "TGM-21") {
    packKg = 1.5;
    packUnit = "kit";
    units = ["TGP"];
    shades.push("9111", "5110", "0001", "1110", "9200", "6110");
  }
  if (code === "TGM-30") {
    packKg = 1;
    packUnit = "litre";
    units = ["TGP"];
  }
  if (code === "BCM-06" || code === "BCM-07") {
    packUnit = "litre";
    packKg = 25;
    units = ["TGP", "MTC"];
  }
  if (code === "SF-02") shades.push("9000W", "8400-1", "1101", "0001B", "NW", "9400", "9210W", "1019", "8019", "0001B");
  if (code === "DMM-10") shades.push("9110W", "7000W", "3012", "9400", "9800");
  return {
    code,
    name,
    units,
    packKg,
    packUnit,
    densityKgPerLitre: packUnit === "litre" ? (packKg || 1) : null,
    shades,
    bagsPerBatchMin,
    bagsPerBatchMax,
    active: true,
  };
}

let workbookColumns = [];
try {
  workbookColumns = require("../data/hubWorkbookColumns.json");
} catch {
  workbookColumns = [];
}

function normName(value) {
  return String(value || "").toLowerCase().replace(/[^a-z0-9]/g, "");
}

function matchProduct(name, products) {
  const key = normName(name);
  if (!key) return null;
  return (products || []).find((product) => {
    const own = normName(product.name);
    return own === key || normName(product.code) === key || own.endsWith(key) || key.endsWith(own.replace(/^ressi/, ""));
  }) || null;
}

function mergeWorkbook(products) {
  const list = (products || []).map((product) => ({ ...product, units: [...(product.units || [])], shades: [...(product.shades || [])] }));
  for (const column of workbookColumns) {
    const found = matchProduct(column.name, list);
    if (found) {
      if (column.unit && !found.units.includes(column.unit)) found.units.push(column.unit);
      if (column.shade && !found.shades.includes(column.shade)) found.shades.push(column.shade);
      if (!found.packKg && column.packKg) found.packKg = column.packKg;
      continue;
    }
    const code = `WB-${column.unit}-${normName(column.name).slice(0, 20).toUpperCase()}`;
    if (list.some((product) => product.code === code)) {
      const existing = list.find((product) => product.code === code);
      if (column.shade && !existing.shades.includes(column.shade)) existing.shades.push(column.shade);
      continue;
    }
    list.push({
      code,
      name: String(column.name || "").replace(/\s+/g, " ").trim(),
      units: [column.unit],
      packKg: column.packKg || (column.unit === "SUR" || column.unit === "JUN" ? 20 : 1),
      packUnit: column.unit === "SUR" || column.unit === "JUN" ? "bag" : "kg",
      shades: column.shade ? [column.shade] : [],
      bagsPerBatchMin: null,
      bagsPerBatchMax: null,
      active: true,
      erpCode: code,
    });
  }
  return list;
}

function defaultMaster() {
  return {
    products: mergeWorkbook(catalog.products.map(seedProduct)),
    shifts: [{ name: "Day", start: "08:00", end: "20:00" }],
    sandMaterials: [...catalog.sandMaterials],
    rejectReasons: [...catalog.rejectReasons],
    stoppageReasons: [...catalog.stoppageReasons],
    downtimeReasons: ["Breakdown", "No feed", "Power", "Gas", "Cleaning", "Other"],
    holidays: [],
    sites: [{ code: "HUB", name: "Hub Plant" }],
    notifyEmails: [],
    notifyPhones: [],
    capacities: {},
    lowStock: {},
    importMap: (() => {
      try { return require("../data/hubImportMap.json"); } catch { return {}; }
    })(),
    lpgTank1Kg: null,
    lpgTank2Kg: null,
    gasRule: "hours",
    catalogVersion: 3,
  };
}

async function getMaster(company) {
  let row = await HubMaster.findOne({ company_id: company });
  if (!row) {
    row = await HubMaster.create({ company_id: company, ...defaultMaster() });
    return row;
  }
  if ((row.catalogVersion || 1) < 3) {
    row.products = mergeWorkbook(row.products?.length ? row.products : defaultMaster().products);
    if (!row.gasRule) row.gasRule = "hours";
    if (!row.sites?.length) row.sites = [{ code: "HUB", name: "Hub Plant" }];
    if (!row.importMap || !Object.keys(row.importMap).length) {
      try { row.importMap = require("../data/hubImportMap.json"); } catch { row.importMap = {}; }
    }
    for (const product of row.products || []) {
      if (product.packUnit === "bag" && product.bagsPerBatchMin == null) {
        product.bagsPerBatchMin = product.code === "TGM-01" ? 120 : 100;
        product.bagsPerBatchMax = product.code === "TGM-01" ? 130 : 140;
      }
      if (product.packUnit === "litre" && !product.packKg) product.packKg = product.densityKgPerLitre || 1;
    }
    row.catalogVersion = 3;
    await row.save();
  }
  return row;
}

function cleanList(value) {
  return [...new Set((Array.isArray(value) ? value : String(value || "").split(",")).map((item) => String(item || "").trim()).filter(Boolean))];
}

function cleanMaster(body) {
  const products = (Array.isArray(body.products) ? body.products : []).map((row) => ({
    code: String(row.code || "").trim(),
    name: String(row.name || "").trim(),
    units: cleanList(row.units),
    packKg: num(row.packKg),
    packUnit: String(row.packUnit || "kg"),
    shades: cleanList(row.shades),
    bagsPerBatchMin: row.bagsPerBatchMin === "" || row.bagsPerBatchMin == null ? null : num(row.bagsPerBatchMin),
    bagsPerBatchMax: row.bagsPerBatchMax === "" || row.bagsPerBatchMax == null ? null : num(row.bagsPerBatchMax),
    densityKgPerLitre: row.densityKgPerLitre === "" || row.densityKgPerLitre == null ? null : num(row.densityKgPerLitre),
    active: row.active !== false,
  })).filter((row) => row.code && row.name);
  const shifts = (Array.isArray(body.shifts) ? body.shifts : []).map((row) => ({
    name: String(row.name || "").trim(),
    start: String(row.start || ""),
    end: String(row.end || ""),
  })).filter((row) => row.name);
  const capacities = {};
  const lowStock = {};
  for (const key of STOCK_KEYS) {
    if (body.capacities && body.capacities[key] !== "" && body.capacities[key] != null) capacities[key] = num(body.capacities[key]);
  }
  for (const key of [...STOCK_KEYS, "lpg1End", "lpg2End"]) {
    if (body.lowStock && body.lowStock[key] !== "" && body.lowStock[key] != null) lowStock[key] = num(body.lowStock[key]);
  }
  return {
    products,
    shifts,
    sandMaterials: cleanList(body.sandMaterials),
    rejectReasons: cleanList(body.rejectReasons),
    stoppageReasons: cleanList(body.stoppageReasons),
    downtimeReasons: cleanList(body.downtimeReasons),
    holidays: cleanList(body.holidays).filter(dayKey),
    sites: (Array.isArray(body.sites) ? body.sites : [])
      .map((row) => ({ code: String(row.code || "").trim(), name: String(row.name || "").trim() }))
      .filter((row) => row.code && row.name),
    notifyEmails: cleanList(body.notifyEmails),
    notifyPhones: cleanList(body.notifyPhones),
    capacities,
    lowStock,
    importMap: body.importMap && typeof body.importMap === "object" ? body.importMap : {},
    lpgTank1Kg: body.lpgTank1Kg === "" || body.lpgTank1Kg == null ? null : num(body.lpgTank1Kg),
    lpgTank2Kg: body.lpgTank2Kg === "" || body.lpgTank2Kg == null ? null : num(body.lpgTank2Kg),
    gasRule: ["hours", "meter", "plant"].includes(body.gasRule) ? body.gasRule : "hours",
    catalogVersion: 3,
  };
}

function publicCatalog(master) {
  return {
    units: catalog.units,
    dryers: catalog.dryers,
    dryerStatuses: catalog.dryerStatuses,
    sandMaterials: master.sandMaterials,
    rejectReasons: master.rejectReasons,
    stoppageReasons: master.stoppageReasons,
    downtimeReasons: master.downtimeReasons,
    shifts: master.shifts,
    holidays: master.holidays,
    sites: master.sites?.length ? master.sites : [{ code: "HUB", name: "Hub Plant" }],
    products: master.products.filter((row) => row.active !== false),
    capacities: master.capacities || {},
    lowStock: master.lowStock || {},
    importMap: master.importMap || {},
    notifyEmails: master.notifyEmails || [],
    notifyPhones: master.notifyPhones || [],
    lpgTank1Kg: master.lpgTank1Kg,
    lpgTank2Kg: master.lpgTank2Kg,
    gasRule: master.gasRule || "hours",
  };
}

function lineKg(line) {
  if (line.sample) return 0;
  const pack = num(line.packKg);
  if (!pack) return 0;
  return num(line.quantity) * pack;
}

function fail(message) {
  const error = new Error(message);
  error.status = 400;
  throw error;
}

function netHours(dryer) {
  const runs = Array.isArray(dryer.runs) ? dryer.runs : [];
  if (!runs.length) {
    if (num(dryer.runningHours) > 24) fail(`${dryer.code || "Dryer"} running hours cannot exceed 24`);
    return round2(dryer.runningHours);
  }
  let runMinutes = 0;
  for (const run of runs) {
    const start = minutesOf(run.start);
    const stop = minutesOf(run.stop);
    if (start == null || stop == null) fail(`${dryer.code || "Dryer"} needs a start and stop time`);
    if (stop <= start) fail(`${dryer.code || "Dryer"} stop time must be after the start time`);
    runMinutes += stop - start;
  }
  const net = (runMinutes - num(dryer.downtimeMinutes)) / 60;
  if (net < 0) fail(`${dryer.code || "Dryer"} downtime is longer than the running time`);
  if (net > 24) fail(`${dryer.code || "Dryer"} net running hours cannot exceed 24`);
  return round2(net);
}

function cleanReport(body) {
  const inventory = {};
  const source = body.inventory && typeof body.inventory === "object" ? body.inventory : {};
  for (const key of [...PERCENT_KEYS, ...STOCK_KEYS]) inventory[key] = num(source[key]);
  for (const key of ["sievedSilo1Material", "sievedSilo2Material", "sievedSilo3Material"]) {
    inventory[key] = String(source[key] || "");
  }
  const production = (Array.isArray(body.production) ? body.production : []).map((row) => ({
    unit: String(row.unit || ""),
    productCode: String(row.productCode || ""),
    productName: String(row.productName || ""),
    shade: String(row.shade || ""),
    packKg: num(row.packKg),
    packUnit: String(row.packUnit || ""),
    batches: num(row.batches),
    quantity: num(row.quantity),
    sample: Boolean(row.sample),
    remarks: String(row.remarks || ""),
  })).filter((row) => row.productName || row.quantity);
  const dryers = (Array.isArray(body.dryers) ? body.dryers : []).map((row) => {
    const runs = (Array.isArray(row.runs) ? row.runs : []).map((run) => ({
      start: String(run.start || ""),
      stop: String(run.stop || ""),
    })).filter((run) => run.start || run.stop);
    const next = {
      code: String(row.code || ""),
      status: String(row.status || "Idle"),
      runs,
      downtimeMinutes: num(row.downtimeMinutes),
      downtimeReason: String(row.downtimeReason || ""),
      material: String(row.material || ""),
      outputKg: num(row.outputKg),
      gasKg: num(row.gasKg),
      runningHours: num(row.runningHours),
    };
    next.runningHours = netHours(next);
    return next;
  });
  const hours = (Array.isArray(body.hours) ? body.hours : []).map((row) => {
    const operators = num(row.operators);
    const helpers = num(row.helpers);
    const supervisors = num(row.supervisors);
    const actualHours = num(row.actualHours);
    const overtimeHours = num(row.overtimeHours);
    return {
      unit: String(row.unit || ""),
      plannedHours: num(row.plannedHours),
      actualHours,
      stoppageHours: num(row.stoppageHours),
      stoppageReason: num(row.stoppageHours) > 0 ? String(row.stoppageReason || "") : "",
      operators,
      helpers,
      supervisors,
      overtimeHours,
      manHours: round2((operators + helpers + supervisors) * actualHours + overtimeHours),
    };
  });
  const rejects = (Array.isArray(body.rejects) ? body.rejects : []).map((row) => ({
    unit: String(row.unit || ""),
    productName: String(row.productName || ""),
    weightProblem: num(row.weightProblem),
    brokenBags: num(row.brokenBags),
    bagProblem: num(row.bagProblem),
    otherQty: num(row.otherQty),
    otherReason: String(row.otherReason || ""),
  }));
  const siteName = String(body.site || "Hub Plant").trim() || "Hub Plant";
  return {
    inventory,
    production,
    dryers,
    hours,
    rejects,
    remarks: String(body.remarks || ""),
    shifts: cleanList(body.shifts),
    site: siteName,
    siteCode: String(body.siteCode || "HUB").trim() || "HUB",
    gasOverrideReason: String(body.gasOverrideReason || ""),
    receipts: {
      greyCementKg: num(body.receipts?.greyCementKg),
      whiteCementKg: num(body.receipts?.whiteCementKg),
      whiteSandDumpers: num(body.receipts?.whiteSandDumpers),
      redSandDumpers: num(body.receipts?.redSandDumpers),
      sievedSandKg: num(body.receipts?.sievedSandKg),
      emptyBags: num(body.receipts?.emptyBags),
    },
  };
}

function tankUse(report, startKey, endKey, refillKey, capacityKg) {
  const percent = round2(num(report.inventory?.[startKey]) - num(report.inventory?.[endKey]) + num(report.inventory?.[refillKey]));
  const kg = capacityKg ? round2((percent / 100) * num(capacityKg)) : null;
  return { percent, kg };
}

function derive(report, previous, master) {
  const tank1 = tankUse(report, "lpg1Start", "lpg1End", "lpg1Refill", master?.lpgTank1Kg);
  const tank2 = tankUse(report, "lpg2Start", "lpg2End", "lpg2Refill", master?.lpgTank2Kg);
  const gasKg = tank1.kg == null && tank2.kg == null ? null : round2((tank1.kg || 0) + (tank2.kg || 0));
  const sandKg = (report.dryers || []).reduce((sum, dryer) => sum + num(dryer.outputKg), 0);
  const hours = (report.dryers || []).reduce((sum, dryer) => sum + num(dryer.runningHours), 0);
  const rule = master?.gasRule || "hours";
  const dryerGas = (report.dryers || []).map((dryer) => {
    let kg = null;
    if (rule === "meter") kg = round2(dryer.gasKg);
    else if (rule === "hours" && gasKg != null && hours > 0) kg = round2(gasKg * (num(dryer.runningHours) / hours));
    return { code: dryer.code, kg };
  });
  const perTonne = gasKg != null && sandKg > 0 ? round2(gasKg / (sandKg / 1000)) : null;
  const movement = {};
  if (previous?.inventory) {
    const received = report.receipts || {};
    const pairs = [
      ["greyCement", num(previous.inventory.greyCementSilo4) + num(previous.inventory.greyCementSilo5), num(report.inventory?.greyCementSilo4) + num(report.inventory?.greyCementSilo5), num(received.greyCementKg)],
      ["whiteCement", num(previous.inventory.whiteCement), num(report.inventory?.whiteCement), num(received.whiteCementKg)],
      ["whiteSand", num(previous.inventory.whiteSandDumpers), num(report.inventory?.whiteSandDumpers), num(received.whiteSandDumpers)],
      ["redSand", num(previous.inventory.redSandDumpers), num(report.inventory?.redSandDumpers), num(received.redSandDumpers)],
      ["sievedSand", num(previous.inventory.sievedSilo1) + num(previous.inventory.sievedSilo2) + num(previous.inventory.sievedSilo3), num(report.inventory?.sievedSilo1) + num(report.inventory?.sievedSilo2) + num(report.inventory?.sievedSilo3), num(received.sievedSandKg)],
      ["emptyBags", num(previous.inventory.emptyBags), num(report.inventory?.emptyBags), num(received.emptyBags)],
    ];
    for (const [key, yesterday, today, receipt] of pairs) movement[key] = round2(yesterday + receipt - today);
  }
  return { tank1, tank2, gasKg, perTonne, dryerGas, movement, gasRule: rule };
}

function validate(cleaned, master, context) {
  const errors = [];
  const warnings = [];
  for (const key of PERCENT_KEYS) {
    const value = num(cleaned.inventory[key]);
    if (value < 0 || value > 100) errors.push(`${key} must be between 0 and 100 percent`);
  }
  for (const key of STOCK_KEYS) {
    if (num(cleaned.inventory[key]) < 0) errors.push(`${key} cannot be negative`);
    const cap = master.capacities ? master.capacities[key] : null;
    if (cap && num(cleaned.inventory[key]) > num(cap)) errors.push(`${key} is above the capacity set in masters`);
  }
  const gasPairs = [["lpg1Start", "lpg1End", "lpg1Refill", "LPG tank 1"], ["lpg2Start", "lpg2End", "lpg2Refill", "LPG tank 2"]];
  for (const [start, end, refill, label] of gasPairs) {
    if (num(cleaned.inventory[end]) > num(cleaned.inventory[start]) && num(cleaned.inventory[refill]) <= 0) {
      errors.push(`${label} closing level is above the opening level. Enter the refill, or correct the levels.`);
    }
  }
  if (context.previous) {
    for (const [start, end, , label] of gasPairs) {
      const previousEnd = num(context.previous.inventory?.[end]);
      if (previousEnd && num(cleaned.inventory[start]) !== previousEnd && !cleaned.gasOverrideReason.trim()) {
        errors.push(`${label} opening was ${previousEnd}% yesterday. Enter a reason to use a different opening level.`);
      }
    }
  }
  const products = new Map((master.products || []).map((row) => [row.code, row]));
  const byName = new Map((master.products || []).map((row) => [row.name.toLowerCase(), row]));
  for (const line of cleaned.production) {
    if (Math.abs(line.quantity) > 1e9 || Math.abs(line.batches) > 1e9) errors.push("A quantity is outside the allowed range");
    const product = products.get(line.productCode) || byName.get(line.productName.toLowerCase());
    if (!product) warnings.push(`${line.productName || "A product"} is not in the product master`);
    else if (product.units?.length && line.unit && !product.units.includes(line.unit)) {
      errors.push(`${product.name} is not made on ${line.unit}`);
    }
    if (line.quantity > 0 && !line.packKg) warnings.push(`${line.productName} has no pack weight, so (kg) were not calculated`);
    if (line.batches > 0 && product && product.bagsPerBatchMin != null && product.bagsPerBatchMax != null) {
      const perBatch = line.quantity / line.batches;
      if (perBatch < product.bagsPerBatchMin || perBatch > product.bagsPerBatchMax) {
        warnings.push(`${line.productName} is ${round2(perBatch)} per batch, outside ${product.bagsPerBatchMin}–${product.bagsPerBatchMax}`);
      }
    }
    const average = context.averages?.[`${line.unit}|${line.productName}`];
    if (average > 0 && line.quantity > average * 3) warnings.push(`${line.productName} is more than three times its 30-day average`);
  }
  for (const dryer of cleaned.dryers) {
    if (dryer.outputKg > 0 && dryer.runningHours <= 0) errors.push(`${dryer.code} output needs running hours`);
    if (dryer.runningHours > 0 && dryer.outputKg <= 0) warnings.push(`${dryer.code} ran but has no output`);
    if (dryer.status !== "Running" && (dryer.outputKg > 0 || dryer.runningHours > 0) && !dryer.downtimeReason) {
      errors.push(`${dryer.code} is ${dryer.status} and needs a reason`);
    }
  }
  const outputUnits = new Set(cleaned.production.filter((line) => line.quantity > 0 && !line.sample).map((line) => line.unit));
  if (cleaned.dryers.some((dryer) => dryer.outputKg > 0)) outputUnits.add("SDS");
  for (const row of cleaned.hours) {
    if (outputUnits.has(row.unit) && row.manHours <= 0) warnings.push(`${row.unit} has output but no man-hours`);
  }
  return { errors, warnings };
}

async function previousReport(company, reportDate) {
  return HubDailyReport.findOne({ company_id: company, reportDate: { $lt: reportDate } }).sort({ reportDate: -1 }).lean();
}

async function averagesFor(company, reportDate) {
  const from = addDays(reportDate, -30);
  const rows = await HubDailyReport.find({
    company_id: company,
    reportDate: { $gte: from, $lt: reportDate },
    status: "approved",
  }).lean();
  const buckets = {};
  for (const report of rows) {
    for (const line of report.production || []) {
      if (!line.quantity || line.sample) continue;
      const key = `${line.unit}|${line.productName}`;
      if (!buckets[key]) buckets[key] = [];
      buckets[key].push(num(line.quantity));
    }
  }
  const averages = {};
  for (const [key, values] of Object.entries(buckets)) {
    averages[key] = values.reduce((sum, value) => sum + value, 0) / values.length;
  }
  return averages;
}

function columnKey(line) {
  return [line.unit, line.productName, line.shade, line.packKg].join("|");
}

function eachDate(from, to) {
  const dates = [];
  let cursor = from;
  while (cursor <= to) {
    dates.push(cursor);
    cursor = addDays(cursor, 1);
  }
  return dates;
}

function buildMatrix(reports, from, to, holidays) {
  const holidaySet = new Set(holidays || []);
  const columns = new Map();
  const days = {};
  const shaded = {};
  const summary = {
    suriaBags: 0, suriaKg: 0, junejoBags: 0, junejoKg: 0, tileBags: 0, tileKg: 0,
    tgpKg: 0, mtcKg: 0, sandKg: 0, SUR: 0, JUN: 0, MTC: 0, TGP: 0, SDS: 0, tileAdhesiveBags: 0, tileAdhesiveKg: 0,
  };
  const sandByDryer = {};
  const sandByMaterial = {};
  const unitHours = {};
  const gasDays = [];
  let gas1 = 0;
  let gas2 = 0;
  let rejectBags = 0;
  let producedBags = 0;
  const datesWithOutput = new Set();
  for (const code of catalog.dryers.map((dryer) => dryer.code)) {
    sandByDryer[code] = { code, kg: 0, hours: 0, downtimeHours: 0 };
  }
  for (const report of reports) {
    const date = report.reportDate;
    if (!days[date]) days[date] = {};
    let dayOutput = false;
    for (const line of report.production || []) {
      if (line.unit === "SDS" || line.sample || !num(line.quantity)) continue;
      const key = columnKey(line);
      if (!columns.has(key)) {
        columns.set(key, { key, unit: line.unit, productName: line.productName, shade: line.shade, packKg: line.packKg });
      }
      const kg = lineKg(line);
      days[date][key] = (days[date][key] || 0) + num(line.quantity);
      if (line.unit === "SUR") { summary.suriaBags += num(line.quantity); summary.suriaKg += kg; summary.SUR += num(line.quantity); }
      if (line.unit === "JUN") { summary.junejoBags += num(line.quantity); summary.junejoKg += kg; summary.JUN += num(line.quantity); }
      if (line.unit === "SUR" || line.unit === "JUN") {
        summary.tileBags += num(line.quantity);
        summary.tileKg += kg;
        summary.tileAdhesiveBags += num(line.quantity);
        summary.tileAdhesiveKg += kg;
        producedBags += num(line.quantity);
      }
      if (line.unit === "MTC") { summary.mtcKg += kg; summary.MTC += kg; }
      if (line.unit === "TGP") { summary.tgpKg += kg; summary.TGP += kg; }
      if (!unitHours[line.unit]) unitHours[line.unit] = { unit: line.unit, output: 0 };
      unitHours[line.unit].output = (unitHours[line.unit].output || 0) + (line.unit === "SUR" || line.unit === "JUN" ? num(line.quantity) : kg);
      dayOutput = true;
    }
    for (const dryer of report.dryers || []) {
      if (!sandByDryer[dryer.code]) sandByDryer[dryer.code] = { code: dryer.code, kg: 0, hours: 0, downtimeHours: 0 };
      sandByDryer[dryer.code].hours += num(dryer.runningHours);
      sandByDryer[dryer.code].downtimeHours += num(dryer.downtimeMinutes) / 60;
      if (!num(dryer.outputKg)) continue;
      const key = `SDS|${dryer.material || dryer.code}|${dryer.code}|1`;
      if (!columns.has(key)) columns.set(key, { key, unit: "SDS", productName: dryer.material || dryer.code, shade: dryer.code, packKg: 1 });
      days[date][key] = (days[date][key] || 0) + num(dryer.outputKg);
      sandByDryer[dryer.code].kg += num(dryer.outputKg);
      const material = dryer.material || dryer.code;
      sandByMaterial[material] = (sandByMaterial[material] || 0) + num(dryer.outputKg);
      summary.sandKg += num(dryer.outputKg);
      summary.SDS += num(dryer.outputKg);
      dayOutput = true;
    }
    for (const row of report.hours || []) {
      if (!unitHours[row.unit]) unitHours[row.unit] = { unit: row.unit, output: 0 };
      const bucket = unitHours[row.unit];
      bucket.planned = (bucket.planned || 0) + num(row.plannedHours);
      bucket.actual = (bucket.actual || 0) + num(row.actualHours);
      bucket.stoppage = (bucket.stoppage || 0) + num(row.stoppageHours);
      bucket.manHours = (bucket.manHours || 0) + num(row.manHours);
    }
    for (const row of report.rejects || []) {
      rejectBags += num(row.weightProblem) + num(row.brokenBags) + num(row.bagProblem) + num(row.otherQty);
    }
    const tank1 = num(report.inventory?.lpg1Start) - num(report.inventory?.lpg1End) + num(report.inventory?.lpg1Refill);
    const tank2 = num(report.inventory?.lpg2Start) - num(report.inventory?.lpg2End) + num(report.inventory?.lpg2Refill);
    gas1 += tank1;
    gas2 += tank2;
    gasDays.push({ date, tank1: round2(tank1), tank2: round2(tank2) });
    if (dayOutput) datesWithOutput.add(date);
  }
  const dates = eachDate(from, to);
  const missingDates = [];
  for (const date of dates) {
    if (weekday(date) === 0) shaded[date] = "sunday";
    else if (holidaySet.has(date)) shaded[date] = "holiday";
    else if (!reports.some((report) => report.reportDate === date && report.status !== "draft")) missingDates.push(date);
  }
  const order = { SUR: 0, JUN: 1, MTC: 2, TGP: 3, SDS: 4 };
  const columnList = [...columns.values()].sort((a, b) => (order[a.unit] ?? 9) - (order[b.unit] ?? 9) || a.productName.localeCompare(b.productName));
  const totals = {};
  for (const column of columnList) {
    let qty = 0;
    for (const date of dates) qty += num(days[date]?.[column.key]);
    totals[column.key] = { qty, kg: column.unit === "SUR" || column.unit === "JUN" ? qty * (num(column.packKg) || 20) : qty * (num(column.packKg) || 1) };
  }
  const dryerMetrics = Object.values(sandByDryer).map((row) => ({
    ...row,
    hours: round2(row.hours),
    downtimeHours: round2(row.downtimeHours),
    throughput: row.hours > 0 ? round2(row.kg / row.hours) : 0,
  }));
  const units = Object.values(unitHours).map((row) => ({
    unit: row.unit,
    planned: round2(row.planned || 0),
    actual: round2(row.actual || 0),
    stoppage: round2(row.stoppage || 0),
    utilisation: row.planned > 0 ? round2((row.actual / row.planned) * 100) : 0,
    manHours: round2(row.manHours || 0),
    output: round2(row.output || 0),
    perManHour: row.manHours > 0 ? round2((row.output || 0) / row.manHours) : 0,
  }));
  const byProduct = {};
  const byShade = {};
  const byPack = {};
  for (const column of columnList) {
    const qty = totals[column.key]?.qty || 0;
    const kg = totals[column.key]?.kg || 0;
    const productKey = `${column.unit}|${column.productName}`;
    const shadeKey = `${productKey}|${column.shade || "-"}`;
    const packKey = `${shadeKey}|${column.packKg || 1}`;
    byProduct[productKey] = byProduct[productKey] || { unit: column.unit, productName: column.productName, qty: 0, kg: 0 };
    byProduct[productKey].qty += qty;
    byProduct[productKey].kg += kg;
    byShade[shadeKey] = byShade[shadeKey] || { unit: column.unit, productName: column.productName, shade: column.shade || "", qty: 0, kg: 0 };
    byShade[shadeKey].qty += qty;
    byShade[shadeKey].kg += kg;
    byPack[packKey] = byPack[packKey] || { unit: column.unit, productName: column.productName, shade: column.shade || "", packKg: column.packKg || 1, qty: 0, kg: 0 };
    byPack[packKey].qty += qty;
    byPack[packKey].kg += kg;
  }
  return {
    from,
    to,
    days,
    shaded,
    columns: columnList,
    totals,
    summary,
    sandByDryer: dryerMetrics,
    sandByMaterial: Object.entries(sandByMaterial).map(([material, kg]) => ({ material, kg })),
    units,
    rollups: {
      byProduct: Object.values(byProduct).sort((a, b) => a.productName.localeCompare(b.productName)),
      byShade: Object.values(byShade).sort((a, b) => a.productName.localeCompare(b.productName) || String(a.shade).localeCompare(String(b.shade))),
      byPack: Object.values(byPack).sort((a, b) => a.productName.localeCompare(b.productName) || num(a.packKg) - num(b.packKg)),
    },
    gasDays,
    gasMonth: { tank1: round2(gas1), tank2: round2(gas2) },
    rejects: { bags: rejectBags, producedBags, rate: producedBags > 0 ? round2((rejectBags / producedBags) * 100) : 0 },
    productionDays: datesWithOutput.size,
    calendarDays: dates.length,
    missingDates,
    reports: reports.length,
  };
}

function periodFor(query) {
  const month = String(query.month || "").slice(0, 7);
  if (/^\d{4}-\d{2}$/.test(month)) {
    const last = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).getUTCDate();
    return { from: `${month}-01`, to: `${month}-${String(last).padStart(2, "0")}` };
  }
  const from = dayKey(query.from);
  const to = dayKey(query.to);
  if (!from || !to || from > to) return null;
  return { from, to };
}

function comparisonPeriod(from, to, mode) {
  if (mode === "lastyear") return { from: addDays(from, -365), to: addDays(to, -365), label: "Same period last year" };
  if (mode === "previous") {
    const length = eachDate(from, to).length;
    const previousTo = addDays(from, -1);
    return { from: addDays(previousTo, -(length - 1)), to: previousTo, label: "Previous period" };
  }
  return null;
}

async function matrixFor(company, query) {
  const period = periodFor(query);
  if (!period) {
    const error = new Error("Choose a month or a from and to date");
    error.status = 400;
    throw error;
  }
  const master = await getMaster(company);
  const reports = await HubDailyReport.find({
    company_id: company,
    reportDate: { $gte: period.from, $lte: period.to },
    status: "approved",
  }).lean();
  const data = buildMatrix(reports, period.from, period.to, master.holidays);
  const compare = comparisonPeriod(period.from, period.to, String(query.compare || ""));
  if (compare) {
    const other = await HubDailyReport.find({
      company_id: company,
      reportDate: { $gte: compare.from, $lte: compare.to },
      status: "approved",
    }).lean();
    data.comparison = { ...compare, summary: buildMatrix(other, compare.from, compare.to, master.holidays).summary };
  }
  data.gasKg = {
    tank1: master.lpgTank1Kg ? round2((data.gasMonth.tank1 / 100) * num(master.lpgTank1Kg)) : null,
    tank2: master.lpgTank2Kg ? round2((data.gasMonth.tank2 / 100) * num(master.lpgTank2Kg)) : null,
  };
  const sandKg = num(data.summary.sandKg);
  const totalGas = data.gasKg.tank1 == null && data.gasKg.tank2 == null ? null : round2((data.gasKg.tank1 || 0) + (data.gasKg.tank2 || 0));
  data.gasPerTonne = totalGas != null && sandKg > 0 ? round2(totalGas / (sandKg / 1000)) : null;
  return data;
}

function changesBetween(before, after) {
  const fields = ["status", "remarks", "shifts", "gasOverrideReason", "inventory", "production", "dryers", "hours", "rejects", "receipts"];
  const changes = [];
  for (const field of fields) {
    const from = JSON.stringify(before?.[field] ?? "");
    const to = JSON.stringify(after?.[field] ?? "");
    if (from !== to) changes.push({ field, from: from.slice(0, 500), to: to.slice(0, 500) });
  }
  return changes;
}

async function sendWhatsApp(phones, text) {
  const token = process.env.WHATSAPP_TOKEN;
  const phoneId = process.env.WHATSAPP_PHONE_ID;
  const webhook = process.env.WHATSAPP_WEBHOOK_URL;
  if (token && phoneId) {
    for (const phone of phones) {
      const to = String(phone).replace(/[^\d]/g, "");
      const response = await fetch(`https://graph.facebook.com/v21.0/${phoneId}/messages`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ messaging_product: "whatsapp", to, type: "text", text: { body: text.slice(0, 4000) } }),
      });
      if (!response.ok) throw new Error(`WhatsApp returned ${response.status}`);
    }
    return true;
  }
  if (webhook) {
    const response = await fetch(webhook, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(process.env.WHATSAPP_WEBHOOK_TOKEN ? { Authorization: `Bearer ${process.env.WHATSAPP_WEBHOOK_TOKEN}` } : {}) },
      body: JSON.stringify({ phones, text }),
    });
    if (!response.ok) throw new Error(`WhatsApp webhook returned ${response.status}`);
    return true;
  }
  return false;
}

async function notifyApproved(report, master) {
  const derived = derive(report, null, master);
  const lines = (report.production || []).filter((line) => line.quantity && !line.sample);
  const bags = lines.filter((line) => line.unit === "SUR" || line.unit === "JUN").reduce((sum, line) => sum + num(line.quantity), 0);
  const text = [
    `Hub Plant ${report.reportDate} approved by ${report.approvedBy || "a manager"}.`,
    `Tile adhesive ${bags} bags.`,
    `Sand ${(report.dryers || []).reduce((sum, dryer) => sum + num(dryer.outputKg), 0)} kg.`,
    derived.gasKg == null ? `LPG tank 1 ${derived.tank1.percent}%, tank 2 ${derived.tank2.percent}%. Enter tank capacity in kilograms to convert this.` : `LPG ${derived.gasKg} kg. Gas per tonne of sand ${derived.perTonne == null ? "n/a" : derived.perTonne + " kg"}.`,
  ].join(" ");
  const notice = {
    at: new Date(),
    emails: master.notifyEmails || [],
    phones: master.notifyPhones || [],
    text,
    emailSent: false,
    whatsappSent: false,
    note: "",
  };
  const notes = [];
  if (!notice.emails.length && !notice.phones.length) {
    notice.note = "No email or WhatsApp list is set in Hub Plant masters.";
    return notice;
  }
  if (notice.emails.length) {
    let mailer = null;
    try { mailer = require("nodemailer"); } catch { mailer = null; }
    if (!mailer || !process.env.SMTP_HOST) notes.push("Email was not sent because SMTP is not configured on the server.");
    else {
      try {
        const transport = mailer.createTransport({
          host: process.env.SMTP_HOST,
          port: Number(process.env.SMTP_PORT || 587),
          secure: String(process.env.SMTP_PORT || "") === "465",
          auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS || "" } : undefined,
        });
        await transport.sendMail({
          from: process.env.SMTP_FROM || process.env.SMTP_USER,
          to: notice.emails.join(","),
          subject: `Hub Plant approved ${report.reportDate}`,
          text,
        });
        notice.emailSent = true;
      } catch (err) {
        notes.push(`Email failed: ${err.message}`);
      }
    }
  }
  if (notice.phones.length) {
    try {
      const sent = await sendWhatsApp(notice.phones, text);
      if (sent) notice.whatsappSent = true;
      else notes.push("WhatsApp was not sent. Set WHATSAPP_TOKEN and WHATSAPP_PHONE_ID, or WHATSAPP_WEBHOOK_URL, on the server.");
    } catch (err) {
      notes.push(`WhatsApp failed: ${err.message}`);
    }
  }
  notice.note = notes.join(" ");
  return notice;
}

function pdfEscape(value) {
  return String(value).replace(/[^\x20-\x7E]/g, "?").replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
}

function toPdf(title, lines) {
  const wrapped = [title, ""];
  for (const line of lines) {
    const text = String(line);
    for (let index = 0; index < Math.max(text.length, 1); index += 95) wrapped.push(text.slice(index, index + 95) || " ");
  }
  const pages = [];
  for (let index = 0; index < wrapped.length; index += 48) pages.push(wrapped.slice(index, index + 48));
  const fontId = 1;
  const pagesId = 2;
  const pageIds = pages.map((_, index) => 3 + index * 2);
  const contentIds = pages.map((_, index) => 4 + index * 2);
  const catalogId = 3 + pages.length * 2;
  const bodies = new Map();
  bodies.set(fontId, "<< /Type /Font /Subtype /Type1 /BaseFont /Courier >>");
  bodies.set(pagesId, `<< /Type /Pages /Count ${pages.length} /Kids [${pageIds.map((id) => `${id} 0 R`).join(" ")}] >>`);
  pages.forEach((page, index) => {
    const commands = ["BT", "/F1 9 Tf", "14 TL", "40 800 Td"];
    page.forEach((line, lineIndex) => {
      const op = `(${pdfEscape(line)}) Tj`;
      commands.push(lineIndex === 0 ? op : `T* ${op}`);
    });
    commands.push("ET");
    const stream = commands.join("\n");
    bodies.set(contentIds[index], `<< /Length ${Buffer.byteLength(stream)} >>\nstream\n${stream}\nendstream`);
    bodies.set(pageIds[index], `<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 595 842] /Contents ${contentIds[index]} 0 R /Resources << /Font << /F1 ${fontId} 0 R >> >> >>`);
  });
  bodies.set(catalogId, `<< /Type /Catalog /Pages ${pagesId} 0 R >>`);
  let output = "%PDF-1.4\n";
  const offsets = [0];
  for (let id = 1; id <= catalogId; id += 1) {
    offsets[id] = Buffer.byteLength(output);
    output += `${id} 0 obj\n${bodies.get(id)}\nendobj\n`;
  }
  const xref = Buffer.byteLength(output);
  output += `xref\n0 ${catalogId + 1}\n0000000000 65535 f \n`;
  for (let id = 1; id <= catalogId; id += 1) output += `${String(offsets[id]).padStart(10, "0")} 00000 n \n`;
  output += `trailer << /Size ${catalogId + 1} /Root ${catalogId} 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return Buffer.from(output);
}

function dailyPdfLines(report) {
  const lines = [
    "RESSICHEM HUB PLANT — DAILY PRODUCTION REPORT",
    "================================================",
    `Date: ${report.reportDate}     Site: ${report.site || "Hub Plant"} (${report.siteCode || "HUB"})     Status: ${String(report.status || "").toUpperCase()}`,
    `Shifts worked: ${(report.shifts || []).join(", ") || "-"}`,
    "",
    "A. INVENTORY / GAS",
    "------------------",
  ];
  const labels = {
    lpg1Start: "LPG Tank 1 start %", lpg1End: "LPG Tank 1 end %", lpg1Refill: "LPG Tank 1 refill %",
    lpg2Start: "LPG Tank 2 start %", lpg2End: "LPG Tank 2 end %", lpg2Refill: "LPG Tank 2 refill %",
    greyCementSilo4: "Grey cement Silo 4 (kg)", greyCementSilo5: "Grey cement Silo 5 (kg)", whiteCement: "White cement (kg)",
    whiteSandDumpers: "White silica dumpers", redSandDumpers: "Red silica dumpers",
    sievedSilo1: "Sieved silica Silo 1 (kg)", sievedSilo2: "Sieved silica Silo 2 (kg)", sievedSilo3: "Sieved silica Silo 3 (kg)",
    emptyBags: "Empty bags", hopperBatches: "Hopper batches",
  };
  for (const [key, label] of Object.entries(labels)) lines.push(`  ${label}: ${report.inventory?.[key] ?? ""}`);
  if (report.gasOverrideReason) lines.push(`  Gas opening override reason: ${report.gasOverrideReason}`);
  lines.push("", "B/D. PRODUCTION / PACKING");
  lines.push("  Unit | Product | Shade | Pack (kg) | Batches | Qty | (kg) | Sample");
  for (const line of report.production || []) {
    lines.push(`  ${line.unit} | ${line.productName} | ${line.shade || "-"} | ${line.packKg} | ${line.batches} | ${line.quantity} | ${lineKg(line)} | ${line.sample ? "Y" : ""}`);
  }
  lines.push("", "C. SAND DRYERS");
  for (const dryer of report.dryers || []) {
    const runs = (dryer.runs || []).map((run) => `${run.start}-${run.stop}`).join(", ") || "-";
    const throughput = dryer.runningHours > 0 ? round2(dryer.outputKg / dryer.runningHours) : 0;
    lines.push(`  ${dryer.code} ${dryer.status} runs ${runs} net ${dryer.runningHours}h downtime ${dryer.downtimeMinutes}m (${dryer.downtimeReason || "-"}) material ${dryer.material || "-"} output ${dryer.outputKg}kg (${throughput} kg/h)`);
  }
  lines.push("", "E. WORKING HOURS / MAN-HOURS");
  for (const row of report.hours || []) {
    lines.push(`  ${row.unit}: planned ${row.plannedHours}h actual ${row.actualHours}h stop ${row.stoppageHours}h (${row.stoppageReason || "-"}) crew ${row.operators}/${row.helpers}/${row.supervisors} OT ${row.overtimeHours} man-h ${row.manHours}`);
  }
  lines.push("", "F. REJECTS");
  for (const row of report.rejects || []) {
    lines.push(`  ${row.unit} ${row.productName}: weight ${row.weightProblem} broken ${row.brokenBags} bag ${row.bagProblem} other ${row.otherQty} ${row.otherReason || ""}`);
  }
  lines.push("", "G. REMARKS");
  lines.push(`  ${report.remarks || "-"}`);
  lines.push("", "------------------------------------------------");
  lines.push(`Prepared by: ${report.preparedBy || "____________________"}     Signature: ____________________`);
  lines.push(`Approved by: ${report.approvedBy || "____________________"}     Signature: ____________________`);
  if (report.approvedAt) lines.push(`Approved at: ${new Date(report.approvedAt).toISOString().slice(0, 16).replace("T", " ")}`);
  if (report.correctionReason) lines.push(`Correction reason: ${report.correctionReason}`);
  return lines;
}

function attachmentDir(company, reportDate) {
  return path.join(__dirname, "../uploads/hub", String(company).replace(/[^\w.-]/g, "_"), reportDate);
}

async function dashboard(company, date) {
  const day = dayKey(date) || new Date().toISOString().slice(0, 10);
  const yesterday = addDays(day, -1);
  const from = addDays(day, -29);
  const master = await getMaster(company);
  const rows = await HubDailyReport.find({ company_id: company, reportDate: { $gte: from, $lte: day }, status: "approved" }).lean();
  const today = rows.find((row) => row.reportDate === day);
  const prior = rows.find((row) => row.reportDate === yesterday);
  const measure = (report) => {
    if (!report) return { bags: 0, kg: 0, dryerHours: 0, gas: 0, manHours: 0, rejects: 0 };
    let bags = 0;
    let kg = 0;
    for (const line of report.production || []) {
      if (line.sample) continue;
      if (line.unit === "SUR" || line.unit === "JUN") bags += num(line.quantity);
      kg += lineKg(line);
    }
    let dryerHours = 0;
    for (const dryer of report.dryers || []) {
      dryerHours += num(dryer.runningHours);
      kg += num(dryer.outputKg);
    }
    const gas = (num(report.inventory?.lpg1Start) - num(report.inventory?.lpg1End) + num(report.inventory?.lpg1Refill))
      + (num(report.inventory?.lpg2Start) - num(report.inventory?.lpg2End) + num(report.inventory?.lpg2Refill));
    const manHours = (report.hours || []).reduce((sum, row) => sum + num(row.manHours), 0);
    const rejects = (report.rejects || []).reduce((sum, row) => sum + num(row.weightProblem) + num(row.brokenBags) + num(row.bagProblem) + num(row.otherQty), 0);
    return { bags, kg: round2(kg), dryerHours: round2(dryerHours), gas: round2(gas), manHours: round2(manHours), rejects };
  };
  const history = rows.map(measure);
  const average = history.length ? {
    bags: round2(history.reduce((sum, row) => sum + row.bags, 0) / history.length),
    kg: round2(history.reduce((sum, row) => sum + row.kg, 0) / history.length),
    dryerHours: round2(history.reduce((sum, row) => sum + row.dryerHours, 0) / history.length),
    gas: round2(history.reduce((sum, row) => sum + row.gas, 0) / history.length),
    manHours: round2(history.reduce((sum, row) => sum + row.manHours, 0) / history.length),
    rejects: round2(history.reduce((sum, row) => sum + row.rejects, 0) / history.length),
  } : { bags: 0, kg: 0, dryerHours: 0, gas: 0, manHours: 0, rejects: 0 };
  const latest = await HubDailyReport.findOne({ company_id: company, reportDate: { $lte: day } }).sort({ reportDate: -1 }).lean();
  const lowStock = [];
  for (const key of STOCK_KEYS.concat(["lpg1End", "lpg2End"])) {
    const limit = master.lowStock?.[key];
    const level = num(latest?.inventory?.[key]);
    if (limit != null && limit !== "" && latest && level <= num(limit)) lowStock.push({ key, level, limit: num(limit) });
  }
  const month = day.slice(0, 7);
  const lastDay = new Date(Date.UTC(Number(day.slice(0, 4)), Number(day.slice(5, 7)), 0)).getUTCDate();
  const filed = await HubDailyReport.find({
    company_id: company,
    reportDate: { $gte: `${month}-01`, $lte: `${month}-${String(lastDay).padStart(2, "0")}` },
    status: { $ne: "draft" },
  }).select("reportDate").lean();
  const filedSet = new Set(filed.map((row) => row.reportDate));
  const missingDates = [];
  for (let index = 1; index <= lastDay; index += 1) {
    const iso = `${month}-${String(index).padStart(2, "0")}`;
    if (iso > day) break;
    if (weekday(iso) === 0 || (master.holidays || []).includes(iso)) continue;
    if (!filedSet.has(iso)) missingDates.push(iso);
  }
  return { date: day, today: measure(today), yesterday: measure(prior), average, inventory: latest?.inventory || {}, inventoryDate: latest?.reportDate || "", lowStock, missingDates, gas: today ? derive(today, prior, master) : null };
}

async function writeHubBackup() {
  const dir = path.join(__dirname, "../backups/hub");
  fs.mkdirSync(dir, { recursive: true });
  const reports = await HubDailyReport.find({}).lean();
  const masters = await HubMaster.find({}).select("-__v").lean();
  const stamp = new Date().toISOString().slice(0, 10);
  fs.writeFileSync(path.join(dir, `hub-${stamp}.json`), JSON.stringify({ reports, masters }));
  const XLSX = require("xlsx");
  const sheet = XLSX.utils.json_to_sheet(reports.map((row) => ({
    date: row.reportDate,
    status: row.status,
    company: row.company_id,
    lines: (row.production || []).length,
    preparedBy: row.preparedBy || "",
    approvedBy: row.approvedBy || "",
  })));
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, sheet, "Hub");
  XLSX.writeFile(book, path.join(dir, `hub-${stamp}.xlsx`));
}

function initializeHubBackup() {
  const hours = Number(process.env.HUB_BACKUP_INTERVAL_HOURS || 24);
  const run = () => writeHubBackup().catch((err) => console.error("Hub backup failed:", err.message));
  setTimeout(run, 15000);
  setInterval(run, Math.max(1, hours) * 60 * 60 * 1000);
}

module.exports = {
  GROUPS,
  catalog,
  num,
  dayKey,
  actorName,
  accessFor,
  getMaster,
  cleanMaster,
  publicCatalog,
  cleanReport,
  validate,
  previousReport,
  averagesFor,
  matrixFor,
  buildMatrix,
  changesBetween,
  notifyApproved,
  toPdf,
  dailyPdfLines,
  lineKg,
  attachmentDir,
  dashboard,
  derive,
  matchProduct,
  initializeHubBackup,
  HubDailyReport,
  HubReportAudit,
};
