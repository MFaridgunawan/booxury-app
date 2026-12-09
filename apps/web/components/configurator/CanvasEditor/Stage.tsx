'use client';
import { useEffect, useRef, useCallback, useState, forwardRef, useImperativeHandle } from 'react';
import type { EditorLayer } from './index';
import { applyImageEffect, applyTextEffect } from './artworkEffects';
import { useConfiguratorStore } from '../../../lib/stores/configurator';
import type { GuideVisibility } from '../../../lib/coverLayout';

/** Handle untuk zoom control dari parent (index.tsx). */
export interface StageHandle {
  zoomIn:    () => void;
  zoomOut:   () => void;
  resetZoom: () => void;
  getScale:  () => number;
}

interface Props {
  layers: EditorLayer[];
  canvasWidth: number;
  canvasHeight: number;
  bleedPx?: number;
  safeAreaPx?: number;
  snapThresholdPx?: number;
  snapEnabled?: boolean;
  guideVisibility?: GuideVisibility;
  spineSafetyEnabled?: boolean;
  spineSafetyMarginPx?: number;
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  onLayersChange: (layers: EditorLayer[]) => void;
  textEditing: string | null;
  onTextEditEnd: () => void;
  fontFamily: string;
  fontSize: number;
  fillColor: string;
  /** When true, image transformer locks aspect ratio (feature #1). */
  lockImageRatio?: boolean;
  /** Non-null = this image layer is being cropped; Stage shows crop overlay. */
  cropLayerId?: string | null;
  /** Called whenever the crop handle moves; parent stores pendingCrop. */
  onCropChange?: (crop: { x: number; y: number; width: number; height: number }) => void;
  /** Called when text transformer resize changes font size. */
  onFontSizeChange?: (size: number) => void;
  /** Called on every keystroke during inline canvas text editing — for real-time toolbar sync. */
  onTextLiveChange?: (layerId: string, text: string) => void;
  /** Called when stage scale changes (zoom in/out) — untuk update indikator zoom di toolbar. */
  onScaleChange?: (scale: number) => void;
}

// Handle size in px (square handle knobs)
const HS = 8;
// Minimum crop dimension in display px
const MIN_CROP = 20;

