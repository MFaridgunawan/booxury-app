'use client';

import Link from 'next/link';
import { useSession } from 'next-auth/react';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';

interface OrderItem {
  id: string;
  orderId: string;
  designId: string;
  quantity: number;
  unitPrice: number;
  createdAt: string;
  design: {
    id: string;
    name: string;
    totalPrice: number;
    status: string;
    createdAt: string;
  };
}

interface Order {
  id: string;
  orderNumber: string;
  productionStatus: string;
  createdAt: string;
  items: OrderItem[];
  total: number;
}

const STATUS_LABELS: Record<string, string> = {
  AWAITING_PAYMENT: 'Menunggu Bayar',
  QUEUED: 'Di Queue',
  BINDING: 'Sedang Diproduksi',
  SHIPPED: 'Dikirim',
  CANCELLED: 'Dibatalkan',
};

const STATUS_COLORS: Record<string, string> = {
  AWAITING_PAYMENT: 'bg-yellow-100 text-yellow-800',
  QUEUED: 'bg-blue-100 text-blue-800',
  BINDING: 'bg-purple-100 text-purple-800',
  SHIPPED: 'bg-green-100 text-green-800',
  CANCELLED: 'bg-red-100 text-red-800',
};

const fmt = (value: number) =>
  new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(value);

const fmtDate = (value: string) =>
  new Date(value).toLocaleDateString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });

export default function UserOrdersPage() {
  const { data: session, status } = useSession();
  const router = useRouter();
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (status === 'unauthenticated') {
      router.push('/login');
      return;
    }

    if (status !== 'authenticated') return;

    const loadOrders = async () => {
      try {
        setLoading(true);
        setError(null);
        const res = await fetch('/api/orders', { credentials: 'include' });
        const data = await res.json();

        if (!res.ok) {
          throw new Error(data?.error?.message ?? 'Gagal memuat pesanan');
        }

        setOrders(data.orders ?? []);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Gagal memuat pesanan');
      } finally {
        setLoading(false);
      }
    };

    loadOrders();
  }, [status, router]);

  if (status === 'loading') {
    return (
      <div className="min-h-screen flex items-center justify-center bg-brand-50">
        <div className="w-8 h-8 border-2 border-brand-600 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  if (!session?.user) return null;

  return (
    <div className="min-h-screen bg-brand-50 px-4 py-10">
      <div className="mx-auto max-w-6xl">
        <div className="mb-6 flex items-center justify-between gap-3">
          <div>
            <p className="text-sm font-medium uppercase tracking-[0.2em] text-brand-600">Pesanan Saya</p>
            <h1 className="mt-2 text-3xl font-bold text-brand-900">Riwayat Order</h1>
          </div>
          <Link href="/profile" className="rounded-xl border border-brand-200 bg-white px-4 py-2 text-sm font-semibold text-brand-700 hover:bg-brand-50">
            Kembali ke Profil
          </Link>
        </div>

        {error && (
          <div className="mb-5 rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
            {error}
          </div>
        )}

        {loading ? (
          <div className="rounded-3xl border border-gray-200 bg-white p-12 text-center shadow-sm">
            <div className="mx-auto w-8 h-8 border-2 border-brand-600 border-t-transparent rounded-full animate-spin" />
          </div>
        ) : orders.length === 0 ? (
          <div className="rounded-3xl border border-dashed border-gray-300 bg-white p-12 text-center shadow-sm">
            <h2 className="text-xl font-bold text-brand-900">Belum ada pesanan</h2>
            <p className="mt-2 text-gray-500">Pesanan Anda akan muncul di sini setelah checkout.</p>
            <Link href="/customize/cover" className="mt-6 inline-flex rounded-full bg-brand-900 px-5 py-3 text-sm font-semibold text-white hover:bg-brand-700">
              Mulai Desain Baru
            </Link>
          </div>
        ) : (
          <div className="space-y-4">
            {orders.map((order) => (
              <div key={order.id} className="rounded-3xl border border-gray-200 bg-white p-5 shadow-sm">
                <div className="flex flex-col gap-3 border-b border-gray-200 pb-4 md:flex-row md:items-center md:justify-between">
                  <div>
                    <p className="text-xs font-medium uppercase tracking-[0.2em] text-gray-400">Order Number</p>
                    <p className="mt-1 font-mono text-sm font-bold text-brand-800">{order.orderNumber}</p>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${STATUS_COLORS[order.productionStatus] ?? 'bg-gray-100 text-gray-700'}`}>
                      {STATUS_LABELS[order.productionStatus] ?? order.productionStatus}
                    </span>
                    <span className="text-sm text-gray-500">{fmtDate(order.createdAt)}</span>
                  </div>
                </div>

                <div className="mt-4 space-y-3">
                  {order.items.map((item) => (
                    <div key={item.id} className="rounded-2xl border border-gray-200 bg-gray-50 p-4">
                      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
                        <div>
                          <p className="text-base font-semibold text-brand-900">{item.design?.name ?? 'Notebook Custom'}</p>
                          <p className="text-sm text-gray-500">Qty: {item.quantity}</p>
                        </div>
                        <div className="text-left md:text-right">
                          <p className="text-sm text-gray-500">Harga satuan</p>
                          <p className="font-semibold text-brand-900">{fmt(item.unitPrice)}</p>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>

                <div className="mt-4 flex items-center justify-between border-t border-gray-200 pt-4">
                  <p className="text-sm text-gray-500">Total pesanan</p>
                  <p className="text-xl font-bold text-brand-900">{fmt(order.total)}</p>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}