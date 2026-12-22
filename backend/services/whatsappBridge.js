const fs = require("fs");
const path = require("path");

const GRAPH = "https://graph.facebook.com/v21.0";

function normalizePhone(input) {
  let digits = String(input || "").replace(/\D/g, "");
  if (digits.startsWith("00")) digits = digits.slice(2);
  if (digits.length === 11 && digits.startsWith("0")) digits = `92${digits.slice(1)}`;
  if (digits.length === 10 && digits.startsWith("3")) digits = `92${digits}`;
  if (digits.length < 10 || digits.length > 15) return "";
  return digits;
}

function displayPhone(phone) {
  const digits = normalizePhone(phone);
  return digits ? `+${digits}` : "";
}

function senderId(phone) {
  return `wa:${normalizePhone(phone)}`;
}

function isConfigured() {
  return Boolean(process.env.WHATSAPP_TOKEN && process.env.WHATSAPP_PHONE_ID);
}

function uniqueContacts(list) {
  const out = [];
  const seen = new Set();
  for (const item of Array.isArray(list) ? list : []) {
    const raw = typeof item === "string" ? item : item?.phone;
    const phone = normalizePhone(raw);
    if (!phone || seen.has(phone)) continue;
    seen.add(phone);
    const name = String((typeof item === "object" && item?.name) || "").trim();
    out.push({ phone, name: name || displayPhone(phone) });
  }
  return out;
}

async function graphError(response) {
  const body = await response.json().catch(() => ({}));
  const message = body?.error?.message || `WhatsApp returned ${response.status}`;
  return String(message).slice(0, 300);
}

async function send({ to, text, filePath, mimeType, fileName }) {
  const phone = normalizePhone(to);
  if (!phone) return { ok: false, error: "That is not a WhatsApp number" };
  const session = require("./whatsappSession");
  if (session.isOpen()) {
    return session.send({ to: phone, text, filePath, mimeType, fileName });
  }
  if (!isConfigured()) {
    return {
      ok: false,
      error: "WhatsApp is not connected. Open the green chat and scan the QR with the company WhatsApp.",
    };
  }
  const token = process.env.WHATSAPP_TOKEN;
  const phoneId = process.env.WHATSAPP_PHONE_ID;
  const headers = { Authorization: `Bearer ${token}` };

  let payload;
  if (filePath && fs.existsSync(filePath)) {
    const form = new FormData();
    form.append("messaging_product", "whatsapp");
    form.append("type", mimeType || "application/octet-stream");
    const bytes = fs.readFileSync(filePath);
    form.append("file", new Blob([bytes], { type: mimeType || "application/octet-stream" }), fileName || path.basename(filePath));
    const uploaded = await fetch(`${GRAPH}/${phoneId}/media`, { method: "POST", headers, body: form });
    if (!uploaded.ok) return { ok: false, error: await graphError(uploaded) };
    const media = await uploaded.json();
    const mime = String(mimeType || "").toLowerCase();
    const kind = mime.startsWith("image/")
      ? "image"
      : mime.startsWith("video/")
        ? "video"
        : mime.startsWith("audio/")
          ? "audio"
          : "document";
    payload = {
      messaging_product: "whatsapp",
      to: phone,
      type: kind,
      [kind]: {
        id: media.id,
        ...(kind === "document" ? { filename: fileName || "file" } : {}),
        ...(kind === "audio" ? { voice: true } : {}),
        ...(text && kind !== "audio" ? { caption: text.slice(0, 1000) } : {}),
      },
    };
  } else {
    const body = String(text || "").trim();
    if (!body) return { ok: false, error: "Nothing to send on WhatsApp" };
    payload = {
      messaging_product: "whatsapp",
      to: phone,
      type: "text",
      text: { body: body.slice(0, 4000) },
    };
  }

  const response = await fetch(`${GRAPH}/${phoneId}/messages`, {
    method: "POST",
    headers: { ...headers, "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!response.ok) return { ok: false, error: await graphError(response) };
  const data = await response.json();
  return { ok: true, id: data?.messages?.[0]?.id || "" };
}

function incomingEvents(body) {
  const events = [];
  for (const entry of body?.entry || []) {
    for (const change of entry?.changes || []) {
      const value = change?.value || {};
      const names = new Map();
      for (const contact of value.contacts || []) {
        if (contact.wa_id) names.set(String(contact.wa_id), contact.profile?.name || "");
      }
      for (const message of value.messages || []) {
        const phone = normalizePhone(message.from);
        if (!phone) continue;
        let text = "";
        let messageType = "text";
        if (message.type === "text") text = message.text?.body || "";
        else if (message.type === "button") text = message.button?.text || "";
        else if (message.type === "interactive") {
          text = message.interactive?.button_reply?.title || message.interactive?.list_reply?.title || "";
        } else if (["image", "video", "audio", "document", "sticker"].includes(message.type)) {
          messageType = message.type === "sticker" ? "image" : message.type;
          text = message[message.type]?.caption || "";
        } else {
          text = message.type ? `[${message.type}]` : "";
        }
        events.push({
          phone,
          name: names.get(String(message.from)) || names.get(phone) || "",
          text,
          messageType,
          waId: message.id || "",
          mediaId: message[message.type]?.id || "",
          mimeType: message[message.type]?.mime_type || "",
          fileName: message[message.type]?.filename || "",
        });
      }
    }
  }
  return events;
}

async function downloadMedia(mediaId) {
  if (!mediaId || !process.env.WHATSAPP_TOKEN) return null;
  const meta = await fetch(`${GRAPH}/${mediaId}`, {
    headers: { Authorization: `Bearer ${process.env.WHATSAPP_TOKEN}` },
  });
  if (!meta.ok) return null;
  const info = await meta.json();
  if (!info.url) return null;
  const file = await fetch(info.url, {
    headers: { Authorization: `Bearer ${process.env.WHATSAPP_TOKEN}` },
  });
  if (!file.ok) return null;
  const dir = path.join(__dirname, "..", "uploads", "chat");
  fs.mkdirSync(dir, { recursive: true });
  const ext = path.extname(info.filename || "") || "";
  const filename = `wa-${Date.now()}-${Math.random().toString(36).slice(2, 8)}${ext}`;
  fs.writeFileSync(path.join(dir, filename), Buffer.from(await file.arrayBuffer()));
  return {
    url: `/uploads/chat/${filename}`,
    name: info.filename || filename,
    mimeType: info.mime_type || "",
    size: Number(info.file_size) || 0,
  };
}

module.exports = {
  normalizePhone,
  displayPhone,
  senderId,
  isConfigured,
  uniqueContacts,
  send,
  incomingEvents,
  downloadMedia,
};
