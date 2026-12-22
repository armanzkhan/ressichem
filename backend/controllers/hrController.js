const fs = require("fs");
const path = require("path");
const bcrypt = require("bcryptjs");
const User = require("../models/User");
const HrEmployee = require("../models/HrEmployee");
const HrAttendance = require("../models/HrAttendance");
const HrLeave = require("../models/HrLeave");
const HrPolicy = require("../models/HrPolicy");
const { dayKey, addDays, addMonths, addYears, eachDate, measure, localToday, localTime } = require("../utils/hrTime");
const sheet = require("../utils/hrSpreadsheet");

function companyOf(req) {
  return req.user?.company_id || req.headers["x-company-id"] || "RESSICHEM";
}

function isMaster(req) {
  return req.user?.hrRole === "master";
}

function publicEmployee(row) {
  if (!row) return null;
  const { password, ...rest } = row;
  return rest;
}

async function nextCode(company_id) {
  const count = await HrEmployee.countDocuments({ company_id });
  return `EMP-${String(count + 1).padStart(4, "0")}`;
}

const HR_SITES = {
  hub: "HUB",
  lahore: "LHR",
  site: "SITE",
};

function normalizeSite(value) {
  const text = String(value || "").trim().toLowerCase();
  if (text === "hub" || text === "lhr" || text === "lahore") return text === "lhr" ? "lahore" : text === "hub" ? "hub" : "lahore";
  if (text === "site" || text === "site factory" || text === "factory") return "site";
  if (HR_SITES[text]) return text;
  return "";
}

function splitPersonName(value) {
  const cleaned = String(value || "")
    .replace(/\s+/g, " ")
    .replace(/\s*\([^)]*\)\s*$/, "")
    .replace(/^(mr|mrs|ms|miss|dr)\.?\s+/i, "")
    .trim();
  const parts = cleaned.split(" ").filter(Boolean);
  return { firstName: parts[0] || "", lastName: parts.slice(1).join(" ") };
}

function sheetSlug(name) {
  const text = String(name || "").toLowerCase();
  if (text.includes("sales")) return "SO";
  if (text.includes("factory")) return "F";
  if (text.includes("non") && text.includes("active")) return "NA";
  return "B";
}

function columnValue(row, prefix) {
  if (row[prefix]) return row[prefix];
  const key = Object.keys(row).find((name) => name.startsWith(`${prefix}_`) || name.startsWith(prefix));
  return key ? row[key] : "";
}

function masterRecord(row, fallbackSite) {
  const site = normalizeSite(row.site) || fallbackSite;
  const rawEmp = String(row.emp || row.employee_id || row.employee_code || "").trim();
  const prefixed = rawEmp.match(/^(HUB|LHR|SITE)-(\d+)$/i);
  const empNo = prefixed ? prefixed[2] : rawEmp.replace(/[^\d]/g, "");
  const fromName = splitPersonName(row.employee_name || "");
  const firstName = row.first_name || fromName.firstName;
  const lastName = row.last_name || fromName.lastName;
  const employmentText = String(row.employee_status || row.emplyee_status || row.status || "").trim();
  const activeText = String(row.active || "").trim().toLowerCase();
  const turnedOff = row._inactiveSheet || ["no", "n", "inactive", "false", "0"].includes(activeText);
  let status = "confirmed";
  if (/probation/i.test(employmentText)) status = "probation";
  if (/inactive|resign|terminat/i.test(employmentText)) status = "inactive";
  if (turnedOff) status = "inactive";
  const sameCells = [row.employee_name, row.father_name, row.designation, row.department].filter(Boolean);
  const junk = sameCells.length >= 3 && sameCells.every((value) => value === sameCells[0]);
  const bareNumber = /^\d+$/.test(rawEmp);
  const employeeCode = String(row._employeeCode || "").trim()
    || (prefixed
      ? prefixed[0].toUpperCase()
      : bareNumber && site && Number(empNo) > 0
        ? `${HR_SITES[site]}-${String(Number(empNo))}`
        : String(row.employee_id || row.employee_code || "").trim().toUpperCase());
  const hasIdentity = Number(empNo) > 0 || Boolean(row.first_name && employeeCode);
  return {
    valid: Boolean(site && firstName && employeeCode && !junk && hasIdentity),
    site,
    empNo: empNo ? String(Number(empNo)) : "",
    employeeCode,
    unit: row._sheet || "",
    firstName,
    lastName,
    fatherName: row.father_name || "",
    department: row.department || "",
    designation: row.designation || "",
    email: String(row.email || "").trim().toLowerCase(),
    phone: row.personal_contact_number || row.phone || "",
    phoneAlt: columnValue(row, "personal_contact_number_in_case_of_change"),
    companyPhone: row.company_contact_number || "",
    cnic: row.employee_cnic || row.cnic || "",
    cnicExpiry: sheet.parseDate(row.cnic_expiry_date),
    licenseExpiry: sheet.parseDate(row.license_expiry_date),
    address: columnValue(row, "residential_address") || row.address || "",
    newAddress: columnValue(row, "new_residential_address"),
    dateOfBirth: sheet.parseDate(row.date_of_birth),
    emergencyName: row.emergency_contact_person || row.emergency_contact || "",
    emergencyPhone: row.emergency_contact_number || row.emergency_phone || "",
    maritalStatus: row.marital_status || "",
    familyDetails: columnValue(row, "immediate_family_members_details"),
    familyUpdate: columnValue(row, "immediate_family_members_details_in_case_of_new_family_member"),
    remarks: row.remarks || "",
    employmentStatus: employmentText,
    joinDate: sheet.parseDate(row.appointment_date || row.joining_date || row.join_date),
    status,
    isActive: status !== "inactive",
    managerCode: String(row.manager_id || "").trim().toUpperCase(),
    password: String(row.password || "").trim(),
    rowLabel: row._sheet ? `${row._sheet} row ${row._row}` : "",
  };
}

