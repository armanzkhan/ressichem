"use client";

import React, { useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { ThemeToggleSwitch } from "@/components/Layouts/header/theme-toggle";

const fieldClass =
  "w-full rounded-xl border-2 border-gray-200 bg-white/80 py-4 px-5 text-sm font-medium text-blue-900 transition-all duration-200 hover:border-gray-300 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-200 dark:border-gray-600 dark:bg-gray-700/80 dark:text-blue-300 dark:hover:border-gray-500 dark:focus:border-blue-400 dark:focus:ring-blue-800";

export default function HrSignupPage() {
  const [form, setForm] = useState({
    firstName: "",
    lastName: "",
    email: "",
    password: "",
    confirmPassword: "",
    role: "admin",
  });
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");
  const [created, setCreated] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setMessage("");
    if (form.password !== form.confirmPassword) {
      setMessage("Passwords do not match");
      return;
    }
    if (form.password.length < 8) {
      setMessage("Password must be at least 8 characters");
      return;
    }
    setLoading(true);
    try {
      const response = await fetch("/api/hr/auth/signup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          company_id: "RESSICHEM",
          firstName: form.firstName,
          lastName: form.lastName,
          email: form.email,
          password: form.password,
          role: form.role,
        }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        setMessage(data?.message || "Could not create the account");
        return;
      }
      setCreated(true);
    } catch {
      setMessage("Could not create the account. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-gray-100 p-2 dark:bg-gray-900 sm:p-4">
      <div className="absolute inset-0 bg-[url('data:image/svg+xml;base64,PHN2ZyB3aWR0aD0iNjAiIGhlaWdodD0iNjAiIHZpZXdCb3g9IjAgMCA2MCA2MCIgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIj48ZyBmaWxsPSJub25lIiBmaWxsLXJ1bGU9ImV2ZW5vZGQiPjxnIGZpbGw9IiM5QzkyQUMiIGZpbGwtb3BhY2l0eT0iMC4wNSI+PGNpcmNsZSBjeD0iMzAiIGN5PSIzMCIgcj0iNCIvPjwvZz48L2c+PC9zdmc+')] dark:opacity-20" />
      <div className="fixed right-2 top-2 z-50 sm:right-4 sm:top-4">
        <ThemeToggleSwitch />
      </div>
      <div className="relative z-10 w-full max-w-md">
        <div className="rounded-xl border border-white/20 bg-white/80 p-6 shadow-2xl backdrop-blur-sm dark:border-gray-700/20 dark:bg-gray-800/80 sm:rounded-2xl sm:p-8">
          <div className="mb-6 flex justify-center">
            <Image src="/images/logo/logo.png" alt="Ressichem" width={200} height={48} className="h-12 w-auto object-contain" priority />
          </div>
          <div className="mb-6 text-center">
            <h2 className="mb-3 text-2xl font-bold text-blue-900 dark:text-blue-300 sm:text-3xl">Create HR Account</h2>
            <p className="text-sm text-blue-800 dark:text-blue-200">This creates an HR office login. Employee IDs are created later from Onboarding.</p>
          </div>
          {created ? (
            <div className="space-y-4 text-center">
              <p className="rounded-xl border-2 border-blue-200 bg-blue-50 p-4 text-sm font-semibold text-blue-900 dark:border-slate-600 dark:bg-slate-800 dark:text-blue-50">
                Account created. Sign in with this email and password.
              </p>
              <Link href="/hr/login" className="block w-full rounded-xl bg-gradient-to-r from-blue-600 to-blue-700 p-4 text-sm font-semibold text-white">
                Go to HR login
              </Link>
            </div>
          ) : (
            <form className="space-y-4" onSubmit={submit}>
              <input required autoComplete="given-name" placeholder="First name" className={fieldClass} value={form.firstName} onChange={(e) => setForm({ ...form, firstName: e.target.value })} />
              <input autoComplete="family-name" placeholder="Last name" className={fieldClass} value={form.lastName} onChange={(e) => setForm({ ...form, lastName: e.target.value })} />
              <label className="block text-sm font-semibold text-blue-900 dark:text-blue-100">
                Role
                <select className={`${fieldClass} mt-1`} value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}>
                  <option value="admin">HR Admin</option>
                  <option value="manager">HR Manager</option>
                </select>
              </label>
              <input required type="email" autoComplete="email" placeholder="Email address" className={fieldClass} value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
              <input required type="password" minLength={8} autoComplete="new-password" placeholder="Password (at least 8 characters)" className={fieldClass} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
              <input required type="password" minLength={8} autoComplete="new-password" placeholder="Confirm password" className={fieldClass} value={form.confirmPassword} onChange={(e) => setForm({ ...form, confirmPassword: e.target.value })} />
              {message ? <p className="rounded-xl border-2 border-red-200 bg-red-50 p-4 text-sm font-semibold text-red-800">{message}</p> : null}
              <button type="submit" disabled={loading} className="w-full rounded-xl bg-gradient-to-r from-blue-600 to-blue-700 p-4 text-sm font-semibold text-white disabled:opacity-50">
                {loading ? "Creating account..." : "Create account"}
              </button>
              <p className="text-center text-sm text-blue-800 dark:text-blue-200">
                <Link href="/hr/login" className="font-semibold text-blue-600 hover:underline dark:text-blue-400">
                  Already have an account? Sign in
                </Link>
              </p>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
