import * as XLSX from 'xlsx';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { fetchProtectedDataUrl } from '../api.ts';

export function exportToExcel(filename: string, sheetName: string, rows: Array<Record<string, unknown>>): void {
  const ws = XLSX.utils.json_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, sheetName.slice(0, 31));
  XLSX.writeFile(wb, `${filename}.xlsx`);
}

async function loadImageForPdf(src: string): Promise<{ dataUrl: string; width: number; height: number } | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = img.naturalWidth || 300;
        canvas.height = img.naturalHeight || 100;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(null);
          return;
        }
        ctx.drawImage(img, 0, 0);
        resolve({
          dataUrl: canvas.toDataURL('image/png'),
          width: canvas.width,
          height: canvas.height,
        });
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

async function drawOfficialHeader(
  doc: jsPDF,
  opts: {
    reportTitle: string;
    refLine: string;
    subLine: string;
    accentTitleRgb?: [number, number, number];
  }
): Promise<number> {
  const pageW = doc.internal.pageSize.getWidth();
  const margin = 14;
  const contentW = pageW - margin * 2;

  // Top navy & teal accent bars
  doc.setFillColor(15, 30, 54);
  doc.rect(0, 0, pageW, 4, 'F');
  doc.setFillColor(22, 92, 99);
  doc.rect(0, 4, pageW, 1.5, 'F');

  const headerY = 9;
  const headerH = 26;
  doc.setDrawColor(203, 213, 225);
  doc.setFillColor(255, 255, 255);
  doc.roundedRect(margin, headerY, contentW, headerH, 2, 2, 'FD');

  const logo = await loadImageForPdf('/assets/aistudio/image_8b8954ba.png');
  if (logo) {
    const targetH = 11;
    const targetW = Math.min(48, (logo.width / logo.height) * targetH);
    doc.addImage(logo.dataUrl, 'PNG', margin + 4, headerY + 3.2, targetW, targetH);
  } else {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13.5);
    doc.setTextColor(22, 92, 99);
    doc.text('GOODSEAL PACKAGING', margin + 4, headerY + 10.5);
  }

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.2);
  doc.setTextColor(100, 116, 139);
  doc.text('10th of Ramadan Industrial City, Egypt  ·  www.goodsealpackaging.com', margin + 4, headerY + 18.5);
  doc.text(
    'QC Dept  ·  ISO 9001:2015 · ISO 22000:2018 · BRCGS · ISO 14001 · ISO 45001',
    margin + 4,
    headerY + 22.8
  );

  const [r, g, b] = opts.accentTitleRgb || [15, 30, 54];
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12.5);
  doc.setTextColor(r, g, b);
  doc.text(opts.reportTitle, pageW - margin - 4, headerY + 9, { align: 'right' });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(15, 30, 54);
  doc.text(opts.refLine, pageW - margin - 4, headerY + 15.2, { align: 'right' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.6);
  doc.setTextColor(71, 85, 105);
  doc.text(opts.subLine, pageW - margin - 4, headerY + 21.2, { align: 'right' });

  return headerY + headerH + 5;
}

function drawOfficialFooters(doc: jsPDF, footerLeft: string): void {
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const margin = 14;
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setDrawColor(22, 92, 99);
    doc.setLineWidth(0.5);
    doc.line(margin, pageH - 12, pageW - margin, pageH - 12);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(footerLeft, margin, pageH - 7.5);
    doc.text(`Page ${p} of ${totalPages}`, pageW - margin, pageH - 7.5, { align: 'right' });
  }
}

function drawSectionHeading(doc: jsPDF, title: string, curY: number, margin = 14): number {
  const pageH = doc.internal.pageSize.getHeight();
  if (curY + 18 > pageH - 16) {
    doc.addPage();
    curY = 16;
  }
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(15, 30, 54);
  doc.text(title, margin, curY);
  return curY + 2.8;
}

function drawKpiStrip(
  doc: jsPDF,
  kpis: Array<{ label: string; value: string | number; accentRgb?: [number, number, number] }>,
  curY: number
): number {
  if (!kpis.length) return curY;
  const pageW = doc.internal.pageSize.getWidth();
  const margin = 14;
  const contentW = pageW - margin * 2;
  const cols = Math.min(kpis.length, 6);
  const gap = 3;
  const boxW = (contentW - gap * (cols - 1)) / cols;
  const boxH = 14;

  let x = margin;
  let y = curY;
  for (let i = 0; i < kpis.length; i++) {
    if (i > 0 && i % cols === 0) {
      x = margin;
      y += boxH + 3;
    }
    const k = kpis[i];
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(203, 213, 225);
    doc.roundedRect(x, y, boxW, boxH, 1.5, 1.5, 'FD');
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.8);
    doc.setTextColor(100, 116, 139);
    doc.text(String(k.label).slice(0, 28), x + 2.5, y + 4.8);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    const [r, g, b] = k.accentRgb || [15, 30, 54];
    doc.setTextColor(r, g, b);
    doc.text(String(k.value), x + 2.5, y + 11.2);
    x += boxW + gap;
  }
  return y + boxH + 5;
}

function drawTextBlock(doc: jsPDF, heading: string, bodyLines: string[], curY: number): number {
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const margin = 14;
  const contentW = pageW - margin * 2;

  const wrapped: string[] = [];
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  for (const line of bodyLines) {
    const parts = doc.splitTextToSize(line || '-', contentW - 8);
    wrapped.push(...parts);
  }
  const boxH = Math.max(14, 8 + wrapped.length * 4.2 + 3);
  if (curY + boxH > pageH - 18) {
    doc.addPage();
    curY = 16;
  }
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.roundedRect(margin, curY, contentW, boxH, 1.5, 1.5, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.2);
  doc.setTextColor(15, 30, 54);
  doc.text(heading, margin + 3.5, curY + 5.2);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.9);
  doc.setTextColor(51, 65, 85);
  let textY = curY + 10;
  for (const w of wrapped) {
    doc.text(w, margin + 3.5, textY);
    textY += 4.2;
  }
  return curY + boxH + 4;
}

async function drawSignaturePair(
  doc: jsPDF,
  leftTitle: string,
  leftName: string,
  leftDate: string,
  rightTitle: string,
  rightName: string,
  rightDate: string,
  curY: number,
  leftSigPath?: string | null,
  rightSigPath?: string | null
): Promise<number> {
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const margin = 14;
  const contentW = pageW - margin * 2;
  const hasAnySig = Boolean(leftSigPath || rightSigPath);
  const boxH = hasAnySig ? 30 : 22;
  if (curY + boxH + 4 > pageH - 16) {
    doc.addPage();
    curY = 16;
  }
  const sigBoxW = (contentW - 8) / 2;
  doc.setDrawColor(203, 213, 225);
  doc.setFillColor(255, 255, 255);
  doc.roundedRect(margin, curY, sigBoxW, boxH, 1.5, 1.5, 'S');
  doc.roundedRect(margin + sigBoxW + 8, curY, sigBoxW, boxH, 1.5, 1.5, 'S');

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.4);
  doc.setTextColor(100, 116, 139);
  doc.text(leftTitle, margin + 4, curY + 5);
  doc.text(rightTitle, margin + sigBoxW + 12, curY + 5);

  const [leftDataUrl, rightDataUrl] = await Promise.all([
    leftSigPath ? fetchProtectedDataUrl(leftSigPath) : Promise.resolve(null),
    rightSigPath ? fetchProtectedDataUrl(rightSigPath) : Promise.resolve(null),
  ]);

  if (leftDataUrl) {
    const imgInfo = await loadImageForPdf(leftDataUrl);
    if (imgInfo) {
      const targetH = 10;
      const targetW = Math.min(34, (imgInfo.width / imgInfo.height) * targetH);
      doc.addImage(imgInfo.dataUrl, 'PNG', margin + 4, curY + 6.8, targetW, targetH);
    }
  }
  if (rightDataUrl) {
    const imgInfo = await loadImageForPdf(rightDataUrl);
    if (imgInfo) {
      const targetH = 10;
      const targetW = Math.min(34, (imgInfo.width / imgInfo.height) * targetH);
      doc.addImage(imgInfo.dataUrl, 'PNG', margin + sigBoxW + 12, curY + 6.8, targetW, targetH);
    }
  }

  const nameY = hasAnySig ? curY + 21.2 : curY + 12;
  const dateY = hasAnySig ? curY + 26.5 : curY + 18;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(15, 23, 42);
  doc.text(leftName || '-', margin + 4, nameY);
  doc.text(rightName || 'Pending', margin + sigBoxW + 12, nameY);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.4);
  doc.setTextColor(71, 85, 105);
  doc.text(leftDate, margin + 4, dateY);
  doc.text(rightDate, margin + sigBoxW + 12, dateY);

  return curY + boxH + 4;
}

