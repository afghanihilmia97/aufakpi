"use client";

export interface BudgetItemRow {
  id?: string;
  proposal_id?: string;
  category: string;
  item_name: string;
  specification?: string | null;
  vendor_name?: string | null;
  qty: number;
  unit: string;
  unit_price: number;
  subtotal_requested: number;
  actual_spent: number;
  proof_url?: string | null;
  sort_order?: number;
}

export interface BudgetProposalRow {
  id: string;
  proposal_number: string;
  title: string;
  period_month: number;
  period_year: number;
  branch_scope: string;
  objective?: string | null;
  total_requested: number;
  total_approved: number;
  total_realized: number;
  status: string;
  submitted_by_id?: string | null;
  submitted_by_name?: string | null;
  submitted_at?: string | null;
  approved_by_name?: string | null;
  approved_at?: string | null;
  approval_notes?: string | null;
  attachment_url?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
  items: BudgetItemRow[];
}

export const MONTH_NAMES_ID = [
  "",
  "Januari",
  "Februari",
  "Maret",
  "April",
  "Mei",
  "Juni",
  "Juli",
  "Agustus",
  "September",
  "Oktober",
  "November",
  "Desember",
];

export function formatRp(n: number | null | undefined): string {
  const num = Number(n || 0);
  if (!Number.isFinite(num)) return "Rp 0";
  const sign = num < 0 ? "-" : "";
  return `${sign}Rp ${Math.abs(Math.round(num)).toLocaleString("id-ID")}`;
}

export function getPeriodLabel(month: number, year: number): string {
  return `${MONTH_NAMES_ID[month] || month} ${year}`;
}

