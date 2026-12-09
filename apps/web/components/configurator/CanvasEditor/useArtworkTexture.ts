import { useEffect, useState } from 'react';
import { MAX_PROOF_ARTWORK_LENGTH, type DesignPayload, type KonvaLayer } from '@booxury/design-types';
import { CANVAS_PX, spineCanvasWidth } from '../../../lib/coverLayout';
import { applyImageEffect, applyTextEffect } from './artworkEffects';

/**
 * Daftar font Google Fonts yang tersedia di editor.
 * Font di-load dinamis ke browser saat CanvasEditor mount — tidak perlu install library.
 * Tambah nama font di sini, lalu pastikan ada di GOOGLE_FONTS_URL di bawah.
 */
export const FONT_LIST = [
  // Serif — klasik & elegan (cocok untuk sampul buku sastra, fiksi, akademik)
  'Playfair Display',
  'Cormorant Garamond',
  'EB Garamond',
  'Libre Baskerville',
  'Merriweather',
  'Lora',
  'Crimson Text',
  'Libre Caslon Text',
  // Sans-serif — modern & bersih
  'Montserrat',
  'Inter',
  'Poppins',
  'Nunito',
  'Raleway',
  'Open Sans',
  'Roboto',
  'Josefin Sans',
  'Oswald',
  // Display & dekoratif
  'Bebas Neue',
  'Abril Fatface',
  'Dancing Script',
  'Pacifico',
  'Cinzel',
];

/** URL Google Fonts untuk semua font di FONT_LIST (digunakan di useEffect mount). */
const GOOGLE_FONTS_URL =
  'https://fonts.googleapis.com/css2?family=' +
  [
    'Playfair+Display:ital,wght@0,400;0,700;1,400',
    'Cormorant+Garamond:ital,wght@0,400;0,600;1,400',
    'EB+Garamond:ital,wght@0,400;0,700;1,400',
    'Libre+Baskerville:ital,wght@0,400;0,700;1,400',
    'Merriweather:ital,wght@0,400;0,700;1,400',
    'Lora:ital,wght@0,400;0,700;1,400',
    'Crimson+Text:ital,wght@0,400;0,600;1,400',
    'Libre+Caslon+Text:ital,wght@0,400;0,700;1,400',
    'Montserrat:wght@400;600;700',
    'Inter:wght@400;600;700',
    'Poppins:ital,wght@0,400;0,600;1,400',
    'Nunito:wght@400;600;700',
    'Raleway:ital,wght@0,400;0,700;1,400',
    'Open+Sans:ital,wght@0,400;0,700;1,400',
    'Roboto:ital,wght@0,400;0,700;1,400',
    'Josefin+Sans:ital,wght@0,400;0,700;1,400',
    'Oswald:wght@400;600;700',
    'Bebas+Neue',
    'Abril+Fatface',
    'Dancing+Script:wght@400;700',
    'Pacifico',
    'Cinzel:wght@400;700',
  ].join('&family=') +
  '&display=swap';

let fontStylesheet: Promise<void> | undefined;

export function loadArtworkFonts() {
  fontStylesheet ??= new Promise<void>(resolve => {
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = GOOGLE_FONTS_URL;
    const timeout = window.setTimeout(resolve, 2500);
    const done = () => {
      window.clearTimeout(timeout);
      resolve();
    };
    link.onload = done;
    link.onerror = done;
    document.head.appendChild(link);
  });
  return fontStylesheet;
}

async function renderArtwork(
  layers: KonvaLayer[], width: number, height: number, forProof = false,
): Promise<string | undefined> {
  if (!layers.length) return undefined;
  const { default: Konva } = await import('konva');
  const families = [...new Set(layers.filter(layer => layer.type === 'text').map(layer =>
    layer.fontFamily ?? 'Playfair Display',
  ))];
  if (families.some(family => FONT_LIST.includes(family))) await loadArtworkFonts();
  await Promise.all(families.map(family => document.fonts.load(`24px "${family}"`).catch(() => [])));
  const nodes = await Promise.all(layers.map(async (layer) => {
    const { x, y, rotation } = layer;
    if (layer.type === 'text') {
      const text = new Konva.Text({
        x, y, rotation,
        text: layer.text ?? 'Teks',
        fontSize: layer.fontSize ?? 24,
        fontFamily: layer.fontFamily ?? 'Playfair Display',
        fill: layer.fill ?? '#1a1a2e',
      });
      applyTextEffect(text, layer.finishEffect);
      return text;
    }
    if (layer.type !== 'image' || !layer.src) return null;

    const image = new window.Image();
    image.crossOrigin = 'anonymous';
    image.src = layer.src;
    try {
      await image.decode();
    } catch {
      if (forProof) throw new Error('Gambar desain gagal dimuat. Buka editor dan periksa gambar yang digunakan.');
      return null;
    }
    const crop = layer.crop;
    const node = new Konva.Image({
      x, y, rotation, image, width: layer.width, height: layer.height,
      crop: crop && { x: crop.x, y: crop.y, width: crop.width, height: crop.height },
    });
    applyImageEffect(node, layer.finishEffect);
    return node;
  }));

  const artwork = new Konva.Group();
  try {
    nodes.forEach((node) => { if (node) artwork.add(node); });
    const bounds = { x: 0, y: 0, width, height };
    // Export the panel at trim size without the editor's guides or bleed.
    const full = artwork.toDataURL({ ...bounds, pixelRatio: 2 });
    if (!forProof || full.length <= MAX_PROOF_ARTWORK_LENGTH) return full;
    const compact = artwork.toDataURL({ ...bounds, pixelRatio: 1 });
    if (compact.length > MAX_PROOF_ARTWORK_LENGTH) throw new Error('Gambar panel terlalu besar untuk ekspor PDF.');
    return compact;
  } finally {
    artwork.destroy();
  }
}

export function useArtworkTexture(layers: KonvaLayer[], width: number, height: number) {
  const [texture, setTexture] = useState<{ width: number; height: number; url: string }>();

  useEffect(() => {
    if (!layers.length) return;
    let active = true;
    renderArtwork(layers, width, height)
      .then((url) => { if (active && url) setTexture({ width, height, url }); })
      .catch((error) => { if (active) console.warn('Could not render preview artwork:', error); });

    return () => { active = false; };
  }, [layers, width, height]);

  return layers.length && texture?.width === width && texture.height === height ? texture.url : undefined;
}

export function useCoverTextures(payload: DesignPayload, size: string, spineMm: number) {
  const { width, height } = CANVAS_PX[size] ?? CANVAS_PX.A5;
  const front = useArtworkTexture(payload.front, width, height);
  const back = useArtworkTexture(payload.back, width, height);
  const spine = useArtworkTexture(payload.spine, spineCanvasWidth(spineMm, size), height);
  return { front, back, spine };
}

export async function renderProofArtworks(payload: DesignPayload, size: string, spineMm: number) {
  const { width, height } = CANVAS_PX[size] ?? CANVAS_PX.A5;
  const [artworkFront, artworkBack, artworkSpine] = await Promise.all([
    renderArtwork(payload.front, width, height, true),
    renderArtwork(payload.back, width, height, true),
    renderArtwork(payload.spine, spineCanvasWidth(spineMm, size), height, true),
  ]);
  const panelFinishes = Object.fromEntries((['front', 'back', 'spine'] as const).map(panel => [
    panel,
    [...new Set(payload[panel].map(layer => layer.finishEffect).filter(effect => effect && effect !== 'none'))],
  ]));
  return { artworkFront, artworkBack, artworkSpine, panelFinishes };
}