function saveUpload(file, folder) {
  const dir = path.join(__dirname, "../uploads/hr", folder);
  fs.mkdirSync(dir, { recursive: true });
  const safe = `${Date.now()}-${String(file.originalname || "file").replace(/[^\w.-]/g, "_")}`;
  fs.writeFileSync(path.join(dir, safe), file.buffer);
  return `/uploads/hr/${folder}/${safe}`;
}

exports.listEmployees = async (req, res) => {
  if (!isMaster(req)) return res.status(403).json({ success: false, message: "HR office access is required" });
  const company_id = companyOf(req);
  const rows = await HrEmployee.find({ company_id }).select("-password").sort({ site: 1, empNo: 1, employeeCode: 1 }).lean();
  return res.json({ success: true, data: rows });
};

exports.createEmployee = async (req, res) => {
  try {
    if (!isMaster(req)) return res.status(403).json({ success: false, message: "HR office access is required" });
    const company_id = companyOf(req);
    const body = req.body || {};
    const firstName = String(body.firstName || "").trim();
    const joinDate = dayKey(body.joinDate);
    if (!firstName || !joinDate) {
      return res.status(400).json({ success: false, message: "Name and joining date are required" });
    }
    const site = normalizeSite(body.site);
    if (!site) return res.status(400).json({ success: false, message: "Choose Hub, Lahore, or Site" });
    const typedCode = String(body.employeeCode || "").trim();
    const employeeCode = typedCode
      ? (/^(HUB|LHR|SITE)-/i.test(typedCode) ? typedCode.toUpperCase() : `${HR_SITES[site]}-${typedCode.replace(/[^\d]/g, "") || typedCode.toUpperCase()}`)
      : await nextCode(company_id);
    const temporaryPassword = String(body.password || "").trim() || `Welcome@${employeeCode.slice(-4)}`;
    if (temporaryPassword.length < 8) {
      return res.status(400).json({ success: false, message: "Password must be at least 8 characters" });
    }
    const files = req.files || {};
    const picture = files.picture?.[0] ? saveUpload(files.picture[0], employeeCode) : "";
    const documents = (files.documents || []).map((file) => ({ name: file.originalname, url: saveUpload(file, employeeCode) }));
    const probationEnd = dayKey(body.probationEnd) || addMonths(joinDate, 3);
    const managerCode = String(body.managerCode || "").trim().toUpperCase();
    const manager = managerCode ? await HrEmployee.findOne({ company_id, employeeCode: managerCode }).select("_id") : null;
    const doc = await HrEmployee.create({
      company_id,
      employeeCode,
      empNo: employeeCode.split("-").pop(),
      site,
      firstName,
      lastName: String(body.lastName || "").trim(),
      fatherName: String(body.fatherName || "").trim(),
      department: String(body.department || "").trim(),
      designation: String(body.designation || "").trim(),
      managerId: manager?._id || null,
      email: String(body.email || "").trim().toLowerCase(),
      phone: String(body.phone || "").trim(),
      picture,
      documents,
      cnic: String(body.cnic || "").trim(),
      address: String(body.address || "").trim(),
      employmentStatus: String(body.status || "probation") === "confirmed" ? "Permanent" : "Probation",
      dateOfBirth: dayKey(body.dateOfBirth),
      emergencyName: String(body.emergencyName || "").trim(),
      emergencyPhone: String(body.emergencyPhone || "").trim(),
      joinDate,
      probationEnd,
      status: String(body.status || "probation") === "confirmed" ? "confirmed" : "probation",
      password: await bcrypt.hash(temporaryPassword, 10),
      mustChangePassword: true,
    });
    return res.status(201).json({
      success: true,
      data: publicEmployee(doc.toObject()),
      login: { employeeCode, temporaryPassword },
    });
  } catch (err) {
    if (err?.code === 11000) return res.status(409).json({ success: false, message: "That employee ID already exists" });
    return res.status(500).json({ success: false, message: err.message || "Could not create the employee" });
  }
};

async function writePunch(company_id, employee, date, checkIn, checkOut, source) {
  const times = measure(checkIn, checkOut);
  const existing = await HrAttendance.findOne({ company_id, employeeId: employee._id, date });
  const nextIn = checkIn || existing?.checkIn || "";
  const nextOut = checkOut || existing?.checkOut || "";
  const measured = measure(nextIn, nextOut);
  const payload = {
    company_id,
    employeeId: employee._id,
    employeeCode: employee.employeeCode,
    date,
    checkIn: nextIn,
    checkOut: nextOut,
    status: "present",
    source,
    ...measured,
    lateMinutes: times.lateMinutes || measured.lateMinutes,
  };
  return HrAttendance.findOneAndUpdate({ company_id, employeeId: employee._id, date }, payload, { upsert: true, new: true });
}

