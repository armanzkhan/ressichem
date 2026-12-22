const fs = require("fs");
const path = require("path");
const ChatConversation = require("../models/ChatConversation");
const ChatMessage = require("../models/ChatMessage");
const User = require("../models/User");
const realtimeService = require("../services/realtimeService");
const wa = require("./whatsappBridge");

async function staffForNewChat(company_id) {
  const users = await User.find({ company_id, isActive: { $ne: false } })
    .select("user_id email firstName lastName role")
    .limit(30)
    .lean();
  return users.map((user) => ({
    userId: String(user.user_id || user._id),
    mongoId: user._id,
    email: user.email || "",
    name: [user.firstName, user.lastName].filter(Boolean).join(" ").trim() || user.email || "Staff",
    role: user.role || "",
    membership: "member",
    joinedAt: new Date(),
  }));
}

function saveBuffer(buffer, originalName, mimeType) {
  const dir = path.join(__dirname, "..", "uploads", "chat");
  fs.mkdirSync(dir, { recursive: true });
  const ext = path.extname(originalName || "") || "";
  const filename = `wa-${Date.now()}-${Math.random().toString(36).slice(2, 8)}${ext}`;
  fs.writeFileSync(path.join(dir, filename), buffer);
  return {
    url: `/uploads/chat/${filename}`,
    name: originalName || filename,
    mimeType: mimeType || "",
    size: buffer.length,
  };
}

async function receiveFromPhone(event) {
  const phone = wa.normalizePhone(event.phone);
  if (!phone) return;
  if (event.waId) {
    const duplicate = await ChatMessage.findOne({ "whatsapp.waId": event.waId }).select("_id").lean();
    if (duplicate) return;
  }
  let conv = await ChatConversation.findOne({
    isActive: true,
    "externalContacts.phone": phone,
  }).sort({ updatedAt: -1 });
  if (!conv) {
    const participants = await staffForNewChat("RESSICHEM");
    if (!participants.length) return;
    const unreadBy = {};
    for (const person of participants) unreadBy[person.userId] = 0;
    conv = await ChatConversation.create({
      company_id: "RESSICHEM",
      type: "direct",
      name: event.name || wa.displayPhone(phone),
      participants,
      participantUserIds: participants.map((person) => person.userId),
      externalContacts: [{ phone, name: event.name || wa.displayPhone(phone) }],
      createdBy: participants[0].userId,
      unreadBy,
    });
  }
  let attachment = event.attachment || null;
  if (!attachment && event.buffer) {
    const saved = saveBuffer(event.buffer, event.fileName, event.mimeType);
    attachment = {
      ...saved,
      kind: ["image", "video", "audio", "document"].includes(event.messageType) ? event.messageType : "document",
    };
  }
  if (!attachment && event.mediaId) {
    const saved = await wa.downloadMedia(event.mediaId);
    if (saved) {
      attachment = {
        ...saved,
        kind: ["image", "video", "audio", "document"].includes(event.messageType) ? event.messageType : "document",
      };
    }
  }
  const text = event.text || (attachment ? attachment.name : "");
  if (!text && !attachment) return;
  const known = (conv.externalContacts || []).find((item) => item.phone === phone);
  const senderName = known?.name || event.name || wa.displayPhone(phone);
  const message = await ChatMessage.create({
    company_id: conv.company_id,
    conversationId: conv._id,
    senderUserId: wa.senderId(phone),
    senderName,
    text,
    messageType: attachment?.kind || "text",
    attachment,
    whatsapp: { status: "received", waId: event.waId || "" },
  });
  conv.lastMessage = { text, senderUserId: message.senderUserId, senderName, at: message.createdAt };
  if (!conv.unreadBy) conv.unreadBy = new Map();
  for (const id of conv.participantUserIds || []) {
    conv.unreadBy.set(id, Number(conv.unreadBy.get(id) || 0) + 1);
  }
  if (conv.hiddenFor?.length) conv.hiddenFor = [];
  await conv.save();
  const payload = {
    type: "chat_message",
    message: {
      _id: String(message._id),
      conversationId: String(conv._id),
      senderUserId: message.senderUserId,
      senderName,
      text,
      messageType: message.messageType,
      attachment: attachment
        ? { url: attachment.url, name: attachment.name, mimeType: attachment.mimeType, size: attachment.size, kind: attachment.kind }
        : null,
      whatsappStatus: "received",
      createdAt: message.createdAt,
    },
    conversationId: String(conv._id),
  };
  for (const id of conv.participantUserIds || []) {
    realtimeService.sendToUser(String(id), payload);
    realtimeService.sendToUser(String(id), {
      type: "chat_conversation_updated",
      conversation: {
        _id: String(conv._id),
        name: conv.type === "group" ? conv.name : senderName,
        type: conv.type,
        lastMessage: conv.lastMessage,
        externalContacts: conv.externalContacts,
        unreadCount: Number(conv.unreadBy.get(id) || 0),
      },
    });
  }
}

module.exports = { receiveFromPhone };
