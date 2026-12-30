/** Picks the buildings, trees and rocks of the landmarks out of the older game files: node tools/bake/landmarks.ts <folder with arch, flora, rocks and props .glb> */
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression } from '@gltf-transform/extensions';
import { dedup, prune, quantize, reorder, textureCompress } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import { mkdirSync } from 'node:fs';
import sharp from 'sharp';

const SRC = process.argv[2], OUT = new URL('../../public/assets/models/realm/', import.meta.url).pathname;
if (!SRC) throw new Error('Pass the folder with the source GLBs');
mkdirSync(OUT, { recursive: true });
await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
const KEEP: Record<string, RegExp> = { arch: /^(hall|hallS|gate|pagodaS|pavilion|lantern)_/, flora: /^(mapleA|mapleB|bonsai|pineC|oakA)_/, rocks: /^(spire0|spire1|cliff1|cliff2|island0|island1|island2)_/, props: /^(lion|burner)/ };
for (const [name, keep] of Object.entries(KEEP)) {
  const doc = await io.read(`${SRC}/${name}.glb`), root = doc.getRoot();
  for (const node of root.listNodes()) if (node.getMesh() && !keep.test(node.getName())) node.dispose();
  for (const material of root.listMaterials()) material.setExtras({});
  // Autumn leaves run from red to orange.
  if (name === 'flora') { const leaf = root.listMaterials().find((m) => m.getName() === 'leaf_maple')!.getBaseColorTexture()!; leaf.setImage(new Uint8Array(await sharp(leaf.getImage()!).modulate({ hue: 17, brightness: 1.2, saturation: 0.88 }).png().toBuffer())).setMimeType('image/png'); }
  await doc.transform(textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [1024, 1024], quality: 80 }), dedup(), prune({ keepAttributes: true }), reorder({ encoder: MeshoptEncoder }), quantize({ quantizePosition: 16, quantizeNormal: 10, quantizeTexcoord: 14 }));
  doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
  await io.write(`${OUT}${name}.glb`, doc);
  for (const node of root.listNodes()) if (/lod0|^lion|^burner/.test(node.getName()) && node.getMesh()) {
    const p = node.getMesh()!.listPrimitives()[0], box = p.getAttribute('POSITION')!, m = node.getWorldMatrix(), lo = [9e9, 9e9, 9e9], hi = [-9e9, -9e9, -9e9];
    for (let i = 0; i < box.getCount(); i++) box.getElement(i, []).forEach((v, a) => { const w = v * m[a * 5] + m[12 + a]; lo[a] = Math.min(lo[a], w); hi[a] = Math.max(hi[a], w); });
    if (/stone|rock|wood|lion|burner/.test(node.getName())) console.log(node.getName(), lo.map((v) => v.toFixed(1)).join(), hi.map((v) => v.toFixed(1)).join(), p.listSemantics().join());
  }
  console.log(name, root.listMaterials().map((m) => `${m.getName()}:${m.getAlphaMode()}`).join(' '), root.listTextures().map((t) => t.getSize()!.join('x')).join(' '));
}
