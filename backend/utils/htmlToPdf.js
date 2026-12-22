const { spawn } = require("child_process");
const fs = require("fs");
const os = require("os");
const path = require("path");

function findBrowser() {
  const candidates = [
    process.env.PROCUREMENT_PDF_BROWSER,
    "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
    "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
    "/usr/bin/google-chrome",
    "/usr/bin/google-chrome-stable",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
    "/usr/bin/microsoft-edge",
  ].filter(Boolean);
  return candidates.find((candidate) => fs.existsSync(candidate)) || "";
}

function fileUrl(filePath) {
  const abs = path.resolve(filePath).replace(/\\/g, "/");
  return `file:///${abs
    .split("/")
    .map((segment, index) => (index === 0 ? segment : encodeURIComponent(segment)))
    .join("/")}`;
}

function htmlForPdf(html) {
  return String(html || "").replace(/<script[^>]*>[\s\S]*?window\.print\([\s\S]*?<\/script>/gi, "");
}

function htmlToPdfBuffer(html) {
  const browser = findBrowser();
  if (!browser) {
    const err = new Error("PDF export needs Microsoft Edge or Google Chrome on this computer.");
    err.status = 503;
    throw err;
  }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "proc-pdf-"));
  const htmlPath = path.join(dir, "doc.html");
  const pdfPath = path.join(dir, "doc.pdf");
  fs.writeFileSync(htmlPath, htmlForPdf(html), "utf8");

  return new Promise((resolve, reject) => {
    const child = spawn(
      browser,
      [
        "--headless=new",
        "--disable-gpu",
        "--no-sandbox",
        "--no-first-run",
        "--disable-extensions",
        `--user-data-dir=${path.join(dir, "profile")}`,
        "--no-pdf-header-footer",
        `--print-to-pdf=${pdfPath}`,
        fileUrl(htmlPath),
      ],
      { windowsHide: true }
    );
    let settled = false;
    const finish = (err, buffer) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try {
        fs.rmSync(dir, { recursive: true, force: true });
      } catch {
        /* temp dir already gone */
      }
      if (err) reject(err);
      else resolve(buffer);
    };
    const timer = setTimeout(() => {
      try {
        child.kill();
      } catch {
        /* already exited */
      }
      finish(new Error("PDF export timed out"));
    }, 30000);
    child.on("error", (err) => finish(err));
    child.on("close", () => {
      if (!fs.existsSync(pdfPath)) {
        const err = new Error("Could not create the PDF.");
        err.status = 503;
        finish(err);
        return;
      }
      try {
        finish(null, fs.readFileSync(pdfPath));
      } catch (err) {
        finish(err);
      }
    });
  });
}

function sendPdf(res, buffer, filenameBase) {
  const filename = `${String(filenameBase || "document").replace(/[^\w.-]+/g, "_")}.pdf`;
  res.setHeader("Content-Type", "application/pdf");
  res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
  return res.send(buffer);
}

module.exports = { htmlToPdfBuffer, sendPdf, findBrowser };
