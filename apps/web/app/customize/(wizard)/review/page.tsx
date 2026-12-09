'use client';
import React, { Suspense, useEffect, useState, useCallback } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useSession } from 'next-auth/react';
import { CANVAS_PX } from '@/lib/coverLayout';
import { useConfiguratorStore } from '@/lib/stores/configurator';
import { renderProofArtworks, useArtworkTexture } from '@/components/configurator/CanvasEditor/useArtworkTexture';
import { useToastStore } from '@/components/ui/Toast';

const COVER_LABELS: Record<string, string> = {
  doff: 'Laminasi Doff', glossy: 'Laminasi Glossy',
  canvas: 'Kanvas / Linen', leatherette: 'Leatherette',
};
const CORNER_LABELS: Record<string, string> = {
  square: 'Square (Siku)', round: 'Round (Membulat)',
};
const EDGE_LABELS: Record<string, string> = {
  plain: 'Plain', gilded_gold: 'Gilded (Emas)', gilded_silver: 'Gilded (Perak)',
  sprayed_red: 'Sprayed (Merah)', sprayed_blue: 'Sprayed (Biru)', stenciled: 'Stenciled',
};
const PAPER_LABELS: Record<string, string> = {
  BOOK57: 'Bookpaper 57gsm', BOOK72: 'Bookpaper 72gsm', BOOK90: 'Bookpaper 90gsm',
  HVS70: 'HVS 70gsm', HVS80: 'HVS 80gsm', HVS100: 'HVS 100gsm',
  ART120: 'Art Paper 120gsm', ART150: 'Art Paper 150gsm',
  MATT120: 'Matt Paper 120gsm', MATT150: 'Matt Paper 150gsm',
};
const BOARD_LABELS: Record<string, string> = {
  BOARD14: 'Greyboard 1.4mm', BOARD18: 'Greyboard 1.8mm',
  BOARD20: 'Greyboard 2.0mm', BOARD25: 'Greyboard 2.5mm',
};

function ReviewContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { data: session, status } = useSession();
  const { base, finish, setPhase, addToCart, estimatedPrice, designId, spineWidthMm, designPayload } = useConfiguratorStore();

  const canvas = CANVAS_PX[base.size] ?? CANVAS_PX.A5;
  const coverTextureUrl = useArtworkTexture(designPayload.front, canvas.width, canvas.height);
  useEffect(() => { setPhase('review'); }, [setPhase]);

  const autoAddToCartParam = searchParams.get('autoAddToCart') === 'true';
  const [autoAddAttempted, setAutoAddAttempted] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [addingToCart, setAddingToCart] = useState(false);
  const [addedOk, setAddedOk] = useState(false);
  const [priceData, setPriceData] = useState<{
    total?: number;
    spine_width_mm?: number;
    breakdown?: Array<{ item: string; amount: number }>;
  } | null>(null);
  const [priceLoading, setPriceLoading] = useState(true);
  const [blueprintLoading, setBlueprintLoading] = useState(false);
  const [priceError, setPriceError] = useState<string | null>(null);

  const addToast = useToastStore(s => s.add);

  useEffect(() => {
    const controller = new AbortController();
    setPriceLoading(true);
    setPriceError(null);
    fetch('/api/price-quote', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        sizeCode: base.size,
        pages: base.pages,
        paperCode: base.paperCode,
        boardCode: base.boardCode,
        endpaperCode: base.endpaperCode,
        layout: base.layout,
        coverFinish: finish.coverFinish,
        cornerShape: finish.cornerShape,
        edgeFinish: finish.edgeFinish,
        hasDustJacket: finish.hasDustJacket,
        headbandCode: finish.headbandCode,
        ribbonCodes: finish.ribbonCodes,
        accessories: finish.accessories,
      }),
    })
      .then(r => r.json())
      .then(d => {
        if (d.error) setPriceError(d.error.message);
        else setPriceData(d);
      })
      .catch((err: unknown) => {
        if (err instanceof Error && err.name === 'AbortError') return;
        setPriceError('Tidak bisa mengambil harga');
      })
      .finally(() => setPriceLoading(false));
    return () => controller.abort();
  }, [base, finish]);

  const spineOk = priceData?.spine_width_mm != null && priceData.spine_width_mm > 0;
  const allPass = spineOk && confirmed && !priceError;

  const goBack = () => { setPhase('finish'); router.push('/customize/finish'); };

  // const performAddToCart = useCallback(async () => {
  //   setAddingToCart(true);
  //   try {
  //     let resolvedDesignId = designId;

  //     if (!resolvedDesignId) {
  //       const saveRes = await fetch('/api/designs', {
  //         method: 'POST',
  //         headers: { 'Content-Type': 'application/json' },
  //         body: JSON.stringify({
  //           name: `Design ${base.size} ${new Date().toLocaleDateString('id-ID')}`,
  //           baseConfig: base,
  //           designPayload,
  //           finishConfig: finish,
  //           thumbnail: coverTextureUrl?.startsWith('data:') ? coverTextureUrl : undefined,
  //         }),
  //       });

  //       if (!saveRes.ok) {
  //         const errorData = await saveRes.json().catch(() => ({ error: { message: 'Gagal menyimpan design.' } }));
  //         throw new Error((errorData as { error?: { message?: string } }).error?.message ?? 'Gagal menyimpan design.');
  //       }

  //       const saved = await saveRes.json() as { id: string };
  //       useConfiguratorStore.getState().setDesignId(saved.id);
  //       resolvedDesignId = saved.id;
  //     }

  //     // addToCart now throws on any failure (including 401)
  //     await addToCart({
  //       designId: resolvedDesignId ?? undefined,
  //       size: base.size,
  //       pages: base.pages,
  //       paperCode: base.paperCode,
  //       boardCode: base.boardCode,
  //       endpaperCode: base.endpaperCode,
  //       layout: base.layout,
  //       coverFinish: finish.coverFinish,
  //       coverColor: finish.coverColor,
  //       cornerShape: finish.cornerShape,
  //       edgeFinish: finish.edgeFinish,
  //       hasDustJacket: finish.hasDustJacket,
  //       headbandCode: finish.headbandCode,
  //       ribbonCodes: finish.ribbonCodes ?? [],
  //       price: priceData?.total ?? estimatedPrice ?? 0,
  //       spineWidthMm: priceData?.spine_width_mm ?? 12,
  //     });

  //     // Only redirect after addToCart (and syncCartFromServer) succeeds
  //     addToast('Item ditambahkan ke keranjang!', 'success');
  //     router.push('/checkout/cart');
  //   } catch (error) {
  //     addToast((error as Error).message || 'Gagal menambahkan ke keranjang.', 'error');
  //   } finally {
  //     setAddingToCart(false);
  //   }
  // }, [designId, base, designPayload, finish, coverTextureUrl, addToCart, priceData, estimatedPrice, router, addToast]);

  const performAddToCart = useCallback(async () => {
    // NextAuth harus authenticated
    // if (status !== 'authenticated' || !session) {
    //   addToast('Silakan masuk terlebih dahulu.', 'info');
    //   return;
    // }

    // // Fastify JWT harus tersedia
    // const fastifyToken =
    //   (session as typeof session & {
    //     user?: { token?: string };
    //     token?: string;
    //   })?.user?.token ??
    //   (session as typeof session & {
    //     token?: string;
    //   })?.token;

    // if (!fastifyToken) {
    //   addToast('Sesi autentikasi belum siap. Silakan coba lagi.', 'error');
    //   return;
    // }

    setAddingToCart(true);

    try {
      let resolvedDesignId = designId;

      if (!resolvedDesignId) {
        const saveRes = await fetch('/api/designs', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            // Authorization: `Bearer ${fastifyToken}`,
          },
          body: JSON.stringify({
            name: `Design ${base.size} ${new Date().toLocaleDateString('id-ID')}`,
            baseConfig: base,
            designPayload,
            finishConfig: finish,
            thumbnail: coverTextureUrl?.startsWith('data:')
              ? coverTextureUrl
              : undefined,
          }),
        });

        if (!saveRes.ok) {
          const errorData = await saveRes
            .json()
            .catch(() => ({
              error: { message: 'Gagal menyimpan design.' },
            }));

          throw new Error(
            (errorData as { error?: { message?: string } }).error?.message ??
              'Gagal menyimpan design.'
          );
        }

        const saved = await saveRes.json() as { id: string };

        useConfiguratorStore.getState().setDesignId(saved.id);
        resolvedDesignId = saved.id;
      }

      await addToCart({
        designId: resolvedDesignId ?? undefined,
        size: base.size,
        pages: base.pages,
        paperCode: base.paperCode,
        boardCode: base.boardCode,
        endpaperCode: base.endpaperCode,
        layout: base.layout,
        coverFinish: finish.coverFinish,
        coverColor: finish.coverColor,
        cornerShape: finish.cornerShape,
        edgeFinish: finish.edgeFinish,
        hasDustJacket: finish.hasDustJacket,
        headbandCode: finish.headbandCode,
        ribbonCodes: finish.ribbonCodes ?? [],
        price: priceData?.total ?? estimatedPrice ?? 0,
        spineWidthMm: priceData?.spine_width_mm ?? 12,
      });

      setAddedOk(true);
      addToast('Item ditambahkan ke keranjang!', 'success');
      router.push('/checkout/cart');

    } catch (error) {
      addToast(
        error instanceof Error
          ? error.message
          : 'Gagal menambahkan ke keranjang.',
        'error'
      );
    } finally {
      setAddingToCart(false);
    }
  }, [
    // status,
    // session,
    designId,
    base,
    designPayload,
    finish,
    coverTextureUrl,
    addToCart,
    priceData,
    estimatedPrice,
    router,
    addToast,
  ]);

  // const handleAddToCart = async () => {
  //   if (!allPass) return;

  //   // Still loading session — wait, don't redirect yet
  //   if (status === 'loading') return;

  //   // Guest (unauthenticated) — redirect to login with callbackUrl
  //   if (status !== 'authenticated') {
  //     addToast('Silakan masuk atau daftar terlebih dahulu untuk menyimpan desain ke keranjang.', 'info');
  //     router.push(`/login?callbackUrl=${encodeURIComponent('/customize/review?autoAddToCart=true')}`);
  //     return;
  // //   }

  //   await performAddToCart();
  // };

  const handleAddToCart = () => {
    if (!allPass) return;

    if (status === 'loading') return;

    if (status !== 'authenticated') {
      const callbackUrl = '/customize/review?autoAddToCart=true';

      router.push(`/login?callbackUrl=${encodeURIComponent(callbackUrl)}`);
      return;
    }

    void performAddToCart();
  };

  // Seamless auto-add to cart on return from login
  // useEffect(() => {
  //   if (
  //     autoAddToCartParam &&
  //     !autoAddAttempted &&
  //     status === 'authenticated' &&
  //     !priceLoading &&
  //     spineOk &&
  //     !priceError
  //   ) {
  //     setAutoAddAttempted(true);
  //     setConfirmed(true);
  //     void performAddToCart();
  //   }
  // }, [autoAddToCartParam, autoAddAttempted, status, priceLoading, spineOk, priceError, performAddToCart]);

  useEffect(() => {
    if (
      autoAddToCartParam &&
      !autoAddAttempted &&
      status === 'authenticated' &&
      !priceLoading &&
      spineOk &&
      !priceError
    ) {
      setAutoAddAttempted(true);
      setConfirmed(true);

      void performAddToCart();
    }
  }, [
    autoAddToCartParam,
    autoAddAttempted,
    status,
    priceLoading,
    spineOk,
    priceError,
    performAddToCart,
  ]);

  const handleDownloadProof = async () => {
    setBlueprintLoading(true);
    try {
      const url = '/api/customer-proof';
      const body = {
        ...await renderProofArtworks(designPayload, base.size, spineWidthMm),
        base: {
          size: base.size,
          pages: base.pages,
          paperCode: base.paperCode,
          boardCode: base.boardCode,
          endpaperCode: base.endpaperCode,
          layout: base.layout,
        },
        finish: {
          coverFinish: finish.coverFinish,
          coverColor: finish.coverColor,
          cornerShape: finish.cornerShape,
          edgeFinish: finish.edgeFinish,
          hasDustJacket: finish.hasDustJacket,
          headbandCode: finish.headbandCode,
          ribbonCodes: finish.ribbonCodes,
          accessories: finish.accessories,
        },
      };

      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({ error: { message: `HTTP ${res.status}` } }));
        throw new Error((errData as { error?: { message?: string } }).error?.message ?? `HTTP ${res.status}`);
      }
      const blob = await res.blob();

      const disp = res.headers.get('content-disposition') ?? '';
      const fnMatch = disp.match(/filename[^;=\n]*=((['"]).*?\2|[^;\n]*)/);
      const filename = fnMatch ? fnMatch[1].replace(/['"]/g, '') : `booxury-proof-${base.size}-${base.pages}hal.pdf`;

      const objectUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = objectUrl;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(objectUrl);
      addToast('Proof PDF berhasil didownload.', 'success');
    } catch (err) {
      addToast(`Gagal download proof: ${(err as Error).message}`, 'error');
    } finally {
      setBlueprintLoading(false);
    }
  };

  const isGuest = status !== 'authenticated' && !session;

  // Cover the review page while auto-add runs after login, so the user goes straight to the cart.
  // Hidden for guests, on any error, or if the auto-add attempt failed (so they can retry manually).
  const showAutoAddOverlay =
    autoAddToCartParam &&
    status !== 'unauthenticated' &&
    !priceError &&
    !(autoAddAttempted && !addingToCart && !addedOk);

  return (
    <div className="space-y-6">
      {showAutoAddOverlay && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-brand-50">
          <div className="text-center">
            <div className="mx-auto mb-3 h-8 w-8 animate-spin rounded-full border-2 border-brand-700 border-t-transparent" />
            <p className="text-sm font-medium text-brand-900">Menambahkan desain ke keranjang…</p>
          </div>
        </div>
      )}

      {/* 3D Book Preview */}
      <div className="bg-white rounded-2xl shadow border overflow-hidden">
        <div className="px-4 py-2.5 bg-brand-50 border-b border-brand-100 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
            <span className="text-xs font-bold text-brand-900 tracking-wide uppercase">3D Preview</span>
          </div>
          <span className="text-[10px] text-brand-600 font-medium">
            {base.size} · {base.pages} hal · {COVER_LABELS[finish.coverFinish] ?? finish.coverFinish}
          </span>
        </div>
        <div className="relative bg-gradient-to-br from-amber-50 via-orange-50 to-amber-100 rounded-xl overflow-hidden flex items-center justify-center" style={{ height: 380 }}>
          <div className="text-center space-y-3">
            <svg
              viewBox="0 0 140 180"
              width={160}
              height={200}
              className="drop-shadow-2xl mx-auto"
              aria-hidden="true"
            >
              <ellipse cx="70" cy="175" rx="50" ry="6" fill="rgba(0,0,0,0.12)" />
              <rect x="20" y="15" width="100" height="150" rx="5" fill={finish.coverFinish === 'leatherette' ? '#8B4513' : finish.coverFinish === 'canvas' ? '#C4A882' : '#5C3317'} />
              <rect x="62" y="15" width="16" height="150" fill={finish.coverFinish === 'leatherette' ? '#7A3D12' : finish.coverFinish === 'canvas' ? '#B0906A' : '#4A2810'} />
              <text x="70" y="95" textAnchor="middle" fill="#C4A35A" fontSize="9" fontFamily="serif" fontWeight="bold">BOOXURY</text>
              <rect x="22" y="17" width="96" height="146" rx="4" fill={finish.coverFinish === 'glossy' ? '#6B3D1E' : '#5C3317'} opacity="0.7" />
              <rect x="32" y="50" width="76" height="60" rx="2" fill="none" stroke="#D4AF37" strokeWidth="0.8" opacity="0.5" />
              <text x="70" y="85" textAnchor="middle" fill="#D4AF37" fontSize="14" fontFamily="serif" fontWeight="bold">B</text>
              <rect x="32" y="30" width="12" height="12" rx="1" fill="none" stroke="#D4AF37" strokeWidth="0.6" opacity="0.4" />
              <rect x="96" y="30" width="12" height="12" rx="1" fill="none" stroke="#D4AF37" strokeWidth="0.6" opacity="0.4" />
              <rect x="32" y="138" width="12" height="12" rx="1" fill="none" stroke="#D4AF37" strokeWidth="0.6" opacity="0.4" />
              <rect x="96" y="138" width="12" height="12" rx="1" fill="none" stroke="#D4AF37" strokeWidth="0.6" opacity="0.4" />
              {finish.edgeFinish !== 'plain' && (
                <rect x="20" y="15" width="4" height="150" fill="#D4AF37" opacity="0.3" />
              )}
              {(finish.ribbonCodes ?? []).length > 0 && (
                <rect x="100" y="40" width="6" height="90" rx="2" fill={finish.ribbonCodes[0] === 'rb_merah' ? '#B71C1C' : finish.ribbonCodes[0] === 'rb_biru' ? '#1565C0' : '#D4AF37'} opacity="0.85" />
              )}
            </svg>
            <p className="text-xs text-amber-700 font-medium">
              Model 3D tersedia di panel kiri — drag untuk melihat dari berbagai sudut
            </p>
          </div>
          <div className="absolute bottom-2 left-2 px-2 py-1 bg-black/45 backdrop-blur-sm rounded text-[10px] text-white/90">
            Lihat 3D interaktif di panel kiri
          </div>
        </div>
      </div>

      {/* Pre-flight checklist */}
      <div className="bg-white rounded-2xl shadow border p-6">
        <h2 className="font-semibold text-brand-900 mb-4">Pre-Flight Checklist</h2>
        <div className="space-y-2">
          {[
            { id: 'spine', pass: spineOk, label: `Spine ${priceData?.spine_width_mm ?? '—'} mm — dalam rentang valid` },
            { id: 'pages', pass: base.pages >= 80 && base.pages % 4 === 0, label: `${base.pages} halaman — kelipatan 4, min 80` },
            { id: 'cover', pass: true, label: `Cover finish: ${COVER_LABELS[finish.coverFinish] ?? finish.coverFinish}` },
            { id: 'corners', pass: true, label: `Sudut: ${CORNER_LABELS[finish.cornerShape]}` },
            { id: 'edge', pass: finish.edgeFinish !== 'plain', label: `Edge: ${EDGE_LABELS[finish.edgeFinish] ?? finish.edgeFinish}` },
            { id: 'dustjacket', pass: finish.hasDustJacket, label: `Dust jacket: ${finish.hasDustJacket ? 'Ya (+Rp8.000)' : 'Tidak'}` },
            { id: 'headband', pass: true, label: `Headband: ${finish.headbandCode ? finish.headbandCode.replace('hb_', '') : '—'}` },
            { id: 'ribbon', pass: true, label: `Pita: ${(finish.ribbonCodes ?? []).length > 0 ? finish.ribbonCodes!.map(c => c.replace('rb_', '')).join(', ') : '—'}` },
          ].map((c) => (
            <div key={c.id} className="flex items-center gap-2 text-sm">
              <span className={c.pass ? 'text-green-600' : 'text-gray-300'}>{c.pass ? '✓' : '○'}</span>
              <span className={c.pass ? 'text-gray-700' : 'text-gray-400'}>{c.label}</span>
            </div>
          ))}
        </div>
      </div>

      {/* Config summary */}
      <div className="bg-white rounded-2xl shadow border p-6 space-y-2 text-sm">
        <h2 className="font-semibold text-brand-900 mb-3">Konfigurasi Buku</h2>
        {[
          ['Ukuran', base.size],
          ['Halaman', `${base.pages} hal.`],
          ['Kertas', PAPER_LABELS[base.paperCode] ?? base.paperCode],
          ['Greyboard', BOARD_LABELS[base.boardCode] ?? base.boardCode],
          ['Layout', base.layout],
          ['Cover Finish', COVER_LABELS[finish.coverFinish] ?? finish.coverFinish],
          ['Sudut', CORNER_LABELS[finish.cornerShape]],
          ['Edge Finish', EDGE_LABELS[finish.edgeFinish] ?? finish.edgeFinish],
          ['Dust Jacket', finish.hasDustJacket ? 'Ya' : 'Tidak'],
        ].map(([label, value]) => (
          <div key={label} className="flex justify-between">
            <span className="text-gray-500">{label}</span>
            <span className="font-medium">{value}</span>
          </div>
        ))}

        {priceLoading ? (
          <div className="text-center py-3 text-gray-400 text-sm animate-pulse">Menghitung harga...</div>
        ) : priceError ? (
          <div className="text-center py-3 text-red-400 text-xs">{priceError}</div>
        ) : (
          <>
            <div className="border-t pt-2 mt-1" />
            {(priceData?.breakdown ?? []).map((item, i) => (
              <div key={i} className="flex justify-between text-xs">
                <span className="text-gray-400">{item.item}</span>
                <span className={item.amount < 0 ? 'text-green-600' : 'text-gray-700'}>
                  {item.amount < 0 ? '-' : ''}Rp {Math.abs(item.amount).toLocaleString('id-ID')}
                </span>
              </div>
            ))}
            <div className="flex justify-between border-t pt-2 mt-1">
              <span className="font-bold">Total</span>
              <span className="font-bold text-brand-700 text-lg">
                Rp {(priceData?.total ?? 0).toLocaleString('id-ID')}
              </span>
            </div>
            {spineOk && (
              <div className="flex justify-between text-xs text-gray-400">
                <span>Lebar spine</span>
                <span>{priceData?.spine_width_mm} mm</span>
              </div>
            )}
          </>
        )}
      </div>

      {/* Color disclaimer */}
      <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 text-sm text-amber-700">
        ⚠️ Warna cetak mungkin berbeda dari tampilan monitor. RGB → CMYK conversion berlaku untuk semua desain.
      </div>

      {/* Confirmation */}
      <label className="flex items-start gap-3 cursor-pointer bg-white rounded-xl border p-4">
        <input type="checkbox" checked={confirmed} onChange={e => setConfirmed(e.target.checked)}
          className="mt-1 accent-brand-700 w-4 h-4 flex-shrink-0" />
        <span className="text-sm text-gray-600">
          Saya sudah periksa semua konfigurasi dan menyetujui bahwa hasil cetak bisa berbeda dari preview layar.
        </span>
      </label>

      {/* CTA — primary */}
      <div className="space-y-2">
        <button
          onClick={handleAddToCart}
          disabled={!allPass || addingToCart}
          className={`w-full py-4 rounded-xl font-bold text-lg transition-colors flex items-center justify-center gap-2 ${
            allPass && !addingToCart
              ? 'bg-brand-700 text-white hover:bg-brand-900'
              : 'bg-gray-200 text-gray-400 cursor-not-allowed'
          }`}
        >
          {addingToCart ? (
            <>
              <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin" />
              <span>Menyimpan ke keranjang...</span>
            </>
          ) : isGuest ? (
            allPass ? 'Masuk & Tambah ke Keranjang' : 'Centang konfirmasi untuk lanjut'
          ) : (
            allPass ? 'Tambah ke Keranjang' : 'Centang konfirmasi untuk lanjut'
          )}
        </button>
        {isGuest && allPass && (
          <p className="text-center text-xs text-brand-600">
            Anda akan diarahkan untuk masuk / mendaftar terlebih dahulu agar desain tersimpan ke akun Anda.
          </p>
        )}
      </div>

      {/* CTA — secondary: download Proof PDF (no checkout required) */}
      <button
        onClick={handleDownloadProof}
        disabled={blueprintLoading}
        title="Download Proof PDF — tanpa login, tanpa checkout"
        className={`w-full py-3 rounded-xl font-semibold text-sm border transition-colors ${
          blueprintLoading
            ? 'border-gray-200 text-gray-400 cursor-not-allowed bg-gray-50'
            : 'border-brand-700 text-brand-700 hover:bg-brand-700 hover:text-white'
        }`}
      >
        {blueprintLoading ? 'Generating…' : '⤓ Download Proof PDF'}
      </button>

      <button onClick={goBack}
        className="w-full py-3 border border-gray-300 rounded-xl text-gray-600 hover:bg-gray-50">
        ← Kembali
      </button>

    </div>
  );
}

export default function ReviewPage() {
  return (
    <Suspense
      fallback={
        <div className="space-y-6 animate-pulse">
          <div className="h-64 bg-gray-200 rounded-2xl" />
          <div className="h-48 bg-gray-200 rounded-2xl" />
        </div>
      }
    >
      <ReviewContent />
    </Suspense>
  );
}