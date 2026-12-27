import { BufferAttribute, BufferGeometry, Group, Mesh, Sphere, Vector3, type Material } from 'three';
import { HEIGHT_RES as N, WORLD_SIZE } from '../shared/layout.ts';
import { CELL } from './heightfield.ts';

const CELLS = 64;
const STRIDES = [1, 2, 4, 8];
const SKIRT = 3;

/** Triangle strides over one tile plus skirts that hide cracks between LODs. */
function buildIndex(stride: number): BufferAttribute {
  const side = CELLS + 1, out: number[] = [];
  for (let j = 0; j < CELLS; j += stride) for (let i = 0; i < CELLS; i += stride) {
    const a = j * side + i, b = a + stride, c = a + stride * side, d = c + stride;
    out.push(a, c, b, b, c, d);
  }
  const top = [(k: number) => k, (k: number) => CELLS * side + k, (k: number) => k * side, (k: number) => k * side + CELLS];
  top.forEach((edge, e) => {
    const low = (k: number) => side * side + e * side + k;
    for (let k = 0; k < CELLS; k += stride) {
      const a = edge(k), b = edge(k + stride), c = low(k), d = low(k + stride);
      if (e === 0 || e === 3) out.push(a, b, c, b, d, c);
      else out.push(a, c, b, b, c, d);
    }
  });
  return new BufferAttribute(new Uint16Array(out), 1);
}

export class Terrain extends Group {
  private tiles: { mesh: Mesh; center: Vector3; lod: number }[] = [];
  private indices = STRIDES.map(buildIndex);

  constructor(heights: Float32Array, material: Material) {
    super();
    const side = CELLS + 1, half = WORLD_SIZE / 2;
    const h = (i: number, j: number) => heights[Math.min(N - 1, Math.max(0, j)) * N + Math.min(N - 1, Math.max(0, i))];
    for (let tz = 0; tz < (N - 1) / CELLS; tz++) for (let tx = 0; tx < (N - 1) / CELLS; tx++) {
      const count = side * side + side * 4;
      const pos = new Float32Array(count * 3), nor = new Int8Array(count * 4);
      const n = new Vector3();
      const put = (v: number, i: number, j: number, drop: number) => {
        const gi = tx * CELLS + i, gj = tz * CELLS + j;
        pos.set([gi * CELL - half, h(gi, gj) - drop, gj * CELL - half], v * 3);
        n.set(h(gi - 1, gj) - h(gi + 1, gj), 2 * CELL, h(gi, gj - 1) - h(gi, gj + 1)).normalize();
        nor.set([n.x * 127, n.y * 127, n.z * 127, 0], v * 4);
      };
      for (let j = 0; j < side; j++) for (let i = 0; i < side; i++) put(j * side + i, i, j, 0);
      for (let k = 0; k < side; k++) {
        const base = side * side;
        put(base + k, k, 0, SKIRT); put(base + side + k, k, CELLS, SKIRT);
        put(base + side * 2 + k, 0, k, SKIRT); put(base + side * 3 + k, CELLS, k, SKIRT);
      }
      const g = new BufferGeometry();
      g.setAttribute('position', new BufferAttribute(pos, 3));
      g.setAttribute('normal', new BufferAttribute(nor, 4, true));
      g.setIndex(this.indices[0]);
      g.computeBoundingSphere();
      const mesh = new Mesh(g, material);
      mesh.receiveShadow = true;
      mesh.matrixAutoUpdate = false;
      this.add(mesh);
      this.tiles.push({ mesh, center: (g.boundingSphere as Sphere).center.clone(), lod: 0 });
    }
  }

  update(eye: Vector3): void {
    for (const t of this.tiles) {
      const d = Math.hypot(t.center.x - eye.x, t.center.z - eye.z);
      const lod = d < 90 ? 0 : d < 190 ? 1 : d < 330 ? 2 : 3;
      t.mesh.castShadow = d < 130;
      if (lod === t.lod) continue;
      t.lod = lod;
      t.mesh.geometry.setIndex(this.indices[lod]);
    }
  }
}
