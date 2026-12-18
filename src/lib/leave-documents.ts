/**
 * Document generators for Centralized Leave System:
 * - PDF Form Cuti via jsPDF (+ jspdf-autotable)
 * - Excel Export via ExcelJS (zero xlsx dependency)
 */

export interface LeaveRequestDoc {
  request_number: string;
  employee_name: string;
  employee_role: string;
  division: string;
  branch_name: string;
  regional: string;
  leave_type: string;
  start_date: string;
  end_date: string;
  total_days: number;
  reason: string;
  pic_pengganti?: string | null;
  target_manager_role?: string | null;
  requires_kepala_teknisi?: boolean | null;
  kepala_teknisi_status?: string | null;
  kepala_teknisi_name?: string | null;
  kepala_teknisi_at?: string | null;
  kepala_teknisi_notes?: string | null;
  approval_status: string;
  manager_approved_name?: string | null;
  manager_approved_at?: string | null;
  regional_approved_name?: string | null;
  regional_approved_at?: string | null;
  hrd_approved_name?: string | null;
  hrd_approved_at?: string | null;
  created_at?: string;
}

function resolveStage1ManagerLabel(req: LeaveRequestDoc): string {
  const vals = [req.target_manager_role, req.employee_role, req.division]
    .map((v) => String(v || "").trim().toUpperCase())
    .filter(Boolean);
  for (const val of vals) {
    if (val === "MANAGER_SALES" || val === "SALES") return "Manager Sales";
    if (val === "MANAGER_MARKETING" || val === "MARKETING") return "Manager Marketing";
    if (val === "MANAGER_TEKNISI" || val === "TEKNISI" || val === "KEPALA_TEKNISI") return "Manager Teknisi";
    if (val === "MANAGER_AR" || val === "STAFF_AR" || val === "AR" || val === "ACCOUNT RECEIVABLE") return "Manager AR";
    if (val === "MANAGER_FINANCE" || val === "STAFF_FINANCE" || val === "FINANCE") return "Manager Finance";
  }
  return "Manager Divisi";
}

function fmtDateTime(iso?: string | null): string {
  if (!iso) return "-";
  return String(iso).slice(0, 16).replace("T", " ");
}

