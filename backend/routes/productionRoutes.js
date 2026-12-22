const express = require("express");
const multer = require("multer");
const authMiddleware = require("../middleware/authMiddleware");
const ctrl = require("../controllers/productionController");
const hub = require("../controllers/hubPlantController");

const router = express.Router();
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const name = (file.originalname || "").toLowerCase();
    if (/\.(xlsx|xls|csv)$/.test(name)) return cb(null, true);
    cb(new Error("Only .xlsx, .xls, and .csv files are allowed"));
  },
});

router.use(authMiddleware);

const hubFile = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 12 * 1024 * 1024 },
});

router.get("/hub/catalog", hub.catalog);
router.get("/hub/masters", hub.masters);
router.put("/hub/masters", hub.saveMasters);
router.get("/hub/daily", hub.getByDate);
router.post("/hub/daily", hub.save);
router.get("/hub/daily/pdf", hub.exportDailyPdf);
router.get("/hub/dashboard", hub.dashboard);
router.get("/hub/audit", hub.audit);
router.get("/hub/monthly", hub.monthly);
router.get("/hub/report", hub.monthly);
router.get("/hub/monthly/export", hub.exportMonthly);
router.get("/hub/monthly/pdf", hub.exportPdf);
router.post("/hub/import", hubFile.single("file"), hub.importWorkbook);
router.post("/hub/attachments", hubFile.single("file"), hub.addAttachment);
router.get("/hub/attachments/:date/:file", hub.getAttachment);
router.get("/catalog", ctrl.catalog);
router.get("/filters", ctrl.filterChoices);
router.get("/lab", ctrl.lab);
router.get("/summary", ctrl.summary);
router.get("/dpr", ctrl.dpr);
router.get("/dpr/export", ctrl.exportDpr);
router.get("/trace", ctrl.trace);
router.get("/entries/export", ctrl.exportCsv);
router.get("/entries/import-template", ctrl.importTemplate);
router.post("/entries/import", upload.single("file"), ctrl.importEntries);
router.get("/entries", ctrl.list);
router.post("/entries", ctrl.create);
router.put("/entries/:id", ctrl.update);
router.delete("/entries/:id", ctrl.remove);

module.exports = router;
