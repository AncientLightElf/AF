import type { World } from '../world/world.ts';
import { HOUSES, PLACES, VILLAGE_TRAIL, LAKE_TRAIL, SUMMIT_TRAIL, PAVILION_TRAIL, ZONES, paddy, type Place, type Vec3 } from '../shared/layout.ts';

/** Metres of the valley the map covers, from its middle to each side. */
const HALF = 344, SIZE = 688;
const SPOTS: readonly Place[] = [...PLACES, ...ZONES.map((z): Place => ({ id: z.biome, name: z.name, about: 'Tanah liar', x: z.x, z: z.z, arrive: [z.x, z.z + z.r * 0.55, 0] }))];
const PIN = '<svg viewBox="0 0 24 30" aria-hidden="true"><path d="M12 29C5 19 2 15.5 2 11a10 10 0 0 1 20 0c0 4.5-3 8-10 18z"/><circle cx="12" cy="11" r="3.6"/></svg>';

/** Draws the valley from above once: the ground from its own heights, then ways, fields and roofs. */
function paint(world: World): HTMLCanvasElement {
  const canvas = document.createElement('canvas'), ctx = canvas.getContext('2d')!, { ground } = world, image = ctx.createImageData(SIZE, SIZE), d = image.data;
  canvas.width = canvas.height = SIZE;
  for (let j = 0; j < SIZE; j++) for (let i = 0; i < SIZE; i++) {
    const x = i - HALF, z = j - HALF, h = ground.height(x, z), k = (j * SIZE + i) * 4;
    let c: number[];
    if (h < 0) { const deep = Math.min(1, -h / 2.5); c = [96 - 44 * deep, 158 - 46 * deep, 172 - 30 * deep]; }
    else {
      const sx = ground.height(x - 1.5, z) - ground.height(x + 1.5, z), sz = ground.height(x, z - 1.5) - ground.height(x, z + 1.5), n = 1 / Math.hypot(sx, 3, sz), light = 0.62 + 0.62 * Math.max(0, (-sx * 0.62 + 3 * 0.55 - sz * 0.42) * n), steep = Math.min(1, Math.max(0, (0.86 - 3 * n) * 4)), green = ground.grass(x, z) * (1 - steep), high = Math.min(1, h / 90);
      c = [148, 141, 126].map((rock, q) => (rock + high * 40) * (1 - green) + [112 + high * 40, 140 + high * 20, 78 + high * 30][q] * green);
      const trail = ground.trail(x, z);
      c = c.map((v, q) => (v * (1 - trail) + [222, 198, 150][q] * trail) * light);
      if (h < 0.35 && ground.shore(x, z) < 1.5) c = [70, 104, 104];
    }
    const field = x > 90 && z > 20 && z < 110 ? paddy(x, z) : null;
    if (field) c = field.edge > 0.5 ? (field.level % 2 ? [126, 176, 150] : [138, 184, 120]) : [96, 100, 84];
    d[k] = c[0]; d[k + 1] = c[1]; d[k + 2] = c[2]; d[k + 3] = 255;
  }
  ctx.putImageData(image, 0, 0);
  ctx.translate(HALF, HALF);
  ctx.lineCap = ctx.lineJoin = 'round';
  for (const [style, width] of [['rgb(60 46 34 / 0.55)', 4.5], ['#ecd9ae', 2.4]] as const) for (const line of [VILLAGE_TRAIL, LAKE_TRAIL, SUMMIT_TRAIL, PAVILION_TRAIL] as Vec3[][]) {
    ctx.strokeStyle = style; ctx.lineWidth = width; ctx.beginPath();
    line.forEach(([x, , z]) => ctx.lineTo(x, z));
    ctx.stroke();
  }
  for (const { x, z, yaw, scale } of HOUSES) { ctx.save(); ctx.translate(x, z); ctx.rotate(-yaw); ctx.fillStyle = '#2f3b4a'; ctx.fillRect(-10 * scale, -8 * scale, 20 * scale, 16 * scale); ctx.fillStyle = '#4e5f74'; ctx.fillRect(-10 * scale, -8 * scale, 20 * scale, 8 * scale); ctx.restore(); }
  return canvas;
}

export interface Dot { x: number; z: number; folk: boolean }

/** The round map in the corner and the large one it opens. */
export class Chart {
  onTravel: (place: Place) => void = () => undefined;
  onOpen: () => void = () => undefined;
  onClose: () => void = () => undefined;
  private picture?: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private place: HTMLElement;
  private board: HTMLElement;
  private rows: HTMLElement;
  private me: HTMLElement;
  private at = { x: 0, z: 0, yaw: 0 };
  private drawn = 0;

