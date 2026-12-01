import PDFDocument from 'pdfkit';

export interface PdfItem {
  description: string;
  quantity: number;
  unit_price: number;
  tax_rate: number;
  line_total: number;
}

export interface PdfInvoiceData {
  number: string | null;
  status: string;
  issue_date: string;
  due_date: string;
  currency: string;
  subtotal: number;
  tax_total: number;
  total: number;
  amount_paid: number;
  notes: string | null;
  terms: string | null;
  tax_note: string | null;
  items: PdfItem[];
  client: {
    name: string;
    company: string | null;
    email: string | null;
    address_line1: string | null;
    address_line2: string | null;
    postal_code: string | null;
    city: string | null;
    country: string | null;
    vat_number: string | null;
    siret: string | null;
  };
  org: {
    name: string;
    legal_name: string | null;
    address_line1: string | null;
    address_line2: string | null;
    postal_code: string | null;
    city: string | null;
    country: string | null;
    email: string | null;
    phone: string | null;
    siret: string | null;
    vat_number: string | null;
    iban: string | null;
    bic: string | null;
    legal_mentions: string | null;
    vat_exempt: number;
  };
}

const NIGHT = '#10251F';
const EMERALD = '#57D6A0';
const DARK = '#202A35';
const MUTED = '#7A8794';
const LIGHT = '#F5F7F6';

function money(value: number, currency: string): string {
  const amount = Number(value || 0).toFixed(2).replace('.', ',');
  const symbol = currency === 'EUR' ? '€' : currency;
  const [int, dec] = amount.split(',');
  const spaced = int.replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  return `${spaced},${dec} ${symbol}`;
}

