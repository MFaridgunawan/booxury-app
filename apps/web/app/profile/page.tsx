'use client';

import Link from 'next/link';
import { signOut, useSession } from 'next-auth/react';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { setCartUserKey } from '@/lib/stores/configurator';

export default function ProfilePage() {
  const { data: session, status, update } = useSession();
  const router = useRouter();
  const [isEditing, setIsEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [form, setForm] = useState({ name: '', email: '' });

  useEffect(() => {
    if (status === 'unauthenticated') {
      router.push('/login');
    }
  }, [status, router]);

  useEffect(() => {
    if (session?.user) {
      setForm({
        name: (session.user.name ?? '').toString(),
        email: (session.user.email ?? '').toString(),
      });
    }
  }, [session]);

  if (status === 'loading') {
    return (
      <div className="min-h-screen flex items-center justify-center bg-brand-50">
        <div className="w-8 h-8 border-2 border-brand-600 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  if (!session?.user) return null;

  const user = session.user as {
    id?: string;
    name?: string | null;
    email?: string | null;
    role?: string;
  };

  const normalizedRole = (user.role ?? '').toString().trim().toLowerCase();
  const roleLabel = normalizedRole === 'admin' ? 'Admin' : 'Customer';
  const initials = (user.name ?? user.email ?? 'U')
    .toString()
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map(part => part[0]?.toUpperCase() ?? '')
    .join('') || 'U';

  const handleSave = async () => {
    const nextName = form.name.trim();
    const nextEmail = form.email.trim().toLowerCase();

    if (!nextName || !nextEmail) {
      setError('Nama dan email wajib diisi.');
      return;
    }

    setSaving(true);
    setError('');
    setSuccess('');

    try {
      const res = await fetch('/api/users/me', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: nextName, email: nextEmail }),
      });

      const data = await res.json().catch(() => null);

      if (!res.ok) {
        throw new Error(data?.error?.message ?? 'Gagal memperbarui profil.');
      }

      if (typeof update === 'function') {
        await update({
          name: data.user.name,
          email: data.user.email,
          role: data.user.role,
        });
      }

      setSuccess('Informasi profil berhasil diperbarui.');
      setIsEditing(false);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memperbarui profil.');
    } finally {
      setSaving(false);
    }
  };

  const adminActions = [
    { href: '/admin', label: 'Dashboard Admin', variant: 'primary' },
    { href: '/admin/orders', label: 'Kelola Orders', variant: 'secondary' },
    { href: '/', label: 'Lihat Situs', variant: 'secondary' },
  ];

  const customerActions = [
    { href: '/customize', label: 'Mulai Desain Baru', variant: 'primary' },
    { href: '/orders', label: 'Lihat Pesanan Saya', variant: 'secondary' },
    { href: '/', label: 'Kembali ke Beranda', variant: 'muted' },
  ];

  const quickActions = normalizedRole === 'admin' ? adminActions : customerActions;

  return (
    <div className="min-h-screen bg-brand-50 px-4 py-10">
      <div className="mx-auto max-w-5xl">
        <div className="mb-6 flex items-center justify-between">
          <div>
            <p className="text-sm font-medium uppercase tracking-[0.2em] text-brand-600">Akun Saya</p>
            <h1 className="mt-2 text-3xl font-bold text-brand-900">Profile User</h1>
          </div>
          <button
            type="button"
            onClick={() => {setCartUserKey(null); signOut({ callbackUrl: '/login' })}}
            className="rounded-xl border border-red-200 bg-white px-4 py-2 text-sm font-semibold text-red-700 hover:bg-red-50"
          >
            Keluar
          </button>
        </div>

        <div className="grid gap-6 lg:grid-cols-[1.2fr_0.8fr]">
          <div className="rounded-3xl border border-gray-200 bg-white p-6 shadow-sm">
            <div className="flex items-center justify-between gap-4 border-b border-gray-200 pb-6">
              <div className="flex items-center gap-4">
                <div className="flex h-16 w-16 items-center justify-center rounded-full bg-brand-700 text-xl font-bold text-white">
                  {initials}
                </div>
                <div>
                  <h2 className="text-2xl font-bold text-brand-900">{user.name ?? 'Pengguna Booxury'}</h2>
                  <p className="text-sm text-gray-500">{roleLabel}</p>
                </div>
              </div>

              {!isEditing && (
                <button
                  type="button"
                  onClick={() => setIsEditing(true)}
                  className="rounded-xl border border-brand-200 bg-brand-50 px-3 py-2 text-sm font-semibold text-brand-800 hover:bg-brand-100"
                >
                  Edit
                </button>
              )}
            </div>

            {isEditing ? (
              <div className="mt-6 space-y-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Nama Lengkap</label>
                  <input
                    type="text"
                    value={form.name}
                    onChange={e => setForm(prev => ({ ...prev, name: e.target.value }))}
                    className="w-full rounded-xl border border-gray-300 px-4 py-2.5 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-200"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Email</label>
                  <input
                    type="email"
                    value={form.email}
                    onChange={e => setForm(prev => ({ ...prev, email: e.target.value }))}
                    className="w-full rounded-xl border border-gray-300 px-4 py-2.5 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-200"
                  />
                </div>

                {error && (
                  <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</div>
                )}

                {success && (
                  <div className="rounded-xl border border-green-200 bg-green-50 p-3 text-sm text-green-700">{success}</div>
                )}

                <div className="flex gap-3">
                  <button
                    type="button"
                    onClick={handleSave}
                    disabled={saving}
                    className="rounded-xl bg-brand-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-brand-900 disabled:opacity-60"
                  >
                    {saving ? 'Menyimpan...' : 'Simpan Perubahan'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setIsEditing(false);
                      setError('');
                      setSuccess('');
                      setForm({
                        name: (session.user.name ?? '').toString(),
                        email: (session.user.email ?? '').toString(),
                      });
                    }}
                    className="rounded-xl border border-gray-300 bg-white px-4 py-2.5 text-sm font-semibold text-gray-700 hover:bg-gray-50"
                  >
                    Batal
                  </button>
                </div>
              </div>
            ) : (
              <div className="mt-6 space-y-5">
                <div>
                  <p className="text-xs font-medium uppercase tracking-[0.2em] text-gray-400">Email</p>
                  <p className="mt-2 text-base font-medium text-gray-800">{user.email ?? '-'}</p>
                </div>

                <div>
                  <p className="text-xs font-medium uppercase tracking-[0.2em] text-gray-400">Role</p>
                  <p className="mt-2 text-base font-medium text-gray-800">{roleLabel}</p>
                </div>

                <div>
                  <p className="text-xs font-medium uppercase tracking-[0.2em] text-gray-400">User ID</p>
                  <p className="mt-2 break-all text-base font-medium text-gray-800">{user.id ?? '-'}</p>
                </div>
              </div>
            )}
          </div>

          <div className="space-y-6">
            <div className="rounded-3xl border border-gray-200 bg-white p-6 shadow-sm">
              <h3 className="text-lg font-bold text-brand-900">Aksi Cepat</h3>
              <div className="mt-4 space-y-3">
                {quickActions.map(action => {
                  const variantClassName =
                    action.variant === 'primary'
                      ? 'bg-brand-700 text-white hover:bg-brand-900'
                      : action.variant === 'secondary'
                        ? 'border border-brand-200 bg-brand-50 text-brand-800 hover:bg-brand-100'
                        : 'border border-gray-200 bg-gray-50 text-brand-900 hover:bg-gray-100';

                  return (
                    <Link
                      key={action.label}
                      href={action.href}
                      className={`block rounded-xl px-4 py-3 text-center text-sm font-semibold ${variantClassName}`}
                    >
                      {action.label}
                    </Link>
                  );
                })}

                {normalizedRole === 'admin' && (
                  <Link
                    href="/profile"
                    className="block rounded-xl border border-gray-200 bg-gray-50 px-4 py-3 text-center text-sm font-semibold text-brand-900 hover:bg-gray-100"
                  >
                    Profil Saya
                  </Link>
                )}
              </div>
            </div>

            <div className="rounded-3xl border border-dashed border-brand-200 bg-brand-50 p-6">
              <p className="text-xs font-medium uppercase tracking-[0.2em] text-brand-700">Status</p>
              <p className="mt-3 text-base font-medium text-brand-900">
                {normalizedRole === 'admin'
                  ? 'Akun admin aktif dan siap mengelola katalog, pesanan, dan produksi.'
                  : 'Akun aktif dan siap digunakan untuk personalisasi hardcover Anda.'}
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
