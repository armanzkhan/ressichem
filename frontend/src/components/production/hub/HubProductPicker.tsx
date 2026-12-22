"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { HubProduct } from "@/lib/productionApi";

function matches(product: HubProduct, query: string) {
  if (!query) return true;
  const q = query.toLowerCase();
  return product.name.toLowerCase().includes(q) || product.code.toLowerCase().includes(q);
}

export function HubProductPicker({
  products,
  valueCode,
  valueName,
  onChange,
}: {
  products: HubProduct[];
  valueCode: string;
  valueName: string;
  onChange: (product: HubProduct | null) => void;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState(valueName || "");
  const [active, setActive] = useState(0);
  const [box, setBox] = useState({ top: 0, left: 0, width: 280, maxHeight: 240 });
  const anchorRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) setQuery(valueName || "");
  }, [valueName, open]);

  const list = useMemo(() => {
    const found = products.filter((item) => matches(item, query.trim()));
    found.sort((a, b) => a.name.localeCompare(b.name));
    return found.slice(0, 60);
  }, [products, query]);

  const place = () => {
    const el = anchorRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const width = Math.max(rect.width, 320);
    const spaceBelow = window.innerHeight - rect.bottom - 8;
    setBox({
      top: rect.bottom + 2,
      left: Math.min(Math.max(8, rect.left), Math.max(8, window.innerWidth - width - 8)),
      width,
      maxHeight: Math.max(140, Math.min(280, spaceBelow)),
    });
  };

  useEffect(() => {
    if (!open) return;
    place();
    const onScroll = () => place();
    window.addEventListener("resize", onScroll);
    window.addEventListener("scroll", onScroll, true);
    return () => {
      window.removeEventListener("resize", onScroll);
      window.removeEventListener("scroll", onScroll, true);
    };
  }, [open, query]);

  useEffect(() => {
    if (!open) return;
    const onDown = (event: MouseEvent) => {
      const target = event.target as Node;
      if (anchorRef.current?.contains(target)) return;
      if ((event.target as HTMLElement)?.closest?.("[data-hub-product-picker]")) return;
      setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);

  function choose(product: HubProduct) {
    onChange(product);
    setQuery(product.name);
    setOpen(false);
  }

  return (
    <div ref={anchorRef} className="relative min-w-[12rem]">
      <input
        className="mt-1 w-full rounded-lg border border-blue-200 bg-white px-3 py-2 text-sm text-blue-900 placeholder:text-blue-400 [color-scheme:light] dark:border-slate-600 dark:bg-[#020617] dark:text-slate-100 dark:placeholder:text-slate-400 dark:[color-scheme:dark]"
        value={query}
        placeholder="Search product"
        onFocus={() => setOpen(true)}
        onChange={(e) => {
          setQuery(e.target.value);
          setOpen(true);
          setActive(0);
          if (!e.target.value) onChange(null);
        }}
        onKeyDown={(e) => {
          if (!open) return;
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setActive((n) => Math.min(n + 1, Math.max(0, list.length - 1)));
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setActive((n) => Math.max(n - 1, 0));
          } else if (e.key === "Enter" && list[active]) {
            e.preventDefault();
            choose(list[active]);
          } else if (e.key === "Escape") setOpen(false);
        }}
      />
      {valueCode ? <p className="mt-0.5 text-[10px] text-blue-600 dark:text-blue-300">{valueCode}</p> : null}
      {open && typeof document !== "undefined"
        ? createPortal(
            <div
              data-hub-product-picker
              className="fixed z-[80] overflow-auto rounded-xl border border-blue-200 bg-white text-blue-900 shadow-xl dark:border-slate-600 dark:bg-[#0f172a] dark:text-slate-100"
              style={{ top: box.top, left: box.left, width: box.width, maxHeight: box.maxHeight }}
            >
              {list.length === 0 ? (
                <p className="px-3 py-2 text-sm text-blue-700 dark:text-blue-200">No product matches. Add it in Masters.</p>
              ) : (
                list.map((product, index) => (
                  <button
                    key={product.code}
                    type="button"
                    className={`block w-full px-3 py-2 text-left text-sm text-blue-900 hover:bg-blue-50 dark:text-blue-50 dark:hover:bg-slate-800 ${index === active ? "bg-blue-100 dark:bg-slate-800" : ""}`}
                    onMouseEnter={() => setActive(index)}
                    onClick={() => choose(product)}
                  >
                    <span className="font-medium">{product.name}</span>
                    <span className="ml-2 text-xs text-blue-600 dark:text-blue-300">{product.code}</span>
                  </button>
                ))
              )}
            </div>,
            document.body
          )
        : null}
    </div>
  );
}
