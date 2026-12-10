"use client";

import React from "react";
import { CheckCircle2, Clock, AlertCircle } from "lucide-react";

export type ApprovalStageStatus =
  | "PENDING_MANAGER"
  | "PENDING_REGIONAL"
  | "PENDING_HRD"
  | "APPROVED"
  | "REVISION"
  | string;

const STAGES = [
  { key: "MANAGER", label: "Sales Manager" },
  { key: "REGIONAL", label: "Regional Head" },
  { key: "HRD", label: "HRD" },
] as const;

export function ApprovalStepper({
  status,
  compact = false,
}: {
  status?: ApprovalStageStatus | null;
  compact?: boolean;
}) {
  const st = String(status || "PENDING_MANAGER").toUpperCase();
  const activeIdx =
    st === "APPROVED"
      ? 3
      : st === "PENDING_HRD"
        ? 2
        : st === "PENDING_REGIONAL"
          ? 1
          : 0;
  const isRevision = st === "REVISION" || st === "REVISION_SALES";

  return (
    <div className={`flex items-center ${compact ? "gap-1" : "gap-2"} flex-wrap`}>
      {STAGES.map((stage, idx) => {
        const done = !isRevision && activeIdx > idx;
        const current = !isRevision && activeIdx === idx;
        const badgeCls = done
          ? "bg-emerald-100 text-emerald-900 border-emerald-200"
          : isRevision && idx === 0
            ? "bg-rose-100 text-rose-800 border-rose-200"
            : current
              ? "bg-amber-100 text-amber-900 border-amber-300"
              : "bg-slate-100 text-slate-500 border-slate-200";

        return (
          <React.Fragment key={stage.key}>
            <span
              className={`inline-flex items-center gap-1 rounded-full border font-bold ${
                compact ? "px-1.5 py-0.5 text-[10px]" : "px-2.5 py-1 text-[11px]"
              } ${badgeCls}`}
            >
              {done ? (
                <CheckCircle2 className="w-3 h-3 text-emerald-700 shrink-0" aria-hidden="true" />
              ) : isRevision && idx === 0 ? (
                <AlertCircle className="w-3 h-3 text-rose-700 shrink-0" aria-hidden="true" />
              ) : (
                <Clock className="w-3 h-3 shrink-0" aria-hidden="true" />
              )}
              <span>{stage.label}</span>
            </span>
            {idx < STAGES.length - 1 && (
              <span className="text-slate-300 text-[10px] font-bold" aria-hidden="true">
                &gt;
              </span>
            )}
          </React.Fragment>
        );
      })}
    </div>
  );
}
