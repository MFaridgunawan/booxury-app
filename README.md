# Booxury

Booxury adalah aplikasi untuk merancang dan memesan buku hardcover kustom. Pengguna bisa mendesain sampul depan, belakang, dan punggung buku, memilih bahan dan finishing, lalu memeriksa hasilnya dalam 3D sebelum mengunduh Proof PDF.

![Halaman utama Booxury dengan tombol Mulai Kustomisasi dan pratinjau buku hardcover](docs/images/landing.jpg)

## Instalasi

Pilih Docker sesuai sistem operasi. Setelah Docker berjalan, langkah membuka Booxury sama di ketiganya.

| Sistem operasi | Yang perlu disiapkan | Terminal |
| --- | --- | --- |
| Windows | Buka Docker Desktop dalam mode **Linux containers**. Untuk setup tanpa WSL, pilih **Docker VMM** pada Windows x64 yang mendukungnya, atau **Hyper-V** jika edisi Windows mendukungnya. Hyper-V memerlukan instalasi **All users**. [Docker Desktop untuk Windows](https://docs.docker.com/desktop/setup/install/windows-install/) | PowerShell |
| macOS | Pasang Docker Desktop sesuai prosesor Mac, Apple Silicon atau Intel, lalu buka aplikasinya. [Docker Desktop untuk Mac](https://docs.docker.com/desktop/setup/install/mac-install/) | Terminal |
| Linux | Pasang Docker Engine beserta plugin Compose, atau gunakan Docker Desktop. [Instal Docker Compose](https://docs.docker.com/compose/install/) | Terminal |

Jika Git sudah terpasang, ambil proyek dari terminal. Kamu juga bisa memilih **Code → Download ZIP** di [repo Booxury](https://github.com/MFaridgunawan/booxury-app), mengekstraknya, lalu membuka terminal di folder yang berisi `compose.yaml`.

```text
git clone https://github.com/MFaridgunawan/booxury-app.git
cd booxury-app
```

Jalankan dari folder proyek. Perintah ini sama di PowerShell, Terminal macOS, dan terminal Linux.

```text
docker compose version
docker compose up --build -d
docker compose ps -a
```

Buka [Booxury](http://localhost:3000) setelah layanan `web` berjalan. Build pertama mengunduh image dan memasang dependensi di dalam container. PostgreSQL, migrasi, dan data contoh disiapkan otomatis. Node.js, pnpm, dan PostgreSQL terpisah di komputer tidak diperlukan untuk jalur ini.

### Jika memakai Podman di Linux

Siapkan Podman dan penyedia `podman-compose`. Perintah berikut memilih penyedia itu secara eksplisit, termasuk di komputer yang juga terpasang Docker. [Dokumentasi Podman Compose](https://docs.podman.io/en/latest/markdown/podman-compose.1.html)

```sh
PODMAN_COMPOSE_PROVIDER=podman-compose podman compose up --build -d
```

Gunakan satu engine untuk sesi yang sama karena port bawaan Docker dan Podman sama. Data lokal disimpan pada volume engine yang kamu pakai.

## Coba alur kustomisasi

1. Klik **Mulai Kustomisasi**, lalu buka editor sampul. Pilih **Depan**, **Belakang**, atau **Punggung** dari menu editor. Tambahkan teks atau unggah gambar, lalu buka preview lewat tombol **3D**.
2. Lanjutkan ke ukuran dan isi buku, lalu pilih finishing. Harga dihitung ulang sesuai spesifikasi.
3. Di **Review**, klik **Download Proof PDF** untuk memeriksa rancangan dan spesifikasi cetaknya. Untuk mencoba keranjang, login dengan akun pelanggan.

![Editor sampul Booxury bersama pratinjau 3D buku](docs/images/editor.jpg)

![Halaman pertama Proof PDF berisi sampul dan ringkasan spesifikasi buku](docs/images/proof.jpg)

### Akun demo lokal

| Peran | Email | Kata sandi |
| --- | --- | --- |
| Pelanggan | `demo@booxury.local` | `demo123` |
| Admin | `admin@booxury.local` | `admin123` |

Buka [halaman masuk](http://localhost:3000/login) untuk akun pelanggan. Akun admin bisa membuka [panel pesanan](http://localhost:3000/admin/orders).

## Pengaturan lokal

Pengaturan bawaan sudah cukup untuk menjalankan aplikasi. Kalau perlu mengganti port atau mode, salin [`.env.example`](.env.example) menjadi `.env` di sebelah `compose.yaml`.

- **PowerShell** — `Copy-Item .env.example .env`
- **macOS / Linux** — `cp .env.example .env`

| Variabel | Bawaan | Kapan perlu diubah |
| --- | --- | --- |
| `BOOXURY_WEB_PORT` | `3000` | Port web sudah dipakai aplikasi lain. |
| `BOOXURY_API_HOST_PORT` | `3001` | Port API sudah dipakai aplikasi lain. |
| `BOOXURY_WEB_MODE` | `dev` | Gunakan `start` untuk demo. Next.js menyiapkan build saat membuat image, sehingga web memakai lebih sedikit RAM saat berjalan. |
| `BOOXURY_DB_PASSWORD` | `booxury_dev` | Atur sebelum membuat database baru. Gunakan huruf, angka, tanda hubung, atau garis bawah. |
| `BOOXURY_AUTH_SECRET` | Secret demo lokal | Ganti dengan secret acak untuk lingkungan bersama. |

Jalankan kembali `docker compose up --build -d` sesudah mengubah konfigurasi atau kode. Bila port web berubah, sesuaikan juga alamat `localhost` di browser. Database, unggahan sampul, dan keluaran produksi tetap tersimpan saat menjalankan `docker compose down`.

### Jika halaman belum terbuka

```text
docker info
docker compose ps -a
docker compose logs --tail=80 db-init api web
```

- Jika `docker info` gagal, cek apakah Docker Desktop atau Docker Engine sudah berjalan.
- `db-init` berstatus `Exited (0)` berarti migrasi dan pengisian data awal sudah selesai. Setelah web berjalan, periksa [API health](http://localhost:3001/health) jika halaman gagal memuat data.
- Jika port sudah dipakai, ubah port di `.env` dan jalankan Compose lagi.

## Struktur proyek

| Folder | Isi |
| --- | --- |
| `apps/web` | Next.js dan React untuk tampilan, Konva untuk editor sampul, serta Three.js melalui React Three Fiber untuk preview. |
| `apps/api` | Fastify untuk autentikasi, katalog, harga, desain, dan pesanan. |
| `packages/database` | Prisma, skema PostgreSQL, migrasi, dan data demo. |
| `packages/pdf-engine` | PDFKit dan Sharp untuk Proof PDF dan berkas produksi. |
| `packages/pricing-engine`, `packages/spine-calc` | Perhitungan harga dan ketebalan punggung buku. |

Jalankan tes lewat container dengan `docker compose exec web pnpm test`. Worker ZIP produksi hanya perlu diaktifkan saat menguji proses tersebut dengan `docker compose --profile production-worker up --build -d`.

Alur Docker dan Podman diuji di Kubuntu. Langkah Windows dan macOS memakai konfigurasi Compose yang sama dan masih perlu diuji pada perangkat masing-masing.

<details>
<summary>Pengembangan dengan Node.js di komputer</summary>

Siapkan Node.js 22, pnpm 9, dan Docker untuk PostgreSQL.

Di Windows, buka PowerShell dan gunakan [`setup-windows.mjs`](setup-windows.mjs).

```powershell
node setup-windows.mjs docker
node setup-windows.mjs start docker
```

Di macOS atau Linux, jalankan dari Terminal. Jalankan `pnpm bootstrap` saat pertama kali menyiapkan proyek.

```sh
pnpm bootstrap
set -a
source .env
set +a
pnpm dev
```

</details>