export async function exportTableToPdf(params: {
  filename: string;
  title: string;
  subtitle?: string;
  formCode?: string;
  kpis?: Array<{ label: string; value: string | number; accentRgb?: [number, number, number] }>;
  metadataPairs?: Array<[string, string, string, string]>;
  headers: string[];
  rows: Array<Array<string | number>>;
  landscape?: boolean;
}): Promise<void> {
  const doc = new jsPDF({
    orientation: params.landscape ? 'landscape' : 'portrait',
    unit: 'mm',
    format: 'a4',
  });
  const margin = 14;
  const pageW = doc.internal.pageSize.getWidth();
  const contentW = pageW - margin * 2;
  const today = new Date().toISOString().slice(0, 10);

  let curY = await drawOfficialHeader(doc, {
    reportTitle: params.title.toUpperCase(),
    refLine: `${params.formCode ? `Form ${params.formCode}  |  ` : ''}Generated ${today}`,
    subLine: params.subtitle || `Total Records: ${params.rows.length}`,
  });

  if (params.kpis && params.kpis.length > 0) {
    curY = drawKpiStrip(doc, params.kpis, curY);
  }

  if (params.metadataPairs && params.metadataPairs.length > 0) {
    const colLabel = 34;
    const colVal = (contentW - colLabel * 2) / 2;
    autoTable(doc, {
      startY: curY,
      margin: { left: margin, right: margin },
      theme: 'grid',
      body: params.metadataPairs,
      styles: { fontSize: 7.8, cellPadding: 2, lineColor: [203, 213, 225], lineWidth: 0.2 },
      columnStyles: {
        0: { fillColor: [241, 245, 249], fontStyle: 'bold', cellWidth: colLabel, textColor: [71, 85, 105] },
        1: { cellWidth: colVal, fontStyle: 'bold' },
        2: { fillColor: [241, 245, 249], fontStyle: 'bold', cellWidth: colLabel, textColor: [71, 85, 105] },
        3: { cellWidth: colVal, fontStyle: 'bold' },
      },
    });
    curY = (doc as any).lastAutoTable.finalY + 5;
  }

  autoTable(doc, {
    startY: curY,
    margin: { left: margin, right: margin, bottom: 18 },
    head: [params.headers],
    body: params.rows.map((r) => r.map((c) => String(c ?? '-'))),
    styles: {
      fontSize: 7.7,
      cellPadding: 2.2,
      lineColor: [203, 213, 225],
      lineWidth: 0.2,
      textColor: [15, 23, 42],
      valign: 'middle',
    },
    headStyles: { fillColor: [15, 30, 54], textColor: 255, fontStyle: 'bold', fontSize: 7.6 },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    didParseCell: (data) => {
      if (data.section === 'body') {
        const up = String(data.cell.raw || '').trim().toUpperCase();
        if (['FAIL', 'REJECT', 'REJECTED', 'OVERDUE', 'OPEN', 'SCRAPPED', 'ON HOLD'].includes(up)) {
          data.cell.styles.textColor = [185, 28, 28];
          data.cell.styles.fontStyle = 'bold';
        } else if (['PASS', 'APPROVED', 'CLOSED', 'RELEASED', 'COMPLY'].includes(up)) {
          data.cell.styles.textColor = [4, 120, 87];
          data.cell.styles.fontStyle = 'bold';
        }
      }
    },
  });

  drawOfficialFooters(
    doc,
    `${params.formCode ? `Form: ${params.formCode}  |  ` : ''}${params.title}  |  Generated ${today}`
  );

  doc.save(`${params.filename}.pdf`);
}

const COA_TEMPLATE_LABELS: Record<string, { label: string; formCode: string; description: string }> = {
  bag_1layer_sep: {
    label: '1-Layer Separated Bag',
    formCode: 'F-12/04',
    description:
      'Multi-layer PE / EVOH flexible packaging bag with food-contact LLDPE/HDPE fitment and cap components.',
  },
  bag_2layer_sep: {
    label: '2-Layer Separated Bag',
    formCode: 'F-12/04',
    description:
      'Multi-layer PE / EVOH aseptic bag manufactured from food-contact film with precision-sealed fitment.',
  },
  bag_2layer_conn_first: {
    label: 'Connected Bag (Spout First Out)',
    formCode: 'F-12/04',
    description:
      'Connected aseptic bag web (Spout First Out of Box) manufactured from food-contact LLDPE/EVOH film.',
  },
  bag_2layer_conn_last: {
    label: 'Connected Bag (Spout Last Out)',
    formCode: 'F-12/04',
    description:
      'Connected aseptic bag web (Spout Last Out of Box) manufactured from food-contact LLDPE/EVOH film.',
  },
  film_f12_27: {
    label: 'Packaging Film',
    formCode: 'F-12/27',
    description:
      'Food-contact polyethylene / multi-layer packaging film produced and verified under GoodSeal QC standards.',
  },
};

