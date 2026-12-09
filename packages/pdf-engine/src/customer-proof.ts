import PDFDocument from 'pdfkit';
import sharp from 'sharp';
import {
  BOARD_THICKNESS_MAP,
  ENDPAPER_THICKNESS_MAP,
  PAPER_CALIPER_MAP,
  calculateSpine,
  type SpineOutput,
} from '@booxury/spine-calc';
import { buildBookSvg, renderBookPng } from './book-visual';

type Panel = 'front' | 'back' | 'spine';
type Artwork = Partial<Record<Panel, Buffer>>;
type Doc = PDFKit.PDFDocument;

export interface CustomerProofInput {
  sizeCode: string;
  bookWidthMm: number;
  bookHeightMm: number;
  pages: number;
  paperCode: string;
  boardCode: string;
  coverFinish: string;
  coverColor: string;
  coverTextureUrl?: string;
  backTextureUrl?: string;
  spineTextureUrl?: string;
  panelFinishes?: Partial<Record<Panel, string[]>>;
  spineText?: string;
  endpaperCode?: string;
  cornerShape?: string;
  edgeFinish?: string;
  hasDustJacket?: boolean;
  headbandCode?: string;
  ribbonCodes?: string[];
  paperCaliperMm?: number;
  boardThicknessMm?: number;
  layout?: string;
}

export class InvalidProofArtworkError extends Error {}

const INK = '#242220';
const MUTED = '#575450';
const ACCENT = '#71644E';
const TURN_IN = '#E4E0D8';
const LIGHT = '#F5F4F0';
const LINE = '#C3BFB8';
const MARGIN = 42;

const LABEL: Record<string, string> = {
  doff: 'Laminasi Doff', glossy: 'Laminasi Glossy', canvas: 'Kanvas / Linen', leatherette: 'Leatherette',
  square: 'Siku', round: 'Membulat', plain: 'Polos', lined: 'Bergaris',
  gilded_gold: 'Gilded Emas', gilded_silver: 'Gilded Perak', sprayed_red: 'Sprayed Merah',
  sprayed_blue: 'Sprayed Biru', stenciled: 'Stenciled',
  ENDPLAIN: 'Krem Novel (Ivory)', ENDFLAT: 'Putih Bersih (HVS)', ENDKRAFT: 'Kraft Coklat',
  ENDHITAM: 'Hitam Elegan', ENDABU: 'Abu-Abu Doff', ENDPAT: 'Bermotif marmer klasik',
  hb_merah: 'Merah', hb_hitam: 'Hitam', hb_emas: 'Emas', hb_putih: 'Putih',
  rb_merah: 'Merah', rb_emas: 'Emas', rb_hijau: 'Hijau', rb_biru: 'Biru', rb_hitam: 'Hitam',
  BOOK57: 'Bookpaper 57 gsm', BOOK72: 'Bookpaper 72 gsm', BOOK90: 'Bookpaper 90 gsm',
  HVS70: 'HVS 70 gsm', HVS80: 'HVS 80 gsm', HVS100: 'HVS 100 gsm',
  ART120: 'Art Paper 120 gsm', ART150: 'Art Paper 150 gsm',
  MATT120: 'Matt Paper 120 gsm', MATT150: 'Matt Paper 150 gsm',
  gold_foil: 'Foil emas', emboss: 'Emboss', deboss: 'Deboss', spot_uv: 'Spot UV',
};

const PANEL_NAMES: Record<Panel, string> = { front: 'Depan', back: 'Belakang', spine: 'Punggung' };
const HEADBANDS: Record<string, string> = { hb_merah: '#B71C1C', hb_hitam: '#333333', hb_emas: '#D4AF37', hb_putih: '#F5F5F5' };
const RIBBONS: Record<string, string> = { rb_merah: '#B71C1C', rb_emas: '#D4AF37', rb_hijau: '#1B5E20', rb_biru: '#1565C0', rb_hitam: '#333333' };

function label(code?: string, fallback = 'Tanpa pilihan') {
  return code ? LABEL[code] ?? code : fallback;
}

const mm = (value: number) => Number(value.toFixed(3)).toString();
const dimensions = (width: number, height: number) => `${mm(width)} × ${mm(height)} mm`;

function ribbonLabel(input: CustomerProofInput) {
  const ribbons = input.ribbonCodes ?? [];
  return ribbons.length ? `${ribbons.length} buah · ${ribbons.map(code => label(code)).join(', ')}` : 'Tanpa pita';
}