function frDate(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

const STATUS_LABEL: Record<string, string> = {
  draft: 'Brouillon',
  sent: 'Envoyée',
  paid: 'Payée',
  overdue: 'En retard',
  canceled: 'Annulée',
};

export function renderInvoicePdf(data: PdfInvoiceData): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    try {
      const doc = new PDFDocument({ size: 'A4', margin: 0 });
      const chunks: Buffer[] = [];
      doc.on('data', (chunk: Buffer) => chunks.push(chunk));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);

      const pageWidth = doc.page.width;
      const marginX = 50;
      const contentWidth = pageWidth - marginX * 2;

      // Bandeau supérieur
      doc.rect(0, 0, pageWidth, 118).fill(NIGHT);
      doc.fillColor('#FFFFFF').font('Helvetica-Bold').fontSize(22).text(data.org.name || 'PayFlow', marginX, 34, {
        width: contentWidth * 0.6,
      });
      doc.font('Helvetica').fontSize(8.5).fillColor(EMERALD).text('Your business. Your money. Your flow.', marginX, 62, {
        width: contentWidth * 0.6,
      });
      doc
        .fillColor('#FFFFFF')
        .font('Helvetica-Bold')
        .fontSize(16)
        .text('FACTURE', marginX, 34, { width: contentWidth, align: 'right' });
      doc
        .font('Helvetica')
        .fontSize(10)
        .fillColor(EMERALD)
        .text(data.number ?? 'Brouillon', marginX, 58, { width: contentWidth, align: 'right' });
      doc
        .fontSize(8.5)
        .fillColor('#FFFFFF')
        .text(`Émise le ${frDate(data.issue_date)}`, marginX, 76, { width: contentWidth, align: 'right' });

      // Bloc émetteur / client
      let y = 148;
      doc.fillColor(MUTED).font('Helvetica-Bold').fontSize(8).text('ÉMETTEUR', marginX, y);
      doc.fillColor(DARK).font('Helvetica-Bold').fontSize(10.5).text(data.org.legal_name || data.org.name, marginX, y + 14, {
        width: contentWidth / 2 - 20,
      });
      doc.font('Helvetica').fontSize(9).fillColor(DARK);
      const emitterLines = [
        data.org.address_line1,
        data.org.address_line2,
        [data.org.postal_code, data.org.city].filter(Boolean).join(' '),
        data.org.country,
        data.org.email,
        data.org.phone,
        data.org.siret ? `SIRET : ${data.org.siret}` : null,
        data.org.vat_number ? `TVA intracom. : ${data.org.vat_number}` : null,
      ].filter(Boolean) as string[];
      let lineY = y + 30;
      for (const line of emitterLines) {
        doc.text(line, marginX, lineY, { width: contentWidth / 2 - 20 });
        lineY += 12;
      }

      const clientX = marginX + contentWidth / 2;
      doc.fillColor(MUTED).font('Helvetica-Bold').fontSize(8).text('FACTURÉ À', clientX, y);
      doc.fillColor(DARK).font('Helvetica-Bold').fontSize(10.5).text(data.client.company || data.client.name, clientX, y + 14, {
        width: contentWidth / 2,
      });
      doc.font('Helvetica').fontSize(9).fillColor(DARK);
      const clientLines = [
        data.client.company ? data.client.name : null,
        data.client.address_line1,
        data.client.address_line2,
        [data.client.postal_code, data.client.city].filter(Boolean).join(' '),
        data.client.country,
        data.client.email,
        data.client.siret ? `SIRET : ${data.client.siret}` : null,
        data.client.vat_number ? `TVA : ${data.client.vat_number}` : null,
      ].filter(Boolean) as string[];
      let clientY = y + 30;
      for (const line of clientLines) {
        doc.text(line, clientX, clientY, { width: contentWidth / 2 });
        clientY += 12;
      }

      y = Math.max(lineY, clientY) + 16;

      // Métadonnées
      doc.roundedRect(marginX, y, contentWidth, 44, 8).fill(LIGHT);
      const metaY = y + 14;
      doc.fillColor(MUTED).font('Helvetica').fontSize(8);
      doc.text('DATE D’ÉMISSION', marginX + 14, metaY);
      doc.text('ÉCHÉANCE', marginX + 150, metaY);
      doc.text('STATUT', marginX + 286, metaY);
      doc.text('MONTANT TOTAL', marginX + 400, metaY, { width: contentWidth - 414, align: 'right' });
      doc.fillColor(DARK).font('Helvetica-Bold').fontSize(10);
      doc.text(frDate(data.issue_date), marginX + 14, metaY + 14);
      doc.text(frDate(data.due_date), marginX + 150, metaY + 14);
      doc.text(STATUS_LABEL[data.status] ?? data.status, marginX + 286, metaY + 14);
      doc
        .fillColor(NIGHT)
        .text(money(data.total, data.currency), marginX + 400, metaY + 14, {
          width: contentWidth - 414,
          align: 'right',
        });

      y += 72;

      // Tableau des lignes
      const colDesc = marginX + 12;
      const colQty = marginX + contentWidth - 260;
      const colUnit = marginX + contentWidth - 195;
      const colTax = marginX + contentWidth - 115;
      const colTotal = marginX + contentWidth - 55;

      doc.rect(marginX, y, contentWidth, 26).fill(NIGHT);
      doc.fillColor('#FFFFFF').font('Helvetica-Bold').fontSize(8.5);
      doc.text('DÉSIGNATION', colDesc, y + 9, { width: 200 });
      doc.text('QTÉ', colQty, y + 9, { width: 50, align: 'right' });
      doc.text('P.U. HT', colUnit, y + 9, { width: 70, align: 'right' });
      doc.text('TVA', colTax, y + 9, { width: 50, align: 'right' });
      doc.text('TOTAL HT', colTotal, y + 9, { width: 55, align: 'right' });

      y += 26;
      doc.font('Helvetica').fontSize(9).fillColor(DARK);
      for (const item of data.items) {
        const descriptionHeight = doc.heightOfString(item.description, { width: colQty - colDesc - 12 });
        const rowHeight = Math.max(22, descriptionHeight + 10);
        if (y + rowHeight > doc.page.height - 210) {
          doc.addPage();
          y = 60;
        }
        doc.rect(marginX, y, contentWidth, rowHeight).strokeColor('#E6EAE8').lineWidth(0.5).stroke();
        doc.fillColor(DARK).text(item.description, colDesc, y + 7, { width: colQty - colDesc - 12 });
        doc.text(String(item.quantity), colQty, y + 7, { width: 50, align: 'right' });
        doc.text(money(item.unit_price, data.currency), colUnit, y + 7, { width: 70, align: 'right' });
        doc.text(`${item.tax_rate} %`, colTax, y + 7, { width: 50, align: 'right' });
        doc.text(money(item.line_total, data.currency), colTotal, y + 7, { width: 55, align: 'right' });
        y += rowHeight;
      }

      // Totaux
      y += 14;
      const totalsX = marginX + contentWidth - 250;
      const taxGroups = new Map<number, number>();
      for (const item of data.items) {
        const rate = Number(item.tax_rate) || 0;
        taxGroups.set(rate, (taxGroups.get(rate) ?? 0) + item.line_total * (rate / 100));
      }
      const rows: Array<[string, string, boolean?]> = [['Total HT', money(data.subtotal, data.currency)]];
      for (const [rate, amount] of [...taxGroups.entries()].sort((a, b) => a[0] - b[0])) {
        rows.push([`TVA ${rate} %`, money(amount, data.currency)]);
      }
      rows.push(['Total TTC', money(data.total, data.currency), true]);
      if (data.amount_paid > 0) {
        rows.push(['Déjà réglé', `- ${money(data.amount_paid, data.currency)}`]);
        rows.push(['Reste à payer', money(Math.max(data.total - data.amount_paid, 0), data.currency), true]);
      }

      for (const [label, value, strong] of rows) {
        doc
          .font(strong ? 'Helvetica-Bold' : 'Helvetica')
          .fontSize(strong ? 11 : 9.5)
          .fillColor(strong ? NIGHT : MUTED)
          .text(label, totalsX, y, { width: 120 });
        doc
          .fillColor(DARK)
          .text(value, totalsX + 120, y, { width: 130, align: 'right' });
        y += strong ? 20 : 16;
      }

      // Mentions de paiement
      let footerY = Math.max(y + 10, doc.page.height - 200);
      doc.rect(marginX, footerY, contentWidth, 1).fill('#E6EAE8');
      footerY += 12;
      doc.fillColor(DARK).font('Helvetica-Bold').fontSize(8.5).text('CONDITIONS DE PAIEMENT', marginX, footerY);
      footerY += 13;
      doc.font('Helvetica').fontSize(8).fillColor(MUTED);
      const conditions: string[] = [];
      if (data.terms) conditions.push(data.terms);
      if (data.org.iban) conditions.push(`Virement bancaire — IBAN : ${data.org.iban}${data.org.bic ? ` · BIC : ${data.org.bic}` : ''}`);
      conditions.push(
        'En cas de retard de paiement, des pénalités de retard égales à 3 fois le taux d’intérêt légal seront appliquées, ainsi qu’une indemnité forfaitaire pour frais de recouvrement de 40 € (art. L441-10 du Code de commerce).',
      );
      conditions.push('Pas d’escompte pour paiement anticipé.');
      for (const condition of conditions) {
        doc.text(condition, marginX, footerY, { width: contentWidth });
        footerY += doc.heightOfString(condition, { width: contentWidth }) + 4;
      }
      if (data.org.vat_exempt) {
        doc.fillColor(DARK).font('Helvetica-Bold').fontSize(8).text('TVA non applicable, art. 293 B du CGI.', marginX, footerY + 4);
        footerY += 16;
      }
      if (data.tax_note) {
        doc.font('Helvetica').fillColor(MUTED).fontSize(8).text(data.tax_note, marginX, footerY + 4, { width: contentWidth });
        footerY += 16;
      }
      if (data.notes) {
        doc.fillColor(DARK).font('Helvetica-Bold').fontSize(8).text('NOTES', marginX, footerY + 8);
        doc.font('Helvetica').fillColor(MUTED).text(data.notes, marginX, footerY + 20, { width: contentWidth });
      }
      if (data.org.legal_mentions) {
        doc.font('Helvetica').fillColor(MUTED).fontSize(7).text(data.org.legal_mentions, marginX, doc.page.height - 58, {
          width: contentWidth,
        });
      }
      doc
        .font('Helvetica')
        .fontSize(7)
        .fillColor('#9AA6B1')
        .text('Document généré par PayFlow — payflow.app', marginX, doc.page.height - 32, {
          width: contentWidth,
          align: 'center',
        });

      doc.end();
    } catch (error) {
      reject(error as Error);
    }
  });
}
