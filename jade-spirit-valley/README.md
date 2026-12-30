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
| Klik kiri / J | ikon pedang | Serang; tekan lagi saat ayunan untuk combo. Jurus mengikuti jenis senjata |
| Klik kanan / Q | ikon jurus | Jurus roh |
| 1–9 / T | ikon senjata | Pilih senjata / senjata berikutnya |
| X | Meditasi | Meditasi |
| G, L | Gaya | Gaya khas karakter |
| M | peta bulat | Peta lembah dan pindah tempat |

Tempat utama: Danau Giok, Telaga Kura-kura, Kampung Terasering, Gerbang Purba (portalnya membuka peta), dan Puncak Kembar. Penghuninya diam, berjalan, atau terbang di `src/world/folk.ts` dan menyapa kalau didekati.

**Cek aset** menampilkan semua model dengan jumlah segitiga, rig, animasi, material, dan catatan perbaikan; lihat `ASSETS.md`.

Ada 18 karakter dan 12 senjata yang bisa dipakai siapa saja (atau tangan kosong). Pilihan tersimpan per karakter.

Di layar utama, geser untuk memutar karakter 360°, cubit atau scroll untuk mendekat ke wajah, dan ketuk untuk menyapa: ia tertawa atau malu dengan suara Jepang (VOICEVOX, kredit lengkap di `ASSETS.md`).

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
  ui/                peta, pemilih karakter dan senjata, suara, ikon
  inspect/           layar Cek aset
  game/              barang, bahan, dan bangunan untuk mode bertahan hidup (belum tersambung)
  core/              pemuatan aset, input, sentuh, pengaturan, pengatur FPS
  shared/            layout dunia dan noise, dipakai runtime dan tools/bake
  world/             terrain, air, langit, rumput, vegetasi, tempat-tempat, penghuni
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
- **Data job:** `src/jobs/book.ts` mengunduh tab JOB sebagai satu CSV dari `SOURCE` dan `src/jobs/panel.ts` menampilkannya. Hanya baca. Sheet-nya harus tetap *Siapa saja yang memiliki link*, dan JOB harus `gid=0`.
- **Apps Script (opsional):** dipakai kalau sheet diubah ke *Dibatasi*. Tempel `apps-script/Code.gs` di Extensions → Apps Script, Deploy → Web app dengan *Execute as: Me* dan *Who has access: Anyone*, lalu ganti `SOURCE` dengan link `/exec`-nya.
- **Aset:** lihat [ASSETS.md](ASSETS.md).
