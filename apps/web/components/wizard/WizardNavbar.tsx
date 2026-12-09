'use client';
import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { useSession, signOut } from 'next-auth/react';
import { usePathname } from 'next/navigation';
import Link from 'next/link';
import { motion, AnimatePresence } from 'motion/react';
import { useConfiguratorStore, setCartUserKey } from '../../lib/stores/configurator';

/**
 * Navbar bersama untuk /customize/* dan /checkout/*.
 * `actions` = slot tombol ekstra sebelum keranjang (mis. toggle 3D di customize).
 */
// ── Step label map ────────────────────────────────────────────────────────────
const STEP_LABELS: Record<string, string> = {
  cover:  'Desain Kover',
  base:   'Ukuran & Isi',
  finish: 'Finishing',
  review: 'Review',
  cart:   'Keranjang',
  checkout: 'Checkout',
};

function usePageLabel() {
  const pathname = usePathname();
  const segment  = pathname?.split('/').filter(Boolean).pop() ?? '';
  return STEP_LABELS[segment] ?? 'Konfigurator';
}

// ── Cart button with badge ────────────────────────────────────────────────────
function CartButton() {
  const cart  = useConfiguratorStore(s => s.cart);
  const count = cart.length;
  return (
    <Link href="/checkout/cart" title="Keranjang"
      className="relative flex h-9 w-9 items-center justify-center text-brand-700 transition-colors hover:bg-brand-100">
      <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M16 11V7a4 4 0 00-8 0v4M5 9h14l1 12H4L5 9z" />
      </svg>
      {count > 0 && (
        <span className="absolute -right-0.5 -top-0.5 flex h-4 w-4 items-center justify-center
                         bg-accent-500 text-[9px] font-bold leading-none text-white">
          {count > 9 ? '9+' : count}
        </span>
      )}
    </Link>
  );
}

