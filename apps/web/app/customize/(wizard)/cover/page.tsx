'use client';
import { useEffect, useLayoutEffect, useState } from 'react';
import dynamic from 'next/dynamic';
import { useRouter, useSearchParams } from 'next/navigation';
import { useConfiguratorStore } from '@/lib/stores/configurator';
import { Suspense } from 'react';
import { WizardFooterNav } from '@/components/wizard/WizardNavbar';

const CanvasEditor = dynamic(() => import('@/components/configurator/CanvasEditor/index'), {
  ssr: false,
  loading: () => (
    <div className="flex items-center justify-center h-96 bg-gray-50 rounded-xl border border-gray-200">
      <div className="text-center">
        <div className="w-8 h-8 border-2 border-brand-600 border-t-transparent rounded-full animate-spin mx-auto mb-2" />
        <p className="text-sm text-gray-500">Memuat editor...</p>
      </div>
    </div>
  ),
});

function CoverContent() {
  const router = useRouter();
  const { base, setPhase, designPayload, setBase, setDesignPayload, setFinish, setDesignId, reset } = useConfiguratorStore();
  const searchParams = useSearchParams();
  const designIdParam = searchParams.get('design');
  const [restoreStatus, setRestoreStatus] = useState<'idle' | 'loading' | 'success' | 'error'>('idle');
  const [restoredName, setRestoredName] = useState<string>('');

  // Restore design dari localStorage saat halaman cover dibuka.
  // Ini menangani kasus di mana Zustand in-memory kosong karena:
  //   - Migration versi store (coverTextureUrl cleanup)
  //   - HMR reload di development
  //   - Alasan lain yang menyebabkan state in-memory stale/kosong
  /**
   * useLayoutEffect untuk setPhase — KRITIS untuk mencegah triple-mount CanvasEditor.
   *
   * Bug sebelumnya: setPhase dipanggil di useEffect (SETELAH mount). Ini menyebabkan:
   *   1. CoverPage mount dengan phase='base' (dari base page) → CanvasEditor mount (#1)
   *   2. useEffect jalan → setPhase('cover') → PhaseOverlay key berubah → REMOUNT
   *   3. CanvasEditor mount lagi (#2) → useEffect jalan lagi → setPhase('cover') (no-op)
   *   4. setDesignPayload dari init #2 → Zustand re-render → REMOUNT lagi (#3)
   *
   * Fix: useLayoutEffect jalan sinkron SEBELUM browser paint dan SEBELUM children mount.
   * Saat CanvasEditor pertama kali mount, phase sudah 'cover' → tidak ada remount.
   */
  useLayoutEffect(() => {
    setPhase('cover');
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []); // hanya saat mount, sinkron

  /**
   * useEffect terpisah untuk restore localStorage — jalan SETELAH mount.
   * Dipisah dari setPhase agar tidak menyebabkan efek bersamaan.
   */
  useEffect(() => {
    try {
      const STORE_KEY = 'booxury-configurator-store';
      const stored = JSON.parse(localStorage.getItem(STORE_KEY) ?? '{}') as {
        state?: { designPayload?: { front?: unknown[] } };
      };
      const storedFront = stored?.state?.designPayload?.front;
      if (storedFront && storedFront.length > 0) {
        setDesignPayload({
          front: storedFront as unknown as ReturnType<typeof useConfiguratorStore.getState>['designPayload']['front'],
        });
      }
    } catch { /* localStorage tidak tersedia atau corrupt */ }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []); // hanya saat mount

  useEffect(() => {
    if (!designIdParam) return;
    setRestoreStatus('loading');
    (async () => {
      try {
        const res = await fetch(`/api/designs/${designIdParam}`);
        if (!res.ok) {
          setRestoreStatus('error');
          return;
        }
        const data = await res.json() as {
          design: {
            id: string;
            name: string;
            baseConfig?: unknown;
            sizePreset?: { code: string };
            paper?: { code: string };
            board?: { code: string };
            endpaperCode?: string;
            layout: 'PLAIN' | 'LINED';
            pages: number;
            designPayload: typeof designPayload;
            finishConfig?: typeof designPayload extends never ? never : object;
            totalPrice: string;
          };
        };
        const d = data.design;

        // Map DB layout (uppercase) back to lowercase
        const layoutLower = (d.layout ?? 'PLAIN').toLowerCase() as 'plain' | 'lined';

        // Reset to default then patch
        reset();
        setBase({
          size: d.sizePreset?.code as typeof base.size ?? 'A5',
          pages: d.pages,
          paperCode: d.paper?.code ?? 'HVS80',
          boardCode: d.board?.code ?? 'BOARD18',
          endpaperCode: d.endpaperCode ?? 'ENDPLAIN',
          layout: layoutLower,
        });
        setDesignPayload(d.designPayload);
        if (d.finishConfig) setFinish(d.finishConfig as Parameters<typeof setFinish>[0]);
        setDesignId(d.id);
        setRestoredName(d.name);
        setRestoreStatus('success');
      } catch {
        setRestoreStatus('error');
      }
    })();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [designIdParam]);

  const goNext = () => {
    /**
     * Flush text yang sedang aktif diedit sebelum baca Zustand.
     * Kalau toolbar text field atau inline canvas textarea masih focused saat
     * user klik "Lanjut", onBlur / cleanup belum tentu sudah commit ke Zustand.
     * blur() programmatic memaksa event blur terjadi SEKARANG, sinkron, sebelum
     * kita baca useConfiguratorStore.getState() di bawah.
     */
    (document.activeElement as HTMLElement | null)?.blur?.();

    /**
     * BUG SEBELUMNYA: memanggil setPhase('base') di sini menyebabkan:
     *   WizardLayout → PhaseOverlay key={phase} berubah → React unmount+remount semua
     *   children termasuk CanvasEditor → canvas dihancurkan → design hilang dari view
     *   → baru router.push berjalan. Inilah "terrefresh sebelum pindah".
     *
     * FIX: JANGAN panggil setPhase sebelum navigasi.
     *   BasePage sudah memanggil setPhase('base') via useEffect-nya sendiri saat mount.
     *   PhaseOverlay akan update key saat BasePage mount — urutan benar, tidak ada flicker.
     *
     * Safety: tulis designPayload ke key Zustand persist sebelum pindah, tanpa
     * coverTextureUrl yang besar (penyebab silent quota overflow).
     */
    try {
      const STORE_KEY = 'booxury-configurator-store';
      const currentState = useConfiguratorStore.getState();
      const existing = JSON.parse(
        localStorage.getItem(STORE_KEY) ?? '{}',
      ) as Record<string, unknown>;
      localStorage.setItem(
        STORE_KEY,
        JSON.stringify({
          ...existing,
          state: {
            ...((existing.state as Record<string, unknown>) ?? {}),
            base:           currentState.base,
            spineWidthMm:   currentState.spineWidthMm,
            designPayload:  currentState.designPayload,
            finish:         currentState.finish,
            designId:       currentState.designId,
            estimatedPrice: currentState.estimatedPrice,
            coverTextureUrl: null, // intentionally excluded — too large for localStorage
          },
        }),
      );
    } catch {
      console.warn('[cover/goNext] localStorage write failed');
    }
    router.push('/customize/base');
  };
  const goBack = () => { router.push('/customize'); };

  const hasContent = (designPayload.front as unknown as Array<{ id: string }>)?.length > 0;

  return (
    <div className="flex flex-col" style={{ minHeight: 'calc(100vh - 84px)' }}>

      {/* ── Status banners — slim strip ── */}
      {(restoreStatus === 'success' || restoreStatus === 'error' || restoreStatus === 'loading') && (
        <div className="px-4 pt-3 sm:px-6">
          {restoreStatus === 'success' && (
            <div className="flex items-center gap-3 rounded-xl bg-green-50 border border-green-200 px-4 py-2.5 text-sm text-green-800">
              <svg className="w-4 h-4 shrink-0 text-green-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
              </svg>
              <span><strong>{restoredName}</strong> — design dimuat ulang</span>
            </div>
          )}
          {restoreStatus === 'error' && (
            <div className="rounded-xl bg-red-50 border border-red-200 px-4 py-2.5 text-sm text-red-700">
              ❌ Design tidak ditemukan atau Anda tidak memiliki akses.
            </div>
          )}
          {restoreStatus === 'loading' && (
            <div className="flex items-center gap-3 rounded-xl bg-blue-50 border border-blue-200 px-4 py-2.5 text-sm text-blue-700">
              <div className="w-4 h-4 border-2 border-blue-600 border-t-transparent rounded-full animate-spin shrink-0" />
              Memuat design...
            </div>
          )}
        </div>
      )}

      {/* ── Canvas editor — fills remaining height ── */}
      <div className="flex-1 px-4 pt-4 pb-2 sm:px-6 min-h-0">
        <CanvasEditor />
      </div>

      {/* ── Bottom navigation bar — sticky ── */}
      <WizardFooterNav onBack={goBack} onNext={goNext} nextLabel="Lanjut ke Ukuran & Isi">
        {hasContent && (
          <span className="hidden items-center gap-1.5 text-xs text-green-600 sm:flex">
            <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
            </svg>
            Cover sudah memiliki elemen desain
          </span>
        )}
      </WizardFooterNav>

    </div>
  );
}

export default function CoverPage() {
  return (
    <Suspense fallback={<div className="flex items-center justify-center h-64"><div className="w-8 h-8 border-2 border-brand-600 border-t-transparent rounded-full animate-spin" /></div>}>
      <CoverContent />
    </Suspense>
  );
}