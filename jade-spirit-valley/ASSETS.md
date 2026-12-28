# Daftar aset

Semua aset yang dibutuhkan game sudah ada di `public/assets/`. **Tidak ada yang wajib diunduh.**

## Yang sudah termasuk

| Folder | File | Isi | Asal |
| --- | --- | --- | --- |
| `models/` | `fox.glb` | Fox Spirit: 118 tulang termasuk jari, 37 mesh terpisah (9 ekor, rambut, telinga, pakaian), klip `idle` `walk` `run` `jump` `fall` `cast` `slash1` `slash2` `slash3` `dance` `lounge` `laugh` `shy` `rest` `hold`, ekspresi `smile` `laugh` `blink`. `fox-lite.glb` adalah versi HP | Tubuh dewasa MakeHuman (CC0); halter, celana pendek, stocking, rambut, ekor, telinga, ornamen, dan animasi dari `tools/bake/fox.ts` |
| `models/` | `pines.glb`, `broadleaf.glb` | 4 pinus, 2 pohon daun lebar, 1 semak; 4 LOD | Bentuk prosedural (`trees.ts`), tekstur foto kulit kayu dan daun dari `@dgreenheck/ez-tree` (MIT) |
| `models/` | `flowers.glb` | 3 bunga | `@dgreenheck/ez-tree` (MIT) |
| `models/` | `mesa_*`, `pillar_a`, `crag_*`, `float_*`, `boulder_*`, `slab` | Tebing, gunung melayang, batu, anak tangga | Dibuat dari signed distance field (`cliffs.ts`) |
| `models/` | `pavilion.glb`, `bridge.glb` | Paviliun kayu dan jembatan | Geometri dari `architecture.ts`, tekstur Poly Haven / ambientCG (CC0) lewat `aframe-enviropacks` |
| `textures/` | `grass` `moss` `dirt` `rock` `lichen` (`_color`, `_normal`) | PBR terrain, 1K | Poly Haven (CC0) dan `ez-tree` (MIT) |
| `textures/` | `menu_backdrop.webp` | Latar layar utama | Potongan pemandangan dari gambar pemilik proyek (`reference/night-*.webp`), disusun `backdrop.ts` |
| `textures/` | `water_normal.png`, `noise.png` | Riak air, noise | `textures.ts` |
| `terrain/` | `height.u16`, `mask.rgba` | Heightmap 1025² tererosi, mask jalur/rumput/pantai | `terrain.ts` |

Lisensi di atas adalah yang tercantum pada paket sumbernya. Periksa ulang sebelum rilis komersial.

## Upgrade opsional ke aset photoscan

Tebing dan pohon saat ini prosedural dengan tekstur foto. Aset scan akan menaikkan detail jarak dekat.
Situs Poly Haven tidak bisa diakses dari lingkungan tempat project ini dibuat, jadi cari sendiri di
<https://polyhaven.com/models> (CC0), unduh sebagai glTF, lalu ekspor satu GLB dari Blender ke `public/assets/models/`.

| Ganti | Cari | Simpan sebagai | Node wajib di GLB |
| --- | --- | --- | --- |
| Batu besar | "boulder", "rock" | `boulder_a.glb` … `boulder_d.glb` | `boulder_a_lod0`, `boulder_a_lod1` (radius sekitar 1 m, pusat di tengah) |
| Tebing dekat | "cliff", "rock face" | `crag_a.glb`, `crag_b.glb` | `crag_a_lod0`, `crag_a_lod1` (sekitar 34 × 16 × 18 m, dasar di y = 0) |
| Pinus | "pine", "fir" | `pines.glb` | `pine_a_wood_lod0..3`, `pine_a_leaf_lod0..3`, sama untuk `pine_b` `pine_c` `pine_d` |
| Paviliun | Sketchfab atau buatan sendiri | `pavilion.glb` | mesh bebas, plus mesh `collider` sederhana |
| Karakter | Karakter ber-rig, mis. dengan klip Mixamo | `fox.glb`, `fox-lite.glb` | klip `idle` `walk` `run` `jump` `fall` `cast` `slash1` `slash2` `slash3` `dance` `lounge` `laugh` `shy` `rest` `hold`, tulang `wrist_R`, node `grip_R` (pangkal pedang, bilah ke +Y), tanpa root motion, menghadap +Z |

