import { getBackendUrl } from "./getBackendUrl";

export type HrRole = "master" | "employee";

export type HrEmployee = {
  _id: string;
  employeeCode: string;
  empNo?: string;
  site?: "hub" | "lahore" | "site";
  unit?: string;
  firstName: string;
  lastName: string;
  fatherName?: string;
  department: string;
  designation: string;
  email: string;
  phone: string;
  picture: string;
  documents: { name: string; url: string }[];
  cnic: string;
  cnicExpiry?: string;
  licenseExpiry?: string;
  address: string;
  newAddress?: string;
  phoneAlt?: string;
  companyPhone?: string;
  dateOfBirth: string;
  emergencyName: string;
  emergencyPhone: string;
  maritalStatus?: string;
  familyDetails?: string;
  familyUpdate?: string;
  remarks?: string;
  employmentStatus?: string;
  joinDate: string;
  probationEnd: string;
  status: "probation" | "confirmed" | "inactive";
  leaveBalance: { annual: number; casual: number; sick: number };
  mustChangePassword?: boolean;
};

export type HrAttendance = {
  _id: string;
  employeeCode: string;
  date: string;
  checkIn: string;
  checkOut: string;
  status: string;
  source: string;
  lateMinutes: number;
  earlyMinutes: number;
  overtimeMinutes: number;
  workedMinutes: number;
};

export type HrLeave = {
  _id: string;
  employeeCode: string;
  employeeName: string;
  type: "annual" | "casual" | "sick";
  from: string;
  to: string;
  days: number;
  reason: string;
  status: "pending" | "approved" | "rejected";
  reviewerName: string;
  reviewNote: string;
};

export type HrPolicy = { _id: string; title: string; body: string };

function authHeaders(json = true): Record<string, string> {
  const token = typeof window !== "undefined" ? localStorage.getItem("token") : null;
  const company = typeof window !== "undefined" ? localStorage.getItem("company_id") || "RESSICHEM" : "RESSICHEM";
  const headers: Record<string, string> = { "x-company-id": company };
  if (json) headers["Content-Type"] = "application/json";
  if (token) headers.Authorization = `Bearer ${token}`;
  return headers;
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const response = await fetch(`${getBackendUrl()}${path}`, {
    ...options,
    cache: "no-store",
    headers: { ...authHeaders(true), ...(options.headers || {}) },
  });
  const json = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error((json as { message?: string }).message || `Request failed (${response.status})`);
  return json as T;
}

export function hrRole(): HrRole {
  return localStorage.getItem("hrRole") === "employee" ? "employee" : "master";
}

export const hrApi = {
  dashboard: () => request<{ success: boolean; data: Record<string, unknown> }>("/api/hr/dashboard"),
  notices: () =>
    request<{ success: boolean; data: { probation: { employeeCode: string; name: string; date: string }[]; fiveYear: { employeeCode: string; name: string; date: string }[]; policies: HrPolicy[] } }>(
      "/api/hr/notices"
    ),
  employees: () => request<{ success: boolean; data: HrEmployee[] }>("/api/hr/employees"),
  createEmployee: async (form: FormData) => {
    const response = await fetch(`${getBackendUrl()}/api/hr/employees`, {
      method: "POST",
      headers: authHeaders(false),
      body: form,
    });
    const json = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error((json as { message?: string }).message || "Could not create the employee");
    return json as { success: boolean; data: HrEmployee; login: { employeeCode: string; temporaryPassword: string } };
  },
  attendance: (query = "") => request<{ success: boolean; data: HrAttendance[] }>(`/api/hr/attendance${query}`),
  markAttendance: (body: { employeeCode: string; date: string; checkIn: string; checkOut: string }) =>
    request("/api/hr/attendance", { method: "POST", body: JSON.stringify(body) }),
  clock: () => request<{ success: boolean; action: "in" | "out"; data: HrAttendance }>("/api/hr/attendance/clock", { method: "POST", body: "{}" }),
  profile: () => request<{ success: boolean; data: { hrRole: string; employee?: HrEmployee; email?: string; name?: string } }>("/api/hr/profile"),
  updateProfile: (body: { phone: string; email: string; address: string; emergencyName: string; emergencyPhone: string }) =>
    request<{ success: boolean; data: HrEmployee }>("/api/hr/profile", { method: "PUT", body: JSON.stringify(body) }),
  changePassword: (currentPassword: string, newPassword: string) =>
    request<{ success: boolean; message: string }>("/api/hr/password", { method: "POST", body: JSON.stringify({ currentPassword, newPassword }) }),
  leave: () => request<{ success: boolean; data: HrLeave[] }>("/api/hr/leave"),
  applyLeave: (body: { type: string; from: string; to: string; reason: string }) =>
    request("/api/hr/leave", { method: "POST", body: JSON.stringify(body) }),
  reviewLeave: (id: string, decision: "approved" | "rejected", note: string) =>
    request(`/api/hr/leave/${id}/review`, { method: "POST", body: JSON.stringify({ decision, note }) }),
  policies: () => request<{ success: boolean; data: HrPolicy[] }>("/api/hr/policies"),
  savePolicy: (title: string, body: string) => request("/api/hr/policies", { method: "POST", body: JSON.stringify({ title, body }) }),
  exportFile: async (kind: "employees" | "policies" | "attendance" | "leave" | "report", format: "xlsx" | "csv", query = "") => {
    const extra = query ? `&${query.replace(/^\?/, "")}` : "";
    const response = await fetch(`${getBackendUrl()}/api/hr/export?kind=${kind}&format=${format}${extra}`, { headers: authHeaders(false), cache: "no-store" });
    if (!response.ok) {
      const json = await response.json().catch(() => ({}));
      throw new Error((json as { message?: string }).message || "Export failed");
    }
    const blob = await response.blob();
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `hr-${kind}.${format}`;
    link.click();
    URL.revokeObjectURL(url);
  },
  importTemplate: async (kind: "employees" | "policies" | "attendance" | "leave", format: "xlsx" | "csv") => {
    const response = await fetch(`${getBackendUrl()}/api/hr/import-template?kind=${kind}&format=${format}`, { headers: authHeaders(false), cache: "no-store" });
    if (!response.ok) {
      const json = await response.json().catch(() => ({}));
      throw new Error((json as { message?: string }).message || "Download failed");
    }
    const blob = await response.blob();
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `hr-${kind}.${format}`;
    link.click();
    URL.revokeObjectURL(url);
  },
  importFile: async (kind: "employees" | "policies" | "attendance" | "leave", file: File, site = "") => {
    const body = new FormData();
    body.append("kind", kind);
    if (site) body.append("site", site);
    body.append("file", file);
    const response = await fetch(`${getBackendUrl()}/api/hr/import`, { method: "POST", headers: authHeaders(false), body });
    const json = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error((json as { message?: string }).message || "Import failed");
    return json as { created: number; updated?: number; skipped: number; errors: { row: number; message: string }[]; logins: { employeeCode: string; temporaryPassword: string }[] };
  },
  report: (query: string) =>
    request<{ success: boolean; data: { employeeCode: string; name: string; department: string; present: number; leave: number; late: number; early: number; overtimeHours: number }[] }>(
      `/api/hr/reports?${query}`
    ),
};
