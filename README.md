# Universe QA — GitHub Pages + Actions

Dashboard publik untuk hasil Playwright Universe CRM. GitHub Pages menyajikan dashboard; GitHub Actions menjalankan browser. Tidak ada server Node.js pada Pages.

## Tampilan

Konsol QA dengan navigasi tab, ringkasan angka dalam satu baris, tabel skenario desktop/mobile, dan panel detail test. Tanpa sidebar, slogan, kartu promosi, font eksternal, atau animasi. Form token GitHub ada pada bagian opsional di menu Jalankan test; halaman hasil tidak terhalang formulir koneksi. Tabel dapat difilter, hasil dapat diunduh sebagai JSON, dan layout menyesuaikan layar mobile. Mekanisme Actions serta keamanan credential tidak berubah.

## Eksekusi

Cara tanpa token dalam dashboard: buka tab **Actions → Universe QA → Run workflow**, pilih `smoke` atau `auth` dan profil, lalu jalankan. Dashboard menyegarkan status Actions dan hasil setelah publikasi selesai.

Untuk tombol eksekusi langsung dari dashboard, masukkan token GitHub dengan akses repository ini dan izin Actions write. Fine-grained token: repository `edvanusd/playwright`, Actions read/write, Metadata read. Token hanya di memori tab, tidak di localStorage, source, atau riwayat. Tutup tab atau tekan Putuskan untuk menghapusnya. Jangan membagikan token. Token hanya dikirim ke api.github.com.

Login CRM memerlukan Repository Secrets `CRM_TEST_USERNAME` dan `CRM_TEST_PASSWORD`, ditambahkan melalui Settings → Secrets and variables → Actions. Password sebelumnya tidak otomatis disimpan atau di-commit. Pilih `confirm_auth` untuk mengizinkan login/logout global; logout dapat mengakhiri sesi QA pada perangkat lain.

Suite smoke: 14 test per profil, respons login negatif dimock, tanpa kredensial. Suite auth: satu alur dengan 12 langkah per profil, pembacaan enam menu, reload sesi, logout. Mobile adalah emulasi Pixel 7 pada Chromium.

## Publikasi dan hasil

Workflow menyimpan riwayat pada branch `gh-pages` dan mempublikasikan melalui GitHub Actions Pages deployment. Pages memakai source GitHub Actions, bukan build branch otomatis. Push main mempublikasikan dashboard tanpa menjalankan test. Dispatch menjalankan test dan mempublikasikan hingga 50 hasil terakhir. Actions hanya memproses satu workflow pada satu waktu.

Status antre/berjalan tersedia dari API GitHub. Detail skenario tersedia **setelah test selesai dan publikasi Pages selesai**, bukan streaming live per assertion. Cache Pages dapat menunda hasil beberapa menit. Tanpa token, API GitHub membatasi jumlah permintaan; refresh otomatis menggunakan cache 30 detik. Actions tetap dapat dibuka langsung jika API dibatasi.

GitHub Pages dan repository ini publik. Hasil yang dipublikasikan dapat dilihat siapa pun. Jangan gunakan data sensitif; gunakan akun QA khusus. Trace/screenshot/video/state autentikasi tidak disimpan. Reporter meredaksi username/password, tetapi pesan error masih mungkin memuat teks aplikasi. Audit keamanan dan isolasi multi-user tidak disediakan.

Target hanya-baca: https://edvanusd.github.io/universe-crm/. Tidak ada CRUD atau perpindahan pipeline. Test auth hanya mengizinkan POST lookup login, token, logout. Konfigurasi memakai reduced motion, satu worker, navigasi commit lalu assertion; berbeda dari run awal yang menunggu load seluruh aset.

## Pengembangan

Node.js 22. `npm ci`, `npx playwright install chromium`. `node scripts/run.mjs` menjalankan suite dengan variabel `DASH_SUITE`, `DASH_PROFILE`, dan `GITHUB_RUN_ID`. `node scripts/build.mjs` membangun situs statis. Jangan commit credential.