  constructor(mini: HTMLElement, private dialog: HTMLDialogElement) {
    const canvas = mini.querySelector('canvas')!;
    this.ctx = canvas.getContext('2d')!;
    canvas.width = canvas.height = 264;
    this.place = mini.querySelector('span')!;
    this.board = dialog.querySelector('.board')!;
    this.rows = dialog.querySelector('.places')!;
    this.me = dialog.querySelector('.me')!;
    mini.addEventListener('click', () => this.open());
    dialog.querySelector('.close')!.addEventListener('click', () => dialog.close());
    dialog.addEventListener('click', (e) => { if (e.target === dialog) dialog.close(); });
    dialog.addEventListener('close', () => this.onClose());
    for (const spot of SPOTS) {
      const pin = document.createElement('button'), row = document.createElement('li'), go = document.createElement('button'), name = document.createElement('b'), about = document.createElement('small');
      pin.type = go.type = 'button';
      pin.className = spot.main ? 'pin' : 'pin minor';
      pin.innerHTML = PIN;
      pin.append(Object.assign(document.createElement('span'), { textContent: spot.name }));
      pin.style.left = `${((spot.x + HALF) / SIZE) * 100}%`; pin.style.top = `${((spot.z + HALF) / SIZE) * 100}%`;
      name.textContent = spot.name; about.textContent = spot.about;
      go.append(name, about, Object.assign(document.createElement('i'), { className: 'far' }));
      go.setAttribute('aria-label', `Pergi ke ${spot.name}`);
      row.append(go);
      row.dataset.place = spot.id;
      pin.addEventListener('click', () => { go.focus(); row.scrollIntoView({ block: 'nearest' }); });
      go.addEventListener('focus', () => this.mark(spot.id));
      go.addEventListener('pointerenter', () => this.mark(spot.id));
      go.addEventListener('click', () => { dialog.close(); this.onTravel(spot); });
      pin.dataset.place = spot.id;
      if (spot.id === 'gate') pin.classList.add('above');
      this.board.append(pin);
      this.rows.append(row);
    }
  }
  get shown(): boolean { return this.dialog.open; }

  private mark(id: string): void { for (const el of this.dialog.querySelectorAll<HTMLElement>('[data-place]')) el.classList.toggle('on', el.dataset.place === id); }

  /** Called once the ground is known. */
  draw(world: World): void {
    this.picture = paint(world);
    this.board.prepend(this.picture);
  }
  open(): void {
    if (!this.picture || this.dialog.open) return;
    this.onOpen();
    this.dialog.showModal();
    this.me.style.left = `${((this.at.x + HALF) / SIZE) * 100}%`; this.me.style.top = `${((this.at.z + HALF) / SIZE) * 100}%`; this.me.style.rotate = `${-this.at.yaw}rad`;
    const here = this.nearest();
    this.mark(here?.id ?? '');
    for (const spot of SPOTS) this.rows.querySelector(`[data-place=${spot.id}] .far`)!.textContent = `${Math.round(Math.hypot(spot.x - this.at.x, spot.z - this.at.z))} m`;
  }
  private nearest(): Place | undefined { return SPOTS.map((s) => ({ s, d: Math.hypot(s.x - this.at.x, s.z - this.at.z) })).filter(({ s, d }) => d < (s.main ? 58 : 34)).sort((a, b) => a.d - b.d)[0]?.s; }

  /** `yaw` is where the camera looks; the map keeps north up. */
  update(now: number, x: number, z: number, yaw: number, dots: Iterable<Dot>): void {
    this.at = { x, z, yaw };
    if (!this.picture || now - this.drawn < 90) return;
    this.drawn = now;
    const { ctx, picture } = this, R = 132, zoom = 1.5, sx = (px: number) => R + (px - x) * zoom, sy = (pz: number) => R + (pz - z) * zoom;
    ctx.save();
    ctx.clearRect(0, 0, 264, 264);
    ctx.beginPath(); ctx.arc(R, R, R - 3, 0, 6.284); ctx.clip();
    ctx.fillStyle = '#8d897e'; ctx.fillRect(0, 0, 264, 264);
    ctx.drawImage(picture, sx(-HALF), sy(-HALF), SIZE * zoom, SIZE * zoom);
    // The view, then others, then oneself.
    const look = ctx.createRadialGradient(R, R, 8, R, R, 92);
    look.addColorStop(0, 'rgb(255 255 255 / 0.55)'); look.addColorStop(1, 'rgb(255 255 255 / 0)');
    ctx.fillStyle = look; ctx.beginPath(); ctx.moveTo(R, R); ctx.arc(R, R, 92, -yaw - Math.PI / 2 - 0.5, -yaw - Math.PI / 2 + 0.5); ctx.fill();
    ctx.lineWidth = 2.5; ctx.strokeStyle = '#17142e';
    for (const { x: px, z: pz, folk } of dots) { ctx.fillStyle = folk ? '#ffe08a' : '#ffffff'; ctx.beginPath(); ctx.arc(sx(px), sy(pz), 5, 0, 6.284); ctx.fill(); ctx.stroke(); }
    ctx.restore();
    // Main places stay on the rim to point the way.
    for (const s of SPOTS) {
      const dx = (s.x - x) * zoom, dz = (s.z - z) * zoom, d = Math.hypot(dx, dz), rim = R - 13;
      if (d < 14 || (!s.main && d > rim)) continue;
      const k = Math.min(1, rim / d), px = R + dx * k, py = R + dz * k;
      ctx.save(); ctx.translate(px, py); ctx.rotate(Math.PI / 4);
      ctx.fillStyle = s.main ? '#b3a8ff' : '#eceef8'; ctx.strokeStyle = '#17142e'; ctx.lineWidth = 3;
      const size = k < 1 ? 11 : 15; ctx.strokeRect(-size / 2, -size / 2, size, size); ctx.fillRect(-size / 2, -size / 2, size, size); ctx.restore();
    }
    ctx.save(); ctx.translate(R, R); ctx.rotate(-yaw);
    ctx.fillStyle = '#fff'; ctx.strokeStyle = '#17142e'; ctx.lineWidth = 4; ctx.lineJoin = 'round';
    ctx.beginPath(); ctx.moveTo(0, -15); ctx.lineTo(11, 12); ctx.lineTo(0, 6); ctx.lineTo(-11, 12); ctx.closePath(); ctx.stroke(); ctx.fill(); ctx.restore();
    const text = this.nearest()?.name ?? 'Lembah Giok';
    if (this.place.textContent !== text) this.place.textContent = text;
  }
}
