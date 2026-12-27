# Jade Spirit Valley

Dasbor PPIC bertema dunia kultivasi, dengan lembah 3D yang bisa dijelajahi. TypeScript, Three.js, Vite.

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

Layar utama berisi Manajemen PPIC; tombol **Jelajahi lembah** membuka dunia 3D dan Esc (di HP: ikon rumah) kembali. Ketuk karakternya untuk menyapa.

| Tombol | HP | Aksi |
| --- | --- | --- |
| Klik kiri / J | ikon pedang | Combo tiga jurus; tekan lagi saat ayunan untuk lanjut |
| Klik kanan / F | ikon sihir | Sihir |
| G / H / V | Menari / Tertawa / Senyum | Tarian lengan baju, tawa malu, senyum |

**Pengaturan** di layar utama mengatur kualitas, batas FPS, resolusi, dan resolusi adaptif; pilihan disimpan di `localStorage`. Kualitas juga bisa dipaksa dengan `?quality=low`, `?quality=medium`, atau `?quality=high`.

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
  ui/                layar utama
  ppic/              pesanan dari Google Sheet, modul perencanaan, stok, produksi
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
- **Pesanan:** `src/ppic/orders.ts` membaca Google Sheet lewat link yang disimpan di browser. Jangan tulis ID sheet di kode, karena repo ini publik. Kolom yang tampil ada di `COLUMNS`.
- **Modul lain:** kolom dan pilihan Perencanaan, Stok, dan Produksi ada di `src/ppic/store.ts`.
- **Aset:** lihat [ASSETS.md](ASSETS.md).