exports.clock = async (req, res) => {
  try {
    if (isMaster(req)) return res.status(400).json({ success: false, message: "Office users record attendance from the register" });
    const employee = await HrEmployee.findById(req.user.employeeId);
    if (!employee || employee.isActive === false) return res.status(404).json({ success: false, message: "Employee profile not found" });
    const date = localToday();
    const existing = await HrAttendance.findOne({ company_id: employee.company_id, employeeId: employee._id, date });
    if (existing?.status === "leave") return res.status(400).json({ success: false, message: "Today is already marked as leave" });
    if (existing?.checkIn && existing?.checkOut) return res.status(400).json({ success: false, message: "You already checked out today" });
    const stamp = localTime();
    const row = await writePunch(
      employee.company_id,
      employee,
      date,
      existing?.checkIn ? "" : stamp,
      existing?.checkIn ? stamp : "",
      "clock"
    );
    return res.json({ success: true, action: existing?.checkIn ? "out" : "in", data: row });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message || "Clock punch failed" });
  }
};

exports.markAttendance = async (req, res) => {
  try {
    if (!isMaster(req)) return res.status(403).json({ success: false, message: "HR office access is required" });
    const company_id = companyOf(req);
    const employeeCode = String(req.body?.employeeCode || "").trim().toUpperCase();
    const date = dayKey(req.body?.date);
    if (!employeeCode || !date) return res.status(400).json({ success: false, message: "Employee ID and date are required" });
    const employee = await HrEmployee.findOne({ company_id, employeeCode, isActive: { $ne: false } });
    if (!employee) return res.status(404).json({ success: false, message: "Employee ID not found" });
    const row = await writePunch(company_id, employee, date, String(req.body.checkIn || ""), String(req.body.checkOut || ""), "manual");
    return res.json({ success: true, data: row });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message || "Attendance was not saved" });
  }
};

exports.machineUpload = async (req, res) => {
  try {
    const key = String(req.body?.key || req.headers["x-hr-machine-key"] || "");
    const expected = process.env.HR_MACHINE_KEY || "HR-MACHINE";
    const office = isMaster(req);
    if (!office && key !== expected) return res.status(403).json({ success: false, message: "Machine key was not accepted" });
    const company_id = office ? companyOf(req) : req.body?.company_id || "RESSICHEM";
    const punches = Array.isArray(req.body?.punches) ? req.body.punches : [req.body];
    const saved = [];
    const skipped = [];
    for (const punch of punches) {
      const employeeCode = String(punch.employeeCode || "").trim().toUpperCase();
      const date = dayKey(punch.date);
      if (!employeeCode || !date) {
        skipped.push({ employeeCode, reason: "Employee ID and date are required" });
        continue;
      }
      const employee = await HrEmployee.findOne({ company_id, employeeCode, isActive: { $ne: false } });
      if (!employee) {
        skipped.push({ employeeCode, reason: "Employee ID not found" });
        continue;
      }
      const row = await writePunch(company_id, employee, date, String(punch.checkIn || ""), String(punch.checkOut || ""), "machine");
      saved.push({ employeeCode, date, id: row._id });
    }
    return res.json({ success: true, saved: saved.length, skipped });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message || "Machine upload failed" });
  }
};

exports.listAttendance = async (req, res) => {
  const company_id = companyOf(req);
  const from = dayKey(req.query.from) || "2000-01-01";
  const to = dayKey(req.query.to) || "2999-12-31";
  const filter = { company_id, date: { $gte: from, $lte: to } };
  if (!isMaster(req)) filter.employeeId = req.user.employeeId;
  else if (req.query.employeeCode) filter.employeeCode = String(req.query.employeeCode).trim().toUpperCase();
  const rows = await HrAttendance.find(filter).sort({ date: -1, employeeCode: 1 }).limit(500).lean();
  return res.json({ success: true, data: rows });
};

exports.applyLeave = async (req, res) => {
  try {
    const company_id = companyOf(req);
    const employeeId = isMaster(req) ? req.body.employeeId : req.user.employeeId;
    const employee = await HrEmployee.findOne({ _id: employeeId, company_id, isActive: { $ne: false } });
    if (!employee) return res.status(404).json({ success: false, message: "Employee profile not found" });
    const type = String(req.body?.type || "");
    if (!["annual", "casual", "sick"].includes(type)) return res.status(400).json({ success: false, message: "Choose annual, casual, or sick leave" });
    const from = dayKey(req.body?.from);
    const to = dayKey(req.body?.to);
    if (!from || !to || to < from) return res.status(400).json({ success: false, message: "Choose a valid leave range" });
    const days = eachDate(from, to).length;
    const doc = await HrLeave.create({
      company_id,
      employeeId: employee._id,
      employeeCode: employee.employeeCode,
      employeeName: [employee.firstName, employee.lastName].filter(Boolean).join(" "),
      type,
      from,
      to,
      days,
      reason: String(req.body?.reason || "").trim(),
    });
    return res.status(201).json({ success: true, data: doc });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message || "Leave was not submitted" });
  }
};

async function canReview(req, leave) {
  if (isMaster(req)) return true;
  const employee = await HrEmployee.findById(leave.employeeId).select("managerId");
  return employee && String(employee.managerId || "") === String(req.user.employeeId || "");
}

