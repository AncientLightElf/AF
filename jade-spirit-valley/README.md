# Jade Spirit Valley

Fase 1 dari dunia kultivasi: satu lembah 3D yang bisa dijelajahi. TypeScript, Three.js, Vite.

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
| Klik kiri / F | Sihir (efek visual, tanpa damage) |
| Scroll | Jarak kamera |
| Esc | Jeda |

Karakter (Fox Spirit atau Cultivator) dipilih di layar awal dan bisa diganti lewat Esc.

Kualitas dipilih otomatis. Paksa dengan `?quality=low`, `?quality=medium`, atau `?quality=high`.

## GitHub Pages

Pages menyajikan branch `main` apa adanya, jadi hasil build ikut di-commit di `../valley`. Setelah mengubah kode:

```bash
npm run build:pages
```

Lalu commit folder `valley/` dan push.

## Struktur

```
src/
  main.ts            bootstrap, loop, layar jeda
  core/              pemuatan aset, input, preset kualitas
  shared/            layout dunia dan noise, dipakai runtime dan tools/bake
  world/             terrain, air, langit, rumput, vegetasi, penempatan objek
  player/            gerak, animasi, kamera third-person
  physics/           heightfield, BVH mesh, silinder batang pohon
  render/            material, atmosfer, post-processing
tools/bake/          pembuat GLB, heightmap, tekstur
public/assets/       hasil bake yang dimuat game
```

## Memperluas

- **Memindah objek:** ubah `src/shared/layout.ts`. Sungai, danau, dan jalur perlu `npm run bake:terrain`.
- **Mobile:** buat kelas yang memenuhi `InputSource` di `src/core/input.ts` (joystick sentuh). Perangkat sentuh sudah memakai preset `low`.
- **Karakter baru:** tambahkan ke `CHARACTERS` di `src/core/assets.ts` dan pilihannya di `index.html`.
- **Aset:** lihat [ASSETS.md](ASSETS.md).
