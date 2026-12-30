import { NoToneMapping, PCFShadowMap, PerspectiveCamera, PointLight, Scene, Vector3, WebGLRenderer } from 'three';
import { loadAssets, loadHero, loadStage, portraitUrl } from './core/assets.ts';
import { Input } from './core/input.ts';
import { Pacer } from './core/pacer.ts';
import { detectQuality, playRatio, portraitRatio } from './core/quality.ts';
import { bindSettings, loadSettings, saveSettings } from './core/settings.ts';
import { TouchControls } from './core/touch.ts';
import { Grasp, arm, ownArm, stance, type ArmId } from './player/armory.ts';
import { Body } from './player/body.ts';
import { ThirdPersonCamera } from './player/camera.ts';
import { Player } from './player/player.ts';
import { installFog } from './render/atmosphere.ts';
import { Backdrop } from './render/backdrop.ts';
import { Pipeline } from './render/pipeline.ts';
import { time } from './render/surface.ts';
import type { Inspector } from './inspect/panel.ts';
import { JobBook } from './jobs/book.ts';
import { JobPanel } from './jobs/panel.ts';
import { PORTAL_AT, type Place } from './shared/layout.ts';
import { hero, type HeroId } from './shared/roster.ts';
import { ArmPicker } from './ui/arms.ts';
import { Chart } from './ui/chart.ts';
import { HeroPicker } from './ui/heroes.ts';
import { Turntable } from './ui/turntable.ts';
import { Voice, type Line } from './ui/voice.ts';
import { Folk } from './world/folk.ts';
import { Landmarks } from './world/landmarks.ts';
import { World } from './world/world.ts';
import '@fontsource-variable/plus-jakarta-sans/wght.css';

const element = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const canvas = element<HTMLCanvasElement>('view'), screen = element('hub'), title = element('hero-name'), poster = element<HTMLImageElement>('poster'), enter = element('enter'), veil = element('veil');
/** Lets the page draw and answer between two pieces of work. */
const breathe = () => new Promise<void>((done) => setTimeout(done, 12));

