/** Counts triangles, bones and clips of every model, so the asset checker can list them without loading them. Usage: node tools/bake/inventory.ts */
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../../public/assets/models/', import.meta.url)), out: Record<string, { kb: number; tris: number; bones: number; clips: number; nodes: Record<string, number> }> = {};
interface Json { nodes?: { name?: string; mesh?: number }[]; meshes?: { primitives: { indices?: number; attributes: { POSITION: number } }[] }[]; accessors: { count: number }[]; skins?: { joints: number[] }[]; animations?: unknown[] }
for (const file of (readdirSync(ROOT, { recursive: true }) as string[]).filter((f) => f.endsWith('.glb')).sort()) {
  const data = readFileSync(ROOT + file), json = JSON.parse(data.subarray(20, 20 + data.readUInt32LE(12)).toString()) as Json, nodes: Record<string, number> = {};
  for (const { name = '', mesh } of json.nodes ?? []) if (mesh !== undefined) nodes[name] = (nodes[name] ?? 0) + json.meshes![mesh].primitives.reduce((sum, p) => sum + json.accessors[p.indices ?? p.attributes.POSITION].count / 3, 0);
  out[file.replace('.glb', '')] = { kb: Math.round(data.length / 1024), tris: Object.values(nodes).reduce((a, b) => a + b, 0), bones: new Set(json.skins?.flatMap((s) => s.joints)).size, clips: json.animations?.length ?? 0, nodes };
}
writeFileSync(fileURLToPath(new URL('../../src/inspect/inventory.json', import.meta.url)), JSON.stringify(out));
console.log(Object.entries(out).map(([f, v]) => `${f}\t${v.tris}\t${v.bones} tulang\t${v.clips} gerakan\t${v.kb} KB`).join('\n'));
