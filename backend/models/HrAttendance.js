const mongoose = require("mongoose");

const hrAttendanceSchema = new mongoose.Schema(
  {
    company_id: { type: String, required: true, index: true },
    employeeId: { type: mongoose.Schema.Types.ObjectId, ref: "HrEmployee", required: true },
    employeeCode: { type: String, default: "" },
    date: { type: String, required: true },
    checkIn: { type: String, default: "" },
    checkOut: { type: String, default: "" },
    status: { type: String, enum: ["present", "leave", "absent"], default: "present" },
    source: { type: String, enum: ["machine", "manual", "leave", "clock"], default: "manual" },
    lateMinutes: { type: Number, default: 0 },
    earlyMinutes: { type: Number, default: 0 },
    overtimeMinutes: { type: Number, default: 0 },
    workedMinutes: { type: Number, default: 0 },
  },
  { timestamps: true }
);

hrAttendanceSchema.index({ company_id: 1, employeeId: 1, date: 1 }, { unique: true });

module.exports = mongoose.model("HrAttendance", hrAttendanceSchema);
