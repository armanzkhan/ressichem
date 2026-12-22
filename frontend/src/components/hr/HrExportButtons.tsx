"use client";

import { hrApi } from "@/lib/hrApi";

const buttonClass = "rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-800";

export function HrExportButtons({
  kind,
  query = "",
  onError,
}: {
  kind: "employees" | "policies" | "attendance" | "leave" | "report";
  query?: string;
  onError: (message: string) => void;
}) {
  const download = (format: "xlsx" | "csv") => {
    hrApi.exportFile(kind, format, query).catch((err) => onError(err instanceof Error ? err.message : "Export failed"));
  };

  return (
    <>
      <button type="button" className={buttonClass} onClick={() => download("xlsx")}>
        Export Excel
      </button>
      <button type="button" className={buttonClass} onClick={() => download("csv")}>
        Export CSV
      </button>
    </>
  );
}
