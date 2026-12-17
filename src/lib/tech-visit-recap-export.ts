import ExcelJS from "exceljs";
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import { getMonthName, type VisitRecapDataset } from "@/lib/tech-visit-recap";

function formatPct(val: number): string {
  return `${val.toFixed(2)}%`;
}

export async function generateVisitRecapExcelBuffer(dataset: VisitRecapDataset): Promise<Buffer> {
  const { selectedBranch, year, month, daysInMonth, workingDays, rows, metrics } = dataset;
  const monthName = getMonthName(month);
  const totalCols = 2 + daysInMonth; // NO + Konsumen + 1..daysInMonth

  const wb = new ExcelJS.Workbook();
  wb.creator = "PT. AUFA JAYA INDONESIA";
  wb.created = new Date();

  const ws = wb.addWorksheet(`Rekap ${selectedBranch}`.slice(0, 31), {
    pageSetup: {
      paperSize: 9, // A4
      orientation: "landscape",
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
    },
  });

  // Kop Perusahaan
  ws.mergeCells(1, 1, 1, totalCols);
  const companyCell = ws.getCell(1, 1);
  companyCell.value = "PT. AUFA JAYA INDONESIA";
  companyCell.font = { name: "Calibri", size: 15, bold: true, color: { argb: "FFFFFFFF" } };
  companyCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0F1C2E" } };
  companyCell.alignment = { horizontal: "center", vertical: "middle" };
  ws.getRow(1).height = 28;

  ws.mergeCells(2, 1, 2, totalCols);
  const titleCell = ws.getCell(2, 1);
  titleCell.value = `REKAP KUNJUNGAN TEKNISI CABANG ${selectedBranch.toUpperCase()}`;
  titleCell.font = { name: "Calibri", size: 12, bold: true, color: { argb: "FF0F1C2E" } };
  titleCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE8F1FA" } };
  titleCell.alignment = { horizontal: "center", vertical: "middle" };
  ws.getRow(2).height = 22;

  ws.mergeCells(3, 1, 3, totalCols);
  const periodCell = ws.getCell(3, 1);
  periodCell.value = `Kunjungan Teknisi Periode 1 ${monthName} s/d ${daysInMonth} ${monthName} ${year} - Cabang ${selectedBranch}`;
  periodCell.font = { name: "Calibri", size: 10, italic: true, color: { argb: "FF334155" } };
  periodCell.alignment = { horizontal: "center", vertical: "middle" };
  ws.getRow(3).height = 18;

  ws.addRow([]);

  // Header Tabel Matriks
  const headerValues: (string | number)[] = ["NO", "KONSUMEN"];
  for (let d = 1; d <= daysInMonth; d++) headerValues.push(d);

  const headerRow = ws.addRow(headerValues);
  headerRow.height = 22;
  headerRow.eachCell((cell) => {
    cell.font = { name: "Calibri", size: 9, bold: true, color: { argb: "FFFFFFFF" } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0F1C2E" } };
    cell.alignment = { horizontal: "center", vertical: "middle" };
    cell.border = {
      top: { style: "thin", color: { argb: "FFCBD5E1" } },
      bottom: { style: "thin", color: { argb: "FFCBD5E1" } },
      left: { style: "thin", color: { argb: "FFCBD5E1" } },
      right: { style: "thin", color: { argb: "FFCBD5E1" } },
    };
  });

  // Baris Data Mesin
  rows.forEach((row, idx) => {
    const vals: (string | number)[] = [idx + 1, row.client_pt || "-"];
    for (let d = 1; d <= daysInMonth; d++) {
      vals.push(row.days[d]?.code || "");
    }
    const excelRow = ws.addRow(vals);
    excelRow.height = 18;

    excelRow.eachCell((cell, colNumber) => {
      cell.border = {
        top: { style: "thin", color: { argb: "FFCBD5E1" } },
        bottom: { style: "thin", color: { argb: "FFCBD5E1" } },
        left: { style: "thin", color: { argb: "FFCBD5E1" } },
        right: { style: "thin", color: { argb: "FFCBD5E1" } },
      };

      if (row.isUnvisited) {
        cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFC0504D" } };
        cell.font = {
          name: "Calibri",
          size: 9,
          bold: colNumber <= 2,
          color: { argb: "FFFFFFFF" },
        };
      } else {
        const code = colNumber >= 3 ? String(cell.value || "") : "";
        let bg = idx % 2 === 1 ? "FFF8FAFC" : "FFFFFFFF";
        let fg = "FF0F1C2E";
        if (code === "PM") {
          bg = "FFD1FAE5";
          fg = "FF065F46";
        } else if (code === "CR") {
          bg = "FFE0F2FE";
          fg = "FF075985";
        } else if (code === "PB") {
          bg = "FFE0E7FF";
          fg = "FF3730A3";
        } else if (code === "FU") {
          bg = "FFFEF3C7";
          fg = "FF92400E";
        } else if (code === "LL") {
          bg = "FFF1F5F9";
          fg = "FF334155";
        }
        cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: bg } };
        cell.font = {
          name: "Calibri",
          size: 9,
          bold: colNumber >= 3 && code !== "",
          color: { argb: fg },
        };
      }

      cell.alignment = {
        horizontal: colNumber === 2 ? "left" : "center",
        vertical: "middle",
        wrapText: colNumber === 2,
      };
    });
  });

  // Spasi sebelum blok 11 metrik
  ws.addRow([]);

  const summaryHeaderRow = ws.addRow([
    `Kunjungan Teknisi Periode 1 ${monthName} s/d ${daysInMonth} ${monthName} ${year} - Cabang ${selectedBranch}`,
  ]);
  ws.mergeCells(summaryHeaderRow.number, 1, summaryHeaderRow.number, totalCols);
  const shCell = ws.getCell(summaryHeaderRow.number, 1);
  shCell.font = { name: "Calibri", size: 11, bold: true, color: { argb: "FFFFFFFF" } };
  shCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0F1C2E" } };
  shCell.alignment = { horizontal: "left", vertical: "middle" };
  summaryHeaderRow.height = 22;

  const leftMetrics: [string, string | number][] = [
    ["Jumlah Kunjungan Maintenance / PM", metrics.jumlahPM],
    ["Jumlah Kunjungan Call Repair / Trouble (CR)", metrics.jumlahCR],
    ["Jumlah Kunjungan Instalasi / PB", metrics.jumlahPB],
    ["Jumlah Kunjungan Follow Up / FU", metrics.jumlahFU],
    ["Jumlah Kunjungan Lain Lain / LL", metrics.jumlahLL],
    ["Total Mesin", metrics.totalMesin],
  ];

  const rightMetrics: [string, string | number][] = [
    ["Yang Belum Dikunjungi", metrics.belumDikunjungi],
    ["Yang Sudah Dikunjungi", metrics.sudahDikunjungi],
    ["Persentase Kunjungan", formatPct(metrics.persentaseKunjungan)],
    ["Persentase Konsumen Yang Belum Dikunjungi", formatPct(metrics.persentaseBelumDikunjungi)],
    [`Persentasi Panggilan Per Hari (Hari Kerja: ${workingDays})`, formatPct(metrics.persentasePanggilanPerHari)],
    ["Keterangan Kode", "PM: Maintenance | CR: Call Repair | PB: Pasang Baru | FU: Follow Up | LL: Lain-Lain"],
  ];

  for (let i = 0; i < 6; i++) {
    const r = ws.addRow([]);
    r.height = 19;
    const rn = r.number;

    // Kolom Kiri: A..B untuk label (atau A..G), H..J untuk nilai
    ws.mergeCells(rn, 1, rn, 8);
    ws.mergeCells(rn, 9, rn, 11);
    const lLabel = ws.getCell(rn, 1);
    const lVal = ws.getCell(rn, 9);
    lLabel.value = leftMetrics[i][0];
    lVal.value = leftMetrics[i][1];
    lLabel.font = { name: "Calibri", size: 9.5, bold: i === 5, color: { argb: "FF0F1C2E" } };
    lVal.font = { name: "Calibri", size: 9.5, bold: true, color: { argb: "FF0F1C2E" } };
    lLabel.alignment = { horizontal: "left", vertical: "middle" };
    lVal.alignment = { horizontal: "right", vertical: "middle" };

    // Kolom Kanan: M..W untuk label, X..end untuk nilai
    const rightLabelStart = 13;
    const rightLabelEnd = Math.min(totalCols - 4, 24);
    const rightValStart = rightLabelEnd + 1;
    ws.mergeCells(rn, rightLabelStart, rn, rightLabelEnd);
    ws.mergeCells(rn, rightValStart, rn, totalCols);
    const rLabel = ws.getCell(rn, rightLabelStart);
    const rVal = ws.getCell(rn, rightValStart);
    rLabel.value = rightMetrics[i][0];
    rVal.value = rightMetrics[i][1];
    const isRedRow = i === 0 || i === 3;
    rLabel.font = {
      name: "Calibri",
      size: 9.5,
      bold: isRedRow || i === 2,
      color: { argb: isRedRow ? "FFC0504D" : "FF0F1C2E" },
    };
    rVal.font = {
      name: "Calibri",
      size: i === 5 ? 8 : 9.5,
      bold: i !== 5,
      color: { argb: isRedRow ? "FFC0504D" : "FF0F1C2E" },
    };
    rLabel.alignment = { horizontal: "left", vertical: "middle" };
    rVal.alignment = { horizontal: i === 5 ? "left" : "right", vertical: "middle" };

    const borderStyle = { style: "thin" as const, color: { argb: "FFCBD5E1" } };
    [1, 9, rightLabelStart, rightValStart].forEach((c) => {
      const cell = ws.getCell(rn, c);
      cell.fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: i % 2 === 0 ? "FFF8FAFC" : "FFFFFFFF" },
      };
      cell.border = { top: borderStyle, bottom: borderStyle, left: borderStyle, right: borderStyle };
    });
  }

  // Lebar kolom
  ws.getColumn(1).width = 5;
  ws.getColumn(2).width = 34;
  for (let d = 1; d <= daysInMonth; d++) {
    ws.getColumn(2 + d).width = 4.2;
  }

  ws.views = [{ state: "frozen", xSplit: 2, ySplit: 5 }];

  const arrayBuf = await wb.xlsx.writeBuffer();
  return Buffer.from(arrayBuf);
}