async function prepareArtwork(source: string | undefined, panel: Panel): Promise<Buffer | undefined> {
  if (!source) return undefined;
  const data = /^data:image\/(?:png|jpeg);base64,([A-Za-z0-9+/]+={0,2})$/.exec(source)?.[1];
  if (!data) throw new InvalidProofArtworkError(`Gambar sampul ${PANEL_NAMES[panel].toLowerCase()} tidak dapat dibaca.`);
  try {
    return await sharp(Buffer.from(data, 'base64'), { limitInputPixels: 16_000_000 })
      .rotate().resize({ width: 1800, height: 1800, fit: 'inside', withoutEnlargement: true }).png().toBuffer();
  } catch {
    throw new InvalidProofArtworkError(`Gambar sampul ${PANEL_NAMES[panel].toLowerCase()} tidak dapat dibaca.`);
  }
}

function rule(doc: Doc, x: number, y: number, width: number, color = LINE) {
  doc.strokeColor(color).lineWidth(0.7).moveTo(x, y).lineTo(x + width, y).stroke();
}

function heading(doc: Doc, page: number, title: string, subtitle: string) {
  const { width, height } = doc.page;
  const content = width - MARGIN * 2;
  doc.font('Helvetica-Bold').fontSize(12).fillColor(INK)
    .text('BOOXURY', MARGIN, 32, { width: content });
  doc.font('Helvetica').fontSize(9).fillColor(MUTED)
    .text('Proof desain', MARGIN, 34, { width: content, align: 'right' });
  rule(doc, MARGIN, 50, content, INK);
  doc.font('Times-Roman').fontSize(33).fillColor(INK).text(title, MARGIN, 64, { width: content });
  doc.font('Helvetica').fontSize(10).fillColor(MUTED).text(subtitle, MARGIN, 104, { width: content });

  rule(doc, MARGIN, height - 51, content);
  doc.font('Helvetica').fontSize(8).fillColor(MUTED)
    .text('Preview desain untuk persetujuan sebelum cetak', MARGIN, height - 36, { width: content });
  doc.text(`${page} / 5`, MARGIN, height - 36, { width: content, align: 'right' });
}

function panelArt(doc: Doc, art: Buffer | undefined, color: string, x: number, y: number, w: number, h: number) {
  doc.rect(x, y, w, h).fill(color);
  if (art) doc.image(art, x, y, { width: w, height: h });
}

function details(doc: Doc, x: number, y: number, w: number, entries: [string, string][]) {
  for (const [title, body] of entries) {
    rule(doc, x, y, w);
    doc.font('Helvetica').fontSize(9).fillColor(MUTED).text(title, x, y + 10, { width: w });
    doc.font('Helvetica-Bold').fontSize(11).fillColor(INK).text(body, x, y + 25, { width: w, lineGap: 3 });
    y = doc.y + 16;
  }
}

function frontPage(doc: Doc, input: CustomerProofInput, art: Artwork) {
  heading(doc, 1, 'Sampul Depan', 'Periksa ejaan dan posisi desain pada bidang sampul.');
  const w = Math.min(320, input.bookWidthMm * 520 / input.bookHeightMm);
  const h = w * input.bookHeightMm / input.bookWidthMm;
  const y = 146;
  panelArt(doc, art.front, input.coverColor, MARGIN, y, w, h);
  doc.rect(MARGIN, y, w, h).lineWidth(0.5).stroke(LINE);

  const right = MARGIN + w + 27;
  const rightW = doc.page.width - MARGIN - right;
  details(doc, right, y, rightW, [
    ['Format', `${input.sizeCode} / ${dimensions(input.bookWidthMm, input.bookHeightMm)}`],
    ['Isi buku', `${input.pages} halaman / ${input.pages / 2} lembar`],
    ['Finishing sampul', label(input.coverFinish)],
  ]);

  doc.font('Helvetica').fontSize(9).fillColor(MUTED)
    .text(art.front ? 'Bidang sampul depan, sampai batas panel.' : 'Bidang sampul depan dengan warna dasar.',
      MARGIN, y + h + 12, { width: w });
}

