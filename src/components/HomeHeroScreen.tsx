import { useEffect, useMemo, useRef, useState } from 'react';
import { DiagArrowIcon } from '../lib/icons';
import type { FilterIntent, StudentProfile, TabView } from '../lib/types';

interface HomeHeroScreenProps {
  profiles: StudentProfile[];
  likesCount: number;
  hangoutsCount: number;
  unreadCount: number;
  activeNow: number;
  userEmail?: string;
  onLogout?: () => void;
  onNavigate: (tab: TabView) => void;
  onQuickFilter: (partial: { intent?: FilterIntent; school?: string }) => void;
  onOpenFilters: () => void;
  onOpenProfile: (profile: StudentProfile) => void;
}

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

const FS_SCENE = `#version 300 es
precision highp float; in vec2 uv; out vec4 o;
uniform sampler2D field, t0, t1, t2;
uniform vec2 size;
uniform vec4 box[3];
uniform float ratio[3];
uniform float amount;
vec3 photo(sampler2D t, vec4 b, float img, vec2 p, vec2 dx, vec2 dy){
  vec2 l = (p - b.xy) / b.zw;
  vec2 d = min(l, 1.0 - l) * b.zw;
  vec2 e = vec2(length(vec2(dx.x, dy.x)), length(vec2(dx.y, dy.y)));
  vec2 c = clamp(d / max(e, 1e-4) + 0.5, 0.0, 1.0);
  float view = b.z / b.w;
  vec2 f = view > img ? vec2(1.0, img / view) : vec2(view / img, 1.0);
  // Shift focus slightly toward upper-center so portraits frame faces cleanly in full natural color
  vec2 centered = (l - vec2(0.5, 0.38)) * f + vec2(0.5, 0.38);
  vec3 g = textureGrad(t, centered, dx / b.zw * f, dy / b.zw * f).rgb;
  return g * c.x * c.y;
}
void main(){
  float v = texture(field, vec2(uv.x, 1.0 - uv.y)).r;
  float a = v * 6.2831853;
  vec2 p = uv * size + vec2(sin(a), cos(a)) * v * amount;
  vec2 dx = dFdx(p), dy = dFdy(p);
  vec3 col = photo(t0, box[0], ratio[0], p, dx, dy)
           + photo(t1, box[1], ratio[1], p, dx, dy)
           + photo(t2, box[2], ratio[2], p, dx, dy);
  o = vec4(col, 1.0);
}`;

const FALLBACK_AVATARS = [
  '/assets/avatars/minhthu.jpg',
  '/assets/avatars/giabao.jpg',
  '/assets/avatars/khanhlinh.jpg'
];