exports.reviewLeave = async (req, res) => {
  try {
    const decision = String(req.body?.decision || "");
    if (!["approved", "rejected"].includes(decision)) {
      return res.status(400).json({ success: false, message: "Approve or reject the leave" });
    }
    const leave = await HrLeave.findOne({ _id: req.params.id, company_id: companyOf(req) });
    if (!leave) return res.status(404).json({ success: false, message: "Leave request not found" });
    if (leave.status !== "pending") return res.status(400).json({ success: false, message: "This leave is already decided" });
    if (!(await canReview(req, leave))) return res.status(403).json({ success: false, message: "You cannot decide this leave" });
    const employee = await HrEmployee.findById(leave.employeeId);
    if (decision === "approved") {
      const balance = Number(employee.leaveBalance?.[leave.type] || 0);
      if (balance < leave.days) {
        return res.status(400).json({ success: false, message: `Only ${balance} ${leave.type} day(s) remain` });
      }
      employee.leaveBalance[leave.type] = balance - leave.days;
      await employee.save();
      for (const date of eachDate(leave.from, leave.to)) {
        await HrAttendance.findOneAndUpdate(
          { company_id: leave.company_id, employeeId: employee._id, date },
          {
            company_id: leave.company_id,
            employeeId: employee._id,
            employeeCode: employee.employeeCode,
            date,
            status: "leave",
            source: "leave",
            checkIn: "",
            checkOut: "",
            lateMinutes: 0,
            earlyMinutes: 0,
            overtimeMinutes: 0,
            workedMinutes: 0,
          },
          { upsert: true }
        );
      }
    }
    leave.status = decision;
    leave.reviewNote = String(req.body?.note || "").trim();
    leave.reviewerName = [req.user?.firstName, req.user?.lastName].filter(Boolean).join(" ") || req.user?.employeeCode || "HR";
    await leave.save();
    return res.json({ success: true, data: leave });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message || "Leave was not updated" });
  }
};

exports.listLeave = async (req, res) => {
  const company_id = companyOf(req);
  const filter = { company_id };
  if (!isMaster(req)) {
    const team = await HrEmployee.find({ company_id, managerId: req.user.employeeId }).select("_id");
    filter.employeeId = { $in: [req.user.employeeId, ...team.map((row) => row._id)] };
  }
  const rows = await HrLeave.find(filter).sort({ createdAt: -1 }).limit(300).lean();
  return res.json({ success: true, data: rows });
};

exports.policies = async (req, res) => {
  const rows = await HrPolicy.find({ company_id: companyOf(req), isActive: { $ne: false } }).sort({ createdAt: -1 }).lean();
  return res.json({ success: true, data: rows });
};

exports.savePolicy = async (req, res) => {
  if (!isMaster(req)) return res.status(403).json({ success: false, message: "HR office access is required" });
  const title = String(req.body?.title || "").trim();
  const body = String(req.body?.body || "").trim();
  if (!title || !body) return res.status(400).json({ success: false, message: "Title and policy text are required" });
  const doc = await HrPolicy.create({ company_id: companyOf(req), title, body });
  return res.status(201).json({ success: true, data: doc });
};

exports.notices = async (req, res) => {
  const company_id = companyOf(req);
  const today = new Date().toISOString().slice(0, 10);
  const soon = addMonths(today, 1);
  const filter = { company_id, isActive: { $ne: false } };
  if (!isMaster(req)) filter._id = req.user.employeeId;
  const people = await HrEmployee.find(filter).select("employeeCode firstName lastName joinDate probationEnd status").lean();
  const probation = [];
  const fiveYear = [];
  for (const person of people) {
    const name = [person.firstName, person.lastName].filter(Boolean).join(" ");
    if (person.status === "probation" && person.probationEnd && person.probationEnd <= soon) {
      probation.push({ employeeCode: person.employeeCode, name, date: person.probationEnd });
    }
    if (person.joinDate) {
      const mark = addYears(person.joinDate, 5);
      if (mark >= today && mark <= soon) fiveYear.push({ employeeCode: person.employeeCode, name, date: mark });
    }
  }
  const policies = await HrPolicy.find({ company_id, isActive: { $ne: false } }).sort({ createdAt: -1 }).limit(12).lean();
  return res.json({ success: true, data: { probation, fiveYear, policies } });
};

exports.report = async (req, res) => {
  if (!isMaster(req)) return res.status(403).json({ success: false, message: "HR office access is required" });
  const company_id = companyOf(req);
  const from = dayKey(req.query.from);
  const to = dayKey(req.query.to);
  if (!from || !to || to < from) return res.status(400).json({ success: false, message: "Choose a from and to date" });
  const people = await HrEmployee.find({ company_id, isActive: { $ne: false } }).select("-password").lean();
  const department = String(req.query.department || "").trim();
  const scoped = department ? people.filter((person) => person.department === department) : people;
  const attendance = await HrAttendance.find({
    company_id,
    date: { $gte: from, $lte: to },
    employeeId: { $in: scoped.map((person) => person._id) },
  }).lean();
  const byEmployee = new Map();
  for (const row of attendance) {
    const key = String(row.employeeId);
    if (!byEmployee.has(key)) byEmployee.set(key, []);
    byEmployee.get(key).push(row);
  }
  const data = scoped.map((person) => {
    const rows = byEmployee.get(String(person._id)) || [];
    const present = rows.filter((row) => row.status === "present").length;
    const leave = rows.filter((row) => row.status === "leave").length;
    const late = rows.filter((row) => row.lateMinutes > 0).length;
    const early = rows.filter((row) => row.earlyMinutes > 0).length;
    const overtimeMinutes = rows.reduce((sum, row) => sum + Number(row.overtimeMinutes || 0), 0);
    return {
      employeeCode: person.employeeCode,
      name: [person.firstName, person.lastName].filter(Boolean).join(" "),
      department: person.department,
      designation: person.designation,
      present,
      leave,
      late,
      early,
      overtimeHours: Math.round((overtimeMinutes / 60) * 10) / 10,
    };
  });
  return res.json({ success: true, data });
};

