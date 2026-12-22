const XLSX = require("xlsx");

function unitFromGroup(text) {
  const group = String(text || "").toUpperCase();
  if (group.includes("SAND")) return "SDS";
  if (group.includes("PACK")) return "TGP";
  if (group.includes("JUNEJO")) return "JUN";
  if (group.includes("SURIA") || group.includes("SURYA")) return "SUR";
  if (group.includes("M TEC") || group.includes("M-TEC") || group.includes("MTEC")) return "MTC";
  return "";
}

function inRange(iso) {
  return iso >= "2024-01-01" && iso <= "2027-12-31";
}

function excelDate(value) {
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    const shifted = new Date(value.getTime() + 12 * 60 * 60 * 1000);
    const iso = shifted.toISOString().slice(0, 10);
    return inRange(iso) ? iso : "";
  }
  if (typeof value === "number" && value > 20000 && value < 80000) {
    const date = new Date(Math.round((value - 25569) * 86400 * 1000));
    const iso = date.toISOString().slice(0, 10);
    return inRange(iso) ? iso : "";
  }
  const text = String(value || "").trim();
  const match = text.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})$/);
  if (!match) return "";
  let year = Number(match[3]);
  if (year < 100) year += 2000;
  const day = Number(match[1]);
  const month = Number(match[2]);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return "";
  const iso = date.toISOString().slice(0, 10);
  return inRange(iso) ? iso : "";
}

function sheetMonth(name) {
  const months = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
  const lower = String(name || "").toLowerCase();
  const hit = months.findIndex((month) => lower.includes(month));
  if (hit < 0) return "";
  const full = lower.match(/20\d{2}/);
  const short = lower.match(/(\d{2})\s*$/);
  const year = full ? full[0] : short ? `20${short[1]}` : "";
  if (!year) return "";
  return `${year}-${String(hit + 1).padStart(2, "0")}`;
}

function parseQty(value) {
  if (value == null || value === "") return null;
  if (typeof value === "number") {
    if (!Number.isFinite(value) || Math.abs(value) > 1e9) return { error: "number out of range" };
    return { qty: value };
  }
  const text = String(value).trim();
  if (!text || text === "-") return null;
  const match = text.match(/^(-?\d+(?:\.\d+)?)/);
  if (!match) return { error: "not a number" };
  return { qty: Number(match[1]), flagged: /[a-zA-Z]/.test(text) ? `unit typed in the cell (${text})` : "" };
}

function dryerFor(label) {
  const text = String(label || "").toLowerCase();
  if (text.includes("suria") || text.includes("surya")) return "SD-SUR";
  if (text.includes("khaleel") || text.includes("khalil")) return "SD-KHL";
  if (text.includes("junejo") && (text.includes("2") || text.includes("marble") || text.includes("6p") || text.includes("6 p"))) return "SD-JN2";
  if (text.includes("junejo")) return "SD-JN1";
  return "";
}

function applyImportMap(name, importMap) {
  const text = String(name || "").trim();
  if (!text) return text;
  if (importMap && importMap[text]) return String(importMap[text]);
  const upper = text.toUpperCase();
  for (const [from, to] of Object.entries(importMap || {})) {
    if (String(from).toUpperCase() === upper) return String(to);
  }
  return text;
}

