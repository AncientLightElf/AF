import { type Light, NoToneMapping, PCFShadowMap, PerspectiveCamera, PointLight, Scene, Vector3, WebGLRenderer } from 'three';
import { CHARACTER, loadAssets, loadCharacter } from './core/assets.ts';
import { Input } from './core/input.ts';
import { Pacer } from './core/pacer.ts';
import { detectQuality, playRatio, portraitRatio } from './core/quality.ts';
import { bindSettings, loadSettings } from './core/settings.ts';
import { TouchControls } from './core/touch.ts';
import { ThirdPersonCamera } from './player/camera.ts';
import { Player } from './player/player.ts';
import { installFog } from './render/atmosphere.ts';
import { Backdrop } from './render/backdrop.ts';
import { Pipeline } from './render/pipeline.ts';
import { time } from './render/surface.ts';
import { JobBook } from './jobs/book.ts';
import { JobPanel } from './jobs/panel.ts';
import { Turntable } from './ui/turntable.ts';
import { Voice, type Line } from './ui/voice.ts';
import { World } from './world/world.ts';
import '@fontsource-variable/plus-jakarta-sans/wght.css';

const element = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const canvas = element<HTMLCanvasElement>('view'), loading = element('loading'), status = element('status'), screen = element('hub');

async function start(): Promise<void> {
  const settings = loadSettings(), quality = detectQuality(settings.quality);
  const renderer = new WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
  renderer.toneMapping = NoToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  let portrait = true;
  const fit = (effort = 1) => {
    renderer.setPixelRatio(portrait ? portraitRatio(quality, effort) : playRatio(quality, effort) * settings.scale);
    renderer.setSize(innerWidth, innerHeight, false);
  };
  fit();

  const bar = document.querySelector<HTMLElement>('#progress i')!, percent = element('percent'), parts = [0, 0];
  const progress = (part: number) => (ratio: number) => {
    parts[part] = Math.max(parts[part], ratio);
    const total = (parts[0] + parts[1]) / 2;
    bar.style.width = percent.textContent = `${Math.round(total * 100)}%`;
  };
  const [assets, model] = await Promise.all([
    loadAssets(Math.min(8, renderer.capabilities.getMaxAnisotropy()), progress(0)),
    loadCharacter(quality.lite, progress(1)),
  ]);
  progress(1)(1);
  status.textContent = 'Menumbuhkan hutan…';
  await new Promise((done) => setTimeout(done, 30));

  const scene = new Scene();
  scene.fog = installFog();
  const camera = new PerspectiveCamera(52, innerWidth / innerHeight, 0.1, 2400);
  camera.layers.enable(1);
  const world = new World(assets, quality, scene, renderer);
  const player = new Player(model, world.collision);
  player.spell.color.set(CHARACTER.spell);
  scene.add(player, player.effects);
  // Studio key and rim for the menu portrait; a faint key stays on in play so the face never goes flat.
  const key = new PointLight(0xffeade, 0, 4, 1.6), rim = new PointLight(0xffa860, 0, 4, 1.6);
  scene.add(key, rim);
  // The menu shows the character in front of the painting; the valley waits behind it.
  const backdrop = new Backdrop(assets.textures.menu), valley = scene.children.filter((o) => o !== player && o !== player.effects && !(o as Light).isLight);
  backdrop.fit(camera.aspect);
  scene.add(backdrop);
  const input = new Input(canvas);
  const rig = new ThirdPersonCamera(camera, world.collision);
  const table = new Turntable(canvas, player, rig);
  const pipeline = new Pipeline(renderer, quality, assets.textures.noise);

  const frame = (dt: number) => {
    time.value += dt;
    table.update(dt);
    player.update(dt, input, rig.yaw);
    rig.update(dt, input, player.position, Math.hypot(player.velocity.x, player.velocity.z));
    const studio = rig.portrait ? 1 : 0, right = [Math.cos(rig.yaw), -Math.sin(rig.yaw)], back = [Math.sin(rig.yaw), Math.cos(rig.yaw)];
    const place = (light: PointLight, x: number, y: number, z: number) => light.position.set(player.position.x + right[0] * x + back[0] * z, player.position.y + y, player.position.z + right[1] * x + back[1] * z);
    place(key, -0.4, 1.86, 1.5);
    place(rim, 1.15, 1.95, -0.95);
    key.intensity = 0.35 + 3.4 * studio;
    rim.intensity = 1.2 * studio;
    world.update(camera, rig.forward, player.position);
    pipeline.render(scene, camera, dt);
  };
  let stale = false;
  const refit = () => { fit(pacer.scale); pipeline.resize(); stale = true; };
  const pacer: Pacer = new Pacer(settings, () => refit());
  addEventListener('resize', () => {
    refit();
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
    backdrop.fit(camera.aspect);
  });

  const touch = new TouchControls(element('touch'), canvas, input, () => pause(true));
  const meter = element('meter'), dialog = element<HTMLDialogElement>('settings');
  bindSettings(dialog, settings, () => { pacer.reset(); refit(); meter.hidden = !settings.meter; });
  meter.hidden = !settings.meter;
  const jobs = element<HTMLDialogElement>('jobs'), help = element<HTMLDialogElement>('help'), book = new JobBook(), panel = new JobPanel(jobs, book);
  // The settings stay out of this, so changes show behind them.
  const covered = () => jobs.open || help.open;
  element('open-jobs').addEventListener('click', () => panel.open());
  element('open-settings').addEventListener('click', () => dialog.showModal());
  element('open-help').addEventListener('click', () => help.showModal());

  const pause = (paused: boolean) => {
    input.enabled = !paused;
    rig.portrait = player.posing = paused;
    backdrop.visible = paused;
    for (const o of valley) o.visible = !paused;
    if (paused) input.release();
    if (portrait !== paused) { portrait = paused; pacer.reset(); refit(); }
    touch.shown = !paused;
    screen.hidden = !paused;
    document.body.classList.toggle('playing', !paused);
  };
  const bubble = element('bubble'), head = new Vector3(), feet = new Vector3();
  const voice = new Voice(settings);
  let silence = 0;
  const caption = ({ text }: Line, x: number, y: number) => {
    bubble.hidden = true;
    bubble.textContent = text;
    bubble.style.left = `${Math.max(8, Math.min(x, innerWidth - 236))}px`;
    bubble.style.top = `${Math.max(y, 72)}px`;
    void bubble.offsetWidth;
    bubble.hidden = false;
    clearTimeout(silence);
    silence = window.setTimeout(() => { bubble.hidden = true; }, 2800);
  };
  canvas.addEventListener('click', (e) => {
    // With a mouse, clicks in the valley swing the sword.
    if (input.enabled ? !touch.active : !table.tapped) return;
    head.set(player.position.x, player.position.y + 1.75, player.position.z).project(camera);
    feet.copy(player.position).project(camera);
    const at = (p: Vector3) => [(p.x + 1) * innerWidth / 2, (1 - p.y) * innerHeight / 2], [x, top] = at(head), bottom = at(feet)[1];
    if (head.z > 1 || Math.abs(e.clientX - x) > (bottom - top) * 0.24 || e.clientY < top - 24 || e.clientY > bottom) return;
    const reaction = player.greet();
    if (reaction) caption(voice.say(reaction), x + (bottom - top) * 0.12, top - 34);
  });
  element('enter').addEventListener('click', () => { pause(false); caption(voice.say('leave'), innerWidth / 2 - 110, innerHeight * 0.24); canvas.focus(); if (!touch.active) input.lock(); });
  document.addEventListener('pointerlockchange', () => { if (!input.locked) pause(true); });
  document.addEventListener('visibilitychange', () => { if (document.hidden) { voice.hush(); pause(true); } });
  addEventListener('keydown', (e) => { if (e.code === 'Escape' && !covered()) pause(true); });

  // Compile everything behind the loading screen.
  pause(false);
  frame(1 / 60);
  pause(true);
  frame(1 / 60);
  loading.hidden = true;
  void book.load();
  if (import.meta.env.DEV) Object.assign(window, { valley: { player, rig, world, frame, renderer, input, camera, pause, pacer, settings, table, pipeline } });

  if (import.meta.env.DEV && new URLSearchParams(location.search).has('manual')) return;
  let shown = 0;
  renderer.setAnimationLoop((now) => {
    const dt = pacer.tick(now);
    // The scene behind an open panel can rest.
    if (!dt || (covered() && !stale)) return;
    stale = false;
    frame(dt);
    if (settings.meter && now - shown > 500) { shown = now; meter.textContent = `${Math.round(pacer.rate)} FPS · ${canvas.width}×${canvas.height}`; }
  });
}

start().catch((error: unknown) => {
  console.error(error);
  status.textContent = `Gagal memuat: ${error instanceof Error ? error.message : String(error)}`;
});
