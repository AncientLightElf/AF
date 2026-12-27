import { Document, NodeIO, type Material, type Texture } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression, KHRMeshQuantization } from '@gltf-transform/extensions';
import { quantize, reorder } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import { statSync } from 'node:fs';
import sharp from 'sharp';

export const MODELS = new URL('../../public/assets/models/', import.meta.url).pathname;
export const TEXTURES = new URL('../../public/assets/textures/', import.meta.url).pathname;
/** Folder holding the extracted source packages, see tools/bake/fetch-sources.sh. */
export const SOURCES = process.env.JSV_ASSET_SRC ?? new URL('../../assets-src/', import.meta.url).pathname;

export interface MeshData {
  positions: number[] | Float32Array;
  normals: number[] | Float32Array;
  uvs?: number[] | Float32Array;
  /** Linear RGB(A) per vertex. */
  colors?: number[] | Float32Array;
  indices: number[] | Uint32Array;
}

export const createDocument = () => {
  const doc = new Document();
  doc.createBuffer();
  doc.createScene('Scene');
  return doc;
};

const f32 = (a: number[] | Float32Array) => (a instanceof Float32Array ? a : new Float32Array(a));

export function addMesh(doc: Document, name: string, data: MeshData, material: Material, extras: object = {}) {
  const buffer = doc.getRoot().listBuffers()[0];
  const accessor = (type: 'VEC2' | 'VEC3' | 'VEC4', array: Float32Array) =>
    doc.createAccessor().setType(type).setArray(array as Float32Array<ArrayBuffer>).setBuffer(buffer);
  const prim = doc.createPrimitive()
    .setMaterial(material)
    .setAttribute('POSITION', accessor('VEC3', f32(data.positions)))
    .setAttribute('NORMAL', accessor('VEC3', f32(data.normals)))
    .setIndices(doc.createAccessor().setType('SCALAR').setArray(new Uint32Array(data.indices)).setBuffer(buffer));
  if (data.uvs) prim.setAttribute('TEXCOORD_0', accessor('VEC2', f32(data.uvs)));
  if (data.colors) {
    const vertexCount = data.positions.length / 3;
    prim.setAttribute('COLOR_0', accessor(data.colors.length / vertexCount === 4 ? 'VEC4' : 'VEC3', f32(data.colors)));
  }
  const node = doc.createNode(name).setMesh(doc.createMesh(name).addPrimitive(prim)).setExtras(extras as Record<string, unknown>);
  doc.getRoot().listScenes()[0].addChild(node);
  return node;
}

export async function loadTexture(doc: Document, name: string, file: string, size = 1024, edit?: (s: sharp.Sharp) => sharp.Sharp, finish?: (s: sharp.Sharp) => Promise<sharp.Sharp>): Promise<Texture> {
  let img = sharp(file).resize(size, size, { fit: 'fill' });
  if (edit) img = edit(img);
  if (finish) img = await finish(img);
  const data = await img.webp({ quality: 86, alphaQuality: 95 }).toBuffer();
  return doc.createTexture(name).setImage(new Uint8Array(data)).setMimeType('image/webp');
}

export async function writeGLB(doc: Document, file: string, compress = true): Promise<void> {
  await MeshoptEncoder.ready;
  await MeshoptDecoder.ready;
  if (compress) {
    await doc.transform(
      reorder({ encoder: MeshoptEncoder }),
      quantize({ quantizePosition: 14, quantizeNormal: 10, quantizeTexcoord: 14, quantizeColor: 8 }),
    );
    doc.createExtension(KHRMeshQuantization).setRequired(true);
    doc.createExtension(EXTMeshoptCompression).setRequired(true)
      .setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.FILTER });
  }
  if (doc.getRoot().listTextures().length) {
    const { EXTTextureWebP } = await import('@gltf-transform/extensions');
    doc.createExtension(EXTTextureWebP).setRequired(true);
  }
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS)
    .registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });
  await io.write(MODELS + file, doc);
  console.log(file, (statSync(MODELS + file).size / 1024).toFixed(0), 'KB');
}
