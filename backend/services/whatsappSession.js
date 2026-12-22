const fs = require("fs");
const path = require("path");
const QRCode = require("qrcode");
const inbox = require("./whatsappInbox");
const { normalizePhone } = require("./whatsappBridge");

const authDir = path.join(__dirname, "..", "data", "wa-auth");
let sock = null;
let qrDataUrl = "";
let linkedPhone = "";
let starting = null;
let status = "starting";

function isOpen() {
  return status === "open" && Boolean(sock);
}

function snapshot() {
  return {
    linked: isOpen(),
    status,
    qr: isOpen() ? "" : qrDataUrl,
    phone: linkedPhone ? `+${linkedPhone}` : "",
  };
}

function messageText(message) {
  if (!message) return "";
  return (
    message.conversation ||
    message.extendedTextMessage?.text ||
    message.imageMessage?.caption ||
    message.videoMessage?.caption ||
    message.documentMessage?.caption ||
    message.buttonsResponseMessage?.selectedDisplayText ||
    message.listResponseMessage?.title ||
    ""
  );
}

function messageKind(message) {
  if (!message) return "text";
  if (message.imageMessage) return "image";
  if (message.videoMessage) return "video";
  if (message.audioMessage) return "audio";
  if (message.documentMessage) return "document";
  return "text";
}

async function onIncoming(msg, downloadMediaMessage) {
  const remote = String(msg.key?.remoteJid || "");
  if (!remote || remote.endsWith("@g.us") || remote === "status@broadcast" || remote.includes("newsletter")) return;
  if (msg.key?.fromMe) return;
  const phone = normalizePhone(remote.split("@")[0]);
  if (!phone) return;
  const kind = messageKind(msg.message);
  let buffer = null;
  let mimeType = "";
  let fileName = "";
  if (kind !== "text") {
    try {
      buffer = await downloadMediaMessage(msg, "buffer", {});
      const part = msg.message?.[`${kind}Message`] || {};
      mimeType = part.mimetype || "";
      fileName = part.fileName || "";
    } catch {
      buffer = null;
    }
  }
  const name = msg.pushName || "";
  await inbox.receiveFromPhone({
    phone,
    name,
    text: messageText(msg.message),
    messageType: kind,
    waId: msg.key?.id || "",
    buffer,
    mimeType,
    fileName,
  });
}

async function start() {
  if (starting) return starting;
  starting = (async () => {
    fs.mkdirSync(authDir, { recursive: true });
    const baileys = await import("@whiskeysockets/baileys");
    const pino = (await import("pino")).default;
    const makeWASocket = baileys.default;
    const { state, saveCreds } = await baileys.useMultiFileAuthState(authDir);
    const logger = pino({ level: "silent" });
    sock = makeWASocket({
      auth: state,
      logger,
      printQRInTerminal: false,
      browser: baileys.Browsers.macOS("Chrome"),
    });
    sock.ev.on("creds.update", saveCreds);
    sock.ev.on("connection.update", async (update) => {
      if (update.qr) {
        status = "qr";
        qrDataUrl = await QRCode.toDataURL(update.qr);
        console.log("WhatsApp QR is ready. Open the green chat and scan it.");
      }
      if (update.connection === "open") {
        status = "open";
        qrDataUrl = "";
        linkedPhone = normalizePhone(sock.user?.id || "");
        console.log("WhatsApp linked.");
      }
      if (update.connection === "close") {
        const code = update.lastDisconnect?.error?.output?.statusCode;
        const loggedOut = code === baileys.DisconnectReason.loggedOut;
        status = loggedOut ? "logged_out" : "closed";
        sock = null;
        starting = null;
        if (!loggedOut) setTimeout(() => start().catch(() => undefined), 3000);
      }
    });
    sock.ev.on("messages.upsert", async ({ messages }) => {
      for (const msg of messages || []) {
        try {
          await onIncoming(msg, baileys.downloadMediaMessage);
        } catch (err) {
          console.error("WhatsApp incoming:", err.message);
        }
      }
    });
  })().catch((err) => {
    status = "error";
    starting = null;
    console.error("WhatsApp session:", err.message);
  });
  return starting;
}

async function send({ to, text, filePath, mimeType, fileName }) {
  if (!isOpen()) {
    return { ok: false, error: "WhatsApp is not connected. Open the green chat and scan the QR code." };
  }
  const phone = normalizePhone(to);
  if (!phone) return { ok: false, error: "That is not a WhatsApp number" };
  const jid = `${phone}@s.whatsapp.net`;
  const mime = String(mimeType || "").toLowerCase();
  let content;
  if (filePath && fs.existsSync(filePath)) {
    const data = fs.readFileSync(filePath);
    if (mime.startsWith("image/")) content = { image: data, caption: text || undefined };
    else if (mime.startsWith("video/")) content = { video: data, caption: text || undefined };
    else if (mime.startsWith("audio/")) content = { audio: data, mimetype: mimeType || "audio/ogg; codecs=opus", ptt: true };
    else content = { document: data, mimetype: mimeType || "application/octet-stream", fileName: fileName || "file", caption: text || undefined };
  } else {
    const body = String(text || "").trim();
    if (!body) return { ok: false, error: "Nothing to send on WhatsApp" };
    content = { text: body.slice(0, 4000) };
  }
  const sent = await sock.sendMessage(jid, content);
  return { ok: true, id: sent?.key?.id || "" };
}

async function logout() {
  try {
    if (sock) await sock.logout();
  } catch {
    /* already closed */
  }
  sock = null;
  qrDataUrl = "";
  linkedPhone = "";
  status = "logged_out";
  starting = null;
  fs.rmSync(authDir, { recursive: true, force: true });
  start().catch(() => undefined);
}

module.exports = { start, send, logout, isOpen, snapshot };
