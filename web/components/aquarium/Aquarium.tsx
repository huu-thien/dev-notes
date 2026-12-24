'use client';
import { ArrowLeft, Cookie, Moon, Sun, Volume2, VolumeX } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { buildFish, type Picked } from './fish';
import { buildScape } from './scape';
import { waterSound } from './sound';
import { buildWater, D, H, SURFACE, U } from './water';
import './aquarium.css';

export default function Aquarium() {
  const box = useRef<HTMLDivElement>(null);
  const tag = useRef<HTMLDivElement>(null);
  const api = useRef({ night: false, feed: () => {}, wake: () => {} });
  const hush = useRef<(() => void) | null>(null);
  const [night, setNight] = useState(false);
  const [sound, setSound] = useState(false);
  const [picked, setPicked] = useState<{ name: string; about: string } | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const covered = document.querySelectorAll('.topbar, .sidebar, .side-handle');
    covered.forEach((el) => el.setAttribute('inert', ''));
    return () => {
      covered.forEach((el) => el.removeAttribute('inert'));
      hush.current?.();
      hush.current = null;
    };
  }, []);

  useEffect(() => {
    const el = box.current!;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'low-power' });
    } catch {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setFailed(true);
      return;
    }
    renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.shadowMap.autoUpdate = false;
    el.append(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(26, 1, 0.5, 80);
    const pmrem = new THREE.PMREMGenerator(renderer);
    const env = pmrem.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = env.texture;

    const w = el.clientWidth / el.clientHeight < 0.8 ? 5.4 : 10;
    const setPx = buildWater(scene, w, w * 0.44);
    const scape = buildScape(scene, w);
    const shoal = buildFish(scene, w, scape.ground, scape.obstacles);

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

    const still = matchMedia('(prefers-reduced-motion: reduce)');
    let dark = api.current.night ? 1 : 0, last = 0, frame = 0, count = 0, dirty = 3, slow = 0;
    let sel: Picked | null = null, selUntil = 0;
    const eye = new THREE.Vector2(), look = new THREE.Vector2();
    let dist = 20;

    const light = () => {
      const day = 1 - dark;
      U.uDay.value = day;
      sun.intensity = 0.12 + day * 2.9;
      sun.color.set('#5f86ff').lerp(new THREE.Color('#fff4dc'), day);
      sky.intensity = 0.16 + day * 0.6;
      sky.color.set('#4a6cff').lerp(new THREE.Color('#d6fff0'), day);
      front.intensity = 0.14 + day * 0.85;
      scene.environmentIntensity = 0.05 + day * 0.2;
      scape.setNight(dark);
    };
    light();

    const size = () => {
      const vw = el.clientWidth, vh = el.clientHeight;
      if (!vw || !vh) return;
      renderer.setSize(vw, vh);
      camera.aspect = vw / vh;
      const half = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
      dist = Math.max((H + 1.6) / 2 / half, (w * 1.1) / 2 / half / camera.aspect) + D / 2;
      camera.updateProjectionMatrix();
      setPx((vh * renderer.getPixelRatio()) / (2 * half));
      dirty = 3;
    };
    size();
    const watch = new ResizeObserver(size);
    watch.observe(el);

    const v = new THREE.Vector3();
    const render = () => {
      camera.position.set(look.x * 1.5, 3.1 - look.y * 0.5, dist);
      camera.lookAt(look.x * 0.25, 2.62, 0);
      if (count++ % 6 === 0 || dirty) renderer.shadowMap.needsUpdate = true;
      renderer.render(scene, camera);
      if (sel && tag.current) {
        v.copy(sel.at).project(camera);
        tag.current.style.transform = `translate(${((v.x + 1) / 2) * el.clientWidth}px, ${((1 - v.y) / 2) * el.clientHeight}px)`;
      }
    };
    const tick = (now: number) => {
      frame = requestAnimationFrame(tick);
      if (now - last < 31) return; // 30 hình mỗi giây là đủ
      const gap = now - last;
      // Máy yếu: khung hình trễ liên tục thì hạ độ nét xuống một nấc.
      slow = gap > 52 && gap < 400 ? slow + 1 : Math.max(0, slow - 2);
      if (slow > 40 && renderer.getPixelRatio() > 0.7) { slow = 0; renderer.setPixelRatio(renderer.getPixelRatio() * 0.8); size(); }
      const dt = Math.min(gap / 1000, 0.08);
      last = now;
      if (sel && now > selUntil) { sel = null; setPicked(null); }
      const target = api.current.night ? 1 : 0;
      const fading = Math.abs(target - dark) > 0.002;
      // Người dùng muốn giảm chuyển động: bể đứng yên, chỉ chạy khi họ vừa cho ăn hoặc gõ kính.
      if (still.matches && !fading && !shoal.hungry && !dirty) return;
      if (dirty) dirty--;
      if (fading) { dark = still.matches ? target : dark + (target - dark) * Math.min(1, dt * 1.8); light(); }
      if (!still.matches || shoal.hungry) {
        U.uTime.value += dt;
        shoal.update(dt, dark);
      }
      if (still.matches) look.set(0, 0); else look.lerp(eye, Math.min(1, dt * 2));
      render();
    };
    frame = requestAnimationFrame(tick);

    const ray = new THREE.Raycaster(), plane = new THREE.Plane(new THREE.Vector3(0, 0, -1), D / 2), hit = new THREE.Vector3();
    const point = (e: PointerEvent) => { if (e.pointerType === 'mouse') eye.set((e.clientX / el.clientWidth) * 2 - 1, (e.clientY / el.clientHeight) * 2 - 1); };
    const click = (e: MouseEvent) => {
      const vw = el.clientWidth, vh = el.clientHeight;
      ray.setFromCamera(new THREE.Vector2((e.clientX / vw) * 2 - 1, 1 - (e.clientY / vh) * 2), camera);
      if (!ray.ray.intersectPlane(plane, hit) || Math.abs(hit.x) > w / 2 || hit.y < 0 || hit.y > H + 0.5) return;
      if (hit.y > SURFACE - 0.45) return shoal.feed(hit.x);
      const got = shoal.pick(e.clientX, e.clientY, vw, vh, camera);
      if (got) {
        sel = got;
        selUntil = performance.now() + 4500;
        setPicked(got);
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
    addEventListener('pointermove', point);
    renderer.domElement.addEventListener('click', click);
    api.current.feed = () => shoal.feed((Math.random() - 0.5) * w * 0.6);

    return () => {
      cancelAnimationFrame(frame);
      watch.disconnect();
      removeEventListener('pointermove', point);
      scene.traverse((o) => {
        if (o instanceof THREE.Mesh || o instanceof THREE.Points) {
          o.geometry.dispose();
          (o.material as THREE.Material).dispose();
        }
        if (o instanceof THREE.InstancedMesh) o.dispose();
      });
      sun.dispose();
      env.dispose();
      pmrem.dispose();
      renderer.dispose();
      el.replaceChildren();
    };
  }, []);

  const toggleNight = () => { api.current.night = !night; setNight(!night); };
  const toggleSound = () => {
    if (hush.current) { hush.current(); hush.current = null; } else hush.current = waterSound();
    setSound(!!hush.current);
  };

  return (
    <div className={night ? 'tank-room night' : 'tank-room'}>
      <h1 className="sr-only">Bể cá nhỏ</h1>
      <div className="tank-view" ref={box} role="img" aria-label="Bể thuỷ sinh có cây bonsai bằng lũa, đèn đá và nhiều loài cá đang bơi" />
      {failed && <p className="tank-failed">Trình duyệt này chưa bật WebGL nên bể cá không hiện được.</p>}
      <div className="fish-tag" ref={tag} role="status">
        {picked && <p key={picked.name}><b>{picked.name}</b>{picked.about}</p>}
      </div>
      <Link href="/" className="tank-back"><ArrowLeft size={16} aria-hidden /> Dev Notes</Link>
      <div className="tank-bar" role="group" aria-label="Chăm bể cá">
        <button onClick={() => api.current.feed()}><Cookie size={18} aria-hidden /> Cho ăn</button>
        <button onClick={toggleNight}>{night ? <Sun size={18} aria-hidden /> : <Moon size={18} aria-hidden />} {night ? 'Bật đèn' : 'Tắt đèn'}</button>
        <button onClick={toggleSound} aria-pressed={sound}>{sound ? <Volume2 size={18} aria-hidden /> : <VolumeX size={18} aria-hidden />} Tiếng nước</button>
      </div>
    </div>
  );
}