export async function exportOfficialCoaPdf(coa: any): Promise<void> {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const margin = 14;
  const contentW = pageW - margin * 2;

  const tplMeta = COA_TEMPLATE_LABELS[coa.coa_template] || {
    label: coa.coa_template || 'Standard COA',
    formCode: 'F-12/04',
    description: 'Flexible plastic packaging product manufactured and tested under GoodSeal Quality Control.',
  };

  let curY = await drawOfficialHeader(doc, {
    reportTitle: 'CERTIFICATE OF ANALYSIS (C.O.A)',
    refLine: `${coa.coa_no}  |  Rev ${coa.revision_no}`,
    subLine: `Form ${tplMeta.formCode}  ·  ${tplMeta.label}  ·  Status: ${coa.status || 'Draft'}${coa.locked ? ' (Locked)' : ''}`,
    accentTitleRgb: [185, 28, 28],
  });

  // Product Description strip
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(226, 232, 240);
  doc.roundedRect(margin, curY, contentW, 12, 1.5, 1.5, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(15, 30, 54);
  doc.text('Product Description & Application:', margin + 3, curY + 4.5);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.8);
  doc.setTextColor(51, 65, 85);
  doc.text(tplMeta.description, margin + 3, curY + 9.2);

  curY += 15;

  const overallText = String(coa.overall_result || 'PASS').toUpperCase();
  autoTable(doc, {
    startY: curY,
    margin: { left: margin, right: margin },
    theme: 'grid',
    body: [
      ['Customer Name', coa.customer_name || '-', 'Date of Production', coa.mfg_date || '-'],
      ['Product Type', coa.product_name || '-', 'Product Code', coa.product_code || '-'],
      ['Order / Work No.', coa.work_order || '-', 'Batch No.', coa.batch_no || '-'],
      ['Folding Method', coa.folding_method || '-', 'Dispatch Date', coa.dispatch_date || '-'],
      [
        'Approval Status',
        `${coa.status || 'Draft'}${coa.locked ? ' (Official Locked)' : ''}`,
        'Overall Acceptance',
        overallText,
      ],
    ],
    styles: {
      fontSize: 8,
      cellPadding: 2.2,
      lineColor: [203, 213, 225],
      lineWidth: 0.2,
      textColor: [15, 23, 42],
    },
    columnStyles: {
      0: { fillColor: [241, 245, 249], fontStyle: 'bold', cellWidth: 34, textColor: [71, 85, 105] },
      1: { cellWidth: 57, fontStyle: 'bold' },
      2: { fillColor: [241, 245, 249], fontStyle: 'bold', cellWidth: 34, textColor: [71, 85, 105] },
      3: { cellWidth: 57, fontStyle: 'bold' },
    },
    didParseCell: (data) => {
      if (data.row.index === 4 && data.column.index === 3) {
        data.cell.styles.textColor = overallText === 'FAIL' ? [185, 28, 28] : [4, 120, 87];
      }
    },
  });

  curY = (doc as any).lastAutoTable.finalY + 5;
  curY = drawSectionHeading(doc, 'Laboratory & In-Process Quality Control Test Results', curY);

  const formatSpecRange = (r: any) => {
    const hasMin = r.min !== null && r.min !== undefined && r.min !== '';
    const hasMax = r.max !== null && r.max !== undefined && r.max !== '';
    if (hasMin && hasMax) return `${r.min} – ${r.max}`;
    if (hasMin) return `≥ ${r.min}`;
    if (hasMax) return `≤ ${r.max}`;
    return '-';
  };

  const testRows = Array.isArray(coa.test_results) ? coa.test_results : [];
  autoTable(doc, {
    startY: curY,
    margin: { left: margin, right: margin, bottom: 20 },
    head: [['S.No', 'Properties', 'Method', 'Unit', 'Tolerance', 'Spec Range', 'Actual Value', 'Result']],
    body: testRows.map((r: any, idx: number) => [
      idx + 1,
      r.property || '-',
      r.method || 'Internal',
      r.unit || '-',
      r.tolerance || '-',
      formatSpecRange(r),
      r.actual !== undefined && r.actual !== null && r.actual !== '' ? String(r.actual) : '-',
      String(r.result || 'PASS').toUpperCase(),
    ]),
    styles: {
      fontSize: 8,
      cellPadding: 2.3,
      lineColor: [203, 213, 225],
      lineWidth: 0.2,
      textColor: [15, 23, 42],
      valign: 'middle',
    },
    headStyles: {
      fillColor: [15, 30, 54],
      textColor: 255,
      fontStyle: 'bold',
      fontSize: 7.8,
    },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    columnStyles: {
      0: { halign: 'center', cellWidth: 10 },
      1: { fontStyle: 'bold', cellWidth: 44 },
      2: { cellWidth: 22, textColor: [71, 85, 105] },
      3: { halign: 'center', cellWidth: 17 },
      4: { halign: 'center', cellWidth: 22 },
      5: { halign: 'center', cellWidth: 24 },
      6: { halign: 'center', fontStyle: 'bold', cellWidth: 25 },
      7: { halign: 'center', fontStyle: 'bold', cellWidth: 18 },
    },
    didParseCell: (data) => {
      if (data.section === 'body' && data.column.index === 7) {
        const val = String(data.cell.raw || '').toUpperCase();
        data.cell.styles.textColor = val === 'FAIL' ? [185, 28, 28] : [4, 120, 87];
      }
    },
  });

  curY = (doc as any).lastAutoTable.finalY + 5;

  if (coa.ccp_spec && coa.coa_template !== 'film_f12_27') {
    if (curY + 20 > pageH - 16) {
      doc.addPage();
      curY = 16;
    }
    const ccp = coa.ccp_spec;
    doc.setFillColor(240, 253, 250);
    doc.setDrawColor(22, 92, 99);
    doc.roundedRect(margin, curY, contentW, 17, 1.5, 1.5, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.8);
    doc.setTextColor(15, 30, 54);
    doc.text(
      `Single-Lane CCP Reference (${ccp.product_code} · Size ${ccp.size_label}L):`,
      margin + 3,
      curY + 4.5
    );
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.3);
    doc.setTextColor(51, 65, 85);
    doc.text(
      `Gland: ${ccp.gland_temp || '-'} (${ccp.gland_time || '-'})  |  Cross: ${ccp.cross_temp || '-'} (${ccp.cross_time || '-'})  |  Side A: ${ccp.side_a_temp || '-'} (${ccp.a_time || '-'})  |  Side B: ${ccp.side_b_temp || '-'} (${ccp.b_time || '-'})`,
      margin + 3,
      curY + 9.5
    );
    doc.text(
      `Target Strengths (±10%): Side ${ccp.side_strength_n ?? '-'} N/15mm  ·  Cross ${ccp.cross_strength_n ?? '-'} N/15mm  ·  Gland ${ccp.gland_strength_n ?? '-'} N/15mm`,
      margin + 3,
      curY + 14
    );
    curY += 21;
  }

  if (curY + 58 > pageH - 16) {
    doc.addPage();
    curY = 16;
  }

  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.roundedRect(margin, curY, contentW, 25, 1.5, 1.5, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(15, 30, 54);
  doc.text('Storage, Handling & Food-Contact Compliance:', margin + 3, curY + 5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(51, 65, 85);
  doc.text(
    '• Storage: Store between 5–32 °C and 40–70% RH in original sealed packaging, protected from light, odors, and dust.',
    margin + 3,
    curY + 10
  );
  doc.text(
    '• Conditioning: Provide conditioning at 20 °C for 48 hours prior to filling if stored outside the recommended range.',
    margin + 3,
    curY + 14.5
  );
  doc.text(
    '• Food Contact: Meets overall migration requirements under EU 10/2011, EU 2025/40, ES 6050/2007 & ES 7040/2020.',
    margin + 3,
    curY + 19
  );

  curY += 31;

  await drawSignaturePair(
    doc,
    'Q.C. Officer / Prepared By',
    coa.prepared_by || '-',
    `Date: ${coa.mfg_date || '-'}`,
    'Q.C. Manager / Approved By',
    coa.approved_by || 'Pending Approval',
    `Approval Date: ${coa.approved_at ? String(coa.approved_at).slice(0, 10) : 'Pending'}`,
    curY,
    coa.prepared_signature_path,
    coa.approved_signature_path
  );

  drawOfficialFooters(doc, `Form: ${tplMeta.formCode}  |  Issue / Rev: ${coa.revision_no}  |  ${coa.coa_no}`);
  doc.save(`${coa.coa_no}_R${coa.revision_no}.pdf`);
}

export async function exportOfficialNcrPdf(ncr: any): Promise<void> {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const margin = 14;
  const partyLabel =
    ncr.ncr_type === 'Supplier'
      ? 'Supplier Name'
      : ncr.ncr_type === 'Customer Complaint'
        ? 'Customer Name'
        : 'Department / Machine';
  const partyVal =
    ncr.ncr_type === 'Supplier'
      ? ncr.supplier_name || '-'
      : ncr.ncr_type === 'Customer Complaint'
        ? ncr.customer_name || '-'
        : `${ncr.department || '-'}${ncr.machine_name ? ` / ${ncr.machine_name}` : ''}`;

  let curY = await drawOfficialHeader(doc, {
    reportTitle: 'NON-CONFORMANCE REPORT (N.C.R)',
    refLine: `${ncr.ncr_no}  |  ${ncr.ncr_type} NCR`,
    subLine: `Form F-17/01  ·  Issue No. 02  ·  Status: ${ncr.status || 'Open'}`,
    accentTitleRgb: [185, 28, 28],
  });

  autoTable(doc, {
    startY: curY,
    margin: { left: margin, right: margin },
    theme: 'grid',
    body: [
      ['NCR Number', ncr.ncr_no || '-', 'NCR Date', ncr.ncr_date || '-'],
      ['Classification', `${ncr.ncr_type || 'Internal'} (${ncr.source || '-'})`, 'Reference Spec', ncr.reference_spec || 'ISO9001-22000'],
      ['Product / Material', ncr.product_name || ncr.product_code || '-', 'Product Code', ncr.product_code || '-'],
      ['Batch / Lot No.', ncr.batch_no || '-', partyLabel, partyVal],
      ['Defect Category', ncr.defect_classification || '-', 'Qty Affected', `${ncr.quantity_affected ?? 0} ${ncr.unit || 'PCS'}`],
      ['Target Date', ncr.target_date || '-', 'Current Status', ncr.status || 'Open'],
    ],
    styles: { fontSize: 8, cellPadding: 2.2, lineColor: [203, 213, 225], lineWidth: 0.2, textColor: [15, 23, 42] },
    columnStyles: {
      0: { fillColor: [241, 245, 249], fontStyle: 'bold', cellWidth: 34, textColor: [71, 85, 105] },
      1: { cellWidth: 57, fontStyle: 'bold' },
      2: { fillColor: [241, 245, 249], fontStyle: 'bold', cellWidth: 34, textColor: [71, 85, 105] },
      3: { cellWidth: 57, fontStyle: 'bold' },
    },
    didParseCell: (data) => {
      if (data.row.index === 5 && data.column.index === 3) {
        data.cell.styles.textColor = ncr.status === 'Closed' ? [4, 120, 87] : [185, 28, 28];
      }
    },
  });

  curY = (doc as any).lastAutoTable.finalY + 5;

  curY = drawTextBlock(
    doc,
    '(1) Description of Non-Conformity & Immediate Containment',
    [
      `Problem Description: ${ncr.problem_description || '-'}`,
      `Immediate Correction / Containment: ${ncr.immediate_correction || 'None documented'}`,
    ],
    curY
  );

  curY = drawTextBlock(
    doc,
    '(2) Root Cause Analysis & Investigation',
    [
      `Root Cause: ${ncr.root_cause_analysis || 'Pending investigation'}`,
      `Investigator: ${ncr.investigator_name || '-'}  ·  Investigation Date: ${ncr.investigation_date || '-'}`,
    ],
    curY
  );

  curY = drawTextBlock(
    doc,
    '(3) Corrective & Preventive Actions (CAPA)',
    [
      `Corrective Action: ${ncr.corrective_action || 'Pending corrective action'}`,
      `Preventive Action: ${ncr.preventive_action || 'Pending preventive action'}`,
      `Responsibility: ${ncr.responsible_person || '-'}  ·  Expected Completion Date: ${ncr.target_date || '-'}`,
    ],
    curY
  );

  curY = drawTextBlock(
    doc,
    '(4) Effectiveness Verification & Closure',
    [
      `Verification Results: ${ncr.verification_results || 'Pending verification'}`,
      `Status: ${ncr.status || 'Open'}  ·  Verified By: ${ncr.verified_by || '-'}  ·  Closure Date: ${ncr.closure_date || '-'}`,
    ],
    curY
  );

  if (Array.isArray(ncr.attachments) && ncr.attachments.length > 0) {
    curY = drawTextBlock(
      doc,
      'Attached Evidence Files',
      ncr.attachments.map((a: any, i: number) => `${i + 1}. ${a.file_name || a.file_path}`),
      curY
    );
  }

  await drawSignaturePair(
    doc,
    'Investigator / Responsible Officer',
    ncr.investigator_name || ncr.responsible_person || '-',
    `Date: ${ncr.ncr_date || '-'}`,
    'Verified & Closed By (QC Manager)',
    ncr.verified_by || 'Pending Verification',
    `Closure Date: ${ncr.closure_date || 'Pending'}`,
    curY,
    ncr.investigator_signature_path,
    ncr.verified_signature_path
  );

  drawOfficialFooters(doc, `Form: F-17/01  |  Issue No. 02  |  ${ncr.ncr_no}`);
  doc.save(`${ncr.ncr_no}_Report.pdf`);
}

export async function exportOfficialInspectionPdf(
  record: any,
  config?: any,
  ccpSpec?: any
): Promise<void> {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const margin = 14;
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const contentW = pageW - margin * 2;
  const formCode = config?.form_code || 'F-12';
  const title = config?.recorder_title || `QC Inspection Record (${record.recorder_type})`;

  let curY = await drawOfficialHeader(doc, {
    reportTitle: 'QC INSPECTION REPORT',
    refLine: `${record.record_no}  |  Form ${formCode}`,
    subLine: `${title}  ·  Result: ${record.overall_result || 'PASS'}`,
    accentTitleRgb: [22, 92, 99],
  });

  const overall = String(record.overall_result || 'PASS').toUpperCase();
  autoTable(doc, {
    startY: curY,
    margin: { left: margin, right: margin },
    theme: 'grid',
    body: [
      ['Inspection Date', record.inspection_date || '-', 'Shift / Machine', `${record.shift || '-'} / ${record.machine_name || '-'}`],
      ['Product Code', record.product_code || '-', 'Product Name', record.product_name || '-'],
      ['Work Order', record.work_order || '-', 'Batch / Lot No.', record.batch_no || '-'],
      ['Sample Size', String(record.sample_size ?? 1), 'Workflow Status', record.status || 'Submitted'],
      ['Inspector', record.inspector_name || '-', 'Overall Result', overall],
    ],
    styles: { fontSize: 8, cellPadding: 2.2, lineColor: [203, 213, 225], lineWidth: 0.2, textColor: [15, 23, 42] },
    columnStyles: {
      0: { fillColor: [241, 245, 249], fontStyle: 'bold', cellWidth: 34, textColor: [71, 85, 105] },
      1: { cellWidth: 57, fontStyle: 'bold' },
      2: { fillColor: [241, 245, 249], fontStyle: 'bold', cellWidth: 34, textColor: [71, 85, 105] },
      3: { cellWidth: 57, fontStyle: 'bold' },
    },
    didParseCell: (data) => {
      if (data.row.index === 4 && data.column.index === 3) {
        data.cell.styles.textColor = overall === 'FAIL' ? [185, 28, 28] : [4, 120, 87];
      }
    },
  });

  curY = (doc as any).lastAutoTable.finalY + 5;

  if (ccpSpec) {
    if (curY + 20 > pageH - 16) {
      doc.addPage();
      curY = 16;
    }
    doc.setFillColor(240, 253, 250);
    doc.setDrawColor(22, 92, 99);
    doc.roundedRect(margin, curY, contentW, 17, 1.5, 1.5, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.8);
    doc.setTextColor(15, 30, 54);
    doc.text(`Single-Lane CCP Reference (${ccpSpec.product_code} · Size ${ccpSpec.size_label}L):`, margin + 3, curY + 4.5);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.3);
    doc.setTextColor(51, 65, 85);
    doc.text(
      `Gland: ${ccpSpec.gland_temp || '-'} (${ccpSpec.gland_time || '-'})  |  Cross: ${ccpSpec.cross_temp || '-'} (${ccpSpec.cross_time || '-'})  |  Side A: ${ccpSpec.side_a_temp || '-'} (${ccpSpec.a_time || '-'})  |  Side B: ${ccpSpec.side_b_temp || '-'} (${ccpSpec.b_time || '-'})`,
      margin + 3,
      curY + 9.5
    );
    doc.text(
      `Target Strengths (±10%): Side ${ccpSpec.side_strength_n ?? '-'} N/15mm  ·  Cross ${ccpSpec.cross_strength_n ?? '-'} N/15mm  ·  Gland ${ccpSpec.gland_strength_n ?? '-'} N/15mm`,
      margin + 3,
      curY + 14
    );
    curY += 21;
  }

  curY = drawSectionHeading(doc, 'Inspection Parameters & Specification Verification', curY);

  const paramDefs: any[] = Array.isArray(config?.parameters) ? config.parameters : [];
  const paramMap = new Map(paramDefs.map((p) => [p.key, p]));
  const meas = record.measurements || {};
  const entries = Object.entries(meas).filter(([k]) => k !== 'subgroups');

  const paramRows = entries.map(([key, val], idx) => {
    const def = paramMap.get(key);
    const label = def?.label || key;
    const method = def?.test_method || 'Internal';
    const unit = def?.unit || '';
    const spec =
      def?.type === 'select'
        ? (def.options || []).join(' / ')
        : def?.min !== undefined && def?.min !== null && def?.max !== undefined && def?.max !== null
          ? `${def.min} – ${def.max} ${unit}`
          : def?.min !== undefined && def?.min !== null
            ? `≥ ${def.min} ${unit}`
            : def?.max !== undefined && def?.max !== null
              ? `≤ ${def.max} ${unit}`
              : def?.tolerance_pct
                ? `±${def.tolerance_pct}% ${unit}`
                : unit || '-';
    let status = 'RECORDED';
    if (def?.type === 'select') {
      const up = String(val).toUpperCase();
      status = ['REJ', 'REJECT', 'FAIL', 'NOT OK', 'NOT COMPLY', 'NOT', 'FOUND'].includes(up) ? 'FAIL' : 'PASS';
    } else if (def?.type === 'number' && val !== '' && val !== null && val !== undefined && !Number.isNaN(Number(val))) {
      const n = Number(val);
      const failMin = def.min !== undefined && def.min !== null && n < Number(def.min);
      const failMax = def.max !== undefined && def.max !== null && n > Number(def.max);
      status = failMin || failMax ? 'FAIL' : 'PASS';
    }
    return [idx + 1, label, method, spec, `${val ?? '-'} ${unit}`.trim(), status];
  });

  autoTable(doc, {
    startY: curY,
    margin: { left: margin, right: margin, bottom: 18 },
    head: [['#', 'Parameter', 'Method', 'Specification', 'Measured Value', 'Status']],
    body: paramRows.length > 0 ? paramRows : [['-', 'No parameters recorded', '-', '-', '-', '-']],
    styles: { fontSize: 7.8, cellPadding: 2.1, lineColor: [203, 213, 225], lineWidth: 0.2, textColor: [15, 23, 42] },
    headStyles: { fillColor: [15, 30, 54], textColor: 255, fontStyle: 'bold', fontSize: 7.6 },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    columnStyles: {
      0: { halign: 'center', cellWidth: 9 },
      1: { fontStyle: 'bold', cellWidth: 55 },
      2: { cellWidth: 25, textColor: [71, 85, 105] },
      3: { cellWidth: 38 },
      4: { halign: 'center', fontStyle: 'bold', cellWidth: 33 },
      5: { halign: 'center', fontStyle: 'bold', cellWidth: 22 },
    },
    didParseCell: (data) => {
      if (data.section === 'body' && data.column.index === 5) {
        const up = String(data.cell.raw || '').toUpperCase();
        if (up === 'FAIL') data.cell.styles.textColor = [185, 28, 28];
        else if (up === 'PASS') data.cell.styles.textColor = [4, 120, 87];
      }
    },
  });

  curY = (doc as any).lastAutoTable.finalY + 5;

  const subgroups = Array.isArray(meas.subgroups) ? meas.subgroups : [];
  if (subgroups.length > 0) {
    const spcCols = paramDefs.filter((p) => p.spc_enabled && p.type === 'number').slice(0, 8);
    if (spcCols.length > 0) {
      curY = drawSectionHeading(doc, 'Hourly / Roll Subgroup Readings', curY);
      autoTable(doc, {
        startY: curY,
        margin: { left: margin, right: margin, bottom: 18 },
        head: [['Time / Roll', ...spcCols.map((c) => `${c.label}${c.unit ? ` (${c.unit})` : ''}`)]],
        body: subgroups.map((sg: any) => [sg.time || '-', ...spcCols.map((c) => sg[c.key] ?? '-')]),
        styles: { fontSize: 7.2, cellPadding: 1.8, lineColor: [203, 213, 225], lineWidth: 0.2 },
        headStyles: { fillColor: [22, 92, 99], textColor: 255, fontStyle: 'bold', fontSize: 7 },
        alternateRowStyles: { fillColor: [248, 250, 252] },
      });
      curY = (doc as any).lastAutoTable.finalY + 5;
    }
  }

  if (record.remarks || record.corrective_action) {
    curY = drawTextBlock(
      doc,
      'Remarks & Corrective Action',
      [
        `Remarks: ${record.remarks || 'None'}`,
        `Corrective Action: ${record.corrective_action || 'None'}`,
      ],
      curY
    );
  }

  await drawSignaturePair(
    doc,
    'QC Inspector',
    record.inspector_name || '-',
    `Inspection Date: ${record.inspection_date || '-'}`,
    'QC Supervisor / Approved By',
    record.approved_by || 'Pending Approval',
    `Approval Date: ${record.approved_at ? String(record.approved_at).slice(0, 10) : 'Pending'}`,
    curY,
    record.inspector_signature_path,
    record.approved_signature_path
  );

  drawOfficialFooters(doc, `Form: ${formCode}  |  ${record.record_no}  |  Batch ${record.batch_no || '-'}`);
  doc.save(`${record.record_no}_${formCode.replace(/\//g, '-')}.pdf`);
}

