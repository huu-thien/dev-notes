import * as THREE from 'three';

export const H = 5, D = 4, SURFACE = H - 0.32;
export const U = { uTime: { value: 0 }, uDay: { value: 1 } };

export const NOISE = `
float hash3(vec3 p) { p = fract(p * .3183099 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float noise3(vec3 x) {
  vec3 i = floor(x), f = fract(x); f = f * f * (3. - 2. * f);
  return mix(mix(mix(hash3(i), hash3(i + vec3(1,0,0)), f.x), mix(hash3(i + vec3(0,1,0)), hash3(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(hash3(i + vec3(0,0,1)), hash3(i + vec3(1,0,1)), f.x), mix(hash3(i + vec3(0,1,1)), hash3(i + vec3(1,1,1)), f.x), f.y), f.z);
}`;

const CAUSTIC = `
// Hai lưới gợn sóng chồng lên nhau, chỗ các đường sáng gặp nhau thì chói nhất.
float web(vec2 p, float t) {
  for (int i = 0; i < 3; i++) p += .42 * sin(p.yx * 1.6 + vec2(t, -t * .8) + float(i) * 1.7);
  return pow(1. - min(abs(sin(p.x) + sin(p.y)) * .85, 1.), 2.6);
}
float caustic(vec3 w) {
  vec2 p = w.xz + vec2(w.y * .3, w.y * .12);
  return web(p * 2.1, uTime * .7) * .7 + web(p * 3.1 + 4., -uTime * .55) * .45;
}`;

type Wet = { decl?: string; begin?: string; world?: string; grain?: [number, number, number, number]; caustic?: number };

/** Cho vật liệu "ngâm nước": vân sáng chạy trên bề mặt, càng xa mặt kính càng ngả màu nước. */
export function wet<T extends THREE.MeshStandardMaterial>(mat: T, { decl = '', begin = '', world = '', grain, caustic = 1 }: Wet = {}): T {
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vWp; uniform float uTime;\n${decl}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${begin}`)
      .replace('#include <project_vertex>', `
        vec4 wp = vec4(transformed, 1.);
        #ifdef USE_INSTANCING
          wp = instanceMatrix * wp;
        #endif
        wp = modelMatrix * wp;
        ${world}
        vWp = wp.xyz;
        vec4 mvPosition = viewMatrix * wp;
        gl_Position = projectionMatrix * mvPosition;`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vWp; uniform float uTime, uDay;\n${NOISE}\n${CAUSTIC}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n${grain ? `
        { vec3 q = vWp * vec3(${grain.slice(0, 3).map((v) => v.toFixed(2)).join(',')});
          float n = noise3(q) * .5 + noise3(q * 2.7) * .3 + noise3(q * 7.) * .2;
          diffuseColor.rgb *= mix(1., n * 2., ${grain[3].toFixed(2)}); }` : ''}`)
      .replace('#include <opaque_fragment>', `
        float upward = clamp(normal.y * .65 + .45, 0., 1.);
        float lift = smoothstep(-1.5, 5., vWp.y);
        outgoingLight += diffuseColor.rgb * caustic(vWp) * upward * lift * (uDay * 1.9 + .12) * ${caustic.toFixed(2)};
        float far = clamp((2. - vWp.z) / 4., 0., 1.);
        vec3 water = mix(vec3(.006, .02, .06), vec3(.025, .13, .125), uDay) * (.4 + .16 * vWp.y);
        outgoingLight = mix(outgoingLight, water, 1. - exp(-far * .6));
        #include <opaque_fragment>`);
  };
  mat.customProgramCacheKey = () => JSON.stringify([decl, begin, world, grain, caustic]);
  return mat;
}

/** Cây đung đưa: càng cao càng lắc nhiều, lá cùng một thân lắc cùng nhịp. */
export const SWAY = `
  float up = max(wp.y - .8, 0.);
  wp.x += sin(uTime * .8 + wp.x * .8 + wp.z * 1.1 + wp.y * .45) * .035 * up;
  wp.z += cos(uTime * .6 + wp.x * 1.3) * .02 * up;`;

const VERT = 'varying vec2 vUv; varying vec3 vP; void main() { vUv = uv; vec4 w = modelMatrix * vec4(position, 1.); vP = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }';
const shader = (fragment: string, opts: THREE.ShaderMaterialParameters = {}) =>
  new THREE.ShaderMaterial({
    uniforms: U, vertexShader: VERT, ...opts,
    fragmentShader: `varying vec2 vUv; varying vec3 vP; uniform float uTime, uDay;\n${NOISE}\nvoid main() { ${fragment}\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}`,
  });
