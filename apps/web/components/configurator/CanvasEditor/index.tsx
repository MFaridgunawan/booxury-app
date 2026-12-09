'use client';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useConfiguratorStore } from '../../../lib/stores/configurator';
import { useToastStore } from '@/components/ui/Toast';
import { KonvaLayer } from '@booxury/design-types';
import {
  CANVAS_PX,
  COVER_PRESETS,
  spineCanvasWidth,
  DEFAULT_GUIDE_VISIBILITY,
  DEFAULT_SNAP_CONFIG,
  type GuideVisibility,
} from '@/lib/coverLayout';
import { COVER_COLORS } from '@/lib/cover-foundation';

import KonvaStage, { type StageHandle } from './Stage';
import { FONT_LIST, loadArtworkFonts } from './useArtworkTexture';

type Tool = 'select' | 'text' | 'image';

export interface EditorLayer {
  id: string;
  type: 'image' | 'text';
  x: number;
  y: number;
  width?: number;
  height?: number;
  rotation?: number;
  src?: string;
  text?: string;
  fontSize?: number;
  fontFamily?: string;
  fill?: string;
  finishEffect?: 'gold_foil' | 'emboss' | 'deboss' | 'spot_uv' | 'none';
  crop?: { x: number; y: number; width: number; height: number };
  naturalWidth?: number;
  naturalHeight?: number;
}


const COLOR_PRESETS = [
  // Gold / metallic
  '#d4af37', '#ffd700', '#c0a040', '#b8860b', '#888888',
  // Neutral
  '#ffffff', '#f1f5f9', '#334155', '#0f172a',
  // Warm
  '#f4a261', '#e63946', '#f72585', '#e9c46a',
  // Cool / nature
  '#06d6a0', '#2a9d8f', '#118ab2', '#1d3557', '#2d6a4f',
  // Extra
  '#4361ee', '#7209b7', '#457b9d',
];

const EFFECT_OPTIONS: { value: EditorLayer['finishEffect']; label: string }[] = [
  { value: 'none',      label: 'Tidak ada' },
  { value: 'gold_foil', label: 'Gold Foil' },
  { value: 'emboss',    label: 'Emboss'    },
  { value: 'deboss',    label: 'Deboss'    },
  { value: 'spot_uv',   label: 'Spot UV'   },
];

const GUIDE_TOGGLES: { key: keyof GuideVisibility; label: string }[] = [
  { key: 'trim',     label: 'Trim'      },
  { key: 'bleed',    label: 'Bleed'     },
  { key: 'safeArea', label: 'Safe Area' },
  { key: 'center',   label: 'Tengah'    },
  { key: 'thirds',   label: 'Thirds'    },
  { key: 'quarters', label: 'Quarters'  },
];