const KonvaStage = forwardRef<StageHandle, Props>(function KonvaStage({
  layers,
  canvasWidth,
  canvasHeight,
  bleedPx = 0,
  safeAreaPx = 0,
  snapThresholdPx = 6,
  snapEnabled = true,
  guideVisibility,
  spineSafetyEnabled = false,
  spineSafetyMarginPx = 0,
  selectedId,
  onSelect,
  onLayersChange,
  onTextEditEnd,
  lockImageRatio = true,
  cropLayerId,
  onCropChange,
  onFontSizeChange,
  onTextLiveChange,
  onScaleChange,
}: Props, ref) {
  const containerRef = useRef<HTMLDivElement>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const stageRef          = useRef<any>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const contentLayerRef   = useRef<any>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const transformerRef    = useRef<any>(null);
  /**
   * Transformer sits in its own layer so its handles always render above
   * every content node. Fixes the "transformer covered by image" bug.
   */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const trLayerRef        = useRef<any>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const backgroundLayerRef = useRef<any>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const backgroundRectRef  = useRef<any>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const guideLayerRef     = useRef<any>(null);
  /**
   * Crop overlay layer — rebuilt every time cropLayerId changes.
   * Contains: 4 dark mask rects, grid lines, border rect, 8 handle rects,
   * and a transparent "body" rect for moving the entire crop area.
   */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const cropOverlayLayerRef = useRef<any>(null);

  const guideVisibilityRef      = useRef<GuideVisibility | undefined>(guideVisibility);
  const snapEnabledRef          = useRef<boolean>(snapEnabled);
  const spineSafetyEnabledRef   = useRef<boolean>(spineSafetyEnabled);
  const spineSafetyMarginPxRef  = useRef<number>(spineSafetyMarginPx);
  const lockImageRatioRef       = useRef<boolean>(lockImageRatio);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const konvaLibRef             = useRef<any>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const nodesMapRef             = useRef<Map<string, any>>(new Map());

  const layersRef           = useRef<EditorLayer[]>(layers);
  const selectedIdRef       = useRef<string | null>(selectedId);
  const onLayersChangeRef   = useRef(onLayersChange);
  const onSelectRef         = useRef(onSelect);
  const onCropChangeRef     = useRef(onCropChange);
  const onFontSizeChangeRef    = useRef(onFontSizeChange);
  const onTextLiveChangeRef    = useRef(onTextLiveChange);
  const onScaleChangeRef       = useRef(onScaleChange);
  const imgCache            = useRef<Record<string, HTMLImageElement>>({});
  const isMountedRef        = useRef(true);
  const prevCropLayerIdRef  = useRef<string | null>(null);

  const coverColor = useConfiguratorStore(state => state.finish.coverColor);

  /**
   * Flag yang di-set ke true setelah Konva selesai load (async import + setup).
   * Tujuan: memicu React re-render sehingga semua effects (termasuk layersRef.current
   * update dari initDoneRef di index.tsx) sudah jalan sebelum syncLayersToStage
   * dipanggil untuk pertama kali.
   *
   * Race condition tanpa flag ini:
   *   Konva init → syncLayersToStage() → layersRef.current = [] (belum diupdate) → blank
   *
   * Dengan flag:
   *   Konva init → setKonvaReady(true) → React re-render → SEMUA effects jalan
   *   (termasuk initDoneRef yg load localStorage → setDesignPayload → layersRef.current = [MY NOTEBOOK])
   *   → useEffect([konvaReady, layers]) → syncLayersToStage() → text nodes dibuat ✅
   */
  const [konvaReady, setKonvaReady] = useState(false);

  // ── Keep refs current ─────────────────────────────────────────────────────
  useEffect(() => { layersRef.current           = layers;          }, [layers]);
  useEffect(() => { selectedIdRef.current       = selectedId;      }, [selectedId]);
  useEffect(() => { onLayersChangeRef.current   = onLayersChange;  }, [onLayersChange]);
  useEffect(() => { onSelectRef.current         = onSelect;        }, [onSelect]);
  useEffect(() => { onCropChangeRef.current     = onCropChange;    }, [onCropChange]);
  useEffect(() => { onFontSizeChangeRef.current    = onFontSizeChange;  }, [onFontSizeChange]);
  useEffect(() => { onTextLiveChangeRef.current    = onTextLiveChange;  }, [onTextLiveChange]);
  useEffect(() => { onScaleChangeRef.current       = onScaleChange;     }, [onScaleChange]);

  /**
   * Helper zoom: clamp scale, apply ke stage, dan notify parent.
   * pivot opsional — kalau undefined, zoom dilakukan relatif ke tengah stage.
   */
  const doZoom = useCallback((newScale: number, pivot?: { x: number; y: number }) => {
    const stage = stageRef.current;
    if (!stage) return;
    const clamped  = Math.max(0.15, Math.min(8, newScale));
    const oldScale = stage.scaleX();
    const cx = pivot ?? { x: stage.width() / 2, y: stage.height() / 2 };
    const pointTo  = { x: (cx.x - stage.x()) / oldScale, y: (cx.y - stage.y()) / oldScale };
    stage.scale({ x: clamped, y: clamped });
    stage.position({ x: cx.x - pointTo.x * clamped, y: cx.y - pointTo.y * clamped });
    stage.batchDraw();
    onScaleChangeRef.current?.(clamped);
  }, []);

  /** Expose zoom control ke parent via ref. */
  useImperativeHandle(ref, () => ({
    zoomIn:    () => { const s = stageRef.current; if (s) doZoom(s.scaleX() * 1.2); },
    zoomOut:   () => { const s = stageRef.current; if (s) doZoom(s.scaleX() / 1.2); },
    resetZoom: () => {
      const s = stageRef.current;
      if (!s) return;
      s.scale({ x: 1, y: 1 });
      s.position({ x: 0, y: 0 });
      s.batchDraw();
      onScaleChangeRef.current?.(1);
    },
    getScale: () => stageRef.current?.scaleX() ?? 1,
  }), [doZoom]);
  useEffect(() => { lockImageRatioRef.current   = lockImageRatio;  }, [lockImageRatio]);

  useEffect(() => {
    guideVisibilityRef.current    = guideVisibility;
    snapEnabledRef.current        = snapEnabled;
    spineSafetyEnabledRef.current = spineSafetyEnabled;
    spineSafetyMarginPxRef.current= spineSafetyMarginPx;
    redrawGuides();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [guideVisibility, snapEnabled, spineSafetyEnabled, spineSafetyMarginPx]);

  // Immediately update transformer keepRatio when toggle changes
  useEffect(() => {
    const tr      = transformerRef.current;
    const trLayer = trLayerRef.current;
    if (!tr) return;
    const selLayer = layersRef.current.find(l => l.id === selectedIdRef.current);
    if (selLayer?.type === 'image') {
      tr.keepRatio(lockImageRatio);
      if (trLayer) trLayer.batchDraw();
    }
  }, [lockImageRatio]);

  // ── 3D texture sync — excludes guides, transformer, crop overlay ──────────
  // ── Crop overlay — manual 8-handle approach (Canva / Word style) ──────────
  /**
   * Root cause of the previous broken crop:
   *   1. Konva does NOT fire pointer events on a Rect with fill:'transparent'.
   *      Only the stroke edge was interactive, so the interior of cropRect and
   *      the Transformer handles inside the transparent area didn't respond.
   *   2. The content trLayer was still visible, so its handles overlapped with
   *      the crop overlay handles and intercepted clicks.
   *
   * New approach:
   *   - Content trLayer is HIDDEN while crop overlay is active.
   *   - Image node is set to non-draggable so it doesn't interfere.
   *   - 4 semi-transparent Rect nodes cover the masked-out region (no compositing).
   *   - 8 small square handles (fill: white, stroke: gray) are plain draggable Rects.
   *   - A thin-opacity body rect lets the user drag the entire crop area.
   *   - Everything uses explicit x/y positions with no scale transforms.
   */
  useEffect(() => {
    // ── Cleanup previous overlay ──────────────────────────────────────────
    if (cropOverlayLayerRef.current) {
      cropOverlayLayerRef.current.destroy();
      cropOverlayLayerRef.current = null;
    }

    const prevId = prevCropLayerIdRef.current;
    prevCropLayerIdRef.current = cropLayerId ?? null;

    // Exiting crop mode → restore image node + content transformer
    if (!cropLayerId && prevId) {
      // Restore content transformer visibility
      const trLayer = trLayerRef.current;
      if (trLayer) trLayer.visible(true);

      // Restore image draggability
      const prevNode = nodesMapRef.current.get(prevId);
      if (prevNode) prevNode.draggable(true);

      // Revert image to its stored crop value
      const layerData = layersRef.current.find(l => l.id === prevId);
      const imageNode = nodesMapRef.current.get(prevId);
      if (imageNode && layerData?.type === 'image') {
        if (layerData.crop) {
          imageNode.crop(layerData.crop);
        } else {
          const imgEl = imageNode.image?.() as HTMLImageElement | undefined;
          imageNode.crop({
            x: 0, y: 0,
            width:  imgEl?.naturalWidth  || 9999,
            height: imgEl?.naturalHeight || 9999,
          });
        }
        contentLayerRef.current?.batchDraw();
      }
      return;
    }

    if (!cropLayerId) return;

    const K     = konvaLibRef.current;
    const stage = stageRef.current;
    if (!K || !stage) return;

    const layerData = layersRef.current.find(l => l.id === cropLayerId);
    const imageNode = nodesMapRef.current.get(cropLayerId);
    if (!layerData || !imageNode || layerData.type !== 'image') return;

    // ── Hide content transformer so it doesn't intercept crop handle events
    const trLayer = trLayerRef.current;
    if (trLayer) trLayer.visible(false);

    // Prevent the image from being dragged while cropping
    imageNode.draggable(false);

    // ── Image metrics in absolute stage coords ─────────────────────────────
    const imgAbsPos   = imageNode.absolutePosition();
    const imgDisplayW = imageNode.width();
    const imgDisplayH = imageNode.height();
    const nw = layerData.naturalWidth  || imgDisplayW || 1;
    const nh = layerData.naturalHeight || imgDisplayH || 1;

    // ── Initial crop state (display px, relative to imgAbsPos) ────────────
    // Mutable state shared across all handle event handlers
    const state = {
      cx: 0,
      cy: 0,
      cw: imgDisplayW,
      ch: imgDisplayH,
    };
    if (layerData.crop) {
      const sx = imgDisplayW / nw;
      const sy = imgDisplayH / nh;
      state.cx = (layerData.crop.x      ?? 0)  * sx;
      state.cy = (layerData.crop.y      ?? 0)  * sy;
      state.cw = (layerData.crop.width  ?? nw) * sx;
      state.ch = (layerData.crop.height ?? nh) * sy;
    }

    // ── Build overlay layer ────────────────────────────────────────────────
    const overlayLayer = new K.Layer();
    stage.add(overlayLayer);
    cropOverlayLayerRef.current = overlayLayer;

    const FILL_MASK = 'rgba(0,0,0,0.55)';

    // 4 dark rects that cover the area OUTSIDE the crop window
    const maskTop    = new K.Rect({ fill: FILL_MASK, listening: false });
    const maskBottom = new K.Rect({ fill: FILL_MASK, listening: false });
    const maskLeft   = new K.Rect({ fill: FILL_MASK, listening: false });
    const maskRight  = new K.Rect({ fill: FILL_MASK, listening: false });
    overlayLayer.add(maskTop, maskBottom, maskLeft, maskRight);

    // Crop border (visual only)
    const cropBorder = new K.Rect({
      stroke: 'white', strokeWidth: 1.5, fill: null, listening: false,
    });
    overlayLayer.add(cropBorder);

    // Rule-of-thirds grid inside crop area
    const gridLines: any[] = []; // eslint-disable-line @typescript-eslint/no-explicit-any
    for (let i = 0; i < 4; i++) {
      gridLines.push(new K.Line({ stroke: 'rgba(255,255,255,0.35)', strokeWidth: 1, listening: false }));
    }
    gridLines.forEach(l => overlayLayer.add(l));

    // ── Helper: recompute absolute position of each handle anchor ─────────
    const anchorAbs = () => {
      const { cx, cy, cw, ch } = state;
      const ax = imgAbsPos.x + cx;
      const ay = imgAbsPos.y + cy;
      return {
        tl: { x: ax,        y: ay        },
        tr: { x: ax + cw,   y: ay        },
        bl: { x: ax,        y: ay + ch   },
        br: { x: ax + cw,   y: ay + ch   },
        tm: { x: ax + cw/2, y: ay        },
        bm: { x: ax + cw/2, y: ay + ch   },
        lm: { x: ax,        y: ay + ch/2 },
        rm: { x: ax + cw,   y: ay + ch/2 },
      };
    };

    // ── Helper: redraw all visual elements from current state ──────────────
    const updateVisuals = () => {
      const { cx, cy, cw, ch } = state;
      const ax = imgAbsPos.x + cx;
      const ay = imgAbsPos.y + cy;

      // 4 mask rects
      maskTop.setAttrs({
        x: imgAbsPos.x, y: imgAbsPos.y,
        width: imgDisplayW, height: cy,
      });
      maskBottom.setAttrs({
        x: imgAbsPos.x, y: ay + ch,
        width: imgDisplayW, height: Math.max(0, imgDisplayH - cy - ch),
      });
      maskLeft.setAttrs({
        x: imgAbsPos.x, y: ay,
        width: cx, height: ch,
      });
      maskRight.setAttrs({
        x: ax + cw, y: ay,
        width: Math.max(0, imgDisplayW - cx - cw), height: ch,
      });

      // Crop border
      cropBorder.setAttrs({ x: ax, y: ay, width: cw, height: ch });

      // Grid lines
      gridLines[0].points([ax + cw/3, ay,       ax + cw/3,     ay + ch]);
      gridLines[1].points([ax + 2*cw/3, ay,     ax + 2*cw/3,   ay + ch]);
      gridLines[2].points([ax,        ay + ch/3, ax + cw,       ay + ch/3]);
      gridLines[3].points([ax,        ay + 2*ch/3, ax + cw,     ay + 2*ch/3]);

      // Handle positions
      const anch = anchorAbs();
      Object.entries(anch).forEach(([id, pos]) => {
        const h = handleMap[id];
        if (h) h.position({ x: pos.x - HS/2, y: pos.y - HS/2 });
      });

      // Body rect (for moving entire crop)
      bodyRect.setAttrs({ x: ax, y: ay, width: cw, height: ch });

      overlayLayer.batchDraw();
    };

    // ── Helper: compute and emit natural-pixel crop from current state ─────
    const emitCrop = () => {
      const { cx, cy, cw, ch } = state;
      const naturalCrop = {
        x:      Math.max(0, Math.round(cx * (nw / imgDisplayW))),
        y:      Math.max(0, Math.round(cy * (nh / imgDisplayH))),
        width:  Math.max(1, Math.round(cw * (nw / imgDisplayW))),
        height: Math.max(1, Math.round(ch * (nh / imgDisplayH))),
      };
      imageNode.crop(naturalCrop);
      contentLayerRef.current?.batchDraw();
      onCropChangeRef.current?.(naturalCrop);
    };

    // ── Body rect: drag to move entire crop area ───────────────────────────
    const bodyRect = new K.Rect({
      x: imgAbsPos.x + state.cx, y: imgAbsPos.y + state.cy,
      width: state.cw, height: state.ch,
      fill: 'rgba(255,255,255,0.01)', // tiny opacity = captures events
      draggable: true,
    });
    bodyRect.dragBoundFunc((pos: { x: number; y: number }) => ({
      x: Math.max(imgAbsPos.x, Math.min(imgAbsPos.x + imgDisplayW - state.cw, pos.x)),
      y: Math.max(imgAbsPos.y, Math.min(imgAbsPos.y + imgDisplayH - state.ch, pos.y)),
    }));
    bodyRect.on('dragmove', () => {
      state.cx = bodyRect.x() - imgAbsPos.x;
      state.cy = bodyRect.y() - imgAbsPos.y;
      updateVisuals();
      emitCrop();
    });
    overlayLayer.add(bodyRect);

    // ── 8 Handles ─────────────────────────────────────────────────────────
    const handleMap: Record<string, any> = {}; // eslint-disable-line @typescript-eslint/no-explicit-any

    const HANDLE_DEFS: Array<{
      id: string;
      cursor: string;
      onDrag: (relX: number, relY: number) => void;
    }> = [
      {
        id: 'tl', cursor: 'nw-resize',
        onDrag: (rx, ry) => {
          const newX = Math.max(0, Math.min(state.cx + state.cw - MIN_CROP, rx));
          const newY = Math.max(0, Math.min(state.cy + state.ch - MIN_CROP, ry));
          state.cw += (state.cx - newX);
          state.ch += (state.cy - newY);
          state.cx  = newX;
          state.cy  = newY;
        },
      },
      {
        id: 'tr', cursor: 'ne-resize',
        onDrag: (rx, ry) => {
          state.cw = Math.max(MIN_CROP, Math.min(imgDisplayW - state.cx, rx - state.cx));
          const newY = Math.max(0, Math.min(state.cy + state.ch - MIN_CROP, ry));
          state.ch += (state.cy - newY);
          state.cy  = newY;
        },
      },
      {
        id: 'bl', cursor: 'sw-resize',
        onDrag: (rx, ry) => {
          const newX = Math.max(0, Math.min(state.cx + state.cw - MIN_CROP, rx));
          state.cw += (state.cx - newX);
          state.cx  = newX;
          state.ch  = Math.max(MIN_CROP, Math.min(imgDisplayH - state.cy, ry - state.cy));
        },
      },
      {
        id: 'br', cursor: 'se-resize',
        onDrag: (rx, ry) => {
          state.cw = Math.max(MIN_CROP, Math.min(imgDisplayW - state.cx, rx - state.cx));
          state.ch = Math.max(MIN_CROP, Math.min(imgDisplayH - state.cy, ry - state.cy));
        },
      },
      {
        id: 'tm', cursor: 'n-resize',
        onDrag: (_rx, ry) => {
          const newY = Math.max(0, Math.min(state.cy + state.ch - MIN_CROP, ry));
          state.ch += (state.cy - newY);
          state.cy  = newY;
        },
      },
      {
        id: 'bm', cursor: 's-resize',
        onDrag: (_rx, ry) => {
          state.ch = Math.max(MIN_CROP, Math.min(imgDisplayH - state.cy, ry - state.cy));
        },
      },
      {
        id: 'lm', cursor: 'w-resize',
        onDrag: (rx, _ry) => {
          const newX = Math.max(0, Math.min(state.cx + state.cw - MIN_CROP, rx));
          state.cw += (state.cx - newX);
          state.cx  = newX;
        },
      },
      {
        id: 'rm', cursor: 'e-resize',
        onDrag: (rx, _ry) => {
          state.cw = Math.max(MIN_CROP, Math.min(imgDisplayW - state.cx, rx - state.cx));
        },
      },
    ];

    const anch0 = anchorAbs();
    HANDLE_DEFS.forEach(({ id, onDrag }) => {
      const pos = anch0[id as keyof typeof anch0];
      const handle = new K.Rect({
        x: pos.x - HS/2,
        y: pos.y - HS/2,
        width:  HS,
        height: HS,
        fill:   'white',
        stroke: 'rgba(0,0,0,0.45)',
        strokeWidth: 1,
        cornerRadius: 1,
        draggable: true,
        // No dragBoundFunc — we clamp inside onDrag logic
      });

      handle.on('dragmove', () => {
        // Center of handle in absolute coords → relative to image
        const relX = handle.x() + HS/2 - imgAbsPos.x;
        const relY = handle.y() + HS/2 - imgAbsPos.y;
        onDrag(relX, relY);
        updateVisuals();
        emitCrop();
      });

      handle.on('dragend', () => {
        // Snap handle back to its computed position after state update
        updateVisuals();
      });

      handleMap[id] = handle;
      overlayLayer.add(handle);
    });

    // Initial draw
    updateVisuals();
    emitCrop();
    overlayLayer.batchDraw();

    // Cleanup is handled at the top of the next run (destroy previous overlay)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cropLayerId]);

  // ── Konva Stage init ───────────────────────────────────────────────────────
  useEffect(() => {
    isMountedRef.current = true;
    let stage: any; // eslint-disable-line @typescript-eslint/no-explicit-any
    let cleanupFn: (() => void) | null = null;

    void (async () => {
      const KonvaModule = await import('konva');
      if (!isMountedRef.current || !containerRef.current) return;
      const existing = containerRef.current.querySelector('canvas');
      if (existing) existing.remove();

      const K = (KonvaModule as unknown as { default?: typeof KonvaModule }).default ?? KonvaModule;
      const KAny = K as any; // eslint-disable-line @typescript-eslint/no-explicit-any
      konvaLibRef.current = KAny;

      const stageWidth  = canvasWidth  + bleedPx * 2;
      const stageHeight = canvasHeight + bleedPx * 2;

      const s = new KAny.Stage({ container: containerRef.current, width: stageWidth, height: stageHeight });
      stage = s;
      stageRef.current = s;
      (window as unknown as Record<string, unknown>).__booxuryStageRef = s;

      const coverBgColor = useConfiguratorStore.getState().finish?.coverColor || '#1d3557';

      // ── Layers (bottom → top) ──────────────────────────────────────────
      // 1. Background
      const bgLayer = new KAny.Layer();
      const bg = new KAny.Rect({
        x: 0, y: 0, width: stageWidth, height: stageHeight,
        fill: coverBgColor, stroke: '#0f172a', strokeWidth: 1,
      });
      bgLayer.add(bg);
      s.add(bgLayer);
      backgroundLayerRef.current = bgLayer;
      backgroundRectRef.current  = bg;

      // 2. Content (offset by bleed)
      const contentLayer = new KAny.Layer();
      contentLayer.position({ x: bleedPx, y: bleedPx });
      s.add(contentLayer);
      contentLayerRef.current = contentLayer;

      // 3. Transformer (own layer → always above content nodes)
      const trLayer = new KAny.Layer();
      trLayer.position({ x: bleedPx, y: bleedPx });
      s.add(trLayer);
      trLayerRef.current = trLayer;

      const tr = new KAny.Transformer({
        rotateEnabled: true,
        enabledAnchors: [
          'top-left', 'top-right', 'bottom-left', 'bottom-right',
          'middle-left', 'middle-right',
        ],
        boundBoxFunc: (
          oldBox: { width: number; height: number },
          newBox: { width: number; height: number },
        ) => (newBox.width < 20 || newBox.height < 20 ? oldBox : newBox),
      });
      trLayer.add(tr);
      transformerRef.current = tr;

      // 4. Guide layer (topmost, never exported to 3D)
      const guideLayer = new KAny.Layer({ listening: false });
      s.add(guideLayer);
      guideLayerRef.current = guideLayer;

      // Click background → deselect
      s.on('click tap', (e: { target: unknown }) => {
        if (e.target === bg) {
          onSelectRef.current(null);
          tr.nodes([]);
          trLayer.batchDraw();
        }
      });

      // ── Zoom & Pan ──────────────────────────────────────────────────────────
      /**
       * Scroll tanpa Ctrl → pan (geser kanvas).
       * Scroll + Ctrl / pinch trackpad → zoom (Ctrl+wheel adalah sinyal pinch di browser).
       * Double-click pada background → reset ke scale 1, posisi 0.
       *
       * Panning via deltaX/deltaY: browser melaporkan gesture dua-jari trackpad
       * sebagai wheel event dengan deltaX (horizontal) dan deltaY (vertikal).
       * Zoom: newScale di-clamp antara 0.15× (jauh) dan 8× (dekat).
       * Zoom origin mengikuti posisi pointer, sehingga titik yang dikursor tidak bergerak.
       */
      s.on('wheel', (e: any) => { // eslint-disable-line @typescript-eslint/no-explicit-any
        e.evt.preventDefault();
        if (e.evt.ctrlKey || e.evt.metaKey) {
          // Zoom — Ctrl+scroll atau pinch trackpad
          const ZOOM_FACTOR = 1.08;
          const direction   = e.evt.deltaY < 0 ? 1 : -1;
          const newScale    = s.scaleX() * (direction > 0 ? ZOOM_FACTOR : 1 / ZOOM_FACTOR);
          const pointer     = s.getPointerPosition();
          if (pointer) doZoom(newScale, pointer);
        } else {
          // Pan — scroll dua-jari biasa
          s.x(s.x() - e.evt.deltaX);
          s.y(s.y() - e.evt.deltaY);
          s.batchDraw();
        }
      });

      // Double-click pada background → reset zoom & posisi ke default
      s.on('dblclick dbltap', (e: any) => { // eslint-disable-line @typescript-eslint/no-explicit-any
        if (e.target === bg) {
          s.scale({ x: 1, y: 1 });
          s.position({ x: 0, y: 0 });
          s.batchDraw();
          onScaleChangeRef.current?.(1);
        }
      });

      // Delete / Backspace
      const handleKeyDown = (e: KeyboardEvent) => {
        if ((e.key === 'Delete' || e.key === 'Backspace') && selectedIdRef.current) {
          const active = document.activeElement;
          if (active?.tagName === 'INPUT' || active?.tagName === 'TEXTAREA') return;
          const updated = layersRef.current.filter(l => l.id !== selectedIdRef.current);
          onLayersChangeRef.current(updated);
          onSelectRef.current(null);
          tr.nodes([]);
          trLayer.batchDraw();
        }
      };
      window.addEventListener('keydown', handleKeyDown);
      cleanupFn = () => {
        window.removeEventListener('keydown', handleKeyDown);
        try { s.destroy(); } catch { /* ignore */ }
      };

      // JANGAN panggil syncLayersToStage() langsung di sini!
      // Pada titik ini layersRef.current masih bisa kosong karena React effects
      // di CanvasEditor (initDoneRef yang load localStorage) belum jalan.
      // setKonvaReady(true) memicu React re-render → semua effects selesai →
      // useEffect([konvaReady, layers]) memanggil syncLayersToStage dengan data yg benar.
      setKonvaReady(true);
      redrawGuides();
    })();

    return () => {
      isMountedRef.current = false;
      if (cleanupFn) cleanupFn();
      try { stage?.destroy(); } catch { /* ignore */ }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canvasWidth, canvasHeight, bleedPx]);

  // Cover colour change
  useEffect(() => {
    const bg    = backgroundRectRef.current;
    const layer = backgroundLayerRef.current;
    if (!bg || !layer) return;
    bg.fill(coverColor);
    layer.batchDraw();
  }, [coverColor]);

  // ── Sync layers → Konva ──────────────────────────────────────────────────
  const syncLayersToStage = useCallback(() => {
    const K            = konvaLibRef.current;
    const contentLayer = contentLayerRef.current;
    const tr           = transformerRef.current;
    const trLayer      = trLayerRef.current;
    const stage        = stageRef.current;
    if (!K || !contentLayer || !tr || !stage || !isMountedRef.current) return;

    // Baca dari refs — selalu current, tidak bergantung pada closure
    const currentLayers = layersRef.current;
    const currentSelectedId = selectedIdRef.current;
    const currentLayerIds   = new Set(currentLayers.map(l => l.id));
    const nodesMap          = nodesMapRef.current;

    // 1. Remove deleted
    for (const [id, node] of nodesMap.entries()) {
      if (!currentLayerIds.has(id)) { node.destroy(); nodesMap.delete(id); }
    }

    // 2. Add or update
    currentLayers.forEach(layer => {
      const existing = nodesMap.get(layer.id);
      if (existing) {
        if (layer.type === 'text') {
          existing.text(layer.text       ?? 'Teks');
          existing.fontSize(layer.fontSize   ?? 24);
          existing.fontFamily(layer.fontFamily ?? 'Playfair Display');
          existing.fill(layer.fill       ?? '#1a1a2e');
          applyTextEffect(existing, layer.finishEffect);
        } else if (layer.type === 'image') {
          if (layer.width)  existing.width(layer.width);
          if (layer.height) existing.height(layer.height);
          if (layer.crop)   existing.crop(layer.crop);
          applyImageEffect(existing, layer.finishEffect);
        }
        existing.x(layer.x);
        existing.y(layer.y);
        if (layer.rotation !== undefined) existing.rotation(layer.rotation);
      } else {
        if (layer.type === 'image' && layer.src) {
          const cached = imgCache.current[layer.src];
          if (cached) {
            nodesMap.set(layer.id, createImageNode(K, layer, cached, contentLayer, tr));
          } else {
            const img = new window.Image();
            img.crossOrigin = 'anonymous';
            img.onload = () => {
              const current = layersRef.current.find(item => item.id === layer.id);
              if (!isMountedRef.current || !current?.src || current.src !== layer.src ||
                  contentLayerRef.current !== contentLayer || nodesMap.has(layer.id)) return;
              imgCache.current[current.src] = img;
              nodesMap.set(layer.id, createImageNode(K, current, img, contentLayer, tr));
              reorderNodes(contentLayer, tr);
              contentLayer.batchDraw();
              if (trLayer) trLayer.batchDraw();
            };
            img.src = layer.src;
          }
        } else if (layer.type === 'text') {
          nodesMap.set(layer.id, createTextNode(K, layer, contentLayer, tr, stage));
        }
      }
    });

    // 3. Z-order
    reorderNodes(contentLayer, tr);

    // 4. Transformer selection + per-type config
    if (currentSelectedId) {
      const activeNode = nodesMap.get(currentSelectedId);
      const selLayer   = currentLayers.find(l => l.id === currentSelectedId);
      if (activeNode) {
        tr.nodes([activeNode]);
        if (selLayer?.type === 'text') {
          tr.enabledAnchors(['top-left', 'top-right', 'bottom-left', 'bottom-right']);
          tr.keepRatio(true);
        } else {
          tr.enabledAnchors([
            'top-left', 'top-right', 'bottom-left', 'bottom-right',
            'middle-left', 'middle-right',
          ]);
          tr.keepRatio(lockImageRatioRef.current);
        }
      } else {
        tr.nodes([]);
      }
    } else {
      tr.nodes([]);
    }

    contentLayer.batchDraw();
    if (trLayer) trLayer.batchDraw();
    redrawGuides();
  }, []);

  /**
   * Trigger syncLayersToStage:
   * - Saat konvaReady jadi true (Konva selesai load → re-render → layers sudah diisi)
   * - Saat layers atau selectedId berubah (user edit, add, delete)
   *
   * Guard `konvaReady` memastikan syncLayersToStage tidak dipanggil sebelum
   * Konva stage siap (refs belum di-set → exits early sebelumnya tapi tetap
   * menyebabkan race condition dengan call dari dalam async init).
   */
  useEffect(() => {
    if (!konvaReady) return;
    syncLayersToStage();
  }, [konvaReady, layers, selectedId, syncLayersToStage]);

  // ── z-order helper ───────────────────────────────────────────────────────
  function reorderNodes(contentLayer: any, tr: any) { // eslint-disable-line @typescript-eslint/no-explicit-any
    layersRef.current.forEach((layer, index) => {
      const node = nodesMapRef.current.get(layer.id);
      if (node) try { node.zIndex(index); } catch { /* not yet in layer */ }
    });
    try { tr.moveToTop(); } catch { /* ignore */ }
  }

  // ── Node creation helpers ─────────────────────────────────────────────────
  function createImageNode(
    K: any, layer: EditorLayer, img: HTMLImageElement, // eslint-disable-line @typescript-eslint/no-explicit-any
    contentLayer: any, tr: any, // eslint-disable-line @typescript-eslint/no-explicit-any
  ) {
    const kImg = new K.Image({
      id: layer.id, x: layer.x, y: layer.y,
      width: layer.width, height: layer.height,
      image: img, rotation: layer.rotation ?? 0, draggable: true,
    });
    if (layer.crop) kImg.crop(layer.crop);
    applyImageEffect(kImg, layer.finishEffect);
    attachNodeEvents(kImg, layer, contentLayer, tr);
    contentLayer.add(kImg);
    if (selectedIdRef.current === layer.id) tr.nodes([kImg]);
    return kImg;
  }

  function createTextNode(
    K: any, layer: EditorLayer, // eslint-disable-line @typescript-eslint/no-explicit-any
    contentLayer: any, tr: any, stage: any, // eslint-disable-line @typescript-eslint/no-explicit-any
  ) {
    const textNode = new K.Text({
      id: layer.id, x: layer.x, y: layer.y,
      text:       layer.text       ?? 'Teks',
      fontSize:   layer.fontSize   ?? 24,
      fontFamily: layer.fontFamily ?? 'Playfair Display',
      fill:       layer.fill       ?? '#1a1a2e',
      rotation:   layer.rotation   ?? 0,
      draggable: true,
    });
    applyTextEffect(textNode, layer.finishEffect);
    attachNodeEvents(textNode, layer, contentLayer, tr, stage);
    contentLayer.add(textNode);
    if (selectedIdRef.current === layer.id) tr.nodes([textNode]);
    return textNode;
  }

  // ── Geometry helpers ─────────────────────────────────────────────────────
  type PxRect = { x: number; y: number; width: number; height: number };

  function buildRects() {
    const trim: PxRect = { x: bleedPx, y: bleedPx, width: canvasWidth, height: canvasHeight };
    const bleedRect: PxRect = {
      x: 0, y: 0,
      width:  canvasWidth  + bleedPx * 2,
      height: canvasHeight + bleedPx * 2,
    };
    const m = safeAreaPx;
    const safe: PxRect = {
      x: trim.x + m, y: trim.y + m,
      width:  trim.width  - m * 2,
      height: trim.height - m * 2,
    };
    const center = { x: trim.x + trim.width / 2, y: trim.y + trim.height / 2 };
    return { trim, bleedRect, safe, center };
  }

  function isOutsideRect(box: PxRect, rect: PxRect) {
    return (
      box.x < rect.x || box.y < rect.y ||
      box.x + box.width  > rect.x + rect.width ||
      box.y + box.height > rect.y + rect.height
    );
  }

  // ── Snap ─────────────────────────────────────────────────────────────────
  /**
   * Kumpulkan semua koordinat target alignment (garis panduan + tepi elemen lain)
   * ke dalam dua array. Dipakai oleh computeSnap (drag) dan redrawGuides (resize)
   * sehingga logikanya tidak duplikat.
   */
  function buildSnapTargets(
    activeId: string,
    trim: PxRect,
    safe: PxRect,
    center: { x: number; y: number },
  ): { targetsX: number[]; targetsY: number[] } {
    const gv       = guideVisibilityRef.current;
    const stage    = stageRef.current;
    const targetsX: number[] = [];
    const targetsY: number[] = [];

    if (gv?.trim)     { targetsX.push(trim.x, trim.x + trim.width); targetsY.push(trim.y, trim.y + trim.height); }
    if (spineSafetyEnabledRef.current) { targetsX.push(trim.x + spineSafetyMarginPxRef.current); }
    if (gv?.safeArea) { targetsX.push(safe.x, safe.x + safe.width); targetsY.push(safe.y, safe.y + safe.height); }
    if (gv?.center)   { targetsX.push(center.x); targetsY.push(center.y); }
    if (gv?.thirds) {
      targetsX.push(trim.x + trim.width / 3, trim.x + (trim.width * 2) / 3);
      targetsY.push(trim.y + trim.height / 3, trim.y + (trim.height * 2) / 3);
    }
    if (gv?.quarters) {
      targetsX.push(trim.x + trim.width / 4, trim.x + trim.width / 2, trim.x + (trim.width * 3) / 4);
      targetsY.push(trim.y + trim.height / 4, trim.y + trim.height / 2, trim.y + (trim.height * 3) / 4);
    }
    nodesMapRef.current.forEach((otherNode, otherId) => {
      if (otherId === activeId || !stage) return;
      const ob = otherNode.getClientRect({ skipShadow: true, skipStroke: true, relativeTo: stage });
      targetsX.push(ob.x, ob.x + ob.width / 2, ob.x + ob.width);
      targetsY.push(ob.y, ob.y + ob.height / 2, ob.y + ob.height);
    });

    return { targetsX, targetsY };
  }

  /**
   * Hitung posisi snap terbaik untuk drag dan terapkan ke posisi node.
   * Menggunakan buildSnapTargets — hanya dipanggil saat drag (bukan resize).
   */
  function computeSnap(
    node: any, activeId: string, // eslint-disable-line @typescript-eslint/no-explicit-any
    trim: PxRect, safe: PxRect, center: { x: number; y: number },
  ) {
    const stage = stageRef.current;
    if (!stage || !snapEnabledRef.current) {
      return { x: null as number | null, y: null as number | null };
    }

    const { targetsX, targetsY } = buildSnapTargets(activeId, trim, safe, center);
    const box    = node.getClientRect({ skipShadow: true, skipStroke: true, relativeTo: stage });
    const edgesX = [box.x, box.x + box.width / 2, box.x + box.width];
    const edgesY = [box.y, box.y + box.height / 2, box.y + box.height];

    let bestDx: number | null = null; let snapX: number | null = null;
    edgesX.forEach(edge => targetsX.forEach(t => {
      const d = t - edge;
      if (Math.abs(d) <= snapThresholdPx && (bestDx === null || Math.abs(d) < Math.abs(bestDx))) {
        bestDx = d; snapX = t;
      }
    }));

    let bestDy: number | null = null; let snapY: number | null = null;
    edgesY.forEach(edge => targetsY.forEach(t => {
      const d = t - edge;
      if (Math.abs(d) <= snapThresholdPx && (bestDy === null || Math.abs(d) < Math.abs(bestDy))) {
        bestDy = d; snapY = t;
      }
    }));

    // Terapkan koreksi posisi (hanya untuk drag — Konva Transformer handle posisi sendiri saat resize)
    if (bestDx !== null) node.x(node.x() + bestDx);
    if (bestDy !== null) node.y(node.y() + bestDy);
    return { x: snapX, y: snapY };
  }

  // ── Guide drawing ─────────────────────────────────────────────────────────
  /**
   * @param activeState.isResize  true saat dipanggil dari event 'transform' (resize/rotate).
   *   Dalam mode ini, alignment line tetap digambar untuk feedback visual, tetapi
   *   posisi node TIDAK diubah — Konva Transformer yang mengontrol posisi saat resize.
   *   false/undefined = mode drag biasa: snap diterapkan ke posisi node.
   */
  function redrawGuides(activeState?: { node: any; activeId: string; isResize?: boolean }) { // eslint-disable-line @typescript-eslint/no-explicit-any
    const K          = konvaLibRef.current;
    const stage      = stageRef.current;
    const guideLayer = guideLayerRef.current;
    if (!K || !stage || !guideLayer || !isMountedRef.current) return;
    guideLayer.destroyChildren();
    const gv = guideVisibilityRef.current;
    const { trim, bleedRect, safe, center } = buildRects();

    if (gv?.bleed) {
      guideLayer.add(new K.Rect({
        x: bleedRect.x + 0.5, y: bleedRect.y + 0.5,
        width: bleedRect.width - 1, height: bleedRect.height - 1,
        stroke: '#f97316', strokeWidth: 1, dash: [3, 3], listening: false,
      }));
    }
    if (gv?.trim) {
      guideLayer.add(new K.Rect({
        x: trim.x, y: trim.y, width: trim.width, height: trim.height,
        stroke: '#64748b', strokeWidth: 1, listening: false,
      }));
    }
    if (spineSafetyEnabledRef.current && spineSafetyMarginPxRef.current > 0) {
      const sx = trim.x + spineSafetyMarginPxRef.current;
      guideLayer.add(new K.Rect({
        x: trim.x, y: trim.y, width: spineSafetyMarginPxRef.current, height: trim.height,
        fill: 'rgba(168,85,247,0.08)', listening: false,
      }));
      guideLayer.add(new K.Line({
        points: [sx, trim.y, sx, trim.y + trim.height],
        stroke: '#a855f7', strokeWidth: 1, dash: [6, 3], listening: false,
      }));
    }
    if (gv?.safeArea) {
      guideLayer.add(new K.Rect({
        x: safe.x, y: safe.y, width: safe.width, height: safe.height,
        stroke: '#0ea5e9', strokeWidth: 1, dash: [5, 4], listening: false,
      }));
    }
    if (gv?.center) {
      guideLayer.add(new K.Line({ points: [center.x, trim.y, center.x, trim.y + trim.height], stroke: '#22c55e', strokeWidth: 1, dash: [2, 4], listening: false }));
      guideLayer.add(new K.Line({ points: [trim.x, center.y, trim.x + trim.width, center.y], stroke: '#22c55e', strokeWidth: 1, dash: [2, 4], listening: false }));
    }
    if (gv?.thirds) {
      [1, 2].forEach(i => {
        const x = trim.x + (trim.width * i) / 3;
        const y = trim.y + (trim.height * i) / 3;
        guideLayer.add(new K.Line({ points: [x, trim.y, x, trim.y + trim.height], stroke: '#94a3b8', strokeWidth: 1, dash: [1, 3], listening: false }));
        guideLayer.add(new K.Line({ points: [trim.x, y, trim.x + trim.width, y], stroke: '#94a3b8', strokeWidth: 1, dash: [1, 3], listening: false }));
      });
    }
    if (gv?.quarters) {
      [1, 2, 3].forEach(i => {
        const x = trim.x + (trim.width * i) / 4;
        const y = trim.y + (trim.height * i) / 4;
        guideLayer.add(new K.Line({ points: [x, trim.y, x, trim.y + trim.height], stroke: '#cbd5e1', strokeWidth: 1, dash: [1, 2], listening: false }));
        guideLayer.add(new K.Line({ points: [trim.x, y, trim.x + trim.width, y], stroke: '#cbd5e1', strokeWidth: 1, dash: [1, 2], listening: false }));
      });
    }
    nodesMapRef.current.forEach(n => {
      const box = n.getClientRect({ skipShadow: true, skipStroke: true, relativeTo: stage });
      if (isOutsideRect(box, safe)) {
        guideLayer.add(new K.Rect({
          x: box.x - 3, y: box.y - 3, width: box.width + 6, height: box.height + 6,
          stroke: '#ef4444', strokeWidth: 1.5, dash: [4, 3], listening: false,
        }));
      }
    });
    if (activeState) {
      if (activeState.isResize && snapEnabledRef.current) {
        /**
         * Mode resize — gambar alignment line tanpa menggeser node.
         * Cek semua tepi bounding box node (kiri, tengah, kanan / atas, tengah, bawah)
         * terhadap target yang sama dengan saat drag. Setiap tepi yang dalam threshold
         * mendapat satu garis merah muda — bisa muncul lebih dari satu sekaligus
         * (mis. sisi kiri dan kanan keduanya dekat dengan target yang berbeda).
         */
        const stage = stageRef.current;
        if (stage) {
          const { targetsX, targetsY } = buildSnapTargets(activeState.activeId, trim, safe, center);
          const box    = activeState.node.getClientRect({ skipShadow: true, skipStroke: true, relativeTo: stage });
          const edgesX = [box.x, box.x + box.width / 2, box.x + box.width];
          const edgesY = [box.y, box.y + box.height / 2, box.y + box.height];

          // Ambil satu target terbaik (terdekat) per axis — sama persis dengan
          // behavior saat dragmove, sehingga tidak terlalu ramai.
          let bestDx: number | null = null; let snapX: number | null = null;
          edgesX.forEach(edge => targetsX.forEach(t => {
            const d = Math.abs(t - edge);
            if (d <= snapThresholdPx && (bestDx === null || d < bestDx)) { bestDx = d; snapX = t; }
          }));

          let bestDy: number | null = null; let snapY: number | null = null;
          edgesY.forEach(edge => targetsY.forEach(t => {
            const d = Math.abs(t - edge);
            if (d <= snapThresholdPx && (bestDy === null || d < bestDy)) { bestDy = d; snapY = t; }
          }));

          if (snapX !== null) guideLayer.add(new K.Line({ points: [snapX, 0, snapX, bleedRect.height], stroke: '#ec4899', strokeWidth: 1, dash: [4, 4], listening: false }));
          if (snapY !== null) guideLayer.add(new K.Line({ points: [0, snapY, bleedRect.width, snapY], stroke: '#ec4899', strokeWidth: 1, dash: [4, 4], listening: false }));
        }
      } else if (!activeState.isResize) {
        // Mode drag — snap posisi node dan gambar garis untuk tepi yang terkunci
        const snapped = computeSnap(activeState.node, activeState.activeId, trim, safe, center);
        if (snapped.x !== null) guideLayer.add(new K.Line({ points: [snapped.x, 0, snapped.x, bleedRect.height], stroke: '#ec4899', strokeWidth: 1, dash: [4, 4], listening: false }));
        if (snapped.y !== null) guideLayer.add(new K.Line({ points: [0, snapped.y, bleedRect.width, snapped.y], stroke: '#ec4899', strokeWidth: 1, dash: [4, 4], listening: false }));
      }
    }
    guideLayer.batchDraw();
  }

  // ── Node event wiring ─────────────────────────────────────────────────────
  function attachNodeEvents(
    node: any, layer: EditorLayer, // eslint-disable-line @typescript-eslint/no-explicit-any
    contentLayer: any, tr: any, stage?: any, // eslint-disable-line @typescript-eslint/no-explicit-any
  ) {
    const trLayer = trLayerRef.current;

    if (layer.type === 'text' && stage) {
      // Canva-style: first click = select, second click on selected = inline edit
      node.on('click tap', (e: { cancelBubble: boolean }) => {
        e.cancelBubble = true;
        if (selectedIdRef.current === layer.id) {
          startTextEdit(node, layer, contentLayer, stage);
        } else {
          onSelectRef.current(layer.id);
          tr.nodes([node]);
          tr.enabledAnchors(['top-left', 'top-right', 'bottom-left', 'bottom-right']);
          tr.keepRatio(true);
          contentLayer.batchDraw();
          if (trLayer) trLayer.batchDraw();
        }
      });
      node.on('dblclick dbltap', () => startTextEdit(node, layer, contentLayer, stage));
    } else {
      node.on('click tap', (e: { cancelBubble: boolean }) => {
        e.cancelBubble = true;
        onSelectRef.current(layer.id);
        tr.nodes([node]);
        tr.enabledAnchors([
          'top-left', 'top-right', 'bottom-left', 'bottom-right',
          'middle-left', 'middle-right',
        ]);
        tr.keepRatio(lockImageRatioRef.current);
        contentLayer.batchDraw();
        if (trLayer) trLayer.batchDraw();
      });
    }

    node.on('dragmove', () => redrawGuides({ node, activeId: layer.id }));

    // Smart Guide saat resize — behavior seperti Canva: alignment line muncul
    // realtime ketika sisi/tengah node sejajar dengan margin atau elemen lain.
    // isResize: true agar redrawGuides TIDAK menggeser posisi node (Transformer
    // yang kontrol posisi saat resize), hanya menggambar garis visual.
    node.on('transform', () => redrawGuides({ node, activeId: layer.id, isResize: true }));

    node.on('dragend', () => {
      redrawGuides();
      onLayersChangeRef.current(
        layersRef.current.map(l => l.id === layer.id ? { ...l, x: node.x(), y: node.y() } : l),
      );
    });

    node.on('transformend', () => {
      if (layer.type === 'text') {
        // Resize text via canvas handles = change font size (feature #4)
        const scale       = node.scaleX();
        const curFontSize = layersRef.current.find(l => l.id === layer.id)?.fontSize ?? 24;
        const newFontSize = Math.max(8, Math.round(curFontSize * scale));
        node.scaleX(1); node.scaleY(1);
        node.fontSize(newFontSize);
        onFontSizeChangeRef.current?.(newFontSize);
        onLayersChangeRef.current(
          layersRef.current.map(l =>
            l.id === layer.id
              ? { ...l, x: node.x(), y: node.y(), fontSize: newFontSize, rotation: node.rotation() }
              : l,
          ),
        );
      } else {
        onLayersChangeRef.current(
          layersRef.current.map(l =>
            l.id === layer.id
              ? {
                  ...l,
                  x:        node.x(),
                  y:        node.y(),
                  width:    node.width()  * node.scaleX(),
                  height:   node.height() * node.scaleY(),
                  rotation: node.rotation(),
                }
              : l,
          ),
        );
        node.scaleX(1); node.scaleY(1);
      }
    });
  }

  // ── Inline text edit overlay ──────────────────────────────────────────────
  /**
   * In-place text editing — mirip Canva: tidak ada popup putih, textarea
   * transparan dan diposisikan tepat di atas Konva text node.
   *
   * Flow:
   *  1. Sembunyikan Konva text node (hindari double-render teks)
   *  2. Tampilkan textarea transparan dengan styling identik (font, ukuran, warna)
   *  3. Auto-grow width & height menggunakan hidden span sebagai pengukur
   *  4. Enter / blur → commit, tampilkan kembali Konva node
   *  5. Escape → cancel tanpa save, tampilkan kembali Konva node
   */
  function startTextEdit(
    textNode: any, layer: EditorLayer, // eslint-disable-line @typescript-eslint/no-explicit-any
    contentLayer: any, stage: any, // eslint-disable-line @typescript-eslint/no-explicit-any
  ) {
    const trLayer    = trLayerRef.current;
    const textPos    = textNode.absolutePosition();
    const stageBox   = stage.container().getBoundingClientRect();
    const fontSize   = textNode.fontSize()  ?? 24;
    const fontFamily = textNode.fontFamily() ?? 'sans-serif';
    const fill       = textNode.fill()       ?? '#000';
    const rotation   = textNode.rotation()   ?? 0;

    const areaPos = {
      x: stageBox.left + textPos.x,
      y: stageBox.top  + textPos.y,
    };

    // Sembunyikan Konva text node agar tidak terjadi double-render selama edit
    textNode.visible(false);
    contentLayer.batchDraw();

    // Hidden span untuk mengukur lebar konten secara akurat
    const measureSpan = document.createElement('span');
    Object.assign(measureSpan.style, {
      position:      'fixed',
      top:           '-9999px',
      left:          '-9999px',
      visibility:    'hidden',
      pointerEvents: 'none',
      fontSize:      `${fontSize}px`,
      fontFamily:    fontFamily,
      lineHeight:    '1.2',
      whiteSpace:    'pre',
    });
    document.body.appendChild(measureSpan);

    const textarea = document.createElement('textarea');
    textarea.value = textNode.text();

    // Auto-grow: sesuaikan lebar dan tinggi textarea mengikuti isi teks
    const updateSize = () => {
      measureSpan.textContent = textarea.value || ' ';
      textarea.style.width  = `${Math.max(measureSpan.offsetWidth + 8, 40)}px`;
      textarea.style.height = 'auto';
      textarea.style.height = `${textarea.scrollHeight}px`;
    };

    Object.assign(textarea.style, {
      position:        'fixed',
      top:             `${areaPos.y}px`,
      left:            `${areaPos.x}px`,
      minWidth:        `${Math.max(textNode.width() * (textNode.scaleX() || 1), 40)}px`,
      minHeight:       `${fontSize * 1.2}px`,
      fontSize:        `${fontSize}px`,
      fontFamily:      fontFamily,
      color:           fill,
      caretColor:      fill,           // cursor tetap terlihat meski warna teks transparan
      background:      'transparent',
      border:          'none',
      outline:         'none',
      resize:          'none',
      padding:         '0',
      margin:          '0',
      lineHeight:      '1.2',
      overflow:        'hidden',
      whiteSpace:      'pre',          // pertahankan spasi & jangan wrap otomatis
      zIndex:          '9999',
      // Rotasi mengikuti node Konva agar posisi tepat di atas teks
      ...(rotation !== 0 && {
        transform:       `rotate(${rotation}deg)`,
        transformOrigin: '0 0',
      }),
    });

    document.body.appendChild(textarea);
    textarea.addEventListener('input', updateSize);
    updateSize();

    textarea.focus();
    // Posisikan cursor di akhir teks (bukan select-all)
    textarea.setSelectionRange(textarea.value.length, textarea.value.length);

    // Real-time sync: setiap keystroke → update Konva node + notify toolbar text field
    textarea.addEventListener('input', () => {
      const v = textarea.value;
      updateSize();
      // Update Konva text node langsung (realtime preview di canvas, meski tersembunyi)
      textNode.text(v);
      // Notify index.tsx untuk update toolbar text field via setDesignPayload (no history)
      onTextLiveChangeRef.current?.(layer.id, v);
    });

    // Restore Konva node — dipanggil baik saat commit maupun cancel
    const restoreNode = () => {
      textNode.visible(true);
      contentLayer.batchDraw();
      if (trLayer) trLayer.batchDraw();
    };

    let finished = false;

    const cleanup = () => {
      if (finished) return;
      finished = true;
      const newText = textarea.value;
      measureSpan.remove();
      textarea.remove();
      restoreNode();
      textNode.text(newText);
      onLayersChangeRef.current(
        layersRef.current.map(l => l.id === layer.id ? { ...l, text: newText } : l),
      );
      onTextEditEnd();
      contentLayer.batchDraw();
      if (trLayer) trLayer.batchDraw();
    };

    textarea.addEventListener('keydown', (e: KeyboardEvent) => {
      if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); cleanup(); }
      if (e.key === 'Escape') {
        if (finished) return;
        finished = true;
        measureSpan.remove();
        textarea.remove();
        restoreNode(); // kembalikan Konva node tanpa menyimpan perubahan
        onTextEditEnd();
      }
    });
    textarea.addEventListener('blur', cleanup);
  }

  return (
    <div
      ref={containerRef}
      className="inline-block shadow-lg border border-gray-300 rounded-lg overflow-hidden
                 cursor-crosshair bg-[#faf8f5]"
    />
  );
});

export default KonvaStage;