export async function exportOfficialLabTestPdf(test: any): Promise<void> {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const margin = 14;
  let curY = await drawOfficialHeader(doc, {
    reportTitle: 'LABORATORY TEST REPORT',
    refLine: `${test.test_no}  |  ${test.test_category || 'Laboratory'}`,
    subLine: `Method: ${test.test_method || 'Internal'}  ·  Result: ${test.result || 'PASS'}`,
    accentTitleRgb: [22, 92, 99],
  });

  const limitRange =
    test.limit_min !== null && test.limit_max !== null
      ? `${test.limit_min} – ${test.limit_max} ${test.unit || ''}`
      : test.limit_min !== null
        ? `≥ ${test.limit_min} ${test.unit || ''}`
        : test.limit_max !== null
          ? `≤ ${test.limit_max} ${test.unit || ''}`
          : '-';

  autoTable(doc, {
    startY: curY,
    margin: { left: margin, right: margin },
    theme: 'grid',
    body: [
      ['Test Number', test.test_no || '-', 'Test Date', test.test_date || '-'],
      ['Test Name', test.test_name || '-', 'Test Category', test.test_category || '-'],
      ['Test Method', test.test_method || 'Internal', 'Next Retest Due', test.next_due_date || '-'],
      ['Product Code', test.product_code || '-', 'Product Name', test.product_name || '-'],
      ['Batch Number', test.batch_no || '-', 'Sample Reference', test.sample_ref || '-'],
      [
        'Measured Value',
        test.measured_value !== null && test.measured_value !== undefined ? `${test.measured_value} ${test.unit || ''}` : '-',
        'Specification Limits',
        limitRange,
      ],
      ['Final Result', String(test.result || 'PASS').toUpperCase(), 'Reviewed By', test.reviewed_by || 'Pending Review'],
    ],
    styles: { fontSize: 8.2, cellPadding: 2.5, lineColor: [203, 213, 225], lineWidth: 0.2, textColor: [15, 23, 42] },
    columnStyles: {
      0: { fillColor: [241, 245, 249], fontStyle: 'bold', cellWidth: 34, textColor: [71, 85, 105] },
      1: { cellWidth: 57, fontStyle: 'bold' },
      2: { fillColor: [241, 245, 249], fontStyle: 'bold', cellWidth: 34, textColor: [71, 85, 105] },
      3: { cellWidth: 57, fontStyle: 'bold' },
    },
    didParseCell: (data) => {
      if (data.row.index === 6 && data.column.index === 1) {
        const up = String(data.cell.raw || '').toUpperCase();
        data.cell.styles.textColor = up === 'FAIL' ? [185, 28, 28] : [4, 120, 87];
      }
    },
  });

  curY = (doc as any).lastAutoTable.finalY + 5;
  curY = drawTextBlock(
    doc,
    'Laboratory Results Summary & Observations',
    [test.results_summary || 'No additional observations recorded.'],
    curY
  );

  await drawSignaturePair(
    doc,
    'Laboratory Analyst / Performed By',
    test.tested_by || test.performed_by || '-',
    `Test Date: ${test.test_date || '-'}`,
    'QC Lab Reviewer / Approved By',
    test.reviewed_by || 'Pending Review',
    `Review Date: ${test.reviewed_at ? String(test.reviewed_at).slice(0, 10) : test.reviewed_by ? 'Verified' : 'Pending'}`,
    curY,
    test.tested_signature_path,
    test.reviewed_signature_path
  );

  drawOfficialFooters(doc, `GoodSeal QC Laboratory  |  ${test.test_no}  |  Batch ${test.batch_no || '-'}`);
  doc.save(`${test.test_no}_Lab_Report.pdf`);
}