// ── Color picker card ────────────────────────────────────────────────────────
function ColorPickerCard({
  value,
  onChange,
  onClose,
}: {
  value: string;
  onChange: (c: string) => void;
  onClose: () => void;
}) {
  const [hexInput, setHexInput] = useState(value);
  const hasEyeDropper = typeof window !== 'undefined' && 'EyeDropper' in window;

  useEffect(() => { setHexInput(value); }, [value]);

  const handleHex = (v: string) => {
    setHexInput(v);
    if (/^#[0-9a-fA-F]{6}$/.test(v)) onChange(v);
  };

  const pickFromScreen = async () => {
    try {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const dropper = new (window as any).EyeDropper();
      const result = await dropper.open();
      onChange(result.sRGBHex);
      setHexInput(result.sRGBHex);
      onClose();
    } catch { /* user cancelled */ }
  };

  return (
    <div
      className="absolute top-full left-0 mt-1 bg-white border border-gray-200
                 rounded-xl shadow-xl z-50 p-3 w-60 animate-pop-in"
      onPointerDown={e => e.stopPropagation()}
    >
      {/* Preset grid */}
      <div className="grid grid-cols-7 gap-1 mb-3">
        {COLOR_PRESETS.map(c => (
          <button
            key={c}
            onClick={() => { onChange(c); setHexInput(c); }}
            title={c}
            className={`w-6 h-6 rounded border-2 transition-transform hover:scale-110 ${
              value.toLowerCase() === c.toLowerCase()
                ? 'border-brand-600 scale-110'
                : 'border-transparent'
            }`}
            style={{ backgroundColor: c }}
          />
        ))}
      </div>

      {/* Custom color row */}
      <div className="flex items-center gap-2">
        {/* Native color picker */}
        <label title="Buka color picker" className="shrink-0 cursor-pointer">
          <span
            className="block w-8 h-8 rounded border border-gray-300 overflow-hidden"
            style={{ backgroundColor: value }}
          />
          <input
            type="color"
            value={value.length === 7 ? value : '#d4af37'}
            className="sr-only"
            onChange={e => { onChange(e.target.value); setHexInput(e.target.value); }}
          />
        </label>

        {/* Hex input */}
        <input
          type="text"
          value={hexInput}
          maxLength={7}
          placeholder="#d4af37"
          className="flex-1 text-xs border border-gray-300 rounded px-2 py-1.5 font-mono
                     focus:outline-none focus:ring-1 focus:ring-brand-400"
          onChange={e => handleHex(e.target.value)}
        />

        {/* Eyedropper — ambil warna dari layar */}
        {hasEyeDropper && (
          <button
            onClick={pickFromScreen}
            title="Ambil warna dari layar — termasuk cover dan gambar di kanvas"
            className="shrink-0 w-8 h-8 flex items-center justify-center rounded border
                       border-gray-300 hover:bg-gray-100 transition-colors text-xs font-medium text-gray-600"
          >
            Ambil
          </button>
        )}
      </div>

      {hasEyeDropper && (
        <p className="mt-2 text-[10px] text-gray-400 leading-snug">
          Klik Ambil lalu klik warna di mana saja — termasuk cover dan gambar di kanvas.
        </p>
      )}
    </div>
  );
}

// ── Posisi menu dropdown toolbar ──────────────────────────────────────────────
// Toolbar bisa digeser (overflow-x-auto) sehingga menu `absolute` akan terpotong.
// Menu dirender di luar toolbar agar koordinat viewport tetap benar saat wizard beranimasi.
function useAnchorPos(open: boolean, ref: React.RefObject<HTMLElement | null>, menuWidth = 240) {
  const [pos, setPos] = useState({ top: 0, left: 0 });
  useLayoutEffect(() => {
    if (!open || !ref.current) return;
    const r = ref.current.getBoundingClientRect();
    setPos({
      top: r.bottom + 4,
      left: Math.max(8, Math.min(r.left, window.innerWidth - menuWidth - 8)),
    });
  }, [open, ref, menuWidth]);
  return pos;
}

// ── Main component ────────────────────────────────────────────────────────────
export default function CanvasEditor() {
  useEffect(() => { void loadArtworkFonts(); }, []);
  const { base, designPayload, setDesignPayload, finish, setFinish,
              spineWidthMm } = useConfiguratorStore();

  // ── Tool ─────────────────────────────────────────────────────────────────────
  const [activeTool, setActiveTool] = useState<Tool>('select');
  const [selectedId, setSelectedId] = useState<string | null>(null);

  // ── Upload ───────────────────────────────────────────────────────────────────
  const [dpiWarning, setDpiWarning] = useState<string | null>(null);
  const [uploading,  setUploading]  = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // ── Text editing ─────────────────────────────────────────────────────────────
  const [textEditing,    setTextEditing]    = useState<string | null>(null);
  const [textFieldValue, setTextFieldValue] = useState('');
  const textFieldRef = useRef<HTMLInputElement>(null);

  // ── Text style ───────────────────────────────────────────────────────────────
  const [fontSize,   setFontSize]   = useState(24);
  const [fontFamily, setFontFamily] = useState(FONT_LIST[0]);
  const [fillColor,  setFillColor]  = useState('#d4af37');

  // ── UI toggles ───────────────────────────────────────────────────────────────
  const [colorPickerOpen, setColorPickerOpen] = useState(false);
  const [effectsMenuOpen,  setEffectsMenuOpen]  = useState(false);
  const [layerMenuOpen,    setLayerMenuOpen]    = useState(false);
  const [guideMenuOpen,    setGuideMenuOpen]    = useState(false);
  const [coverColorOpen,   setCoverColorOpen]   = useState(false);
  const [sideMenuOpen,     setSideMenuOpen]     = useState(false);
  /** Sisi cover yang sedang diedit: depan / belakang / punggung. */
  const [activeCoverSide,  setActiveCoverSide]  = useState<'front'|'back'|'spine'>('front');
  /** Persentase zoom kanvas (1 = 100%). Diupdate via onScaleChange dari Stage. */
  const [zoomPct,          setZoomPct]          = useState(100);
  const sideMenuRef  = useRef<HTMLDivElement>(null);
  /** Ref ke StageHandle untuk mengontrol zoom dari toolbar. */
  const stageHandleRef = useRef<StageHandle>(null);
  /** Ref selalu current untuk panel aktif — digunakan di commitLayers (closure stale-proof). */
  const activeCoverSideRef = useRef<'front'|'back'|'spine'>('front');
  const guideMenuRef    = useRef<HTMLDivElement>(null);
  const coverColorRef   = useRef<HTMLDivElement>(null);
  /** When true, image transformer locks aspect ratio (feature #1). */
  const [lockImageRatio,  setLockImageRatio]  = useState(true);

  // ── Save ─────────────────────────────────────────────────────────────────────
  const [saving, setSaving] = useState(false);
  const [saved,  setSaved]  = useState(false);

  // ── Canvas metrics ───────────────────────────────────────────────────────────
  const canvas      = CANVAS_PX[base.size] ?? CANVAS_PX.A5;
  const coverPreset = COVER_PRESETS[base.size] ?? COVER_PRESETS.A5;
  const pxPerMm     = canvas.width / canvas.mmWidth;
  const bleedPx     = coverPreset.bleedMm * pxPerMm;
  const safeAreaPx  = coverPreset.safeAreaMm * pxPerMm;
  const snapThresholdPx = DEFAULT_SNAP_CONFIG.thresholdMm * pxPerMm;
  /** Lebar kanvas yang aktif — punggung jauh lebih sempit dari depan/belakang. */
  const activeCanvasWidth  = activeCoverSide === 'spine'
    ? spineCanvasWidth(spineWidthMm, base.size)
    : canvas.width;
  const activeCanvasHeight = canvas.height; // sama untuk semua sisi

  // ── Guides ───────────────────────────────────────────────────────────────────
  const [guideVisibility,     setGuideVisibility]     = useState<GuideVisibility>(DEFAULT_GUIDE_VISIBILITY);
  const [snapEnabled,         setSnapEnabled]         = useState(DEFAULT_SNAP_CONFIG.enabled);
  const [spineSafetyEnabled,  setSpineSafetyEnabled]  = useState(true);
  const [spineSafetyMarginMm, setSpineSafetyMarginMm] = useState(5);
  const spineSafetyMarginPx = spineSafetyMarginMm * pxPerMm;

  // ── Undo / Redo ──────────────────────────────────────────────────────────────
  const historyRef      = useRef<EditorLayer[][]>([]);
  const historyIndexRef = useRef(-1);
  const [canUndo, setCanUndo] = useState(false);
  const [canRedo, setCanRedo] = useState(false);

  // ── Crop ─────────────────────────────────────────────────────────────────────
  const [cropMode,    setCropMode]    = useState(false);
  const [pendingCrop, setPendingCrop] = useState<{
    x: number; y: number; width: number; height: number;
  } | null>(null);

  // ── Dropdown / picker refs ───────────────────────────────────────────────────
  const colorPickerRef = useRef<HTMLDivElement>(null);
  const effectMenuRef  = useRef<HTMLDivElement>(null);
  const layerMenuRef   = useRef<HTMLDivElement>(null);
  const sidePopupRef = useRef<HTMLDivElement>(null);
  const guidePopupRef = useRef<HTMLDivElement>(null);
  const colorPopupRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  // Toolbar digeser (slide): swipe di layar sentuh, drag dengan mouse.
  const dragRef = useRef({ active: false, moved: false, startX: 0, startLeft: 0 });
  const closeToolbarMenus = () => {
    setSideMenuOpen(false); setGuideMenuOpen(false); setCoverColorOpen(false);
  };
  const onSlidePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== 'mouse' || e.button !== 0) return; // sentuh: native scroll
    const t = e.target as HTMLElement;
    if (!e.currentTarget.contains(t) || t.closest('input')) return;
    dragRef.current = { active: true, moved: false, startX: e.clientX, startLeft: scrollRef.current?.scrollLeft ?? 0 };
  };
  const onSlidePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = dragRef.current;
    if (!d.active || !scrollRef.current) return;
    const dx = e.clientX - d.startX;
    if (!d.moved && Math.abs(dx) > 4) { d.moved = true; closeToolbarMenus(); }
    if (d.moved) scrollRef.current.scrollLeft = d.startLeft - dx;
  };
  const endSlide = () => { dragRef.current.active = false; };
  // Setelah drag, jangan jadikan klik pada tombol di bawah kursor
  const onSlideClickCapture = (e: React.MouseEvent) => {
    if (!e.currentTarget.contains(e.target as Node)) return;
    if (dragRef.current.moved) { e.stopPropagation(); e.preventDefault(); dragRef.current.moved = false; }
  };

  // Close popups on outside click
  useEffect(() => {
    const handler = (e: PointerEvent) => {
      const t = e.target as Node;
      if (colorPickerRef.current && !colorPickerRef.current.contains(t)) setColorPickerOpen(false);
      if (effectMenuRef.current  && !effectMenuRef.current.contains(t))  setEffectsMenuOpen(false);
      if (layerMenuRef.current   && !layerMenuRef.current.contains(t))   setLayerMenuOpen(false);
      if (!guideMenuRef.current?.contains(t) && !guidePopupRef.current?.contains(t)) setGuideMenuOpen(false);
      if (!coverColorRef.current?.contains(t) && !colorPopupRef.current?.contains(t)) setCoverColorOpen(false);
      if (!sideMenuRef.current?.contains(t) && !sidePopupRef.current?.contains(t)) setSideMenuOpen(false);
    };
    document.addEventListener('pointerdown', handler);
    return () => document.removeEventListener('pointerdown', handler);
  }, []);

  const sidePos  = useAnchorPos(sideMenuOpen,   sideMenuRef,   144);
  const guidePos = useAnchorPos(guideMenuOpen,  guideMenuRef,  224);
  const colorPos = useAnchorPos(coverColorOpen, coverColorRef, 200);

  // ── Derived ──────────────────────────────────────────────────────────────────
  // Layers dari panel yang sedang aktif (Depan/Belakang/Punggung)
  const layers: EditorLayer[] = (() => {
    const src = activeCoverSide === 'back'  ? designPayload.back
              : activeCoverSide === 'spine' ? designPayload.spine
              : designPayload.front;
    return (src as unknown as EditorLayer[]) ?? [];
  })();
  const selectedLayer = layers.find(l => l.id === selectedId);

  // ── Persist to localStorage immediately ──────────────────────────────────────
  /**
   * Tulis designPayload ke localStorage sekarang juga, tanpa menunggu timer.
   * Dipanggil dari setiap mutasi (commitLayers, onChange text field).
   * Ini yang membuat teks dan gambar setara: gambar selalu commit lewat commitLayers,
   * dan sekarang commitLayers selalu langsung persist — bukan cuma update Zustand.
   */
  const persistDesignNow = useCallback((panelLayers: EditorLayer[], panel = activeCoverSideRef.current) => {
    try {
      const STORE_KEY = 'booxury-configurator-store';
      const existing  = JSON.parse(
        localStorage.getItem(STORE_KEY) ?? '{}',
      ) as Record<string, unknown>;
      const s = useConfiguratorStore.getState();
      const payload = {
        ...existing,
        state: {
          ...((existing.state as Record<string, unknown>) ?? {}),
          designPayload:   { ...s.designPayload, [panel]: panelLayers },
          base:            s.base,
          finish:          s.finish,
          coverTextureUrl: null,
        },
      };
      localStorage.setItem(STORE_KEY, JSON.stringify(payload));
    } catch { /* localStorage penuh */ }
  }, []);

  // Sync ref + reset history saat ganti panel supaya undo/redo tidak cross-panel
  useEffect(() => {
    activeCoverSideRef.current = activeCoverSide;
    const src = activeCoverSide === 'back'  ? (designPayload.back  as unknown as EditorLayer[]) ?? []
              : activeCoverSide === 'spine' ? (designPayload.spine as unknown as EditorLayer[]) ?? []
              : (designPayload.front as unknown as EditorLayer[]) ?? [];
    historyRef.current      = [src.length > 0 ? src : []];
    historyIndexRef.current = 0;
    setCanUndo(false);
    setCanRedo(false);
    setSelectedId(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeCoverSide]);

  useEffect(() => { setZoomPct(100); }, [activeCoverSide, activeCanvasWidth, activeCanvasHeight]);

  // ── History ──────────────────────────────────────────────────────────────────
  const commitLayers = useCallback(
    (newLayers: EditorLayer[]) => {
      if (activeCoverSideRef.current === activeCoverSide) {
        const truncated = historyRef.current.slice(0, historyIndexRef.current + 1);
        truncated.push([...newLayers]);
        historyRef.current = truncated;
        historyIndexRef.current = truncated.length - 1;
        setCanUndo(historyIndexRef.current > 0);
        setCanRedo(false);
      }
      setDesignPayload({ [activeCoverSide]: newLayers });
      persistDesignNow(newLayers, activeCoverSide);
    },
    [activeCoverSide, setDesignPayload, persistDesignNow],
  );

  const undo = useCallback(() => {
    if (historyIndexRef.current <= 0) return;
    historyIndexRef.current--;
    setCanUndo(historyIndexRef.current > 0);
    setCanRedo(true);
    setDesignPayload({ [activeCoverSideRef.current ?? 'front']: [...historyRef.current[historyIndexRef.current]] as unknown as KonvaLayer[] });
  }, [setDesignPayload]);

  const redo = useCallback(() => {
    if (historyIndexRef.current >= historyRef.current.length - 1) return;
    historyIndexRef.current++;
    setCanUndo(true);
    setCanRedo(historyIndexRef.current < historyRef.current.length - 1);
    setDesignPayload({ [activeCoverSideRef.current ?? 'front']: [...historyRef.current[historyIndexRef.current]] as unknown as KonvaLayer[] });
  }, [setDesignPayload]);

  /**
   * Guard agar init hanya berjalan SATU KALI per mount siklus CanvasEditor,
   * terlepas dari perubahan canvas.height / canvas.width / designPayload.front.
   *
   * Bug sebelumnya: canvas.height & canvas.width ada di deps array → effect
   * re-run setiap user ganti ukuran buku di /base → kadang melakukan branch
   * yang salah saat CanvasEditor remount setelah navigasi.
   */
  const initDoneRef = useRef(false);

  useEffect(() => {
    if (initDoneRef.current) return;
    initDoneRef.current = true;

    /**
     * localStorage adalah sumber kebenaran utama — dibaca PERTAMA sebelum
     * melihat Zustand in-memory. Alasannya:
     *
     * - persistDesignNow() dipanggil setiap commitLayers dan onChange text field,
     *   sehingga localStorage selalu sinkron dengan edit terbaru user.
     * - Zustand in-memory bisa stale saat kembali dari /base via client-side
     *   navigation — state-nya mungkin masih nilai lama dari awal session.
     * - Guard "if Zustand non-empty, skip" tidak cukup karena Zustand bisa
     *   non-empty tapi isinya bukan edit terbaru.
     *
     * Urutan prioritas: localStorage → Zustand in-memory → default layer.
     */
    let resolvedFront: EditorLayer[] | undefined;

    // 1. Coba localStorage (source of truth)
    try {
      const stored = JSON.parse(
        localStorage.getItem('booxury-configurator-store') ?? '{}',
      ) as { state?: { designPayload?: { front?: EditorLayer[] } } };
      const storedFront = stored?.state?.designPayload?.front;
      if (storedFront && storedFront.length > 0) {
        resolvedFront = storedFront;
        setDesignPayload({ front: storedFront as unknown as KonvaLayer[] }); // init always restores front
      }
    } catch { /* localStorage tidak tersedia */ }

    // 2. Fallback: Zustand in-memory (kalau localStorage kosong)
    if (!resolvedFront || resolvedFront.length === 0) {
      const zustandFront = designPayload.front as unknown as EditorLayer[];
      if (zustandFront && zustandFront.length > 0) {
        resolvedFront = zustandFront;
      }
    }

    // 3. Benar-benar kosong → inisialisasi default layer
    if (!resolvedFront || resolvedFront.length === 0) {
      const def: EditorLayer = {
        id: 'initial-title', type: 'text',
        x: activeCanvasWidth / 2 - 90, y: activeCanvasHeight * 0.36,
        text: 'MY NOTEBOOK', fontSize: 26,
        fontFamily: 'Playfair Display', fill: '#d4af37', finishEffect: 'gold_foil',
      };
      const initLayers = [def];
      historyRef.current      = [initLayers];
      historyIndexRef.current = 0;
      setDesignPayload({ front: initLayers as unknown as KonvaLayer[] });
    } else {
      historyRef.current      = [[...resolvedFront]];
      historyIndexRef.current = 0;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []); // sengaja kosong — hanya run once per mount

  // Keyboard shortcuts
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey;
      if (!mod) return;
      if (e.key === 'z' && !e.shiftKey) { e.preventDefault(); undo(); }
      if ((e.key === 'z' && e.shiftKey) || e.key === 'y') { e.preventDefault(); redo(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [undo, redo]);

  // Sync controls when selected layer changes
  useEffect(() => {
    if (selectedLayer?.type === 'text') {
      if (selectedLayer.fontSize)   setFontSize(selectedLayer.fontSize);
      if (selectedLayer.fontFamily) setFontFamily(selectedLayer.fontFamily);
      if (selectedLayer.fill)       setFillColor(selectedLayer.fill);
      setTextFieldValue(selectedLayer.text ?? '');
    } else {
      setTextFieldValue('');
    }
    // Close open popups when selection changes
    setColorPickerOpen(false);
    setEffectsMenuOpen(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedId]);

  // Keep font size in sync when Stage's drag-handle resize changes it
  useEffect(() => {
    if (selectedLayer?.type === 'text' && selectedLayer.fontSize) {
      setFontSize(selectedLayer.fontSize);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedLayer?.fontSize]);

  /**
   * Two-way text sync — arah 2: canvas inline edit → toolbar text field.
   *
   * Arah 1 sudah jalan: toolbar onChange → setDesignPayload → canvas update realtime.
   *
   * Arah 2 sebelumnya tidak jalan karena useEffect([selectedId]) hanya sync saat
   * layer yang dipilih BERGANTI, bukan saat text layer itu sendiri BERUBAH.
   * Fix: watch selectedLayer?.text secara eksplisit.
   *
   * Chain lengkap saat inline canvas edit selesai (Enter/blur):
   *   cleanup() → onLayersChange (commitLayers) → setDesignPayload
   *   → React re-render → selectedLayer.text berubah → effect ini → setTextFieldValue
   *
   * Guard activeElement: mencegah field di-reset saat user sedang mengetik di toolbar
   * dan ada update lain yang mengubah selectedLayer.text secara bersamaan.
   */
  useEffect(() => {
    if (document.activeElement === textFieldRef.current) return;
    if (selectedLayer?.type === 'text' && selectedLayer.text !== undefined) {
      setTextFieldValue(selectedLayer.text);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedLayer?.text]);

  /**
   * Auto-save ke localStorage setiap kali layers berubah (debounce 1.5 detik).
   *
   * BUG SEBELUMNYA: cleanup useEffect saat unmount hanya clearTimeout — jadi kalau
   * user klik "Lanjut" dalam <1.5 detik setelah edit text, timer di-cancel dan save
   * TIDAK PERNAH terjadi. Image tidak punya masalah ini karena commitLayers dipanggil
   * sekali saat upload, bukan per-keystroke.
   *
   * FIX: ekstrak logika save ke ref (saveRef) agar bisa dipanggil langsung saat
   * unmount (immediate flush) tanpa menunggu timer. Ref membaca dari Zustand.getState()
   * sehingga selalu dapat state terbaru terlepas dari closure.
   */
  const saveRef = useRef(() => {
    try {
      const STORE_KEY = 'booxury-configurator-store';
      const s = useConfiguratorStore.getState();
      const existing = JSON.parse(
        localStorage.getItem(STORE_KEY) ?? '{}',
      ) as Record<string, unknown>;
      localStorage.setItem(
        STORE_KEY,
        JSON.stringify({
          ...existing,
          state: {
            ...((existing.state as Record<string, unknown>) ?? {}),
            designPayload:   s.designPayload,
            base:            s.base,
            finish:          s.finish,
            coverTextureUrl: null,
          },
        }),
      );
    } catch { /* localStorage penuh */ }
  });

  const autoSaveTimerRef = useRef<NodeJS.Timeout | null>(null);
  useEffect(() => {
    if (layers.length === 0) return;
    if (autoSaveTimerRef.current) clearTimeout(autoSaveTimerRef.current);
    autoSaveTimerRef.current = setTimeout(saveRef.current, 1500);
    return () => {
      if (autoSaveTimerRef.current) clearTimeout(autoSaveTimerRef.current);
      // Unmount = navigasi ke halaman lain. Langsung flush ke localStorage
      // agar data text yang baru diketik tidak hilang meski timer belum jalan.
      if (layers.length > 0) saveRef.current();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [layers]);

  // ── DPI check ────────────────────────────────────────────────────────────────
  const checkDpi = (file: File, targetPx: number) =>
    new Promise<{ dpi: number; naturalWidth: number; naturalHeight: number }>(resolve => {
      const url = URL.createObjectURL(file);
      const img = new window.Image();
      img.onload = () => {
        const { naturalWidth, naturalHeight } = img;
        resolve({ dpi: Math.round((naturalWidth / targetPx) * 72), naturalWidth, naturalHeight });
        URL.revokeObjectURL(url);
      };
      img.onerror = () => { URL.revokeObjectURL(url); resolve({ dpi: 0, naturalWidth: 0, naturalHeight: 0 }); };
      img.src = url;
    });

  const handleImageUpload = useCallback(async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const targetMm = base.size === 'A5' ? 148 : base.size === 'B5' ? 176 : 105;
    const { dpi, naturalWidth, naturalHeight } = await checkDpi(file, Math.round((targetMm / 25.4) * 72));
    if (dpi < 100) { setDpiWarning(`❌ Resolusi terlalu rendah (${dpi} DPI). Min 100 DPI.`); return; }
    setDpiWarning(dpi < 300 ? `⚠️ ${dpi} DPI — hasil cetak mungkin kurang tajam` : null);
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const res = await fetch('/api/upload', { method: 'POST', body: fd });
      if (!res.ok) throw new Error('Upload failed');
      const { url } = (await res.json()) as { url: string };
      const scale = Math.min(120 / naturalWidth, activeCanvasWidth / naturalWidth, activeCanvasHeight / naturalHeight);
      const width = naturalWidth * scale;
      const height = naturalHeight * scale;
      const newLayer: EditorLayer = {
        id: crypto.randomUUID(), type: 'image',
        x: (activeCanvasWidth - width) / 2, y: (activeCanvasHeight - height) / 2,
        width, height, src: url, finishEffect: 'none', naturalWidth, naturalHeight,
      };
      const panelLayers = useConfiguratorStore.getState().designPayload[activeCoverSide] as EditorLayer[];
      commitLayers([...panelLayers, newLayer]);
      if (activeCoverSideRef.current === activeCoverSide) setSelectedId(newLayer.id);
    } catch { setDpiWarning('❌ Upload gagal. Coba lagi.'); }
    finally { setUploading(false); }
    if (fileInputRef.current) fileInputRef.current.value = '';
  }, [base.size, activeCoverSide, activeCanvasWidth, activeCanvasHeight, commitLayers]);

  // ── Layer mutations ───────────────────────────────────────────────────────────
  const addText = () => {
    const nl: EditorLayer = {
      id: crypto.randomUUID(), type: 'text',
      x: activeCanvasWidth / 2 - 60, y: activeCanvasHeight / 2 - 20,
      text: 'Klik untuk edit', fontSize, fontFamily, fill: fillColor, finishEffect: 'none',
    };
    commitLayers([...layers, nl]);
    setSelectedId(nl.id);
    setTextEditing(nl.id);
  };

  const deleteSelected = () => {
    if (!selectedId) return;
    commitLayers(layers.filter(l => l.id !== selectedId));
    setSelectedId(null);
    setCropMode(false);
  };

  const applyEffect = (effect: EditorLayer['finishEffect']) => {
    if (!selectedId) return;
    commitLayers(layers.map(l => l.id === selectedId ? { ...l, finishEffect: effect } : l));
  };

  // ── Layer ordering ───────────────────────────────────────────────────────────
  const moveLayerUp = () => {
    if (!selectedId) return;
    const i = layers.findIndex(l => l.id === selectedId);
    if (i >= layers.length - 1) return;
    const next = [...layers];
    [next[i], next[i + 1]] = [next[i + 1], next[i]];
    commitLayers(next);
  };

  const moveLayerDown = () => {
    if (!selectedId) return;
    const i = layers.findIndex(l => l.id === selectedId);
    if (i <= 0) return;
    const next = [...layers];
    [next[i], next[i - 1]] = [next[i - 1], next[i]];
    commitLayers(next);
  };

  const moveLayerToTop = () => {
    if (!selectedId) return;
    const i = layers.findIndex(l => l.id === selectedId);
    if (i < 0) return;
    const next = [...layers];
    next.push(next.splice(i, 1)[0]);
    commitLayers(next);
  };

  const moveLayerToBottom = () => {
    if (!selectedId) return;
    const i = layers.findIndex(l => l.id === selectedId);
    if (i < 0) return;
    const next = [...layers];
    next.unshift(next.splice(i, 1)[0]);
    commitLayers(next);
  };

  // ── Crop ─────────────────────────────────────────────────────────────────────
  const enterCropMode = () => {
    if (!selectedLayer || selectedLayer.type !== 'image') return;
    const nw = selectedLayer.naturalWidth  ?? 100;
    const nh = selectedLayer.naturalHeight ?? 100;
    setPendingCrop(selectedLayer.crop ?? { x: 0, y: 0, width: nw, height: nh });
    setCropMode(true);
  };

  const applyCrop = () => {
    if (!selectedId || !selectedLayer || selectedLayer.type !== 'image' || !pendingCrop) return;
    commitLayers(layers.map(l => l.id === selectedId ? { ...l, crop: pendingCrop } : l));
    setCropMode(false);
    setPendingCrop(null);
  };

  const cancelCrop = () => { setCropMode(false); setPendingCrop(null); };

  // ── Save — tidak perlu login, langsung simpan ke localStorage (seperti Google Forms) ──
  const handleSave = useCallback(async () => {
    setSaving(true);
    setSaved(false);
    try {
      const sr = (
        window as unknown as Record<
          string,
          { toDataURL: (c?: { mimeType?: string; pixelRatio?: number }) => string } | undefined
        >
      ).__booxuryStageRef;
      const thumbnail = sr?.toDataURL({ mimeType: 'image/png', pixelRatio: 0.5 });

      // Simpan ke key yang sama dengan Zustand persist ('booxury-configurator-store'),
      // TANPA coverTextureUrl agar tidak overflow kuota localStorage.
      // Setelah configurator.ts difix (coverTextureUrl dikeluarkan dari partialize),
      // Zustand sudah auto-persist dengan benar. Ini hanya safety net.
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
              designPayload:  currentState.designPayload,
              base:           currentState.base,
              spineWidthMm:   currentState.spineWidthMm,
              finish:         currentState.finish,
              designId:       currentState.designId,
              estimatedPrice: currentState.estimatedPrice,
              coverTextureUrl: null,
            },
          }),
        );
      } catch { /* localStorage penuh — state tetap aman di memori */ }

      // Coba sync ke server di background (opsional, tidak wajib login).
      // 401 diabaikan dengan tenang — design sudah tersimpan lokal di atas.
      fetch('/api/designs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: `Design ${base.size} ${new Date().toLocaleDateString('id-ID')}`,
          baseConfig: base,
          designPayload,
          thumbnail,
          savedAt: new Date().toISOString(),
        }),
      })
        .then(async res => {
          if (res.ok) {
            const data = (await res.json()) as { id: string };
            useConfiguratorStore.getState().setDesignId(data.id);
          }
        })
        .catch(() => { /* server tidak tersedia — design sudah aman di localStorage */ });

      setSaved(true);
      setTimeout(() => setSaved(false), 3000);
    } catch {
      useToastStore.getState().add('Gagal menyimpan. Coba lagi.', 'error');
    } finally {
      setSaving(false);
    }
  }, [base, designPayload]);

  const currentEffect = selectedLayer?.finishEffect ?? 'none';
  const currentEffectLabel = EFFECT_OPTIONS.find(o => o.value === currentEffect)?.label ?? 'Efek';

  // ── Render ────────────────────────────────────────────────────────────────────
  return (
    <div className="flex flex-col overflow-hidden border border-gray-200 bg-white"
         style={{ minHeight: '78vh' }}>

      {/* ──────────────────────────────────────────────────────────────────────
          TOOLBAR STRIP — atas canvas container
      ─────────────────────────────────────────────────────────────────────── */}
      <div className="relative z-20 flex items-center gap-2 px-3 py-2.5 bg-white border-b border-gray-200 shrink-0">

        {/* Tool group: undo / redo / select / text / image */}
        <div className="flex gap-1 p-1 bg-gray-100 rounded-xl shrink-0">
          <ToolBtn active={false} disabled={!canUndo} onClick={undo} title="Undo (Ctrl+Z)">
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 10h10a8 8 0 018 8v2M3 10l6 6m-6-6l6-6" />
            </svg>
          </ToolBtn>
          <ToolBtn active={false} disabled={!canRedo} onClick={redo} title="Redo (Ctrl+Shift+Z)">
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 10H11a8 8 0 00-8 8v2M21 10l-6 6m6-6l-6-6" />
            </svg>
          </ToolBtn>
          <span className="w-px h-7 bg-gray-300 self-center" />
          <ToolBtn active={activeTool === 'select'} onClick={() => setActiveTool('select')} title="Pilih">
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 15l-2 5L9 9l11 4-5 2zm0 0l5 5" />
            </svg>
          </ToolBtn>
          <ToolBtn active={activeTool === 'text'} onClick={addText} title="Tambah Teks">
            <span className="text-sm font-bold">T</span>
          </ToolBtn>
          <ToolBtn active={false} onClick={() => fileInputRef.current?.click()} title="Upload Gambar">
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
            </svg>
          </ToolBtn>
        </div>

        <input ref={fileInputRef} type="file" accept="image/*" className="hidden" onChange={handleImageUpload} />

        <div className="relative flex-1 min-w-0">
          <div
            ref={scrollRef}
            onPointerDown={onSlidePointerDown}
            onPointerMove={onSlidePointerMove}
            onPointerUp={endSlide}
            onPointerLeave={endSlide}
            onPointerCancel={endSlide}
            onClickCapture={onSlideClickCapture}
            onScroll={closeToolbarMenus}
            className="flex items-center gap-2 overflow-x-auto overscroll-x-contain no-scrollbar px-1 cursor-grab active:cursor-grabbing select-none"
            style={{ touchAction: 'pan-x' }}>
            {/* Cover side selector */}
            <div className="relative" ref={sideMenuRef}>
              <button
                onClick={() => setSideMenuOpen(v => !v)}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                  sideMenuOpen ? 'bg-brand-50 border-brand-400 text-brand-700' : 'bg-white border-gray-300 text-gray-600 hover:bg-gray-50'
                }`}
              >
                {activeCoverSide === 'front' ? 'Depan' : activeCoverSide === 'back' ? 'Belakang' : 'Punggung'}
                <svg className="w-3 h-3 text-gray-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                </svg>
              </button>
              {sideMenuOpen && createPortal(
                <div ref={sidePopupRef} style={{ position: 'fixed', top: sidePos.top, left: sidePos.left }} className="bg-white border border-gray-200 rounded-xl shadow-xl z-50 py-1.5 min-w-[9rem] animate-pop-in">
                  {([
                    { key: 'front',  label: 'Depan'    },
                    { key: 'back',   label: 'Belakang' },
                    { key: 'spine',  label: 'Punggung' },
                  ] as const).map(({ key, label }) => (
                    <button
                      key={key}
                      onClick={() => {
                        activeCoverSideRef.current = key;
                        setActiveCoverSide(key);
                        setSideMenuOpen(false);
                        setSelectedId(null);
                      }}
                      className={`w-full text-left text-xs px-3 py-2 hover:bg-gray-50 flex items-center justify-between transition-colors ${
                        activeCoverSide === key ? 'text-brand-600 font-semibold' : 'text-gray-700'
                      }`}
                    >
                      {label}
                      {activeCoverSide === key && (
                        <svg className="w-3.5 h-3.5 text-brand-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M5 13l4 4L19 7" />
                        </svg>
                      )}
                    </button>
                  ))}
                </div>,
                document.body
              )}
            </div>

            {/* Snap */}
            <button
              onClick={() => setSnapEnabled(v => !v)}
              title={snapEnabled ? 'Snap aktif' : 'Snap nonaktif'}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                snapEnabled
                  ? 'bg-brand-700 text-white border-brand-700'
                  : 'bg-white text-gray-500 border-gray-300 hover:bg-gray-50'
              }`}
            >
              <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                  d="M9 3H5a2 2 0 00-2 2v4m6-6h10a2 2 0 012 2v4M9 3v18m0 0h10a2 2 0 002-2V9M9 21H5a2 2 0 01-2-2V9m0 0h18" />
              </svg>
              Snap
            </button>

            {/* Guide lines */}
            <div className="relative" ref={guideMenuRef}>
              <button
                onClick={() => setGuideMenuOpen(v => !v)}
                title="Panduan kanvas"
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                  guideMenuOpen
                    ? 'bg-sky-50 text-sky-700 border-sky-300'
                    : 'bg-white text-gray-600 border-gray-300 hover:bg-gray-50'
                }`}
              >
                <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 5h16M4 12h16M4 19h7" />
                </svg>
                Panduan
                <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                </svg>
              </button>
              {guideMenuOpen && createPortal(
                <div ref={guidePopupRef} style={{ position: 'fixed', top: guidePos.top, left: guidePos.left }} className="bg-white border border-gray-200 rounded-xl shadow-xl z-50 w-56 overflow-hidden animate-pop-in">
                  <div className="px-3 py-2 bg-gray-50 border-b border-gray-100">
                    <span className="font-semibold text-gray-500 tracking-wide uppercase" style={{ fontSize: '10px' }}>Garis Panduan</span>
                  </div>
                  {GUIDE_TOGGLES.map(({ key, label }) => (
                    <GuideRow
                      key={key}
                      label={label}
                      checked={guideVisibility[key]}
                      onChange={v => setGuideVisibility(prev => ({ ...prev, [key]: v }))}
                    />
                  ))}
                </div>,
                document.body
              )}
            </div>

            {/* Spine safety */}
            <div className="flex items-center gap-1.5">
              <button
                onClick={() => setSpineSafetyEnabled(v => !v)}
                title={spineSafetyEnabled ? 'Spine safety aktif' : 'Spine safety nonaktif'}
                className={`flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                  spineSafetyEnabled
                    ? 'bg-purple-50 text-purple-700 border-purple-300'
                    : 'bg-white text-gray-400 border-gray-200 hover:bg-gray-50'
                }`}
              >
                <span className={`relative inline-flex h-4 w-7 shrink-0 rounded-full transition-colors ${spineSafetyEnabled ? 'bg-purple-500' : 'bg-gray-300'}`}>
                  <span className={`absolute top-0.5 h-3 w-3 rounded-full bg-white shadow transition-transform ${spineSafetyEnabled ? 'translate-x-[14px]' : 'translate-x-0.5'}`} />
                </span>
                Spine
              </button>
              {spineSafetyEnabled && (
                <label className="flex items-center gap-1 text-xs text-gray-500">
                  <input
                    type="number" min={0} max={20} step={0.5} value={spineSafetyMarginMm}
                    onChange={e => setSpineSafetyMarginMm(Math.max(0, Math.min(20, Number(e.target.value) || 0)))}
                    className="w-12 rounded-lg border border-gray-300 px-1.5 py-1 text-center text-xs
                              [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none
                              [&::-webkit-inner-spin-button]:appearance-none"
                  />
                  <span>mm</span>
                </label>
              )}
            </div>

            {/* Warna cover */}
            <span className="text-xs text-gray-500 shrink-0 ml-1">Warna:</span>
            <div className="relative" ref={coverColorRef}>
              <button
                onClick={() => setCoverColorOpen(v => !v)}
                className="flex items-center gap-2 px-3 py-1.5 rounded-lg border border-gray-300
                          bg-white text-xs text-gray-700 hover:bg-gray-50 transition-colors
                          focus:outline-none focus:ring-2 focus:ring-brand-400 min-w-[130px]"
              >
                <span className="w-4 h-4 rounded-full border border-black/20 shadow-inner shrink-0"
                      style={{ backgroundColor: finish.coverColor }} />
                <span className="flex-1 text-left">
                  {COVER_COLORS.find(c => c.code.toLowerCase() === finish.coverColor.toLowerCase())?.name ?? 'Pilih warna'}
                </span>
                <svg className="w-3 h-3 text-gray-400 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                </svg>
              </button>
              {coverColorOpen && createPortal(
                <div ref={colorPopupRef} style={{ position: 'fixed', top: colorPos.top, left: colorPos.left }} className="bg-white border border-gray-200 rounded-xl shadow-xl z-50 py-1 min-w-[200px] animate-pop-in">
                  {COVER_COLORS.map(color => {
                    const isSelected = finish.coverColor.toLowerCase() === color.code.toLowerCase();
                    return (
                      <button
                        key={color.code}
                        onClick={() => { setFinish({ coverColor: color.code }); setCoverColorOpen(false); }}
                        className={`w-full flex items-center gap-2.5 px-3 py-2 text-left transition-colors ${
                          isSelected ? 'bg-brand-50 text-brand-700' : 'text-gray-700 hover:bg-gray-50'
                        }`}
                      >
                        <span className="w-5 h-5 rounded-full border border-black/20 shadow-inner shrink-0"
                              style={{ backgroundColor: color.code }} />
                        <span className="flex-1 min-w-0">
                          <span className="block text-xs font-medium truncate">{color.name}</span>
                          <span className="block text-[10px] text-gray-400 truncate">{color.desc}</span>
                        </span>
                        {isSelected && (
                          <svg className="w-3.5 h-3.5 text-brand-600 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M5 13l4 4L19 7" />
                          </svg>
                        )}
                      </button>
                    );
                  })}
                </div>,
                document.body
              )}
            </div>
          </div>

        </div>

        {/* Save — ml-auto */}
        <button
          onClick={handleSave}
          disabled={saving}
          className="flex items-center gap-2 px-4 py-2 bg-brand-700 text-white rounded-xl
                     text-sm font-bold hover:bg-brand-900 disabled:opacity-50 transition-colors shrink-0"
        >
          {saving ? (
            <>
              <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
              Menyimpan...
            </>
          ) : saved ? (
            <>
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
              </svg>
              Tersimpan!
            </>
          ) : (
            <>
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                  d="M8 7H5a2 2 0 00-2 2v9a2 2 0 002 2h14a2 2 0 002-2V9a2 2 0 00-2-2h-3m-1 4l-3 3m0 0l-3-3m3 3V4" />
              </svg>
              Simpan Design
            </>
          )}
        </button>
      </div>

      {/* ──────────────────────────────────────────────────────────────────────
          CANVAS AREA — fills remaining height, all floats live inside here
      ─────────────────────────────────────────────────────────────────────── */}
      <div className="relative flex-1 bg-gray-100 overflow-x-auto">

        {/* ── Floating tools panel — layer controls, top-left ── */}
        {selectedLayer && (
          <div
            className="absolute top-2 left-2 z-30 rounded-xl border border-brand-200
                       bg-white/95 backdrop-blur-sm shadow-lg p-3 space-y-2"
            style={{ maxWidth: 'min(340px, calc(100% - 5rem))' }}
          >
            <div className="flex items-center gap-2 flex-wrap">

              {/* Text controls */}
              {selectedLayer.type === 'text' && (
                <>
                  <select
                    value={fontFamily}
                    onChange={e => {
                      setFontFamily(e.target.value);
                      commitLayers(layers.map(l => l.id === selectedId ? { ...l, fontFamily: e.target.value } : l));
                    }}
                    className="text-xs border border-brand-300 rounded-lg px-2 py-1 bg-white max-w-[120px]"
                  >
                    {FONT_LIST.map(f => <option key={f} value={f}>{f}</option>)}
                  </select>

                  <div className="flex items-center border border-brand-300 rounded-lg overflow-hidden bg-white">
                    <button onClick={() => { const s = Math.max(1, fontSize-1); setFontSize(s); commitLayers(layers.map(l => l.id===selectedId ? {...l, fontSize:s} : l)); }}
                      className="px-2 py-1 text-brand-700 hover:bg-brand-100 transition-colors text-sm font-bold select-none">−</button>
                    <input type="number" value={fontSize}
                      className="w-12 text-xs text-center py-1 focus:outline-none bg-transparent border-0 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                      onChange={e => { const raw=Number(e.target.value); if(!isNaN(raw)&&raw>0){setFontSize(raw);setDesignPayload({ [activeCoverSide]: layers.map(l => l.id === selectedId ? { ...l, fontSize: raw } : l) as KonvaLayer[] }); }}}
                      onBlur={e => { const c=Math.max(1,Math.min(500,Number(e.target.value)||fontSize)); setFontSize(c); commitLayers(layers.map(l=>l.id===selectedId?{...l,fontSize:c}:l)); }}
                    />
                    <button onClick={() => { const s=Math.min(500,fontSize+1); setFontSize(s); commitLayers(layers.map(l=>l.id===selectedId?{...l,fontSize:s}:l)); }}
                      className="px-2 py-1 text-brand-700 hover:bg-brand-100 transition-colors text-sm font-bold select-none">+</button>
                  </div>
                  <span className="text-xs text-gray-500">px</span>

                  <div className="relative" ref={colorPickerRef}>
                    <button onClick={() => setColorPickerOpen(v => !v)}
                      className="flex items-center gap-1.5 px-2 py-1 rounded-lg border border-brand-300 bg-white text-xs hover:bg-gray-50 transition-colors">
                      <span className="w-3.5 h-3.5 rounded-sm border border-gray-300 shrink-0" style={{ backgroundColor: fillColor }} />
                      Warna
                      <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                      </svg>
                    </button>
                    {colorPickerOpen && (
                      <ColorPickerCard
                        value={fillColor}
                        onChange={c => { setFillColor(c); commitLayers(layers.map(l => l.id===selectedId ? {...l, fill:c} : l)); }}
                        onClose={() => setColorPickerOpen(false)}
                      />
                    )}
                  </div>
                </>
              )}

              {/* Image controls */}
              {selectedLayer.type === 'image' && (
                <>
                  <button onClick={enterCropMode}
                    className="text-xs px-2.5 py-1 rounded-lg border bg-sky-50 text-sky-700 border-sky-200 hover:bg-sky-100 transition-colors flex items-center gap-1">
                    Potong
                  </button>
                  <button onClick={() => setLockImageRatio(v => !v)}
                    title={lockImageRatio ? 'Rasio terkunci' : 'Rasio bebas'}
                    className={`text-xs px-2.5 py-1 rounded-lg border transition-colors flex items-center gap-1 ${lockImageRatio ? 'bg-brand-100 text-brand-700 border-brand-300 font-semibold' : 'bg-white text-gray-500 border-gray-300'}`}>
                    {lockImageRatio ? 'Kunci' : 'Bebas'} Rasio
                  </button>
                </>
              )}

              {/* Effects */}
              <div className="relative" ref={effectMenuRef}>
                <button onClick={() => setEffectsMenuOpen(v => !v)}
                  className="flex items-center gap-1 text-xs px-2.5 py-1 rounded-lg border bg-amber-50 text-amber-700 border-amber-200 hover:bg-amber-100 transition-colors">
                  <span>{currentEffectLabel}</span>
                  <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                  </svg>
                </button>
                {effectsMenuOpen && (
                  <div className="absolute top-full left-0 mt-1 bg-white border border-gray-200 rounded-xl shadow-xl z-50 py-1.5 min-w-[9rem] animate-pop-in">
                    {EFFECT_OPTIONS.map(({ value, label }) => {
                      const isCurrent = currentEffect === value;
                      return (
                        <button key={value} onClick={() => { applyEffect(value); setEffectsMenuOpen(false); }}
                          className={`w-full text-left text-xs px-3 py-2 hover:bg-gray-50 flex items-center justify-between transition-colors ${isCurrent ? 'text-brand-600 font-semibold' : 'text-gray-700'}`}>
                          {label}
                          {isCurrent && <svg className="w-3.5 h-3.5 text-brand-600" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M5 13l4 4L19 7" /></svg>}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Layer ordering */}
              <div className="relative" ref={layerMenuRef}>
                <button onClick={() => setLayerMenuOpen(v => !v)}
                  className="flex items-center gap-1 text-xs px-2.5 py-1 rounded-lg border bg-white text-gray-600 border-gray-300 hover:bg-gray-100 transition-colors">
                  <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h7" />
                  </svg>
                  Layer
                  <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                  </svg>
                </button>
                {layerMenuOpen && (
                  <div className="absolute top-full left-0 mt-1 bg-white border border-gray-200 rounded-xl shadow-xl z-50 py-1.5 min-w-[10.5rem] animate-pop-in">
                    {[
                      { label: 'Paling Depan',   icon: '⤒', action: moveLayerToTop    },
                      { label: 'Maju Satu',       icon: '↑', action: moveLayerUp       },
                      { label: 'Mundur Satu',     icon: '↓', action: moveLayerDown     },
                      { label: 'Paling Belakang', icon: '⤓', action: moveLayerToBottom },
                    ].map(({ label, icon, action }) => (
                      <button key={label} onClick={() => { action(); setLayerMenuOpen(false); }}
                        className="w-full text-left text-xs px-3 py-2 hover:bg-gray-50 flex items-center gap-2 transition-colors">
                        <span className="w-4 text-center text-gray-500">{icon}</span>
                        {label}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Delete */}
              <button onClick={deleteSelected} title="Hapus"
                className="ml-auto text-red-500 hover:text-red-700 transition-colors p-1">
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                    d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                </svg>
              </button>
            </div>

            {/* Text field */}
            {selectedLayer.type === 'text' && (
              <div className="flex items-center gap-2">
                <label className="text-xs font-medium text-brand-600 shrink-0">Teks</label>
                <input
                  ref={textFieldRef}
                  type="text"
                  value={textFieldValue}
                  placeholder="Tulis teks di sini…"
                  className="flex-1 text-sm border border-brand-300 rounded-lg px-3 py-1.5
                             focus:outline-none focus:ring-2 focus:ring-brand-400
                             focus:border-transparent bg-white transition"
                  onFocus={e => e.currentTarget.select()}
                  onChange={e => {
                    const v = e.target.value;
                    const next = layers.map(l => l.id === selectedId ? { ...l, text: v } : l);
                    setTextFieldValue(v);
                    setDesignPayload({ [activeCoverSideRef.current ?? 'front']: next as unknown as KonvaLayer[] });
                    persistDesignNow(next);
                  }}
                  onBlur={e => {
                    commitLayers(layers.map(l => l.id === selectedId ? { ...l, text: e.target.value } : l));
                  }}
                />
              </div>
            )}
          </div>
        )}

        {/* ── Upload / DPI notifications — top-right ── */}
        {(uploading || dpiWarning) && (
          <div className="absolute top-2 right-2 z-30 flex flex-col gap-1.5 items-end">
            {uploading && (
              <span className="text-sm text-brand-700 animate-pulse bg-white/90 backdrop-blur-sm
                               px-3 py-1.5 rounded-lg border border-brand-200 shadow-sm">
                Mengunggah...
              </span>
            )}
            {dpiWarning && (
              <span className={`text-xs px-3 py-1.5 rounded-lg border shadow-sm ${
                dpiWarning.startsWith('❌') ? 'bg-red-100 text-red-700 border-red-200' : 'bg-amber-100 text-amber-700 border-amber-200'
              }`}>
                {dpiWarning}
              </span>
            )}
          </div>
        )}

        {/* ── Floating crop confirm bar — bottom center ── */}
        {cropMode && selectedLayer?.type === 'image' && (
          <div className="absolute bottom-12 left-2 right-16 z-30 flex items-center gap-3 px-3 py-2.5
                          bg-sky-50 border border-sky-200 rounded-xl shadow-md">
            <span className="text-xs text-sky-700 font-semibold">
              Seret sudut / tepi untuk mengatur area potong
            </span>
            <div className="ml-auto flex gap-2">
              <button onClick={applyCrop}
                className="px-4 py-1.5 bg-sky-600 text-white rounded-lg hover:bg-sky-700 text-xs font-semibold transition-colors">
                Terapkan
              </button>
              <button onClick={cancelCrop}
                className="px-4 py-1.5 bg-white text-gray-600 border border-gray-300 rounded-lg hover:bg-gray-100 text-xs transition-colors">
                Batal
              </button>
            </div>
          </div>
        )}

        {/* ── Canvas stage — centered ── */}
        <div className="flex justify-center items-start p-6 min-w-fit">
          <KonvaStage
            key={`${activeCoverSide}-${activeCanvasWidth}-${activeCanvasHeight}`}
            ref={stageHandleRef}
            onScaleChange={scale => setZoomPct(Math.round(scale * 100))}
            layers={layers}
            canvasWidth={activeCanvasWidth}
            canvasHeight={activeCanvasHeight}
            bleedPx={bleedPx}
            safeAreaPx={safeAreaPx}
            snapThresholdPx={snapThresholdPx}
            snapEnabled={snapEnabled}
            guideVisibility={guideVisibility}
            spineSafetyEnabled={spineSafetyEnabled}
            spineSafetyMarginPx={spineSafetyMarginPx}
            selectedId={selectedId}
            onSelect={id => { setSelectedId(id); if (!id) setCropMode(false); }}
            onLayersChange={commitLayers}
            textEditing={textEditing}
            onTextEditEnd={() => setTextEditing(null)}
            fontFamily={fontFamily}
            fontSize={fontSize}
            fillColor={fillColor}
            lockImageRatio={lockImageRatio}
            cropLayerId={cropMode ? selectedId : null}
            onCropChange={setPendingCrop}
            onFontSizeChange={s => setFontSize(s)}
            onTextLiveChange={(layerId, text) => {
              const next = layers.map(l => l.id === layerId ? { ...l, text } : l);
              setDesignPayload({ [activeCoverSideRef.current ?? 'front']: next as unknown as KonvaLayer[] });
            }}
          />
        </div>

        {/* ── Floating zoom — BOTTOM LEFT ── */}
        <div className="absolute bottom-3 right-3 z-30 flex items-center border border-gray-300 rounded-lg overflow-hidden bg-white shadow-md">
          <button
            onClick={() => stageHandleRef.current?.zoomOut()}
            title="Zoom out"
            className="px-2.5 py-1.5 text-gray-600 hover:bg-gray-100 transition-colors text-sm font-bold select-none border-r border-gray-300"
          >
            −
          </button>
          <button
            onClick={() => { stageHandleRef.current?.resetZoom(); setZoomPct(100); }}
            title="Reset zoom"
            className="px-3 py-1.5 text-xs text-gray-600 hover:bg-gray-100 transition-colors min-w-[52px] text-center select-none border-r border-gray-300"
          >
            {zoomPct}%
          </button>
          <button
            onClick={() => stageHandleRef.current?.zoomIn()}
            title="Zoom in"
            className="px-2.5 py-1.5 text-gray-600 hover:bg-gray-100 transition-colors text-sm font-bold select-none"
          >
            +
          </button>
        </div>

      </div>

      {/* ── Info strip ── */}
      <p className="shrink-0 px-4 py-1.5 border-t border-gray-100 bg-white text-xs text-gray-400 text-center">
        {canvas.label} · bleed {coverPreset.bleedMm}mm · safe area {coverPreset.safeAreaMm}mm dari trim
        {' '}· Klik teks untuk edit · Delete untuk hapus
      </p>

    </div>
  );
}


// ── Switch toggle ─────────────────────────────────────────────────────────
function Switch({ checked, onChange }: { checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <button
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${
        checked ? 'bg-brand-600' : 'bg-gray-300'
      }`}
    >
      <span
        className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow transition-transform ${
          checked ? 'translate-x-[18px]' : 'translate-x-[3px]'
        }`}
      />
    </button>
  );
}

// ── Guide row (label + switch) ──────────────────────────────────────────────
function GuideRow({
  label,
  description,
  checked,
  onChange,
}: {
  label: string;
  description?: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <div className="px-3 py-2.5 flex items-center justify-between gap-4 border-b border-gray-100 last:border-0">
      <div>
        <span className="text-xs text-gray-700">{label}</span>
        {description && (
          <p className="text-[10px] text-gray-400 leading-tight mt-0.5">{description}</p>
        )}
      </div>
      <Switch checked={checked} onChange={onChange} />
    </div>
  );
}

// ── Toolbar button ──────────────────────────────────────────────────────────
function ToolBtn({
  active, onClick, children, title, disabled,
}: {
  active: boolean; onClick: () => void; children: React.ReactNode; title: string; disabled?: boolean;
}) {
  return (
    <button
      onClick={onClick}
      title={title}
      disabled={disabled}
      className={`w-9 h-9 rounded-lg flex items-center justify-center transition-colors
                  disabled:opacity-30 disabled:cursor-not-allowed ${
        active ? 'bg-brand-700 text-white shadow' : 'text-gray-600 hover:bg-gray-200'
      }`}
    >
      {children}
    </button>
  );
}
