# Jade Spirit Valley

Data job PPIC di dunia kultivasi, dengan lembah 3D yang bisa dijelajahi. TypeScript, Three.js, Vite.

## Menjalankan

```bash
npm install
```

```bash
npm run dev
```

Buka <http://localhost:5173>. Untuk versi produksi: `npm run build`, lalu `npm run preview`.

| Kontrol | Aksi |
| --- | --- |
| W A S D / panah | Bergerak |
| Mouse | Melihat (klik untuk mengunci pointer) |
| Shift | Sprint |
| Spasi | Lompat |
| Scroll | Jarak kamera |
| Esc | Kembali ke layar utama |

Menu ada di satu bar bawah. **Data job** menampilkan sheet JOB; **Jelajahi** membuka dunia 3D dan Esc (di HP: ikon rumah) kembali. Ketuk karakternya untuk menyapa.

| Tombol | HP | Aksi |
| --- | --- | --- |
| Klik kiri / J | ikon pedang | Combo tiga jurus; tekan lagi saat ayunan untuk lanjut |
| Klik kanan / F | ikon sihir | Sihir |
| G / H / V / R | Menari / Tertawa / Senyum / Rebahan | Tarian lengan baju, tawa malu, senyum, duduk bersandar |

Di layar utama, geser untuk memutar karakter 360°, cubit atau scroll untuk mendekat ke wajah, dan ketuk untuk menyapa: ia tertawa atau malu dengan suara Jepang (VOICEVOX:WhiteCUL).

**Pengaturan** di layar utama mengatur kualitas, batas FPS, resolusi saat menjelajah, resolusi adaptif, dan suara karakter; pilihan disimpan di `localStorage`. Kualitas juga bisa dipaksa dengan `?quality=low`, `?quality=medium`, atau `?quality=high`.

## GitHub Pages

Pages menyajikan branch `main` apa adanya, jadi hasil build ikut di-commit: `../index.html` dan `../play/`. Setelah mengubah kode:

```bash
npm run build:pages
```

Lalu commit `index.html`, `play/`, dan push. Alamat lama `/valley/` mengalihkan ke halaman utama.

## Struktur

```
src/
  main.ts            bootstrap, loop, layar jeda
  jobs/              data job dari Google Sheet dan tabelnya
  ui/                gambar layar muat dan ikon
  core/              pemuatan aset, input, sentuh, pengaturan, pengatur FPS
  shared/            layout dunia dan noise, dipakai runtime dan tools/bake
  world/             terrain, air, langit, rumput, vegetasi, penempatan objek
  player/            gerak, animasi, pedang, ekspresi, kamera third-person
  physics/           heightfield, BVH mesh, silinder batang pohon
  render/            material, atmosfer, post-processing
tools/bake/          pembuat GLB, heightmap, tekstur
public/assets/       hasil bake yang dimuat game
```

## Memperluas

- **Memindah objek:** ubah `src/shared/layout.ts`. Sungai, danau, dan jalur perlu `npm run bake:terrain`.
- **Input baru:** panggil `press`, `steer`, `turn`, dan `zoom` pada `Input` (`src/core/input.ts`), seperti `TouchControls`.
- **Jurus pedang:** pose di `tools/bake/moves.ts`, waktu tebasan di `COMBO` pada `src/player/player.ts`.
- **Ganti karakter:** ubah `CHARACTER` di `src/core/assets.ts`; klip dan tulang yang diperlukan ada di ASSETS.md.
- **Data job:** `src/jobs/book.ts` mengunduh sheet JOB lewat Sheets API memakai akun Google yang login, dan `src/jobs/panel.ts` menampilkannya. Yang bisa melihat ditentukan oleh setelan berbagi sheet. Jangan tulis ID sheet di kode, karena repo ini publik; link sekali buka: `https://ancientlightelf.github.io/AF/#sheet=<ID>`.
- **Login Google:** aktifkan Google Sheets API di Google Cloud Console, buat OAuth client jenis *Web application* dengan origin `https://ancientlightelf.github.io`, lalu isi `CLIENT_ID` di `src/jobs/config.ts`.
- **Aset:** lihat [ASSETS.md](ASSETS.md).
