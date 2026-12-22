const fs = require("fs");
const path = require("path");
const XLSX = require("xlsx");
const svc = require("../services/hubPlantService");
const { parseWorkbook } = require("../services/hubPlantImport");

function companyId(req) {
  return req.headers["x-company-id"] || req.user?.company_id || "RESSICHEM";
}

function deny(res) {
  res.status(403).json({ success: false, message: "You cannot do that on Hub Plant" });
  return null;
}

function guard(req, res, ability) {
  const access = svc.accessFor(req.user);
  if (!access.canView) return deny(res);
  if (ability && !access[ability]) return deny(res);
  return access;
}

exports.catalog = async (req, res) => {
  try {
    const access = guard(req, res);
    if (!access) return;
    const master = await svc.getMaster(companyId(req));
    res.json({ success: true, data: { ...svc.publicCatalog(master), access } });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

exports.masters = async (req, res) => {
  try {
    const access = guard(req, res, "canMasters");
    if (!access) return;
    const master = await svc.getMaster(companyId(req));
    res.json({ success: true, data: master });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

exports.saveMasters = async (req, res) => {
  try {
    const access = guard(req, res, "canMasters");
    if (!access) return;
    const cleaned = svc.cleanMaster(req.body || {});
    if (!cleaned.products.length) return res.status(400).json({ success: false, message: "Keep at least one product" });
    const master = await svc.getMaster(companyId(req));
    Object.assign(master, cleaned);
    await master.save();
    await svc.HubReportAudit.create({
      company_id: companyId(req),
      actor: svc.actorName(req.user),
      action: "masters",
      changes: [{ field: "masters", from: "", to: `${cleaned.products.length} products` }],
    });
    res.json({ success: true, data: master });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

exports.getByDate = async (req, res) => {
  try {
    const access = guard(req, res);
    if (!access) return;
    const reportDate = svc.dayKey(req.query.date);
    if (!reportDate) return res.status(400).json({ success: false, message: "date is required (YYYY-MM-DD)" });
    const company = companyId(req);
    const row = await svc.HubDailyReport.findOne({ company_id: company, reportDate }).lean();
    const previous = await svc.previousReport(company, reportDate);
    const suggested = {
      lpg1Start: previous?.inventory?.lpg1End ?? "",
      lpg2Start: previous?.inventory?.lpg2End ?? "",
      fromDate: previous?.reportDate || "",
    };
    const master = await svc.getMaster(company);
    const derived = row ? svc.derive(row, previous, master) : null;
    res.json({ success: true, data: row, suggested, previousInventory: previous?.inventory || null, derived, access });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

exports.save = async (req, res) => {
  try {
    const reportDate = svc.dayKey(req.body?.reportDate);
    if (!reportDate) return res.status(400).json({ success: false, message: "Report date is required" });
    const action = String(req.body?.action || "save");
    const access = guard(req, res, action === "approve" || action === "return" ? "canApprove" : "canEdit");
    if (!access) return;
    const company = companyId(req);
    const existing = await svc.HubDailyReport.findOne({ company_id: company, reportDate }).lean();
    if (existing?.status === "approved" && !access.canApprove) {
      return res.status(400).json({ success: false, message: "An approved report can only be changed by a production manager" });
    }
    if (existing?.status === "approved" && !String(req.body?.correctionReason || "").trim()) {
      return res.status(400).json({ success: false, message: "An approved report is locked. Enter a correction reason to change it." });
    }
    if (action === "approve" && existing?.status !== "submitted" && existing?.status !== "approved") {
      return res.status(400).json({ success: false, message: "Submit the report before it is approved" });
    }
    const master = await svc.getMaster(company);
    const cleaned = svc.cleanReport(req.body || {});
    const previous = await svc.previousReport(company, reportDate);
    const averages = await svc.averagesFor(company, reportDate);
    const check = svc.validate(cleaned, master, { previous, averages });
    if (check.errors.length) return res.status(400).json({ success: false, message: check.errors[0], errors: check.errors, warnings: check.warnings });
    let status = existing?.status || "draft";
    if (action === "submit") status = "submitted";
    if (action === "approve") status = "approved";
    if (action === "return") status = "draft";
    const siteMatch = (master.sites || []).find((row) => row.code === cleaned.siteCode || row.name === cleaned.site);
    const update = {
      ...cleaned,
      site: siteMatch?.name || cleaned.site || "Hub Plant",
      siteCode: siteMatch?.code || cleaned.siteCode || "HUB",
      status,
      preparedBy: existing?.preparedBy || svc.actorName(req.user),
      correctionReason: String(req.body?.correctionReason || existing?.correctionReason || ""),
      source: existing?.source || "entry",
      reviewFlags: existing?.reviewFlags || [],
      attachments: existing?.attachments || [],
    };
    if (status === "approved") {
      update.approvedBy = svc.actorName(req.user);
      update.approvedAt = new Date();
    }
    const row = await svc.HubDailyReport.findOneAndUpdate(
      { company_id: company, reportDate },
      { $set: update, $setOnInsert: { company_id: company, reportDate } },
      { upsert: true, new: true }
    );
    const changes = svc.changesBetween(existing, row.toObject());
    let notice = null;
    if (action === "approve" && existing?.status !== "approved") notice = await svc.notifyApproved(row, master);
    await svc.HubReportAudit.create({
      company_id: company,
      reportDate,
      actor: svc.actorName(req.user),
      action,
      correctionReason: update.correctionReason,
      changes,
      notice,
    });
    res.json({ success: true, data: row, warnings: check.warnings, notice, derived: svc.derive(row.toObject(), previous, master) });
  } catch (err) {
    res.status(err.status || 500).json({ success: false, message: err.message });
  }
};

exports.monthly = async (req, res) => {
  try {
    const access = guard(req, res);
    if (!access) return;
    const data = await svc.matrixFor(companyId(req), req.query);
    res.json({ success: true, data });
  } catch (err) {
    res.status(err.status || 500).json({ success: false, message: err.message });
  }
};

exports.dashboard = async (req, res) => {
  try {
    const access = guard(req, res);
    if (!access) return;
    const data = await svc.dashboard(companyId(req), req.query.date);
    res.json({ success: true, data });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

exports.audit = async (req, res) => {
  try {
    const access = guard(req, res);
    if (!access) return;
    const query = { company_id: companyId(req) };
    const reportDate = svc.dayKey(req.query.date);
    if (reportDate) query.reportDate = reportDate;
    const rows = await svc.HubReportAudit.find(query).sort({ createdAt: -1 }).limit(50).lean();
    res.json({ success: true, data: rows });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

function excelSerial(iso) {
  const [y, m, d] = String(iso).split("-").map(Number);
  const utc = Date.UTC(y, m - 1, d);
  return Math.round(utc / 86400000) + 25569;
}

function sendTable(res, data, format) {
  // Same header shape as Monthly report.xlsx: Sr No | Dated | plant groups | products | shades | pack sizes
  const groups = ["Sr No", "Dated"];
  const names = ["", ""];
  const shades = ["", ""];
  const packs = ["", "Packing (KG)"];
  let lastUnit = "";
  for (const col of data.columns) {
    const group = svc.GROUPS[col.unit] || col.unit;
    groups.push(col.unit !== lastUnit ? group : "");
    lastUnit = col.unit;
    names.push(col.productName || "");
    shades.push(col.shade || "");
    packs.push(col.packKg || 1);
  }
  const dates = [];
  let cursor = data.from;
  while (cursor <= data.to) {
    dates.push(cursor);
    const next = new Date(`${cursor}T00:00:00Z`);
    next.setUTCDate(next.getUTCDate() + 1);
    cursor = next.toISOString().slice(0, 10);
  }
  const body = dates.map((date, index) => [
    index + 1,
    excelSerial(date),
    ...data.columns.map((col) => data.days[date]?.[col.key] || 0),
  ]);
  const totals = ["", "Total", ...data.columns.map((col) => data.totals[col.key]?.qty || 0)];
  const kilos = ["", "Total (kg)", ...data.columns.map((col) => data.totals[col.key]?.kg || 0)];
  const summary = [
    [],
    ["SUMMARY"],
    ["DM-1 PLANT", data.summary.suriaBags || 0, "bags", data.summary.suriaKg || 0, "(kg)"],
    ["JUNEJO PLANT", data.summary.junejoBags || 0, "bags", data.summary.junejoKg || 0, "(kg)"],
    ["TILE ADHESIVE TOTAL", data.summary.tileBags || 0, "bags", data.summary.tileKg || 0, "(kg)"],
    ["TILE GROUT PACKING", data.summary.tgpKg || 0, "(kg)"],
    ["M TEC PLANT", data.summary.mtcKg || 0, "(kg)"],
    ["SAND DRY & SIEVING", data.summary.sandKg || 0, "kg"],
    [],
    ["Production days", data.productionDays || 0, "of", data.calendarDays || 0],
    ["Reject bags", data.rejects?.bags || 0, "%", data.rejects?.rate || 0],
    ["LPG tank 1 %", data.gasMonth?.tank1 || 0, "tank 2 %", data.gasMonth?.tank2 || 0],
  ];
  if (data.gasKg) summary.push(["LPG tank 1 (kg)", data.gasKg.tank1, "tank 2 (kg)", data.gasKg.tank2], ["Gas per tonne sand kg", data.gasPerTonne]);
  for (const row of data.sandByDryer || []) summary.push([row.code, row.kg, "kg", row.hours, "h", row.throughput, "kg/h"]);
  for (const row of data.sandByMaterial || []) summary.push([row.material, row.kg, "kg"]);
  const sheetRows = [groups, names, shades, packs, ...body, totals, kilos, ...summary];
  const book = XLSX.utils.book_new();
  const sheet = XLSX.utils.aoa_to_sheet(sheetRows);
  // Mark Dated column as Excel dates for the data rows.
  for (let r = 0; r < dates.length; r += 1) {
    const cell = sheet[XLSX.utils.encode_cell({ r: r + 4, c: 1 })];
    if (cell) cell.t = "n";
    if (cell) cell.z = "dd-mm-yyyy";
  }
  XLSX.utils.book_append_sheet(book, sheet, "Monthly");
  const productRows = [["Unit", "Product", "Qty", "(kg)"], ...(data.rollups?.byProduct || []).map((row) => [row.unit, row.productName, row.qty, row.kg])];
  const shadeRows = [["Unit", "Product", "Shade", "Qty", "(kg)"], ...(data.rollups?.byShade || []).map((row) => [row.unit, row.productName, row.shade, row.qty, row.kg])];
  const packRows = [["Unit", "Product", "Shade", "Pack (kg)", "Qty", "(kg)"], ...(data.rollups?.byPack || []).map((row) => [row.unit, row.productName, row.shade, row.packKg, row.qty, row.kg])];
  XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet(productRows), "By Product");
  XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet(shadeRows), "By Shade");
  XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet(packRows), "By Pack");
  if (format === "csv") {
    const csv = XLSX.utils.sheet_to_csv(book.Sheets.Monthly);
    res.setHeader("Content-Type", "text/csv");
    res.setHeader("Content-Disposition", `attachment; filename=hub-${data.from}-to-${data.to}.csv`);
    return res.send(csv);
  }
  const buffer = XLSX.write(book, { type: "buffer", bookType: "xlsx" });
  res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
  res.setHeader("Content-Disposition", `attachment; filename=hub-${data.from}-to-${data.to}.xlsx`);
  return res.send(buffer);
}

exports.exportMonthly = async (req, res) => {
  try {
    const access = guard(req, res);
    if (!access) return;
    const data = await svc.matrixFor(companyId(req), req.query);
    sendTable(res, data, req.query.format === "csv" ? "csv" : "xlsx");
  } catch (err) {
    res.status(err.status || 500).json({ success: false, message: err.message });
  }
};

exports.exportPdf = async (req, res) => {
  try {
    const access = guard(req, res);
    if (!access) return;
    const data = await svc.matrixFor(companyId(req), req.query);
    const lines = [
      `${data.from} to ${data.to}`,
      `Suria ${data.summary.suriaBags} bags / ${data.summary.suriaKg} (kg)`,
      `Junejo ${data.summary.junejoBags} bags / ${data.summary.junejoKg} (kg)`,
      `Tile adhesive ${data.summary.tileBags} bags / ${data.summary.tileKg} (kg)`,
      `Tile grout packing ${data.summary.tgpKg} (kg)`,
      `M-Tec ${data.summary.mtcKg} (kg)`,
      `Sand ${data.summary.sandKg} kg`,
      `Production days ${data.productionDays} of ${data.calendarDays}`,
      `Rejects ${data.rejects.bags} bags (${data.rejects.rate}%)`,
      `LPG used ${data.gasMonth.tank1}% tank 1, ${data.gasMonth.tank2}% tank 2`,
      "",
      ...data.sandByDryer.map((row) => `${row.code}: ${row.kg} kg, ${row.hours} h, ${row.throughput} kg/h`),
      ...data.sandByMaterial.map((row) => `${row.material}: ${row.kg} kg`),
      ...data.units.map((row) => `${row.unit}: utilisation ${row.utilisation}%, ${row.perManHour} per man-hour`),
    ];
    const buffer = svc.toPdf("Hub Plant monthly report", lines);
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `attachment; filename=hub-${data.from}-to-${data.to}.pdf`);
    res.send(buffer);
  } catch (err) {
    res.status(err.status || 500).json({ success: false, message: err.message });
  }
};

exports.exportDailyPdf = async (req, res) => {
  try {
    const access = guard(req, res);
    if (!access) return;
    const reportDate = svc.dayKey(req.query.date);
    const row = await svc.HubDailyReport.findOne({ company_id: companyId(req), reportDate }).lean();
    if (!row) return res.status(404).json({ success: false, message: "No report for that date" });
    const buffer = svc.toPdf(`Hub Plant daily report ${reportDate}`, svc.dailyPdfLines(row));
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `attachment; filename=hub-daily-${reportDate}.pdf`);
    res.send(buffer);
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

exports.importWorkbook = async (req, res) => {
  try {
    const access = guard(req, res, "canImport");
    if (!access) return;
    if (!req.file) return res.status(400).json({ success: false, message: "Choose the monthly workbook" });
    const company = companyId(req);
    const master = await svc.getMaster(company);
    const parsed = parseWorkbook(req.file.buffer, master.importMap || {});
    let created = 0;
    let skipped = 0;
    for (const day of parsed.days) {
      for (const line of day.production) {
        const match = svc.matchProduct(line.productName, master.products);
        if (match) {
          line.productCode = match.code;
          if (!line.shade && match.shades?.length === 1) line.shade = match.shades[0];
          if (!line.packKg) line.packKg = match.packKg;
        } else day.reviewFlags.push(`${line.productName} was not on the product master and was kept for review`);
      }
      const existing = await svc.HubDailyReport.findOne({ company_id: company, reportDate: day.reportDate }).lean();
      if (existing && existing.source !== "import") {
        skipped += 1;
        parsed.flags.push(`${day.reportDate} already has a typed report and was left unchanged`);
        continue;
      }
      await svc.HubDailyReport.findOneAndUpdate(
        { company_id: company, reportDate: day.reportDate },
        {
          $set: {
            site: "Hub Plant",
            status: "draft",
            source: "import",
            production: day.production,
            dryers: day.dryers,
            reviewFlags: [...new Set(day.reviewFlags)].slice(0, 40),
            preparedBy: svc.actorName(req.user),
          },
          $setOnInsert: { company_id: company, reportDate: day.reportDate, inventory: {}, hours: [], rejects: [] },
        },
        { upsert: true }
      );
      created += 1;
    }
    await svc.HubReportAudit.create({
      company_id: company,
      actor: svc.actorName(req.user),
      action: "import",
      changes: [{ field: "workbook", from: "", to: `${created} draft days, ${skipped} skipped` }],
    });
    res.json({ success: true, created, skipped, flags: parsed.flags.slice(0, 80), days: parsed.days.length });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

exports.addAttachment = async (req, res) => {
  try {
    const access = guard(req, res, "canEdit");
    if (!access) return;
    const reportDate = svc.dayKey(req.body?.reportDate);
    if (!reportDate || !req.file) return res.status(400).json({ success: false, message: "Date and file are required" });
    const company = companyId(req);
    const existing = await svc.HubDailyReport.findOne({ company_id: company, reportDate });
    if (existing?.status === "approved" && !access.canApprove) {
      return res.status(400).json({ success: false, message: "An approved report is locked" });
    }
    const dir = svc.attachmentDir(company, reportDate);
    fs.mkdirSync(dir, { recursive: true });
    const safe = `${Date.now()}-${path.basename(req.file.originalname).replace(/[^\w.\- ]/g, "")}`;
    fs.writeFileSync(path.join(dir, safe), req.file.buffer);
    const attachment = { filename: safe, originalName: req.file.originalname, mime: req.file.mimetype, uploadedBy: svc.actorName(req.user), uploadedAt: new Date() };
    const row = await svc.HubDailyReport.findOneAndUpdate(
      { company_id: company, reportDate },
      { $push: { attachments: attachment }, $setOnInsert: { company_id: company, reportDate, site: "Hub Plant", status: "draft" } },
      { upsert: true, new: true }
    );
    res.json({ success: true, data: row });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

exports.getAttachment = async (req, res) => {
  try {
    const access = guard(req, res);
    if (!access) return;
    const reportDate = svc.dayKey(req.params.date);
    const filename = path.basename(req.params.file || "");
    const file = path.join(svc.attachmentDir(companyId(req), reportDate), filename);
    if (!reportDate || !fs.existsSync(file)) return res.status(404).json({ success: false, message: "File not found" });
    res.sendFile(file);
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};