// ── Profile dropdown ──────────────────────────────────────────────────────────
function ProfileDropdown({ name, email, role }: { name: string; email?: string | null; role?: string }) {
  const [open, setOpen] = useState(false);
  const ref             = useRef<HTMLDivElement>(null);
  const initial         = name.trim().charAt(0).toUpperCase();
  const isAdmin         = (role ?? '').toString().trim().toLowerCase() === 'admin';

  useEffect(() => {
    const h = (e: PointerEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('pointerdown', h);
    return () => document.removeEventListener('pointerdown', h);
  }, []);

  return (
    <div className="relative" ref={ref}>
      <button onClick={() => setOpen(v => !v)}
        className="flex items-center gap-2 border border-transparent px-2 py-1.5 text-sm font-medium
                   text-brand-700 transition-colors hover:border-brand-300 hover:bg-brand-100">
        <span className="flex h-6 w-6 shrink-0 items-center justify-center bg-brand-900 text-[11px] font-bold text-brand-50">
          {initial}
        </span>
        <span className="hidden max-w-[80px] truncate sm:inline">{name}</span>
        <svg className={`h-3 w-3 text-brand-400 transition-transform ${open ? 'rotate-180' : ''}`}
          fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
        </svg>
      </button>
      {open && (
        <div className="absolute right-0 z-50 mt-1 w-52 border border-brand-200 bg-white shadow-lg animate-pop-in">
          <div className="border-b border-brand-100 px-4 py-3">
            <p className="text-xs font-semibold text-brand-900 truncate">{name}</p>
            {email && <p className="text-[10px] text-brand-400 truncate">{email}</p>}
          </div>
          <div className="py-1">
            <Link href="/profile" onClick={() => setOpen(false)}
              className="flex items-center gap-2 px-4 py-2.5 text-sm text-brand-700 transition-colors hover:bg-brand-50">
              <svg className="h-4 w-4 text-brand-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
              </svg>
              Profil Saya
            </Link>
            {!isAdmin && (
              <Link href="/orders" onClick={() => setOpen(false)}
                className="flex items-center gap-2 px-4 py-2.5 text-sm text-brand-700 transition-colors hover:bg-brand-50">
                <svg className="h-4 w-4 text-brand-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" />
                </svg>
                Pesanan Saya
              </Link>
            )}
            {isAdmin && (
              <>
                <Link href="/admin/orders" onClick={() => setOpen(false)}
                  className="flex items-center gap-2 px-4 py-2.5 text-sm text-brand-700 transition-colors hover:bg-brand-50">
                  Kelola Orders
                </Link>
                <Link href="/admin" onClick={() => setOpen(false)}
                  className="flex items-center gap-2 px-4 py-2.5 text-sm text-brand-700 transition-colors hover:bg-brand-50">
                  Dashboard Admin
                </Link>
              </>
            )}
          </div>
          <div className="border-t border-brand-100 py-1">
            <button onClick={() => { setOpen(false); setCartUserKey(null); signOut({ callbackUrl: '/login' }); }}
              className="flex w-full items-center gap-2 px-4 py-2.5 text-sm text-red-600 transition-colors hover:bg-red-50">
              <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" />
              </svg>
              Keluar
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

// ── Hamburger menu ────────────────────────────────────────────────────────────
const NAV_LINKS = [
  { href: '/#eksplorasi', label: 'Eksplorasi 3D' },
  { href: '/#fitur',      label: 'Spesifikasi'   },
  { href: '/#proses',     label: 'Proses'        },
  { href: '/#faq',        label: 'FAQ'           },
  { href: '/orders',      label: 'Pesanan Saya'  },
];

function HamburgerMenu({ isLoggedIn }: { isLoggedIn: boolean }) {
  const [open, setOpen] = useState(false);
  const ref             = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const h = (e: PointerEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('pointerdown', h);
    return () => document.removeEventListener('pointerdown', h);
  }, []);

  return (
    <div className="relative" ref={ref}>
      <button onClick={() => setOpen(v => !v)} title="Menu navigasi" aria-label="Buka menu"
        className="flex h-9 w-9 flex-col items-center justify-center gap-[5px] text-brand-700 transition-colors hover:bg-brand-100">
        <span className={`block h-px w-5 bg-current transition-transform origin-center ${open ? 'translate-y-[6px] rotate-45' : ''}`} />
        <span className={`block h-px w-5 bg-current transition-opacity ${open ? 'opacity-0' : ''}`} />
        <span className={`block h-px w-5 bg-current transition-transform origin-center ${open ? '-translate-y-[6px] -rotate-45' : ''}`} />
      </button>
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: -6, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -6, scale: 0.97 }}
            transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
            className="absolute right-0 z-50 mt-1 w-52 border border-brand-200 bg-white shadow-lg"
          >
            <div className="border-b border-brand-100 px-4 py-2">
              <span className="text-[10px] font-semibold uppercase tracking-[0.12em] text-brand-400">Navigasi</span>
            </div>
            <nav className="py-1">
              {NAV_LINKS.map(({ href, label }) => (
                <Link key={href} href={href} onClick={() => setOpen(false)}
                  className="block px-4 py-2.5 text-sm text-brand-700 transition-colors hover:bg-brand-50">
                  {label}
                </Link>
              ))}
              {!isLoggedIn && (
                <>
                  <div className="my-1 border-t border-brand-100" />
                  <Link href="/login?callbackUrl=/customize" onClick={() => setOpen(false)}
                    className="block px-4 py-2.5 text-sm font-medium text-brand-900 transition-colors hover:bg-brand-50">
                    Masuk / Daftar
                  </Link>
                </>
              )}
            </nav>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

const SHOW_PROGRESS = false;

// ── Wizard progress strip ─────────────────────────────────────────────────────
const PHASES = [
  { id: 'cover',  label: 'Kover'     },
  { id: 'base',   label: 'Isi'       },
  { id: 'finish', label: 'Finishing' },
  { id: 'review', label: 'Review'    },
] as const;

function WizardProgress() {
  const phase        = useConfiguratorStore(s => s.phase);
  const currentIndex = PHASES.findIndex(p => p.id === phase);

  return (
    <nav aria-label="Tahapan konfigurator" className="flex items-center gap-1 sm:gap-3">
      {PHASES.map((p, i) => {
        const done   = i < currentIndex;
        const active = p.id === phase;
        return (
          <a key={p.id} href={`/customize/${p.id}`}
            className={[
              'flex items-center gap-1.5 border-b-2 pb-1 text-[10px] font-semibold uppercase tracking-[0.08em] transition-colors sm:text-[11px]',
              active ? 'border-brand-900 text-brand-900' :
              done   ? 'border-brand-400 text-brand-500 hover:border-brand-700 hover:text-brand-700' :
              'pointer-events-none border-transparent text-brand-300',
            ].join(' ')}>
            <span className={`flex h-4 w-4 items-center justify-center border text-[9px] ${
              active ? 'border-brand-900 bg-brand-900 text-brand-50' :
              done   ? 'border-brand-400 bg-brand-400 text-brand-50' :
              'border-brand-200 text-brand-300'
            }`}>
              {done ? (
                <svg className="h-2.5 w-2.5" viewBox="0 0 12 12" fill="none">
                  <path d="m2.4 6.1 2.1 2.1 5.1-5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              ) : i + 1}
            </span>
            <span className="hidden sm:inline">{p.label}</span>
          </a>
        );
      })}
    </nav>
  );
}

// ── Navbar ────────────────────────────────────────────────────────────────────
export function WizardNavbar({ actions, label }: { actions?: React.ReactNode; label?: string }) {
  const { data: session, status } = useSession();
  const autoLabel                 = usePageLabel();
  const pageLabel                 = label ?? autoLabel; // label="" menyembunyikan label (mis. landing)
  const isLoggedIn                = status === 'authenticated' && !!session?.user;

  return (
    <header className="sticky top-0 z-30 border-b border-brand-200 bg-brand-50/95 backdrop-blur-md">
      {/* Brand / auth row */}
      <div className="mx-auto flex max-w-screen-2xl items-center justify-between px-4 py-3 sm:px-6">
        <div className="flex items-center gap-3 min-w-0">
          <Link href="/"
            className="shrink-0 font-serif text-xl font-bold tracking-[-0.04em] text-brand-900 transition-opacity hover:opacity-70 sm:text-[22px]">
            Booxury
          </Link>
          {pageLabel && (
            <>
              <span className="shrink-0 select-none text-brand-300 text-base">|</span>
              <span className="truncate text-[11px] font-semibold uppercase tracking-[0.1em] text-brand-500
                               sm:text-xs sm:font-medium sm:normal-case sm:tracking-normal sm:text-brand-700">
                {pageLabel}
              </span>
            </>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-0.5 sm:gap-1">
          {actions}
          <CartButton />
          {status === 'loading' ? (
            <div className="h-9 w-20 animate-pulse bg-brand-100" />
          ) : isLoggedIn ? (
            <ProfileDropdown
              name={session!.user?.name ?? session!.user?.email ?? 'User'}
              email={session!.user?.email}
              role={(session!.user as { role?: string } | undefined)?.role}
            />
          ) : (
            <Link href="/login?callbackUrl=/customize"
              className="flex items-center gap-1.5 border border-brand-300 px-3 py-1.5 text-xs font-semibold
                         text-brand-700 transition-colors hover:border-brand-900 hover:bg-brand-900 hover:text-white">
              <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M11 16l-4-4m0 0l4-4m-4 4h14m-5 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h7a3 3 0 013 3v1" />
              </svg>
              Login
            </Link>
          )}
          <HamburgerMenu isLoggedIn={isLoggedIn} />
        </div>
      </div>

      {/* Progress strip — disembunyikan sementara (ubah SHOW_PROGRESS ke true untuk menampilkan lagi) */}
      {SHOW_PROGRESS && (
        <div className="border-t border-brand-100 bg-brand-50/80">
          <div className="mx-auto flex max-w-screen-2xl items-center overflow-x-auto px-4 py-2 sm:px-6 no-scrollbar">
            <WizardProgress />
          </div>
        </div>
      )}
    </header>
  );
}

// ── Bar navigasi bawah (Kembali / Lanjut) ─────────────────────────────────────

/**
 * Bar navigasi bawah wizard (Kembali / Lanjut) (template dari /customize/cover).
 * Dipakai di cover, base, dan finish. Halaman review memakai aksi sendiri.
 */
export function WizardFooterNav({
  onBack,
  onNext,
  nextLabel,
  backLabel = 'Kembali',
  nextDisabled = false,
  children,
}: {
  onBack: () => void;
  onNext: () => void;
  nextLabel: string;
  backLabel?: string;
  nextDisabled?: boolean;
  /** Info opsional di tengah (mis. status "Cover sudah memiliki elemen desain") */
  children?: ReactNode;
}) {
  return (
    <div className="sticky bottom-0 z-10 border-t border-gray-200 bg-white/95 backdrop-blur-sm">
      <div className="mx-auto flex max-w-screen-2xl items-center gap-3 px-4 py-3 sm:px-6">
        <button
          type="button"
          onClick={onBack}
          className="flex items-center gap-2 border border-gray-300 px-5 py-2.5 text-sm font-medium
                     text-gray-600 transition-colors hover:border-gray-400 hover:bg-gray-50"
        >
          <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
          </svg>
          {backLabel}
        </button>

        {children}

        <button
          type="button"
          onClick={onNext}
          disabled={nextDisabled}
          className="ml-auto flex items-center gap-2 bg-brand-700 px-6 py-2.5 text-sm font-bold
                     text-white transition-colors hover:bg-brand-900 disabled:opacity-50"
        >
          {nextLabel}
          <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
          </svg>
        </button>
      </div>
    </div>
  );
}