async function start(): Promise<void> {
  const settings = loadSettings(), quality = detectQuality(settings.quality), book = new JobBook(), dialog = element<HTMLDialogElement>('settings'), jobs = element<HTMLDialogElement>('jobs'), help = element<HTMLDialogElement>('help'), panel = new JobPanel(jobs, book);
  element('open-jobs').addEventListener('click', () => panel.open());
  element('open-settings').addEventListener('click', () => dialog.showModal());
  element('open-help').addEventListener('click', () => help.showModal());
  let inspector: Inspector | null = null, arrived: () => void = () => undefined;
  const valleyReady = new Promise<void>((done) => { arrived = done; }), check = element('open-inspect'), bench = element<HTMLDialogElement>('inspect');
  check.addEventListener('click', async () => {
    const label = check.querySelector('span')!;
    label.textContent = 'Memuat…';
    try { inspector ??= new (await import('./inspect/panel.ts')).Inspector(bench, () => valleyReady.then(() => world.assets)); inspector.open(); label.textContent = 'Cek aset'; }
    catch (error) { console.error(error); label.textContent = 'Coba lagi'; }
  });
  let pick: (id: HeroId, spoken?: boolean) => void = () => undefined;
  const picker = new HeroPicker(element('heroes'), title, (id) => pick(id, true));
  picker.show(settings.hero);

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

  const anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy()), first = loadHero(settings.hero, quality.lite), stage = await loadStage(anisotropy);
  const scene = new Scene();
  scene.fog = installFog();
  const camera = new PerspectiveCamera(52, innerWidth / innerHeight, 0.1, 2400);
  camera.layers.enable(1);
  const world = new World(quality, scene, renderer, stage), player = new Player(world.collision);
  scene.add(player, player.effects);
  // Studio key and rim for the menu portrait; a faint key stays on in play so the face never goes flat.
  const key = new PointLight(0xffeade, 0, 4, 1.6), rim = new PointLight(0xffa860, 0, 4, 1.6);
  scene.add(key, rim);
  // The menu shows the hero in front of the painting; the valley waits behind it.
  const backdrop = new Backdrop(stage.menu);
  backdrop.fit(camera.aspect);
  scene.add(backdrop);
  const input = new Input(canvas), rig = new ThirdPersonCamera(camera, world.collision), table = new Turntable(canvas, player, rig), pipeline = new Pipeline(renderer, quality, stage.noise);

  let stale = false, landmarks: Landmarks | null = null, folk: Folk | null = null;
  const talk = element('talk'), spot = new Vector3();
  const grasp = new Grasp(), rack = new ArmPicker(element('arm'), (id) => void equip(id));
  const equip = async (id: ArmId, keep = true) => {
    const { body } = player;
    if (!body) return;
    const own = ownArm(body);
    if (keep) { if (id === own) delete settings.arms[body.hero.id]; else settings.arms[body.hero.id] = id; saveSettings(settings); }
    rack.show(id);
    player.stance = stance(body, arm(id));
    player.held = null;
    try {
      const model = await grasp.take(body, id);
      if (model) player.held = { model, tip: arm(id).tip };
      stale = true;
    } catch (error) {
      console.error(error);
      if (id !== own) await equip(own, false);
    }
  };
  const swap = () => {
    if (!input.enabled) return;
    if (input.consume('swap')) rack.cycle();
    for (let i = 0; i < 9; i++) if (input.consume(`slot${i + 1}` as 'slot1')) rack.pick(i);
  };
  const aim = new Vector3(), tip = new Vector3();
  player.onStrike = () => {
    // Bows loose a bolt of light along the camera.
    if (arm((settings.arms[player.hero.id] ?? 'none') as ArmId).kind !== 'bow' && !(player.hero.weapon === 'bow' && !settings.arms[player.hero.id])) return;
    aim.set(-Math.sin(rig.yaw), 0, -Math.cos(rig.yaw));
    player.spell.release(player.body!.offGrip.getWorldPosition(tip), aim);
  };

  const frame = (dt: number) => {
    time.value += dt;
    swap();
    table.update(dt);
    player.update(dt, input, rig.yaw);
    rig.update(dt, input, player.position, Math.hypot(player.velocity.x, player.velocity.z));
    const studio = rig.portrait ? 1 : 0, high = rig.subject.face - 1.56, right = [Math.cos(rig.yaw), -Math.sin(rig.yaw)], back = [Math.sin(rig.yaw), Math.cos(rig.yaw)];
    const place = (light: PointLight, x: number, y: number, z: number) => light.position.set(player.position.x + right[0] * x + back[0] * z, player.position.y + y + high * studio, player.position.z + right[1] * x + back[1] * z);
    place(key, -0.4, 1.86, 1.5);
    place(rim, 1.15, 1.95, -0.95);
    key.intensity = 0.35 + 3.4 * studio;
    rim.intensity = 1.2 * studio;
    world.update(camera, rig.forward, player.position);
    landmarks?.update();
    if (input.enabled) { folk?.update(dt, player.position); guide(); }
    pipeline.render(scene, camera, dt);
  };
  const refit = () => { fit(pacer.scale); pipeline.resize(); stale = true; };
  const pacer: Pacer = new Pacer(settings, () => refit());
  addEventListener('resize', () => {
    refit();
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
    backdrop.fit(camera.aspect);
  });

  const touch = new TouchControls(element('touch'), canvas, input, () => pause(true)), meter = element('meter');
  bindSettings(dialog, settings, () => { pacer.reset(); refit(); meter.hidden = !settings.meter; });
  meter.hidden = !settings.meter;
  // The settings stay out of this, so changes show behind them.
  const covered = () => jobs.open || help.open || bench.open || chart.shown;

  const mini = element('minimap'), chart = new Chart(mini, element<HTMLDialogElement>('map'));
  chart.onOpen = () => { input.release(); input.enabled = false; if (input.locked) document.exitPointerLock(); };
  chart.onClose = () => { if (portrait) return; input.enabled = true; if (!touch.active) input.lock(); canvas.focus(); };
  const travel = async (place: Place) => {
    veil.classList.add('shut');
    await new Promise((done) => setTimeout(done, 360));
    const [x, z, yaw] = place.arrive;
    player.respawn([x, 0, z]);
    player.heading = player.face = yaw + Math.PI;
    rig.yaw = yaw;
    rig.pitch = 0.02;
    rig.cut();
    frame(1 / 60);
    veil.classList.remove('shut');
  };
  chart.onTravel = (place) => void travel(place);

  const pause = (paused: boolean) => {
    input.enabled = !paused;
    rig.portrait = player.posing = paused;
    backdrop.visible = paused;
    world.valley.visible = !paused;
    if (paused) { input.release(); player.stop(); }
    if (portrait !== paused) { portrait = paused; pacer.reset(); refit(); }
    touch.shown = !paused;
    mini.hidden = paused;
    if (paused) talk.hidden = true;
    screen.hidden = !paused;
    document.body.classList.toggle('playing', !paused);
  };
  const bubble = element('bubble'), head = new Vector3(), feet = new Vector3(), voice = new Voice(settings);
  let silence = 0;
  player.onSwing = (stage) => voice.cry(player.hero.id, stage < 0 ? 'cast' : stage % 2 ? 'hit2' : 'hit1');
  const caption = (line: Line | null, x: number, y: number) => {
    if (!line) return;
    bubble.hidden = true;
    bubble.textContent = line.text;
    bubble.style.left = `${Math.max(8, Math.min(x, innerWidth - 236))}px`;
    bubble.style.top = `${Math.max(y, 72)}px`;
    void bubble.offsetWidth;
    bubble.hidden = false;
    clearTimeout(silence);
    silence = window.setTimeout(() => { bubble.hidden = true; }, 2800);
  };
  /** Map, portal and whoever speaks nearby. */
  let through = false, said: object | null = null;
  const guide = () => {
    chart.update(performance.now(), player.position.x, player.position.z, rig.yaw, folk ? [...folk.actors.values()].map((a) => ({ x: a.position.x, z: a.position.z, folk: !!a.role.says })) : []);
    if (input.consume('map')) chart.open();
    const gap = Math.hypot(player.position.x - PORTAL_AT.x, player.position.z - PORTAL_AT.z);
    if (gap < 1.9 && !through) { through = true; chart.open(); } else if (gap > 5) through = false;
    const speaker = folk?.speaker ?? null;
    if (speaker !== said) { said = speaker; if (speaker) { talk.querySelector('b')!.textContent = speaker.name; talk.querySelector('span')!.textContent = speaker.text; } }
    if (speaker) spot.copy(speaker.at).project(camera);
    talk.hidden = !speaker || spot.z > 1;
    if (speaker && !talk.hidden) talk.style.translate = `calc(${Math.max(126, Math.min(innerWidth - 126, (spot.x + 1) * innerWidth / 2)).toFixed(0)}px - 50%) calc(${Math.max(150, Math.min(innerHeight - 60, (1 - spot.y) * innerHeight / 2)).toFixed(0)}px - 100%)`;
  };
  const above = () => {
    head.set(player.position.x, player.position.y + rig.subject.face + 0.19, player.position.z).project(camera);
    feet.copy(player.position).project(camera);
    const y = (p: Vector3) => (1 - p.y) * innerHeight / 2;
    return { x: (head.x + 1) * innerWidth / 2, top: y(head), bottom: y(feet) };
  };
  canvas.addEventListener('click', (e) => {
    // With a mouse, clicks in the valley swing what is in the hand.
    if (input.enabled ? !touch.active : !table.tapped) return;
    const { x, top, bottom } = above();
    if (head.z > 1 || Math.abs(e.clientX - x) > (bottom - top) * 0.24 || e.clientY < top - 24 || e.clientY > bottom) return;
    const reaction = player.greet();
    if (reaction !== null) caption(voice.say(player.hero.id, reaction ? 'greet1' : 'greet0'), x + (bottom - top) * 0.12, top - 34);
  });

  let wanted = settings.hero, lost = false;
  const bodies = new Map<HeroId, Body>();
  const wear = async (id: HeroId, spoken: boolean) => {
    const model = await loadHero(id, quality.lite);
    if (wanted !== id) return;
    let body = bodies.get(id);
    if (!body) bodies.set(id, (body = new Body(hero(id), model)));
    player.setBody(body);
    await equip((settings.arms[id] ?? ownArm(body)) as ArmId, false);
    if (wanted !== id) return;
    table.reset(id === 'fox' ? 0.36 : 0.62);
    // Settles into the pose of the picture; shaders compile while that still stands in.
    for (let i = 0; i < 16; i++) player.update(0.05, input, rig.yaw);
    Object.assign(rig.subject, { face: body.eyes, tall: body.eyes + body.tall - body.face });
    await pipeline.prepare(scene, camera);
    if (wanted !== id) return;
    frame(1 / 60);
    document.body.classList.add('ready');
    poster.classList.add('gone');
    if (!spoken) return;
    const { x, top, bottom } = above();
    caption(voice.say(id, 'chosen'), x + (bottom - top) * 0.12, top - 34);
  };
  pick = (id, spoken = false) => {
    if (id === wanted && spoken && !lost) return;
    lost = false;
    wanted = settings.hero = id;
    saveSettings(settings);
    picker.show(id);
    if (!bodies.has(id)) {
      poster.src = portraitUrl(id, 'pose');
      poster.classList.remove('gone');
      if (player.body) { player.remove(player.body); player.body = null; }
    }
    wear(id, spoken).catch((error: unknown) => {
      console.error(error);
      if (wanted !== id) return;
      const again = document.createElement('small');
      again.textContent = 'Gagal dimuat. Pilih lagi untuk mencoba.';
      title.append(again);
      lost = true;
    });
  };

  // The valley follows once the hero stands; entering early waits inside the button.
  let ready = false, waiting = false, failed = false;
  const label = enter.querySelector('span')!, progress = (ratio: number) => { enter.style.setProperty('--done', String(ratio)); if (waiting) label.textContent = `Menyiapkan ${Math.round(ratio * 100)}%`; };
  const go = async () => {
    if (!ready) { waiting = true; label.textContent = 'Menyiapkan…'; if (failed) void prepare(); return; }
    if (!player.body) { waiting = true; return; }
    if (!touch.active) input.lock();
    veil.classList.add('shut');
    await new Promise((done) => setTimeout(done, 360));
    pause(false);
    frame(1 / 60);
    veil.classList.remove('shut');
    caption(voice.say(player.hero.id, 'leave'), innerWidth / 2 - 110, innerHeight * 0.24);
    canvas.focus();
  };
  const prepare = async () => {
    failed = false;
    try {
      const assets = await loadAssets(stage, anisotropy, (ratio) => progress(ratio * 0.8));
      let step = 0;
      await world.build(assets, async () => { progress(0.8 + (++step / 10) * 0.12); await breathe(); });
      await pipeline.prepare(world.valley, camera, scene);
      player.respawn();
      progress(1);
      arrived();
      ready = true;
      enter.classList.add('done');
      label.textContent = 'Jelajahi';
      if (waiting) void go();
      chart.draw(world);
      // The far places fill in while the first steps are taken.
      landmarks = new Landmarks(world);
      await landmarks.build(breathe).catch((error: unknown) => console.error(error));
      folk = new Folk(world);
    } catch (error) {
      console.error(error);
      failed = true;
      waiting = false;
      label.textContent = 'Coba lagi';
    }
  };
  enter.addEventListener('click', () => void go());
  document.addEventListener('pointerlockchange', () => { if (!input.locked && !chart.shown && input.enabled) pause(true); });
  document.addEventListener('visibilitychange', () => { if (document.hidden) { voice.hush(); pause(true); } });
  addEventListener('keydown', (e) => { if (e.code === 'Escape' && !covered()) pause(true); });

  pause(true);
  pick(settings.hero);
  await first.catch(() => undefined);
  void book.load();
  const settled = prepare();
  if (import.meta.env.DEV) {
    Object.assign(window, { valley: { equip, grasp, player, rig, world, frame, renderer, input, camera, pause, pacer, settings, table, pipeline, backdrop, settled, go, pick, bodies, chart, travel, get folk() { return folk; } } });
    if (new URLSearchParams(location.search).has('manual')) return;
  }
  let shown = 0;
  renderer.setAnimationLoop((now) => {
    const dt = pacer.tick(now);
    // The scene behind an open panel can rest.
    if (!dt || (covered() && !stale) || !player.body) return;
    stale = false;
    frame(dt);
    if (settings.meter && now - shown > 500) { shown = now; meter.textContent = `${Math.round(pacer.rate)} FPS · ${canvas.width}×${canvas.height}`; }
  });
}

start().catch((error: unknown) => {
  console.error(error);
  title.textContent = `Gagal memuat: ${error instanceof Error ? error.message : String(error)}`;
});
