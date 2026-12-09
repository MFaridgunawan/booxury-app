import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import { BaseConfig, FinishConfig, DesignPayload } from '@booxury/design-types';
import { computeSpineWidth } from '@booxury/spine-calc';

/**
 * @deprecated setCartUserKey tidak lagi mempengaruhi storage configurator.
 * Dipertahankan agar tidak breaking change pada login/profile/admin pages yang masih memanggilnya.
 * Dapat dihapus setelah semua callers diupdate.
 */
export const setCartUserKey = (userKey?: string | null) => {
  if (typeof window === 'undefined') return;
  if (!userKey) {
    window.localStorage.removeItem('booxury-user-key');
    return;
  }
  window.localStorage.setItem('booxury-user-key', userKey);
};

export type WizardPhase = 'base' | 'cover' | 'finish' | 'review';

// Cart item — snapshot at add-to-cart time
export interface CartItem {
  id: string;
  apiCartItemId?: string;
  designId?: string;
  size: string;
  pages: number;
  paperCode: string;
  boardCode: string;
  endpaperCode: string;
  layout: string;
  coverFinish: string;
  coverColor?: string;
  cornerShape: string;
  edgeFinish: string;
  hasDustJacket: boolean;
  headbandCode?: string;
  ribbonCodes: string[];
  price: number;
  spineWidthMm: number;
  createdAt: string;
}

interface ConfiguratorStore {
  // Current phase
  phase: WizardPhase;
  setPhase: (phase: WizardPhase) => void;

  // Base config
  base: BaseConfig;
  setBase: (patch: Partial<BaseConfig>) => void;

  // Cover editor payload (Konva)
  designPayload: DesignPayload;
  setDesignPayload: (payload: Partial<DesignPayload>) => void;
  updateLayer: (panel: keyof DesignPayload, layerId: string, patch: Record<string, unknown>) => void;

  // Finish config
  finish: FinishConfig;
  setFinish: (patch: Partial<FinishConfig>) => void;

  // Calculated spine width in mm
  spineWidthMm: number;

  // Current design id (for save/restore)
  designId: string | null;
  setDesignId: (id: string | null) => void;

  // Price preview
  estimatedPrice: number | null;
  setEstimatedPrice: (price: number | null) => void;

  // 3D sidebar visibility
  showSidebar: boolean;
  setShowSidebar: (show: boolean) => void;

  // Cart
  cart: CartItem[];
  hydrateCart: (items: CartItem[]) => void;
  syncCartFromServer: () => Promise<void>;
  addToCart: (item: Omit<CartItem, 'id' | 'createdAt'>) => Promise<void>;
  removeFromCart: (id: string) => Promise<void>;
  clearCart: () => void;

  // Reset
  reset: () => void;
}

// All field names match @booxury/design-types BaseConfig
export const DEFAULT_BASE: BaseConfig = {
  size: 'A5',
  pages: 100,
  paperCode: 'BOOK72',
  boardCode: 'BOARD20',
  endpaperCode: 'ENDPLAIN',
  layout: 'plain',
};

const DEFAULT_DESIGN_PAYLOAD: DesignPayload = {
  front: [],
  back: [],
  spine: [],
  finishZones: [],
};

export const DEFAULT_FINISH: FinishConfig = {
  coverFinish: 'doff',
  coverColor: '#1d3557',
  cornerShape: 'square',
  edgeFinish: 'plain',
  hasDustJacket: false,
  headbandCode: undefined,
  ribbonCodes: [],
  accessories: [],
};

