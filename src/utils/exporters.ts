import ExcelJS from 'exceljs';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import QRCode from 'qrcode';
import { CompanySettings, Receipt } from '../types/erp';
import { formatBDT, formatDateDDMMYYYY } from './formatters';

export async function generateQrDataUrl(text: string): Promise<string> {
  try {
    return await QRCode.toDataURL(text, {
      margin: 1,
      width: 140,
      color: { dark: '#0B2545', light: '#FFFFFF' },
    });
  } catch {
    return '';
  }
}

export async function exportToExcel(
  filename: string,
  sheetName: string,
  headers: string[],
  rows: (string | number)[][]
): Promise<void> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Dynamic Medical Service (DMS) ERP';
  wb.created = new Date();
  const ws = wb.addWorksheet(sheetName.slice(0, 31));

  const headerRow = ws.addRow(headers);
  headerRow.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  headerRow.fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FF0B2545' },
  };
  headerRow.alignment = { vertical: 'middle' };

  rows.forEach((r) => ws.addRow(r));
  ws.columns.forEach((col, i) => {
    const maxLen = Math.max(
      (headers[i] || '').length,
      ...rows.map((r) => String(r[i] ?? '').length)
    );
    col.width = Math.min(48, Math.max(12, maxLen + 4));
  });

  const buffer = await wb.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename.endsWith('.xlsx') ? filename : `${filename}.xlsx`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function exportToCsv(filename: string, headers: string[], rows: (string | number)[][]): void {
  const escape = (val: string | number) => {
    const s = String(val ?? '');
    if (s.includes(',') || s.includes('"') || s.includes('\n')) {
      return `"${s.replace(/"/g, '""')}"`;
    }
    return s;
  };
  const csv = [headers.map(escape).join(','), ...rows.map((r) => r.map(escape).join(','))].join('\n');
  const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename.endsWith('.csv') ? filename : `${filename}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function exportTableToPdf(
  title: string,
  subtitle: string,
  headers: string[],
  rows: (string | number)[][],
  filename: string
): void {
  const doc = new jsPDF({ orientation: headers.length > 6 ? 'landscape' : 'portrait', unit: 'mm', format: 'a4' });
  doc.setFillColor(11, 37, 69);
  doc.rect(0, 0, doc.internal.pageSize.getWidth(), 24, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(15);
  doc.setFont('helvetica', 'bold');
  doc.text('DYNAMIC MEDICAL SERVICE (DMS)', 14, 10);
  doc.setFontSize(9);
  doc.setFont('helvetica', 'normal');
  doc.text('Medical Reagents & Machineries  |  Tangail Medical College Road, Sabalia, Tangail', 14, 16);
  doc.text('Phone: 01712344467, 01776-655009  |  https://dynamicms.vercel.app/', 14, 21);

  doc.setTextColor(15, 23, 42);
  doc.setFontSize(13);
  doc.setFont('helvetica', 'bold');
  doc.text(title, 14, 33);
  doc.setFontSize(9);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(71, 85, 105);
  doc.text(subtitle, 14, 39);

  autoTable(doc, {
    startY: 44,
    head: [headers],
    body: rows.map((r) => r.map((v) => String(v ?? ''))),
    styles: { fontSize: 8, cellPadding: 2.5 },
    headStyles: { fillColor: [11, 37, 69], textColor: [255, 255, 255], fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    margin: { left: 14, right: 14 },
  });

  doc.save(filename.endsWith('.pdf') ? filename : `${filename}.pdf`);
}

export async function exportReceiptToPdf(
  receipt: Receipt,
  settings: CompanySettings,
  isDuplicate: boolean
): Promise<void> {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const w = doc.internal.pageSize.getWidth();

  // Header band
  doc.setFillColor(11, 37, 69);
  doc.rect(0, 0, w, 34, 'F');
  doc.setFillColor(13, 148, 136);
  doc.rect(0, 34, w, 2, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFontSize(18);
  doc.setFont('helvetica', 'bold');
  doc.text(settings.businessName.toUpperCase(), 14, 13);
  doc.setFontSize(9);
  doc.setFont('helvetica', 'normal');
  doc.text(settings.subtitle, 14, 19);
  doc.text(settings.addressEn, 14, 24);
  doc.text(`Phone: ${settings.phone1}, ${settings.phone2}  |  ${settings.website}`, 14, 29);

  // QR
  const qrData = await generateQrDataUrl(
    `DMS|${receipt.receiptNumber}|${receipt.date}|${formatBDT(receipt.paidPaisa, false)}|${receipt.customerName}`
  );
  if (qrData) {
    doc.addImage(qrData, 'PNG', w - 34, 6, 22, 22);
  }

  if (isDuplicate) {
    doc.setTextColor(220, 38, 38);
    doc.setFontSize(10);
    doc.setFont('helvetica', 'bold');
    doc.text('DUPLICATE COPY', w - 14, 44, { align: 'right' });
  }

  doc.setTextColor(11, 37, 69);
  doc.setFontSize(13);
  doc.setFont('helvetica', 'bold');
  doc.text(
    receipt.receiptType === 'collection' ? 'MONEY COLLECTION RECEIPT' : 'INVOICE & MONEY RECEIPT',
    14,
    45
  );

  doc.setFontSize(9.5);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(30, 41, 59);
  doc.text(`Receipt No: ${receipt.receiptNumber}`, 14, 53);
  doc.text(`Invoice / Ref: ${receipt.invoiceNumber || '-'}`, 14, 59);
  doc.text(`Date: ${formatDateDDMMYYYY(receipt.date)}  ${receipt.time}`, w - 14, 53, { align: 'right' });
  doc.text(`Prepared By: ${receipt.preparedBy}`, w - 14, 59, { align: 'right' });

  doc.setDrawColor(226, 232, 240);
  doc.line(14, 63, w - 14, 63);

  doc.setFont('helvetica', 'bold');
  doc.text('Customer Details:', 14, 70);
  doc.setFont('helvetica', 'normal');
  doc.text(`Name: ${receipt.customerName}${receipt.orgName ? ` (${receipt.orgName})` : ''}`, 14, 76);
  doc.text(`Phone: ${receipt.customerPhone || '-'}`, 14, 82);
  doc.text(`Address: ${receipt.customerAddress || '-'}`, 14, 88);

  let y = 94;
  if (receipt.receiptType === 'sale' && receipt.items && receipt.items.length > 0) {
    autoTable(doc, {
      startY: y,
      head: [['#', 'Product / Description', 'SKU', 'Qty', 'Unit Price', 'Discount', 'Total (BDT)']],
      body: receipt.items.map((it, idx) => [
        String(idx + 1),
        it.productName + (it.batchNumber ? ` [B:${it.batchNumber}]` : '') + (it.serialNumber ? ` [SN:${it.serialNumber}]` : ''),
        it.sku,
        `${it.qty} ${it.unit}`,
        formatBDT(it.unitPricePaisa, false),
        formatBDT(it.discountPaisa || 0, false),
        formatBDT(it.totalPaisa, false),
      ]),
      headStyles: { fillColor: [11, 37, 69], textColor: [255, 255, 255], fontSize: 8.5 },
      styles: { fontSize: 8.5, cellPadding: 3 },
      columnStyles: { 3: { halign: 'right' }, 4: { halign: 'right' }, 5: { halign: 'right' }, 6: { halign: 'right' } },
      margin: { left: 14, right: 14 },
    });
    y = ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY || y) + 8;
  }

  // Summary Box
  const sumX = w - 88;
  doc.setFontSize(9.5);
  const summaryLines: [string, string, boolean?][] =
    receipt.receiptType === 'collection'
      ? [
          ['Previous Due Balance', `BDT ${formatBDT(receipt.previousDuePaisa, false)}`],
          ['Received Amount Now', `BDT ${formatBDT(receipt.paidPaisa, false)}`, true],
          ['Remaining Balance Due', `BDT ${formatBDT(receipt.duePaisa, false)}`],
        ]
      : [
          ['Subtotal', `BDT ${formatBDT(receipt.subtotalPaisa, false)}`],
          ['Discount', `BDT ${formatBDT(receipt.discountPaisa, false)}`],
          ['VAT', `BDT ${formatBDT(receipt.vatPaisa, false)}`],
          ['Transport', `BDT ${formatBDT(receipt.transportPaisa, false)}`],
          ['Grand Total', `BDT ${formatBDT(receipt.grandTotalPaisa, false)}`, true],
          ['Previous Due', `BDT ${formatBDT(receipt.previousDuePaisa, false)}`],
          ['Paid Amount', `BDT ${formatBDT(receipt.paidPaisa, false)}`, true],
          ['Remaining Due (This Bill)', `BDT ${formatBDT(receipt.duePaisa, false)}`],
        ];

  summaryLines.forEach(([label, val, bold]) => {
    doc.setFont('helvetica', bold ? 'bold' : 'normal');
    doc.text(label, sumX, y);
    doc.text(val, w - 14, y, { align: 'right' });
    y += 6;
  });

  doc.setFont('helvetica', 'bold');
  doc.text('Amount in Words:', 14, y + 6);
  doc.setFont('helvetica', 'normal');
  doc.text(receipt.amountInWordsEn, 14, y + 12, { maxWidth: w - 28 });

  if (receipt.payments.length > 0) {
    doc.setFont('helvetica', 'bold');
    doc.text('Payment Breakdown:', 14, y + 22);
    doc.setFont('helvetica', 'normal');
    receipt.payments.forEach((p, idx) => {
      doc.text(
        `${p.method} (${p.accountName}): BDT ${formatBDT(p.amountPaisa, false)}${p.reference ? ` — Ref: ${p.reference}` : ''}`,
        14,
        y + 28 + idx * 5
      );
    });
  }

  // Signatures
  const sigY = 264;
  doc.setDrawColor(100, 116, 139);
  doc.line(18, sigY, 72, sigY);
  doc.line(w - 72, sigY, w - 18, sigY);
  doc.setFontSize(9);
  doc.text("Customer's Signature", 45, sigY + 5, { align: 'center' });
  doc.text('Authorized Signature (DMS)', w - 45, sigY + 5, { align: 'center' });

  doc.setFontSize(7.5);
  doc.setTextColor(100, 116, 139);
  doc.text(settings.receiptFooter, w / 2, 282, { align: 'center', maxWidth: w - 28 });

  doc.save(`${receipt.receiptNumber}.pdf`);
}
