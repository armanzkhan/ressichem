const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const User = require("../models/User");
const HrEmployee = require("../models/HrEmployee");

const JWT_SECRET = process.env.JWT_SECRET || "supersecretkey";

function companyOf(req) {
  return req.headers["x-company-id"] || req.body?.company_id || "RESSICHEM";
}

function signHr(payload) {
  return jwt.sign(payload, JWT_SECRET, { expiresIn: "8h" });
}

function isHrOfficeUser(user) {
  const modules = Array.isArray(user.modules) ? user.modules : [];
  if (modules.some((name) => String(name).toUpperCase() === "HR")) return true;
  const role = String(user.role || "").toLowerCase();
  return role.includes("hr");
}

exports.login = async (req, res) => {
  try {
    const company_id = companyOf(req);
    const mode = String(req.body?.mode || "office").toLowerCase() === "employee" ? "employee" : "office";
    const password = String(req.body?.password || "");
    if (!password) return res.status(400).json({ success: false, message: "Password is required" });

    if (mode === "employee") {
      const employeeCode = String(req.body?.employeeCode || "").trim().toUpperCase();
      if (!employeeCode) return res.status(400).json({ success: false, message: "Employee ID is required" });
      let employee = await HrEmployee.findOne({ company_id, employeeCode, isActive: { $ne: false } });
      if (!employee && /^\d+$/.test(employeeCode)) {
        const matches = await HrEmployee.find({ company_id, empNo: String(Number(employeeCode)), isActive: { $ne: false } });
        if (matches.length === 1) employee = matches[0];
        if (matches.length > 1) {
          return res.status(409).json({ success: false, message: `Emp # ${employeeCode} is used at more than one site. Sign in with ${matches.map((item) => item.employeeCode).join(" or ")}.` });
        }
      }
      if (!employee) return res.status(404).json({ success: false, message: "Employee ID not found" });
      const valid = await bcrypt.compare(password, employee.password);
      if (!valid) return res.status(401).json({ success: false, message: "Invalid credentials" });
      const token = signHr({
        company_id,
        hrRole: "employee",
        employeeId: String(employee._id),
        employeeCode: employee.employeeCode,
        email: employee.email || "",
        firstName: employee.firstName,
        lastName: employee.lastName,
        role: "HR Employee",
      });
      return res.json({
        success: true,
        token,
        user: {
          hrRole: "employee",
          employeeId: employee._id,
          employeeCode: employee.employeeCode,
          name: [employee.firstName, employee.lastName].filter(Boolean).join(" "),
          department: employee.department,
          designation: employee.designation,
          company_id,
        },
      });
    }

    const email = String(req.body?.email || "").trim().toLowerCase();
    if (!email) return res.status(400).json({ success: false, message: "Email is required" });
    let user = await User.findOne({ company_id, email });
    if (!user) user = await User.findOne({ email });
    if (!user || user.isActive === false) return res.status(404).json({ success: false, message: "User not found" });
    const valid = await bcrypt.compare(password, user.password);
    if (!valid) return res.status(401).json({ success: false, message: "Invalid credentials" });
    if (!isHrOfficeUser(user) && !user.isCompanyAdmin && !user.isSuperAdmin) {
      return res.status(403).json({ success: false, message: "This account is not an HR office user." });
    }
    const token = signHr({
      user_id: user.user_id,
      _id: user._id,
      company_id: user.company_id || company_id,
      email: user.email,
      firstName: user.firstName,
      lastName: user.lastName,
      role: user.role || "HR",
      hrRole: "master",
      isCompanyAdmin: user.isCompanyAdmin === true,
      isSuperAdmin: user.isSuperAdmin === true,
    });
    return res.json({
      success: true,
      token,
      user: {
        hrRole: "master",
        email: user.email,
        name: [user.firstName, user.lastName].filter(Boolean).join(" "),
        company_id: user.company_id || company_id,
      },
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message || "HR login failed" });
  }
};

const HR_SIGNUP_ROLES = {
  admin: { role: "HR Admin", department: "Human Resources" },
  manager: { role: "HR Manager", department: "Human Resources" },
};

function makeUserId() {
  return `user_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

exports.signup = async (req, res) => {
  try {
    const company_id = companyOf(req);
    const body = req.body || {};
    const email = String(body.email || "").trim().toLowerCase();
    const password = String(body.password || "");
    const firstName = String(body.firstName || "").trim();
    const lastName = String(body.lastName || "").trim();
    const selected = HR_SIGNUP_ROLES[String(body.role || "admin").trim().toLowerCase()];
    if (!firstName || !email || !password) {
      return res.status(400).json({ success: false, message: "Name, email, and password are required" });
    }
    if (!selected) return res.status(400).json({ success: false, message: "Select HR Admin or HR Manager" });
    if (password.length < 8) {
      return res.status(400).json({ success: false, message: "Password must be at least 8 characters" });
    }
    const keyEnv = process.env.HR_SIGNUP_KEY;
    const providedKey = String(body.signupKey || "").trim();
    if (keyEnv && providedKey !== keyEnv) {
      return res.status(403).json({ success: false, message: "Invalid registration key" });
    }
    const existing = await User.findOne({ email }).select("_id").lean();
    if (existing) return res.status(409).json({ success: false, message: "An account with this email already exists" });
    const doc = await User.create({
      company_id,
      user_id: makeUserId(),
      email,
      password: await bcrypt.hash(password, 10),
      firstName,
      lastName,
      phone: String(body.phone || "").trim(),
      department: selected.department,
      role: selected.role,
      roles: [],
      permissions: [],
      modules: ["HR"],
      isActive: true,
      isCustomer: false,
      isManager: selected.role === "HR Manager",
      isCompanyAdmin: false,
    });
    return res.status(201).json({
      success: true,
      message: "HR account created. Sign in with this email and password.",
      user: { _id: doc._id, email: doc.email, firstName: doc.firstName, lastName: doc.lastName, role: doc.role },
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message || "HR signup failed" });
  }
};

exports.me = async (req, res) => {
  if (req.user?.hrRole === "employee") {
    const employee = await HrEmployee.findById(req.user.employeeId).select("-password").lean();
    if (!employee) return res.status(404).json({ success: false, message: "Employee profile not found" });
    return res.json({ success: true, data: { hrRole: "employee", employee } });
  }
  return res.json({
    success: true,
    data: {
      hrRole: "master",
      email: req.user?.email || "",
      name: [req.user?.firstName, req.user?.lastName].filter(Boolean).join(" "),
    },
  });
};