function parseWorkbook(buffer, importMap = {}) {
  const book = XLSX.read(buffer, { type: "buffer", cellDates: false });
  const flags = [];
  const byDate = new Map();
  for (const sheetName of book.SheetNames) {
    const rows = XLSX.utils.sheet_to_json(book.Sheets[sheetName], { header: 1, raw: true, defval: "" });
    const expectedMonth = sheetMonth(sheetName);
    let groupIndex = rows.findIndex((row) => (row || []).some((cell) => /SURIA|JUNEJO|SAND|M\s*TEC|PACK/i.test(String(cell || ""))));
    if (groupIndex < 0) {
      flags.push(`${sheetName}: no plant header row, skipped`);
      continue;
    }
    let dataIndex = rows.findIndex((row, index) => index > groupIndex && (excelDate(row?.[1]) || (Number(row?.[0]) >= 1 && Number(row?.[0]) <= 31 && excelDate(row?.[1]))));
    if (dataIndex < 0) dataIndex = groupIndex + 4;
    const nameRow = rows[groupIndex + 1] || [];
    const detailRow = rows[groupIndex + 2] || [];
    const packRow = rows[groupIndex + 3] || [];
    const groupRow = rows[groupIndex] || [];
    let group = "";
    const columns = [];
    const width = Math.max(groupRow.length, nameRow.length, detailRow.length, packRow.length);
    for (let col = 2; col < width; col += 1) {
      if (String(groupRow[col] || "").trim()) group = String(groupRow[col]).trim();
      const unit = unitFromGroup(group);
      const primary = applyImportMap(String(nameRow[col] || "").trim(), importMap);
      const detail = String(detailRow[col] || "").trim();
      const productName = primary || applyImportMap(detail, importMap);
      const shade = primary && detail && !/^(bulk|\d+(\.\d+)?)$/i.test(detail) ? detail : "";
      if (!unit || !productName || /^total/i.test(productName)) continue;
      if (/^TA\s*-?\s*21[1-7]$/i.test(productName)) {
        flags.push(`${sheetName}: ${productName} looks like the repeated template row and was not imported`);
        continue;
      }
      const packText = String(packRow[col] || "").trim();
      const packKg = /^bulk$/i.test(packText) ? 1 : Number(packText) || (unit === "SUR" || unit === "JUN" ? 20 : 1);
      columns.push({ col, unit, productName, shade, packKg });
    }
    for (let index = dataIndex; index < rows.length; index += 1) {
      const row = rows[index] || [];
      const reportDate = excelDate(row[1]);
      if (!reportDate) {
        const raw = String(row[1] || "").trim();
        if (/^\d/.test(raw)) flags.push(`${sheetName} row ${index + 1}: date "${raw}" could not be read`);
        continue;
      }
      if (expectedMonth && !reportDate.startsWith(expectedMonth)) {
        flags.push(`${sheetName}: ${reportDate} is outside ${expectedMonth} and was not imported`);
        continue;
      }
      if (!byDate.has(reportDate)) {
        byDate.set(reportDate, { reportDate, production: [], dryers: [], reviewFlags: [`Imported from ${sheetName}`], source: "import" });
      }
      const day = byDate.get(reportDate);
      for (const column of columns) {
        const parsed = parseQty(row[column.col]);
        if (!parsed || parsed.error) {
          if (parsed?.error) day.reviewFlags.push(`${column.productName}: ${parsed.error}`);
          continue;
        }
        if (!parsed.qty) continue;
        if (parsed.flagged) day.reviewFlags.push(`${column.productName}: ${parsed.flagged}`);
        if (column.unit === "SDS") {
          const code = dryerFor(`${column.productName} ${column.shade}`) || "SD-SUR";
          if (!dryerFor(`${column.productName} ${column.shade}`) && !day.reviewFlags.some((flag) => flag.includes("dryer was guessed"))) {
            day.reviewFlags.push(`${column.productName}: dryer was guessed as Surya`);
          }
          const existing = day.dryers.find((dryer) => dryer.code === code && dryer.material === column.productName);
          if (existing) existing.outputKg += parsed.qty;
          else day.dryers.push({ code, status: "Running", runs: [], runningHours: 0, downtimeMinutes: 0, downtimeReason: "", material: column.productName, outputKg: parsed.qty });
          if (!day.reviewFlags.includes("Running hours are not in the monthly sheet")) day.reviewFlags.push("Running hours are not in the monthly sheet");
        } else {
          day.production.push({
            unit: column.unit,
            productCode: "",
            productName: column.productName,
            shade: column.shade,
            packKg: column.packKg,
            batches: 0,
            quantity: parsed.qty,
            sample: /sample/i.test(column.productName),
            remarks: "Imported from the monthly workbook",
          });
        }
      }
    }
  }
  return { days: [...byDate.values()], flags };
}

module.exports = { parseWorkbook };
