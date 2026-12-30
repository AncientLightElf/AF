import {
  ACESFilmicToneMapping, AnimationMixer, Box3, Color, DirectionalLight, GridHelper, HemisphereLight, Mesh, MeshBasicMaterial, MeshNormalMaterial, PerspectiveCamera, PMREMGenerator, Scene, SkeletonHelper, SphereGeometry, Vector3, WebGLRenderer,
  type AnimationAction, type Bone, type Material, type MeshStandardMaterial, type Object3D, type SkinnedMesh, type Texture,
} from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { Assets } from '../core/assets.ts';
import { GROUPS, catalog, type Entry, type GroupName } from './catalog.ts';
import './panel.css';

const NOTES = 'jade-spirit-valley-notes', number = new Intl.NumberFormat('id-ID'), VIEWS = [['full', 'Penuh'], ['wire', 'Segitiga'], ['color', 'Warna saja'], ['normal', 'Arah permukaan']] as const;
type View = (typeof VIEWS)[number][0];
const MAPS = ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap', 'alphaMap'] as const, MAP_NAMES: Record<(typeof MAPS)[number], string> = { map: 'warna', normalMap: 'normal', roughnessMap: 'kasar', metalnessMap: 'logam', aoMap: 'AO', emissiveMap: 'cahaya', alphaMap: 'alpha' };

interface Facts { tris: number; verts: number; meshes: number; materials: Material[]; textures: Map<Texture, string[]>; bones: Bone[]; size: Vector3; low: number; findings: string[] }
const el = <K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> = {}, ...children: (Node | string)[]): HTMLElementTagNameMap[K] => { const node = Object.assign(document.createElement(tag), props); node.append(...children); return node; };

function examine(root: Object3D, clips: readonly { name: string; duration: number }[], entry: Entry, phone: boolean): Facts {
  const materials = new Set<Material>(), textures = new Map<Texture, string[]>(), bones = new Set<Bone>(), box = new Box3().setFromObject(root, true), findings: string[] = [];
  let tris = 0, verts = 0, meshes = 0, loose = 0, bare = false, unwrapped = false;
  root.traverse((o) => {
    const mesh = o as SkinnedMesh;
    if (!mesh.isMesh) return;
    const { geometry } = mesh;
    meshes++;
    verts += geometry.getAttribute('position').count;
    tris += (geometry.index?.count ?? geometry.getAttribute('position').count) / 3;
    if (!geometry.getAttribute('normal')) bare = true;
    for (const m of [mesh.material].flat()) {
      materials.add(m);
      for (const key of MAPS) { const t = (m as MeshStandardMaterial)[key]; if (!t) continue; if (!geometry.getAttribute('uv')) unwrapped = true; const uses = textures.get(t) ?? []; if (!uses.includes(MAP_NAMES[key])) uses.push(MAP_NAMES[key]); textures.set(t, uses); }
    }
    if (mesh.isSkinnedMesh) {
      mesh.skeleton.bones.forEach((b) => bones.add(b));
      const w = geometry.getAttribute('skinWeight');
      for (let i = 0; i < w.count; i++) if (Math.abs(w.getX(i) + w.getY(i) + w.getZ(i) + w.getW(i) - 1) > 0.05) loose++;
    }
  });
  const size = box.getSize(new Vector3()), alive = ['Karakter', 'NPC', 'Penjaga', 'Makhluk', 'Tunggangan'].includes(entry.group), most = entry.group === 'Karakter' && phone ? 55000 : entry.budget;
  if (tris > most) findings.push(`Segitiga ${number.format(Math.round(tris))}, di atas batas wajar ${number.format(most)}. Perlu disederhanakan.`);
  if (alive && !bones.size) findings.push('Tidak punya rig.');
  if (alive && !clips.length) findings.push('Tidak punya animasi.');
  if (loose) findings.push(`${number.format(loose)} titik punya bobot tulang yang jumlahnya bukan 1. Bagian itu bisa tertarik saat bergerak.`);
  if (bones.size > 100) findings.push(`${bones.size} tulang. Berat untuk HP.`);
  for (const name of alive && clips.length ? ['idle', ...(clips.some((c) => c.name === 'fly') ? [] : ['walk'])] : []) if (!clips.some((c) => c.name === name)) findings.push(`Animasi "${name}" tidak ada.`);
  if (alive && Math.abs(box.min.y) > size.y * 0.04) findings.push(`Kaki ${box.min.y > 0 ? 'melayang' : 'tenggelam'} ${Math.abs(box.min.y * 100).toFixed(0)} cm dari lantai pada pose awal.`);
  for (const [t] of textures) { const { width = 0, height = 0 } = (t.image ?? {}) as { width?: number; height?: number }; if (Math.max(width, height) > 2048) findings.push(`Tekstur ${width}×${height} terlalu besar.`); }
  if (bare) findings.push('Ada mesh tanpa normal, bayangannya akan salah.');
  if (unwrapped) findings.push('Ada tekstur pada mesh tanpa UV.');
  if (materials.size > 8) findings.push(`${materials.size} material. Gabungkan supaya draw call turun.`);
  return { tris: Math.round(tris), verts, meshes, materials: [...materials], textures, bones: [...bones], size, low: box.min.y, findings };
}