exports.profile = async (req, res) => {
  if (isMaster(req)) {
    return res.json({
      success: true,
      data: { hrRole: "master", email: req.user?.email || "", name: [req.user?.firstName, req.user?.lastName].filter(Boolean).join(" ") },
    });
  }
  const employee = await HrEmployee.findById(req.user.employeeId).select("-password").lean();
  if (!employee) return res.status(404).json({ success: false, message: "Employee profile not found" });
  return res.json({ success: true, data: { hrRole: "employee", employee } });
};

exports.updateProfile = async (req, res) => {
  if (isMaster(req)) return res.status(403).json({ success: false, message: "Work details are changed by HR office" });
  const employee = await HrEmployee.findById(req.user.employeeId);
  if (!employee) return res.status(404).json({ success: false, message: "Employee profile not found" });
  const body = req.body || {};
  employee.phone = String(body.phone ?? employee.phone).trim();
  employee.email = String(body.email ?? employee.email).trim().toLowerCase();
  employee.address = String(body.address ?? employee.address).trim();
  employee.emergencyName = String(body.emergencyName ?? employee.emergencyName).trim();
  employee.emergencyPhone = String(body.emergencyPhone ?? employee.emergencyPhone).trim();
  await employee.save();
  const plain = employee.toObject();
  delete plain.password;
  return res.json({ success: true, data: plain });
};

exports.changePassword = async (req, res) => {
  const currentPassword = String(req.body?.currentPassword || "");
  const newPassword = String(req.body?.newPassword || "");
  if (newPassword.length < 8) return res.status(400).json({ success: false, message: "New password must be at least 8 characters" });
  if (isMaster(req)) {
    const user = await User.findById(req.user._id);
    if (!user) return res.status(404).json({ success: false, message: "Account not found" });
    const valid = await bcrypt.compare(currentPassword, user.password);
    if (!valid) return res.status(401).json({ success: false, message: "Current password is not correct" });
    user.password = await bcrypt.hash(newPassword, 10);
    await user.save();
    return res.json({ success: true, message: "Password updated" });
  }
  const employee = await HrEmployee.findById(req.user.employeeId);
  if (!employee) return res.status(404).json({ success: false, message: "Employee profile not found" });
  const valid = await bcrypt.compare(currentPassword, employee.password);
  if (!valid) return res.status(401).json({ success: false, message: "Current password is not correct" });
  employee.password = await bcrypt.hash(newPassword, 10);
  employee.mustChangePassword = false;
  await employee.save();
  return res.json({ success: true, message: "Password updated" });
};

function sendSheet(res, name, format, columns, rows) {
  const buffer = sheet.rowsBuffer(columns, rows, format);
  const type = format === "csv" ? "text/csv; charset=utf-8" : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
  res.setHeader("Content-Type", type);
  res.setHeader("Content-Disposition", `attachment; filename=${name}.${format}`);
  return res.send(buffer);
}

