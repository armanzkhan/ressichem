// Creates the HR office login only when that email does not exist.
// Does not change an existing password.
//
// Usage from backend:
//   node scripts/migrations/ensure-hr-admin.js

console.log = () => {};
console.error = () => {};
require("dotenv").config();

const bcrypt = require("bcryptjs");
const { connect, disconnect } = require("../../config/_db");
const User = require("../../models/User");

const EMAIL = "hr@ressichem.com";
const PASSWORD = process.env.HR_USER_PASSWORD || "HrSystem@2026";

function makeUserId() {
  return `user_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

async function run() {
  await connect();
  const existing = await User.findOne({ email: EMAIL });
  if (existing) {
    const modules = new Set(existing.modules || []);
    modules.add("HR");
    existing.modules = [...modules];
    if (!existing.role) existing.role = "HR";
    existing.isActive = existing.isActive !== false;
    await existing.save();
    process.stdout.write(`kept existing password for ${EMAIL}\n`);
  } else {
    await User.create({
      company_id: "RESSICHEM",
      user_id: makeUserId(),
      email: EMAIL,
      password: await bcrypt.hash(PASSWORD, 10),
      firstName: "HR",
      lastName: "Office",
      phone: "",
      department: "Human Resources",
      role: "HR",
      roles: [],
      permissions: [],
      modules: ["HR"],
      isActive: true,
      isCustomer: false,
      isManager: false,
      isCompanyAdmin: false,
    });
    process.stdout.write(`created ${EMAIL}\n`);
  }
  await disconnect();
}

run().catch(async (err) => {
  const message = String(err && err.message ? err.message : err);
  if (/mongo|password|mongodb/i.test(message)) process.stderr.write("database connection failed\n");
  else process.stderr.write(`${message}\n`);
  try { await disconnect(); } catch { /* already closed */ }
  process.exit(1);
});