- Batu dan tebing diwarnai material triplanar di `src/render/surface.ts`, jadi hanya bentuk mesh yang dipakai. Atribut `COLOR_0` diisi ambient occlusion, putih bila tidak ada.
- Mesh pohon juga butuh `COLOR_0`; tulis putih bila tidak ada.
- Unduh hanya dari sumber yang lisensinya mengizinkan. Nama file bisa diubah di `MODEL_FILES`, `src/core/assets.ts`.

## Wajah Fox Spirit

- `tools/bake/portrait.ts` membuat peta wajah 2K (warna, pori, roughness), iris, dan helai rambut.
- `tools/bake/groom.ts` menumbuhkan rambut dari kulit kepala (belahan tengah, sisiran ke belakang, sanggul gulung, rambut panjang, helai lepas). `volume` mengatur tinggi rambut di atas tengkorak, `WISPS` jalur helai di sekitar wajah, `hairline` garis rambut; warnanya `ROOTS`, `AUBURN`, `ROSE` di `fox.ts`. Proporsi tubuh ada di `sculptFigure`.
- `tools/bake/likeness.ts` membentuk kepala mengikuti lembar karakter: titik `MARKS` di `fox.ts` diukur dari tampak depan (X, Y) dan tampak samping (kedalaman), lalu mesh ditarik ke titik itu dengan interpolasi halus. `reference/fox-face.png` (depan) dan `reference/fox-side.png` (samping) diproyeksikan ke tekstur wajah. `DEBUG=1` mencetak titik yang meleset lebih dari 1 mm.
- Bentuk wajah diatur lewat `MARKS`, riasan di `faceMaps`, kepekatan warna kulit di `grade`. Jalankan `npm run bake:fox` setelah mengubahnya.
- `tools/bake/moves.ts` berisi jurus pedang, tarian, tawa malu, dan genggaman. Posisi tangan ditulis [keluar, atas, depan] dari bahu dalam satuan panjang lengan.
- `npm run bake:fox` menulis versi penuh dan `fox-lite.glb` untuk preset `low`.
- `src/ui/voice/*.mp3` direkam `tools/voice/record.ts` lewat engine VOICEVOX. Ketentuannya mengizinkan pemakaian komersial dan distribusi ulang selama kredit **VOICEVOX:WhiteCUL** dicantumkan (ada di Bantuan). Ganti berkas dengan nama sama untuk memakai rekaman lain; teks balonnya di `src/ui/voice.ts`.
- `src/ui/loading.webp`, `loading-tall.webp` (HP), dan `avatar.webp` adalah potret dari game sendiri; ambil ulang setelah mengubah karakter.
- Huruf antarmuka: Plus Jakarta Sans (SIL OFL 1.1) lewat Fontsource.
- Pakaian ketat dibuat `garment` dari mesh tubuh, dihaluskan, ditebalkan, lalu dipotong `clip`. `FIGURE=1 npm run bake:fox` menulis `fox-figure.glb`, yaitu tubuh berbalut bodysuit polos untuk memeriksa bentuk. File itu hanya pratinjau dan tidak ikut disimpan.
- Kostum: `bodice` halter hitam (lebarnya `halterWidth`), `trousers` celana pendek hitam, `stockings` stocking warna kulit (`NUDE`), `trims` wrap putih dan kerah silang, `buildSleeves` lengan lebar, `buildPeplum` ekor wrap, `buildVeils` kain panjang di sisi kaki, `buildOrnaments` obi, pita, lonceng, dan hiasan rambut. Motif kain dari `panelCloth`.
- Subsurface scattering ada di `src/player/skin.ts` dan hanya berlaku di game, untuk material berawalan `skin`.

## Rig Fox Spirit

- Tulang ekor: `tail1_1` … `tail9_6`, enam per ekor, semuanya anak `root`.
- Tulang lain: `ear_L/R`, `hair1..4`, `veil1..4_L/R`.
- Klip `cast` hanya menggerakkan tubuh atas dan ekor, supaya bisa ditumpuk di atas jalan atau lari.
- Tekstur memakai `EXT_texture_webp`; gunakan versi Blender yang mendukung ekstensi itu.

## Membuat ulang aset

Butuh Node 22.18 atau lebih baru.

```bash
npm run bake:sources
```

```bash
npm run bake
```

Setelah mengubah `src/shared/layout.ts` (sungai, jalur, posisi danau), jalankan:

```bash
npm run bake:terrain
```