function spreadPage(doc: Doc, input: CustomerProofInput, spine: SpineOutput, art: Artwork) {
  heading(doc, 2, 'Bentangan Sampul', 'Tampak luar sampul saat dibentangkan. Gunakan ukuran tertulis sebagai acuan.');
  const { width } = doc.page;
  const totalW = spine.totalSheetWidthMm;
  const totalH = spine.totalSheetHeightMm;
  const scale = Math.min((width - 2 * MARGIN) / totalW, 285 / totalH);
  const x = (width - totalW * scale) / 2;
  const y = 176;
  const panelY = y + (spine.bleedMm + spine.turnInMm) * scale;
  const panelH = input.bookHeightMm * scale;
  const panelW = spine.frontPanelWidthMm * scale;
  const spineW = spine.spineWidthMm * scale;
  const backX = x + (spine.bleedMm + spine.turnInMm) * scale;
  const spineX = backX + panelW;
  const frontX = spineX + spineW;
  const spreadW = totalW * scale;
  const spreadH = totalH * scale;
  const bleed = spine.bleedMm * scale;

  // Show wrap and bleed separately from the customer's artwork.
  doc.rect(x, y, spreadW, spreadH).fillAndStroke('#FFF', LINE);
  doc.rect(x + bleed, y + bleed, spreadW - 2 * bleed, spreadH - 2 * bleed).fill(TURN_IN);
  const panels: Array<[Panel, number, number]> = [
    ['back', backX, panelW], ['spine', spineX, spineW], ['front', frontX, panelW],
  ];
  for (const [panel, left, w] of panels) {
    panelArt(doc, art[panel], input.coverColor, left, panelY, w, panelH);
    const center = left + w / 2;
    doc.font('Helvetica-Bold').fontSize(10).fillColor(INK)
      .text(PANEL_NAMES[panel].toUpperCase(), center - 58, 135, { width: 116, align: 'center' });
    doc.font('Helvetica').fontSize(8).fillColor(MUTED)
      .text(panel === 'spine' ? `${mm(spine.spineWidthMm)} mm` : `${mm(input.bookWidthMm)} mm`,
        center - 58, 150, { width: 116, align: 'center' });
  }
  doc.save().strokeColor(ACCENT).lineWidth(0.85).dash(3, { space: 3 });
  doc.rect(backX, panelY, 2 * panelW + spineW, panelH).stroke();
  for (const edge of [spineX, frontX]) {
    doc.moveTo(edge, panelY).lineTo(edge, panelY + panelH).stroke();
  }
  doc.restore();
  const yInfo = y + spreadH + 15;
  doc.font('Helvetica-Bold').fontSize(11).fillColor(INK)
    .text(`Ukuran bentangan   ${dimensions(totalW, totalH)}`, MARGIN, yInfo);
  const legendY = yInfo + 23;
  doc.save().strokeColor(ACCENT).lineWidth(0.9).dash(3, { space: 3 });
  doc.moveTo(MARGIN, legendY + 5).lineTo(MARGIN + 16, legendY + 5).stroke();
  doc.restore();
  doc.rect(MARGIN + 112, legendY + 1, 14, 8).fill(TURN_IN);
  doc.rect(MARGIN + 281, legendY + 1, 14, 8).lineWidth(0.7).stroke(LINE);
  doc.font('Helvetica').fontSize(9).fillColor(MUTED);
  doc.text('Batas panel', MARGIN + 23, legendY);
  doc.text(`Lipatan masuk ${spine.turnInMm} mm`, MARGIN + 133, legendY);
  doc.text(`Bleed luar ${spine.bleedMm} mm per tepi`, MARGIN + 303, legendY);
  doc.text('Lanjutkan gambar atau warna dasar ke area lipatan dan bleed saat menyiapkan file cetak.',
    MARGIN, legendY + 19, { width: width - MARGIN * 2 });
}