export async function exportBudgetListExcel(
  proposals: BudgetProposalRow[],
  periodLabel: string
): Promise<void> {
  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  wb.creator = "PT Aufa Jaya Indonesia";
  wb.created = new Date();

  // Sheet 1: Ringkasan Pengajuan
  const ws = wb.addWorksheet("Ringkasan Budget");
  ws.mergeCells("A1:K1");
  const titleCell = ws.getCell("A1");
  titleCell.value = `PT. AUFA JAYA INDONESIA - LAPORAN PENGAJUAN & REALISASI BUDGET MARKETING (${periodLabel.toUpperCase()})`;
  titleCell.font = { name: "Calibri", size: 12, bold: true, color: { argb: "FFFFFFFF" } };
  titleCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0F1C2E" } };
  titleCell.alignment = { horizontal: "left", vertical: "middle" };
  ws.getRow(1).height = 26;

  const headers = [
    "No",
    "No. Pengajuan",
    "Judul Pengajuan",
    "Periode",
    "Cakupan Cabang",
    "Status",
    "Total Diajukan (Rp)",
    "Total Disetujui (Rp)",
    "Total Realisasi (Rp)",
    "Sisa / Selisih (Rp)",
    "Pengaju / Approver",
  ];
  const hRow = ws.addRow(headers);
  hRow.height = 22;
  hRow.eachCell((cell) => {
    cell.font = { name: "Calibri", size: 10, bold: true, color: { argb: "FFFFFFFF" } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0F1C2E" } };
    cell.alignment = { horizontal: "center", vertical: "middle" };
    cell.border = {
      top: { style: "thin", color: { argb: "FFCBD5E1" } },
      bottom: { style: "thin", color: { argb: "FFCBD5E1" } },
      left: { style: "thin", color: { argb: "FFCBD5E1" } },
      right: { style: "thin", color: { argb: "FFCBD5E1" } },
    };
  });

  proposals.forEach((p, idx) => {
    const base = p.total_approved > 0 ? p.total_approved : p.total_requested;
    const sisa = base - p.total_realized;
    const r = ws.addRow([
      idx + 1,
      p.proposal_number,
      p.title,
      getPeriodLabel(p.period_month, p.period_year),
      p.branch_scope,
      p.status,
      p.total_requested,
      p.total_approved,
      p.total_realized,
      sisa,
      `${p.submitted_by_name || "-"}${p.approved_by_name ? ` / ${p.approved_by_name}` : ""}`,
    ]);
    r.eachCell((cell, colNum) => {
      cell.font = { name: "Calibri", size: 9.5, color: { argb: "FF0F1C2E" } };
      cell.border = {
        top: { style: "thin", color: { argb: "FFE2E8F0" } },
        bottom: { style: "thin", color: { argb: "FFE2E8F0" } },
        left: { style: "thin", color: { argb: "FFE2E8F0" } },
        right: { style: "thin", color: { argb: "FFE2E8F0" } },
      };
      if (colNum >= 7 && colNum <= 10) {
        cell.numFmt = "#,##0";
        cell.alignment = { horizontal: "right", vertical: "top" };
      } else if (colNum === 1) {
        cell.alignment = { horizontal: "center", vertical: "top" };
      } else {
        cell.alignment = { horizontal: "left", vertical: "top", wrapText: true };
      }
    });
  });

  [6, 22, 32, 16, 22, 14, 18, 18, 18, 18, 28].forEach((w, i) => {
    ws.getColumn(i + 1).width = w;
  });

  // Sheet 2: Rincian Item
  const wsItems = wb.addWorksheet("Rincian Item");
  const itemHeaders = [
    "No. Pengajuan",
    "Judul",
    "Kategori",
    "Nama Item / Kampanye",
    "Spesifikasi / Target",
    "Vendor",
    "Qty",
    "Satuan",
    "Harga Satuan (Rp)",
    "Subtotal Budget (Rp)",
    "Realisasi Aktual (Rp)",
    "Selisih (Rp)",
  ];
  const ihRow = wsItems.addRow(itemHeaders);
  ihRow.height = 22;
  ihRow.eachCell((cell) => {
    cell.font = { name: "Calibri", size: 10, bold: true, color: { argb: "FFFFFFFF" } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0F1C2E" } };
    cell.alignment = { horizontal: "center", vertical: "middle" };
  });

  for (const p of proposals) {
    for (const it of p.items || []) {
      const r = wsItems.addRow([
        p.proposal_number,
        p.title,
        it.category,
        it.item_name,
        it.specification || "-",
        it.vendor_name || "-",
        it.qty,
        it.unit,
        it.unit_price,
        it.subtotal_requested,
        it.actual_spent,
        it.subtotal_requested - it.actual_spent,
      ]);
      r.eachCell((cell, colNum) => {
        cell.font = { name: "Calibri", size: 9.5, color: { argb: "FF0F1C2E" } };
        if (colNum >= 9 && colNum <= 12) {
          cell.numFmt = "#,##0";
          cell.alignment = { horizontal: "right", vertical: "top" };
        } else if (colNum === 7) {
          cell.alignment = { horizontal: "center", vertical: "top" };
        } else {
          cell.alignment = { horizontal: "left", vertical: "top", wrapText: true };
        }
      });
    }
  }

  [20, 26, 22, 28, 30, 18, 8, 12, 16, 18, 18, 16].forEach((w, i) => {
    wsItems.getColumn(i + 1).width = w;
  });

  const buf = await wb.xlsx.writeBuffer();
  const blob = new Blob([buf], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  const safePeriod = periodLabel.toLowerCase().replace(/[^a-z0-9]+/g, "-");
  a.download = `laporan-budget-marketing-${safePeriod}.xlsx`;
  a.click();
  URL.revokeObjectURL(url);
}

export async function exportBudgetProposalPdf(proposal: BudgetProposalRow): Promise<void> {
  const { jsPDF } = await import("jspdf");
  const autoTable = (await import("jspdf-autotable")).default;

  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();

  // Kop Resmi PT. AUFA JAYA INDONESIA
  doc.setFillColor(15, 28, 46);
  doc.rect(0, 0, pageWidth, 30, "F");
  doc.setFillColor(0, 168, 232);
  doc.rect(0, 30, pageWidth, 1.5, "F");

  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(14);
  doc.text("PT. AUFA JAYA INDONESIA", 14, 12);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.text("Jl. BCL Raya No.8 Lemahabang, Cikarang Utara Kab. Bekasi", 14, 18);
  doc.text("Divisi Marketing | Formulir Pengajuan & Laporan Realisasi Budget", 14, 24);

  doc.setFont("helvetica", "bold");
  doc.setFontSize(10);
  doc.text(proposal.proposal_number, pageWidth - 14, 13, { align: "right" });
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.text(`Status: ${proposal.status}`, pageWidth - 14, 19, { align: "right" });
  doc.text(
    `Dicetak: ${new Date().toLocaleDateString("id-ID", { day: "2-digit", month: "short", year: "numeric" })}`,
    pageWidth - 14,
    25,
    { align: "right" }
  );

  // Info Header Pengajuan
  let y = 39;
  doc.setTextColor(15, 28, 46);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(12);
  doc.text(proposal.title, 14, y);
  y += 6;

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  const periodStr = getPeriodLabel(proposal.period_month, proposal.period_year);
  const submittedDate = proposal.submitted_at
    ? new Date(proposal.submitted_at).toLocaleDateString("id-ID", {
        day: "2-digit",
        month: "short",
        year: "numeric",
      })
    : "-";

  doc.text(`Periode: ${periodStr}`, 14, y);
  doc.text(`Cakupan Cabang: ${proposal.branch_scope}`, 80, y);
  doc.text(`Tanggal Ajuan: ${submittedDate}`, pageWidth - 14, y, { align: "right" });
  y += 5.5;

  doc.text(`Diajukan Oleh: ${proposal.submitted_by_name || "-"}`, 14, y);
  if (proposal.approved_by_name) {
    doc.text(`Diproses Oleh: ${proposal.approved_by_name}`, 80, y);
  }
  y += 6;

  if (proposal.objective) {
    doc.setFillColor(245, 247, 250);
    doc.setDrawColor(226, 232, 240);
    const objLines = doc.splitTextToSize(`Tujuan & Target KPI: ${proposal.objective}`, pageWidth - 34);
    const boxH = Math.max(10, objLines.length * 4.2 + 5);
    doc.roundedRect(14, y - 3, pageWidth - 28, boxH, 2, 2, "FD");
    doc.setTextColor(51, 65, 85);
    doc.setFontSize(8);
    doc.text(objLines, 17, y + 1.5);
    y += boxH + 3;
  }

  // Tabel Rincian Item
  const head = [
    ["No", "Kategori", "Item & Spesifikasi", "Vendor", "Qty", "Harga Satuan", "Budget (Rp)", "Realisasi (Rp)", "Selisih (Rp)"],
  ];
  const body = (proposal.items || []).map((it, idx) => {
    const itemDesc = it.specification ? `${it.item_name}\n(${it.specification})` : it.item_name;
    const diff = it.subtotal_requested - it.actual_spent;
    return [
      String(idx + 1),
      it.category,
      itemDesc,
      it.vendor_name || "-",
      `${it.qty} ${it.unit}`,
      Math.round(it.unit_price).toLocaleString("id-ID"),
      Math.round(it.subtotal_requested).toLocaleString("id-ID"),
      Math.round(it.actual_spent).toLocaleString("id-ID"),
      Math.round(diff).toLocaleString("id-ID"),
    ];
  });

  autoTable(doc, {
    startY: y,
    head,
    body,
    theme: "grid",
    styles: { fontSize: 7.2, cellPadding: 2.2, textColor: [15, 28, 46] },
    headStyles: { fillColor: [15, 28, 46], textColor: [255, 255, 255], fontStyle: "bold" },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    columnStyles: {
      0: { halign: "center", cellWidth: 8 },
      1: { cellWidth: 24 },
      2: { cellWidth: 42 },
      3: { cellWidth: 20 },
      4: { halign: "center", cellWidth: 16 },
      5: { halign: "right", cellWidth: 19 },
      6: { halign: "right", cellWidth: 19 },
      7: { halign: "right", cellWidth: 19 },
      8: { halign: "right", cellWidth: 15 },
    },
    margin: { left: 14, right: 14 },
  });

  const finalY = (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY || y + 30;
  let curY = finalY + 6;

  // Ringkasan Total
  const baseBudget = proposal.total_approved > 0 ? proposal.total_approved : proposal.total_requested;
  const remaining = baseBudget - proposal.total_realized;

  if (curY + 55 > pageHeight) {
    doc.addPage();
    curY = 20;
  }

  doc.setFillColor(245, 247, 250);
  doc.setDrawColor(203, 213, 225);
  doc.roundedRect(14, curY, pageWidth - 28, 24, 2, 2, "FD");

  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  doc.setFont("helvetica", "normal");
  doc.text("Total Budget Diajukan", 18, curY + 7);
  doc.text("Total Disetujui", 66, curY + 7);
  doc.text("Total Realisasi Terpakai", 112, curY + 7);
  doc.text("Sisa / Selisih Budget", 160, curY + 7);

  doc.setFont("helvetica", "bold");
  doc.setFontSize(9.5);
  doc.setTextColor(15, 28, 46);
  doc.text(formatRp(proposal.total_requested), 18, curY + 15);
  doc.text(formatRp(proposal.total_approved), 66, curY + 15);
  doc.text(formatRp(proposal.total_realized), 112, curY + 15);
  doc.setTextColor(remaining < 0 ? 190 : 4, remaining < 0 ? 18 : 120, remaining < 0 ? 60 : 87);
  doc.text(formatRp(remaining), 160, curY + 15);
  curY += 30;

  if (proposal.approval_notes) {
    doc.setTextColor(15, 28, 46);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8.5);
    doc.text("Catatan Persetujuan:", 14, curY);
    doc.setFont("helvetica", "normal");
    const noteLines = doc.splitTextToSize(proposal.approval_notes, pageWidth - 28);
    doc.text(noteLines, 14, curY + 4.5);
    curY += noteLines.length * 4.2 + 8;
  }

  // 3 Kolom Tanda Tangan
  if (curY + 34 > pageHeight) {
    doc.addPage();
    curY = 24;
  }

  const colW = (pageWidth - 28) / 3;
  const sigLabels = [
    { top: "Diajukan Oleh,", role: "Manager Marketing", name: proposal.submitted_by_name || "............................" },
    { top: "Diperiksa Oleh,", role: "Manager Finance", name: proposal.approved_by_name || "............................" },
    { top: "Disetujui Oleh,", role: "Pimpinan", name: "............................" },
  ];

  doc.setTextColor(15, 28, 46);
  sigLabels.forEach((s, i) => {
    const cx = 14 + colW * i + colW / 2;
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.5);
    doc.text(s.top, cx, curY, { align: "center" });
    doc.setFont("helvetica", "bold");
    doc.text(s.role, cx, curY + 4.5, { align: "center" });
    doc.setDrawColor(148, 163, 184);
    doc.line(cx - 22, curY + 23, cx + 22, curY + 23);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    doc.text(s.name, cx, curY + 27.5, { align: "center" });
  });

  doc.save(`${proposal.proposal_number}.pdf`);
}