export async function generateLeaveFormPdf(req: LeaveRequestDoc): Promise<void> {
  const { default: jsPDF } = await import("jspdf");
  const { default: autoTable } = await import("jspdf-autotable");

  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });

  // Kop Resmi PT Aufa Jaya Indonesia
  doc.setFillColor(15, 28, 46);
  doc.rect(0, 0, 210, 32, "F");
  doc.setFillColor(0, 168, 232);
  doc.rect(0, 32, 210, 2, "F");

  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(15);
  doc.text("PT AUFA JAYA INDONESIA", 14, 14);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.text("Aufa Jaya Management System | Divisi HRD & SDM", 14, 21);
  doc.text("11 Cabang Nasional — Regional 1 & Regional 2", 14, 26);

  doc.setFont("helvetica", "bold");
  doc.setFontSize(13);
  doc.text("FORM PENGAJUAN CUTI", 196, 15, { align: "right" });
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9.5);
  doc.text(req.request_number || "-", 196, 22, { align: "right" });
  doc.text(`Status: ${req.approval_status}`, 196, 27, { align: "right" });

  // Detail Karyawan & Cuti
  autoTable(doc, {
    startY: 42,
    theme: "grid",
    styles: { fontSize: 9.5, cellPadding: 3.5, textColor: [15, 28, 46] },
    columnStyles: {
      0: { fontStyle: "bold", fillColor: [245, 247, 250], cellWidth: 55 },
      1: { cellWidth: 127 },
    },
    body: [
      ["No. Pengajuan", req.request_number || "-"],
      ["Nama Karyawan", `${req.employee_name} (${req.employee_role})`],
      ["Divisi / Cabang / Regional", `${req.division} / ${req.branch_name} / ${req.regional}`],
      ["Jenis Cuti", req.leave_type],
      ["Periode Tanggal", `${req.start_date} s/d ${req.end_date} (${req.total_days} Hari)`],
      ["Alasan Cuti", req.reason || "-"],
      ["PIC Pengganti Sementara", req.pic_pengganti || "-"],
      ["Tanggal Pengajuan", fmtDateTime(req.created_at)],
    ],
  });

  const yAfter = (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY || 140;

  // Blok Persetujuan Berjenjang (4 Tahap untuk TEKNISI, 3 Tahap untuk divisi lain)
  const sigY = yAfter + 14;
  const is4Step = Boolean(req.requires_kepala_teknisi || req.kepala_teknisi_name);
  doc.setTextColor(15, 28, 46);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10);
  doc.text(
    is4Step ? "Persetujuan Berjenjang (4 Tahap):" : "Persetujuan Berjenjang (3 Tahap):",
    14,
    sigY
  );

  const stage1Title = `Tahap ${is4Step ? 2 : 1}: ${resolveStage1ManagerLabel(req)}`;
  const blocks = is4Step
    ? [
        {
          x: 14,
          w: 43,
          title: "Tahap 1: Kepala Teknisi",
          name: req.kepala_teknisi_name || "-",
          date: fmtDateTime(req.kepala_teknisi_at),
        },
        {
          x: 60.3,
          w: 43,
          title: stage1Title,
          name: req.manager_approved_name || "-",
          date: fmtDateTime(req.manager_approved_at),
        },
        {
          x: 106.6,
          w: 43,
          title: "Tahap 3: Kepala Regional",
          name: req.regional_approved_name || "-",
          date: fmtDateTime(req.regional_approved_at),
        },
        {
          x: 153,
          w: 43,
          title: "Tahap 4: HRD (Final)",
          name: req.hrd_approved_name || "-",
          date: fmtDateTime(req.hrd_approved_at),
        },
      ]
    : [
        {
          x: 14,
          w: 54,
          title: stage1Title,
          name: req.manager_approved_name || "(Langsung Regional / Skip)",
          date: fmtDateTime(req.manager_approved_at),
        },
        {
          x: 78,
          w: 54,
          title: "Tahap 2: Kepala Regional",
          name: req.regional_approved_name || "-",
          date: fmtDateTime(req.regional_approved_at),
        },
        {
          x: 142,
          w: 54,
          title: "Tahap 3: HRD (Final)",
          name: req.hrd_approved_name || "-",
          date: fmtDateTime(req.hrd_approved_at),
        },
      ];

  for (const b of blocks) {
    const cx = b.x + b.w / 2;
    doc.setDrawColor(203, 213, 225);
    doc.rect(b.x, sigY + 4, b.w, 40);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(is4Step ? 7.5 : 8.5);
    doc.text(b.title, cx, sigY + 10, { align: "center" });
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8);
    doc.setTextColor(5, 150, 105);
    doc.text("DISETUJUI", cx, sigY + 21, { align: "center" });
    doc.setTextColor(15, 28, 46);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(is4Step ? 7.5 : 8.5);
    doc.text(b.name.slice(0, is4Step ? 22 : 26), cx, sigY + 32, { align: "center" });
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7);
    doc.text(b.date, cx, sigY + 38, { align: "center" });
  }

  const safeNo = (req.request_number || "FORM_CUTI").replace(/[^a-zA-Z0-9_-]/g, "_");
  doc.save(`${safeNo}.pdf`);
}

export async function exportLeaveRequestsExcel(
  rows: LeaveRequestDoc[],
  filename = "rekap-cuti-seluruh-divisi.xlsx"
): Promise<void> {
  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Rekap Cuti");

  ws.columns = [
    { header: "No", width: 6 },
    { header: "No. Pengajuan", width: 22 },
    { header: "Nama Karyawan", width: 24 },
    { header: "Divisi", width: 16 },
    { header: "Cabang", width: 16 },
    { header: "Regional", width: 14 },
    { header: "Jenis Cuti", width: 18 },
    { header: "Tgl Mulai", width: 13 },
    { header: "Tgl Selesai", width: 13 },
    { header: "Total Hari", width: 11 },
    { header: "Alasan", width: 32 },
    { header: "PIC Pengganti", width: 20 },
    { header: "Status", width: 22 },
    { header: "ACC Kepala Teknisi", width: 20 },
    { header: "ACC Manager", width: 20 },
    { header: "ACC Kepala Regional", width: 20 },
    { header: "ACC HRD", width: 20 },
  ];

  const headerRow = ws.getRow(1);
  headerRow.eachCell((c) => {
    c.font = { bold: true, color: { argb: "FFFFFFFF" } };
    c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0F1C2E" } };
  });

  rows.forEach((r, idx) => {
    ws.addRow([
      idx + 1,
      r.request_number,
      r.employee_name,
      r.division,
      r.branch_name,
      r.regional,
      r.leave_type,
      r.start_date,
      r.end_date,
      r.total_days,
      r.reason,
      r.pic_pengganti || "-",
      r.approval_status,
      r.kepala_teknisi_name || "-",
      r.manager_approved_name || "-",
      r.regional_approved_name || "-",
      r.hrd_approved_name || "-",
    ]);
  });

  const buf = await wb.xlsx.writeBuffer();
  const blob = new Blob([buf], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename.endsWith(".xlsx") ? filename : `${filename}.xlsx`;
  a.click();
  URL.revokeObjectURL(url);
}
