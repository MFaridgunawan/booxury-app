import Link from 'next/link';

const stats = [
  { label: 'Total Orders', value: '128', detail: '+12% dari bulan lalu', accent: 'bg-brand-900 text-white' },
  { label: 'Order Baru', value: '18', detail: 'Hari ini', accent: 'bg-brand-100 text-brand-900' },
  { label: 'Menunggu Bayar', value: '7', detail: 'Perlu ditindak lanjuti', accent: 'bg-yellow-100 text-yellow-800' },
  { label: 'Produksi Aktif', value: '22', detail: 'Sedang diproses', accent: 'bg-green-100 text-green-800' },
];

const quickLinks = [
  { title: 'Kelola Orders', description: 'Cek status, update produksi, dan download file ZIP', href: '/admin/orders' },
  { title: 'Lihat Situs', description: 'Preview storefront publik Booxury', href: '/' },
  { title: 'Profil Admin', description: 'Lihat akun dan status akses admin', href: '/profile' },
];

const recentActions = [
  { title: 'Order BX-02A9 dikonfirmasi pembayaran', time: '08:45', status: 'Sukses' },
  { title: 'Order BX-02A3 masuk ke tahap Produksi', time: '09:15', status: 'Diproses' },
  { title: 'Order BX-02A1 menunggu konfirmasi admin', time: '11:20', status: 'Review' },
];

export default function AdminDashboardPage() {
  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-2 md:flex-row md:items-end md:justify-between">
        <div>
          <p className="text-sm font-medium uppercase tracking-[0.2em] text-brand-600">Dashboard</p>
          <h1 className="mt-2 text-3xl font-bold text-brand-900">Beranda Admin</h1>
        </div>
        <Link
          href="/admin/orders"
          className="inline-flex items-center justify-center rounded-full bg-brand-900 px-5 py-2.5 text-sm font-semibold text-white hover:bg-brand-700"
        >
          Lihat Orders
        </Link>
      </div>

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        {stats.map((stat) => (
          <div key={stat.label} className={`rounded-2xl p-5 shadow-sm border border-gray-200 ${stat.accent}`}>
            <p className="text-sm font-medium opacity-80">{stat.label}</p>
            <p className="mt-4 text-3xl font-bold">{stat.value}</p>
            <p className="mt-2 text-xs opacity-75">{stat.detail}</p>
          </div>
        ))}
      </div>

      <div className="grid gap-6 xl:grid-cols-[1.25fr_0.75fr]">
        <div className="rounded-3xl border border-gray-200 bg-white p-6 shadow-sm">
          <div className="flex items-center justify-between">
            <h2 className="text-xl font-bold text-brand-900">Ringkasan Operasional</h2>
            <span className="text-xs font-medium uppercase tracking-[0.2em] text-gray-400">Hari ini</span>
          </div>

          <div className="mt-6 space-y-5">
            {recentActions.map((item) => (
              <div key={item.title} className="flex items-center justify-between rounded-2xl bg-gray-50 p-4">
                <div>
                  <p className="font-medium text-gray-800">{item.title}</p>
                  <p className="mt-1 text-xs text-gray-500">{item.time}</p>
                </div>
                <span className="rounded-full bg-brand-100 px-2.5 py-1 text-xs font-semibold text-brand-800">
                  {item.status}
                </span>
              </div>
            ))}
          </div>
        </div>

        <div className="space-y-6">
          <div className="rounded-3xl border border-gray-200 bg-white p-6 shadow-sm">
            <h2 className="text-xl font-bold text-brand-900">Akses Cepat</h2>
            <div className="mt-5 space-y-3">
              {quickLinks.map((link) => (
                <Link
                  key={link.title}
                  href={link.href}
                  className="block rounded-2xl border border-gray-200 bg-gray-50 p-4 transition-colors hover:border-brand-200 hover:bg-brand-50"
                >
                  <p className="font-semibold text-brand-900">{link.title}</p>
                  <p className="mt-1 text-sm text-gray-500">{link.description}</p>
                </Link>
              ))}
            </div>
          </div>

          <div className="rounded-3xl border border-dashed border-brand-200 bg-brand-50 p-6">
            <p className="text-xs font-medium uppercase tracking-[0.2em] text-brand-700">Status Sistem</p>
            <p className="mt-3 text-lg font-semibold text-brand-900">Semua modul admin berfungsi normal</p>
            <p className="mt-2 text-sm text-brand-700/80">Server API, order queue, dan panel admin siap digunakan.</p>
          </div>
        </div>
      </div>
    </div>
  );
}
