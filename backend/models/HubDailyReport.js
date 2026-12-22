const mongoose = require("mongoose");

const lineSchema = new mongoose.Schema(
  {
    unit: { type: String, default: "" },
    productCode: { type: String, default: "" },
    productName: { type: String, default: "" },
    shade: { type: String, default: "" },
    packKg: { type: Number, default: 0 },
    batches: { type: Number, default: 0 },
    quantity: { type: Number, default: 0 },
    sample: { type: Boolean, default: false },
    remarks: { type: String, default: "" },
  },
  { _id: false }
);

const runSchema = new mongoose.Schema(
  { start: { type: String, default: "" }, stop: { type: String, default: "" } },
  { _id: false }
);

const dryerSchema = new mongoose.Schema(
  {
    code: { type: String, default: "" },
    status: { type: String, default: "Idle" },
    runs: { type: [runSchema], default: [] },
    runningHours: { type: Number, default: 0 },
    downtimeMinutes: { type: Number, default: 0 },
    downtimeReason: { type: String, default: "" },
    material: { type: String, default: "" },
    outputKg: { type: Number, default: 0 },
    gasKg: { type: Number, default: 0 },
  },
  { _id: false }
);

const hoursSchema = new mongoose.Schema(
  {
    unit: { type: String, default: "" },
    plannedHours: { type: Number, default: 0 },
    actualHours: { type: Number, default: 0 },
    stoppageHours: { type: Number, default: 0 },
    stoppageReason: { type: String, default: "" },
    operators: { type: Number, default: 0 },
    helpers: { type: Number, default: 0 },
    supervisors: { type: Number, default: 0 },
    overtimeHours: { type: Number, default: 0 },
    manHours: { type: Number, default: 0 },
  },
  { _id: false }
);

const rejectSchema = new mongoose.Schema(
  {
    unit: { type: String, default: "" },
    productName: { type: String, default: "" },
    weightProblem: { type: Number, default: 0 },
    brokenBags: { type: Number, default: 0 },
    bagProblem: { type: Number, default: 0 },
    otherQty: { type: Number, default: 0 },
    otherReason: { type: String, default: "" },
  },
  { _id: false }
);

const hubDailyReportSchema = new mongoose.Schema(
  {
    company_id: { type: String, required: true, index: true },
    reportDate: { type: String, required: true, index: true },
    site: { type: String, default: "Hub Plant" },
    siteCode: { type: String, default: "HUB" },
    status: { type: String, enum: ["draft", "submitted", "approved"], default: "draft" },
    preparedBy: { type: String, default: "" },
    approvedBy: { type: String, default: "" },
    approvedAt: { type: Date },
    correctionReason: { type: String, default: "" },
    remarks: { type: String, default: "" },
    shifts: { type: [String], default: [] },
    gasOverrideReason: { type: String, default: "" },
    source: { type: String, default: "entry" },
    reviewFlags: { type: [String], default: [] },
    receipts: { type: mongoose.Schema.Types.Mixed, default: {} },
    attachments: { type: [mongoose.Schema.Types.Mixed], default: [] },
    inventory: { type: mongoose.Schema.Types.Mixed, default: {} },
    production: { type: [lineSchema], default: [] },
    dryers: { type: [dryerSchema], default: [] },
    hours: { type: [hoursSchema], default: [] },
    rejects: { type: [rejectSchema], default: [] },
  },
  { timestamps: true }
);

hubDailyReportSchema.index({ company_id: 1, reportDate: 1 }, { unique: true });

module.exports = mongoose.model("HubDailyReport", hubDailyReportSchema);
