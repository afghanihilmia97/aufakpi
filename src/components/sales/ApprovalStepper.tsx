"use client";

import React from "react";
import { CheckCircle2, Clock, AlertCircle } from "lucide-react";

export type ApprovalStageStatus =
  | "PENDING_KEPALA_TEKNISI"
  | "PENDING_MANAGER"
  | "PENDING_REGIONAL"
  | "PENDING_HRD"
  | "APPROVED"
  | "REVISION"
  | "REJECTED"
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

export function isFourStepLeave(row?: {
  requires_kepala_teknisi?: boolean | null;
  kepala_teknisi_status?: string | null;
  employee_role?: string | null;
  approval_status?: string | null;
  approval_stage?: string | null;
}): boolean {
  if (!row) return false;
  if (row.requires_kepala_teknisi) return true;
  const st = String(row.approval_status || row.approval_stage || "").toUpperCase();
  if (st === "PENDING_KEPALA_TEKNISI") return true;
  if (String(row.employee_role || "").toUpperCase() === "TEKNISI" && Boolean(row.kepala_teknisi_status)) {
    return true;
  }
  return false;
}

export function ApprovalStepper({
  status,
  compact = false,
  stage1Label = "Sales Manager",
  requiresKepalaTeknisi = false,
  rejectedByRole,
}: {
  status?: ApprovalStageStatus | null;
  compact?: boolean;
  stage1Label?: string;
  requiresKepalaTeknisi?: boolean;
  rejectedByRole?: string | null;
}) {
  const st = String(status || "PENDING_MANAGER").toUpperCase();
  const is4Step = Boolean(requiresKepalaTeknisi || st === "PENDING_KEPALA_TEKNISI");

  const stages = is4Step
    ? ([
        { key: "KEPALA_TEKNISI", label: "Kepala Teknisi" },
        { key: "MANAGER", label: stage1Label === "Sales Manager" ? "Manager Teknisi" : stage1Label },
        { key: "REGIONAL", label: "Kepala Regional" },
        { key: "HRD", label: "HRD" },
      ] as const)
    : ([
        { key: "MANAGER", label: stage1Label },
        { key: "REGIONAL", label: "Kepala Regional" },
        { key: "HRD", label: "HRD" },
      ] as const);

  const activeIdx = is4Step
    ? st === "APPROVED"
      ? 4
      : st === "PENDING_HRD"
        ? 3
        : st === "PENDING_REGIONAL"
          ? 2
          : st === "PENDING_MANAGER"
            ? 1
            : 0
    : st === "APPROVED"
      ? 3
      : st === "PENDING_HRD"
        ? 2
        : st === "PENDING_REGIONAL"
          ? 1
          : 0;

  const isRevision = st === "REVISION" || st === "REVISION_SALES" || st === "REJECTED";

  // Tentukan tahap mana yang menolak/meminta revisi
  let rejectedIdx = 0;
  if (isRevision) {
    const rr = String(rejectedByRole || "").toUpperCase();
    if (is4Step) {
      if (rr === "HRD") rejectedIdx = 3;
      else if (rr === "REGIONAL_1" || rr === "REGIONAL_2") rejectedIdx = 2;
      else if (rr.startsWith("MANAGER_")) rejectedIdx = 1;
      else rejectedIdx = 0;
    } else {
      if (rr === "HRD") rejectedIdx = 2;
      else if (rr === "REGIONAL_1" || rr === "REGIONAL_2") rejectedIdx = 1;
      else rejectedIdx = 0;
    }
  }

  return (
    <div className={`flex items-center ${compact ? "gap-1" : "gap-1.5"} flex-wrap`}>
      {stages.map((stage, idx) => {
        const done = isRevision ? idx < rejectedIdx : activeIdx > idx;
        const failedHere = isRevision && idx === rejectedIdx;
        const current = !isRevision && activeIdx === idx;
        const badgeCls = done
          ? "bg-emerald-100 text-emerald-900 border-emerald-200"
          : failedHere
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
              ) : failedHere ? (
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
