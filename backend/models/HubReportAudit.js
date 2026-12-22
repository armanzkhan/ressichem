const mongoose = require("mongoose");

const hubReportAuditSchema = new mongoose.Schema(
  {
    company_id: { type: String, required: true, index: true },
    reportDate: { type: String, default: "", index: true },
    actor: { type: String, default: "" },
    action: { type: String, default: "" },
    correctionReason: { type: String, default: "" },
    changes: { type: Array, default: [] },
    notice: { type: mongoose.Schema.Types.Mixed, default: null },
  },
  { timestamps: true }
);

module.exports = mongoose.model("HubReportAudit", hubReportAuditSchema);
