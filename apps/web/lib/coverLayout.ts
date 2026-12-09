/**
 * Cover Layout — geometri smart guides untuk Cover Customization Editor.
 *
 * Modul ini murni fungsi/tipe, tidak bergantung React atau Konva, supaya bisa dipakai
 * ulang oleh editor 2D, preview 3D, maupun backend (mis. validasi posisi elemen saat
 * generate proof PDF) tanpa duplikasi rumus.
 *
 * ATURAN ARSITEKTUR (lihat spesifikasi):
 * - PHYSICAL DATA (trim, bleed, safe area, spine, hinge, binding) dan EDITOR DATA
 *   (guide visibility, snap config, custom guides) dipisah, tidak dicampur.
 * - Geometri turunan (center, thirds, quarters, posisi panel, rect trim/safe-area)
 *   TIDAK PERNAH disimpan permanen — selalu dihitung ulang dari physical dimensions.
 * - Spine width selalu datang dari perhitungan dinamis (mis. @booxury/spine-calc),
 *   tidak pernah diasumsikan dari ukuran buku saja.
 */

export type BookSizeCode = 'A5' | 'B5' | 'A6';
export type Orientation = 'portrait' | 'landscape';
export type Binding = 'softcover' | 'hardcover';
export type PanelId = 'back' | 'spine' | 'front';

export interface Rect {
  xMm: number;
  yMm: number;
  widthMm: number;
  heightMm: number;
}

export interface Panel extends Rect {
  id: PanelId;
}

export interface BleedMm {
  topMm: number;
  rightMm: number;
  bottomMm: number;
  leftMm: number;
}

/** Data fisik/produksi. Mengubah salah satu field ini valid mengubah seluruh layout turunan. */
export interface PhysicalCoverConfig {
  size: BookSizeCode;
  orientation: Orientation;
  binding: Binding;
  trim: { widthMm: number; heightMm: number };
  bleed: BleedMm;
  safeAreaMm: number;
  overhangMm: number;
  /** 0 untuk softcover — hinge adalah elemen fisik khas hardcover. */
  hingeWidthMm: number;
  /** WAJIB dari perhitungan dinamis (page count, paper, board, binding), bukan konstanta ukuran. */
  spineWidthMm: number;
}

export interface CoverLayout {
  document: { size: BookSizeCode; orientation: Orientation; binding: Binding };
  physical: Omit<PhysicalCoverConfig, 'size' | 'orientation' | 'binding'>;
  panels: { back: Panel; spine: Panel; front: Panel };
  /** Bounding box seluruh spread (back + spine + front). Berbeda dari center panel manapun. */
  spread: Rect;
}

export interface GuideVisibility {
  trim: boolean;
  bleed: boolean;
  safeArea: boolean;
  center: boolean;
  thirds: boolean;
  quarters: boolean;
  spine: boolean;
  hinge: boolean;
}

export interface CustomGuide {
  id: string;
  orientation: 'horizontal' | 'vertical';
  positionMm: number;
  locked: boolean;
  visible: boolean;
  snap: boolean;
}

export interface SnapConfig {
  enabled: boolean;
  toGuides: boolean;
  toObjects: boolean;
  toCenters: boolean;
  toEdges: boolean;
  thresholdMm: number;
}

export type Anchor =
  | 'top-left'
  | 'top-center'
  | 'top-right'
  | 'center-left'
  | 'center'
  | 'center-right'
  | 'bottom-left'
  | 'bottom-center'
  | 'bottom-right';

/** Preset ukuran trim per format. Nilai lain (bleed/safe-area/overhang/hinge) adalah baseline
 *  produksi default — spine TIDAK ada di sini karena wajib dihitung dinamis. */
export const COVER_PRESETS: Record<
  BookSizeCode,
  { widthMm: number; heightMm: number; bleedMm: number; safeAreaMm: number; overhangMm: number; hingeWidthMm: number }
> = {
  A5: { widthMm: 148, heightMm: 210, bleedMm: 3, safeAreaMm: 10, overhangMm: 3, hingeWidthMm: 8 },
  B5: { widthMm: 176, heightMm: 250, bleedMm: 3, safeAreaMm: 10, overhangMm: 3, hingeWidthMm: 8 },
  A6: { widthMm: 105, heightMm: 148, bleedMm: 3, safeAreaMm: 10, overhangMm: 3, hingeWidthMm: 8 },
};

