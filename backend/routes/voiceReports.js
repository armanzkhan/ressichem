const express = require("express");
const crypto = require("crypto");
const mongoose = require("mongoose");

const Order = require("../models/Order");
const Invoice = require("../models/Invoice");
const Customer = require("../models/Customer");
const CustomerLedger = require("../models/CustomerLedger");
const User = require("../models/User");
const ProductionEntry = require("../models/ProductionEntry");
const PurchaseRequisition = require("../models/PurchaseRequisition");
const PurchaseOrder = require("../models/PurchaseOrder");
const ProcurementPayment = require("../models/ProcurementPayment");
const ProcurementSupplierInvoice = require("../models/ProcurementSupplierInvoice");
const QCResult = require("../models/QCResult");
const Complaint = require("../models/Complaint");
const NCR = require("../models/NCR");
const CAPA = require("../models/CAPA");
const Product = require("../models/Product");

const router = express.Router();
const TZ = "Asia/Karachi";
const PERIODS = new Set(["today", "yesterday", "this_week", "this_month", "last_month", "this_year"]);

function requireAgent(req, res, next) {
  const expected = Buffer.from(process.env.AGENT_TOKEN || "");
  const header = String(req.headers.authorization || "");
  const token = Buffer.from(header.startsWith("Bearer ") ? header.slice(7).trim() : "");
  const ok = expected.length > 0 && token.length === expected.length && crypto.timingSafeEqual(token, expected);
  if (!ok) {
    return res.status(401).json({
      speech: "Sorry, could not fetch this report right now.",
      error: "Unauthorized",
    });
  }
  next();
}

function fail(res, err) {
  const status = Number(err.status) || 500;
  return res.status(status).json({
    speech: "Sorry, could not fetch this report right now.",
    error: err.message || "Server error",
  });
}

function asyncRoute(handler) {
  return (req, res) => {
    Promise.resolve(handler(req, res)).catch((err) => {
      if (!err.status || err.status >= 500) console.error("voice report error:", err.message);
      fail(res, err);
    });
  };
}

function send(res, speech, data) {
  res.json({ speech, data, data_as_of: new Date().toISOString() });
}

function companyId(req) {
  return String(req.query.company_id || "RESSICHEM");
}

function karachiYmd(date) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const pick = (type) => Number(parts.find((part) => part.type === type).value);
  return { y: pick("year"), m: pick("month"), d: pick("day") };
}

function karachiMidnight(y, m, d) {
  return new Date(Date.UTC(y, m - 1, d, -5, 0, 0, 0));
}

function addDays(y, m, d, days) {
  const date = karachiMidnight(y, m, d);
  date.setUTCDate(date.getUTCDate() + days);
  return karachiYmd(date);
}

function weekdayIndex(date) {
  const name = new Intl.DateTimeFormat("en-US", { timeZone: TZ, weekday: "short" }).format(date);
  return { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 }[name];
}

function parseYmd(value, label) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value || ""))) {
    const err = new Error(`${label} must be YYYY-MM-DD`);
    err.status = 400;
    throw err;
  }
  const [y, m, d] = value.split("-").map(Number);
  return { y, m, d };
}

function rangeFromQuery(query, fallback = "this_month") {
  if (query.from || query.to) {
    const from = parseYmd(query.from, "from");
    const to = parseYmd(query.to, "to");
    const start = karachiMidnight(from.y, from.m, from.d);
    const endDay = addDays(to.y, to.m, to.d, 1);
    const end = karachiMidnight(endDay.y, endDay.m, endDay.d);
    if (end <= start) {
      const err = new Error("to must be on or after from");
      err.status = 400;
      throw err;
    }
    return { start, end, label: "Is period", key: "custom" };
  }

  const period = String(query.period || fallback);
  if (!PERIODS.has(period)) {
    const err = new Error("period must be today, yesterday, this_week, this_month, last_month, or this_year");
    err.status = 400;
    throw err;
  }

  const now = new Date();
  const today = karachiYmd(now);
  let startParts = today;
  let endParts = addDays(today.y, today.m, today.d, 1);
  let label = "Aaj";

  if (period === "yesterday") {
    startParts = addDays(today.y, today.m, today.d, -1);
    endParts = today;
    label = "Kal";
  } else if (period === "this_week") {
    const back = (weekdayIndex(now) + 6) % 7;
    startParts = addDays(today.y, today.m, today.d, -back);
    label = "Is week";
  } else if (period === "this_month") {
    startParts = { y: today.y, m: today.m, d: 1 };
    label = "Is month";
  } else if (period === "last_month") {
    const prev = today.m === 1 ? { y: today.y - 1, m: 12, d: 1 } : { y: today.y, m: today.m - 1, d: 1 };
    startParts = prev;
    endParts = { y: today.y, m: today.m, d: 1 };
    label = "Pichle month";
  } else if (period === "this_year") {
    startParts = { y: today.y, m: 1, d: 1 };
    label = "Is saal";
  }

  return {
    start: karachiMidnight(startParts.y, startParts.m, startParts.d),
    end: karachiMidnight(endParts.y, endParts.m, endParts.d),
    label,
    key: period,
  };
}