/** Full-screen checker: a list of every asset, a stage to turn it on, and its numbers, rig, clips and a note for repairs. */
export class Inspector {
  private entries: Entry[];
  private notes: Record<string, string>;
  private renderer?: WebGLRenderer;
  private scene = new Scene();
  private camera = new PerspectiveCamera(32, 1, 0.01, 2000);
  private orbit?: OrbitControls;
  private grid = new GridHelper(1, 10, 0x6d72a0, 0x3a3f66);
  private marker = new Mesh(new SphereGeometry(1, 16, 12), new MeshBasicMaterial({ color: 0xff5a8a, depthTest: false }));
  private root: Object3D | null = null;
  private skeleton: SkeletonHelper | null = null;
  private mixer: AnimationMixer | null = null;
  private actions = new Map<string, AnimationAction>();
  private action: AnimationAction | null = null;
  private originals = new Map<Mesh, Material | Material[]>();
  private view: View = 'full';
  private bones = false;
  private spin = false;
  private paused = false;
  private picked: Bone | null = null;
  private current: Entry | null = null;
  private variant = 0;
  private asked = 0;
  private then = 0;
  private group: GroupName | '' = 'Karakter';
  private part: Record<'search' | 'groups' | 'list' | 'stage' | 'canvas' | 'title' | 'facts' | 'motion' | 'state', HTMLElement>;

  constructor(private dialog: HTMLDialogElement, valley: () => Promise<Assets>) {
    this.entries = catalog(valley);
    try { this.notes = JSON.parse(localStorage.getItem(NOTES) ?? '{}') as Record<string, string>; } catch { this.notes = {}; }
    const search = el('input', { type: 'search', placeholder: 'Cari nama aset' }), groups = el('select'), list = el('ul', { className: 'assets' }), canvas = el('canvas'), title = el('div', { className: 'who' }), facts = el('div', { className: 'facts' }), motion = el('div', { className: 'motion' }), state = el('p', { className: 'state' }), stage = el('div', { className: 'stage' }, canvas, state), copy = el('button', { type: 'button', className: 'plain', textContent: 'Salin catatan' }), back = el('button', { type: 'button', className: 'link back', textContent: 'Daftar aset' });
    search.setAttribute('aria-label', 'Cari nama aset'); groups.setAttribute('aria-label', 'Jenis aset'); state.setAttribute('role', 'status');
    canvas.setAttribute('aria-label', 'Pratinjau aset. Geser untuk memutar, cubit atau scroll untuk mendekat.');
    this.part = { search, groups, list, stage, canvas, title, facts, motion, state };
    groups.append(el('option', { value: '', textContent: `Semua (${this.entries.length})` }), ...GROUPS.map((g) => el('option', { value: g, textContent: `${g} (${this.entries.filter((e) => e.group === g).length})` })));
    groups.value = this.group;
    dialog.querySelector('.bench')!.append(el('div', { className: 'shelf' }, el('div', { className: 'tools' }, search, groups), list, copy), stage, el('div', { className: 'sheet' }, back, title, motion, facts));
    search.addEventListener('input', () => this.fill());
    groups.addEventListener('change', () => { this.group = groups.value as GroupName; this.fill(); });
    copy.addEventListener('click', () => void this.copy(copy));
    back.addEventListener('click', () => { dialog.classList.remove('viewing'); list.querySelector<HTMLElement>('[aria-current=true]')?.focus(); });
    dialog.querySelector('.close')!.addEventListener('click', () => dialog.close());
    dialog.addEventListener('close', () => this.stop());
    this.marker.renderOrder = 10; this.marker.visible = false;
    const sun = new DirectionalLight(0xfff0dc, 2.6);
    sun.position.set(-2, 4, 3);
    this.scene.add(sun, new HemisphereLight(0xcfd8ff, 0x4a4338, 0.7), this.grid, this.marker);
    this.scene.background = new Color(0x2a2e50);
    this.fill();
  }

