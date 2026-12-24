'use client';
import { useEffect, useRef, type RefObject } from 'react';
import { drawBolt, drawCity } from './city';
import { Glass } from './glass';

const VERT = `#version 300 es
in vec2 p; out vec2 uv;
void main() { uv = p * .5 + .5; gl_Position = vec4(p, 0, 1); }`;

const FRAG = `#version 300 es
precision highp float;
in vec2 uv; out vec4 color;
uniform sampler2D city, storm, water, wiped;
uniform vec2 size; // px CSS
uniform float time, rain, flash, lamp;

float hash(float n) { return fract(sin(n * 91.345) * 47453.545); }

vec3 look(vec2 p, float lod) {
  return mix(textureLod(city, p, lod).rgb, textureLod(storm, p, lod).rgb, flash);
}

// Nhoè kiểu ống kính: điểm sáng nở thành đốm tròn thay vì tan mất.
vec3 blurred(vec2 p, float px) {
  vec3 sum = vec3(0); float total = 0.;
  float lod = log2(max(px * .55, 1.));
  for (int i = 0; i < 14; i++) {
    float a = float(i) * 2.39996, d = sqrt((float(i) + .5) / 14.) * px;
    vec3 c = look(p + vec2(cos(a), sin(a)) * d / size, lod);
    float w = .25 + 3. * dot(c, c);
    sum += c * w; total += w;
  }
  return sum / total;
}

// Mưa rơi ngoài kia, ba lớp gần xa.
float falling(vec2 p) {
  float sum = 0.;
  for (int i = 0; i < 3; i++) {
    float k = float(i), cell = 7. + k * 9.;
    vec2 q = p; q.x += q.y * (.09 + k * .015);
    float col = floor(q.x / cell), h = hash(col + k * 57.);
    float len = 130. + k * 170.;
    float y = q.y / len + time * (3.2 + h * 1.4) + h * 31.;
    float seed = hash(col * 1.7 + floor(y) * 3.1 + k);
    float on = step(seed, rain * .5);
    float x = abs(fract(q.x / cell) - .5) * cell;
    float f = fract(y);
    sum += on * smoothstep(.45 + k * .3, 0., x) * smoothstep(0., .04, f) * smoothstep(.34, .04, f) * (.16 + k * .07);
  }
  return sum;
}

void main() {
  vec2 px = uv * size;
  vec4 w = texture(water, uv);
  float clear = texture(wiped, uv).r;

  // Kính mờ hơi nước nhiều ở mép và phía dưới, trong hơn ở giữa.
  float edge = smoothstep(.25, .95, length((uv - vec2(.5, .62)) * vec2(1.15, 1.35)));
  float mist = mix(.1, 1., edge) * (.45 + .55 * rain) * (1. - clear * .92);
  vec3 c = blurred(uv, 1. + mist * 11.);
  c += (vec3(.62, .68, 1.) + flash) * falling(px) * (1. - mist * .4);
  c = mix(c, c * .82 + vec3(.085, .075, .14) * (1. + 2. * flash), mist * .75);

  // Giọt nước: thấu kính nhỏ lật ngược cảnh phía sau.
  vec2 n = w.rg * 2. - 1.; n.y = -n.y;
  float body = smoothstep(.34, .6, w.a);
  float rim = dot(n, n);
  vec3 lens = look(clamp(uv - n * vec2(.13, .3), .002, .998), 2.2) * 1.75 + .03;
  lens *= 1. - .6 * smoothstep(.25, .95, rim) * smoothstep(-.4, .8, n.y);
  float spark = smoothstep(.3, .0, length(n - vec2(-.34, .42)));
  lens += spark * (vec3(.55, .6, .85) + lamp * vec3(.3, .12, -.2));
  lens += lamp * vec3(.5, .27, .08) * smoothstep(.55, .0, length(n - vec2(-.5, -.5))) * (1. - uv.x) * .8;
  float shade = smoothstep(.12, .5, texture(water, uv + vec2(0., 2.2) / size).a);
  c *= 1. - .3 * shade * (1. - body);
  c = mix(c, lens, body);

  // Bóng cây đèn trong phòng hắt lên kính.
  vec2 l = (uv - vec2(.09, .3)) * vec2(size.x / size.y, 1.);
  c += lamp * vec3(1., .56, .22) * (.17 * exp(-dot(l, l) * 7.) + .05 * exp(-dot(l, l) * 1.2));
  color = vec4(c, 1);
}`;

const UNIFORMS = ['size', 'time', 'rain', 'flash', 'lamp'] as const;
const TEXTURES = ['city', 'storm', 'water', 'wiped'] as const;
type Tex = (typeof TEXTURES)[number];

function setup(gl: WebGL2RenderingContext) {
  const program = gl.createProgram();
  for (const [type, src] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]] as const) {
    const s = gl.createShader(type)!;
    gl.shaderSource(s, src);
    gl.compileShader(s);
    gl.attachShader(program, s);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(gl.getProgramInfoLog(program) ?? 'shader');
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(gl.getAttribLocation(program, 'p'), 2, gl.FLOAT, false, 0, 0);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
  TEXTURES.forEach((name, i) => {
    gl.activeTexture(gl.TEXTURE0 + i);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, i < 2 ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
    gl.uniform1i(gl.getUniformLocation(program, name), i);
  });
  const at = Object.fromEntries(UNIFORMS.map((n) => [n, gl.getUniformLocation(program, n)])) as Record<(typeof UNIFORMS)[number], WebGLUniformLocation>;
  const upload = (name: Tex, img: HTMLCanvasElement) => {
    const i = TEXTURES.indexOf(name);
    gl.activeTexture(gl.TEXTURE0 + i);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
    if (i < 2) gl.generateMipmap(gl.TEXTURE_2D);
  };
  return { at, upload };
}