function drawSpcVectorChartInPdf(
  doc: jsPDF,
  opts: {
    title: string;
    points: any[];
    valueKey: 'xBar' | 'range';
    centerLine: number;
    ucl: number;
    lcl: number;
    unit: string;
    oocKey: 'outOfControlX' | 'outOfControlR';
    lsl?: number | null;
    usl?: number | null;
    target?: number | null;
    isXBar?: boolean;
  },
  x: number,
  y: number,
  w: number,
  h: number
): void {
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(203, 213, 225);
  doc.roundedRect(x, y, w, h, 1.5, 1.5, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.2);
  doc.setTextColor(15, 30, 54);
  doc.text(opts.title, x + 3, y + 5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.5);
  doc.setTextColor(71, 85, 105);
  const specSuffix =
    opts.isXBar && (opts.lsl !== null || opts.usl !== null)
      ? `  |  Spec: ${opts.lsl ?? '-'}..${opts.usl ?? '-'}`
      : '';
  doc.text(
    `UCL: ${opts.ucl} ${opts.unit}  |  CL: ${opts.centerLine} ${opts.unit}  |  LCL: ${opts.lcl} ${opts.unit}${specSuffix}`,
    x + w - 3,
    y + 5,
    { align: 'right' }
  );

  const points = opts.points || [];
  if (points.length === 0) {
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text('No subgroup observations for selected filter.', x + w / 2, y + h / 2, { align: 'center' });
    return;
  }

  const padL = 17;
  const padR = 14;
  const padT = 10;
  const padB = 7;
  const plotX = x + padL;
  const plotY = y + padT;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;

  const vals = points.map((p) => Number(p[opts.valueKey]));
  const extraSpecs = opts.isXBar
    ? [opts.lsl, opts.usl, opts.target].filter((v): v is number => v !== null && v !== undefined && !Number.isNaN(Number(v)))
    : [];
  const allVals = [...vals, opts.centerLine, opts.ucl, opts.lcl, ...extraSpecs].filter((v) => !Number.isNaN(v));
  const rawMin = Math.min(...allVals);
  const rawMax = Math.max(...allVals);
  const span = rawMax - rawMin || 1;
  const yMin = rawMin - span * 0.14;
  const yMax = rawMax + span * 0.14;

  const mapX = (i: number) =>
    points.length === 1 ? plotX + plotW / 2 : plotX + (i / (points.length - 1)) * plotW;
  const mapY = (v: number) => plotY + plotH - ((v - yMin) / (yMax - yMin)) * plotH;

  // Spec overlay lines (USL, Target, LSL) on X-Bar chart
  const drawSpecLine = (val: number | null | undefined, label: string, color: [number, number, number]) => {
    if (val === null || val === undefined || Number.isNaN(Number(val))) return;
    const py = mapY(Number(val));
    doc.setDrawColor(color[0], color[1], color[2]);
    doc.setLineWidth(0.25);
    doc.line(plotX, py, plotX + plotW, py);
    doc.setFontSize(5.4);
    doc.setTextColor(color[0], color[1], color[2]);
    doc.text(`${label} ${val}`, plotX + plotW + 1, py + 1);
  };

  if (opts.isXBar) {
    drawSpecLine(opts.usl, 'USL', [126, 34, 206]);
    drawSpecLine(opts.target, 'TGT', [4, 120, 87]);
    drawSpecLine(opts.lsl, 'LSL', [126, 34, 206]);
  }

  // Control lines
  const drawLimitLine = (val: number, label: string, color: [number, number, number]) => {
    const py = mapY(val);
    doc.setDrawColor(color[0], color[1], color[2]);
    doc.setLineWidth(0.3);
    doc.line(plotX, py, plotX + plotW, py);
    doc.setFontSize(5.8);
    doc.setTextColor(color[0], color[1], color[2]);
    doc.text(`${label} ${val}`, x + 2, py + 1);
  };

  drawLimitLine(opts.ucl, 'UCL', [220, 38, 38]);
  drawLimitLine(opts.centerLine, 'CL', [22, 92, 99]);
  drawLimitLine(opts.lcl, 'LCL', [220, 38, 38]);

  // Series line
  doc.setDrawColor(15, 30, 54);
  doc.setLineWidth(0.45);
  for (let i = 1; i < points.length; i++) {
    doc.line(
      mapX(i - 1),
      mapY(Number(points[i - 1][opts.valueKey])),
      mapX(i),
      mapY(Number(points[i][opts.valueKey]))
    );
  }

  // Points
  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    const cx = mapX(i);
    const cy = mapY(Number(p[opts.valueKey]));
    const ooc = Boolean(p[opts.oocKey]);
    const runFlag = opts.isXBar && Boolean(p.runRuleFlag);
    if (ooc) {
      doc.setFillColor(220, 38, 38);
      doc.circle(cx, cy, 1.35, 'F');
    } else if (runFlag) {
      doc.setFillColor(217, 119, 6);
      doc.circle(cx, cy, 1.25, 'F');
    } else {
      doc.setFillColor(15, 30, 54);
      doc.circle(cx, cy, 0.9, 'F');
    }
  }
}

