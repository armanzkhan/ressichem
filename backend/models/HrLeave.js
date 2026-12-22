const mongoose = require("mongoose");

const hrLeaveSchema = new mongoose.Schema(
  {
    company_id: { type: String, required: true, index: true },
    employeeId: { type: mongoose.Schema.Types.ObjectId, ref: "HrEmployee", required: true },
    employeeCode: { type: String, default: "" },
    employeeName: { type: String, default: "" },
    type: { type: String, enum: ["annual", "casual", "sick"], required: true },
    from: { type: String, required: true },
    to: { type: String, required: true },
    days: { type: Number, required: true },
    reason: { type: String, default: "" },
    status: { type: String, enum: ["pending", "approved", "rejected"], default: "pending" },
    reviewerName: { type: String, default: "" },
    reviewNote: { type: String, default: "" },
  },
  { timestamps: true }
);

module.exports = mongoose.model("HrLeave", hrLeaveSchema);
