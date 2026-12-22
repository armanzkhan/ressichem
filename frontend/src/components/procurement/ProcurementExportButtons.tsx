"use client";

import { procurementSecondaryButtonClass } from "./procurementTheme";

export function ProcurementExportButtons({
  onExport,
  busy = false,
}: {
  onExport: (format: "xlsx" | "csv") => void;
  busy?: boolean;
}) {
  return (
    <div className="flex flex-wrap gap-2">
      <button
        type="button"
        className={procurementSecondaryButtonClass}
        disabled={busy}
        onClick={() => onExport("xlsx")}
      >
        {busy ? "Exporting…" : "Export Excel"}
      </button>
      <button
        type="button"
        className={procurementSecondaryButtonClass}
        disabled={busy}
        onClick={() => onExport("csv")}
      >
        Export CSV
      </button>
    </div>
  );
}