exports.exportData = async (req, res) => {
  if (!isMaster(req)) return res.status(403).json({ success: false, message: "HR office access is required" });
  const kind = String(req.query.kind || "");
  const format = String(req.query.format || "xlsx").toLowerCase() === "csv" ? "csv" : "xlsx";
  const company_id = companyOf(req);

  if (kind === "employees") {
    const site = normalizeSite(req.query.site);
    const filter = { company_id };
    if (site) filter.site = site;
    const people = await HrEmployee.find(filter).select("-password").sort({ site: 1, empNo: 1, employeeCode: 1 }).lean();
    const siteLabel = { hub: "Hub", lahore: "Lahore", site: "Site" };
    const rows = people.map((person) => ({
      "Emp #": person.empNo || person.employeeCode,
      "Employee Name": [person.firstName, person.lastName].filter(Boolean).join(" "),
      "Father Name": person.fatherName || "",
      Designation: person.designation || "",
      Department: person.department || "",
      "Employee CNIC": person.cnic || "",
      "Date of Birth": person.dateOfBirth || "",
      "CNIC Expiry Date": person.cnicExpiry || "",
      "License Expiry Date": person.licenseExpiry || "",
      "Residential Address": person.address || "",
      "New Residential Address (In case of Change)": person.newAddress || "",
      "Personal Contact Number": person.phone || "",
      "Personal Contact Number (In case of Change)": person.phoneAlt || "",
      "Company Contact Number": person.companyPhone || "",
      "Emergency Contact Person": person.emergencyName || "",
      "Emergency Contact Number": person.emergencyPhone || "",
      "Appointment Date": person.joinDate || "",
      Active: person.isActive === false ? "No" : "Yes",
      "Employee Status": person.employmentStatus || (person.status === "probation" ? "Probation" : person.status === "inactive" ? "Inactive" : "Permanent"),
      "Marital Status": person.maritalStatus || "",
      "Immediate Family Members Details": person.familyDetails || "",
      "Immediate Family Members Details (In case of new family member)": person.familyUpdate || "",
      Remarks: person.remarks || "",
      Site: siteLabel[person.site] || "Site",
      Password: "",
    }));
    return sendSheet(res, site ? `hr-employees-${site}` : "hr-employees", format, sheet.KINDS.employees, rows);
  }

  if (kind === "policies") {
    const policies = await HrPolicy.find({ company_id, isActive: { $ne: false } }).sort({ title: 1 }).lean();
    const rows = policies.map((policy) => ({ Title: policy.title, Policy: policy.body }));
    return sendSheet(res, "hr-policies", format, sheet.KINDS.policies, rows);
  }

  if (kind === "attendance") {
    const filter = { company_id };
    const from = dayKey(req.query.from);
    const to = dayKey(req.query.to);
    if (from || to) filter.date = { $gte: from || "2000-01-01", $lte: to || "2999-12-31" };
    const punches = await HrAttendance.find(filter).sort({ date: 1, employeeCode: 1 }).lean();
    const columns = ["Employee ID", "Date", "Check In", "Check Out", "Status", "Late Minutes", "Early Minutes", "Overtime Minutes", "Worked Minutes"];
    const rows = punches.map((punch) => ({
      "Employee ID": punch.employeeCode,
      Date: punch.date,
      "Check In": punch.checkIn || "",
      "Check Out": punch.checkOut || "",
      Status: punch.status,
      "Late Minutes": punch.lateMinutes || 0,
      "Early Minutes": punch.earlyMinutes || 0,
      "Overtime Minutes": punch.overtimeMinutes || 0,
      "Worked Minutes": punch.workedMinutes || 0,
    }));
    return sendSheet(res, "hr-attendance", format, columns, rows);
  }

  if (kind === "leave") {
    const requests = await HrLeave.find({ company_id }).sort({ from: 1, employeeCode: 1 }).lean();
    const columns = ["Employee ID", "Type", "From", "To", "Reason", "Status", "Days"];
    const rows = requests.map((item) => ({
      "Employee ID": item.employeeCode,
      Type: item.type,
      From: item.from,
      To: item.to,
      Reason: item.reason || "",
      Status: item.status,
      Days: item.days,
    }));
    return sendSheet(res, "hr-leave", format, columns, rows);
  }

  if (kind === "report") {
    const from = dayKey(req.query.from);
    const to = dayKey(req.query.to);
    if (!from || !to || to < from) return res.status(400).json({ success: false, message: "Choose a from and to date" });
    const people = await HrEmployee.find({ company_id, isActive: { $ne: false } }).select("-password").lean();
    const department = String(req.query.department || "").trim();
    const scoped = department ? people.filter((person) => person.department === department) : people;
    const attendance = await HrAttendance.find({
      company_id,
      date: { $gte: from, $lte: to },
      employeeId: { $in: scoped.map((person) => person._id) },
    }).lean();
    const byEmployee = new Map();
    for (const row of attendance) {
      const key = String(row.employeeId);
      if (!byEmployee.has(key)) byEmployee.set(key, []);
      byEmployee.get(key).push(row);
    }
    const columns = ["Employee ID", "Name", "Department", "Designation", "Present", "Leave", "Late", "Early", "Overtime Hours"];
    const rows = scoped.map((person) => {
      const punches = byEmployee.get(String(person._id)) || [];
      const overtimeMinutes = punches.reduce((sum, row) => sum + Number(row.overtimeMinutes || 0), 0);
      return {
        "Employee ID": person.employeeCode,
        Name: [person.firstName, person.lastName].filter(Boolean).join(" "),
        Department: person.department || "",
        Designation: person.designation || "",
        Present: punches.filter((row) => row.status === "present").length,
        Leave: punches.filter((row) => row.status === "leave").length,
        Late: punches.filter((row) => row.lateMinutes > 0).length,
        Early: punches.filter((row) => row.earlyMinutes > 0).length,
        "Overtime Hours": Math.round((overtimeMinutes / 60) * 10) / 10,
      };
    });
    return sendSheet(res, "hr-report", format, columns, rows);
  }

  return res.status(400).json({ success: false, message: "Choose employees, policies, attendance, leave, or report" });
};

exports.importTemplate = (req, res) => {
  if (!isMaster(req)) return res.status(403).json({ success: false, message: "HR office access is required" });
  const kind = String(req.query.kind || "");
  if (!sheet.KINDS[kind]) return res.status(400).json({ success: false, message: "Choose employees, policies, attendance, or leave" });
  const format = String(req.query.format || "xlsx").toLowerCase() === "csv" ? "csv" : "xlsx";
  const buffer = sheet.templateBuffer(kind, format);
  const type = format === "csv" ? "text/csv; charset=utf-8" : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
  res.setHeader("Content-Type", type);
  res.setHeader("Content-Disposition", `attachment; filename=hr-${kind}.${format}`);
  return res.send(buffer);
};

