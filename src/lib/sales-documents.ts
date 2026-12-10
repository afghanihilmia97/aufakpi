/**
 * Client-side document generators for Sales Order & Incentive Batch Rekap.
 * Uses jsPDF (+ jspdf-autotable) for PDF and ExcelJS for .xlsx (zero xlsx dependency).
 */

export interface SalesOrderDocData {
  so_number: string;
  transaction_date: string;
  customer_name: string;
  instansi: string;
  sales_name: string;
  regional_id?: number | null;
  jenis_transaksi: string;
  category: string;
  machine_type: string;
  unit_count: number;
  nilai_transaksi: number;
  status_pengiriman: string;
  status_kontrak_sewa: string;
  status_pembayaran: string;
  so_approval_status: string;
  notes?: string | null;
}

export interface IncentiveBatchDocData {
  batch_number: string;
  period_month: string;
  status: string;
  created_by_name?: string | null;
  created_at: string;
  total_items: number;
  total_amount: number;
}

export interface IncentiveBatchItemDoc {
  so_number?: string | null;
  sales_name: string;
  customer_name?: string | null;
  instansi?: string | null;
  jenis_transaksi: string;
  machine_type?: string | null;
  unit_count: number;
  nilai_transaksi: number;
  incentive_amount: number;
}

function formatRp(n: number): string {
  return `Rp ${Number(n || 0).toLocaleString("id-ID")}`;
}

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export async function generateSalesOrderPdf(so: SalesOrderDocData): Promise<void> {
  const { default: jsPDF } = await import("jspdf");
  const { default: autoTable } = await import("jspdf-autotable");

  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });

  // Corporate Header (Navy #0F1C2E + Cyan #00A8E8)
  doc.setFillColor(15, 28, 46);
  doc.rect(0, 0, 210, 32, "F");
  doc.setFillColor(0, 168, 232);
  doc.rect(0, 32, 210, 2, "F");

  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(16);
  doc.text("PT AUFA JAYA INDONESIA", 14, 14);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.text("Rental & Penjualan Mesin Fotocopy | 11 Cabang Nasional", 14, 20);
  doc.text("Aufa Jaya Management System", 14, 25);

  doc.setFont("helvetica", "bold");
  doc.setFontSize(14);
  doc.text("SALES ORDER (SO)", 196, 15, { align: "right" });
  doc.setFont("helvetica", "normal");
  doc.setFontSize(10);
  doc.text(so.so_number || "-", 196, 22, { align: "right" });
  doc.setFontSize(8.5);
  doc.text(`Tanggal: ${so.transaction_date || "-"}`, 196, 27, { align: "right" });

  // Info Klien & Sales
  doc.setTextColor(15, 28, 46);
  autoTable(doc, {
    startY: 40,
    theme: "grid",
    styles: { fontSize: 9, cellPadding: 3 },
    headStyles: { fillColor: [241, 245, 249], textColor: [15, 28, 46], fontStyle: "bold" },
    head: [["Informasi Klien", "Informasi Sales & Status"]],
    body: [
      [
        `Klien / PIC : ${so.customer_name || "-"}\nInstansi / PT : ${so.instansi || "-"}\nJenis Transaksi : ${so.jenis_transaksi}`,
        `Nama Sales : ${so.sales_name || "-"}\nRegional : ${so.regional_id ? `Regional ${so.regional_id}` : "-"}\nStatus Approval SO : ${so.so_approval_status}`,
      ],
    ],
  });

  // Tabel Detail Unit
  const yAfterInfo = (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY || 72;
  autoTable(doc, {
    startY: yAfterInfo + 6,
    theme: "striped",
    styles: { fontSize: 9, cellPadding: 3 },
    headStyles: { fillColor: [15, 28, 46], textColor: [255, 255, 255], fontStyle: "bold" },
    head: [["No", "Kategori", "Tipe Mesin / Detail", "Qty Unit", "Nilai Transaksi"]],
    body: [
      [
        "1",
        `${so.jenis_transaksi} (${so.category})`,
        so.machine_type || "-",
        `${so.unit_count} unit`,
        formatRp(so.nilai_transaksi),
      ],
    ],
    foot: [["", "", "TOTAL NILAI TRANSAKSI", `${so.unit_count} unit`, formatRp(so.nilai_transaksi)]],
    footStyles: { fillColor: [241, 245, 249], textColor: [15, 28, 46], fontStyle: "bold" },
  });

  // Status Pemenuhan & Keterangan
  const yAfterDetail = (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY || 115;
  doc.setFontSize(9);
  doc.setFont("helvetica", "bold");
  doc.text("Status Pemenuhan & Keterangan:", 14, yAfterDetail + 10);
  doc.setFont("helvetica", "normal");
  doc.text(`• Pengiriman Unit : ${so.status_pengiriman}`, 14, yAfterDetail + 16);
  doc.text(
    so.jenis_transaksi === "SEWA"
      ? `• Kontrak Sewa : ${so.status_kontrak_sewa}`
      : `• Status Pembayaran : ${so.status_pembayaran}`,
    14,
    yAfterDetail + 21
  );
  doc.text(`• Keterangan : ${so.notes || "-"}`, 14, yAfterDetail + 26, { maxWidth: 180 });

  // Blok Tanda Tangan 3 Tahap: Sales Manager, Regional Head, HRD
  const sigY = Math.max(yAfterDetail + 48, 210);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9.5);
  doc.text("Persetujuan Berjenjang (3 Tahap):", 14, sigY);

  const cols = [
    { x: 14, title: "Tahap 1: Sales Manager" },
    { x: 78, title: "Tahap 2: Regional Head" },
    { x: 142, title: "Tahap 3: HRD" },
  ];
  for (const col of cols) {
    doc.setDrawColor(203, 213, 225);
    doc.rect(col.x, sigY + 4, 54, 34);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8.5);
    doc.text(col.title, col.x + 27, sigY + 10, { align: "center" });
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    doc.text("( ____________________ )", col.x + 27, sigY + 33, { align: "center" });
  }

  const safeNo = (so.so_number || "SO").replace(/[^a-zA-Z0-9_-]/g, "_");
  doc.save(`${safeNo}.pdf`);
}

