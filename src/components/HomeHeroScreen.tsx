import { useEffect, useMemo, useRef, useState } from 'react';
import { DiagArrowIcon } from '../lib/icons';
import type { CoverPhotoItem, FilterIntent, TabView, UdnSchool } from '../lib/types';

interface HomeHeroScreenProps {
  authenticated: boolean;
  coverPhotos: CoverPhotoItem[];
  schools: UdnSchool[];
  likesCount: number;
  hangoutsCount: number;
  unreadCount: number;
  discoverCount: number;
  activeNow: number;
  userEmail?: string;
  onLogout?: () => void;
  onEnterAuth: () => void;
  onNavigate: (tab: TabView) => void;
  onQuickFilter: (partial: { intent?: FilterIntent; school?: string }) => void;
  onOpenFilters: () => void;
}

const SLOT_COUNT = 6;

const VS_RIPPLE = `#version 300 es
in vec2 q; in vec4 a; in float s; uniform vec2 size; out vec2 p; out float k;
void main(){
  p = q; k = s;
  float c = cos(a.w), n = sin(a.w);
  vec2 r = mat2(c, n, -n, c) * q * a.z + a.xy;
  gl_Position = vec4(r.x / size.x * 2.0 - 1.0, 1.0 - r.y / size.y * 2.0, 0.0, 1.0);
}`;

const FS_RIPPLE = `#version 300 es
precision highp float; in vec2 p; in float k; out vec4 o;
void main(){
  float r = length(p), a = atan(p.y, p.x);
  r *= 1.0 + 0.07 * sin(a * 3.0) + 0.05 * sin(a * 5.0 + 1.7);
  float ring = smoothstep(1.0, 0.5, r) * mix(0.45, 1.0, smoothstep(0.0, 0.55, r));
  o = vec4(ring * k, 0.0, 0.0, 1.0);
}`;

const VS_SCENE = `#version 300 es
in vec2 q; out vec2 uv;
void main(){
  uv = vec2(q.x * 0.5 + 0.5, 0.5 - q.y * 0.5);
  gl_Position = vec4(q, 0.0, 1.0);
}`;

