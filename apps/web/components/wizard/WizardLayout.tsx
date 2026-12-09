'use client';
import { useEffect, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { motion, AnimatePresence } from 'motion/react';
import { useConfiguratorStore } from '../../lib/stores/configurator';
import type { Scene3DProps } from '@booxury/three';
import { useCoverTextures } from '../configurator/CanvasEditor/useArtworkTexture';
import { WizardNavbar } from './WizardNavbar';

const Scene3D = dynamic(
  () => import('@booxury/three').then(m => m.Scene3D),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-full w-full items-center justify-center bg-brand-950">
        <div className="text-center">
          <div className="mx-auto mb-3 h-7 w-7 border border-brand-300 border-t-transparent rounded-full animate-spin" />
          <p className="text-xs font-medium text-brand-200">Memuat preview 3D…</p>
        </div>
      </div>
    ),
  }
) as React.ComponentType<Scene3DProps>;

// ── 3D toggle button (navbar) ─────────────────────────────────────────────────
function Toggle3DButton() {
  const showSidebar    = useConfiguratorStore(s => s.showSidebar);
  const setShowSidebar = useConfiguratorStore(s => s.setShowSidebar);
  return (
    <button
      type="button"
      onClick={() => setShowSidebar(!showSidebar)}
      aria-pressed={showSidebar}
      title={showSidebar ? 'Tutup preview 3D' : 'Buka preview 3D'}
      className={`mr-1 flex h-9 items-center gap-1.5 border px-2.5 text-xs font-semibold transition-colors ${
        showSidebar
          ? 'border-brand-900 bg-brand-900 text-brand-50'
          : 'border-brand-300 text-brand-700 hover:border-brand-900 hover:bg-brand-100'
      }`}
    >
      <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M21 7.5l-9-5.25L3 7.5m18 0l-9 5.25m9-5.25v9l-9 5.25M3 7.5l9 5.25M3 7.5v9l9 5.25m0-9v9" />
      </svg>
      3D
    </button>
  );
}

// ── Phase overlay ─────────────────────────────────────────────────────────────
function useCurrentPhase() { return useConfiguratorStore(s => s.phase); }

function PhaseOverlay({ phase, children }: { phase: string; children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  return (
    <div className="flex-1 min-h-0">
      <AnimatePresence mode="wait">
        <motion.div key={phase} ref={ref}
          initial={{ opacity: 0, x: 20 }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: -16 }}
          transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
          className="h-full"
        >
          {children}
        </motion.div>
      </AnimatePresence>
    </div>
  );
}

