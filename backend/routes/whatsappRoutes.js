const express = require("express");
const auth = require("../middleware/authMiddleware");
const wa = require("../services/whatsappBridge");
const session = require("../services/whatsappSession");
const inbox = require("../services/whatsappInbox");

const router = express.Router();

router.get("/webhook", (req, res) => {
  const mode = req.query["hub.mode"];
  const token = req.query["hub.verify_token"];
  const challenge = req.query["hub.challenge"];
  const expected = process.env.WHATSAPP_VERIFY_TOKEN || "";
  if (mode === "subscribe" && expected && token === expected) {
    return res.status(200).send(challenge);
  }
  return res.sendStatus(403);
});

router.post("/webhook", async (req, res) => {
  res.sendStatus(200);
  try {
    for (const event of wa.incomingEvents(req.body)) {
      await inbox.receiveFromPhone(event);
    }
  } catch (err) {
    console.error("WhatsApp webhook:", err.message);
  }
});

router.get("/session", auth, (_req, res) => {
  res.json({ success: true, data: session.snapshot() });
});

router.post("/session/logout", auth, async (_req, res) => {
  await session.logout();
  res.json({ success: true, data: session.snapshot() });
});

module.exports = router;