export async function generateSalesOrderExcel(so: SalesOrderDocData): Promise<void> {
  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Sales Order");

  ws.columns = [
    { width: 24 },
    { width: 28 },
    { width: 24 },
    { width: 26 },
  ];

  ws.mergeCells("A1:D1");
  ws.getCell("A1").value = "PT AUFA JAYA INDONESIA — SALES ORDER (SO)";
  ws.getCell("A1").font = { bold: true, size: 14, color: { argb: "FFFFFFFF" } };
  ws.getCell("A1").fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0F1C2E" } };
  ws.getCell("A1").alignment = { horizontal: "center", vertical: "middle" };
  ws.getRow(1).height = 28;

  const metaRows: [string, string, string, string][] = [
    ["No. Sales Order", so.so_number || "-", "Tanggal Closing", so.transaction_date || "-"],
    ["Nama Klien / PIC", so.customer_name || "-", "Nama Sales", so.sales_name || "-"],
    ["Instansi / PT", so.instansi || "-", "Regional", so.regional_id ? `Regional ${so.regional_id}` : "-"],
    ["Jenis Transaksi", so.jenis_transaksi, "Status Approval SO", so.so_approval_status],
    ["Status Pengiriman", so.status_pengiriman, so.jenis_transaksi === "SEWA" ? "Status Kontrak Sewa" : "Status Pembayaran", so.jenis_transaksi === "SEWA" ? so.status_kontrak_sewa : so.status_pembayaran],
  ];

  metaRows.forEach((r) => {
    const row = ws.addRow(r);
    row.getCell(1).font = { bold: true };
    row.getCell(3).font = { bold: true };
  });

  ws.addRow([]);
  const hdr = ws.addRow(["Kategori", "Tipe Mesin", "Jumlah Unit", "Nilai Transaksi (Rp)"]);
  hdr.eachCell((c) => {
    c.font = { bold: true, color: { argb: "FFFFFFFF" } };
    c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0F1C2E" } };
  });
  ws.addRow([`${so.jenis_transaksi} (${so.category})`, so.machine_type || "-", so.unit_count, Number(so.nilai_transaksi || 0)]);
  ws.addRow(["Keterangan", so.notes || "-", "", ""]);
  ws.addRow([]);
  ws.addRow(["PERSETUJUAN BERJENJANG (3 TAHAP)", "", "", ""]).font = { bold: true };
  ws.addRow(["Tahap 1: Sales Manager", "Tahap 2: Regional Head", "Tahap 3: HRD", ""]);
  ws.addRow(["", "", "", ""]);
  ws.addRow(["( __________________ )", "( __________________ )", "( __________________ )", ""]);

  const buf = await wb.xlsx.writeBuffer();
  const safeNo = (so.so_number || "SO").replace(/[^a-zA-Z0-9_-]/g, "_");
  downloadBlob(
    new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }),
    `${safeNo}.xlsx`
  );
}

