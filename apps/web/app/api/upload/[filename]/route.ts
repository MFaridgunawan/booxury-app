import { readFile } from 'node:fs/promises';
import path from 'node:path';

const imageTypes: Record<string, string> = {
  apng: 'image/apng',
  avif: 'image/avif',
  bmp: 'image/bmp',
  gif: 'image/gif',
  heic: 'image/heic',
  heif: 'image/heif',
  ico: 'image/x-icon',
  jpeg: 'image/jpeg',
  jpg: 'image/jpeg',
  jxl: 'image/jxl',
  png: 'image/png',
  svg: 'image/svg+xml',
  tif: 'image/tiff',
  tiff: 'image/tiff',
  webp: 'image/webp',
};

export async function GET(_request: Request, { params }: { params: Promise<{ filename: string }> }) {
  const { filename } = await params;
  const extension = /^[a-f0-9-]{36}\.([a-z0-9]+)$/i.exec(filename)?.[1].toLowerCase();
  if (!extension) return new Response(null, { status: 404 });
  const contentType = Object.hasOwn(imageTypes, extension) ? imageTypes[extension] : 'application/octet-stream';

  try {
    const image = await readFile(path.join(process.cwd(), 'public', 'uploads', filename));
    return new Response(new Uint8Array(image), {
      headers: {
        'Content-Type': contentType,
        'Content-Security-Policy': "default-src 'none'; sandbox",
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return new Response(null, { status: 404 });
    throw error;
  }
}
