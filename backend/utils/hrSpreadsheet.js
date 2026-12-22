const XLSX = require("xlsx");

const KINDS = {
  employees: [
    "Emp #",
    "Employee Name",
    "Father Name",
    "Designation",
    "Department",
    "Employee CNIC",
    "Date of Birth",
    "CNIC Expiry Date",
    "License Expiry Date",
    "Residential Address",
    "New Residential Address (In case of Change)",
    "Personal Contact Number",
    "Personal Contact Number (In case of Change)",
    "Company Contact Number",
    "Emergency Contact Person",
    "Emergency Contact Number",
    "Appointment Date",
    "Active",
    "Employee Status",
    "Marital Status",
    "Immediate Family Members Details",
    "Immediate Family Members Details (In case of new family member)",
    "Remarks",
    "Site",
    "Password",
  ],
  policies: ["Title", "Policy"],
  attendance: ["Employee ID", "Date", "Check In", "Check Out"],
  leave: ["Employee ID", "Type", "From", "To", "Reason", "Status"],
};

function normalizeKey(key) {
  return String(key || "")
    .trim()
    .toLowerCase()
    .replace(/[^\w]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

function cellValue(value) {
  if (value == null) return "";
  if (value instanceof Date && !Number.isNaN(value.getTime())) return value.toISOString().slice(0, 10);
  return String(value).trim();
}

const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };

function expandYear(value) {
  const text = String(value);
  const year = Number(text);
  if (text.length === 4) return year;
  return year >= 40 ? 1900 + year : 2000 + year;
}

function ymd(year, month, day) {
  if (!year || month < 1 || month > 12 || day < 1 || day > 31) return "";
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function parseDate(value) {
  const text = cellValue(value).replace(/(\d+)(st|nd|rd|th)/gi, "$1").replace(/\s+/g, " ").trim();
  if (!text || text === "-" || /^n\/?a$/i.test(text)) return "";
  const iso = text.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  const dayMonth = text.match(/^(\d{1,2})[\s/-]+([A-Za-z]{3,9})[\s/-]+(\d{2,4})$/);
  if (dayMonth) return ymd(expandYear(dayMonth[3]), MONTHS[dayMonth[2].slice(0, 3).toLowerCase()] || 0, Number(dayMonth[1]));
  const monthDay = text.match(/^([A-Za-z]{3,9})\s+(\d{1,2}),?\s+(\d{4})$/);
  if (monthDay) return ymd(Number(monthDay[3]), MONTHS[monthDay[1].slice(0, 3).toLowerCase()] || 0, Number(monthDay[2]));
  const numeric = text.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})$/);
  if (!numeric) return "";
  const first = Number(numeric[1]);
  const second = Number(numeric[2]);
  const year = expandYear(numeric[3]);
  if (first > 12) return ymd(year, second, first);
  if (second > 12) return ymd(year, first, second);
  if (numeric[3].length === 4) return ymd(year, second, first);
  return ymd(year, first, second);
}

function parseEmployeeWorkbook(buffer) {
  const book = XLSX.read(buffer, { type: "buffer", cellDates: false });
  const parsed = [];
  for (const name of book.SheetNames) {
    const grid = XLSX.utils.sheet_to_json(book.Sheets[name], { header: 1, defval: "", raw: false });
    let headerIndex = -1;
    let headers = [];
    for (let index = 0; index < Math.min(grid.length, 20); index += 1) {
      const keys = (grid[index] || []).map((cell) => normalizeKey(cell));
      if (keys.includes("emp") || keys.includes("employee_name")) {
        headerIndex = index;
        headers = keys;
        break;
      }
    }
    if (headerIndex < 0) continue;
    for (let index = headerIndex + 1; index < grid.length; index += 1) {
      const source = grid[index] || [];
      if (!source.some((cell) => String(cell || "").trim())) continue;
      const row = { _sheet: name, _row: index + 1, _inactiveSheet: /non\s*active/i.test(name) };
      headers.forEach((key, column) => {
        if (!key) return;
        const value = cellValue(source[column]);
        if (value && !row[key]) row[key] = value;
      });
      parsed.push(row);
    }
  }
  return parsed;
}

function writeBook(sheet, format) {
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, sheet, "HR");
  return XLSX.write(book, { type: "buffer", bookType: format === "csv" ? "csv" : "xlsx" });
}

function templateBuffer(kind, format) {
  return writeBook(XLSX.utils.aoa_to_sheet([KINDS[kind]]), format);
}

function rowsBuffer(columns, rows, format) {
  return writeBook(XLSX.utils.json_to_sheet(rows, { header: columns }), format);
}

function parseBuffer(buffer) {
  const book = XLSX.read(buffer, { type: "buffer", cellDates: true });
  const sheet = book.Sheets[book.SheetNames[0]];
  const rows = XLSX.utils.sheet_to_json(sheet, { defval: "", raw: false });
  return rows.map((row) => {
    const next = {};
    for (const [key, value] of Object.entries(row)) next[normalizeKey(key)] = cellValue(value);
    return next;
  });
}

module.exports = { KINDS, templateBuffer, rowsBuffer, parseBuffer, parseEmployeeWorkbook, parseDate, cellValue, normalizeKey };