/** Độ sáng của chớp theo giây: loé, tối đi một nhịp rồi loé lại và tắt dần. */
const glare = (t: number) => (t > 2.4 ? 0 : 0.55 * Math.exp(-t * 14) + (t > 0.16 ? 0.85 * Math.exp(-(t - 0.16) * 2.6) : 0));

/** Cảnh ngoài cửa sổ. `flash.current = 1` thì có chớp. */
export default function RainWindow({ amount, lamp, flash }: { amount: number; lamp: boolean; flash: RefObject<number> }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const live = useRef({ amount, lamp, redraw: () => {} });

  useEffect(() => {
    live.current.amount = amount;
    live.current.lamp = lamp;
    live.current.redraw();
  }, [amount, lamp]);

  useEffect(() => {
    const el = canvas.current!;
    const room = el.closest<HTMLElement>('.radio-room')!;
    const still = matchMedia('(prefers-reduced-motion: reduce)');
    const gl = el.getContext('webgl2', { alpha: false, antialias: false, powerPreference: 'low-power' });
    let tools = gl && setup(gl);
    let glass: Glass | null = null;
    let calm: HTMLCanvasElement | null = null;
    let w = 0, h = 0, frame = 0, last = 0, time = 0, struck = -9, warm = live.current.lamp ? 1 : 0;
    let resizing: ReturnType<typeof setTimeout>;

    const paint = (light: number) => {
      if (!gl || !tools || !glass || gl.isContextLost()) return;
      tools.upload('water', glass.water);
      tools.upload('wiped', glass.clear);
      gl.uniform2f(tools.at.size, w, h);
      gl.uniform1f(tools.at.time, time);
      gl.uniform1f(tools.at.rain, live.current.amount);
      gl.uniform1f(tools.at.flash, light);
      gl.uniform1f(tools.at.lamp, warm);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };

    const tick = (now: number) => {
      frame = requestAnimationFrame(tick);
      if (now - last < 31) return; // khoảng 30 hình mỗi giây là đủ
      const dt = Math.min((now - last) / 1000, 0.1);
      last = now;
      time = (time + dt) % 600;
      if (flash.current) {
        flash.current = 0;
        struck = now;
        if (calm && tools) {
          const sky = document.createElement('canvas');
          sky.width = calm.width;
          sky.height = calm.height;
          const g = sky.getContext('2d')!;
          g.drawImage(calm, 0, 0);
          drawBolt(g, sky.width, sky.height);
          tools.upload('storm', sky);
        }
      }
      const light = struck < 0 ? 0 : glare((now - struck) / 1000);
      if (struck >= 0) {
        room.style.setProperty('--flash', light.toFixed(3));
        if (!light) struck = -9;
      }
      warm += ((live.current.lamp ? 1 : 0) - warm) * Math.min(1, dt * 7);
      glass?.step(dt, live.current.amount);
      paint(light);
    };

    const run = () => {
      cancelAnimationFrame(frame);
      if (document.hidden || !tools) return;
      if (still.matches) {
        flash.current = 0;
        warm = live.current.lamp ? 1 : 0;
        paint(0);
      } else frame = requestAnimationFrame(tick);
    };

    const build = () => {
      if (el.clientWidth === w && el.clientHeight === h) return;
      w = el.clientWidth;
      h = el.clientHeight;
      if (!w || !h) return;
      const dpr = Math.min(devicePixelRatio || 1, 1.5, 1600 / w);
      el.width = Math.round(w * dpr);
      el.height = Math.round(h * dpr);
      const city = drawCity(el.width, el.height);
      if (!gl || !tools) {
        el.getContext('2d')?.drawImage(city, 0, 0); // không có WebGL2 thì chỉ có thành phố đứng yên
        return;
      }
      gl.viewport(0, 0, el.width, el.height);
      calm = drawCity(el.width, el.height, true);
      tools.upload('city', city);
      tools.upload('storm', calm);
      glass = new Glass(w, h, live.current.amount);
      run();
    };

    const resize = () => { clearTimeout(resizing); resizing = setTimeout(build, 150); };
    let dragging: { x: number; y: number } | null = null;
    const wipe = (e: PointerEvent) => {
      const box = el.getBoundingClientRect();
      const p = { x: e.clientX - box.left, y: e.clientY - box.top };
      if (dragging) glass?.wipe(dragging.x, dragging.y, p.x, p.y);
      dragging = p;
      if (still.matches) run();
    };
    const lift = () => { dragging = null; };
    const lost = (e: Event) => { e.preventDefault(); cancelAnimationFrame(frame); };
    const restored = () => { tools = setup(gl!); w = 0; build(); };

    const live_ = live.current;
    live_.redraw = () => {
      if (!still.matches || !glass) return;
      glass = new Glass(w, h, live_.amount);
      run();
    };
    build();
    const observer = new ResizeObserver(resize);
    observer.observe(el);
    document.addEventListener('visibilitychange', run);
    still.addEventListener('change', run);
    el.addEventListener('pointermove', wipe);
    el.addEventListener('pointerleave', lift);
    el.addEventListener('webglcontextlost', lost);
    el.addEventListener('webglcontextrestored', restored);
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(resizing);
      live_.redraw = () => {};
      observer.disconnect();
      document.removeEventListener('visibilitychange', run);
      still.removeEventListener('change', run);
      el.removeEventListener('pointermove', wipe);
      el.removeEventListener('pointerleave', lift);
      el.removeEventListener('webglcontextlost', lost);
      el.removeEventListener('webglcontextrestored', restored);
    };
  }, [flash]);

  return <canvas ref={canvas} aria-hidden />;
}
