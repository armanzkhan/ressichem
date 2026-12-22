const express = require("express");
const multer = require("multer");
const authMiddleware = require("../middleware/authMiddleware");
const ctrl = require("../controllers/hrController");

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
});

const router = express.Router();

router.post("/attendance/machine", (req, res, next) => {
  const header = req.headers.authorization || "";
  if (!header.startsWith("Bearer ")) return ctrl.machineUpload(req, res);
  return authMiddleware(req, res, () => ctrl.machineUpload(req, res));
});

router.use(authMiddleware);
router.get("/dashboard", ctrl.dashboard);
router.get("/profile", ctrl.profile);
router.put("/profile", ctrl.updateProfile);
router.post("/password", ctrl.changePassword);
router.get("/notices", ctrl.notices);
router.get("/employees", ctrl.listEmployees);
router.post("/employees", upload.fields([{ name: "picture", maxCount: 1 }, { name: "documents", maxCount: 8 }]), ctrl.createEmployee);
router.get("/attendance", ctrl.listAttendance);
router.post("/attendance", ctrl.markAttendance);
router.post("/attendance/clock", ctrl.clock);
router.get("/leave", ctrl.listLeave);
router.post("/leave", ctrl.applyLeave);
router.post("/leave/:id/review", ctrl.reviewLeave);
router.get("/policies", ctrl.policies);
router.post("/policies", ctrl.savePolicy);
router.get("/reports", ctrl.report);
router.get("/export", ctrl.exportData);
router.get("/import-template", ctrl.importTemplate);
router.post("/import", upload.single("file"), ctrl.importData);

module.exports = router;