const GLOW = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide };

const particles = (n: number, w: number, frag: string, vert: string) => {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(Array.from({ length: n * 3 }, Math.random), 3));
  const p = new THREE.Points(g, new THREE.ShaderMaterial({
    uniforms: { ...U, uW: { value: w }, uPx: { value: 1 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `uniform float uTime, uW, uPx; varying float vA; void main() { vec3 s = position, p; float size; ${vert} vec4 mv = viewMatrix * vec4(p, 1.); gl_Position = projectionMatrix * mv; gl_PointSize = size * uPx / -mv.z; }`,
    fragmentShader: `uniform float uDay; varying float vA; void main() { vec2 q = gl_PointCoord * 2. - 1.; float r = length(q); if (r > 1.) discard; ${frag} }`,
  }));
  p.frustumCulled = false;
  return p;
};

/** Nước, tia sáng, bọt khí, mặt kính, căn phòng phía sau. */
export function buildWater(scene: THREE.Scene, w: number, airX: number) {
  const add = (geo: THREE.BufferGeometry, mat: THREE.Material, x = 0, y = 0, z = 0) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    scene.add(m);
    return m;
  };

  // Phông nước phía sau
  add(new THREE.PlaneGeometry(w, H), shader(`
    vec3 top = mix(vec3(.02, .06, .17), vec3(.16, .46, .4), uDay), low = mix(vec3(.004, .012, .04), vec3(.006, .06, .075), uDay);
    vec2 c = vUv - vec2(.5, 1.05);
    float g = exp(-dot(c * vec2(1.25, 1.35), c * vec2(1.25, 1.35)) * 1.6);
    vec3 col = mix(low, top, g);
    col += .025 * uDay * (noise3(vec3(vUv * 5., uTime * .1)) - .5);
    gl_FragColor = vec4(col, 1.);`), 0, H / 2, -D / 2);

  // Tia sáng xiên từ đèn xuống
  for (let i = 0; i < 3; i++) {
    add(new THREE.PlaneGeometry(w, SURFACE), shader(`
      float x = vP.x + (vP.y - 5.) * ${(0.16 * (i % 2 ? 1 : -1)).toFixed(2)} * (vP.x * .22 + .4);
      float r = noise3(vec3(x * 1.7 + ${i * 9}., uTime * .13, ${i}.)) * noise3(vec3(x * 4.3, uTime * .21, ${i * 3}.));
      float a = smoothstep(.12, .8, r) * pow(vUv.y, 1.8) * smoothstep(1., .9, vUv.y) * smoothstep(0., .12, vUv.x) * smoothstep(1., .88, vUv.x);
      gl_FragColor = vec4(mix(vec3(.12, .2, .5) * .35, vec3(.75, 1., .85), uDay) * a * .07, 1.);`, GLOW), 0, SURFACE / 2, -1.4 + i * 1.25);
  }

  // Mặt nước nhìn từ dưới lên
  const surface = add(new THREE.PlaneGeometry(w, D), shader(`
    float n = noise3(vec3(vP.xz * vec2(1.6, 3.2), uTime * .5)) + .5 * noise3(vec3(vP.xz * vec2(4., 7.), uTime * .8));
    vec3 c = mix(vec3(.03, .07, .2), vec3(.34, .62, .56), uDay) * (.3 + smoothstep(.55, 1.15, n) * 1.3);
    gl_FragColor = vec4(c, .75);`, { transparent: true, side: THREE.DoubleSide, depthWrite: false }), 0, SURFACE, 0);
  surface.rotation.x = Math.PI / 2;
  add(new THREE.PlaneGeometry(w, 0.05), shader('gl_FragColor = vec4(mix(vec3(.1, .16, .35), vec3(.8, 1., .95), uDay), .55 * smoothstep(0., .5, vUv.y));', { transparent: true }), 0, SURFACE, D / 2 - 0.02);

  // Kính: mép xanh và một vệt phản chiếu rất nhẹ
  const edge = new THREE.MeshPhysicalMaterial({ color: '#8fd6c4', roughness: 0.08, transparent: true, opacity: 0.28, envMapIntensity: 1, depthWrite: false });
  const t = 0.07;
  for (const x of [-w / 2 - t / 2, w / 2 + t / 2]) add(new THREE.BoxGeometry(t, H, D + t * 2), edge, x, H / 2);
  add(new THREE.BoxGeometry(w + t * 2, t, D + t * 2), edge, 0, -t / 2);
  for (const z of [-D / 2, D / 2]) add(new THREE.BoxGeometry(w + t * 2, 0.04, t), edge, 0, H, z);
  add(new THREE.PlaneGeometry(w, H), shader(`
    float s = vUv.x * 1.5 - vUv.y * .55;
    float a = smoothstep(.03, .1, s) * smoothstep(.3, .24, s) + .6 * smoothstep(.34, .37, s) * smoothstep(.45, .42, s);
    gl_FragColor = vec4(vec3(.8, .95, 1.) * a * vUv.y * mix(.006, .035, uDay), 1.);`, GLOW), 0, H / 2, D / 2 + t);

  // Đèn treo trên bể
  add(new THREE.BoxGeometry(w * 0.82, 0.1, 0.9), new THREE.MeshStandardMaterial({ color: '#24272b', metalness: 0.8, roughness: 0.35 }), 0, H + 0.62);
  add(new THREE.BoxGeometry(w * 0.8, 0.03, 0.8), shader('gl_FragColor = vec4(mix(vec3(.03, .06, .2), vec3(2.6, 2.7, 2.5), uDay), 1.);'), 0, H + 0.56);
  for (const x of [-w * 0.36, w * 0.36]) add(new THREE.BoxGeometry(0.035, 0.62, 0.035), new THREE.MeshStandardMaterial({ color: '#17191c', metalness: 0.7, roughness: 0.4 }), x, H + 0.3, -0.3);

  // Bức tường và mặt kệ gỗ
  add(new THREE.PlaneGeometry(70, 34), shader(`
    vec2 c = (vP.xy - vec2(0., 5.4)) / vec2(${(w * 0.95).toFixed(2)}, 5.2);
    float halo = exp(-dot(c, c) * .9), plaster = .94 + .12 * noise3(vec3(vP.xy * vec2(1.1, 1.5), 0.)) * noise3(vec3(vP.xy * 9., 1.));
    vec3 col = mix(vec3(.007, .008, .018), vec3(.055, .042, .036), uDay) + halo * mix(vec3(.008, .016, .05), vec3(.2, .15, .1), uDay);
    gl_FragColor = vec4(col * plaster, 1.);`), 0, 4, -4.5);
  add(new THREE.BoxGeometry(70, 12, 9), shader(`
    float g = noise3(vec3(vP.x * .6, vP.z * 9., vP.y * 9.)) * .6 + noise3(vec3(vP.x * 1.6, vP.z * 34., vP.y * 34.)) * .4;
    vec3 wood = mix(vec3(.05, .021, .011), vec3(.19, .088, .043), g);
    vec2 c = vec2(vP.x / ${(w * 0.72).toFixed(2)}, (vP.z - 1.) / 5.);
    float lit = exp(-dot(c, c) * 1.3) * smoothstep(-1.3, -.1, vP.y);
    vec3 glow = mix(vec3(.12, .2, .42), vec3(1.5, 1.45, 1.2), uDay);
    gl_FragColor = vec4(wood * (.1 + lit * glow), 1.);`), 0, -6.08, 0.6);

  const bubbles = particles(46, w, `
      float ring = smoothstep(.55, .95, r) * .55 + smoothstep(.35, 0., length(q - vec2(-.35, -.4))) * .9;
      gl_FragColor = vec4(vec3(.8, 1., 1.) * ring * vA * (.25 + .75 * uDay), 1.);`, `
      float k = fract(s.x + uTime * (.13 + .07 * s.y));
      p = vec3(${airX.toFixed(2)} + sin(k * 17. + s.z * 30.) * (.05 + .13 * k) + (s.z - .5) * .16, mix(.95, ${SURFACE.toFixed(2)}, k), -1.05 + (s.y - .5) * .2);
      size = .035 + .05 * s.y + .03 * k; vA = smoothstep(1., .97, k);`);
  const dust = particles(150, w, 'gl_FragColor = vec4(mix(vec3(.25, .75, 1.), vec3(.7, .9, .8) * .5, uDay) * pow(1. - r, 2.) * vA, 1.);', `
      p = vec3((s.x - .5) * uW, .9 + s.y * 3.6, (s.z - .5) * 3.6);
      p += .3 * vec3(sin(uTime * .13 + s.y * 40.), sin(uTime * .1 + s.z * 40.), cos(uTime * .11 + s.x * 40.));
      p.x = clamp(p.x, -uW * .5, uW * .5);
      size = .02 + .03 * s.x; vA = .35 + .65 * pow(.5 + .5 * sin(uTime * .9 + s.x * 60.), 3.);`);
  scene.add(bubbles, dust);
  return (px: number) => [bubbles, dust].forEach((p) => ((p.material as THREE.ShaderMaterial).uniforms.uPx.value = px));
}