export function HomeHeroScreen({
  profiles,
  likesCount,
  hangoutsCount,
  unreadCount,
  activeNow,
  userEmail,
  onLogout,
  onNavigate,
  onQuickFilter,
  onOpenFilters,
  onOpenProfile
}: HomeHeroScreenProps) {
  const [batchOffset, setBatchOffset] = useState(0);
  const [barIndex, setBarIndex] = useState(0);

  const heroRef = useRef<HTMLElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wordRef = useRef<HTMLHeadingElement>(null);
  const guidesRef = useRef<SVGSVGElement>(null);
  const linesRef = useRef<SVGPathElement>(null);
  const photoRefs = useRef<(HTMLDivElement | null)[]>([null, null, null]);
  const imgRefs = useRef<(HTMLImageElement | null)[]>([null, null, null]);
  const sweepTriggerRef = useRef<(() => void) | null>(null);

  // Pick 3 live student portraits for the slhtte triptych (zigzag on phone, row on desktop)
  const triptych = useMemo(() => {
    const list: (StudentProfile | null)[] = [];
    for (let i = 0; i < 3; i++) {
      if (profiles.length > 0) {
        list.push(profiles[(batchOffset + i) % profiles.length]);
      } else {
        list.push(null);
      }
    }
    return list;
  }, [profiles, batchOffset]);

  const avatarKey = triptych.map((p, i) => p?.avatar || FALLBACK_AVATARS[i]).join('|');

  // WebGL2 liquid ripple stage + architectural SVG x-height/baseline guides
  useEffect(() => {
    const hero = heroRef.current;
    const canvas = canvasRef.current;
    if (!hero || !canvas) return;

    const still = window.matchMedia('(prefers-reduced-motion: reduce)');
    const probe = document.createElement('canvas').getContext('2d');

    const placeLines = () => {
      const word = wordRef.current;
      const guides = guidesRef.current;
      const lines = linesRef.current;
      if (!word || !guides || !lines || !probe) return;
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
      const g = guides.getBoundingClientRect();
      if (!g.height) return;
      const k = 900 / g.height;
      const y = (v: number) => ((v - g.top) * k).toFixed(1);
      lines.setAttribute('d', `M-2000 ${y(base - xAsc)}H3440M-2000 ${y(base)}H3440`);
    };

    const LIFE = 2.6;
    const FADE = 0.33;
    const GROW = 0.9;
    const D0 = 190;
    const D1 = 600;
    const MAX = 160;
    const AMOUNT = 140;

    let gl: WebGL2RenderingContext | null = null;
    let ready = false;
    let disposed = false;
    let drawn = '';
    let zigzag = false;
    let ripples: { x: number; y: number; t: number; a: number; s: number }[] = [];
    let raf = 0;
    let scale = 1;
    let W = 0;
    let H = 0;
    let centres: [number, number][] = [];
    let tall = 0;
    let spin = 0;
    let sweep = 0;
    const SWEEP = 1250;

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

    const setup = (imgs: HTMLImageElement[]) => {
      const ctx = canvas.getContext('webgl2', {
        alpha: false,
        antialias: false,
        powerPreference: 'high-performance'
      });
      if (!ctx) return false;
      gl = ctx;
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

      ctx.useProgram(scn.p);
      imgs.forEach((im, i) => {
        ctx.activeTexture(ctx.TEXTURE1 + i);
        ctx.bindTexture(ctx.TEXTURE_2D, ctx.createTexture());
        ctx.texImage2D(ctx.TEXTURE_2D, 0, ctx.RGBA8, ctx.RGBA, ctx.UNSIGNED_BYTE, im);
        ctx.generateMipmap(ctx.TEXTURE_2D);
        ctx.texParameteri(ctx.TEXTURE_2D, ctx.TEXTURE_MIN_FILTER, ctx.LINEAR_MIPMAP_LINEAR);
        ctx.texParameteri(ctx.TEXTURE_2D, ctx.TEXTURE_WRAP_S, ctx.CLAMP_TO_EDGE);
        ctx.texParameteri(ctx.TEXTURE_2D, ctx.TEXTURE_WRAP_T, ctx.CLAMP_TO_EDGE);
        ctx.uniform1i(scn!.u(`t${i}`), 1 + i);
      });
      ctx.uniform1fv(
        scn.u('ratio'),
        imgs.map((im) => (im.naturalWidth || 3) / (im.naturalHeight || 4))
      );
      ctx.uniform1i(scn.u('field'), 0);

      field = ctx.createTexture();
      fbo = ctx.createFramebuffer();
      return true;
    };

    const draw = (now: number) => {
      if (!gl || !rip || !scn || !fbo || !data || !inst || !vaoR || !vaoS) return 0;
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
      gl.bindVertexArray(vaoS);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      return n;
    };

    const resize = () => {
      if (disposed) return;
      const r = hero.getBoundingClientRect();
      const key = [Math.round(r.width), Math.round(r.height), window.devicePixelRatio, ready].join();
      if (key === drawn) return;
      drawn = key;
      W = r.width;
      H = r.height;
      placeLines();

      const els = photoRefs.current.filter(Boolean) as HTMLDivElement[];
      if (els.length < 3) return;

      const at = els.map((p): [number, number] => {
        const b = p.getBoundingClientRect();
        return [b.left - r.left + b.width / 2, b.top - r.top + b.height / 2];
      });
      centres = at;
      zigzag = Math.abs(at[0][1] - at[1][1]) > 20;
      tall = els[1].offsetHeight || 220;
      scale = Math.min(1.8, Math.max(0.45, tall / 500));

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

      const boxes = els.flatMap((p) => {
        const b = p.getBoundingClientRect();
        return [b.left - r.left, b.top - r.top, b.width, b.height];
      });
      gl.useProgram(scn.p);
      gl.uniform4fv(scn.u('box'), boxes);
      gl.uniform2f(scn.u('size'), W, H);
      gl.uniform1f(scn.u('amount'), AMOUNT * scale);

      gl.useProgram(rip.p);
      gl.uniform2f(rip.u('size'), W, H);

      draw(performance.now());
    };

    let px = -99;
    let py = -99;
    let last = -99;

    const path = (k: number): [number, number] => {
      if (centres.length < 3) return [W / 2, H / 2];
      const [a, b, c] = centres;
      const t = -0.2 + 1.4 * k;
      const u = 2 * (t - 0.5) * (t - 1);
      const v = -4 * t * (t - 1);
      const w = 2 * t * (t - 0.5);
      return [a[0] * u + b[0] * v + c[0] * w, a[1] * u + b[1] * v + c[1] * w];
    };

    const tick = (now: number) => {
      raf = 0;
      if (disposed) return;
      if (sweep) {
        const k = (now - sweep) / SWEEP;
        if (k >= 1) sweep = 0;
        else if (k >= 0) {
          const p = path(k);
          spawn(p[0], p[1] + (zigzag ? 0 : tall * 0.22 * Math.sin(k * 6.8)), now);
        }
      }
      if (!ready) return;
      const n = draw(now);
      if ((n || sweep) && !raf) raf = requestAnimationFrame(tick);
    };

    const spawn = (x: number, y: number, now: number) => {
      if (!ready || still.matches) return;
      if (Math.hypot(x - px, y - py) <= 1 || now - last < 15) return;
      px = x;
      py = y;
      last = now;
      spin += 2.4;
      if (ripples.length >= MAX) ripples.shift();
      ripples.push({ x, y, t: now, a: spin, s: 0.5 });
      if (!raf) raf = requestAnimationFrame(tick);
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
      canvas.classList.remove('on');
    };

    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('touchstart', onTouch, { passive: true });
    window.addEventListener('touchmove', onTouch, { passive: true });
    window.addEventListener('resize', resize);
    canvas.addEventListener('webglcontextlost', onContextLost);

    sweepTriggerRef.current = () => {
      if (ready && !still.matches) {
        sweep = performance.now() + 80;
        if (!raf) raf = requestAnimationFrame(tick);
      }
    };

    const imgs = imgRefs.current.filter(Boolean) as HTMLImageElement[];
    Promise.all([
      document.fonts.load('400 40px "Inter Tight"'),
      document.fonts.load('italic 400 40px "Inter Tight"'),
      document.fonts.load('400 40px "Archivo"'),
      document.fonts.load('400 40px "Playfair Display"'),
      ...imgs.map((im) => (im.complete ? Promise.resolve() : im.decode().catch(() => {})))
    ])
      .catch(() => {})
      .then(() => {
        if (disposed) return;
        try {
          if (imgs.length === 3 && imgs.every((im) => im.naturalWidth > 0)) {
            ready = setup(imgs);
          }
        } catch {
          ready = false;
        }
        resize();
        if (ready) {
          canvas.classList.add('on');
          if (!still.matches) {
            sweep = performance.now() + 450;
            raf = requestAnimationFrame(tick);
          }
        }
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
  }, [avatarKey]);

  const handlePhotoTap = (profile: StudentProfile | null) => {
    if (profile) onOpenProfile(profile);
    else onNavigate('discover');
  };

  const navMenuItems: { label: string; tab: TabView }[] = [
    { label: `Khám phá · ${String(profiles.length).padStart(2, '0')}`, tab: 'discover' },
    { label: `Thích bạn · ${String(likesCount).padStart(2, '0')}`, tab: 'likes' },
    { label: `Kèo ĐHĐN · ${String(hangoutsCount).padStart(2, '0')}`, tab: 'hangouts' },
    { label: `Tin nhắn · ${String(unreadCount).padStart(2, '0')}`, tab: 'messages' },
    { label: 'Hồ sơ SV', tab: 'profile' }
  ];

  return (
    <main className="sl-hero" ref={heroRef}>
      {/* 3 Monochrome ĐHĐN Student Portraits (Zigzag on Phone, Row on Desktop) */}
      <div className="sl-photos">
        {triptych.map((profile, idx) => {
          const src = profile?.avatar || FALLBACK_AVATARS[idx];
          const alt = profile ? `${profile.name} — ${profile.schoolName}` : 'Sinh viên ĐH Đà Nẵng';
          return (
            <div
              key={`${idx}-${src}`}
              className="sl-photo"
              ref={(el) => {
                photoRefs.current[idx] = el;
              }}
              role="button"
              tabIndex={0}
              aria-label={profile ? `Xem hồ sơ ${profile.name} (${profile.schoolCode})` : 'Khám phá'}
              onClick={() => handlePhotoTap(profile)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  handlePhotoTap(profile);
                }
              }}
            >
              <img
                ref={(el) => {
                  imgRefs.current[idx] = el;
                }}
                crossOrigin="anonymous"
                src={src}
                alt={alt}
              />
              {profile && (
                <span className="sl-photo-tag">
                  {String(idx + 1).padStart(2, '0')} · {profile.name} ({profile.schoolCode})
                </span>
              )}
            </div>
          );
        })}
      </div>

      {/* Real-Time WebGL2 Interactive Liquid Displacement Layer */}
      <canvas ref={canvasRef} className="sl-liquid" aria-hidden="true" />

      {/* Monumental Inverted Typography Wordmark (mix-blend-mode: difference) */}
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

      {/* Concentric Dashed Architectural Guides */}
      <svg className="sl-guides" ref={guidesRef} viewBox="0 0 1440 900" aria-hidden="true">
        <circle className="inner" cx="720" cy="450" r="507" />
        <circle className="outer" cx="720" cy="450" r="680" />
        <path className="axes" d="M720 -2000V2900M-1280 -1550L2720 2450M2720 -1550L-1280 2450" />
        <path className="levels" ref={linesRef} d="" />
      </svg>

      {/* Top-Left Functional Navigation */}
      <nav className="sl-ui sl-nav" aria-label="Lọc nhanh">
        <button
          type="button"
          onClick={() => {
            onQuickFilter({ intent: 'all', school: 'ALL' });
            onNavigate('discover');
          }}
        >
          Tất cả ĐHĐN
        </button>
        <button
          type="button"
          onClick={() => {
            onQuickFilter({ intent: 'love' });
            onNavigate('discover');
          }}
        >
          Hẹn hò
        </button>
        <button
          type="button"
          onClick={() => {
            onQuickFilter({ intent: 'friends' });
            onNavigate('discover');
          }}
        >
          Tìm bạn
        </button>
        <button type="button" onClick={onOpenFilters}>
          Bộ lọc <br />
          trường
        </button>
        <button
          type="button"
          onClick={() => {
            setBatchOffset((prev) => (profiles.length > 0 ? (prev + 3) % profiles.length : 0));
            window.setTimeout(() => sweepTriggerRef.current?.(), 120);
          }}
        >
          Đổi 3 ảnh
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
            onQuickFilter({ school: 'DUT' });
            onNavigate('discover');
          }}
        >
          Bách khoa
        </button>
        <button
          type="button"
          onClick={() => {
            onQuickFilter({ school: 'DUE' });
            onNavigate('discover');
          }}
        >
          Kinh tế
        </button>
        <button
          type="button"
          onClick={() => {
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
            key={item.tab}
            type="button"
            onPointerEnter={() => setBarIndex(idx)}
            onFocus={() => setBarIndex(idx)}
            onClick={() => onNavigate(item.tab)}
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
        <button type="button" className="sl-cta" onClick={() => onNavigate('discover')}>
          Bắt đầu ghép đôi
        </button>
        <p className="sl-online-line">
          <span className="sl-online-dot" aria-hidden="true" />
          {activeNow} SV ĐHĐN đang online · chạm ảnh để xem
        </p>
      </div>

      {/* Architectural Corner Footers */}
      <p className="sl-ui sl-foot l">
        {userEmail ? `✓ ${userEmail}` : '8 Trường ĐH Đà Nẵng'}
      </p>
      {onLogout ? (
        <button type="button" className="sl-ui sl-foot r sl-foot-btn" onClick={onLogout}>
          Đăng xuất ↗
        </button>
      ) : (
        <p className="sl-ui sl-foot r">udnmatch © 2026</p>
      )}
    </main>
  );
}