function between(range) {
  return { $gte: range.start, $lt: range.end };
}

function speakMoney(amount) {
  const n = Math.round(Math.abs(Number(amount) || 0));
  const sign = Number(amount) < 0 ? "minus " : "";
  let words = `${n} rupees`;
  if (n >= 10000000) {
    const crore = Math.floor(n / 10000000);
    const lakh = Math.floor((n % 10000000) / 100000);
    words = lakh ? `${crore} crore ${lakh} lakh rupees` : `${crore} crore rupees`;
  } else if (n >= 100000) {
    const lakh = Math.floor(n / 100000);
    const hazaar = Math.floor((n % 100000) / 1000);
    words = hazaar ? `${lakh} lakh ${hazaar} hazaar rupees` : `${lakh} lakh rupees`;
  } else if (n >= 1000) {
    const hazaar = Math.floor(n / 1000);
    const rest = n % 1000;
    words = rest ? `${hazaar} hazaar ${rest} rupees` : `${hazaar} hazaar rupees`;
  }
  return `${sign}${words}`;
}

function speakKg(amount) {
  const n = Math.round(Math.abs(Number(amount) || 0));
  if (n >= 1000) {
    const hazaar = Math.floor(n / 1000);
    const rest = n % 1000;
    return rest ? `${hazaar} hazaar ${rest} kg` : `${hazaar} hazaar kg`;
  }
  return `${n} kg`;
}

function limitOf(query, fallback = 5) {
  const n = Number(query.limit || fallback);
  if (!Number.isFinite(n) || n < 1) return fallback;
  return Math.min(Math.floor(n), 20);
}

function objectIdFromDate(date) {
  const seconds = Math.floor(date.getTime() / 1000).toString(16).padStart(8, "0");
  return new mongoose.Types.ObjectId(`${seconds}0000000000000000`);
}

function escapeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

const orderValue = { $ifNull: ["$finalTotal", "$total"] };

router.use("/api/v1", requireAgent);

router.get("/api/v1/status", (req, res) => {
  const connected = mongoose.connection.readyState === 1;
  send(res, connected ? "Voice reports ready hain." : "Database abhi connected nahi hai.", {
    ok: connected,
    database: connected ? "connected" : "disconnected",
  });
});

router.get(
  "/api/v1/brief",
  asyncRoute(async (req, res) => {
    const range = rangeFromQuery(req.query, "today");
    const company = companyId(req);
    const date = between(range);
    const [orders, production, openPr, openComplaints] = await Promise.all([
      Order.aggregate([
        { $match: { company_id: company, orderDate: date } },
        {
          $group: {
            _id: null,
            count: { $sum: 1 },
            sales: {
              $sum: {
                $cond: [{ $in: ["$status", ["cancelled", "rejected"]] }, 0, orderValue],
              },
            },
          },
        },
      ]),
      ProductionEntry.aggregate([
        { $match: { company_id: company, recordDate: date } },
        { $group: { _id: null, kg: { $sum: "$outputKg" }, batches: { $sum: 1 } } },
      ]),
      PurchaseRequisition.countDocuments({
        company_id: company,
        status: { $in: ["submitted", "partially_approved", "held"] },
      }),
      Complaint.countDocuments({
        company_id: company,
        isActive: { $ne: false },
        status: { $nin: ["CLOSED", "RESOLVED"] },
      }),
    ]);
    const count = orders[0]?.count || 0;
    const sales = orders[0]?.sales || 0;
    const kg = production[0]?.kg || 0;
    send(
      res,
      `${range.label} ${count} orders aaye, total ${speakMoney(sales)} ki sales hui, aur ${speakKg(kg)} production record hui. Open requisitions ${openPr} hain, aur ${openComplaints} complaints abhi open hain.`,
      {
        period: range.key,
        orders: count,
        sales,
        productionKg: kg,
        productionBatches: production[0]?.batches || 0,
        openRequisitions: openPr,
        openComplaints,
      }
    );
  })
);