export async function generateIncentiveBatchPdf(
  batch: IncentiveBatchDocData,
  items: IncentiveBatchItemDoc[]
): Promise<void> {
  const { default: jsPDF } = await import("jspdf");
  const { default: autoTable } = await import("jspdf-autotable");

  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });

  doc.setFillColor(15, 28, 46);
  doc.rect(0, 0, 297, 26, "F");
  doc.setFillColor(0, 168, 232);
  doc.rect(0, 26, 297, 1.5, "F");

  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(14);
  doc.text("PT AUFA JAYA INDONESIA — REKAP BATCH PENGAJUAN INSENTIF SALES", 14, 12);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9.5);
  doc.text(`No. Batch: ${batch.batch_number}  |  Periode: ${batch.period_month}  |  Status: ${batch.status}`, 14, 20);

  autoTable(doc, {
    startY: 32,
    theme: "striped",
    styles: { fontSize: 8.5, cellPadding: 2.5 },
    headStyles: { fillColor: [15, 28, 46], textColor: [255, 255, 255], fontStyle: "bold" },
    head: [["No", "No. SO", "Sales", "Klien / Instansi", "Jenis", "Tipe Mesin", "Unit", "Nilai Transaksi", "Nominal Insentif"]],
    body: items.map((it, idx) => [
      String(idx + 1),
      it.so_number || "-",
      it.sales_name || "-",
      `${it.customer_name || "-"} / ${it.instansi || "-"}`,
      it.jenis_transaksi,
      it.machine_type || "-",
      String(it.unit_count),
      formatRp(it.nilai_transaksi),
      formatRp(it.incentive_amount),
    ]),
    foot: [[
      "", "", "", "", "", "TOTAL BATCH",
      String(items.reduce((a, b) => a + Number(b.unit_count || 0), 0)),
      formatRp(items.reduce((a, b) => a + Number(b.nilai_transaksi || 0), 0)),
      formatRp(batch.total_amount),
    ]],
    footStyles: { fillColor: [241, 245, 249], textColor: [15, 28, 46], fontStyle: "bold" },
  });

  const finalY = (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY || 120;
  const sigY = Math.min(finalY + 12, 160);
  doc.setTextColor(15, 28, 46);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9.5);
  doc.text("Persetujuan Berjenjang (Sales Manager > Regional Head > HRD):", 14, sigY);

  const cols = [
    { x: 14, title: "Tahap 1: Sales Manager" },
    { x: 108, title: "Tahap 2: Regional Head" },
    { x: 202, title: "Tahap 3: HRD" },
  ];
  for (const col of cols) {
    doc.setDrawColor(203, 213, 225);
    doc.rect(col.x, sigY + 4, 80, 30);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8.5);
    doc.text(col.title, col.x + 40, sigY + 10, { align: "center" });
    doc.setFont("helvetica", "normal");
    doc.text("( ________________________ )", col.x + 40, sigY + 29, { align: "center" });
  }

  const safeNo = batch.batch_number.replace(/[^a-zA-Z0-9_-]/g, "_");
  doc.save(`${safeNo}.pdf`);
}

export async function generateIncentiveBatchExcel(
  batch: IncentiveBatchDocData,
  items: IncentiveBatchItemDoc[]
): Promise<void> {
  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Rekap Batch Insentif");

  ws.columns = [
    { width: 6 },
    { width: 22 },
    { width: 20 },
    { width: 28 },
    { width: 10 },
    { width: 22 },
    { width: 8 },
    { width: 18 },
    { width: 18 },
  ];

  ws.mergeCells("A1:I1");
  ws.getCell("A1").value = `PT AUFA JAYA INDONESIA — REKAP BATCH INSENTIF (${batch.batch_number})`;
  ws.getCell("A1").font = { bold: true, size: 13, color: { argb: "FFFFFFFF" } };
  ws.getCell("A1").fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0F1C2E" } };
  ws.getCell("A1").alignment = { horizontal: "center", vertical: "middle" };
  ws.getRow(1).height = 26;

  ws.addRow([`Periode: ${batch.period_month}`, "", `Status: ${batch.status}`, "", `Jumlah Item: ${batch.total_items}`, "", "", "Total Insentif:", Number(batch.total_amount || 0)]);
  ws.addRow([]);

  const hdr = ws.addRow(["No", "No. SO", "Sales", "Klien / Instansi", "Jenis", "Tipe Mesin", "Unit", "Nilai Transaksi", "Nominal Insentif"]);
  hdr.eachCell((c) => {
    c.font = { bold: true, color: { argb: "FFFFFFFF" } };
    c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0F1C2E" } };
  });

  items.forEach((it, idx) => {
    ws.addRow([
      idx + 1,
      it.so_number || "-",
      it.sales_name || "-",
      `${it.customer_name || "-"} / ${it.instansi || "-"}`,
      it.jenis_transaksi,
      it.machine_type || "-",
      it.unit_count,
      Number(it.nilai_transaksi || 0),
      Number(it.incentive_amount || 0),
    ]);
  });

  const totRow = ws.addRow([
    "", "", "", "", "", "TOTAL",
    items.reduce((a, b) => a + Number(b.unit_count || 0), 0),
    items.reduce((a, b) => a + Number(b.nilai_transaksi || 0), 0),
    Number(batch.total_amount || 0),
  ]);
  totRow.font = { bold: true };

  ws.addRow([]);
  ws.addRow(["PERSETUJUAN BERJENJANG (3 TAHAP)", "", "", "", "", "", "", "", ""]).font = { bold: true };
  ws.addRow(["Tahap 1: Sales Manager", "", "", "Tahap 2: Regional Head", "", "", "Tahap 3: HRD", "", ""]);
  ws.addRow([]);
  ws.addRow(["( __________________ )", "", "", "( __________________ )", "", "", "( __________________ )", "", ""]);

  const buf = await wb.xlsx.writeBuffer();
  const safeNo = batch.batch_number.replace(/[^a-zA-Z0-9_-]/g, "_");
  downloadBlob(
    new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }),
    `${safeNo}.xlsx`
  );
}