function interiorPage(doc: Doc, input: CustomerProofInput, caliper: number, endsheet: number) {
  heading(doc, 3, 'Isi Buku', 'Contoh tampilan halaman dan bahan yang dipilih.');
  const width = doc.page.width - 2 * MARGIN;
  const gap = 6;
  const w = Math.min((width - 50 - gap) / 2, 355 * input.bookWidthMm / input.bookHeightMm);
  const h = w * input.bookHeightMm / input.bookWidthMm;
  const x = (doc.page.width - 2 * w - gap) / 2;
  const y = 150;
  const paperColor = input.paperCode.startsWith('BOOK') ? '#FAF2DF' : '#FFFFFF';
  for (const left of [x, x + w + gap]) {
    doc.rect(left, y, w, h).fillAndStroke(paperColor, LINE);
    if (input.layout === 'lined') {
      for (let lineY = y + 32; lineY < y + h - 18; lineY += 13) {
        rule(doc, left + 16, lineY, w - 32);
      }
    }
  }
  doc.font('Helvetica').fontSize(9).fillColor(MUTED)
    .text(`Contoh tata letak ${label(input.layout, 'Polos').toLowerCase()}`,
      MARGIN, y + h + 13, { width, align: 'center' });
  const descriptionY = y + h + 46;
  const column = (width - 28) / 2;
  details(doc, MARGIN, descriptionY, column, [
    ['Kertas Isi', `${label(input.paperCode)}\n${input.pages} halaman / ${input.pages / 2} lembar isi\n${mm(caliper)} mm per lembar`],
  ]);
  details(doc, MARGIN + column + 28, descriptionY, column, [
    ['Endsheet', `${label(input.endpaperCode, 'Polos')}\n${mm(endsheet)} mm per lembar`],
  ]);
}

function visualPage(doc: Doc, input: CustomerProofInput, spine: SpineOutput, image: Buffer | undefined) {
  heading(doc, 4, 'Tampak Buku', 'Ilustrasi bentuk hardcover dengan desain sampul depan.');
  const width = doc.page.width - MARGIN * 2;
  const artW = 318;
  const right = MARGIN + artW + 28;
  if (image) {
    doc.image(image, MARGIN, 145, { fit: [artW, 518], align: 'center', valign: 'center' });
  } else {
    doc.font('Helvetica').fontSize(11).fillColor(MUTED)
      .text('Lihat gambar sampul pada halaman 1 dan 2.', MARGIN, 156, { width: artW });
  }

  details(doc, right, 166, width - artW - 28, [
    ['Cover Depan', `${label(input.coverFinish)}\n${input.coverColor.toUpperCase()}`],
    ['Spine / Punggung', `${mm(spine.spineWidthMm)} mm`],
    ['Headband', label(input.headbandCode, 'Tanpa headband')],
    ['Pita / Ribbon', ribbonLabel(input)],
    ['Edge blok isi', label(input.edgeFinish, 'Polos')],
  ]);
  doc.font('Helvetica').fontSize(9).fillColor(MUTED)
    .text('Posisi gambar pada ketiga panel dapat diperiksa di halaman 2.', MARGIN, 685, { width: artW });
}

function specificationPage(doc: Doc, input: CustomerProofInput, spine: SpineOutput, board: number, art: Artwork) {
  heading(doc, 5, 'Spesifikasi Pembuatan', 'Gunakan lembar ini untuk mencocokkan desain dan bahan dengan penjilid.');
  const w = doc.page.width - MARGIN * 2;

  function rows(title: string, y: number, entries: [string, string][]) {
    doc.rect(MARGIN, y, w, 25).fill(LIGHT);
    doc.font('Helvetica-Bold').fontSize(11).fillColor(INK).text(title, MARGIN + 9, y + 7, { width: w - 18 });
    let rowY = y + 25;
    for (const [key, value] of entries) {
      rule(doc, MARGIN, rowY, w);
      doc.font('Helvetica').fontSize(10).fillColor(MUTED).text(key, MARGIN + 9, rowY + 8, { width: 142 });
      doc.font('Helvetica').fontSize(10).fillColor(INK);
      const valueWidth = w - 157;
      const valueHeight = doc.heightOfString(value, { width: valueWidth });
      doc.text(value, MARGIN + 153, rowY + 8, { width: valueWidth });
      rowY += Math.max(25, valueHeight + 16);
    }
    rule(doc, MARGIN, rowY, w);
    return rowY;
  }

  const layout = rows('Ukuran dan bahan', 141, [
    ['Ukuran buku', `${input.sizeCode} / ${dimensions(input.bookWidthMm, input.bookHeightMm)}`],
    ['Isi buku', `${input.pages} halaman / ${input.pages / 2} lembar`],
    ['Punggung', `${mm(spine.spineWidthMm)} mm`],
    ['Bentangan luar', dimensions(spine.totalSheetWidthMm, spine.totalSheetHeightMm)],
    ['Lipatan dan bleed', `${spine.turnInMm} mm lipatan + ${spine.bleedMm} mm bleed di tiap tepi luar`],
    ['Papan hardcover', `Greyboard ${board.toFixed(1)} mm per sisi (${input.boardCode})`],
    ['Kertas dan tata letak', `${label(input.paperCode)} · ${label(input.layout, 'Polos')}`],
    ['Endsheet', label(input.endpaperCode, 'Polos')],
  ]);
  const finishing = rows('Finishing dan aksesori', layout + 18, [
    ['Sampul dan sudut', `${label(input.coverFinish)} · warna ${input.coverColor.toUpperCase()} · sudut ${label(input.cornerShape, 'Siku').toLowerCase()}`],
    ['Sisi blok isi', label(input.edgeFinish, 'Polos')],
    ['Headband', label(input.headbandCode, 'Tanpa headband')],
    ['Pita penanda', ribbonLabel(input)],
    ['Dust Jacket', input.hasDustJacket ? 'Dengan jaket buku' : 'Tanpa jaket buku'],
    ['Efek pada desain', (['front', 'back', 'spine'] as const).flatMap(panel => {
      const effects = art[panel] ? input.panelFinishes?.[panel] : undefined;
      return effects?.length ? [`${PANEL_NAMES[panel]} – ${effects.map(effect => label(effect)).join(', ')}`] : [];
    }).join('  /  ') || 'Tanpa efek khusus'],
  ]);
  const noteY = finishing + 22;
  doc.font('Helvetica-Bold').fontSize(11).fillColor(INK).text('Sebelum naik cetak', MARGIN, noteY, { width: w });
  doc.font('Helvetica').fontSize(10).fillColor(MUTED)
    .text('Cocokkan sampel warna, tebal papan, dan posisi lipatan dengan penjilid. Gunakan file beresolusi cetak dan pisahkan pelat efek bila ada foil, emboss, deboss, atau spot UV.',
      MARGIN, noteY + 19, { width: w, lineGap: 3 });
}

