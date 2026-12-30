/** Single source of truth for the valley. Units are metres, -Z is north, water level is y = 0. */
export type Vec2 = readonly [x: number, z: number];
export type Vec3 = readonly [x: number, y: number, z: number];

export const WORLD_SIZE = 768;
export const HEIGHT_RES = 1025;
export const HEIGHT_MIN = -8;
export const HEIGHT_RANGE = 200;

export const SPAWN: Vec3 = [4, 2, 47];
export const SPAWN_YAW = 0.02;

/** Direction towards the sun. */
export const SUN_DIR: Vec3 = [-0.74, 0.46, -0.49];

export const RIVER_NORTH: Vec2[] = [
  [-60, -400], [30, -335], [48, -275], [-8, -225], [-34, -175], [12, -130], [28, -90], [4, -55], [0, -20],
];
export const RIVER_SOUTH: Vec2[] = [
  [6, 2], [46, 32], [84, 62], [92, 105], [58, 150], [62, 205], [110, 260], [100, 330], [130, 400],
];
export const RIVER_HALF_WIDTH = 7.5;

/** Overlapping ellipses: x, z, radius x, radius z. */
export const LAKE: readonly (readonly [number, number, number, number])[] = [
  [0, 0, 32, 22], [14, 15, 24, 15], [-14, 8, 18, 17], [10, -16, 20, 14],
  // The tortoise's lake, west.
  [-192, 62, 34, 25], [-208, 80, 20, 17], [-174, 50, 17, 13],
];

/** Stepped streams: x, y, z of the water surface. */
export const CASCADES: { width: number; points: Vec3[] }[] = [
  {
    width: 3.6,
    points: [
      [-82, 15.2, -26], [-68, 14.6, -19], [-57.5, 14.1, -13], [-55, 13.6, -11.8], [-53.2, 7.4, -10.6], [-49, 6.7, -8],
      [-45.5, 6.4, -5.5], [-43.8, 3.6, -4.2], [-39, 3.0, -1], [-35.5, 2.7, 1], [-33.8, 0.8, 2], [-29, 0.05, 4.5], [-24, -0.1, 6],
    ],
  },
  {
    width: 2.2,
    points: [
      [-76, 14.9, -4], [-64, 14.4, -2], [-57, 13.8, 0.5], [-55.2, 9.2, 1], [-51.5, 8.6, 1.5], [-49.8, 4.6, 1.2],
      [-45, 4, -0.5], [-40.5, 3.1, -0.8],
    ],
  },
];

export const PAVILION: { position: Vec3; yaw: number; plateau: number } = {
  position: [64, 14, -30], yaw: -0.72, plateau: 14,
};

/** Trail from the shore up to the pavilion: x, y, z of the walking surface. */
export const TRAIL: Vec3[] = [
  [6, 1.6, 52], [20, 1.7, 49], [34, 1.8, 57], [47, 1.8, 61], [55.5, 1.75, 56.8],
];
export const EAST_TRAIL: Vec3[] = [
  [72.5, 1.75, 35.2], [73, 2.0, 27], [66, 3.4, 14], [59, 5, 3], [55, 5.8, -4],
];
export const BRIDGE: { position: Vec3; yaw: number; length: number } = {
  position: [64, 1.7, 46], yaw: Math.atan2(17, -21.6), length: 27.5,
};
export const PAVILION_TRAIL: Vec3[] = [
  [26, 1.2, -19], [34, 2.0, -14], [43, 3.6, -8], [55, 5.8, -4], [68, 8.2, -5], [79, 10.8, -13], [81, 13, -24], [73, 14, -29],
];
export const VALLEY_TRAIL: Vec3[] = [
  [26, 1.2, -19], [31, 1.6, -40], [44, 2.6, -72], [48, 3.2, -110], [36, 3, -150], [10, 3, -185], [26, 3.2, -230],
];
export const WEST_TRAIL: Vec3[] = [
  [6, 1.6, 52], [-14, 1.8, 46], [-34, 2.8, 34], [-52, 6, 28], [-68, 10.5, 22], [-78, 14.3, 10],
];
/** From the bridge across the meadow, past the rice terraces, up to the temple gate. */
export const VILLAGE_TRAIL: Vec3[] = [
  [73, 2, 27], [90, 2.3, 33], [106, 2.8, 48], [114, 3.4, 72], [126, 3.9, 93], [145, 4.9, 100], [165, 6.8, 99], [184, 8.9, 95], [196, 11.2, 93], [203, 12.9, 91],
];
export const LAKE_TRAIL: Vec3[] = [
  [-14, 1.8, 46], [-36, 2.6, 61], [-62, 3.2, 72], [-92, 3.4, 71], [-120, 2.8, 64], [-140, 1.9, 56], [-150, 1.5, 40], [-166, 1.4, 27], [-182, 1.2, 27],
];
export const SUMMIT_TRAIL: Vec3[] = [
  [48, 3.2, -110], [78, 4.6, -120], [110, 9, -127], [138, 14.5, -118], [158, 20.5, -98], [180, 27, -80], [206, 33, -76], [232, 38.5, -92], [237, 42.5, -116], [225, 45.5, -131], [208, 46, -127],
];