// ── 3D Sidebar — floating fixed panel ────────────────────────────────────────
function WizardSidebar() {
  const phase = useCurrentPhase();
  const { base, finish, spineWidthMm, designPayload } = useConfiguratorStore();
  const artwork = useCoverTextures(designPayload, base.size, spineWidthMm);
  const setShowSidebar = useConfiguratorStore(s => s.setShowSidebar);
  const [autoRotate,   setAutoRotate]   = useState(false);
  const [cameraPreset, setCameraPreset] = useState<string | null>(null);

  useEffect(() => { setCameraPreset(null); }, [phase]);

  const activeAngle = cameraPreset ?? (phase === 'cover' ? 'cover' : 'base');

  let coverOpenAngle = 0;
  if (activeAngle === 'inside')      coverOpenAngle = Math.PI * 0.7;
  else if (activeAngle === 'ribbon') coverOpenAngle = 0.15;

  const CAMERA_PRESETS = [
    { id: 'cover',  label: '01 Kover',    title: 'Fokus kover depan tertutup' },
    { id: 'inside', label: '02 Isi',      title: 'Buka kover — lihat isi & kertas' },
    { id: 'base',   label: '03 3/4',      title: 'Sudut keseluruhan buku' },
    { id: 'spine',  label: '04 Punggung', title: 'Fokus punggung & ketebalan' },
    { id: 'edges',  label: '05 Sisi',     title: 'Fokus sisi halaman' },
    { id: 'ribbon', label: '06 Pita',     title: 'Fokus pita penanda & headband' },
    { id: 'back',   label: '07 Belakang', title: 'Fokus kover belakang tertutup' },
  ];

  return (
    <div className="flex h-full flex-col bg-brand-950 border-r border-brand-800">
      {/* Header */}
      <div className="z-10 flex items-center justify-between border-b border-brand-800 px-4 py-3 shrink-0">
        <div className="flex items-center gap-2">
          <span className="h-1.5 w-1.5 rounded-full bg-accent-300" />
          <span className="text-[10px] font-semibold uppercase tracking-[0.15em] text-brand-100">Preview 3D</span>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={() => setAutoRotate(!autoRotate)}
            className={`border px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.1em] transition-colors ${
              autoRotate ? 'border-brand-50 bg-brand-50 text-brand-950' : 'border-brand-700 text-brand-200 hover:border-accent-300 hover:text-accent-100'
            }`}>
            {autoRotate ? 'Stop' : '360°'}
          </button>
          {/* Close button */}
          <button onClick={() => setShowSidebar(false)}
            title="Tutup preview 3D"
            className="flex h-6 w-6 items-center justify-center border border-brand-700 text-brand-400 hover:border-brand-400 hover:text-brand-100 transition-colors">
            <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>
      </div>

      {/* Camera presets */}
      <div className="flex gap-1 overflow-x-auto border-b border-brand-800 px-3 py-2 no-scrollbar shrink-0">
        {CAMERA_PRESETS.map(p => {
          const isActive = activeAngle === p.id;
          return (
            <button key={p.id} onClick={() => setCameraPreset(p.id)} title={p.title}
              className={`flex-shrink-0 border px-2 py-1.5 text-[10px] font-semibold uppercase tracking-[0.07em] whitespace-nowrap transition-colors ${
                isActive
                  ? 'border-brand-50 bg-brand-50 text-brand-950'
                  : 'border-brand-800 bg-brand-900 text-brand-300 hover:border-brand-500 hover:text-brand-100'
              }`}>
              {p.label}
            </button>
          );
        })}
      </div>

      {/* 3D canvas */}
      <div className="relative min-h-0 flex-1 bg-[#f3f0eb]">
        <Scene3D
          mode="orbit"
          sizeCode={base.size}
          spineWidthMm={spineWidthMm}
          coverFinish={finish.coverFinish}
          coverColor={finish.coverColor}
          cornerShape={finish.cornerShape}
          edgeFinish={finish.edgeFinish}
          hasDustJacket={finish.hasDustJacket}
          headbandCode={finish.headbandCode}
          ribbonCodes={finish.ribbonCodes ?? []}
          coverTextureUrl={artwork.front}
          backTextureUrl={artwork.back}
          spineTextureUrl={artwork.spine}
          coverOpenAngle={coverOpenAngle}
          layout={base.layout}
          paperCode={base.paperCode}
          endpaperCode={base.endpaperCode}
          autoRotate={autoRotate}
          autoRotateSpeed={0.4}
          phase={activeAngle}
          dpr={[1, 1.5]}
        />
        <div className="absolute bottom-3 left-3 right-3 flex items-center justify-between pointer-events-none">
          <div className="border border-brand-700 bg-brand-950/95 px-2.5 py-1 text-[10px] font-medium text-brand-200">
            {base.size} · {base.pages} hal · Spine {spineWidthMm.toFixed(1)}mm
          </div>
          <button onClick={() => setCameraPreset(activeAngle)}
            className="pointer-events-auto border border-brand-600 bg-brand-950/95 px-1.5 py-0.5 text-[10px]
                       text-accent-100 transition-colors hover:border-accent-300 hover:text-brand-50">
            Reset
          </button>
        </div>
      </div>

      {/* Footer specs */}
      <div className="flex items-center justify-between border-t border-brand-800 px-4 py-2 text-[10px] text-brand-400 shrink-0">
        <span>Kertas: <strong className="font-medium text-brand-100">{base.paperCode}</strong></span>
        <span>Kover: <strong className="font-medium capitalize text-brand-100">{finish.coverFinish}</strong></span>
        <span>Sisi: <strong className="font-medium capitalize text-brand-100">{finish.edgeFinish.replace('_', ' ')}</strong></span>
      </div>
    </div>
  );
}

// ── Main WizardLayout ─────────────────────────────────────────────────────────
interface WizardLayoutProps { children: React.ReactNode; }

export function WizardLayout({ children }: WizardLayoutProps) {
  const phase       = useCurrentPhase();
  const showSidebar = useConfiguratorStore(s => s.showSidebar);

  return (
    <div className="flex h-screen h-dvh flex-col overflow-hidden bg-brand-50 text-brand-900">
      <WizardNavbar actions={<Toggle3DButton />} />

      {/* Full-width page content */}
      <div className="flex flex-1 min-h-0 overflow-hidden">

        {/* Sidebar — in-flow, menggeser canvas */}
        <AnimatePresence initial={false}>
          {showSidebar && (
            <motion.div
              key="sidebar"
              initial={{ width: 0 }}
              animate={{ width: '480px' }}
              exit={{ width: 0 }}
              transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
              className="h-full shrink-0 overflow-hidden border-r border-brand-800"
              style={{ minWidth: 0 }}
            >
              {/* Inner div lebar fixed agar konten tidak reflow saat animasi */}
              <div style={{ width: '480px' }} className="h-full">
                <WizardSidebar />
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        <main className="flex flex-1 flex-col min-h-0 min-w-0 relative overflow-y-auto overflow-x-hidden">
          <PhaseOverlay phase={phase} key={phase}>
            {children}
          </PhaseOverlay>
        </main>

      </div>

    </div>
  );
}