export const DEFAULT_GUIDE_VISIBILITY: GuideVisibility = {
  trim: true,
  bleed: false,
  safeArea: true,
  center: true,
  thirds: false,
  quarters: false,
  spine: true,
  hinge: true,
};

export const DEFAULT_SNAP_CONFIG: SnapConfig = {
  enabled: true,
  toGuides: true,
  toObjects: true,
  toCenters: true,
  toEdges: true,
  thresholdMm: 2,
};

/** Gabungkan preset ukuran + spine width dinamis menjadi satu physical config yang konsisten. */
export function buildPhysicalCoverConfig(input: {
  size: BookSizeCode;
  orientation?: Orientation;
  binding: Binding;
  spineWidthMm: number;
}): PhysicalCoverConfig {
  const preset = COVER_PRESETS[input.size];
  const orientation = input.orientation ?? 'portrait';
  const trimWidth = orientation === 'portrait' ? preset.widthMm : preset.heightMm;
  const trimHeight = orientation === 'portrait' ? preset.heightMm : preset.widthMm;

  return {
    size: input.size,
    orientation,
    binding: input.binding,
    trim: { widthMm: trimWidth, heightMm: trimHeight },
    bleed: { topMm: preset.bleedMm, rightMm: preset.bleedMm, bottomMm: preset.bleedMm, leftMm: preset.bleedMm },
    safeAreaMm: preset.safeAreaMm,
    overhangMm: preset.overhangMm,
    hingeWidthMm: input.binding === 'hardcover' ? preset.hingeWidthMm : 0,
    spineWidthMm: input.spineWidthMm,
  };
}

/**
 * Susun panel back/spine/front dari physical config. Tidak ada posisi yang di-hardcode:
 * semuanya kursor berjalan dari kiri ke kanan berdasarkan lebar tiap bagian.
 *
 * Hardcover: overhang + hinge digabung ke lebar panel back/front (mewakili papan cover
 * fisik tunggal), bukan panel terpisah. Softcover: back/spine/front bersebelahan langsung.
 */
export function buildCoverLayout(physical: PhysicalCoverConfig): CoverLayout {
  const { trim, bleed, spineWidthMm, binding, overhangMm, hingeWidthMm } = physical;
  const isHardcover = binding === 'hardcover';
  const sideBleed = bleed.leftMm;
  const panelHeight = trim.heightMm + bleed.topMm + bleed.bottomMm;
  const overhang = isHardcover ? overhangMm : 0;
  const hinge = isHardcover ? hingeWidthMm : 0;

  let cursorX = 0;
  const back: Panel = {
    id: 'back',
    xMm: cursorX,
    yMm: 0,
    widthMm: overhang + sideBleed + trim.widthMm + hinge,
    heightMm: panelHeight,
  };
  cursorX += back.widthMm;

  const spine: Panel = { id: 'spine', xMm: cursorX, yMm: 0, widthMm: spineWidthMm, heightMm: panelHeight };
  cursorX += spine.widthMm;

  const front: Panel = {
    id: 'front',
    xMm: cursorX,
    yMm: 0,
    widthMm: hinge + trim.widthMm + sideBleed + overhang,
    heightMm: panelHeight,
  };
  cursorX += front.widthMm;

  return {
    document: { size: physical.size, orientation: physical.orientation, binding: physical.binding },
    physical: { trim, bleed, safeAreaMm: physical.safeAreaMm, overhangMm, hingeWidthMm, spineWidthMm },
    panels: { back, spine, front },
    spread: { xMm: 0, yMm: 0, widthMm: cursorX, heightMm: panelHeight },
  };
}

/** Titik tengah SATU panel — bukan titik tengah keseluruhan spread. */
export function panelCenter(rect: Rect) {
  return { xMm: rect.xMm + rect.widthMm / 2, yMm: rect.yMm + rect.heightMm / 2 };
}

/** Titik tengah keseluruhan cover spread (back+spine+front). Sengaja dipisah dari
 *  panelCenter — jangan disamakan, karena umumnya jatuh di area spine, bukan front. */