/** The three landmarks. */
export const GATE = { x: 213, z: 90, y: 13, yaw: -Math.PI / 2 } as const;
export const SUMMIT = { x: 206, z: -116, y: 46 } as const;
export const TORTOISE = { x: -200, z: 94, yaw: -2.25 } as const;

/** Terraced paddies: rings around a point at the foot of the slope, each a step higher. */
export const RICE = { x: 120, z: 92, from: 17, ring: 8, rings: 7, rise: 0.8, base: 3.9, start: -1.12, end: -0.22, cell: 17 } as const;
const wave = (x: number, z: number) => Math.sin(x * 0.085 + z * 0.041) * 1.3 + Math.sin(z * 0.13 - x * 0.05) * 0.9;
/** The paddy a spot lies in: level of its bed and metres to its bank. */
export function paddy(x: number, z: number): { level: number; y: number; edge: number } | null {
  const dx = x - RICE.x, dz = z - RICE.z, r = Math.hypot(dx, dz) + wave(x, z), angle = Math.atan2(dz, dx), k = (r - RICE.from) / RICE.ring, level = Math.floor(k);
  if (k < 0 || k >= RICE.rings || angle < RICE.start || angle > RICE.end) return null;
  const middle = RICE.from + (level + 0.5) * RICE.ring, along = (angle - RICE.start) * middle + level * 6.5, part = along / RICE.cell, cut = Math.abs(part - Math.round(part)) * RICE.cell;
  return { level, y: RICE.base + level * RICE.rise, edge: Math.min((k - level) * RICE.ring, (level + 1 - k) * RICE.ring, cut, (angle - RICE.start) * r, (RICE.end - angle) * r) };
}

/** Village buildings: kind in the model file, spot, ground level, turn and size. */
export interface House { kind: 'hall' | 'hallS' | 'pagoda' | 'pagodaS' | 'pavilion' | 'gate'; x: number; z: number; y: number; yaw: number; scale: number; /** Colours of the village instead of temple red. */ plain?: boolean }
export const HOUSES: readonly House[] = [
  { kind: 'hallS', x: 138, z: 117, y: 5.3, yaw: 2.95, scale: 0.6, plain: true }, { kind: 'hallS', x: 156, z: 121, y: 6.8, yaw: 3.3, scale: 0.64, plain: true }, { kind: 'hallS', x: 175, z: 117, y: 8.2, yaw: 3.0, scale: 0.6, plain: true },
  { kind: 'hallS', x: 146, z: 137, y: 7.4, yaw: 2.3, scale: 0.58, plain: true }, { kind: 'hall', x: 168, z: 142, y: 9.1, yaw: 3.25, scale: 0.56, plain: true }, { kind: 'hallS', x: 192, z: 60, y: 10.9, yaw: 1.2 + Math.PI, scale: 0.6, plain: true },
  { kind: 'pagodaS', x: 194, z: 126, y: 11.6, yaw: 2.6, scale: 0.72 }, { kind: 'pagodaS', x: 176, z: 28, y: 12.2, yaw: 0.6 + Math.PI, scale: 0.62 }, { kind: 'gate', x: 118.5, z: 81, y: 3.7, yaw: 0.48, scale: 0.62 },
];
/** Height of the village slope: level with the paddies, then steeper up to the gate. */
export function slope(x: number, z: number): number { const r = Math.hypot(x - RICE.x, z - RICE.z), up = Math.min(1, Math.max(0, (r - 70) / 18)); return RICE.base + 0.1 * Math.min(56, Math.max(0, r - RICE.from)) + 3.7 * up * up * (3 - 2 * up); }

