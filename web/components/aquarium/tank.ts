import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { buildAlgae } from './algae';
import { buildFish, type Picked } from './fish';
import { buildScape } from './scape';
import { ROOMS, THEMES, TIMES, type Counts, type FoodId, type MomentId, type RoomId, type ThemeId, type TimeId } from './themes';
import { buildWater, D, H, SURFACE, U } from './water';

export type Look = { room: RoomId; time: TimeId; lamp: boolean; bright: number };
export type Care = { fed: number; dirt: number };
type Hooks = { tag: HTMLElement; sponge: HTMLElement; care: Care; onPick: (p: Picked | null) => void; onClean: () => void };

const drop = (root: THREE.Object3D) => root.traverse((o) => {
  if (o instanceof THREE.Mesh || o instanceof THREE.Points) {
    o.geometry.dispose();
    (o.material as THREE.Material).dispose();
  }
  if (o instanceof THREE.InstancedMesh) o.dispose();
});

/** Dựng bể vào `el`. Ném lỗi nếu máy không có WebGL. */
export function createTank(el: HTMLElement, first: Look, { tag, sponge, care, onPick, onClean }: Hooks) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'low-power' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  const canvas = renderer.domElement;
  el.append(canvas);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(26, 1, 0.5, 80);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const env = pmrem.fromScene(new RoomEnvironment(), 0.04);
  scene.environment = env.texture;

  const w = el.clientWidth / el.clientHeight < 0.8 ? 5.4 : 10;
  const setPx = buildWater(scene, w, w * 0.44);
  const algae = buildAlgae(scene, w);

  const sun = new THREE.DirectionalLight('#fff4dc', 1);
  sun.position.set(1.2, 11, 3.2);
  sun.target.position.set(0, 0.5, 0);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 1024);
  Object.assign(sun.shadow.camera, { left: -w * 0.55, right: w * 0.55, top: 3.4, bottom: -3.4, near: 3, far: 14 });
  sun.shadow.radius = 5;
  sun.shadow.bias = -0.0012;
  sun.shadow.normalBias = 0.03;
  const sky = new THREE.HemisphereLight('#d6fff0', '#3a4a30', 1);
  const front = new THREE.DirectionalLight('#dff5ff', 1); // ánh phòng hắt vào mặt trước cá
  front.position.set(-2, 4, 10);
  scene.add(sun, sun.target, sky, front);

  // ---------- cảnh và cá, thay được ----------
  let world = new THREE.Group();
  let scape: ReturnType<typeof buildScape> | null = null, shoal: ReturnType<typeof buildFish> | null = null;
  const setTheme = (id: ThemeId, counts: Counts) => {
    scene.remove(world);
    drop(world);
    const t = THEMES[id];
    U.uTop.value.setRGB(...t.top);
    U.uLow.value.setRGB(...t.low);
    U.uFar.value.setRGB(...t.far);
    world = new THREE.Group();
    scape = buildScape(world, w, id);
    shoal = buildFish(world, w, scape, !!t.sea, (much) => { care.fed = Math.min(1, care.fed + much * 0.022); });
    shoal.setCounts(counts);
    scene.add(world);
    unpick();
    light();
    dirty = 3;
  };

  // ---------- ánh sáng ----------
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const goal = { lamp: 1, room: 0.7, sun: 0 }, now = { lamp: 1, room: 0.7, sun: 0 }, tint = new THREE.Color();
  let dark = 0, gain = 1, dirty = 3;
  const day0 = new THREE.Color('#fff4dc'), sky0 = new THREE.Color('#d6fff0');
  const light = () => {
    const day = Math.min(1, Math.max(now.lamp, now.room * 0.55));
    dark = 1 - day;
    U.uDay.value = day;
    U.uLamp.value = now.lamp * gain;
    U.uRoom.value = now.room;
    U.uSun.value.y = now.sun;
    const strong = 1 + (gain - 1) * now.lamp;
    sun.intensity = (0.12 + day * 2.9) * strong;
    sun.color.set('#5f86ff').lerp(day0, day);
    sky.intensity = (0.16 + day * 0.6) * strong;
    sky.color.set('#4a6cff').lerp(sky0, day);
    front.intensity = 0.14 + day * 0.85;
    scene.environmentIntensity = 0.05 + day * 0.2;
    scape?.setNight(dark);
  };
  const setLook = (l: Look, jump = false) => {
    const t = TIMES[l.time], r = ROOMS[l.room];
    Object.assign(goal, { lamp: l.lamp ? 1 : 0, room: t.room, sun: t.sun[1] });
    gain = l.bright;
    tint.set(t.tint);
    if (goal.sun && Math.sign(U.uSun.value.x) !== t.sun[0]) { U.uSun.value.x = t.sun[0]; now.sun = 0; } // đổi bên thì nắng tắt rồi mới lên lại
    U.uWall.value.set(r.wall);
    U.uWood.value.set(r.wood);
    U.uPat.value = r.pat;
    if (jump) { Object.assign(now, goal); U.uTint.value.copy(tint); }
    light();
    dirty = 3;
  };

  // ---------- khung hình ----------
  const eye = new THREE.Vector2(), look = new THREE.Vector2(), v = new THREE.Vector3();
  let dist = 20, sel: Picked | null = null, selUntil = 0, last = 0, frame = 0, count = 0, slow = 0, cleaning = -1;
  const unpick = () => { sel = null; onPick(null); };
  const size = () => {
    const vw = el.clientWidth, vh = el.clientHeight;
    if (!vw || !vh) return;
    renderer.setSize(vw, vh);
    camera.aspect = vw / vh;
    const half = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    dist = Math.max((H + 1.9) / 2 / half, (w * 1.1) / 2 / half / camera.aspect) + D / 2;
    camera.updateProjectionMatrix();
    setPx((vh * renderer.getPixelRatio()) / (2 * half));
    dirty = 3;
  };
  size();
  const watch = new ResizeObserver(() => { size(); if (dirty) render(); });
  watch.observe(el);

  const pin = (node: HTMLElement, at: THREE.Vector3) => {
    v.copy(at).project(camera);
    node.style.transform = `translate(${((v.x + 1) / 2) * el.clientWidth}px, ${((1 - v.y) / 2) * el.clientHeight}px)`;
  };
  const render = () => {
    camera.position.set(look.x * 1.5, 3.1 - look.y * 0.5, dist);
    camera.lookAt(look.x * 0.25, 2.62, 0);
    if (count++ % 6 === 0 || dirty) renderer.shadowMap.needsUpdate = true;
    renderer.render(scene, camera);
    if (sel) pin(tag, sel.at);
  };

  const SWEEP = 2.8, wiper = new THREE.Vector3();
  const finish = () => {
    cleaning = -1;
    care.dirt = 0;
    algae.reset();
    sponge.hidden = true;
    onClean();
  };
  const tick = (t: number) => {
    frame = requestAnimationFrame(tick);
    if (t - last < 31) return; // 30 hình mỗi giây là đủ
    const gap = t - last;
    // Máy yếu: khung hình trễ liên tục thì hạ độ nét xuống một nấc.
    slow = gap > 52 && gap < 400 ? slow + 1 : Math.max(0, slow - 2);
    if (slow > 40 && renderer.getPixelRatio() > 0.7) { slow = 0; renderer.setPixelRatio(renderer.getPixelRatio() * 0.8); size(); }
    const dt = Math.min(gap / 1000, 0.08);
    last = t;
    if (sel && t > selUntil) unpick();
    const murk = cleaning >= 0 ? 0 : care.dirt * 0.8;
    const fading = Math.abs(goal.lamp - now.lamp) + Math.abs(goal.room - now.room) + Math.abs(goal.sun - now.sun) > 0.004 || Math.abs(murk - U.uMurk.value) > 0.004;
    const busy = !!shoal?.busy || cleaning >= 0;
    // Người dùng muốn giảm chuyển động: bể đứng yên, chỉ chạy khi họ vừa làm gì đó.
    if (still.matches && !fading && !busy && !dirty) return;
    if (dirty) dirty--;
    if (fading) {
      const step = still.matches ? 1 : Math.min(1, dt * 1.8);
      for (const k of ['lamp', 'room', 'sun'] as const) now[k] += (goal[k] - now[k]) * step;
      U.uTint.value.lerp(tint, step);
      U.uMurk.value += (murk - U.uMurk.value) * step;
      light();
    }
    if (cleaning >= 0) {
      cleaning += dt / SWEEP;
      const rows = 5, u = Math.min(cleaning, 0.9999) * rows, row = Math.floor(u), along = u - row;
      wiper.set((row % 2 ? 0.5 - along : along - 0.5) * w * 0.94, SURFACE * (1 - (row + 0.5) / rows), D / 2);
      algae.wipe(wiper.x, wiper.y, 0.85);
      sponge.hidden = false;
      pin(sponge, wiper);
      if (cleaning >= 1) finish();
    }
    algae.amount = care.dirt * 0.88;
    if (!still.matches || busy) {
      U.uTime.value += dt;
      shoal?.update(dt, dark);
    }
    if (still.matches) look.set(0, 0); else look.lerp(eye, Math.min(1, dt * 2));
    render();
  };
  frame = requestAnimationFrame(tick);

  // ---------- tay người xem ----------
  const ray = new THREE.Raycaster(), plane = new THREE.Plane(new THREE.Vector3(0, 0, -1), D / 2), hit = new THREE.Vector3();
  const aim = (e: MouseEvent) => {
    ray.setFromCamera(new THREE.Vector2((e.clientX / el.clientWidth) * 2 - 1, 1 - (e.clientY / el.clientHeight) * 2), camera);
    return ray.ray.intersectPlane(plane, hit) && Math.abs(hit.x) < w / 2 && hit.y > 0 && hit.y < H + 0.5;
  };
  let from: [number, number] | null = null, wiped = false;
  const rub = new THREE.Vector3();
  const down = (e: PointerEvent) => { from = [e.clientX, e.clientY]; wiped = false; if (aim(e)) rub.copy(hit); };
  const point = (e: PointerEvent) => {
    if (from && care.dirt > 0.05 && cleaning < 0 && (wiped || Math.hypot(e.clientX - from[0], e.clientY - from[1]) > 8)) {
      wiped = true;
      if (aim(e)) {
        // Kéo nhanh thì trình duyệt chỉ báo vài điểm, nối chúng lại cho thành vệt liền.
        const steps = Math.ceil(rub.distanceTo(hit) / 0.2);
        for (let i = 1; i <= steps; i++) { v.lerpVectors(rub, hit, i / steps); algae.wipe(v.x, v.y); }
        rub.copy(hit);
        sponge.hidden = false; pin(sponge, hit); dirty = 2;
      }
      return;
    }
    if (e.pointerType === 'mouse') eye.set((e.clientX / el.clientWidth) * 2 - 1, (e.clientY / el.clientHeight) * 2 - 1).clampScalar(-1, 1);
  };
  const up = () => {
    from = null;
    if (!wiped) return;
    if (cleaning < 0) sponge.hidden = true;
    if (algae.dirty < 0.14) finish();
  };
  const click = (e: MouseEvent) => {
    if (wiped) { wiped = false; return; }
    if (!shoal || !aim(e)) return;
    if (hit.y > SURFACE - 0.45) return shoal.feed(hit.x, food);
    const got = shoal.pick(e.clientX, e.clientY, el.clientWidth, el.clientHeight, camera);
    if (got) {
      sel = got;
      selUntil = performance.now() + 4500;
      onPick(got);
      dirty = 1;
      return;
    }
    shoal.knock(hit.x, hit.y);
    const ring = document.createElement('span');
    ring.className = 'knock';
    ring.style.left = `${e.clientX}px`;
    ring.style.top = `${e.clientY}px`;
    ring.onanimationend = () => ring.remove();
    el.append(ring);
  };
  let food: FoodId = 'flake';
  canvas.addEventListener('pointerdown', down);
  addEventListener('pointermove', point);
  addEventListener('pointerup', up);
  addEventListener('pointercancel', up);
  canvas.addEventListener('click', click);
  setLook(first, true);
  U.uMurk.value = care.dirt * 0.8;

  return {
    setTheme, setLook,
    setCounts: (c: Counts) => { unpick(); shoal?.setCounts(c, true); dirty = 3; },
    setFood: (f: FoodId) => { food = f; },
    feed: () => shoal?.feed((Math.random() - 0.5) * w * 0.6, food),
    play: (m: MomentId) => { unpick(); shoal?.play(m); },
    clean: () => { if (cleaning < 0) cleaning = 0; },
    /** Chụp đúng khung đang thấy, không dính nút bấm. */
    photo: () => new Promise<Blob | null>((ok) => { render(); canvas.toBlob(ok, 'image/png'); }),
    dispose: () => {
      cancelAnimationFrame(frame);
      watch.disconnect();
      removeEventListener('pointermove', point);
      removeEventListener('pointerup', up);
      removeEventListener('pointercancel', up);
      drop(scene);
      algae.dispose();
      sun.dispose();
      env.dispose();
      pmrem.dispose();
      renderer.dispose();
      el.replaceChildren();
    },
  };
}
export type Tank = ReturnType<typeof createTank>;