export function spreadCenter(layout: CoverLayout) {
  return panelCenter(layout.spread);
}

/** Rect area trim (hasil potong akhir) suatu panel, dihitung mundur dari bleed. */
export function panelTrimRect(panel: Rect, physical: Pick<PhysicalCoverConfig, 'bleed'>): Rect {
  const { bleed } = physical;
  return {
    xMm: panel.xMm + bleed.leftMm,
    yMm: panel.yMm + bleed.topMm,
    widthMm: panel.widthMm - bleed.leftMm - bleed.rightMm,
    heightMm: panel.heightMm - bleed.topMm - bleed.bottomMm,
  };
}

/** Rect area aman (safe area) suatu panel — tempat elemen penting sebaiknya berada. */
export function panelSafeAreaRect(panel: Rect, physical: Pick<PhysicalCoverConfig, 'bleed' | 'safeAreaMm'>): Rect {
  const trimRect = panelTrimRect(panel, physical);
  const m = physical.safeAreaMm;
  return {
    xMm: trimRect.xMm + m,
    yMm: trimRect.yMm + m,
    widthMm: trimRect.widthMm - m * 2,
    heightMm: trimRect.heightMm - m * 2,
  };
}

/** Garis pandu komposisi rule-of-thirds untuk sebuah rect. Nilai turunan, jangan disimpan. */
export function thirds(rect: Rect) {
  return {
    x: [rect.xMm + rect.widthMm / 3, rect.xMm + (rect.widthMm * 2) / 3],
    y: [rect.yMm + rect.heightMm / 3, rect.yMm + (rect.heightMm * 2) / 3],
  };
}

/** Garis pandu komposisi quarters untuk sebuah rect. Nilai turunan, jangan disimpan. */
export function quarters(rect: Rect) {
  return {
    x: [rect.xMm + rect.widthMm / 4, rect.xMm + rect.widthMm / 2, rect.xMm + (rect.widthMm * 3) / 4],
    y: [rect.yMm + rect.heightMm / 4, rect.yMm + rect.heightMm / 2, rect.yMm + (rect.heightMm * 3) / 4],
  };
}

/** Cek apakah sebuah object (dalam mm) melewati batas safe area. Ini VISUAL WARNING saja —
 *  bukan hard constraint. Customer tetap bebas menempatkan elemen di luar safe area. */
export function isOutsideSafeArea(objectRect: Rect, safeArea: Rect): boolean {
  return (
    objectRect.xMm < safeArea.xMm ||
    objectRect.yMm < safeArea.yMm ||
    objectRect.xMm + objectRect.widthMm > safeArea.xMm + safeArea.widthMm ||
    objectRect.yMm + objectRect.heightMm > safeArea.yMm + safeArea.heightMm
  );
}

/** Offset (mm/px, satuan bebas asal konsisten) dari titik x,y ber-anchor tertentu ke pojok
 *  kiri-atas objek berukuran width x height. Dipakai untuk konversi anchor <-> top-left. */
export function anchorOffset(anchor: Anchor, width: number, height: number): { dx: number; dy: number } {
  const xMap: Record<string, number> = { left: 0, center: width / 2, right: width };
  const yMap: Record<string, number> = { top: 0, center: height / 2, bottom: height };
  const [vertical, horizontal] = anchor.split('-') as [string, string];
  return { dx: xMap[horizontal] ?? 0, dy: yMap[vertical] ?? 0 };
}

export const CANVAS_PX: Record<
  string,
  { width: number; height: number; mmWidth: number; mmHeight: number; label: string }
> = {
  A5: { width: 420, height: 596, mmWidth: 148, mmHeight: 210, label: 'A5 (148 × 210 mm)' },
  B5: { width: 500, height: 708, mmWidth: 176, mmHeight: 250, label: 'B5 (176 × 250 mm)' },
  A6: { width: 298, height: 420, mmWidth: 105, mmHeight: 148, label: 'A6 (105 × 148 mm)' },
};

export function spineCanvasWidth(spineWidthMm: number, size: string) {
  const { width, mmWidth } = CANVAS_PX[size] ?? CANVAS_PX.A5;
  return Math.max(20, Math.round(spineWidthMm * width / mmWidth));
}
