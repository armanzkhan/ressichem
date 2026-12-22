const SHIFT_START = 9 * 60;
const GRACE = 15;
const SHIFT_END = 17 * 60 + 30;
const STANDARD = SHIFT_END - SHIFT_START;

function localToday() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Karachi" }).format(new Date());
}

function localTime() {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Karachi",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(new Date());
  const hour = parts.find((part) => part.type === "hour")?.value || "00";
  const minute = parts.find((part) => part.type === "minute")?.value || "00";
  return `${hour}:${minute}`;
}

function minutesOf(value) {
  const match = String(value || "").match(/^(\d{1,2}):(\d{2})$/);
  if (!match) return null;
  const hours = Number(match[1]);
  const mins = Number(match[2]);
  if (hours > 23 || mins > 59) return null;
  return hours * 60 + mins;
}

function dayKey(value) {
  const text = String(value || "").slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(text) ? text : "";
}

function addDays(iso, days) {
  const date = new Date(`${iso}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function addMonths(iso, months) {
  const date = new Date(`${iso}T00:00:00Z`);
  date.setUTCMonth(date.getUTCMonth() + months);
  return date.toISOString().slice(0, 10);
}

function addYears(iso, years) {
  const date = new Date(`${iso}T00:00:00Z`);
  date.setUTCFullYear(date.getUTCFullYear() + years);
  return date.toISOString().slice(0, 10);
}

function eachDate(from, to) {
  const dates = [];
  let cursor = from;
  while (cursor && to && cursor <= to) {
    dates.push(cursor);
    cursor = addDays(cursor, 1);
    if (dates.length > 366) break;
  }
  return dates;
}

function measure(checkIn, checkOut) {
  const start = minutesOf(checkIn);
  const end = minutesOf(checkOut);
  const lateMinutes = start != null && start > SHIFT_START + GRACE ? start - (SHIFT_START + GRACE) : 0;
  const earlyMinutes = end != null && end < SHIFT_END ? SHIFT_END - end : 0;
  const workedMinutes = start != null && end != null && end > start ? end - start : 0;
  const overtimeMinutes = workedMinutes > STANDARD ? workedMinutes - STANDARD : 0;
  return { lateMinutes, earlyMinutes, workedMinutes, overtimeMinutes };
}

module.exports = {
  SHIFT_START,
  GRACE,
  SHIFT_END,
  localToday,
  localTime,
  minutesOf,
  dayKey,
  addDays,
  addMonths,
  addYears,
  eachDate,
  measure,
};