export async function exportOfficialSpcReportPdf(params: {
  spcData: any;
  allTestStats: any[];
  recorderLabel: string;
  sourceLabel: string;
  productLabel: string;
  statsGroupFilter: string;
}): Promise<void> {
  const { spcData, allTestStats, recorderLabel, sourceLabel, productLabel, statsGroupFilter } = params;
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const margin = 14;
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const contentW = pageW - margin * 2;
  const today = new Date().toISOString().slice(0, 10);

  let curY = await drawOfficialHeader(doc, {
    reportTitle: 'SPC PROCESS CONTROL & STATISTICAL REPORT',
    refLine: `${spcData?.parameterLabel || 'Statistical Analysis'}  |  ${today}`,
    subLine: `Line: ${recorderLabel}  ·  Source: ${sourceLabel}  ·  Product: ${productLabel}`,
    accentTitleRgb: [22, 92, 99],
  });

  if (spcData) {
    curY = drawKpiStrip(
      doc,
      [
        { label: 'Grand Mean (X-double-bar)', value: `${spcData.grandMean} ${spcData.unit || ''}` },
        { label: 'Avg Range (R-bar)', value: `${spcData.avgRange} ${spcData.unit || ''}` },
        { label: 'Est. Sigma (R-bar/d2)', value: spcData.sigmaEst },
        { label: 'Process Potential (Cp)', value: spcData.cp ?? 'N/A', accentRgb: [22, 92, 99] },
        {
          label: 'Process Capability (Cpk)',
          value: spcData.cpk ?? 'N/A',
          accentRgb: spcData.cpk !== null && spcData.cpk < 1 ? [185, 28, 28] : [4, 120, 87],
        },
        {
          label: 'Subgroups / OOC Alerts',
          value: `${spcData.subgroupCount} (${spcData.outOfControlCount} OOC)`,
          accentRgb: spcData.outOfControlCount > 0 ? [185, 28, 28] : [15, 30, 54],
        },
      ],
      curY
    );

    // Side-by-side X-Bar & R Charts
    const chartW = (contentW - 6) / 2;
    const chartH = 54;
    drawSpcVectorChartInPdf(
      doc,
      {
        title: `X-Bar Control Chart — ${spcData.parameterLabel}`,
        points: spcData.points || [],
        valueKey: 'xBar',
        centerLine: spcData.grandMean,
        ucl: spcData.uclX,
        lcl: spcData.lclX,
        lsl: spcData.lsl,
        usl: spcData.usl,
        target: spcData.target,
        isXBar: true,
        unit: spcData.unit || '',
        oocKey: 'outOfControlX',
      },
      margin,
      curY,
      chartW,
      chartH
    );
    drawSpcVectorChartInPdf(
      doc,
      {
        title: `Range (R) Control Chart — ${spcData.parameterLabel}`,
        points: spcData.points || [],
        valueKey: 'range',
        centerLine: spcData.avgRange,
        ucl: spcData.uclR,
        lcl: spcData.lclR,
        unit: spcData.unit || '',
        oocKey: 'outOfControlR',
      },
      margin + chartW + 6,
      curY,
      chartW,
      chartH
    );
    curY += chartH + 6;

    if (Array.isArray(spcData.runRuleAlerts) && spcData.runRuleAlerts.length > 0) {
      curY = drawTextBlock(
        doc,
        'Western Electric / Nelson Run Rule Drift Alerts Detected',
        spcData.runRuleAlerts,
        curY
      );
    }

    if (Array.isArray(spcData.shiftSummary) && spcData.shiftSummary.length > 0) {
      curY = drawSectionHeading(doc, 'Shift-Based Process Stability Summary', curY);
      autoTable(doc, {
        startY: curY,
        margin: { left: margin, right: margin, bottom: 18 },
        head: [['Shift', 'Subgroups', 'Shift Mean', 'Avg Range', 'Out-of-Control Points']],
        body: spcData.shiftSummary.map((s: any) => [
          s.shift,
          s.count,
          `${s.mean} ${spcData.unit || ''}`,
          `${s.avgRange} ${spcData.unit || ''}`,
          s.oocCount,
        ]),
        styles: { fontSize: 7.8, cellPadding: 2, lineColor: [203, 213, 225], lineWidth: 0.2 },
        headStyles: { fillColor: [15, 30, 54], textColor: 255, fontStyle: 'bold' },
        alternateRowStyles: { fillColor: [248, 250, 252] },
      });
      curY = (doc as any).lastAutoTable.finalY + 5;
    }

    if (Array.isArray(spcData.points) && spcData.points.length > 0) {
      curY = drawSectionHeading(doc, `Subgroup Observations (${spcData.points.length} Points)`, curY);
      autoTable(doc, {
        startY: curY,
        margin: { left: margin, right: margin, bottom: 18 },
        head: [['#', 'Record / Label', 'Machine / Source', 'Shift', 'Batch', 'X-Bar', 'Range', 'Control Status']],
        body: spcData.points.map((p: any) => [
          p.index,
          p.label || '-',
          p.machine || '-',
          p.shift || '-',
          p.batchNo || '-',
          `${p.xBar} ${spcData.unit || ''}`,
          `${p.range} ${spcData.unit || ''}`,
          p.outOfControlX || p.outOfControlR ? `ALERT: ${p.alertReason || 'Out of Control'}` : 'IN CONTROL',
        ]),
        styles: { fontSize: 7.4, cellPadding: 1.8, lineColor: [203, 213, 225], lineWidth: 0.2 },
        headStyles: { fillColor: [22, 92, 99], textColor: 255, fontStyle: 'bold' },
        alternateRowStyles: { fillColor: [248, 250, 252] },
        didParseCell: (data) => {
          if (data.section === 'body' && data.column.index === 7) {
            const txt = String(data.cell.raw || '');
            data.cell.styles.textColor = txt.startsWith('ALERT') ? [185, 28, 28] : [4, 120, 87];
            data.cell.styles.fontStyle = 'bold';
          }
        },
      });
      curY = (doc as any).lastAutoTable.finalY + 6;
    }
  }

  const filteredMatrix = (allTestStats || []).filter(
    (r) => statsGroupFilter === 'All' || r.group === statsGroupFilter
  );
  if (filteredMatrix.length > 0) {
    if (curY + 26 > pageH - 18) {
      doc.addPage();
      curY = 16;
    }
    curY = drawSectionHeading(
      doc,
      `All Film, Bag & Laboratory Tests — Statistical Capability Matrix (${statsGroupFilter})`,
      curY
    );
    autoTable(doc, {
      startY: curY,
      margin: { left: margin, right: margin, bottom: 18 },
      head: [['Group', 'Test / Parameter', 'Method', 'n', 'Mean', 'Std Dev', 'Min – Max', 'Spec Limits', 'Cpk', 'Pass Rate']],
      body: filteredMatrix.map((r: any) => [
        r.group,
        `${r.label}${r.unit ? ` (${r.unit})` : ''}`,
        r.testMethod || '-',
        r.count,
        r.mean,
        r.stdDev,
        `${r.min} – ${r.max}`,
        r.lsl !== null || r.usl !== null ? `${r.lsl ?? '-'} to ${r.usl ?? '-'}` : '-',
        r.cpk !== null ? r.cpk : 'N/A',
        `${r.passRatePct}%`,
      ]),
      styles: { fontSize: 7.5, cellPadding: 2, lineColor: [203, 213, 225], lineWidth: 0.2 },
      headStyles: { fillColor: [15, 30, 54], textColor: 255, fontStyle: 'bold' },
      alternateRowStyles: { fillColor: [248, 250, 252] },
    });
  }

  drawOfficialFooters(doc, `GoodSeal Statistical Process Control Report  |  Generated ${today}`);
  doc.save(`GoodSeal_SPC_Statistical_Report_${today}.pdf`);
}