// Pure slhtte WebGL2 Liquid Displacement Shader:
// - Pure pitch-black #000 backdrop (ZERO colored fog/smudge)
// - Crisp 1px white dashed architectural rings & axes that physically bend with the exact slhtte ripple field
// - Drifting full-color real user photos (rendered ONLY when real users have uploaded photos; ZERO AI images)
const FS_SCENE = `#version 300 es
precision highp float; in vec2 uv; out vec4 o;
uniform sampler2D field, t0, t1, t2, t3, t4, t5;
uniform vec2 size;
uniform vec2 guideCenter;
uniform float guideScale;
uniform vec2 levelY;
uniform vec4 stage;
uniform vec4 box[6];
uniform float ratio[6];
uniform float amount;

float dashMask(float distPx){
  float m = mod(distPx, 10.5);
  return smoothstep(0.0, 0.65, m) * (1.0 - smoothstep(6.0, 6.65, m));
}

float circleDash(float ang, float radius){
  float circ = 6.2831853 * max(radius, 1.0);
  float count = max(8.0, floor(circ / 10.5 + 0.5));
  float period = circ / count;
  float m = mod((ang + 3.14159265) * radius, period);
  float onLen = period * 0.5714;
  return smoothstep(0.0, 0.65, m) * (1.0 - smoothstep(onLen, onLen + 0.65, m));
}

float hairline(float distPx){
  float w = max(fwidth(distPx), 0.5);
  return 1.0 - smoothstep(0.35, 0.35 + w, distPx);
}

vec4 sampleCard(sampler2D t, vec4 b, float img, vec2 p, vec2 dx, vec2 dy){
  if (b.z <= 1.0 || b.w <= 1.0) return vec4(0.0);
  vec2 l = (p - b.xy) / b.zw;
  vec2 d = min(l, 1.0 - l) * b.zw;
  vec2 e = vec2(length(vec2(dx.x, dy.x)), length(vec2(dx.y, dy.y)));
  vec2 c = clamp(d / max(e, 1e-4) + 0.5, 0.0, 1.0);
  float mask = c.x * c.y;
  if (mask <= 0.001) return vec4(0.0);
  float view = b.z / b.w;
  vec2 f = view > img ? vec2(1.0, img / view) : vec2(view / img, 1.0);
  vec2 centered = (l - vec2(0.5, 0.36)) * f + vec2(0.5, 0.36);
  vec3 g = textureGrad(t, centered, dx / b.zw * f, dy / b.zw * f).rgb;
  return vec4(g * mask, mask);
}

void main(){
  float v = texture(field, vec2(uv.x, 1.0 - uv.y)).r;
  float a = v * 6.2831853;
  vec2 rawPos = uv * size;
  vec2 p = rawPos + vec2(sin(a), cos(a)) * v * amount;
  vec2 dx = dFdx(p), dy = dFdy(p);

  // 1. Drifting real user photos on pure #000000 pitch black
  vec4 c0 = sampleCard(t0, box[0], ratio[0], p, dx, dy);
  vec4 c1 = sampleCard(t1, box[1], ratio[1], p, dx, dy);
  vec4 c2 = sampleCard(t2, box[2], ratio[2], p, dx, dy);
  vec4 c3 = sampleCard(t3, box[3], ratio[3], p, dx, dy);
  vec4 c4 = sampleCard(t4, box[4], ratio[4], p, dx, dy);
  vec4 c5 = sampleCard(t5, box[5], ratio[5], p, dx, dy);

  vec3 photoCol = c0.rgb + c1.rgb + c2.rgb + c3.rgb + c4.rgb + c5.rgb;
  float photoAlpha = clamp(c0.a + c1.a + c2.a + c3.a + c4.a + c5.a, 0.0, 1.0);
  float fadeX = smoothstep(stage.x, stage.x + 28.0, rawPos.x)
              * smoothstep(stage.x + stage.z, stage.x + stage.z - 28.0, rawPos.x);
  float fadeY = smoothstep(stage.y, stage.y + 44.0, rawPos.y)
              * smoothstep(stage.y + stage.w, stage.y + stage.w - 44.0, rawPos.y);
  vec3 col = photoCol * (fadeX * fadeY);

  // 2. Crisp pure-white slhtte dashed circles, axes & wordmark levels displaced cleanly by the liquid field (ZERO fog/red tint)
  vec2 q = p - guideCenter;
  float rPx = length(q);
  float ang = atan(q.y, q.x);
  float rInner = 507.0 * guideScale;
  float rOuter = 680.0 * guideScale;

  float gInner = hairline(abs(rPx - rInner)) * circleDash(ang, rInner) * 0.48;
  float gOuter = hairline(abs(rPx - rOuter)) * circleDash(ang, rOuter) * 0.24;
  float gVert  = hairline(abs(q.x)) * dashMask(q.y) * 0.18;
  float gDiag1 = hairline(abs(q.x - q.y) * 0.70710678) * dashMask((q.x + q.y) * 0.70710678) * 0.18;
  float gDiag2 = hairline(abs(q.x + q.y) * 0.70710678) * dashMask((q.x - q.y) * 0.70710678) * 0.18;
  float gLvl1  = levelY.x > 0.0 ? hairline(abs(p.y - levelY.x)) * dashMask(p.x) * 0.15 : 0.0;
  float gLvl2  = levelY.y > 0.0 ? hairline(abs(p.y - levelY.y)) * dashMask(p.x) * 0.15 : 0.0;

  float guideAlpha = clamp(
    max(max(gInner, gOuter), max(max(gVert, max(gDiag1, gDiag2)), max(gLvl1, gLvl2))),
    0.0,
    0.52
  );
  col = mix(col, vec3(1.0), guideAlpha);

  o = vec4(col, 1.0);
}`;

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => (img.naturalWidth > 0 ? resolve(img) : resolve(null));
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function createEmptyPixelCanvas() {
  const c = document.createElement('canvas');
  c.width = 2;
  c.height = 2;
  return c;
}

