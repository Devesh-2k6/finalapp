"use client";

import React from "react";
import { Calculator } from "lucide-react";
import type { DynamicPriceBreakdown } from "@/lib/products/dynamic-price";

type DynamicPriceFormulaCardProps = {
  breakdown: DynamicPriceBreakdown;
  compact?: boolean;
};

export function DynamicPriceFormulaCard({
  breakdown,
  compact = false,
}: DynamicPriceFormulaCardProps) {
  const {
    mrp,
    minFloor,
    headroom,
    hoursLeft,
    timeFactor,
    qty,
    qtyFactor,
    clearanceProgress,
    currentPrice,
    discountPercent,
  } = breakdown;

  if (compact) {
    return (
      <div className="mt-2 pt-2 border-t border-zinc-200/70 dark:border-zinc-800 space-y-1 text-[10px] font-mono">
        <div className="flex items-center justify-between text-emerald-700 dark:text-emerald-400 font-sans font-bold">
          <span className="flex items-center gap-1">
            <Calculator size={10} />
            Live Dynamic Price Formula
          </span>
          <span>₹{currentPrice.toFixed(2)} ({discountPercent}% off)</span>
        </div>
        <p className="text-zinc-500 dark:text-zinc-400 leading-snug">
          P = max(Floor, MRP − (MRP − Floor) × T × Q)
        </p>
        <p className="text-zinc-600 dark:text-zinc-300 leading-snug">
          T = 1 − ({hoursLeft}h/168)^0.65 = <strong>{timeFactor.toFixed(3)}</strong> • Q({qty}) ={" "}
          <strong>{qtyFactor.toFixed(3)}</strong>
        </p>
        <p className="text-zinc-700 dark:text-zinc-200 leading-snug">
          ₹{mrp.toFixed(0)} − (₹{headroom.toFixed(0)} × {clearanceProgress.toFixed(3)}) ={" "}
          <strong className="text-emerald-600 dark:text-emerald-400">₹{currentPrice.toFixed(2)}</strong>
        </p>
      </div>
    );
  }

  return (
    <div className="p-3.5 rounded-2xl bg-slate-900 dark:bg-slate-950 text-slate-100 border border-slate-800 space-y-2.5 text-xs">
      <div className="flex items-center justify-between gap-2">
        <span className="flex items-center gap-1.5 font-bold text-emerald-400">
          <Calculator size={14} />
          Live Dynamic Price Formula
        </span>
        <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 font-bold text-[10px]">
          P = ₹{currentPrice.toFixed(2)} ({discountPercent}% off)
        </span>
      </div>

      <div className="font-mono text-[11px] space-y-1.5 bg-slate-950/70 dark:bg-black/40 rounded-xl p-3 border border-slate-800/80">
        <div className="flex justify-between gap-2 text-slate-300">
          <span>1. Headroom (MRP − Floor)</span>
          <span className="text-white">
            ₹{mrp.toFixed(2)} − ₹{minFloor.toFixed(2)} = <strong>₹{headroom.toFixed(2)}</strong>
          </span>
        </div>
        <div className="flex justify-between gap-2 text-slate-300">
          <span>2. Time T = 1 − (h/168)^0.65</span>
          <span className="text-sky-300">
            h={hoursLeft}h → <strong>{timeFactor.toFixed(3)}</strong>
          </span>
        </div>
        <div className="flex justify-between gap-2 text-slate-300">
          <span>3. Stock Q = 0.85 + 0.05·ln(q+1)</span>
          <span className="text-amber-300">
            q={qty} → <strong>{qtyFactor.toFixed(3)}</strong>
          </span>
        </div>
        <div className="flex justify-between gap-2 text-slate-300">
          <span>4. Progress = min(1, T × Q)</span>
          <span className="text-purple-300">
            {timeFactor.toFixed(3)} × {qtyFactor.toFixed(3)} ={" "}
            <strong>{clearanceProgress.toFixed(3)}</strong>
          </span>
        </div>
        <div className="pt-1.5 mt-1.5 border-t border-slate-800 flex justify-between gap-2 text-emerald-300 font-bold">
          <span>5. P = max(Floor, MRP − Headroom × Progress)</span>
          <span className="text-emerald-400">
            ₹{mrp.toFixed(2)} − ₹{(headroom * clearanceProgress).toFixed(2)} = ₹{currentPrice.toFixed(2)}
          </span>
        </div>
      </div>
    </div>
  );
}
