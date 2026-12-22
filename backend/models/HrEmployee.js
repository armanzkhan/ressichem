const mongoose = require("mongoose");

const documentSchema = new mongoose.Schema(
  {
    name: { type: String, default: "" },
    url: { type: String, default: "" },
  },
  { _id: false }
);

const hrEmployeeSchema = new mongoose.Schema(
  {
    company_id: { type: String, required: true, index: true },
    employeeCode: { type: String, required: true },
    empNo: { type: String, default: "" },
    site: { type: String, enum: ["hub", "lahore", "site"], default: "site" },
    unit: { type: String, default: "" },
    firstName: { type: String, required: true },
    lastName: { type: String, default: "" },
    fatherName: { type: String, default: "" },
    department: { type: String, default: "" },
    designation: { type: String, default: "" },
    managerId: { type: mongoose.Schema.Types.ObjectId, ref: "HrEmployee", default: null },
    email: { type: String, default: "" },
    phone: { type: String, default: "" },
    picture: { type: String, default: "" },
    documents: { type: [documentSchema], default: [] },
    cnic: { type: String, default: "" },
    cnicExpiry: { type: String, default: "" },
    licenseExpiry: { type: String, default: "" },
    address: { type: String, default: "" },
    newAddress: { type: String, default: "" },
    phoneAlt: { type: String, default: "" },
    companyPhone: { type: String, default: "" },
    dateOfBirth: { type: String, default: "" },
    emergencyName: { type: String, default: "" },
    emergencyPhone: { type: String, default: "" },
    maritalStatus: { type: String, default: "" },
    familyDetails: { type: String, default: "" },
    familyUpdate: { type: String, default: "" },
    remarks: { type: String, default: "" },
    employmentStatus: { type: String, default: "" },
    joinDate: { type: String, default: "" },
    probationEnd: { type: String, default: "" },
    status: { type: String, enum: ["probation", "confirmed", "inactive"], default: "probation" },
    password: { type: String, required: true },
    mustChangePassword: { type: Boolean, default: false },
    leaveBalance: {
      annual: { type: Number, default: 14 },
      casual: { type: Number, default: 10 },
      sick: { type: Number, default: 8 },
    },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);

hrEmployeeSchema.index({ company_id: 1, employeeCode: 1 }, { unique: true });

module.exports = mongoose.model("HrEmployee", hrEmployeeSchema);