  open(id?: string): void {
    this.dialog.showModal();
    const canvas = this.part.canvas as HTMLCanvasElement;
    if (!this.renderer) {
      this.renderer = new WebGLRenderer({ canvas, antialias: true });
      this.renderer.toneMapping = ACESFilmicToneMapping;
      const pmrem = new PMREMGenerator(this.renderer);
      this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
      this.scene.environmentIntensity = 0.7;
      this.orbit = new OrbitControls(this.camera, canvas);
      this.orbit.enableDamping = true;
      new ResizeObserver(() => this.fit()).observe(this.part.stage);
    }
    this.fit();
    this.then = performance.now();
    this.renderer.setAnimationLoop((now) => this.frame(now));
    const wide = matchMedia('(min-width: 900px)').matches, entry = this.entries.find((e) => e.id === id) ?? this.current ?? (wide ? this.entries[0] : null);
    if (entry && (id || wide)) void this.show(entry);
  }
  private stop(): void { this.renderer?.setAnimationLoop(null); this.clear(); this.dialog.classList.remove('viewing'); }
  private fit(): void {
    const { clientWidth: w, clientHeight: h } = this.part.stage;
    if (!w || !h || !this.renderer) return;
    this.renderer.setPixelRatio(Math.min(2, devicePixelRatio));
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  private fill(): void {
    const { list, search } = this.part, text = (search as HTMLInputElement).value.trim().toLowerCase();
    const found = this.entries.filter((e) => (text ? `${e.name} ${e.id} ${e.group}`.toLowerCase().includes(text) : !this.group || e.group === this.group));
    list.replaceChildren(...found.map((e) => {
      const tris = e.variants[0].tris, row = el('button', { type: 'button' }, el('b', { textContent: e.name }), el('small', { textContent: tris ? `${number.format(tris)} segitiga` : e.note }));
      if (tris && tris > e.budget) row.append(el('i', { className: 'heavy', title: 'Di atas batas wajar', textContent: 'berat' }));
      if (this.notes[e.id]) row.append(el('i', { className: 'noted', textContent: 'catatan' }));
      row.dataset.id = e.id;
      row.setAttribute('aria-current', String(e === this.current));
      row.addEventListener('click', () => void this.show(e));
      return el('li', {}, row);
    }), ...(found.length ? [] : [el('li', { className: 'none', textContent: 'Tidak ada aset dengan nama itu. Coba kata lain.' })]));
  }

  private clear(): void {
    this.asked++;
    this.mixer?.stopAllAction();
    this.mixer = null; this.action = null; this.picked = null; this.marker.visible = false;
    this.actions.clear();
    if (this.skeleton) { this.skeleton.removeFromParent(); this.skeleton.dispose(); this.skeleton = null; }
    if (this.root) { this.root.removeFromParent(); this.dress('full', true); if (this.current?.file) this.root.traverse((o) => { (o as Mesh).geometry?.dispose(); for (const m of [(o as Mesh).material ?? []].flat()) { for (const key of MAPS) (m as MeshStandardMaterial)[key]?.dispose(); m.dispose(); } }); }
    this.root = null;
    this.originals.clear();
  }

  private async show(entry: Entry, variant = 0): Promise<void> {
    const same = entry === this.current && !!this.root;
    this.clear();
    const ask = this.asked, { state, title, facts, motion } = this.part;
    this.current = entry; this.variant = variant;
    this.dialog.classList.add('viewing');
    for (const row of this.part.list.querySelectorAll('button')) row.setAttribute('aria-current', String(row.dataset.id === entry.id));
    title.replaceChildren(el('h3', { textContent: entry.name }), el('p', { textContent: `${entry.group}, ${entry.note}` }));
    if (!same) { facts.replaceChildren(); motion.replaceChildren(); }
    state.textContent = 'Memuat…';
    try {
      const { root, clips } = await entry.variants[variant].load();
      if (ask !== this.asked) return;
      state.textContent = '';
      this.root = root;
      root.traverse((o) => { if ((o as Mesh).isMesh) { o.frustumCulled = false; this.originals.set(o as Mesh, (o as Mesh).material); } });
      this.scene.add(root);
      root.updateMatrixWorld(true);
      const known = examine(root, clips, entry, entry.variants[variant].label === 'HP');
      if (known.bones.length) { this.skeleton = new SkeletonHelper(root); (this.skeleton.material as Material).depthTest = false; this.scene.add(this.skeleton); }
      this.mixer = new AnimationMixer(root);
      for (const clip of clips) this.actions.set(clip.name, this.mixer.clipAction(clip));
      this.dress(this.view);
      if (!same) this.frameUp(root);
      this.describe(entry, known);
      this.motions(clips.map((c) => c.name));
      if (this.actions.size) this.play(this.actions.has('idle') ? 'idle' : clips[0].name);
    } catch (error) {
      console.error(error);
      if (ask === this.asked) state.textContent = 'Aset gagal dimuat. Periksa koneksi, lalu pilih lagi.';
    }
  }
  private frameUp(root: Object3D): void {
    const box = new Box3().setFromObject(root, true), size = box.getSize(new Vector3()), middle = box.getCenter(new Vector3()), r = size.length() / 2 || 1, tight = Math.min(1, this.camera.aspect);
    const d = (r / Math.sin((this.camera.fov * Math.PI) / 360) / tight) * 0.92;
    this.camera.near = d / 200; this.camera.far = d * 20;
    this.camera.position.copy(middle).add(new Vector3(0.42, 0.18, 1).normalize().multiplyScalar(d));
    this.camera.updateProjectionMatrix();
    this.orbit!.target.copy(middle);
    this.orbit!.minDistance = d * 0.08; this.orbit!.maxDistance = d * 4;
    const span = 10 ** Math.ceil(Math.log10(Math.max(size.x, size.z) * 1.2));
    this.grid.scale.setScalar(span); this.grid.position.set(0, 0, 0);
    this.marker.scale.setScalar(size.y * 0.012);
  }

  /** Swaps the surfaces for a way of looking; the originals come back untouched. */
  private dress(view: View, restore = false): void {
    if (!restore) this.view = view;
    for (const [mesh, own] of this.originals) {
      if (mesh.material !== own) for (const m of [mesh.material].flat()) m.dispose();
      const swap = (m: Material): Material => {
        const { map = null, color, side, alphaTest, vertexColors } = m as MeshStandardMaterial;
        if (view === 'wire') return new MeshBasicMaterial({ color: 0xc9c2ff, wireframe: true });
        if (view === 'color') return new MeshBasicMaterial({ map, color, side, alphaTest, vertexColors, toneMapped: false });
        return new MeshNormalMaterial({ side });
      };
      mesh.material = view === 'full' ? own : Array.isArray(own) ? own.map(swap) : swap(own);
    }
  }

  private describe(entry: Entry, f: Facts): void {
    const { facts } = this.part, choices = (label: string, options: [string, boolean, () => void][]) => { const row = el('div', { className: 'choice' }); row.setAttribute('role', 'group'); row.setAttribute('aria-label', label); for (const [text, on, pick] of options) { const b = el('button', { type: 'button', textContent: text }); b.setAttribute('aria-pressed', String(on)); b.addEventListener('click', () => { pick(); if (row.isConnected && options.length > 1) for (const other of row.children) other.setAttribute('aria-pressed', String(other === b)); }); row.append(b); } return row; };
    const pair = (name: string, value: string) => el('div', {}, el('dt', { textContent: name }), el('dd', { textContent: value })), metres = (v: number) => (v >= 1 ? `${v.toFixed(2)} m` : `${(v * 100).toFixed(0)} cm`);
    const switches = el('div', { className: 'choice' });
    for (const [text, get, set] of [['Tulang', () => this.bones, (v: boolean) => { this.bones = v; }], ['Lantai', () => this.grid.visible, (v: boolean) => { this.grid.visible = v; }], ['Putar otomatis', () => this.spin, (v: boolean) => { this.spin = v; }]] as const) {
      if (text === 'Tulang' && !f.bones.length) continue;
      const b = el('button', { type: 'button', textContent: text }), sync = () => b.setAttribute('aria-pressed', String(get()));
      b.addEventListener('click', () => { set(!get()); sync(); }); sync(); switches.append(b);
    }
    const note = el('textarea', { value: this.notes[entry.id] ?? '', rows: 3, placeholder: 'Contoh: siku kiri tembus baju saat lari' }), kept = el('small');
    note.addEventListener('input', () => { if (note.value.trim()) this.notes[entry.id] = note.value; else delete this.notes[entry.id]; try { localStorage.setItem(NOTES, JSON.stringify(this.notes)); kept.textContent = 'Tersimpan di perangkat ini.'; } catch { kept.textContent = 'Penyimpanan browser penuh, catatan ini belum tersimpan.'; } });
    note.addEventListener('change', () => this.fill());
    facts.replaceChildren(
      ...(entry.variants.length > 1 ? [choices('Versi', entry.variants.map((v, i): [string, boolean, () => void] => [`${v.label}${v.tris ? `: ${number.format(v.tris)}` : ''}`, i === this.variant, () => void this.show(entry, i)]))] : []),
      choices('Tampilan', VIEWS.map(([id, name]): [string, boolean, () => void] => [name, id === this.view, () => this.dress(id)])), switches,
      el('dl', {}, pair('Segitiga', number.format(f.tris)), pair('Titik', number.format(f.verts)), pair('Tulang rig', f.bones.length ? String(f.bones.length) : 'Tanpa rig'), pair('Animasi', String(this.actions.size)), pair('Mesh', String(f.meshes)), pair('Material', String(f.materials.length)),
        pair('Tinggi', metres(f.size.y)), pair('Lebar × panjang', `${metres(f.size.x)} × ${metres(f.size.z)}`), ...(entry.kb ? [pair('Ukuran file', `${number.format(entry.kb)} KB`)] : []), pair('Titik terendah', metres(Math.abs(f.low)).replace(/^/, f.low < -0.005 ? '−' : ''))),
      el('section', { className: f.findings.length ? 'findings' : 'findings fine' }, el('h4', { textContent: f.findings.length ? 'Perlu diperbaiki' : 'Tidak ada masalah yang terdeteksi' }), ...(f.findings.length ? [el('ul', {}, ...f.findings.map((t) => el('li', { textContent: t })))] : [])),
      el('label', { className: 'note' }, 'Catatan perbaikan', note, kept),
      this.materialList(f), ...(f.bones.length ? [this.boneList(f.bones)] : []),
    );
  }
  private materialList(f: Facts): HTMLElement {
    const box = el('details', {}, el('summary', { textContent: `Material dan tekstur (${f.materials.length})` }));
    for (const m of f.materials as MeshStandardMaterial[]) {
      const maps = MAPS.filter((k) => m[k]).map((k) => { const { width = 0, height = 0 } = (m[k]!.image ?? {}) as { width?: number; height?: number }; return `${MAP_NAMES[k]} ${width}×${height}`; });
      const chip = el('i', { className: 'chip' }); if (m.color) chip.style.background = `#${m.color.getHexString()}`;
      box.append(el('p', {}, chip, el('b', { textContent: m.name || m.type }), el('span', { textContent: `${maps.length ? maps.join(', ') : m.vertexColors ? 'warna per titik' : 'warna polos'}. Kasar ${m.roughness?.toFixed(2) ?? '-'}, logam ${m.metalness?.toFixed(2) ?? '-'}${m.alphaTest ? ', alpha' : ''}${m.side === 2 ? ', dua sisi' : ''}` })));
    }
    return box;
  }
  private boneList(bones: Bone[]): HTMLElement {
    const depth = (b: Object3D): number => (b.parent && (b.parent as Bone).isBone ? 1 + depth(b.parent) : 0), list = el('ul', { className: 'bones' });
    for (const b of bones) {
      const row = el('button', { type: 'button', textContent: b.name });
      row.style.paddingLeft = `${10 + depth(b) * 12}px`;
      row.setAttribute('aria-pressed', 'false');
      row.addEventListener('click', () => { this.picked = this.picked === b ? null : b; for (const r of list.querySelectorAll('button')) r.setAttribute('aria-pressed', String(r === row && !!this.picked)); });
      list.append(el('li', {}, row));
    }
    return el('details', {}, el('summary', { textContent: `Tulang (${bones.length})` }), list);
  }

  private scrub?: HTMLInputElement;
  private clock?: HTMLElement;
  private motions(names: string[]): void {
    const { motion } = this.part;
    if (!names.length) { motion.replaceChildren(); return; }
    const hold = el('button', { type: 'button', className: 'plain', textContent: 'Jeda' }), scrub = el('input', { type: 'range', min: '0', max: '1', step: '0.001', value: '0' }), clock = el('output'), pace = el('select'), clips = el('div', { className: 'clips' });
    scrub.setAttribute('aria-label', 'Posisi animasi'); pace.setAttribute('aria-label', 'Kecepatan animasi');
    pace.append(...[0.25, 0.5, 1, 1.5].map((v) => el('option', { value: String(v), textContent: `${String(v).replace('.', ',')}×`, selected: v === 1 })));
    const sync = () => { hold.textContent = this.paused ? 'Putar' : 'Jeda'; };
    this.paused = false;
    hold.addEventListener('click', () => { this.paused = !this.paused; sync(); });
    pace.addEventListener('change', () => { this.mixer!.timeScale = Number(pace.value); });
    scrub.addEventListener('input', () => { this.paused = true; sync(); if (this.action) { this.action.time = Number(scrub.value) * this.action.getClip().duration; this.mixer!.update(0); } });
    for (const name of names) { const b = el('button', { type: 'button', textContent: name }); b.dataset.clip = name; b.addEventListener('click', () => { this.paused = false; sync(); this.play(name); }); clips.append(b); }
    this.scrub = scrub; this.clock = clock;
    motion.replaceChildren(clips, el('div', { className: 'player' }, hold, scrub, clock, pace));
  }
  private play(name: string): void {
    const next = this.actions.get(name)!;
    if (this.action && this.action !== next) this.action.fadeOut(0.2);
    next.reset().fadeIn(this.action ? 0.2 : 0).play();
    this.action = next;
    for (const b of this.part.motion.querySelectorAll<HTMLElement>('[data-clip]')) b.setAttribute('aria-pressed', String(b.dataset.clip === name));
  }

  private frame(now: number): void {
    const dt = Math.min(0.1, (now - this.then) / 1000);
    this.then = now;
    if (!this.paused) this.mixer?.update(dt);
    if (this.action && this.scrub && this.clock) { const { duration } = this.action.getClip(); if (!this.paused) this.scrub.value = String(this.action.time / duration); this.clock.textContent = `${this.action.time.toFixed(1)} / ${duration.toFixed(1)} s`; }
    if (this.skeleton) this.skeleton.visible = this.bones || !!this.picked;
    this.marker.visible = !!this.picked;
    if (this.picked) this.picked.getWorldPosition(this.marker.position);
    this.orbit!.autoRotate = this.spin;
    this.orbit!.update(dt);
    this.renderer!.render(this.scene, this.camera);
  }

  private async copy(button: HTMLButtonElement): Promise<void> {
    const lines = this.entries.filter((e) => this.notes[e.id]).map((e) => `- ${e.name} (${e.group}, ${e.id}): ${this.notes[e.id].trim()}`), done = (text: string) => { button.textContent = text; setTimeout(() => { button.textContent = 'Salin catatan'; }, 2400); };
    if (!lines.length) { done('Belum ada catatan'); return; }
    try { await navigator.clipboard.writeText(`Perbaikan aset Jade Spirit Valley\n${lines.join('\n')}`); done(`${lines.length} catatan tersalin`); } catch { done('Browser menolak menyalin'); }
  }
}
