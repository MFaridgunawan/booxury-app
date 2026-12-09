import { describe, it, expect } from 'vitest';
import { generateCustomerProofPdf } from '../src/customer-proof';
import * as fs from 'fs';
import sharp from 'sharp';
import { spawnSync } from 'child_process';

function countPdfPages(buf: Buffer): number {
  return (buf.toString('latin1').match(/\/Type\s*\/Page(?!s)/g) ?? []).length;
}
function extractPdfText(buf: Buffer): string {
  fs.writeFileSync('/tmp/boox-cproof-test.pdf', buf);
  return spawnSync('pdftotext', ['-layout', '/tmp/boox-cproof-test.pdf', '-'], { encoding: 'utf8' }).stdout ?? '';
}

const a5 = { sizeCode:'A5',bookWidthMm:148,bookHeightMm:210,pages:100,paperCode:'BOOK72',boardCode:'BOARD20',coverFinish:'doff',coverColor:'#1d3557',paperCaliperMm:0.095,boardThicknessMm:2.0,spineText:'BOOXURY',layout:'plain' as const };

describe('Customer Proof PDF — 5-page blueprint estetik', () => {
  it('valid PDF, 5 halaman', async () => {
    const buf = await generateCustomerProofPdf(a5);
    expect(buf.subarray(0,5).toString('ascii')).toBe('%PDF-');
    expect(countPdfPages(buf)).toBe(5);
  });

  it('BOOXURY branding muncul', async () => {
    expect(extractPdfText(await generateCustomerProofPdf(a5))).toMatch(/BOOXURY/);
  });

  it('footer muncul minimal 3 halaman', async () => {
    expect((extractPdfText(await generateCustomerProofPdf(a5)).match(/Preview desain/g)??[]).length).toBeGreaterThanOrEqual(3);
  });

  it('menampilkan ketiga panel serta ukuran bentangan termasuk lipatan dan bleed', async () => {
    const result = await generateCustomerProofPdf({ ...a5, paperCaliperMm: undefined });
    const t = extractPdfText(result);
    expect(t).toMatch(/BELAKANG/); expect(t).toMatch(/PUNGGUNG/); expect(t).toMatch(/DEPAN/);
    expect(t).toMatch(/342\.78 × 246 mm/); expect(t).toMatch(/15 mm/); expect(t).toMatch(/3 mm/);
  });

  it('page 3 interior: Isi Buku, Kertas Isi, Endsheet', async () => {
    const t = extractPdfText(await generateCustomerProofPdf(a5));
    expect(t).toMatch(/Isi Buku/); expect(t).toMatch(/100 halaman \/ 50 lembar/);
    expect(t).toMatch(/Bookpaper 72 gsm/); expect(t).toMatch(/Endsheet/);
  });

  it('page 4/5 spec: Spesifikasi Lengkap, greyboard, endsheet, headband, ribbon, dust jacket', async () => {
    const buf = await generateCustomerProofPdf({...a5,endpaperCode:'ENDPAT',cornerShape:'round',
      edgeFinish:'gilded_gold',hasDustJacket:true,headbandCode:'hb_emas',ribbonCodes:['rb_merah']});
    const t = extractPdfText(buf);
    expect(t).toMatch(/Spesifikasi/);
    expect(t).toMatch(/Greyboard/); expect(t).toMatch(/2\.0 mm/);
    expect(t).toMatch(/Endsheet/); expect(t).toMatch(/Bermotif/);
    expect(t).toMatch(/Headband/); expect(t).toMatch(/Emas/);
    expect(t).toMatch(/Pita/); expect(t).toMatch(/Merah/);
    expect(t).toMatch(/Dust Jacket/); expect(t).toMatch(/Gilded Emas/);
  });

  it('page 4 mencantumkan tampak buku dan komponen finishing', async () => {
    const buf = await generateCustomerProofPdf({...a5,endpaperCode:'ENDPAT',headbandCode:'hb_emas',ribbonCodes:['rb_merah'],edgeFinish:'gilded_gold'});
    const t = extractPdfText(buf);
    expect(t).toMatch(/Tampak Buku/);
    expect(t).toMatch(/Cover Depan/i); expect(t).toMatch(/Spine \/ Punggung/i);
    expect(t).toMatch(/Headband/); expect(t).toMatch(/PITA \/ RIBBON/i);
    expect(t).toMatch(/Greyboard/); expect(t).toMatch(/Endsheet/);
    expect(t).toMatch(/Blok Isi/i); expect(t).toMatch(/Edge/i);
  });

  it('includes front, back and spine artwork in the right order', async () => {
    const art = async (background: string) => {
      const png = await sharp({ create: { width: 10, height: 10, channels: 3, background } }).png().toBuffer();
      return `data:image/png;base64,${png.toString('base64')}`;
    };
    const pdf = await generateCustomerProofPdf({
      ...a5, coverTextureUrl: await art('#ff0000'), backTextureUrl: await art('#0000ff'),
      spineTextureUrl: await art('#00ff00'), panelFinishes: { spine: ['gold_foil'] },
    });
    const file = '/tmp/boox-cproof-artwork.pdf';
    fs.writeFileSync(file, pdf);
    const render = spawnSync('pdftoppm', ['-f', '2', '-l', '2', '-r', '72', '-png', file], {
      maxBuffer: 5_000_000,
    });
    expect(render.status).toBe(0);
    const { data, info } = await sharp(render.stdout).raw().toBuffer({ resolveWithObject: true });
    const colorAt = (x: number, y: number) => [...data.subarray(
      (y * info.width + x) * info.channels, (y * info.width + x) * info.channels + 3,
    )];
    expect(colorAt(310, 280)).toEqual([0, 0, 255]);
    expect(colorAt(420, 280)).toEqual([0, 255, 0]);
    expect(colorAt(530, 280)).toEqual([255, 0, 0]);
    expect(extractPdfText(pdf)).toMatch(/Punggung.*Foil emas/);
  });

  it('reports an unreadable panel rather than exporting an empty replacement', async () => {
    await expect(generateCustomerProofPdf({ ...a5, backTextureUrl: 'data:image/png;base64,YQ==' }))
      .rejects.toThrow('Gambar sampul belakang tidak dapat dibaca');
  });

  it('B5 & A6 work', async () => {
    const b5 = await generateCustomerProofPdf({...a5,sizeCode:'B5',bookWidthMm:176,bookHeightMm:250,pages:200,boardCode:'BOARD25'});
    expect(countPdfPages(b5)).toBe(5); expect(extractPdfText(b5)).toMatch(/176 × 250/);
    const a6 = await generateCustomerProofPdf({...a5,sizeCode:'A6',bookWidthMm:105,bookHeightMm:148,pages:80,boardCode:'BOARD14'});
    expect(countPdfPages(a6)).toBe(5); expect(extractPdfText(a6)).toMatch(/105 × 148/);
  });

  it('pdfinfo: 5 halaman, title benar', async () => {
    const buf = await generateCustomerProofPdf(a5);
    fs.writeFileSync('/tmp/boox-cproof-test.pdf', buf);
    const r = spawnSync('pdfinfo', ['/tmp/boox-cproof-test.pdf'], { encoding: 'utf8' });
    expect(r.status).toBe(0); expect(r.stdout).toMatch(/Pages:\s+5/); expect(r.stdout).toMatch(/Title:.*A5/);
  });

  it('pdftoppm renders 5 pages', async () => {
    const buf = await generateCustomerProofPdf(a5);
    fs.writeFileSync('/tmp/boox-cproof-test.pdf', buf);
    const r = spawnSync('pdftoppm', ['-r','50','-png','/tmp/boox-cproof-test.pdf','/tmp/boox-cproof-p'], { encoding: 'utf8' });
    expect(r.status).toBe(0);
    ['1','2','3','4','5'].forEach(n => expect(fs.existsSync(`/tmp/boox-cproof-p-${n}.png`)).toBe(true));
  });
});