/** Spots that wild plants and loose rocks leave free. */
export const built = (x: number, z: number): boolean =>
  !!paddy(x, z) || HOUSES.some((h) => Math.hypot(x - h.x, z - h.z) < 13 * h.scale + 4) || Math.hypot(x - GATE.x + 10, z - GATE.z) < 19 || Math.hypot(x - SUMMIT.x, z - SUMMIT.z) < 15 || Math.hypot(x - TORTOISE.x, z - TORTOISE.z) < 15;

export interface CliffPlacement {
  asset: 'mesa_a' | 'mesa_b' | 'pillar_a' | 'float_a' | 'float_b' | 'crag_a' | 'crag_b';
  position: Vec3;
  yaw: number;
  scale: number | Vec3;
  /** Collides and casts shadows. */
  near?: boolean;
}

export const CLIFFS: CliffPlacement[] = [
  // Framing massifs of the reference image.
  { asset: 'mesa_a', position: [-82, -6, -372], yaw: 0.12, scale: [0.82, 0.74, 0.85] },
  { asset: 'mesa_b', position: [218, -4, -262], yaw: -0.5, scale: [0.85, 0.74, 0.85] },
  { asset: 'mesa_b', position: [-262, 0, -190], yaw: 1.9, scale: [0.8, 0.72, 0.8] },
  { asset: 'pillar_a', position: [150, 0, -400], yaw: 0.7, scale: [0.8, 0.62, 0.8] },
  { asset: 'pillar_a', position: [-250, 6, -330], yaw: 2.3, scale: [1, 0.9, 1] },
  { asset: 'mesa_a', position: [-410, -6, 60], yaw: 1.6, scale: [0.8, 0.62, 0.8] },
  { asset: 'mesa_a', position: [400, -6, 40], yaw: -1.4, scale: [0.8, 0.62, 0.8] },
  { asset: 'mesa_b', position: [-130, 0, 320], yaw: 3.0, scale: 0.65 },
  { asset: 'mesa_b', position: [250, 0, 270], yaw: 2.2, scale: 0.65 },
  // Hazy backdrop layers.
  { asset: 'mesa_b', position: [-330, -10, -620], yaw: 0.4, scale: [1.5, 1.3, 1.5] },
  { asset: 'mesa_a', position: [260, -10, -690], yaw: 0.2, scale: [1.3, 1.05, 1.2] },
  { asset: 'pillar_a', position: [40, -10, -800], yaw: 1.1, scale: [1.5, 0.95, 1.5] },
  { asset: 'mesa_a', position: [470, -10, -480], yaw: -0.8, scale: [1.3, 1.2, 1.3] },
  { asset: 'mesa_b', position: [-140, -20, -1100], yaw: 0.1, scale: [2.4, 1.6, 2] },
  { asset: 'mesa_a', position: [-560, -20, -260], yaw: 1.3, scale: [1.6, 1.2, 1.6] },
  { asset: 'mesa_b', position: [560, -20, 60], yaw: -1.5, scale: [1.6, 1.1, 1.6] },
  { asset: 'mesa_a', position: [40, -20, 620], yaw: 3.1, scale: [1.6, 1.0, 1.6] },
  // Floating mountains.
  { asset: 'float_a', position: [84, 176, -540], yaw: 0.5, scale: 0.85 },
  { asset: 'float_b', position: [190, 262, -760], yaw: 1.7, scale: 1.05 },
  { asset: 'float_b', position: [22, 252, -860], yaw: 2.7, scale: 0.95 },
  { asset: 'float_a', position: [-215, 250, -700], yaw: 3.6, scale: 0.8 },
  // Playable crags: pavilion bluff and waterfall shoulder.
  { asset: 'crag_a', position: [47.5, -1.5, -27], yaw: -1.75, scale: [0.8, 0.86, 0.72], near: true },
  { asset: 'crag_b', position: [54, -1, -43], yaw: -2.4, scale: [0.8, 0.8, 0.75], near: true },
  { asset: 'crag_b', position: [-58, 1, -20], yaw: 1.2, scale: [0.62, 0.72, 0.6], near: true },
  { asset: 'crag_a', position: [-60, 1, 9], yaw: 1.9, scale: [0.55, 0.62, 0.55], near: true },
];