export const useConfiguratorStore = create<ConfiguratorStore>()(
  persist(
    (set) => ({
      phase: 'cover',
      setPhase: (phase) => set({ phase }),

      base: DEFAULT_BASE,
      spineWidthMm: computeSpineWidth({
        pages: DEFAULT_BASE.pages,
        paperCode: DEFAULT_BASE.paperCode,
        boardCode: DEFAULT_BASE.boardCode,
        endpaperCode: DEFAULT_BASE.endpaperCode,
        sizeCode: DEFAULT_BASE.size,
      }),
      setBase: (patch) =>
        set((s) => {
          const updatedBase = { ...s.base, ...patch };
          const updatedSpine = computeSpineWidth({
            pages: updatedBase.pages,
            paperCode: updatedBase.paperCode,
            boardCode: updatedBase.boardCode,
            endpaperCode: updatedBase.endpaperCode,
            sizeCode: updatedBase.size,
          });
          return {
            base: updatedBase,
            spineWidthMm: updatedSpine,
          };
        }),

      designPayload: DEFAULT_DESIGN_PAYLOAD,
      setDesignPayload: (payload) => set((s) => ({ designPayload: { ...s.designPayload, ...payload } })),
      updateLayer: (panel, layerId, patch) =>
        set((s) => ({
          designPayload: {
            ...s.designPayload,
            [panel]: s.designPayload[panel].map((l) =>
              l.id === layerId ? { ...l, ...patch } : l
            ),
          },
        })),

      finish: DEFAULT_FINISH,
      setFinish: (patch) => set((s) => ({ finish: { ...s.finish, ...patch } })),

      designId: null,
      setDesignId: (id) => set({ designId: id }),

      estimatedPrice: null,
      setEstimatedPrice: (price) => set({ estimatedPrice: price }),

      showSidebar: true,
      setShowSidebar: (show) => set({ showSidebar: show }),

      cart: [],
      hydrateCart: (items) => set({ cart: items }),
      syncCartFromServer: async () => {
        try {
          const res = await fetch('/api/cart', { cache: 'no-store' });
          if (!res.ok) {
            if (res.status === 401) return;
            throw new Error(`Cart fetch failed (${res.status})`);
          }
          const data = await res.json() as { items?: Array<Record<string, unknown>> };
          const items = (data.items ?? []).map((item) => {
            const design = (item.design ?? {}) as {
              id?: string;
              sizePreset?: { code?: string };
              pages?: number;
              paper?: { code?: string };
              board?: { code?: string };
              layout?: string;
              coverFinish?: { code?: string };
              finishConfig?: Record<string, unknown>;
              totalPrice?: number;
              spineWidthMm?: number;
            };
            const finishConfig = (design.finishConfig ?? {}) as Record<string, unknown>;
            return {
              id: String(item.id ?? crypto.randomUUID()),
              apiCartItemId: String(item.id ?? ''),
              designId: String(design.id ?? item.designId ?? ''),
              size: String(design.sizePreset?.code ?? 'A5'),
              pages: Number(design.pages ?? 0),
              paperCode: String(design.paper?.code ?? 'BOOK72'),
              boardCode: String(design.board?.code ?? 'BOARD20'),
              endpaperCode: 'ENDPLAIN',
              layout: String(design.layout ?? 'plain').toLowerCase(),
              coverFinish: String(design.coverFinish?.code ?? finishConfig.coverFinish ?? 'doff'),
              coverColor: typeof finishConfig.coverColor === 'string' ? finishConfig.coverColor : undefined,
              cornerShape: String(finishConfig.cornerShape ?? 'square'),
              edgeFinish: String(finishConfig.edgeFinish ?? 'plain'),
              hasDustJacket: Boolean(finishConfig.hasDustJacket),
              headbandCode: typeof finishConfig.headbandCode === 'string' ? finishConfig.headbandCode : undefined,
              ribbonCodes: Array.isArray(finishConfig.ribbonCodes) ? finishConfig.ribbonCodes.filter((r): r is string => typeof r === 'string') : [],
              price: Number(item.unitPrice ?? design.totalPrice ?? 0),
              spineWidthMm: Number(design.spineWidthMm ?? 0),
              createdAt: String(item.createdAt ?? new Date().toISOString()),
            } satisfies CartItem;
          });
          set({ cart: items });
        } catch (error) {
          console.warn('Failed to hydrate cart from API:', error);
        }
      },
      addToCart: async (item) => {
        if (item.designId) {
          const res = await fetch('/api/cart/items', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ design_id: item.designId, quantity: 1 }),
          });

          if (!res.ok) {
            if (res.status === 401) {
              throw new Error('Sesi login telah berakhir. Silakan login kembali.');
            }
            const errData = await res.json().catch(() => ({ error: { message: `Gagal menambahkan ke keranjang (${res.status}).` } }));
            throw new Error(
              (errData as { error?: { message?: string } }).error?.message ??
              `Gagal menambahkan ke keranjang (${res.status}).`
            );
          }

          // Only sync cart from server after a successful POST
          await useConfiguratorStore.getState().syncCartFromServer();
          return;
        }

        // Fallback: no designId — add as local item (should not happen in normal authenticated flow)
        const localItem = { ...item, id: crypto.randomUUID(), createdAt: new Date().toISOString() };
        set((s) => ({ cart: [...s.cart, localItem] }));
      },
      removeFromCart: async (id) => {
        const item = useConfiguratorStore.getState().cart.find((entry) => entry.id === id);
        if (item?.apiCartItemId) {
          const res = await fetch(`/api/cart/items/${item.apiCartItemId}`, { method: 'DELETE' });
          if (!res.ok) {
            if (res.status === 401) {
              throw new Error('Sesi login telah berakhir. Silakan login kembali.');
            }
            const errData = await res.json().catch(() => ({ error: { message: `Gagal menghapus item (${res.status}).` } }));
            throw new Error(
              (errData as { error?: { message?: string } }).error?.message ??
              `Gagal menghapus item (${res.status}).`
            );
          }
          // Only remove from Zustand state after DELETE API succeeds
          set((s) => ({ cart: s.cart.filter((entry) => entry.id !== id) }));
          return;
        }

        // No API item — remove from local state only
        set((s) => ({ cart: s.cart.filter((entry) => entry.id !== id) }));
      },
      clearCart: () => set({ cart: [] }),

      reset: () => set({
        phase: 'cover',
        base: DEFAULT_BASE,
        spineWidthMm: computeSpineWidth({
          pages: DEFAULT_BASE.pages,
          paperCode: DEFAULT_BASE.paperCode,
          boardCode: DEFAULT_BASE.boardCode,
          endpaperCode: DEFAULT_BASE.endpaperCode,
          sizeCode: DEFAULT_BASE.size,
        }),
        designPayload: DEFAULT_DESIGN_PAYLOAD,
        finish: DEFAULT_FINISH,
        designId: null,
        estimatedPrice: null,
      }),
    }),
    {
      name: 'booxury-configurator-store',
      // Bump ke 2 agar persist middleware menjalankan migrate() dan menghapus
      // coverTextureUrl besar yang mungkin masih tersimpan dari versi store lama.
      version: 2,
      migrate: (persistedState, fromVersion) => {
        const s = (persistedState ?? {}) as Record<string, unknown>;
        if (fromVersion < 2) {
          // Hapus field PNG besar yang sebelumnya di-persist secara keliru
          delete s.coverTextureUrl;
        }
        return s;
      },
      storage: createJSONStorage(() => {
        if (typeof window !== 'undefined') {
          return window.localStorage;
        }
        return {
          getItem: () => null,
          setItem: () => {},
          removeItem: () => {},
        };
      }),
      partialize: (state) => ({
        // Configurator draft — persisted for guest and authenticated users alike.
        // Cart is intentionally excluded: cart state is always fetched from server
        // via syncCartFromServer() after authentication.
        phase: state.phase,
        base: state.base,
        spineWidthMm: state.spineWidthMm,
        designPayload: state.designPayload,
        finish: state.finish,
        designId: state.designId,
        estimatedPrice: state.estimatedPrice,
      }),
    }
  )
);