router.get(
  "/api/v1/orders-report",
  asyncRoute(async (req, res) => {
    const range = rangeFromQuery(req.query);
    const match = { company_id: companyId(req), orderDate: between(range) };
    if (req.query.status) match.status = String(req.query.status);
    const [summary, byStatus, byDay] = await Promise.all([
      Order.aggregate([
        { $match: match },
        {
          $group: {
            _id: null,
            count: { $sum: 1 },
            sales: {
              $sum: { $cond: [{ $in: ["$status", ["cancelled", "rejected"]] }, 0, orderValue] },
            },
          },
        },
      ]),
      Order.aggregate([
        { $match: match },
        { $group: { _id: "$status", count: { $sum: 1 }, total: { $sum: orderValue } } },
        { $sort: { count: -1 } },
      ]),
      req.query.by === "day"
        ? Order.aggregate([
            { $match: match },
            {
              $group: {
                _id: { $dateToString: { format: "%Y-%m-%d", date: "$orderDate", timezone: TZ } },
                count: { $sum: 1 },
                total: { $sum: orderValue },
              },
            },
            { $sort: { _id: 1 } },
          ])
        : Promise.resolve(null),
    ]);
    const count = summary[0]?.count || 0;
    const sales = summary[0]?.sales || 0;
    send(res, `${range.label} ${count} orders aaye, total ${speakMoney(sales)} ki sales hui.`, {
      period: range.key,
      count,
      sales,
      byStatus: byStatus.map((row) => ({ status: row._id, count: row.count, total: row.total })),
      byDay: byDay ? byDay.map((row) => ({ date: row._id, count: row.count, total: row.total })) : undefined,
    });
  })
);

router.get(
  "/api/v1/revenue",
  asyncRoute(async (req, res) => {
    const range = rangeFromQuery(req.query);
    const [row] = await Invoice.aggregate([
      { $match: { company_id: companyId(req), invoiceDate: between(range), status: { $ne: "cancelled" } } },
      {
        $group: {
          _id: null,
          invoices: { $sum: 1 },
          invoiced: { $sum: "$total" },
          paid: { $sum: "$paidAmount" },
          remaining: { $sum: "$remainingAmount" },
        },
      },
    ]);
    const invoiced = row?.invoiced || 0;
    const paid = row?.paid || 0;
    const remaining = row?.remaining || 0;
    send(
      res,
      `${range.label} ${speakMoney(invoiced)} invoice hua, ${speakMoney(paid)} receive hua, aur ${speakMoney(remaining)} abhi due hai.`,
      { period: range.key, invoices: row?.invoices || 0, invoiced, paid, remaining }
    );
  })
);

router.get(
  "/api/v1/invoices-report",
  asyncRoute(async (req, res) => {
    const range = rangeFromQuery(req.query);
    const match = { company_id: companyId(req), invoiceDate: between(range) };
    if (req.query.status) match.status = String(req.query.status);
    const rows = await Invoice.aggregate([
      { $match: match },
      {
        $group: {
          _id: "$status",
          count: { $sum: 1 },
          total: { $sum: "$total" },
          remaining: { $sum: "$remainingAmount" },
        },
      },
    ]);
    const count = rows.reduce((sum, row) => sum + row.count, 0);
    const remaining = rows.reduce((sum, row) => sum + (row.remaining || 0), 0);
    const overdue = rows.find((row) => row._id === "overdue")?.count || 0;
    send(res, `${range.label} ${count} invoices bani, ${overdue} overdue hain, aur ${speakMoney(remaining)} due hai.`, {
      period: range.key,
      count,
      remaining,
      byStatus: rows.map((row) => ({
        status: row._id,
        count: row.count,
        total: row.total,
        remaining: row.remaining,
      })),
    });
  })
);