export async function exportOfficialAnalyticsSummaryPdf(params: {
  summaryData: any;
  filters: { fromDate?: string; toDate?: string; customerLabel?: string; productLabel?: string };
}): Promise<void> {
  const { summaryData, filters } = params;
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const margin = 14;
  const today = new Date().toISOString().slice(0, 10);

  let curY = await drawOfficialHeader(doc, {
    reportTitle: 'QC ANALYTICS & PERFORMANCE REPORT',
    refLine: `Executive Quality Summary  |  ${today}`,
    subLine: `Period: ${filters.fromDate || 'All'} to ${filters.toDate || 'Present'}  ·  Customer: ${filters.customerLabel || 'All'}  ·  Product: ${filters.productLabel || 'All'}`,
    accentTitleRgb: [15, 30, 54],
  });

  const inspStats = summaryData.inspectionStats || [];
  const totalInsp = inspStats.reduce((s: number, r: any) => s + Number(r.total || 0), 0);
  const totalPass = inspStats.reduce((s: number, r: any) => s + Number(r.passed || 0), 0);
  const totalFail = inspStats.reduce((s: number, r: any) => s + Number(r.failed || 0), 0);
  const passPct = totalInsp > 0 ? Math.round((totalPass / totalInsp) * 1000) / 10 : 100;

  curY = drawKpiStrip(
    doc,
    [
      { label: 'Total Inspections', value: totalInsp },
      { label: 'Passed Lots', value: totalPass, accentRgb: [4, 120, 87] },
      { label: 'Failed Lots', value: totalFail, accentRgb: totalFail > 0 ? [185, 28, 28] : [4, 120, 87] },
      { label: 'Overall Pass Rate', value: `${passPct}%`, accentRgb: [22, 92, 99] },
    ],
    curY
  );

  curY = drawSectionHeading(doc, '1. Machine Inspection & Rejection Rates', curY);
  autoTable(doc, {
    startY: curY,
    margin: { left: margin, right: margin, bottom: 18 },
    head: [['Recorder', 'Machine', 'Total', 'Passed', 'Failed', 'Rejection %']],
    body: inspStats.map((r: any) => [
      r.recorder_type,
      r.machine_name,
      r.total,
      r.passed,
      r.failed,
      `${r.total > 0 ? Math.round((r.failed / r.total) * 1000) / 10 : 0}%`,
    ]),
    styles: { fontSize: 7.8, cellPadding: 2.1, lineColor: [203, 213, 225], lineWidth: 0.2 },
    headStyles: { fillColor: [15, 30, 54], textColor: 255, fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [248, 250, 252] },
  });
  curY = (doc as any).lastAutoTable.finalY + 5;

  curY = drawSectionHeading(doc, '2. Monthly NCR & Closure Report', curY);
  autoTable(doc, {
    startY: curY,
    margin: { left: margin, right: margin, bottom: 18 },
    head: [['Month', 'Internal NCRs', 'Supplier NCRs', 'Customer Complaints', 'Closed NCRs']],
    body: (summaryData.ncrMonthly || []).map((m: any) => [
      m.month,
      m.internal_ncrs,
      m.supplier_ncrs ?? 0,
      m.customer_ncrs ?? m.external_ncrs ?? 0,
      m.closed_ncrs,
    ]),
    styles: { fontSize: 7.8, cellPadding: 2.1, lineColor: [203, 213, 225], lineWidth: 0.2 },
    headStyles: { fillColor: [22, 92, 99], textColor: 255, fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [248, 250, 252] },
  });
  curY = (doc as any).lastAutoTable.finalY + 5;

  curY = drawSectionHeading(doc, '3. Product Rejection Analysis', curY);
  autoTable(doc, {
    startY: curY,
    margin: { left: margin, right: margin, bottom: 18 },
    head: [['Product Code', 'Inspected', 'Failed', 'Fail Rate']],
    body: (summaryData.productRejection || []).map((p: any) => [
      p.product_code,
      p.total,
      p.failed,
      `${p.total > 0 ? Math.round((p.failed / p.total) * 1000) / 10 : 0}%`,
    ]),
    styles: { fontSize: 7.8, cellPadding: 2.1, lineColor: [203, 213, 225], lineWidth: 0.2 },
    headStyles: { fillColor: [15, 30, 54], textColor: 255, fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [248, 250, 252] },
  });
  curY = (doc as any).lastAutoTable.finalY + 5;

  curY = drawSectionHeading(doc, '4. COA Issuance, Sample Pipeline & Lab Compliance', curY);
  autoTable(doc, {
    startY: curY,
    margin: { left: margin, right: margin, bottom: 18 },
    head: [['Module / Metric', 'Category / Status', 'Summary']],
    body: [
      ...(summaryData.coaIssuance || []).map((c: any) => ['COA Issuance', c.status, `${c.count} Certificate(s)`]),
      ...(summaryData.sampleRates || []).map((s: any) => ['Sample Pipeline', s.status, `${s.count} Sample(s)`]),
      ...(summaryData.labCompliance || []).map((l: any) => [
        'Lab Compliance',
        l.test_category,
        `${l.passed} / ${l.total} PASS`,
      ]),
    ],
    styles: { fontSize: 7.8, cellPadding: 2.1, lineColor: [203, 213, 225], lineWidth: 0.2 },
    headStyles: { fillColor: [22, 92, 99], textColor: 255, fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [248, 250, 252] },
  });

  curY = (doc as any).lastAutoTable.finalY + 5;

  const paretoClass: any[] = summaryData.defectPareto?.byClassification || [];
  if (paretoClass.length > 0) {
    curY = drawSectionHeading(doc, '5. Defect Pareto Analysis (Top Classifications)', curY);
    autoTable(doc, {
      startY: curY,
      margin: { left: margin, right: margin, bottom: 18 },
      head: [['Defect Classification', 'Events', 'Qty Affected', 'Share %', 'Cumulative %']],
      body: paretoClass.map((d: any) => [
        d.label,
        d.count,
        d.qty ?? 0,
        `${d.pct}%`,
        `${d.cumulativePct}%`,
      ]),
      styles: { fontSize: 7.8, cellPadding: 2.1, lineColor: [203, 213, 225], lineWidth: 0.2 },
      headStyles: { fillColor: [185, 28, 28], textColor: 255, fontStyle: 'bold' },
      alternateRowStyles: { fillColor: [248, 250, 252] },
    });
    curY = (doc as any).lastAutoTable.finalY + 5;
  }

  const supplierCards: any[] = summaryData.supplierScorecards || [];
  if (supplierCards.length > 0) {
    curY = drawSectionHeading(doc, '6. Supplier Performance & Quality Scorecards', curY);
    autoTable(doc, {
      startY: curY,
      margin: { left: margin, right: margin, bottom: 18 },
      head: [['Supplier', 'Material Type', 'Incoming Lots', 'Pass Rate %', 'Supplier NCRs', 'Audit %', 'Quality Score']],
      body: supplierCards.map((s: any) => [
        s.supplier_name,
        s.material_type || '-',
        `${s.incoming_passed ?? 0}/${s.incoming_total ?? 0}`,
        s.incoming_pass_rate !== null && s.incoming_pass_rate !== undefined ? `${s.incoming_pass_rate}%` : 'No Lots',
        s.supplier_ncrs ?? 0,
        `${s.audit_score ?? 90}%`,
        `${s.quality_score ?? 100}%`,
      ]),
      styles: { fontSize: 7.7, cellPadding: 2.1, lineColor: [203, 213, 225], lineWidth: 0.2 },
      headStyles: { fillColor: [15, 30, 54], textColor: 255, fontStyle: 'bold' },
      alternateRowStyles: { fillColor: [248, 250, 252] },
    });
  }

  drawOfficialFooters(doc, `GoodSeal QC Analytics Report  |  Generated ${today}`);
  doc.save(`GoodSeal_QC_Analytics_Summary_${today}.pdf`);
}

