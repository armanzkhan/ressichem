const crypto = require("crypto");

const token = crypto.randomBytes(32).toString("hex");
console.log(token);
console.log("Paste this into backend/.env as AGENT_TOKEN=...");