router.get(
  "/api/v1/top-customers",
  asyncRoute(async (req, res) => {
    const range = rangeFromQuery(req.query);
    const limit = limitOf(req.query, 5);
    const rows = await Order.aggregate([
      {
        $match: {
          company_id: companyId(req),
          orderDate: between(range),
          status: { $nin: ["cancelled", "rejected"] },
        },
      },
      { $group: { _id: "$customer", orders: { $sum: 1 }, total: { $sum: orderValue } } },
      { $sort: { total: -1 } },
      { $limit: limit },
      {
        $lookup: {
          from: Customer.collection.collectionName,
          localField: "_id",
          foreignField: "_id",
          as: "customer",
        },
      },
      { $unwind: { path: "$customer", preserveNullAndEmptyArrays: true } },
      {
        $project: {
          _id: 0,
          customerId: "$_id",
          name: { $ifNull: ["$customer.companyName", "Unknown"] },
          contactName: { $ifNull: ["$customer.contactName", ""] },
          orders: 1,
          total: 1,
        },
      },
    ]);
    const top = rows[0];
    const speech = top
      ? `Top customer ${top.name} hai, ${speakMoney(top.total)} ki total purchase ki hai.`
      : `${range.label} koi customer purchase nahi mili.`;
    send(res, speech, { period: range.key, customers: rows });
  })
);

router.get(
  "/api/v1/receivables",
  asyncRoute(async (req, res) => {
    const limit = limitOf(req.query, 5);
    const company = companyId(req);
    const [rows, totals] = await Promise.all([
      CustomerLedger.aggregate([
        { $match: { companyId: company, currentBalance: { $gt: 0 } } },
        { $sort: { currentBalance: -1 } },
        { $limit: limit },
        {
          $lookup: {
            from: Customer.collection.collectionName,
            localField: "customerId",
            foreignField: "_id",
            as: "customer",
          },
        },
        { $unwind: { path: "$customer", preserveNullAndEmptyArrays: true } },
        {
          $project: {
            _id: 0,
            customerId: 1,
            name: { $ifNull: ["$customer.companyName", "Unknown"] },
            balance: "$currentBalance",
            creditLimit: 1,
          },
        },
      ]),
      CustomerLedger.aggregate([
        { $match: { companyId: company, currentBalance: { $gt: 0 } } },
        { $group: { _id: null, total: { $sum: "$currentBalance" }, accounts: { $sum: 1 } } },
      ]),
    ]);
    const outstanding = totals[0]?.total || 0;
    const top = rows[0];
    const speech = top
      ? `Total receivable ${speakMoney(outstanding)} hai. Sab se zyada ${top.name} ke ${speakMoney(top.balance)} due hain.`
      : "Koi outstanding customer balance nahi hai.";
    send(res, speech, { outstanding, accounts: totals[0]?.accounts || 0, customers: rows });
  })
);

router.get(
  "/api/v1/customers-report",
  asyncRoute(async (req, res) => {
    const range = rangeFromQuery(req.query);
    const company = companyId(req);
    const [total, active, created] = await Promise.all([
      Customer.countDocuments({ company_id: company }),
      Customer.countDocuments({ company_id: company, status: "active" }),
      Customer.countDocuments({ company_id: company, createdAt: between(range) }),
    ]);
    send(res, `${range.label} ${created} new customers add hue. Total ${total} hain, jinme se ${active} active hain.`, {
      period: range.key,
      total,
      active,
      created,
    });
  })
);

router.get(
  "/api/v1/users-report",
  asyncRoute(async (req, res) => {
    const range = rangeFromQuery(req.query);
    const base = { company_id: companyId(req), isCustomer: { $ne: true } };
    const [total, active, created] = await Promise.all([
      User.countDocuments(base),
      User.countDocuments({ ...base, isActive: { $ne: false } }),
      User.countDocuments({
        ...base,
        _id: { $gte: objectIdFromDate(range.start), $lt: objectIdFromDate(range.end) },
      }),
    ]);
    send(res, `${range.label} ${created} new staff accounts bane. Total ${total} hain, jinme se ${active} active hain.`, {
      period: range.key,
      total,
      active,
      created,
    });
  })
);

router.get(
  "/api/v1/production-report",
  asyncRoute(async (req, res) => {
    const range = rangeFromQuery(req.query);
    const match = { company_id: companyId(req), recordDate: between(range) };
    if (req.query.department) match.department = String(req.query.department);
    if (req.query.factory) match.factory = String(req.query.factory);
    const [summary, byFactory] = await Promise.all([
      ProductionEntry.aggregate([
        { $match: match },
        {
          $group: {
            _id: null,
            batches: { $sum: 1 },
            outputKg: { $sum: "$outputKg" },
            wastageKg: { $sum: "$wastageKg" },
            rejectedKg: { $sum: "$rejectedKg" },
          },
        },
      ]),
      ProductionEntry.aggregate([
        { $match: match },
        { $group: { _id: { factory: "$factory", department: "$department" }, batches: { $sum: 1 }, outputKg: { $sum: "$outputKg" } } },
        { $sort: { outputKg: -1 } },
      ]),
    ]);
    const outputKg = summary[0]?.outputKg || 0;
    const batches = summary[0]?.batches || 0;
    const wastageKg = summary[0]?.wastageKg || 0;
    const where = [req.query.factory, req.query.department].filter(Boolean).join(" ");
    send(
      res,
      `${range.label}${where ? ` ${where} pe` : ""} ${speakKg(outputKg)} production hui, ${batches} batches, wastage ${speakKg(wastageKg)}.`,
      {
        period: range.key,
        batches,
        outputKg,
        wastageKg,
        rejectedKg: summary[0]?.rejectedKg || 0,
        byFactory: byFactory.map((row) => ({
          factory: row._id.factory,
          department: row._id.department,
          batches: row.batches,
          outputKg: row.outputKg,
        })),
      }
    );
  })
);