export function HomeHeroScreen({
  authenticated,
  coverPhotos,
  likesCount,
  hangoutsCount,
  unreadCount,
  discoverCount,
  activeNow,
  userEmail,
  onLogout,
  onEnterAuth,
  onNavigate,
  onQuickFilter,
  onOpenFilters
}: HomeHeroScreenProps) {
  const [barIndex, setBarIndex] = useState(0);
  const [webglReady, setWebglReady] = useState(false);

  const heroRef = useRef<HTMLElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wordRef = useRef<HTMLHeadingElement>(null);
  const guidesRef = useRef<SVGSVGElement>(null);
  const linesRef = useRef<SVGPathElement>(null);

  // Strictly REAL uploaded student photos only — when none exist yet, 0 photos draw while pure slhtte liquid ripples the crisp architectural lines!
  const realPhotos = useMemo(() => coverPhotos.slice(0, SLOT_COUNT), [coverPhotos]);
  const photosKey = realPhotos.map((p) => p.avatar).join('|');

  useEffect(() => {
    const hero = heroRef.current;
    const canvas = canvasRef.current;
    if (!hero || !canvas) return;

    const still = window.matchMedia('(prefers-reduced-motion: reduce)');
    const probe = document.createElement('canvas').getContext('2d');

    let levelTopY = -1;
    let levelBaseY = -1;

    const placeLines = () => {
      const word = wordRef.current;
      const guides = guidesRef.current;
      const lines = linesRef.current;
      if (!word || !guides || !probe) return;
      const refGlyph = word.children[1] as HTMLElement | undefined;
      if (!refGlyph) return;
      const box = refGlyph.getBoundingClientRect();
      const size = parseFloat(getComputedStyle(word).fontSize) || 40;
      probe.font = `400 ${size}px "Inter Tight"`;
      const m = probe.measureText('x');
      const asc = m.fontBoundingBoxAscent ?? size * 0.72;
      const desc = m.fontBoundingBoxDescent ?? size * 0.22;
      const xAsc = m.actualBoundingBoxAscent ?? size * 0.52;
      const base = box.top + box.height / 2 + (asc - desc) / 2;
      const hRect = hero.getBoundingClientRect();
      levelTopY = base - xAsc - hRect.top;
      levelBaseY = base - hRect.top;
      if (lines) {
        const g = guides.getBoundingClientRect();
        if (!g.height) return;
        const k = 900 / g.height;
        const y = (v: number) => ((v - g.top) * k).toFixed(1);
        lines.setAttribute('d', `M-2000 ${y(base - xAsc)}H3440M-2000 ${y(base)}H3440`);
      }
    };

    // Exact slhtte physical constants
    const LIFE = 2.6;
    const FADE = 0.33;
    const GROW = 0.9;
    const D0 = 190;
    const D1 = 600;
    const MAX = 160;
    const AMOUNT = 150;

    let gl: WebGL2RenderingContext | null = null;
    let ready = false;
    let disposed = false;
    let activeCount = 0;
    let W = 0;
    let H = 0;
    let scale = 1;
    let spin = 0;
    let raf = 0;
    let ripples: { x: number; y: number; t: number; a: number; s: number }[] = [];
    let sweep = 0;
    const SWEEP_MS = 1300;

    let rip: { p: WebGLProgram; u: (n: string) => WebGLUniformLocation | null } | null = null;
    let scn: { p: WebGLProgram; u: (n: string) => WebGLUniformLocation | null } | null = null;
    let field: WebGLTexture | null = null;
    let fbo: (WebGLFramebuffer & { w?: number; h?: number }) | null = null;
    let inst: WebGLBuffer | null = null;
    let data: Float32Array | null = null;
    let vaoR: WebGLVertexArrayObject | null = null;
    let vaoS: WebGLVertexArrayObject | null = null;
    let fieldType: 'half' | 'byte' = 'byte';

    const smooth = (a: number, b: number, x: number) => {
      const clamped = Math.min(1, Math.max(0, (x - a) / (b - a)));
      return clamped * clamped * (3 - 2 * clamped);
    };

    const compileProgram = (ctx: WebGL2RenderingContext, vs: string, fs: string) => {
      const p = ctx.createProgram();
      if (!p) throw new Error('program');
      for (const [t, s] of [
        [ctx.VERTEX_SHADER, vs],
        [ctx.FRAGMENT_SHADER, fs]
      ] as const) {
        const sh = ctx.createShader(t);
        if (!sh) throw new Error('shader');
        ctx.shaderSource(sh, s);
        ctx.compileShader(sh);
        ctx.attachShader(p, sh);
      }
      ctx.bindAttribLocation(p, 0, 'q');
      ctx.linkProgram(p);
      if (!ctx.getProgramParameter(p, ctx.LINK_STATUS)) {
        throw new Error(ctx.getProgramInfoLog(p) || 'link error');
      }
      const u = (n: string) => ctx.getUniformLocation(p, n);
      return { p, u };
    };

    const computeStageAndBoxes = (elapsedSec: number) => {
      const portrait = H >= W;
      const boxes = new Float32Array(SLOT_COUNT * 4);
      let stageX = 0;
      let stageY = 0;
      let stageW = W;
      let stageH = H;

      if (portrait) {
        const m = Math.max(16, (W / 390) * 18);
        const rowH = Math.max(24, (H / 844) * 23.5);
        const t = Math.max(11, (W / 390) * 12);
        const top = m + 5 * rowH + 6;
        const bottom = m + 5 * rowH + 6.6 * t + 34 * (H / 844) + 10;
        stageX = m;
        stageY = top;
        stageW = Math.max(160, W - 2 * m);
        stageH = Math.max(240, H - top - bottom);

        const gapX = 14;
        const cardW = (stageW - gapX) / 2;
        const cardH = Math.min(cardW * 1.27, stageH * 0.52);
        const gapY = 20;
        const stepY = cardH + gapY;
        const laneSpan = Math.max(stageH + cardH * 1.2, stepY * 3);
        const drift = still.matches ? 0 : elapsedSec;

        for (let i = 0; i < activeCount; i++) {
          const col = i % 2;
          const row = Math.floor(i / 2);
          const baseOffset = row * stepY + (col === 1 ? stepY * 0.48 : 0);
          const speed = col === 0 ? -24 : 21;
          const wrapped = (((baseOffset + drift * speed) % laneSpan) + laneSpan) % laneSpan;
          const y = stageY + wrapped - cardH * 0.55;
          const swayX = still.matches ? 0 : Math.sin(drift * 0.55 + i * 1.3) * 3.5;
          const x =
            activeCount === 1
              ? stageX + (stageW - cardW) / 2 + swayX
              : stageX + (col === 0 ? 0 : cardW + gapX) + swayX;
          boxes[i * 4] = x;
          boxes[i * 4 + 1] = y;
          boxes[i * 4 + 2] = cardW;
          boxes[i * 4 + 3] = cardH;
        }
      } else {
        stageX = 0;
        stageY = H * 0.14;
        stageW = W;
        stageH = H * 0.66;

        const cardH = Math.min(stageH * 0.84, 460);
        const cardW = cardH * 0.785;
        const gapX = Math.max(48, cardW * 0.22);
        const stepX = cardW + gapX;
        const totalSpan = Math.max(W + cardW * 1.2, stepX * Math.max(activeCount, 3));
        const drift = still.matches ? 0 : elapsedSec;
        const speed = -34;

        for (let i = 0; i < activeCount; i++) {
          const wrapped = (((i * stepX + drift * speed) % totalSpan) + totalSpan) % totalSpan;
          const x = wrapped - cardW;
          const bobY = still.matches ? 0 : Math.sin(drift * 0.7 + i * 1.15) * 16;
          const y = stageY + (stageH - cardH) * 0.5 + (i % 2 === 0 ? -12 : 12) + bobY;
          boxes[i * 4] = x;
          boxes[i * 4 + 1] = y;
          boxes[i * 4 + 2] = cardW;
          boxes[i * 4 + 3] = cardH;
        }
      }

      return { stage: [stageX, stageY, stageW, stageH], boxes };
    };

    const setup = (loadedImgs: HTMLImageElement[]) => {
      const ctx = canvas.getContext('webgl2', {
        alpha: false,
        antialias: false,
        powerPreference: 'high-performance'
      });
      if (!ctx) return false;
      gl = ctx;
      activeCount = Math.min(SLOT_COUNT, loadedImgs.length);
      fieldType =
        ctx.getExtension('EXT_color_buffer_float') || ctx.getExtension('EXT_color_buffer_half_float')
          ? 'half'
          : 'byte';

      rip = compileProgram(ctx, VS_RIPPLE, FS_RIPPLE);
      scn = compileProgram(ctx, VS_SCENE, FS_SCENE);

      const quad = ctx.createBuffer();
      ctx.bindBuffer(ctx.ARRAY_BUFFER, quad);
      ctx.bufferData(ctx.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), ctx.STATIC_DRAW);

      vaoS = ctx.createVertexArray();
      ctx.bindVertexArray(vaoS);
      ctx.enableVertexAttribArray(0);
      ctx.vertexAttribPointer(0, 2, ctx.FLOAT, false, 0, 0);

      vaoR = ctx.createVertexArray();
      ctx.bindVertexArray(vaoR);
      ctx.enableVertexAttribArray(0);
      ctx.vertexAttribPointer(0, 2, ctx.FLOAT, false, 0, 0);

      data = new Float32Array(MAX * 5);
      inst = ctx.createBuffer();
      ctx.bindBuffer(ctx.ARRAY_BUFFER, inst);
      ctx.bufferData(ctx.ARRAY_BUFFER, data.byteLength, ctx.DYNAMIC_DRAW);

      const A = ctx.getAttribLocation(rip.p, 'a');
      const S = ctx.getAttribLocation(rip.p, 's');
      ctx.enableVertexAttribArray(A);
      ctx.vertexAttribPointer(A, 4, ctx.FLOAT, false, 20, 0);
      ctx.vertexAttribDivisor(A, 1);
      ctx.enableVertexAttribArray(S);
      ctx.vertexAttribPointer(S, 1, ctx.FLOAT, false, 20, 16);
      ctx.vertexAttribDivisor(S, 1);

      const blank = createEmptyPixelCanvas();
      ctx.useProgram(scn.p);
      const ratios: number[] = [];
      for (let i = 0; i < SLOT_COUNT; i++) {
        const srcEl = loadedImgs[i] || blank;
        ctx.activeTexture(ctx.TEXTURE1 + i);
        ctx.bindTexture(ctx.TEXTURE_2D, ctx.createTexture());
        ctx.texImage2D(ctx.TEXTURE_2D, 0, ctx.RGBA8, ctx.RGBA, ctx.UNSIGNED_BYTE, srcEl);
        ctx.generateMipmap(ctx.TEXTURE_2D);
        ctx.texParameteri(ctx.TEXTURE_2D, ctx.TEXTURE_MIN_FILTER, ctx.LINEAR_MIPMAP_LINEAR);
        ctx.texParameteri(ctx.TEXTURE_2D, ctx.TEXTURE_WRAP_S, ctx.CLAMP_TO_EDGE);
        ctx.texParameteri(ctx.TEXTURE_2D, ctx.TEXTURE_WRAP_T, ctx.CLAMP_TO_EDGE);
        ctx.uniform1i(scn.u(`t${i}`), 1 + i);
        const nw = srcEl instanceof HTMLImageElement ? srcEl.naturalWidth : 3;
        const nh = srcEl instanceof HTMLImageElement ? srcEl.naturalHeight : 4;
        ratios.push((nw || 3) / (nh || 4));
      }
      ctx.uniform1fv(scn.u('ratio'), ratios);
      ctx.uniform1i(scn.u('field'), 0);

      field = ctx.createTexture();
      fbo = ctx.createFramebuffer();
      return true;
    };

    const startTime = performance.now();

    const draw = (now: number) => {
      if (!gl || !rip || !scn || !fbo || !data || !inst || !vaoR || !vaoS) return 0;
      const elapsedSec = (now - startTime) / 1000;
      const { stage, boxes } = computeStageAndBoxes(elapsedSec);

      let n = 0;
      ripples = ripples.filter((r) => now - r.t < LIFE * 1000);
      for (const r of ripples) {
        const t = Math.max(0, now - r.t) / 1000;
        data.set(
          [
            r.x,
            r.y,
            ((D1 - (D1 - D0) * Math.exp(-t / GROW)) / 2) * scale,
            r.a + t * 0.5,
            Math.exp(-t / FADE) * (1 - smooth(LIFE - 0.6, LIFE, t)) * r.s
          ],
          n++ * 5
        );
      }

      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.viewport(0, 0, fbo.w || 1, fbo.h || 1);
      gl.clearColor(0, 0, 0, 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
      if (n) {
        gl.useProgram(rip.p);
        gl.bindVertexArray(vaoR);
        gl.bindBuffer(gl.ARRAY_BUFFER, inst);
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, data.subarray(0, n * 5));
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE);
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n);
        gl.disable(gl.BLEND);
      }

      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.useProgram(scn.p);
      gl.uniform4f(scn.u('stage'), stage[0], stage[1], stage[2], stage[3]);
      gl.uniform4fv(scn.u('box'), boxes);
      gl.bindVertexArray(vaoS);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      return n;
    };

    const resize = () => {
      if (disposed) return;
      const r = hero.getBoundingClientRect();
      W = r.width;
      H = r.height;
      placeLines();

      const portrait = H >= W;
      const guidesEl = guidesRef.current;
      const gRect = guidesEl ? guidesEl.getBoundingClientRect() : null;
      const gCenterX = gRect ? gRect.left - r.left + gRect.width / 2 : W / 2;
      const gCenterY = gRect ? gRect.top - r.top + gRect.height / 2 : H / 2;
      const gScale = gRect && gRect.width > 0 ? gRect.width / 1440 : portrait ? W / 880 : Math.min(W / 1440, H / 900);
      scale = Math.min(1.8, Math.max(0.45, Math.min(W, H) / 500));

      if (!ready || !gl || !scn || !rip || !field || !fbo) return;
      const d = Math.min(window.devicePixelRatio || 1, 2, 3000 / Math.max(1, W));
      canvas.width = Math.max(1, Math.round(W * d));
      canvas.height = Math.max(1, Math.round(H * d));

      const fw = Math.max(1, Math.ceil(W / 2));
      const fh = Math.max(1, Math.ceil(H / 2));
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, field);
      if (fieldType === 'half') {
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, fw, fh, 0, gl.RGBA, gl.HALF_FLOAT, null);
      } else {
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, fw, fh, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      }
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, field, 0);
      fbo.w = fw;
      fbo.h = fh;

      gl.useProgram(scn.p);
      gl.uniform2f(scn.u('size'), W, H);
      gl.uniform2f(scn.u('guideCenter'), gCenterX, gCenterY);
      gl.uniform1f(scn.u('guideScale'), gScale);
      gl.uniform2f(scn.u('levelY'), levelTopY, levelBaseY);
      gl.uniform1f(scn.u('amount'), AMOUNT * scale);

      gl.useProgram(rip.p);
      gl.uniform2f(rip.u('size'), W, H);

      draw(performance.now());
    };

    let px = -99;
    let py = -99;
    let lastSpawn = -99;

    const spawn = (x: number, y: number, now: number) => {
      if (!ready || still.matches) return;
      if (Math.hypot(x - px, y - py) <= 1 || now - lastSpawn < 15) return;
      px = x;
      py = y;
      lastSpawn = now;
      spin += 2.4;
      if (ripples.length >= MAX) ripples.shift();
      ripples.push({ x, y, t: now, a: spin, s: 0.5 });
      if (!raf) raf = requestAnimationFrame(tick);
    };

    const tick = (now: number) => {
      raf = 0;
      if (disposed || !ready) return;

      if (sweep) {
        const k = (now - sweep) / SWEEP_MS;
        if (k >= 1) sweep = 0;
        else if (k >= 0) {
          const sx = W * (0.14 + 0.72 * k);
          const sy = H * (0.28 + 0.42 * k + 0.08 * Math.sin(k * 6.28));
          spawn(sx, sy, now);
        }
      }

      const n = draw(now);
      // Keep ticking at 60fps while photos drift OR while any ripples/opening sweep are active
      if ((activeCount > 0 || n > 0 || sweep > 0) && !still.matches && !raf) {
        raf = requestAnimationFrame(tick);
      }
    };

    const at = (cx: number, cy: number) => {
      const r = hero.getBoundingClientRect();
      spawn(cx - r.left, cy - r.top, performance.now());
    };

    const onPointerMove = (e: PointerEvent) => {
      if (e.pointerType !== 'touch') at(e.clientX, e.clientY);
    };
    const onTouch = (e: TouchEvent) => {
      if (e.touches[0]) at(e.touches[0].clientX, e.touches[0].clientY);
    };
    const onContextLost = () => {
      ready = false;
      setWebglReady(false);
      canvas.classList.remove('on');
    };

    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('touchstart', onTouch, { passive: true });
    window.addEventListener('touchmove', onTouch, { passive: true });
    window.addEventListener('resize', resize);
    canvas.addEventListener('webglcontextlost', onContextLost);

    Promise.all([
      document.fonts.load('400 40px "Inter Tight"'),
      document.fonts.load('italic 400 40px "Inter Tight"'),
      document.fonts.load('400 40px "Archivo"'),
      document.fonts.load('400 40px "Playfair Display"'),
      Promise.all(realPhotos.map((p) => loadImage(p.avatar)))
    ])
      .then(([, , , , imgs]) => {
        if (disposed) return;
        const validImgs = imgs.filter(Boolean) as HTMLImageElement[];
        try {
          ready = setup(validImgs);
        } catch {
          ready = false;
        }
        resize();
        if (ready) {
          setWebglReady(true);
          canvas.classList.add('on');
          if (!still.matches) {
            sweep = performance.now() + 700;
            raf = requestAnimationFrame(tick);
          }
        }
      })
      .catch(() => {
        resize();
      });

    return () => {
      disposed = true;
      if (raf) cancelAnimationFrame(raf);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('touchstart', onTouch);
      window.removeEventListener('touchmove', onTouch);
      window.removeEventListener('resize', resize);
      canvas.removeEventListener('webglcontextlost', onContextLost);
      canvas.classList.remove('on');
    };
  }, [photosKey, realPhotos]);

  const goOrAuth = (targetTab: TabView) => {
    if (!authenticated) {
      onEnterAuth();
      return;
    }
    onNavigate(targetTab);
  };

  const navMenuItems: { label: string; action: () => void }[] = authenticated
    ? [
        { label: `Khám phá · ${String(discoverCount).padStart(2, '0')}`, action: () => onNavigate('discover') },
        { label: `Thích bạn · ${String(likesCount).padStart(2, '0')}`, action: () => onNavigate('likes') },
        { label: `Kèo ĐHĐN · ${String(hangoutsCount).padStart(2, '0')}`, action: () => onNavigate('hangouts') },
        { label: `Tin nhắn · ${String(unreadCount).padStart(2, '0')}`, action: () => onNavigate('messages') },
        { label: 'Hồ sơ SV', action: () => onNavigate('profile') }
      ]
    : [
        { label: 'Đăng nhập SV ĐHĐN', action: onEnterAuth },
        { label: 'Khám phá 8 trường', action: onEnterAuth },
        { label: 'Ghép đôi & Hẹn hò', action: onEnterAuth },
        { label: 'Kèo ĐHĐN cuối tuần', action: onEnterAuth },
        { label: 'Hồ sơ sinh viên', action: onEnterAuth }
      ];

  return (
    <main className="sl-hero" ref={heroRef}>
      {/* CSS fallback when WebGL2 is unavailable and real user photos exist */}
      {!webglReady && realPhotos.length > 0 && (
        <div className="sl-drift-fallback" aria-hidden="true">
          {realPhotos.slice(0, 3).map((p) => (
            <div key={p.id} className="sl-drift-tile" onClick={() => goOrAuth('discover')}>
              <img src={p.avatar} alt={`Sinh viên ${p.schoolCode}`} />
            </div>
          ))}
        </div>
      )}

      {/* Exact slhtte WebGL2 Liquid Displacement Layer (pure #000 black + crisp warped rings + drifting real user photos) */}
      <canvas
        ref={canvasRef}
        className="sl-liquid"
        aria-hidden="true"
        onClick={() => goOrAuth('discover')}
      />

      {/* Monumental Editorial Typography Wordmark */}
      <h1 className="sl-word" ref={wordRef} aria-label="udnmatch">
        <span className="i">u</span>
        <span>d</span>
        <span className="s">n</span>
        <span>m</span>
        <span className="i">a</span>
        <span>t</span>
        <span className="s">c</span>
        <span>h</span>
      </h1>

      {/* SVG guides: layout reference + fallback only when WebGL2 is unavailable */}
      <svg className="sl-guides" ref={guidesRef} viewBox="0 0 1440 900" aria-hidden="true">
        {!webglReady && (
          <>
            <circle className="inner" cx="720" cy="450" r="507" />
            <circle className="outer" cx="720" cy="450" r="680" />
            <path className="axes" d="M720 -2000V2900M-1280 -1550L2720 2450M2720 -1550L-1280 2450" />
            <path className="levels" ref={linesRef} d="" />
          </>
        )}
      </svg>

      {/* Top-Left Functional Navigation */}
      <nav className="sl-ui sl-nav" aria-label="Lọc nhanh">
        <button
          type="button"
          onClick={() => {
            if (!authenticated) return onEnterAuth();
            onQuickFilter({ intent: 'all', school: 'ALL' });
            onNavigate('discover');
          }}
        >
          Tất cả ĐHĐN
        </button>
        <button
          type="button"
          onClick={() => {
            if (!authenticated) return onEnterAuth();
            onQuickFilter({ intent: 'love' });
            onNavigate('discover');
          }}
        >
          Hẹn hò
        </button>
        <button
          type="button"
          onClick={() => {
            if (!authenticated) return onEnterAuth();
            onQuickFilter({ intent: 'friends' });
            onNavigate('discover');
          }}
        >
          Tìm bạn
        </button>
        <button
          type="button"
          onClick={() => (authenticated ? onOpenFilters() : onEnterAuth())}
        >
          Bộ lọc <br />
          trường
        </button>
        <button
          type="button"
          onClick={() => goOrAuth('profile')}
        >
          Hồ sơ SV
        </button>
      </nav>

      {/* Center / Top-Right Tagline */}
      <p className="sl-ui sl-tagline">
        <span>Hẹn hò & kết bạn</span>
        <span>Sinh viên ĐH Đà Nẵng</span>
      </p>

      {/* Top-Right Quick Member School Shortcuts */}
      <nav className="sl-ui sl-langs" aria-label="Trường thành viên">
        <button
          type="button"
          onClick={() => {
            if (!authenticated) return onEnterAuth();
            onQuickFilter({ school: 'DUT' });
            onNavigate('discover');
          }}
        >
          Bách khoa
        </button>
        <button
          type="button"
          onClick={() => {
            if (!authenticated) return onEnterAuth();
            onQuickFilter({ school: 'DUE' });
            onNavigate('discover');
          }}
        >
          Kinh tế
        </button>
        <button
          type="button"
          onClick={() => {
            if (!authenticated) return onEnterAuth();
            onQuickFilter({ school: 'VKU' });
            onNavigate('discover');
          }}
        >
          Việt - Hàn
        </button>
      </nav>

      {/* Signature Sliding Inverted White-Bar App Menu */}
      <nav
        className="sl-links"
        aria-label="Chức năng chính"
        onPointerLeave={() => setBarIndex(0)}
      >
        {navMenuItems.map((item, idx) => (
          <button
            key={item.label}
            type="button"
            onPointerEnter={() => setBarIndex(idx)}
            onFocus={() => setBarIndex(idx)}
            onClick={item.action}
          >
            <span>{item.label}</span>
            <DiagArrowIcon />
          </button>
        ))}
        <span
          className="sl-bar"
          style={
            {
              '--row': barIndex,
              '--col': barIndex % 2,
              '--line': barIndex >> 1
            } as React.CSSProperties
          }
          aria-hidden="true"
        />
      </nav>

      {/* Expanded Archivo Primary CTA */}
      <div className="sl-contact">
        <button
          type="button"
          className="sl-cta"
          onClick={() => (authenticated ? onNavigate('discover') : onEnterAuth())}
        >
          {authenticated ? 'Bắt đầu ghép đôi' : 'Đăng nhập SV ĐHĐN'}
        </button>
        <p className="sl-online-line">
          <span className="sl-online-dot" aria-hidden="true" />
          {realPhotos.length > 0
            ? `${activeNow} SV online · ${realPhotos.length} ảnh SV đang trôi`
            : `${activeNow} SV ĐHĐN online`}
        </p>
      </div>

      {/* Architectural Corner Footers */}
      <p className="sl-ui sl-foot l">
        {userEmail ? `✓ ${userEmail}` : '8 Trường ĐH Đà Nẵng'}
      </p>
      {authenticated && onLogout ? (
        <button type="button" className="sl-ui sl-foot r sl-foot-btn" onClick={onLogout}>
          Đăng xuất ↗
        </button>
      ) : (
        <p className="sl-ui sl-foot r">udnmatch © 2026</p>
      )}
    </main>
  );
}
