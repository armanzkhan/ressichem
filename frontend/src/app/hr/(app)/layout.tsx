"use client";

import React, { useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { BarChart3, CalendarDays, Clock3, LayoutDashboard, LogOut, ScrollText, UserCircle, UserPlus } from "lucide-react";
import { ThemeToggleSwitch } from "@/components/Layouts/header/theme-toggle";
import { clearAuthSession, hasValidHrSession } from "@/lib/portalSession";
import { hrRole } from "@/lib/hrApi";

const MASTER = [
  { href: "/hr", name: "Dashboard", icon: LayoutDashboard },
  { href: "/hr/employees", name: "People", icon: UserPlus },
  { href: "/hr/attendance", name: "Time", icon: Clock3 },
  { href: "/hr/leave", name: "Leave", icon: CalendarDays },
  { href: "/hr/reports", name: "Reports", icon: BarChart3 },
  { href: "/hr/policies", name: "Policies", icon: ScrollText },
  { href: "/hr/profile", name: "Password", icon: UserCircle },
];

const EMPLOYEE = [
  { href: "/hr", name: "Home", icon: LayoutDashboard },
  { href: "/hr/attendance", name: "My time", icon: Clock3 },
  { href: "/hr/leave", name: "Leave", icon: CalendarDays },
  { href: "/hr/policies", name: "Policies", icon: ScrollText },
  { href: "/hr/profile", name: "My profile", icon: UserCircle },
];

export default function HrLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [ready, setReady] = useState(false);
  const [name, setName] = useState("");
  const [role, setRole] = useState<"master" | "employee">("master");
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!hasValidHrSession()) {
      clearAuthSession();
      router.replace("/hr/login");
      return;
    }
    setRole(hrRole());
    setName(localStorage.getItem("hrName") || "Signed in");
    setReady(true);
  }, [pathname, router]);

  if (!ready) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-100 dark:bg-slate-950">
        <p className="text-sm text-slate-600">Opening HR...</p>
      </div>
    );
  }

  const links = role === "employee" ? EMPLOYEE : MASTER;
  const active = (href: string) => (href === "/hr" ? pathname === href : pathname === href || pathname.startsWith(`${href}/`));

  const nav = (
    <div className="flex h-full flex-col bg-slate-950 text-slate-200">
      <div className="border-b border-white/10 px-4 py-4">
        <div className="rounded-xl bg-white px-3 py-2">
          <Image src="/images/logo/logo.png" alt="Ressichem" width={140} height={40} className="h-9 w-auto object-contain" />
        </div>
        <p className="mt-3 text-xs font-semibold uppercase tracking-[0.18em] text-blue-200">Human resources</p>
      </div>
      <nav className="min-h-0 flex-1 space-y-1 overflow-y-auto p-3">
        {links.map((link) => {
          const Icon = link.icon;
          return (
            <Link
              key={link.href}
              href={link.href}
              onClick={(event) => {
                event.preventDefault();
                setOpen(false);
                router.push(link.href);
              }}
              className={["flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm", active(link.href) ? "bg-blue-600 text-white" : "text-slate-300 hover:bg-white/10"].join(" ")}
            >
              <Icon className="h-4 w-4" />
              {link.name}
            </Link>
          );
        })}
      </nav>
      <div className="border-t border-white/10 p-4">
        <p className="truncate text-sm font-medium text-white">{name}</p>
        <p className="text-xs text-slate-400">{role === "employee" ? "Employee self-service" : "HR office"}</p>
        <button
          type="button"
          className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl bg-white/10 px-3 py-2 text-sm"
          onClick={() => {
            clearAuthSession();
            window.location.href = "/hr/login";
          }}
        >
          <LogOut className="h-4 w-4" />
          Sign out
        </button>
      </div>
    </div>
  );

  return (
    <div className="flex h-dvh w-full max-w-[100vw] overflow-hidden bg-slate-100 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <aside className="hidden w-64 shrink-0 lg:block">{nav}</aside>
      {open ? (
        <div className="fixed inset-0 z-40 lg:hidden">
          <button type="button" className="absolute inset-0 bg-slate-950/50" aria-label="Close menu" onClick={() => setOpen(false)} />
          <aside className="absolute inset-y-0 left-0 w-72">{nav}</aside>
        </div>
      ) : null}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center justify-between gap-3 border-b border-slate-200 bg-white px-4 py-3 dark:border-slate-800 dark:bg-slate-900">
          <button type="button" className="rounded-lg bg-slate-950 px-3 py-2 text-sm text-white lg:hidden" onClick={() => setOpen(true)}>
            Menu
          </button>
          <p className="hidden min-w-0 truncate text-sm text-slate-500 lg:block">Attendance, leave, and overtime</p>
          <ThemeToggleSwitch />
        </header>
        <main className="min-h-0 flex-1 overflow-y-auto bg-slate-100 p-4 dark:bg-slate-950 sm:p-6">{children}</main>
      </div>
    </div>
  );
}