router.get(
  "/api/v1/procurement-report",
  asyncRoute(async (req, res) => {
    const range = rangeFromQuery(req.query);
    const company = companyId(req);
    const created = between(range);
    const prMatch = { company_id: company, createdAt: created };
    const poMatch = { company_id: company, isActive: { $ne: false }, createdAt: created };
    if (req.query.status) {
      prMatch.status = String(req.query.status);
      poMatch.status = String(req.query.status);
    }
    const [requisitions, purchaseOrders] = await Promise.all([
      PurchaseRequisition.aggregate([
        { $match: prMatch },
        { $group: { _id: "$status", count: { $sum: 1 }, total: { $sum: "$total" } } },
      ]),
      PurchaseOrder.aggregate([
        { $match: poMatch },
        { $group: { _id: { status: "$status", currency: "$currency" }, count: { $sum: 1 }, total: { $sum: "$total" } } },
      ]),
    ]);
    const prCount = requisitions.reduce((sum, row) => sum + row.count, 0);
    const poCount = purchaseOrders.reduce((sum, row) => sum + row.count, 0);
    send(res, `${range.label} ${prCount} requisitions aur ${poCount} purchase orders bane.`, {
      period: range.key,
      requisitions: { count: prCount, byStatus: requisitions.map((row) => ({ status: row._id, count: row.count, total: row.total })) },
      purchaseOrders: {
        count: poCount,
        byStatus: purchaseOrders.map((row) => ({
          status: row._id.status,
          currency: row._id.currency,
          count: row.count,
          total: row.total,
        })),
      },
    });
  })
);

router.get(
  "/api/v1/payables",
  asyncRoute(async (req, res) => {
    const range = rangeFromQuery(req.query);
    const company = companyId(req);
    const [openInvoices, paid] = await Promise.all([
      ProcurementSupplierInvoice.aggregate([
        { $match: { company_id: company, status: { $nin: ["paid", "cancelled"] } } },
        {
          $group: {
            _id: "$currency",
            count: { $sum: 1 },
            total: { $sum: "$total" },
            paid: { $sum: "$amountPaid" },
          },
        },
      ]),
      ProcurementPayment.aggregate([
        { $match: { company_id: company, status: "posted", paymentDate: between(range) } },
        { $group: { _id: "$currency", count: { $sum: 1 }, amount: { $sum: "$amount" } } },
      ]),
    ]);
    const openCount = openInvoices.reduce((sum, row) => sum + row.count, 0);
    const pkrDue = openInvoices
      .filter((row) => String(row._id || "PKR").toUpperCase() === "PKR")
      .reduce((sum, row) => sum + Math.max(0, (row.total || 0) - (row.paid || 0)), 0);
    send(
      res,
      `${openCount} supplier invoices abhi open hain. Pakistani rupee due ${speakMoney(pkrDue)} hai.`,
      {
        period: range.key,
        openInvoices: openInvoices.map((row) => ({
          currency: row._id,
          count: row.count,
          total: row.total,
          paid: row.paid,
          due: Math.max(0, (row.total || 0) - (row.paid || 0)),
        })),
        payments: paid.map((row) => ({ currency: row._id, count: row.count, amount: row.amount })),
      }
    );
  })
);

