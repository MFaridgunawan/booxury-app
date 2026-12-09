import sharp from 'sharp';

export interface BookVisualInput {
  bookWidthMm: number;
  bookHeightMm: number;
  spineMm: number;
  coverColor: string;
  coverTextureUrl?: string;
  spineText?: string;
  showBrandLabel?: boolean;
  edgeFinish?: string;
  headbandColor?: string;
  ribbonColor?: string;
  boardThicknessMm?: number;
}

type P3 = { x: number; y: number; z: number };
type Pt = [number, number];

function shade(hex: string, amt: number): string {
  const h = hex.replace('#', '');
  const n = parseInt(h.length === 3 ? h.split('').map(c => c + c).join('') : h, 16);
  let r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  r = Math.max(0, Math.min(255, Math.round(r + amt)));
  g = Math.max(0, Math.min(255, Math.round(g + amt)));
  b = Math.max(0, Math.min(255, Math.round(b + amt)));
  return '#' + ((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1);
}

const pth = (pts: Pt[]): string =>
  'M' + pts.map(p => p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join(' L ') + ' Z';

/** Build a genuine 3/4 isometric standing book as SVG. */
export function buildBookSvg(inp: BookVisualInput): string {
  const cc = inp.coverColor || '#1a1a1a';
  const hb = inp.headbandColor || '';
  const rb = inp.ribbonColor || '';
  const pg = '#f4ecd8';
  const eg = inp.edgeFinish === 'plain' ? '#efe6d3' : '#d4bf6a';

  const yaw = -0.45, pitch = 0.28, cx = 0, cy = 0, scale = 2.2;

  const rot = (p: P3): P3 => {
    const cyy = Math.cos(yaw), sy = Math.sin(yaw);
    let q = { x: p.x * cyy + p.z * sy, y: p.y, z: -p.x * sy + p.z * cyy };
    const cxx = Math.cos(pitch), sx = Math.sin(pitch);
    q = { x: q.x, y: q.y * cxx - q.z * sx, z: q.y * sx + q.z * cxx };
    return q;
  };
  const P = (p: P3): Pt => {
    const r = rot(p);
    return [cx + r.x * scale, cy - r.y * scale];
  };

  const boardT = inp.boardThicknessMm ?? 2;
  const BW = inp.bookWidthMm, BH = inp.bookHeightMm;
  const H = BH - 4, W = BW - 3, D = Math.max(2, inp.spineMm - 2 * boardT);

  // box corners centered passed via zc
  const B = (w: number, h: number, d: number, zc: number): P3[] => [
    { x: -w / 2, y: h / 2, z: -d / 2 + zc }, { x: w / 2, y: h / 2, z: -d / 2 + zc },
    { x: w / 2, y: -h / 2, z: -d / 2 + zc }, { x: -w / 2, y: -h / 2, z: -d / 2 + zc },
    { x: -w / 2, y: h / 2, z: d / 2 + zc }, { x: w / 2, y: h / 2, z: d / 2 + zc },
    { x: w / 2, y: -h / 2, z: d / 2 + zc }, { x: -w / 2, y: -h / 2, z: d / 2 + zc },
  ];
  const F = (c: P3[], idx: number[]): Pt[] => idx.map(i => P(c[i]));
  const line = (a: Pt, b: Pt, stroke: string, w: number): string =>
    '<line x1="' + a[0].toFixed(1) + '" y1="' + a[1].toFixed(1) + '" x2="' + b[0].toFixed(1) +
    '" y2="' + b[1].toFixed(1) + '" stroke="' + stroke + '" stroke-width="' + w + '"/>';

  const S: string[] = [];

  function pushBox(c: P3[], fill: string, paper: boolean, edge: boolean): { front: Pt[]; right: Pt[]; top: Pt[] } {
    const top = F(c, [0, 1, 5, 4]);
    const right = F(c, [1, 2, 6, 5]);
    const front = F(c, [4, 5, 6, 7]);
    // top
    if (paper) {
      S.push('<path d="' + pth(top) + '" fill="' + shade(pg, 40) + '"/>');
      for (let i = 1; i <= 22; i++) {
        const t = i / 23;
        S.push(line([top[0][0] + (top[1][0] - top[0][0]) * t, top[0][1] + (top[1][1] - top[0][1]) * t],
                    [top[3][0] + (top[2][0] - top[3][0]) * t, top[3][1] + (top[2][1] - top[3][1]) * t], '#cfc3a0', 0.6));
      }
    } else {
      S.push('<path d="' + pth(top) + '" fill="' + shade(fill, 46) + '"/>');
    }
    // right (page edge or spine)
    if (edge) {
      S.push('<path d="' + pth(right) + '" fill="' + shade(eg, 14) + '"/>');
      for (let i = 1; i <= 22; i++) {
        const t = i / 23;
        S.push(line([right[0][0] + (right[1][0] - right[0][0]) * t, right[0][1] + (right[1][1] - right[0][1]) * t],
                    [right[3][0] + (right[2][0] - right[3][0]) * t, right[3][1] + (right[2][1] - right[3][1]) * t], '#e6dec8', 0.5));
      }
    } else {
      S.push('<path d="' + pth(right) + '" fill="' + shade(fill, -24) + '"/>');
    }
    S.push('<path d="' + pth(front) + '" fill="' + fill + '"/>');
    return { front, right, top };
  }

  const back = B(BW, BH, boardT, -D / 2 - boardT / 2);
  const front = B(BW, BH, boardT, D / 2 + boardT / 2);
  const corners = [...back, ...front].map(P);
  const bottom = Math.max(...corners.map(([, y]) => y));
  const shadowRadius = BW * scale * 0.42;
  S.push(`<ellipse cx="0" cy="${bottom + 14}" rx="${shadowRadius}" ry="9" fill="#000" opacity="0.12"/>`);
  pushBox(back, shade(cc, -12), false, false);
  pushBox(B(W, H, D, 0), pg, true, true);

  if (rb) {
    const [x, y] = P({ x: W * 0.12, y: -H / 2, z: 0 });
    S.push(`<path d="M ${x - 3} ${y} l 7 0 4 23 -5 -3 -4 4 Z" fill="${rb}"/>`);
  }
  if (hb) {
    const [x, y] = P({ x: -W / 2, y: H / 2, z: 0 });
    S.push(`<path d="M ${x - 3} ${y + 2} l 10 0" stroke="${hb}" stroke-width="3"/>`);
  }

  const cover = pushBox(front, cc, false, false);
  const [topLeft, topRight, , bottomLeft] = cover.front;

  // Project the entire rectangle onto the cover face in the same orientation as the spread.
  if (inp.coverTextureUrl) {
    const matrix = [
      topRight[0] - topLeft[0], topRight[1] - topLeft[1],
      bottomLeft[0] - topLeft[0], bottomLeft[1] - topLeft[1], ...topLeft,
    ].map(n => n.toFixed(2)).join(' ');
    S.push(`<image width="1" height="1" href="${inp.coverTextureUrl}" transform="matrix(${matrix})" preserveAspectRatio="none"/>`);
  } else if (inp.showBrandLabel !== false) {
    const x = (topLeft[0] + topRight[0]) / 2;
    const y = (topLeft[1] + bottomLeft[1]) / 2;
    S.push(`<text x="${x}" y="${y}" fill="#ece6d4" font-family="Georgia, serif" font-size="16" text-anchor="middle">BOOXURY</text>`);
  }
  S.push(`<path d="${pth(cover.front)}" fill="url(#sheen)"/>`);

  // defs: sheen + subtle floor
  S.unshift('<defs><linearGradient id="sheen" x1="0" y1="0" x2="0" y2="1">' +
    '<stop offset="0%" stop-color="white" stop-opacity="0.22"/>' +
    '<stop offset="15%" stop-color="white" stop-opacity="0.05"/>' +
    '<stop offset="100%" stop-color="black" stop-opacity="0.08"/></linearGradient></defs>');

  // Pad all physical book corners and the hanging bookmark, across A6–B5.
  const vx = Math.floor(Math.min(-shadowRadius, ...corners.map(([x]) => x)) - 25);
  const vy = Math.floor(Math.min(...corners.map(([, y]) => y)) - 22);
  const vw = Math.ceil(Math.max(shadowRadius, ...corners.map(([x]) => x)) + 25 - vx);
  const vh = Math.ceil(bottom + 44 - vy);
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="' + vw + '" height="' + vh + '" viewBox="' + vx + ' ' + vy + ' ' + vw + ' ' + vh + '">' +
    S.join('') + '</svg>';
  return svg;
}

export async function renderBookPng(svg: string, width: number): Promise<Buffer> {
  // bound BOTH dimensions to avoid sharp oversizing; keep aspect
  return sharp(Buffer.from(svg)).resize({ width, height: Math.round(width * 1.1), fit: 'inside' }).png().toBuffer();
}