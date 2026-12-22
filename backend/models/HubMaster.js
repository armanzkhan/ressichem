const mongoose = require("mongoose");

const hubMasterSchema = new mongoose.Schema(
  {
    company_id: { type: String, required: true, unique: true },
    products: { type: Array, default: [] },
    shifts: { type: Array, default: [] },
    sandMaterials: { type: [String], default: [] },
    rejectReasons: { type: [String], default: [] },
    stoppageReasons: { type: [String], default: [] },
    downtimeReasons: { type: [String], default: [] },
    holidays: { type: [String], default: [] },
    sites: { type: Array, default: [{ code: "HUB", name: "Hub Plant" }] },
    notifyEmails: { type: [String], default: [] },
    notifyPhones: { type: [String], default: [] },
    capacities: { type: Object, default: {} },
    lowStock: { type: Object, default: {} },
    importMap: { type: Object, default: {} },
    lpgTank1Kg: { type: Number, default: null },
    lpgTank2Kg: { type: Number, default: null },
    gasRule: { type: String, default: "hours" },
    catalogVersion: { type: Number, default: 1 },
  },
  { timestamps: true }
);

module.exports = mongoose.model("HubMaster", hubMasterSchema);