export function generateVisitRecapPdfBuffer(dataset: VisitRecapDataset): Buffer {
  const { selectedBranch, year, month, daysInMonth, workingDays, rows, metrics } = dataset;
  const monthName = getMonthName(month);

  const doc = new jsPDF({ orientation: "landscape", unit: "pt", format: "a4" });
  const pageWidth = doc.internal.pageSize.getWidth();

  // Kop Perusahaan PT. AUFA JAYA INDONESIA
  doc.setFillColor(15, 28, 46);
  doc.rect(24, 18, pageWidth - 48, 42, "F");

  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(13);
  doc.text("PT. AUFA JAYA INDONESIA", pageWidth / 2, 34, { align: "center" });

  doc.setFontSize(10);
  doc.text(`REKAP KUNJUNGAN TEKNISI ${selectedBranch.toUpperCase()}`, pageWidth / 2, 48, {
    align: "center",
  });

  doc.setTextColor(51, 65, 85);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.text(
    `Kunjungan Teknisi Periode 1 ${monthName} s/d ${daysInMonth} ${monthName} ${year} - Cabang ${selectedBranch}`,
    pageWidth / 2,
    72,
    { align: "center" }
  );

  // Header & Body Tabel Matriks
  const headRow: string[] = ["NO", "KONSUMEN"];
  for (let d = 1; d <= daysInMonth; d++) headRow.push(String(d));

  const bodyRows: string[][] = rows.map((row, idx) => {
    const r = [String(idx + 1), row.client_pt || "-"];
    for (let d = 1; d <= daysInMonth; d++) {
      r.push(row.days[d]?.code || "");
    }
    return r;
  });

  const usableWidth = pageWidth - 48; // ~794pt on A4 landscape
  const noWidth = 22;
  const konsumenWidth = 148;
  const dayColWidth = (usableWidth - noWidth - konsumenWidth) / daysInMonth;

  const columnStyles: Record<number, { cellWidth: number; halign?: "left" | "center" | "right" }> = {
    0: { cellWidth: noWidth, halign: "center" },
    1: { cellWidth: konsumenWidth, halign: "left" },
  };
  for (let d = 1; d <= daysInMonth; d++) {
    columnStyles[1 + d] = { cellWidth: dayColWidth, halign: "center" };
  }

  autoTable(doc, {
    startY: 80,
    margin: { left: 24, right: 24 },
    head: [headRow],
    body: bodyRows,
    styles: {
      fontSize: 6.5,
      cellPadding: 2,
      lineColor: [203, 213, 225],
      lineWidth: 0.4,
      textColor: [15, 28, 46],
    },
    headStyles: {
      fillColor: [15, 28, 46],
      textColor: [255, 255, 255],
      fontStyle: "bold",
      halign: "center",
    },
    columnStyles,
    didParseCell: (data) => {
      if (data.section === "body") {
        const rowObj = rows[data.row.index];
        if (rowObj?.isUnvisited) {
          data.cell.styles.fillColor = [192, 80, 77]; // #C0504D
          data.cell.styles.textColor = [255, 255, 255];
          if (data.column.index <= 1) data.cell.styles.fontStyle = "bold";
        } else if (data.column.index >= 2) {
          const val = String(data.cell.raw || "");
          if (val === "PM") {
            data.cell.styles.fillColor = [209, 250, 229];
            data.cell.styles.textColor = [6, 95, 70];
            data.cell.styles.fontStyle = "bold";
          } else if (val === "CR") {
            data.cell.styles.fillColor = [224, 242, 254];
            data.cell.styles.textColor = [7, 89, 133];
            data.cell.styles.fontStyle = "bold";
          } else if (val === "PB") {
            data.cell.styles.fillColor = [224, 231, 255];
            data.cell.styles.textColor = [55, 48, 163];
            data.cell.styles.fontStyle = "bold";
          } else if (val === "FU") {
            data.cell.styles.fillColor = [254, 243, 199];
            data.cell.styles.textColor = [146, 64, 14];
            data.cell.styles.fontStyle = "bold";
          } else if (val === "LL") {
            data.cell.styles.fillColor = [241, 245, 249];
            data.cell.styles.textColor = [51, 65, 85];
            data.cell.styles.fontStyle = "bold";
          }
        }
      }
    },
  });

  // Blok 11 Metrik Perhitungan di Bagian Bawah
  const finalY = (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY || 120;
  const pageHeight = doc.internal.pageSize.getHeight();
  let summaryY = finalY + 14;
  if (summaryY + 135 > pageHeight) {
    doc.addPage();
    summaryY = 30;
  }

  doc.setFillColor(15, 28, 46);
  doc.rect(24, summaryY, usableWidth, 18, "F");
  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.5);
  doc.text(
    `Kunjungan Teknisi Periode 1 ${monthName} s/d ${daysInMonth} ${monthName} ${year} - Cabang ${selectedBranch}`,
    30,
    summaryY + 12
  );

  autoTable(doc, {
    startY: summaryY + 20,
    margin: { left: 24, right: 24 },
    body: [
      [
        "Jumlah Kunjungan Maintenance / PM",
        String(metrics.jumlahPM),
        "Yang Belum Dikunjungi",
        String(metrics.belumDikunjungi),
      ],
      [
        "Jumlah Kunjungan Call Repair / Trouble (CR)",
        String(metrics.jumlahCR),
        "Yang Sudah Dikunjungi",
        String(metrics.sudahDikunjungi),
      ],
      [
        "Jumlah Kunjungan Instalasi / PB",
        String(metrics.jumlahPB),
        "Persentase Kunjungan",
        formatPct(metrics.persentaseKunjungan),
      ],
      [
        "Jumlah Kunjungan Follow Up / FU",
        String(metrics.jumlahFU),
        "Persentase Konsumen Yang Belum Dikunjungi",
        formatPct(metrics.persentaseBelumDikunjungi),
      ],
      [
        "Jumlah Kunjungan Lain Lain / LL",
        String(metrics.jumlahLL),
        `Persentasi Panggilan Per Hari (Hari Kerja: ${workingDays})`,
        formatPct(metrics.persentasePanggilanPerHari),
      ],
      [
        "Total Mesin",
        String(metrics.totalMesin),
        "Keterangan Kode",
        "PM: Maintenance | CR: Call Repair | PB: Pasang Baru | FU: Follow Up | LL: Lain-Lain",
      ],
    ],
    styles: {
      fontSize: 8,
      cellPadding: 4,
      lineColor: [203, 213, 225],
      lineWidth: 0.4,
      textColor: [15, 28, 46],
    },
    columnStyles: {
      0: { cellWidth: usableWidth * 0.34, fontStyle: "normal" },
      1: { cellWidth: usableWidth * 0.12, halign: "right", fontStyle: "bold" },
      2: { cellWidth: usableWidth * 0.36, fontStyle: "normal" },
      3: { cellWidth: usableWidth * 0.18, halign: "right", fontStyle: "bold" },
    },
    didParseCell: (data) => {
      if (data.section === "body") {
        if ((data.row.index === 0 || data.row.index === 3) && data.column.index >= 2) {
          data.cell.styles.textColor = [192, 80, 77];
          data.cell.styles.fontStyle = "bold";
        }
        if (data.row.index === 5 && data.column.index === 0) {
          data.cell.styles.fontStyle = "bold";
        }
        if (data.row.index === 5 && data.column.index === 3) {
          data.cell.styles.fontSize = 6.5;
          data.cell.styles.fontStyle = "normal";
          data.cell.styles.halign = "left";
        }
      }
    },
  });

  return Buffer.from(doc.output("arraybuffer"));
}
