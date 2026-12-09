'use client';

/**
 * Tombol kecil di pojok judul section wizard.
 * - Nilai sama dengan default  -> "Default ✓" (nonaktif)
 * - Nilai sudah diubah         -> "Kembali ke default" (aksi reset section itu saja)
 */
export function DefaultButton({ isDefault, onReset }: { isDefault: boolean; onReset: () => void }) {
  return (
    <button
      type="button"
      disabled={isDefault}
      onClick={onReset}
      className={
        isDefault
          ? 'shrink-0 cursor-default rounded-full bg-gray-100 px-2.5 py-1 text-[11px] font-medium text-gray-500'
          : 'shrink-0 rounded-full border border-brand-300 px-2.5 py-1 text-[11px] font-semibold text-brand-700 transition-colors hover:bg-brand-50'
      }
    >
      {isDefault ? 'Default ✓' : '↺ Kembali ke default'}
    </button>
  );
}
