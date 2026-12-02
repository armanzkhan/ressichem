"use client";

import { FormEvent, useState } from "react";

export default function StaffChatLogin() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim(), password }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data?.token) {
        setError(data?.message || "Sign in failed");
        return;
      }
      localStorage.setItem("token", data.token);
      if (data.refreshToken) localStorage.setItem("refreshToken", data.refreshToken);
      localStorage.setItem("userType", data.user?.userType || "user");
      localStorage.setItem("userRole", data.user?.role || "");
      localStorage.setItem("userId", String(data.user?._id || ""));
      if (data.user?.company_id) localStorage.setItem("company_id", data.user.company_id);
      window.location.href = "/messages";
    } catch {
      setError("Could not reach the server. Try again.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <form onSubmit={onSubmit} className="mt-6 space-y-3 border-t border-blue-100 pt-5 dark:border-blue-900">
      <div>
        <p className="text-sm font-semibold text-blue-950 dark:text-white">Staff chat</p>
        <p className="mt-1 text-xs text-blue-800 dark:text-blue-200">
          Use this if you are not on QC, Procurement, or Production. It opens messages.
        </p>
      </div>
      <input
        type="email"
        required
        autoComplete="username"
        value={email}
        onChange={(event) => setEmail(event.target.value)}
        placeholder="Email"
        className="w-full rounded-xl border border-blue-200 bg-white px-3 py-3 text-sm text-blue-950 outline-none focus:border-blue-600 dark:border-blue-800 dark:bg-gray-900 dark:text-white"
      />
      <input
        type="password"
        required
        autoComplete="current-password"
        value={password}
        onChange={(event) => setPassword(event.target.value)}
        placeholder="Password"
        className="w-full rounded-xl border border-blue-200 bg-white px-3 py-3 text-sm text-blue-950 outline-none focus:border-blue-600 dark:border-blue-800 dark:bg-gray-900 dark:text-white"
      />
      {error ? <p className="text-xs text-red-600">{error}</p> : null}
      <button
        type="submit"
        disabled={loading}
        className="w-full rounded-xl bg-emerald-600 px-4 py-3 text-sm font-semibold text-white transition hover:bg-emerald-500 disabled:opacity-60"
      >
        {loading ? "Signing in..." : "Sign in to messages"}
      </button>
    </form>
  );
}