router.get(
  "/api/v1/qc-report",
  asyncRoute(async (req, res) => {
    const range = rangeFromQuery(req.query);
    const match = { company_id: companyId(req), isActive: { $ne: false }, testDate: between(range) };
    if (req.query.module) match.module = String(req.query.module);
    if (req.query.status) match.status = String(req.query.status);
    const rows = await QCResult.aggregate([
      { $match: match },
      { $group: { _id: "$status", count: { $sum: 1 } } },
    ]);
    const count = rows.reduce((sum, row) => sum + row.count, 0);
    const approved = rows.find((row) => row._id === "approved")?.count || 0;
    const rejected = rows.find((row) => row._id === "rejected")?.count || 0;
    send(res, `${range.label} ${count} QC results aaye, ${approved} approved aur ${rejected} rejected.`, {
      period: range.key,
      count,
      byStatus: rows.map((row) => ({ status: row._id, count: row.count })),
    });
  })
);

router.get(
  "/api/v1/complaints-report",
  asyncRoute(async (req, res) => {
    const range = rangeFromQuery(req.query);
    const match = { company_id: companyId(req), isActive: { $ne: false }, receivedDate: between(range) };
    if (req.query.status) match.status = String(req.query.status);
    const rows = await Complaint.aggregate([
      { $match: match },
      { $group: { _id: "$status", count: { $sum: 1 } } },
    ]);
    const count = rows.reduce((sum, row) => sum + row.count, 0);
    const open = rows
      .filter((row) => !["CLOSED", "RESOLVED"].includes(row._id))
      .reduce((sum, row) => sum + row.count, 0);
    send(res, `${range.label} ${count} complaints aayi, jinme se ${open} abhi open hain.`, {
      period: range.key,
      count,
      open,
      byStatus: rows.map((row) => ({ status: row._id, count: row.count })),
    });
  })
);

router.get(
  "/api/v1/quality-actions",
  asyncRoute(async (req, res) => {
    const range = rangeFromQuery(req.query);
    const company = companyId(req);
    const [ncrOpen, capaOpen, ncrRaised, capaRaised] = await Promise.all([
      NCR.countDocuments({ company_id: company, isActive: { $ne: false }, status: { $nin: ["CLOSED", "CANCELLED"] } }),
      CAPA.countDocuments({ company_id: company, status: { $nin: ["CLOSED", "REJECTED"] } }),
      NCR.countDocuments({ company_id: company, detectedDate: between(range) }),
      CAPA.countDocuments({ company_id: company, identifiedDate: between(range) }),
    ]);
    send(
      res,
      `${ncrOpen} NCR aur ${capaOpen} CAPA abhi open hain. ${range.label} ${ncrRaised} NCR aur ${capaRaised} CAPA raise hue.`,
      { period: range.key, ncrOpen, capaOpen, ncrRaised, capaRaised }
    );
  })
);

router.get(
  "/api/v1/search",
  asyncRoute(async (req, res) => {
    const q = String(req.query.q || "").trim();
    if (q.length < 2) {
      const err = new Error("q must be at least 2 characters");
      err.status = 400;
      throw err;
    }
    const company = companyId(req);
    const rx = new RegExp(escapeRegex(q), "i");
    const limit = limitOf(req.query, 5);
    const [orders, invoices, customers, batches, requisitions, products] = await Promise.all([
      Order.find({ company_id: company, orderNumber: rx }).select("orderNumber status total finalTotal orderDate").limit(limit).lean(),
      Invoice.find({ company_id: company, $or: [{ invoiceNumber: rx }, { customerName: rx }] })
        .select("invoiceNumber customerName status total invoiceDate")
        .limit(limit)
        .lean(),
      Customer.find({ company_id: company, $or: [{ companyName: rx }, { contactName: rx }, { phone: rx }] })
        .select("companyName contactName phone status")
        .limit(limit)
        .lean(),
      ProductionEntry.find({ company_id: company, $or: [{ batchNumber: rx }, { grade: rx }] })
        .select("batchNumber grade department factory outputKg recordDate")
        .limit(limit)
        .lean(),
      PurchaseRequisition.find({ company_id: company, $or: [{ requisitionNumber: rx }, { subject: rx }] })
        .select("requisitionNumber subject status total")
        .limit(limit)
        .lean(),
      Product.find({ company_id: company, name: rx }).select("name").limit(limit).lean(),
    ]);
    const found = orders.length + invoices.length + customers.length + batches.length + requisitions.length + products.length;
    const first =
      customers[0]?.companyName ||
      invoices[0]?.customerName ||
      orders[0]?.orderNumber ||
      batches[0]?.batchNumber ||
      requisitions[0]?.requisitionNumber ||
      products[0]?.name;
    send(
      res,
      found ? `${found} results mile. Pehla match ${first} hai.` : `${q} ke against koi record nahi mila.`,
      { q, orders, invoices, customers, batches, requisitions, products }
    );
  })
);

module.exports = router;
