import * as THREE from 'three';
import { D, H, shader, SURFACE, U } from './water';

const NX = 96, NY = 48;

/** Lớp rêu bám mặt kính trước. Kéo tay qua đâu thì sạch chỗ đó. */
export function buildAlgae(scene: THREE.Scene, w: number) {
  const left = new Uint8Array(NX * NY).fill(255);
  const mask = new THREE.DataTexture(left, NX, NY, THREE.RedFormat);
  mask.magFilter = mask.minFilter = THREE.LinearFilter;
  mask.needsUpdate = true;
  const amount = { value: 0 };
  const mat = shader('', { transparent: true, depthWrite: false });
  mat.uniforms = { ...U, uMask: { value: mask }, uAmount: amount };
  mat.fragmentShader = mat.fragmentShader.replace('void main() {', `uniform sampler2D uMask; uniform float uAmount;
    void main() {
      float n = noise3(vec3(vP.xy * 1.3, 4.)) * .5 + noise3(vec3(vP.xy * 5., 8.)) * .3 + noise3(vec3(vP.xy * 19., 2.)) * .2;
      vec2 e = abs(vUv - .5) * 2.;
      n += .28 * max(pow(e.x, 5.), pow(e.y, 5.));
      float a = smoothstep(1. - uAmount, 1.45 - uAmount, n) * texture2D(uMask, vUv).r * .82;
      gl_FragColor = vec4(mix(vec3(.05, .09, .02), vec3(.17, .24, .05), n) * (.12 + uDay), a);`);
  const glass = new THREE.Mesh(new THREE.PlaneGeometry(w, SURFACE), mat);
  glass.position.set(0, SURFACE / 2, D / 2 + 0.01);
  glass.renderOrder = 5;
  scene.add(glass);

  return {
    set amount(v: number) { amount.value = v; glass.visible = v > 0.02; },
    wipe(x: number, y: number, r = 0.55) {
      const cx = (x / w + 0.5) * NX, cy = (y / SURFACE) * NY, rx = (r / w) * NX, ry = (r / H) * NY;
      for (let j = Math.max(0, Math.floor(cy - ry)); j < Math.min(NY, cy + ry); j++) for (let i = Math.max(0, Math.floor(cx - rx)); i < Math.min(NX, cx + rx); i++) {
        const far = Math.hypot((i - cx) / rx, (j - cy) / ry), k = j * NX + i;
        left[k] = Math.min(left[k], 255 * THREE.MathUtils.smoothstep(far, 0.7, 1));
      }
      mask.needsUpdate = true;
    },
    /** Còn bao nhiêu phần kính chưa lau. */
    get dirty() { return left.reduce((a, b) => a + b, 0) / (255 * left.length); },
    reset() { left.fill(255); mask.needsUpdate = true; },
    dispose() { mask.dispose(); },
  };
}