exports.importData = async (req, res) => {
  try {
    if (!isMaster(req)) return res.status(403).json({ success: false, message: "HR office access is required" });
    const kind = String(req.body?.kind || "");
    if (!sheet.KINDS[kind]) return res.status(400).json({ success: false, message: "Choose employees, policies, attendance, or leave" });
    if (!req.file) return res.status(400).json({ success: false, message: "Choose a CSV or Excel file" });
    if (String(req.file.originalname || "").startsWith("~$")) {
      return res.status(400).json({ success: false, message: "That is Excel's temporary lock file. Close the workbook and upload Master  File.xlsx, not the file that starts with ~$." });
    }
    const company_id = companyOf(req);
    const errors = [];
    const logins = [];
    let created = 0;
    let updated = 0;
    let skipped = 0;

    if (kind === "employees") {
      const site = normalizeSite(req.body?.site);
      if (!site) return res.status(400).json({ success: false, message: "Choose Hub, Lahore, or Site before importing" });
      const masterRows = sheet.parseEmployeeWorkbook(req.file.buffer);
      const source = masterRows.length
        ? masterRows
        : sheet.parseBuffer(req.file.buffer).filter((row) => Object.values(row).some(Boolean)).map((row, index) => ({ ...row, _row: index + 2 }));
      const existingPeople = await HrEmployee.find({ company_id, site }).select("empNo firstName lastName fatherName");
      let nextNo = 0;
      for (const person of existingPeople) nextNo = Math.max(nextNo, Number(person.empNo) || 0);
      for (const row of source) {
        const current = Number(String(row.emp || "").trim());
        if (Number.isInteger(current) && current > 0) nextNo = Math.max(nextNo, current);
      }
      const seenNames = new Map();
      const claimed = new Map();
      for (const row of source) {
        const current = Number(String(row.emp || "").trim());
        const named = splitPersonName(row.employee_name || row.first_name || "");
        if (!(Number.isInteger(current) && current > 0) && named.firstName) {
          const fatherName = String(row.father_name || "").trim();
          const match = existingPeople.find((person) => person.firstName === named.firstName && person.lastName === named.lastName && String(person.fatherName || "").trim() === fatherName);
          if (match?.empNo) row.emp = String(match.empNo);
          else {
            nextNo += 1;
            row.emp = String(nextNo);
            existingPeople.push({ empNo: row.emp, firstName: named.firstName, lastName: named.lastName, fatherName });
          }
        }
        const empNumber = Number(String(row.emp || "").trim());
        if (Number.isInteger(empNumber) && empNumber > 0) {
          const plain = `${HR_SITES[site]}-${empNumber}`;
          const owner = claimed.get(plain);
          row._employeeCode = owner && owner !== row._sheet ? `${HR_SITES[site]}-${sheetSlug(row._sheet)}-${empNumber}` : plain;
          if (!owner) claimed.set(plain, row._sheet || "");
        }
        const record = masterRecord(row, site);
        const label = record.rowLabel || `Row ${row._row || ""}`;
        if (!record.valid) {
          skipped += 1;
          errors.push({ row: row._row || 0, message: `${label}: a name is required, so this row was skipped` });
          continue;
        }
        const personKey = `${record.firstName}|${record.lastName}`.trim().toLowerCase();
        if (seenNames.get(record.employeeCode) === personKey) {
          skipped += 1;
          errors.push({ row: row._row || 0, message: `${label}: Emp # ${record.empNo} is repeated for the same person` });
          continue;
        }
        if (seenNames.has(record.employeeCode)) {
          let copy = 2;
          while (seenNames.has(`${record.employeeCode}-${copy}`)) copy += 1;
          record.employeeCode = `${record.employeeCode}-${copy}`;
        }
        seenNames.set(record.employeeCode, personKey);
        const fields = {
          empNo: record.empNo,
          site: record.site,
          unit: record.unit,
          firstName: record.firstName,
          lastName: record.lastName,
          fatherName: record.fatherName,
          department: record.department,
          designation: record.designation,
          email: record.email,
          phone: record.phone,
          phoneAlt: record.phoneAlt,
          companyPhone: record.companyPhone,
          cnic: record.cnic,
          cnicExpiry: record.cnicExpiry,
          licenseExpiry: record.licenseExpiry,
          address: record.address,
          newAddress: record.newAddress,
          dateOfBirth: record.dateOfBirth,
          emergencyName: record.emergencyName,
          emergencyPhone: record.emergencyPhone,
          maritalStatus: record.maritalStatus,
          familyDetails: record.familyDetails,
          familyUpdate: record.familyUpdate,
          remarks: record.remarks,
          employmentStatus: record.employmentStatus,
          joinDate: record.joinDate,
          probationEnd: record.status === "probation" && record.joinDate ? addMonths(record.joinDate, 3) : "",
          status: record.status,
          isActive: record.isActive,
        };
        const existing = await HrEmployee.findOne({ company_id, employeeCode: record.employeeCode });
        if (existing) {
          Object.assign(existing, fields);
          await existing.save();
          updated += 1;
          continue;
        }
        if (record.email && (await HrEmployee.findOne({ company_id, email: record.email }).select("_id"))) {
          errors.push({ row: row._row || 0, message: `${label}: ${record.email} is already used` });
          continue;
        }
        const temporaryPassword = record.password || "Welcome@1234";
        if (temporaryPassword.length < 8) {
          errors.push({ row: row._row || 0, message: `${label}: password must be at least 8 characters` });
          continue;
        }
        const doc = await HrEmployee.create({
          company_id,
          employeeCode: record.employeeCode,
          ...fields,
          password: await bcrypt.hash(temporaryPassword, 10),
          mustChangePassword: true,
        });
        if (record.managerCode) {
          const manager = await HrEmployee.findOne({ company_id, employeeCode: record.managerCode }).select("_id");
          if (manager) {
            doc.managerId = manager._id;
            await doc.save();
          }
        }
        logins.push({ employeeCode: record.employeeCode, temporaryPassword });
        created += 1;
      }
      return res.json({ success: true, created, updated, skipped, errors: errors.slice(0, 40), logins });
    }

    const rows = sheet.parseBuffer(req.file.buffer).filter((row) => Object.values(row).some(Boolean));

    if (kind === "policies") {
      for (let index = 0; index < rows.length; index += 1) {
        const title = rows[index].title;
        const body = rows[index].policy || rows[index].body;
        if (!title || !body) {
          errors.push({ row: index + 2, message: "Title and policy text are required" });
          continue;
        }
        const existing = await HrPolicy.findOne({ company_id, title: new RegExp(`^${title.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, "i") }).select("_id");
        if (existing) {
          skipped += 1;
          continue;
        }
        await HrPolicy.create({ company_id, title, body });
        created += 1;
      }
    }

    if (kind === "attendance") {
      for (let index = 0; index < rows.length; index += 1) {
        const employeeCode = String(rows[index].employee_id || "").trim().toUpperCase();
        const date = sheet.parseDate(rows[index].date);
        if (!employeeCode || !date) {
          errors.push({ row: index + 2, message: "Employee ID and date are required" });
          continue;
        }
        const employee = await HrEmployee.findOne({ company_id, employeeCode, isActive: { $ne: false } });
        if (!employee) {
          errors.push({ row: index + 2, message: `${employeeCode} was not found` });
          continue;
        }
        await writePunch(company_id, employee, date, rows[index].check_in || "", rows[index].check_out || "", "manual");
        created += 1;
      }
    }

    if (kind === "leave") {
      for (let index = 0; index < rows.length; index += 1) {
        const employeeCode = String(rows[index].employee_id || "").trim().toUpperCase();
        const type = String(rows[index].type || "").trim().toLowerCase();
        const from = sheet.parseDate(rows[index].from);
        const to = sheet.parseDate(rows[index].to);
        if (!employeeCode || !["annual", "casual", "sick"].includes(type) || !from || !to || to < from) {
          errors.push({ row: index + 2, message: "Employee ID, type, and a valid date range are required" });
          continue;
        }
        const employee = await HrEmployee.findOne({ company_id, employeeCode, isActive: { $ne: false } });
        if (!employee) {
          errors.push({ row: index + 2, message: `${employeeCode} was not found` });
          continue;
        }
        const days = eachDate(from, to).length;
        const rawStatus = String(rows[index].status || "pending").trim().toLowerCase();
        const decision = rawStatus === "approved" ? "approved" : rawStatus === "rejected" ? "rejected" : "pending";
        const duplicate = await HrLeave.findOne({ company_id, employeeId: employee._id, type, from, to, status: decision }).select("_id");
        if (duplicate) {
          skipped += 1;
          continue;
        }
        if (decision === "approved") {
          const balance = Number(employee.leaveBalance?.[type] || 0);
          if (balance < days) {
            errors.push({ row: index + 2, message: `Only ${balance} ${type} day(s) remain` });
            continue;
          }
          employee.leaveBalance[type] = balance - days;
          await employee.save();
          for (const date of eachDate(from, to)) {
            await HrAttendance.findOneAndUpdate(
              { company_id, employeeId: employee._id, date },
              { company_id, employeeId: employee._id, employeeCode, date, status: "leave", source: "leave", checkIn: "", checkOut: "", lateMinutes: 0, earlyMinutes: 0, overtimeMinutes: 0, workedMinutes: 0 },
              { upsert: true }
            );
          }
        }
        await HrLeave.create({
          company_id,
          employeeId: employee._id,
          employeeCode,
          employeeName: [employee.firstName, employee.lastName].filter(Boolean).join(" "),
          type,
          from,
          to,
          days,
          reason: rows[index].reason || "",
          status: decision,
          reviewerName: decision === "approved" ? "Import" : "",
        });
        created += 1;
      }
    }

    return res.json({ success: true, created, updated, skipped, errors, logins });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message || "Import failed" });
  }
};

exports.dashboard = async (req, res) => {
  const company_id = companyOf(req);
  const today = localToday();
  if (!isMaster(req)) {
    const employee = await HrEmployee.findById(req.user.employeeId).select("-password").lean();
    const attendance = await HrAttendance.find({ company_id, employeeId: req.user.employeeId }).sort({ date: -1 }).limit(31).lean();
    const todayPunch = attendance.find((row) => row.date === today) || null;
    return res.json({ success: true, data: { hrRole: "employee", employee, attendance, today, todayPunch } });
  }
  const from = addDays(today, -6);
  const [headcount, todayRows, pendingLeave, pending, weekRows, people] = await Promise.all([
    HrEmployee.countDocuments({ company_id, isActive: { $ne: false } }),
    HrAttendance.find({ company_id, date: today }).lean(),
    HrLeave.countDocuments({ company_id, status: "pending" }),
    HrLeave.find({ company_id, status: "pending" }).sort({ createdAt: -1 }).limit(6).lean(),
    HrAttendance.find({ company_id, date: { $gte: from, $lte: today }, status: "present" }).select("date lateMinutes").lean(),
    HrEmployee.find({ company_id, isActive: { $ne: false } }).select("department site").lean(),
  ]);
  const presentToday = todayRows.filter((row) => row.status === "present").length;
  const lateToday = todayRows.filter((row) => row.lateMinutes > 0).length;
  const onLeaveToday = todayRows.filter((row) => row.status === "leave").length;
  const week = [];
  for (let index = 6; index >= 0; index -= 1) {
    const date = addDays(today, -index);
    const rows = weekRows.filter((row) => row.date === date);
    week.push({ date: date.slice(5), present: rows.length, late: rows.filter((row) => row.lateMinutes > 0).length });
  }
  const departments = {};
  const sites = { hub: 0, lahore: 0, site: 0 };
  for (const person of people) {
    const name = person.department || "Unassigned";
    departments[name] = (departments[name] || 0) + 1;
    if (sites[person.site] != null) sites[person.site] += 1;
  }
  return res.json({
    success: true,
    data: {
      hrRole: "master",
      headcount,
      presentToday,
      lateToday,
      onLeaveToday,
      pendingLeave,
      pending,
      week,
      departments: Object.entries(departments).map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count),
      sites,
      today,
    },
  });
};