export async function generateCustomerProofPdf(input: CustomerProofInput): Promise<Buffer> {
  const paperCaliper = input.paperCaliperMm ?? PAPER_CALIPER_MAP[input.paperCode] ?? 0.105;
  const board = input.boardThicknessMm ?? BOARD_THICKNESS_MAP[input.boardCode] ?? 2;
  const endsheet = ENDPAPER_THICKNESS_MAP[input.endpaperCode ?? 'ENDPLAIN'] ?? 0.14;
  const spine = calculateSpine({
    pages: input.pages, paperCaliperMm: paperCaliper, boardThicknessMm: board,
    endpaperThicknessMm: endsheet, hingeAllowanceMm: 2,
  }, { widthMm: input.bookWidthMm, heightMm: input.bookHeightMm });

  const [front, back, spineArtwork] = await Promise.all([
    prepareArtwork(input.coverTextureUrl, 'front'),
    prepareArtwork(input.backTextureUrl, 'back'),
    prepareArtwork(input.spineTextureUrl, 'spine'),
  ]);
  const art = { front, back, spine: spineArtwork };
  const mockup = await renderBookPng(buildBookSvg({
    bookWidthMm: input.bookWidthMm, bookHeightMm: input.bookHeightMm, spineMm: spine.spineWidthMm,
    coverColor: input.coverColor, coverTextureUrl: front && `data:image/png;base64,${front.toString('base64')}`,
    headbandColor: HEADBANDS[input.headbandCode ?? ''],
    ribbonColor: RIBBONS[input.ribbonCodes?.[0] ?? ''],
    edgeFinish: input.edgeFinish ?? 'plain',
    boardThicknessMm: board,
    showBrandLabel: false,
  }), 720).catch(() => undefined);

  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      autoFirstPage: false,
      margin: 0,
      info: { Title: `Booxury Proof — ${input.sizeCode} ${input.pages} halaman`, Author: 'Booxury' },
    });
    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('error', reject);
    doc.on('end', () => resolve(Buffer.concat(chunks)));

    doc.addPage({ size: 'A4', margin: 0 });
    frontPage(doc, input, art);
    doc.addPage({ size: 'A4', layout: 'landscape', margin: 0 });
    spreadPage(doc, input, spine, art);
    doc.addPage({ size: 'A4', margin: 0 });
    interiorPage(doc, input, paperCaliper, endsheet);
    doc.addPage({ size: 'A4', margin: 0 });
    visualPage(doc, input, spine, mockup);
    doc.addPage({ size: 'A4', margin: 0 });
    specificationPage(doc, input, spine, board, art);
    doc.end();
  });
}
