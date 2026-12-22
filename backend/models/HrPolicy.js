const mongoose = require("mongoose");

const hrPolicySchema = new mongoose.Schema(
  {
    company_id: { type: String, required: true, index: true },
    title: { type: String, required: true },
    body: { type: String, required: true },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);

module.exports = mongoose.model("HrPolicy", hrPolicySchema);
