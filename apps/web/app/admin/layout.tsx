'use client';
import { setCartUserKey } from '@/lib/stores/configurator';
import { signOut, useSession } from 'next-auth/react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';

const normalizeRole = (role?: string | null) => (role ?? '').toString().trim().toLowerCase();

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  const { data: session, status } = useSession();
  const router = useRouter();
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (status === 'unauthenticated') {
      router.push('/login');
    } else if (status === 'authenticated' && normalizeRole((session?.user as { role?: string })?.role) !== 'admin') {
      router.push('/');
    }
  }, [session, status, router]);

  useEffect(() => {
    const handlePointerDown = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setMenuOpen(false);
      }
    };

    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMenuOpen(false);
    };

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleEscape);

    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleEscape);
    };
  }, []);

  if (status === 'loading') {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50">
        <div className="w-8 h-8 border-2 border-brand-600 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  const role = normalizeRole((session?.user as { role?: string })?.role);
  if (role !== 'admin') return null;

  const user = session?.user as { name?: string | null; email?: string | null } | undefined;
  const initials = (user?.name ?? user?.email ?? 'U')
    .toString()
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map(part => part[0]?.toUpperCase() ?? '')
    .join('') || 'U';

  return (
    <div className="min-h-screen bg-gray-50">
      <header className="bg-brand-900 text-white shadow">
        <div className="max-w-7xl mx-auto px-4 py-3 flex items-center justify-between">
          <div className="flex items-center gap-6">
            <Link href="/admin" className="text-xl font-serif font-bold">Booxury</Link>
            <span className="text-xs bg-brand-700 px-2 py-0.5 rounded-full uppercase tracking-wider">Admin</span>
          </div>

          <nav className="flex items-center gap-4 text-sm">
            <Link href="/admin" className="hover:text-brand-200 transition-colors">Beranda</Link>
            <Link href="/admin/orders" className="hover:text-brand-200 transition-colors">Orders</Link>
            <Link href="/" className="hover:text-brand-200 transition-colors">Lihat Situs</Link>

            <div className="relative" ref={menuRef}>
              <button
                type="button"
                onClick={() => setMenuOpen((prev) => !prev)}
                className="flex h-10 w-10 items-center justify-center rounded-full bg-white text-sm font-bold text-brand-900 shadow-sm transition-colors hover:bg-brand-100"
                aria-label="Buka menu profil"
                title="Profil"
              >
                {initials}
              </button>

              {menuOpen && (
                <div className="absolute right-0 mt-3 w-64 overflow-hidden rounded-2xl border border-gray-200 bg-white text-gray-900 shadow-xl">
                  <div className="border-b border-gray-200 px-4 py-3">
                    <p className="text-sm font-semibold text-brand-900">{user?.name ?? 'Admin Booxury'}</p>
                    <p className="mt-1 text-xs text-gray-500">{user?.email ?? '-'}</p>
                  </div>
                  <div className="p-2">
                    <Link
                      href="/profile"
                      onClick={() => setMenuOpen(false)}
                      className="block rounded-xl px-3 py-2 text-sm font-medium text-gray-700 transition-colors hover:bg-brand-50 hover:text-brand-900"
                    >
                      Profil Saya
                    </Link>
                    <Link
                      href="/admin"
                      onClick={() => setMenuOpen(false)}
                      className="block rounded-xl px-3 py-2 text-sm font-medium text-gray-700 transition-colors hover:bg-brand-50 hover:text-brand-900"
                    >
                      Dashboard Admin
                    </Link>
                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false);
                        setCartUserKey(null);
                        signOut({ callbackUrl: '/login' });
                      }}
                      className="mt-1 flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-sm font-medium text-red-700 transition-colors hover:bg-red-50"
                    >
                      <span>Keluar</span>
                      <span aria-hidden="true">→</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          </nav>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 py-8">
        {children}
      </main>
    </div>
  );
}
