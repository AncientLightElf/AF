import { type Light, NoToneMapping, PCFShadowMap, PerspectiveCamera, PointLight, Scene, Timer, WebGLRenderer } from 'three';
import { CHARACTERS, loadAssets, loadCharacter, type CharacterName } from './core/assets.ts';
import { DesktopInput } from './core/input.ts';
import { detectQuality } from './core/quality.ts';
import { ThirdPersonCamera } from './player/camera.ts';
import { Player } from './player/player.ts';
import { installFog } from './render/atmosphere.ts';
import { Backdrop } from './render/backdrop.ts';
import { Pipeline } from './render/pipeline.ts';
import { time } from './render/surface.ts';
import { World } from './world/world.ts';

const element = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const canvas = element<HTMLCanvasElement>('view'), overlay = element('overlay'), status = element('status'), enter = element<HTMLButtonElement>('enter');

const characters = element<HTMLFieldSetElement>('characters');
const chosen = () => characters.querySelector<HTMLInputElement>('input:checked')!.value as CharacterName;

async function start(): Promise<void> {
  overlay.classList.add('loading');
  const quality = detectQuality();
  const renderer = new WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
  renderer.toneMapping = NoToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  const fit = () => {
    renderer.setPixelRatio(Math.min(devicePixelRatio, quality.pixelRatio));
    renderer.setSize(innerWidth, innerHeight, false);
  };
  fit();

  const bar = document.querySelector<HTMLElement>('#progress i')!;
  const [assets, first] = await Promise.all([
    loadAssets(Math.min(8, renderer.capabilities.getMaxAnisotropy()), (r) => { bar.style.width = `${r * 100}%`; }),
    loadCharacter(chosen()),
  ]);
  status.textContent = 'Menumbuhkan hutan…';
  await new Promise((done) => setTimeout(done, 30));

  const scene = new Scene();
  scene.fog = installFog();
  const camera = new PerspectiveCamera(52, innerWidth / innerHeight, 0.1, 2400);
  camera.layers.enable(1);
  const world = new World(assets, quality, scene, renderer);
  const player = new Player(first, world.collision);
  player.spell.color = CHARACTERS[chosen()].spell;
  scene.add(player, player.spell);
  // Studio key and rim for the menu portrait; a faint key stays on in play so the face never goes flat.
  const key = new PointLight(0xffeade, 0, 4, 1.6), rim = new PointLight(0xffa860, 0, 4, 1.6);
  scene.add(key, rim);
  // The menu shows the character in front of the painting; the valley waits behind it.
  const backdrop = new Backdrop(assets.textures.menu), valley = scene.children.filter((o) => o !== player && o !== player.spell && !(o as Light).isLight);
  backdrop.fit(camera.aspect);
  scene.add(backdrop);
  const input = new DesktopInput(canvas);
  const rig = new ThirdPersonCamera(camera, world.collision);
  rig.rise = CHARACTERS[chosen()].rise;
  const pipeline = new Pipeline(renderer, quality, assets.textures.noise);

  const frame = (dt: number) => {
    time.value += dt;
    player.update(dt, input, rig.yaw);
    rig.update(dt, input, player.position, Math.hypot(player.velocity.x, player.velocity.z));
    const studio = rig.portrait ? 1 : 0, right = [Math.cos(rig.yaw), -Math.sin(rig.yaw)], back = [Math.sin(rig.yaw), Math.cos(rig.yaw)];
    const place = (light: PointLight, x: number, y: number, z: number) => light.position.set(player.position.x + right[0] * x + back[0] * z, player.position.y + y, player.position.z + right[1] * x + back[1] * z);
    place(key, -0.4, 1.86 + rig.rise, 1.5);
    place(rim, 1.15, 1.95 + rig.rise, -0.95);
    key.intensity = 0.35 + 3.4 * studio;
    rim.intensity = 1.2 * studio;
    world.update(camera, rig.forward, player.position);
    pipeline.render(scene, camera, dt);
  };
  addEventListener('resize', () => {
    fit();
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
    backdrop.fit(camera.aspect);
    pipeline.resize();
  });

  const pause = (paused: boolean) => {
    input.enabled = !paused;
    rig.portrait = player.posing = paused;
    backdrop.visible = paused;
    for (const o of valley) o.visible = !paused;
    if (paused) input.release();
    overlay.classList.toggle('hidden', !paused);
  };
  enter.addEventListener('click', () => { pause(false); canvas.focus(); input.lock(); });
  characters.addEventListener('change', async () => {
    characters.disabled = enter.disabled = true;
    status.textContent = 'Memuat karakter…';
    try {
      const name = chosen();
      player.setModel(await loadCharacter(name));
      player.spell.color = CHARACTERS[name].spell;
      rig.rise = CHARACTERS[name].rise;
      status.textContent = '';
    } catch (error) {
      console.error(error);
      status.textContent = 'Karakter gagal dimuat. Pilih lagi untuk mencoba ulang.';
    }
    characters.disabled = enter.disabled = false;
  });
  document.addEventListener('pointerlockchange', () => { if (!input.locked) pause(true); });
  addEventListener('keydown', (e) => { if (e.code === 'Escape') pause(true); });

  // Compile everything behind the loading screen.
  pause(false);
  frame(1 / 60);
  pause(true);
  frame(1 / 60);
  overlay.classList.remove('loading');
  status.textContent = '';
  enter.hidden = characters.hidden = false;
  enter.focus();
  if (import.meta.env.DEV) Object.assign(window, { valley: { player, rig, world, frame, renderer, input, camera, pause } });

  if (import.meta.env.DEV && new URLSearchParams(location.search).has('manual')) return;
  const timer = new Timer();
  timer.connect(document);
  renderer.setAnimationLoop((now) => {
    timer.update(now);
    frame(Math.min(timer.getDelta(), 0.1));
  });
}

start().catch((error: unknown) => {
  console.error(error);
  overlay.classList.add('loading');
  status.textContent = `Gagal memuat: ${error instanceof Error ? error.message : String(error)}`;
});
