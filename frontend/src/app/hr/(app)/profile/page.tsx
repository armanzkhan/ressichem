"use client";

import React, { useEffect, useState } from "react";
import { hrApi, hrRole, type HrEmployee } from "@/lib/hrApi";
import { HrPage, hrCard, hrInput, personName } from "@/components/hr/hrUi";

export default function HrProfilePage() {
  const [role, setRole] = useState<"master" | "employee">("employee");
  const [employee, setEmployee] = useState<HrEmployee | null>(null);
  const [form, setForm] = useState({ phone: "", email: "", address: "", emergencyName: "", emergencyPhone: "" });
  const [passwords, setPasswords] = useState({ currentPassword: "", newPassword: "", confirm: "" });
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    setRole(hrRole());
    hrApi.profile().then((res) => {
      if (res.data.employee) {
        setEmployee(res.data.employee);
        setForm({
          phone: res.data.employee.phone || "",
          email: res.data.employee.email || "",
          address: res.data.employee.address || "",
          emergencyName: res.data.employee.emergencyName || "",
          emergencyPhone: res.data.employee.emergencyPhone || "",
        });
      }
    }).catch((err) => setError(err.message));
  }, []);

  const saveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setMessage("");
    try {
      const res = await hrApi.updateProfile(form);
      setEmployee(res.data);
      setMessage("Your details were saved.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save your details");
    }
  };

  const savePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setMessage("");
    if (passwords.newPassword !== passwords.confirm) {
      setError("The new passwords do not match");
      return;
    }
    try {
      await hrApi.changePassword(passwords.currentPassword, passwords.newPassword);
      setPasswords({ currentPassword: "", newPassword: "", confirm: "" });
      setEmployee((current) => (current ? { ...current, mustChangePassword: false } : current));
      setMessage("Password updated. Use the new password next time you sign in.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not change the password");
    }
  };

  return (
    <div>
      <HrPage
        title={role === "employee" ? "My profile" : "Password"}
        text={role === "employee" ? "Update your contact details and replace the password from import or onboarding." : "Change the password for this HR office account."}
      />
      {error ? <p className="mb-3 text-sm text-rose-700">{error}</p> : null}
      {message ? <p className="mb-3 text-sm text-emerald-700">{message}</p> : null}
      {employee?.mustChangePassword ? (
        <p className="mb-4 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900">This account still uses the password created at import. Change it below.</p>
      ) : null}
      {employee ? (
        <form onSubmit={saveProfile} className={`${hrCard} mb-4 grid gap-3 p-4 md:grid-cols-2`}>
          <p className="md:col-span-2 text-sm text-slate-500">{employee.employeeCode} · {personName(employee.firstName, employee.lastName)} · {employee.department} · {employee.designation}</p>
          <input className={hrInput} placeholder="Phone" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
          <input className={hrInput} type="email" placeholder="Email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
          <input className={`${hrInput} md:col-span-2`} placeholder="Address" value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} />
          <input className={hrInput} placeholder="Emergency contact" value={form.emergencyName} onChange={(e) => setForm({ ...form, emergencyName: e.target.value })} />
          <input className={hrInput} placeholder="Emergency phone" value={form.emergencyPhone} onChange={(e) => setForm({ ...form, emergencyPhone: e.target.value })} />
          <div className="md:col-span-2"><button className="rounded-xl bg-blue-700 px-4 py-2 text-sm font-semibold text-white" type="submit">Save my details</button></div>
        </form>
      ) : null}
      <form onSubmit={savePassword} className={`${hrCard} grid max-w-lg gap-3 p-4`}>
        <h3 className="font-semibold text-slate-950 dark:text-white">Change password</h3>
        <input required type="password" className={hrInput} placeholder="Current password" value={passwords.currentPassword} onChange={(e) => setPasswords({ ...passwords, currentPassword: e.target.value })} />
        <input required minLength={8} type="password" className={hrInput} placeholder="New password" value={passwords.newPassword} onChange={(e) => setPasswords({ ...passwords, newPassword: e.target.value })} />
        <input required minLength={8} type="password" className={hrInput} placeholder="Confirm new password" value={passwords.confirm} onChange={(e) => setPasswords({ ...passwords, confirm: e.target.value })} />
        <button className="rounded-xl bg-slate-950 px-4 py-2 text-sm font-semibold text-white" type="submit">Update password</button>
      </form>
    </div>
  );
}
