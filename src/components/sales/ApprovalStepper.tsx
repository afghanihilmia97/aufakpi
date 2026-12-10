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

export function getStage1ManagerLabel(opts?: {
  targetManagerRole?: string | null;
  requesterRole?: string | null;
  division?: string | null;
}): string {
  const candidates = [
    opts?.targetManagerRole,
    opts?.requesterRole,
    opts?.division,
  ]
    .map((v) => String(v || "").trim().toUpperCase())
    .filter(Boolean);

  for (const val of candidates) {
    if (val === "MANAGER_SALES" || val === "SALES") return "Manager Sales";
    if (val === "MANAGER_MARKETING" || val === "MARKETING") return "Manager Marketing";
    if (val === "MANAGER_TEKNISI" || val === "TEKNISI" || val === "KEPALA_TEKNISI" || val === "TECHNICAL OPERATIONS") {
      return "Manager Teknisi";
    }
    if (val === "MANAGER_AR" || val === "STAFF_AR" || val === "AR" || val === "ACCOUNT RECEIVABLE") {
      return "Manager AR";
    }
    if (val === "MANAGER_FINANCE" || val === "STAFF_FINANCE" || val === "FINANCE") {
      return "Manager Finance";
    }
  }
  return "Manager Divisi";
}

export function ApprovalStepper({
  status,
  compact = false,
  stage1Label = "Sales Manager",
}: {
  status?: ApprovalStageStatus | null;
  compact?: boolean;
  stage1Label?: string;
}) {
  const stages = [
    { key: "MANAGER", label: stage1Label },
    { key: "REGIONAL", label: "Regional Head" },
    { key: "HRD", label: "HRD" },
  ] as const;
  const st = String(status || "PENDING_MANAGER").toUpperCase();
  const activeIdx =
    st === "APPROVED"
      ? 3
      : st === "PENDING_HRD"
        ? 2
        : st === "PENDING_REGIONAL"
          ? 1
          : 0;
  const isRevision = st === "REVISION" || st === "REVISION_SALES" || st === "REJECTED";

  return (
    <div className={`flex items-center ${compact ? "gap-1" : "gap-2"} flex-wrap`}>
      {stages.map((stage, idx) => {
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
            {idx < stages.length - 1 && (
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