/** High falls: start on the massif, land in the valley. `towards` is the horizontal outward direction. */
export const HIGH_FALLS: { cliff: number; angle: number; width: number }[] = [
  { cliff: 0, angle: 0.55, width: 9 },
  { cliff: 1, angle: -0.95, width: 7 },
  { cliff: 2, angle: 1.25, width: 6 },
];

export type Biome = 'bamboo' | 'quarry' | 'grotto' | 'volcano' | 'frost' | 'ruins';
/** Regions with their own ground, plants and minerals: centre and radius. */
export interface Zone { biome: Biome; name: string; x: number; z: number; r: number }
export const ZONES: readonly Zone[] = [
  { biome: 'bamboo', name: 'Rumpun Bambu', x: 6, z: 108, r: 32 },
  { biome: 'quarry', name: 'Bukit Tambang', x: -92, z: 112, r: 36 },
  { biome: 'grotto', name: 'Taman Kristal', x: -66, z: 200, r: 27 },
  { biome: 'ruins', name: 'Reruntuhan Kuno', x: 62, z: -190, r: 28 },
  { biome: 'volcano', name: 'Tanah Obsidian', x: -92, z: -128, r: 44 },
  { biome: 'frost', name: 'Padang Es Utara', x: -56, z: -284, r: 60 },
];
/** 1 in the heart of a zone, 0 outside. */
export const within = (zone: Zone, x: number, z: number) => Math.min(1, Math.max(0, (zone.r - Math.hypot(x - zone.x, z - zone.z)) / 9));
export const zoneAt = (x: number, z: number): Zone | undefined => ZONES.find((zone) => within(zone, x, z) > 0.2);

/** Places on the map: where they are drawn and where a traveller arrives, with the way to face. */
export interface Place { id: string; name: string; about: string; x: number; z: number; arrive: readonly [x: number, z: number, yaw: number]; main?: boolean }
export const PLACES: readonly Place[] = [
  { id: 'camp', name: 'Danau Giok', about: 'Tempat awal di tepi danau', x: 4, z: 40, arrive: [4, 47, 0.02], main: true },
  { id: 'tortoise', name: 'Telaga Kura-kura', about: 'Kura-kura raksasa di antara pilar batu', x: -190, z: 58, arrive: [-184, 29, 2.95], main: true },
  { id: 'gate', name: 'Gerbang Purba', about: 'Reruntuhan kuil dengan portal di tebing', x: 210, z: 90, arrive: [178, 97, -1.35], main: true },
  { id: 'village', name: 'Kampung Terasering', about: 'Sawah bertingkat dan rumah penduduk', x: 152, z: 74, arrive: [112, 64, -2.0], main: true },
  { id: 'summit', name: 'Puncak Kembar', about: 'Kuil di puncak dengan dua tiang miring', x: 206, z: -116, arrive: [189, -104, -0.95], main: true },
  { id: 'pavilion', name: 'Paviliun Awan', about: 'Paviliun di atas tebing', x: 64, z: -30, arrive: [79, -15, 0.75] },
  { id: 'falls', name: 'Bukit Air Terjun', about: 'Bukit berlumut di barat danau', x: -84, z: -8, arrive: [-78, 10, 0.4] },
];
/** The foot of the light in the temple gate. */
export const PORTAL_AT = { x: GATE.x + 1.4, z: GATE.z };