export async function exportOfficialBatchDossierPdf(trace: any): Promise<void> {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const margin = 14;
  const pageH = doc.internal.pageSize.getHeight();
  const today = new Date().toISOString().slice(0, 10);

  let curY = await drawOfficialHeader(doc, {
    reportTitle: 'BATCH TRACEABILITY DOSSIER',
    refLine: `Batch / WO: ${trace.batch}  |  Form F-19/05`,
    subLine: `Complete End-to-End Quality Genealogy Across All Processes  ·  Generated ${today}`,
    accentTitleRgb: [22, 92, 99],
  });

  const allInspections: any[] = trace.allInspections || [];
  const rawList: any[] = trace.rawMaterialsAndSlitter || [];
  const filmList: any[] = trace.filmProduction || [];
  const bagList: any[] = trace.bagProduction || [];
  const dispatchList: any[] = trace.dispatchInspections || [];
  const labTests: any[] = trace.labTests || [];
  const ncrs: any[] = trace.ncrs || [];
  const holds: any[] = trace.holds || [];
  const coas: any[] = trace.coas || [];
  const linkedProducts: any[] = trace.linkedProducts || [];
  const attachments: any[] = trace.attachments || [];

  curY = drawKpiStrip(
    doc,
    [
      { label: 'Work Orders', value: (trace.workOrders || []).join(', ') || '-' },
      { label: 'Product Codes', value: (trace.productCodes || []).join(', ') || '-' },
      { label: 'Inspection Steps', value: allInspections.length },
      { label: 'Lab Tests', value: labTests.length },
      { label: 'NCRs / Holds', value: `${ncrs.length} / ${holds.length}`, accentRgb: ncrs.length + holds.length > 0 ? [185, 28, 28] : [4, 120, 87] },
      { label: 'Issued COAs', value: coas.length, accentRgb: [22, 92, 99] },
    ],
    curY
  );

  const renderInspectionSection = (stepTitle: string, records: any[]) => {
    curY = drawSectionHeading(doc, stepTitle, curY);
    if (records.length === 0) {
      curY = drawTextBlock(doc, stepTitle, ['No records logged for this process step.'], curY);
      return;
    }
    const cfgMap = trace.inspectionConfigs || {};
    autoTable(doc, {
      startY: curY,
      margin: { left: margin, right: margin, bottom: 18 },
      head: [['Record No', 'Form', 'Date / Shift', 'Machine / Supplier', 'Product / Batch', 'Key Measurements', 'Result / Status']],
      body: records.map((r: any) => {
        const cfg = cfgMap[r.recorder_type];
        const paramMap = new Map<string, any>((cfg?.parameters || []).map((p: any) => [p.key, p]));
        const measSummary = Object.entries(r.measurements || {})
          .filter(([k, v]) => k !== 'subgroups' && v !== '' && v !== null && v !== undefined)
          .slice(0, 6)
          .map(([k, v]) => {
            const p = paramMap.get(k);
            return `${p?.label || k}: ${v}${p?.unit ? ` ${p.unit}` : ''}`;
          })
          .join(' · ');
        return [
          r.record_no,
          cfg?.form_code || r.recorder_type,
          `${r.inspection_date}\n${r.shift}`,
          r.supplier_name || r.machine_name || '-',
          `${r.product_code || '-'}\nBatch ${r.batch_no || '-'}`,
          measSummary || '-',
          `${r.overall_result}\n(${r.status})`,
        ];
      }),
      styles: { fontSize: 7.2, cellPadding: 2, lineColor: [203, 213, 225], lineWidth: 0.2 },
      headStyles: { fillColor: [15, 30, 54], textColor: 255, fontStyle: 'bold' },
      alternateRowStyles: { fillColor: [248, 250, 252] },
    });
    curY = (doc as any).lastAutoTable.finalY + 5;
  };

  renderInspectionSection('Step 1. Incoming Raw Materials, Auxiliaries & Slitter', rawList);
  renderInspectionSection('Step 2. Blown Film Production & Slitting', filmList);
  renderInspectionSection('Step 3. Bag & Pouch Making In-Process Inspections', bagList);

  // Step 4: Lab Tests
  curY = drawSectionHeading(doc, 'Step 4. Laboratory Test Records', curY);
  if (labTests.length === 0) {
    curY = drawTextBlock(doc, 'Laboratory Tests', ['No laboratory tests linked to this batch.'], curY);
  } else {
    autoTable(doc, {
      startY: curY,
      margin: { left: margin, right: margin, bottom: 18 },
      head: [['Test No', 'Date', 'Test Name & Method', 'Measured Value', 'Limits', 'Result', 'Reviewed By']],
      body: labTests.map((l: any) => [
        l.test_no,
        l.test_date,
        `${l.test_name}\n(${l.test_method || l.test_category})`,
        l.measured_value !== null ? `${l.measured_value} ${l.unit || ''}` : l.results_summary || '-',
        l.limit_min !== null || l.limit_max !== null ? `${l.limit_min ?? '-'} to ${l.limit_max ?? '-'}` : '-',
        l.result,
        l.reviewed_by || 'Pending',
      ]),
      styles: { fontSize: 7.4, cellPadding: 2, lineColor: [203, 213, 225], lineWidth: 0.2 },
      headStyles: { fillColor: [22, 92, 99], textColor: 255, fontStyle: 'bold' },
      alternateRowStyles: { fillColor: [248, 250, 252] },
    });
    curY = (doc as any).lastAutoTable.finalY + 5;
  }

  // Step 5: NCRs & Holds
  curY = drawSectionHeading(doc, 'Step 5. Non-Conformance Reports (F-17/01) & Quarantined Holds', curY);
  if (ncrs.length === 0 && holds.length === 0) {
    curY = drawTextBlock(doc, 'NCRs & Holds', ['Zero NCRs or QC Holds raised for this batch.'], curY);
  } else {
    autoTable(doc, {
      startY: curY,
      margin: { left: margin, right: margin, bottom: 18 },
      head: [['Ref No', 'Type / Date', 'Classification / Reason', 'Root Cause / CAPA / Disposition', 'Status']],
      body: [
        ...ncrs.map((n: any) => [
          n.ncr_no,
          `${n.ncr_type} NCR\n${n.ncr_date}`,
          `${n.defect_classification}\n${n.problem_description || ''}`,
          `RC: ${n.root_cause_analysis || 'Pending'}\nCAPA: ${n.corrective_action || 'Pending'}`,
          n.status,
        ]),
        ...holds.map((h: any) => [
          h.hold_no,
          `QC Hold\n${String(h.placed_at || h.created_at || '').slice(0, 10)}`,
          h.reason || '-',
          `${h.quantity} ${h.unit} · ${h.disposition_notes || 'Pending disposition'}`,
          h.status,
        ]),
      ],
      styles: { fontSize: 7.3, cellPadding: 2, lineColor: [203, 213, 225], lineWidth: 0.2 },
      headStyles: { fillColor: [185, 28, 28], textColor: 255, fontStyle: 'bold' },
      alternateRowStyles: { fillColor: [248, 250, 252] },
    });
    curY = (doc as any).lastAutoTable.finalY + 5;
  }

  renderInspectionSection('Step 6. Dispatch & Vehicle Loading Inspections (F-12/09)', dispatchList);

  // Step 7: COAs (with full test tables)
  curY = drawSectionHeading(doc, 'Step 7. Certificates of Analysis (COAs)', curY);
  if (coas.length === 0) {
    curY = drawTextBlock(doc, 'Certificates of Analysis', ['No COAs issued for this batch.'], curY);
  } else {
    for (const c of coas) {
      if (curY + 30 > pageH - 18) {
        doc.addPage();
        curY = 16;
      }
      autoTable(doc, {
        startY: curY,
        margin: { left: margin, right: margin, bottom: 18 },
        head: [[`${c.coa_no} (Rev ${c.revision_no}) — ${c.customer_name || '-'}`, 'Method', 'Unit', 'Spec', 'Actual', 'Result']],
        body: (c.test_results || []).map((r: any) => [
          r.property || '-',
          r.method || 'Internal',
          r.unit || '-',
          r.min !== null && r.max !== null ? `${r.min}–${r.max}` : r.min !== null ? `≥${r.min}` : r.max !== null ? `≤${r.max}` : r.tolerance || '-',
          r.actual ?? '-',
          String(r.result || 'PASS').toUpperCase(),
        ]),
        styles: { fontSize: 7.3, cellPadding: 1.9, lineColor: [203, 213, 225], lineWidth: 0.2 },
        headStyles: { fillColor: [15, 30, 54], textColor: 255, fontStyle: 'bold' },
        alternateRowStyles: { fillColor: [248, 250, 252] },
      });
      curY = (doc as any).lastAutoTable.finalY + 5;
    }
  }

  // Step 8: Linked Product TDS & Attachments Index
  if (linkedProducts.length > 0 || attachments.length > 0) {
    curY = drawSectionHeading(doc, 'Step 8. Linked Product Specifications (TDS) & Attached Files Index', curY);
    autoTable(doc, {
      startY: curY,
      margin: { left: margin, right: margin, bottom: 18 },
      head: [['Document Type', 'Reference', 'File Name / Spec']],
      body: [
        ...linkedProducts.map((p: any) => [
          'Product TDS Spec',
          `${p.product_code} — ${p.product_name}`,
          p.tds_file_name || `Approved Specs (${p.category})`,
        ]),
        ...attachments.map((a: any) => [a.category, a.ref, a.file_name]),
      ],
      styles: { fontSize: 7.4, cellPadding: 2, lineColor: [203, 213, 225], lineWidth: 0.2 },
      headStyles: { fillColor: [22, 92, 99], textColor: 255, fontStyle: 'bold' },
      alternateRowStyles: { fillColor: [248, 250, 252] },
    });
  }

  drawOfficialFooters(doc, `Form: F-19/05  |  Batch Traceability Dossier (${trace.batch})  |  Generated ${today}`);
  doc.save(`GoodSeal_Batch_Dossier_${trace.batch.replace(/[^a-zA-Z0-9_-]/g, '_')}.pdf`);
}
