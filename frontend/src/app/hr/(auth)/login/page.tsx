"use client";

import React, { useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { ThemeToggleSwitch } from "@/components/Layouts/header/theme-toggle";
import { clearAuthSession, hasValidHrSession, isPortalUserType } from "@/lib/portalSession";

const fieldClass =
  "w-full rounded-xl border-2 border-gray-200 bg-white/80 py-4 px-5 text-sm font-medium text-blue-900 transition-all duration-200 hover:border-gray-300 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-200 dark:border-gray-600 dark:bg-gray-700/80 dark:text-blue-300 dark:hover:border-gray-500 dark:focus:border-blue-400 dark:focus:ring-blue-800";

function HrLoginPage() {
  const [mode, setMode] = useState<"office" | "employee">("office");
  const [form, setForm] = useState({ email: "", employeeCode: "", password: "" });
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    if (hasValidHrSession()) {
      window.location.replace("/hr");
      return;
    }
    const userType = localStorage.getItem("userType");
    if (isPortalUserType(userType)) return;
    if (localStorage.getItem("token")) clearAuthSession();
  }, []);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setMessage("");
    try {
      const response = await fetch("/api/hr/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode,
          email: form.email,
          employeeCode: form.employeeCode,
          password: form.password,
          company_id: "RESSICHEM",
        }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data?.token) {
        setMessage(data?.message || "HR login failed");
        return;
      }
      localStorage.setItem("token", data.token);
      localStorage.setItem("userType", "hr");
      localStorage.setItem("userRole", "hr");
      localStorage.setItem("company_id", data.user?.company_id || "RESSICHEM");
      localStorage.setItem("hrRole", data.user?.hrRole || "master");
      localStorage.setItem("hrEmployeeCode", data.user?.employeeCode || "");
      localStorage.setItem("hrName", data.user?.name || data.user?.email || "");
      if (data.user?.email) localStorage.setItem("userEmail", data.user.email);
      window.location.replace("/hr");
    } catch {
      setMessage("HR login failed. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-gray-100 p-2 dark:bg-gray-900 sm:p-4">
      <div className="absolute inset-0 bg-[url('data:image/svg+xml;base64,PHN2ZyB3aWR0aD0iNjAiIGhlaWdodD0iNjAiIHZpZXdCb3g9IjAgMCA2MCA2MCIgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIj48ZyBmaWxsPSJub25lIiBmaWxsLXJ1bGU9ImV2ZW5vZGQiPjxnIGZpbGw9IiM5QzkyQUMiIGZpbGwtb3BhY2l0eT0iMC4wNSI+PGNpcmNsZSBjeD0iMzAiIGN5PSIzMCIgcj0iNCIvPjwvZz48L2c+PC9zdmc+')] dark:opacity-20" />
      <div className="absolute left-10 top-20 h-72 w-72 rounded-full bg-blue-200/10 opacity-20 mix-blend-multiply blur-3xl dark:opacity-5" />
      <div className="absolute right-10 top-40 h-72 w-72 rounded-full bg-blue-300/10 opacity-20 mix-blend-multiply blur-3xl dark:opacity-5" />
      <div className="pointer-events-none absolute inset-0 flex items-center justify-center opacity-5 dark:opacity-[0.03]">
        <div className="relative h-[800px] w-[800px] max-h-[90vh] max-w-[90vw]">
          <Image src="/images/logo/logo.png" alt="" fill className="object-contain" priority />
        </div>
      </div>
      <div className="fixed right-2 top-2 z-50 sm:right-4 sm:top-4">
        <ThemeToggleSwitch />
      </div>

      <div className="relative z-10 w-full max-w-md">
        <div className="rounded-xl border border-white/20 bg-white/80 p-6 shadow-2xl backdrop-blur-sm dark:border-gray-700/20 dark:bg-gray-800/80 sm:rounded-2xl sm:p-8">
          <div className="mb-6 flex justify-center">
            <Image src="/images/logo/logo.png" alt="Ressichem" width={200} height={48} className="h-12 w-auto object-contain" priority />
          </div>
          <div className="mb-8 text-center">
            <h2 className="mb-3 text-2xl font-bold text-blue-900 dark:text-blue-300 sm:text-3xl">HR System Login</h2>
            <div className="flex flex-wrap items-center justify-center gap-2 text-sm text-blue-900 dark:text-blue-300">
              <span className="rounded-full bg-blue-100 px-3 py-1 font-medium dark:bg-blue-900/30">Onboarding</span>
              <span className="h-1 w-1 rounded-full bg-gray-400" />
              <span className="rounded-full bg-blue-100 px-3 py-1 font-medium dark:bg-blue-900/30">Attendance</span>
              <span className="h-1 w-1 rounded-full bg-gray-400" />
              <span className="rounded-full bg-blue-100 px-3 py-1 font-medium dark:bg-blue-900/30">Leave</span>
            </div>
          </div>

          <div className="mb-6 grid grid-cols-2 rounded-xl bg-blue-50 p-1 dark:bg-slate-900">
            <button
              type="button"
              className={mode === "office" ? "rounded-lg bg-white px-3 py-2 text-sm font-semibold text-blue-900 shadow-sm dark:bg-slate-700 dark:text-blue-100" : "rounded-lg px-3 py-2 text-sm font-medium text-blue-800 dark:text-blue-200"}
              onClick={() => setMode("office")}
            >
              HR office
            </button>
            <button
              type="button"
              className={mode === "employee" ? "rounded-lg bg-white px-3 py-2 text-sm font-semibold text-blue-900 shadow-sm dark:bg-slate-700 dark:text-blue-100" : "rounded-lg px-3 py-2 text-sm font-medium text-blue-800 dark:text-blue-200"}
              onClick={() => setMode("employee")}
            >
              Employee
            </button>
          </div>

          <form className="space-y-6" onSubmit={submit}>
            <div className="space-y-4">
              {mode === "office" ? (
                <input required type="email" autoComplete="email" placeholder="Email address" className={fieldClass} value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
              ) : (
                <input required autoComplete="username" placeholder="Employee ID" className={fieldClass} value={form.employeeCode} onChange={(e) => setForm({ ...form, employeeCode: e.target.value })} />
              )}
              <input required type="password" autoComplete="current-password" placeholder="Password" className={fieldClass} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
            </div>
            <p className="text-center text-xs text-blue-800 dark:text-blue-200">
              {mode === "office" ? "HR office signs in with email." : "Employees sign in with the employee ID from onboarding."}
            </p>
            {message ? (
              <div className="rounded-xl border-2 border-red-200 bg-red-50 p-4 dark:border-red-800 dark:bg-red-900/20">
                <p className="text-sm font-semibold text-red-800 dark:text-red-200">{message}</p>
              </div>
            ) : null}
            <button
              type="submit"
              disabled={loading}
              className="group relative w-full overflow-hidden rounded-xl bg-gradient-to-r from-blue-600 to-blue-700 p-4 text-sm font-semibold text-white shadow-lg transition-all duration-200 hover:scale-[1.02] hover:from-blue-700 hover:to-blue-800 hover:shadow-xl disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:scale-100"
            >
              {loading ? "Signing in..." : mode === "office" ? "Sign in to HR office" : "Sign in to my dashboard"}
            </button>
            <p className="pt-2 text-center text-sm text-blue-900 dark:text-blue-300">
              <Link href="/hr/signup" className="font-semibold text-blue-600 hover:underline dark:text-blue-400">
                Create an HR office account
              </Link>
            </p>
            <p className="text-center text-xs text-blue-900 dark:text-blue-300">
              <Link href="/auth/sign-in" className="font-semibold text-blue-600 transition-colors hover:underline dark:text-blue-400">
                Back to main sign in
              </Link>
            </p>
          </form>
        </div>
      </div>
    </div>
  );
}

export default HrLoginPage;
