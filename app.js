(() => {
'use strict';

/* ---------- Sozlamalar: tezlik va kuchni shu yerdan o'zgartiring (soniyada) ---------- */
const CFG = {
  intro: 4.2,                 // boshlang'ich yig'ilish
  hold: 0.9,                  // rasm to'liq turadigan vaqt
  zoom: 8.6,                  // yaqinlashish davomiyligi
  bursts: [[5.4, .5], [6.6, .75], [7.8, 1]],   // [yaqinlashish boshidan vaqti, kuchi]
  change: 2.9,                // keyingi rasmga o'tish
  volume: .6,                 // musiqa balandligi, 0 dan 1 gacha
};

const PHOTOS = window.PHOTOS || [];
const $ = id => document.getElementById(id);
const canvas = $('c');
const fail = t => { $('msg').textContent = t; $('msg').style.display = 'grid'; };
const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, powerPreference: 'high-performance' });
if (!gl) return fail("Bu brauzer WebGL2'ni qo'llamaydi. Chrome, Edge yoki Safari'ning yangi versiyasida oching.");
if (!PHOTOS.length) return fail("photos.js topilmadi yoki bo'sh.");

const small = Math.min(screen.width, screen.height) < 600;
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const MAX = small ? 70000 : 115000;      // raqamlar soni
const CELLS = small ? 56 : 66;           // ikki ko'z orasidagi raqamlar soni

/* ---------- Shaderlar ---------- */
const VS = `#version 300 es
precision highp float;
layout(location=0) in vec3 aP; layout(location=1) in vec3 aC;
layout(location=2) in vec3 bP; layout(location=3) in vec3 bC;
layout(location=4) in vec4 rnd;
uniform vec3 camA, camB; uniform vec2 res; uniform vec4 mouse;
uniform float T, time, cloud, pulse, ring, amp;
out vec3 vC; flat out float vD; flat out float vK;
const float PI = 3.14159265;
vec2 flow(vec2 p, float t){
  return vec2(sin(p.y*2.1+t)+.6*sin(p.y*4.7-t*1.3+p.x*1.7), cos(p.x*2.3-t*.9)+.6*cos(p.x*5.1+t*1.1+p.y*1.3));
}
void main(){
  float m = min(res.x, res.y);
  vec2 a = (aP.xy-camA.xy)*camA.z, b = (bP.xy-camB.xy)*camB.z;
  float sa = aP.z*camA.z, sb = bP.z*camB.z;
  if (cloud > .5) {
    float an = time*(.25+.5*rnd.y);
    a = mat2(cos(an),sin(an),-sin(an),cos(an))*(aP.xy*m) + flow(aP.xy*2.+rnd.xy, time*1.4)*m*.07;
    sa = m*(.003+.0055*rnd.w*rnd.w);
  }
  // to'lqin: o'ngdan chapga, har raqamda ozgina tasodif bilan
  float sweep = clamp(.5-.5*b.x/(.5*m), 0., 1.);
  float delay = cloud > .5 ? .3*sweep+.18*rnd.x : .16*sweep+.2*rnd.x;
  float span = cloud > .5 ? .48 : .36;
  float lt = clamp((T-delay)/(1.-span), 0., 1.);
  float e = lt*lt*lt*(lt*(lt*6.-15.)+10.);
  float env = T > 0. ? sin(PI*lt) : 0.;
  vec2 p = mix(a, b, e);
  if (env > 0.) {
    vec2 q = p/m;
    vec2 dir = normalize(a+vec2(.001)+(rnd.zw-.5)*m*.5);
    float kick = cloud > .5 ? .06 : .42;
    p += dir*m*env*env*kick*(.25+rnd.y)*amp;
    p += flow(q*1.6+rnd.xy*.35, time*1.6+lt*3.)*m*env*.09*amp;
    float sw = env*(rnd.w*.9+.25)*amp*(cloud > .5 ? .35 : .8);
    p = mat2(cos(sw),sin(sw),-sin(sw),cos(sw))*p;
  }
  float s = mix(sa, sb, e)*(1.-(cloud > .5 ? .1 : .42)*env);
  vec3 c = mix(aC, bC, smoothstep(.25,.85,lt));
  float glow = env*.55;
  // burst: ko'zlardan tarqaladigan zarba to'lqini
  if (pulse > .001) {
    float r = length(p);
    float w = exp(-pow((r-ring*m)/(m*.16), 2.));
    vec2 d = p/max(r,1.);
    p += d*m*pulse*amp*(.006+.045*w)*(.2+1.3*rnd.y);
    p += (rnd.zw-.5)*m*pulse*amp*.016;
    glow += pulse*(.35+1.3*w)*(calm_);
  }
  // sichqoncha yoki barmoq
  vec2 dm = p-mouse.xy; float R = m*.13;
  float k = mouse.z*exp(-dot(dm,dm)/(R*R));
  p += normalize(dm+vec2(.01))*k*R*(.35+.9*rnd.y);
  glow += k*.5;
  p += (rnd.xy-.5)*s*.12;
  // mayda raqamlar orasidagi bo'shliq xiralashtiradi, shuni yorug'lik bilan qoplaymiz
  float near = smoothstep(2., 9., s), gain = 1.45;
  vK = mix(mix(3.4, 1.05, near), 1.15, max(env, cloud*(1.-e)));
  gain = mix(gain, (cloud > .5 ? 1.7 : 1.9)*(.22+.95*rnd.x*rnd.x), env);
  vC = c*gain*(1.+glow)+vec3(.05,.045,.04)*glow;
  vC = vC/(1.+max(max(vC.r,max(vC.g,vC.b))-.8,0.)*.7);
  float rate = .35+env*14.+pulse*8.;
  vD = mod(floor(rnd.z*10.)+floor(time*rate*.5+rnd.w*17.)*3., 10.);
  gl_Position = vec4(p.x/(res.x*.5), -p.y/(res.y*.5), 0, 1);
  gl_PointSize = s < .001 ? 0. : clamp(s*mix(1.45, 1.2, near), 2., 64.);
  if (s < .001) gl_Position = vec4(3.,3.,0.,1.);
}`.replace('(calm_)', calm ? '.25' : '1.');
const FS = `#version 300 es
precision highp float;
in vec3 vC; flat in float vD; flat in float vK; uniform sampler2D atlas; out vec4 o;
void main(){
  float a = texture(atlas, vec2((gl_PointCoord.x+floor(vD+.5))/10., gl_PointCoord.y)).r;
  o = vec4(vC*min(1., a*vK), 1.);
}`;
const QUAD = `#version 300 es
void main(){ vec2 p = vec2((gl_VertexID<<1)&2, gl_VertexID&2); gl_Position = vec4(p*2.-1.,0,1); }`;
const FADE = `#version 300 es
precision highp float; uniform sampler2D src; uniform float keep; out vec4 o;
void main(){ o = vec4(max(texelFetch(src, ivec2(gl_FragCoord.xy), 0).rgb*keep-.006, 0.), 1.); }`;
const COMP = `#version 300 es
precision highp float; uniform sampler2D src; uniform vec2 res; uniform float bloom; out vec4 o;
vec3 soft(vec2 u, float l){ vec2 d = exp2(l)*.5/res;
  return .25*(textureLod(src,u+d,l).rgb+textureLod(src,u-d,l).rgb+textureLod(src,u+vec2(d.x,-d.y),l).rgb+textureLod(src,u+vec2(-d.x,d.y),l).rgb); }
void main(){ vec2 u = gl_FragCoord.xy/res;
  vec3 c = texelFetch(src, ivec2(gl_FragCoord.xy), 0).rgb;
  c += bloom*(soft(u,2.)*.5+soft(u,3.5)*.3+soft(u,5.)*.2);
  o = vec4(c/(1.+max(max(c.r,max(c.g,c.b))-.8,0.)*.6), 1.); }`;

function program(vs, fs) {
  const p = gl.createProgram();
  for (const [t, s] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
    const sh = gl.createShader(t); gl.shaderSource(sh, s); gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh));
    gl.attachShader(p, sh);
  }
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
  const u = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
  for (let i = 0; i < n; i++) { const a = gl.getActiveUniform(p, i); u[a.name] = gl.getUniformLocation(p, a.name); }
  return { p, u };
}
const P = program(VS, FS), F = program(QUAD, FADE), C = program(QUAD, COMP);

/* ---------- 0–9 raqamlar atlasi ---------- */
const atlas = gl.createTexture();
{
  const S = 64, c = document.createElement('canvas'); c.width = S * 10; c.height = S;
  const x = c.getContext('2d');
  x.fillStyle = '#000'; x.fillRect(0, 0, c.width, S);
  x.fillStyle = '#fff'; x.textAlign = 'center'; x.textBaseline = 'middle';
  x.font = `800 ${S * 0.98}px Consolas, Menlo, "Roboto Mono", monospace`;
  for (let i = 0; i < 10; i++) x.fillText(i, S * (i + .5), S * .54);
  gl.bindTexture(gl.TEXTURE_2D, atlas);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, c);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
}

/* ---------- Rasmni raqamlarga aylantirish ---------- */
function digitize(ph, img) {
  const w = ph.w, h = ph.h, cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  const x = cv.getContext('2d', { willReadFrequently: true }); x.drawImage(img, 0, 0, w, h);
  const px = x.getImageData(0, 0, w, h).data;
  const [[ax, ay], [bx, by]] = ph.eyes, fx = (ax + bx) / 2, fy = (ay + by) / 2, D = Math.hypot(bx - ax, by - ay);
  const R = 2.3 * D, far = Math.hypot(Math.max(fx, w - fx), Math.max(fy, h - fy));
  // yuz atrofida raqamlar mayda va zich, chetlarda yirikroq: r -> r*(1+k*q/(1+q)), q=(r/R)^2
  const scan = (cell, k, out) => {
    const CX = cell * .74, nx = Math.ceil(far / CX), ny = Math.ceil(far / cell); let n = 0;
    for (let j = -ny; j <= ny; j++) for (let i = -nx; i <= nx; i++) {
      const gx = (i + (j & 1) * .5) * CX, gy = j * cell, q = (gx * gx + gy * gy) / (R * R);
      const s = 1 + k * q / (1 + q), X = fx + gx * s, Y = fy + gy * s;
      if (X < 0 || Y < 0 || X >= w - 1 || Y >= h - 1) continue;
      const x0 = X | 0, y0 = Y | 0, o = (y0 * w + x0) * 4;
      if (px[o] + px[o + 1] + px[o + 2] < 36) continue;
      if (out) {
        const u = X - x0, v = Y - y0, c = [0, 0, 0];
        for (let t = 0; t < 3; t++) c[t] = ((px[o + t] * (1 - u) + px[o + 4 + t] * u) * (1 - v) + (px[o + w * 4 + t] * (1 - u) + px[o + w * 4 + 4 + t] * u) * v) / 255;
        const L = .3 * c[0] + .59 * c[1] + .11 * c[2], g = Math.pow(L, 1.4) * 1.45;
        const mix = .34, warm = [1.08, .94, .84], n0 = L || 1;
        out.push([X, Y, cell * s * (1 + .12 * k * q / (1 + q)), ...warm.map((t, z) => g * (t * (1 - mix) + mix * c[z] / n0))]);
      }
      n++;
    }
    return n;
  };
  let cell = D / CELLS, k = 0;
  if (scan(cell, 0) > MAX) {
    let lo = 0, hi = 3;
    while (scan(cell, hi) > MAX) cell *= 1.08;
    for (let i = 0; i < 7; i++) { k = (lo + hi) / 2; scan(cell, k) > MAX ? lo = k : hi = k; }
    k = hi;
  }
  const pts = []; scan(cell, k, pts);
  for (let i = pts.length - 1; i > 0; i--) { const j = Math.random() * (i + 1) | 0; [pts[i], pts[j]] = [pts[j], pts[i]]; }
  const d = new Float32Array(MAX * 6);
  for (let i = 0; i < MAX; i++) {
    if (i < pts.length) d.set(pts[i], i * 6);
    else { const p = pts[Math.random() * pts.length | 0]; d.set([p[0], p[1], 0, 0, 0, 0], i * 6); }
  }
  return { buf: buffer(d), w, h, fx, fy, D, n: pts.length };
}
function buffer(d) { const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, d, gl.STATIC_DRAW); return b; }

const seeds = new Float32Array(MAX * 4).map(Math.random), cl = new Float32Array(MAX * 6);
for (let i = 0; i < MAX; i++) {
  const a = Math.random() * 6.2832, r = .62 * Math.sqrt(Math.random()), l = .1 + .75 * Math.random() ** 4;
  cl.set([Math.cos(a) * r * 1.15, Math.sin(a) * r * .8, 1, l * 1.08, l * .94, l * .84], i * 6);
}
const rndBuf = buffer(seeds), CLOUD = { buf: buffer(cl), cloud: true };
const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
gl.bindBuffer(gl.ARRAY_BUFFER, rndBuf); gl.enableVertexAttribArray(4); gl.vertexAttribPointer(4, 4, gl.FLOAT, false, 0, 0);
for (let i = 0; i < 4; i++) gl.enableVertexAttribArray(i);
function attach(slide, loc) {
  gl.bindBuffer(gl.ARRAY_BUFFER, slide.buf);
  gl.vertexAttribPointer(loc, 3, gl.FLOAT, false, 24, 0); gl.vertexAttribPointer(loc + 1, 3, gl.FLOAT, false, 24, 12);
}

/* ---------- Ekran o'lchami va iz qoldiruvchi buferlar ---------- */
let W = 0, H = 0, dpr = 1, quality = 1, fbo = [], cur = 0;
function resize() {
  dpr = Math.min(devicePixelRatio || 1, 2) * quality;
  const w = Math.max(2, Math.round(innerWidth * dpr)), h = Math.max(2, Math.round(innerHeight * dpr));
  if (w === W && h === H) return;
  W = canvas.width = w; H = canvas.height = h;
  fbo.forEach(f => { gl.deleteTexture(f.t); gl.deleteFramebuffer(f.f); });
  fbo = [0, 1].map(() => {
    const t = gl.createTexture(), f = gl.createFramebuffer();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texStorage2D(gl.TEXTURE_2D, Math.floor(Math.log2(Math.max(W, H))) + 1, gl.RGBA8, W, H);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, f);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
    gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT);
    return { t, f };
  });
}
addEventListener('resize', resize);

/* ---------- Kamera: butun portretdan ko'zlargacha ---------- */
function camera(s, z) {
  if (s.cloud) return [0, 0, 1];
  const s0 = Math.min(H / s.h, W / s.w), s1 = Math.max(s0 * 1.6, Math.min(.56 * W, .55 * H) / s.D);
  const e = z * z * (3 - 2 * z), sc = s0 * Math.pow(s1 / s0, e);
  // fokus nuqtasi (ko'zlar orasi) ekranda markazga suriladi
  const ox = (s.fx - s.w / 2) * s0 * (1 - e), oy = (s.fy - s.h / 2) * s0 * (1 - e);
  return [s.fx - ox / sc, s.fy - oy / sc, sc];
}

/* ---------- Holat ---------- */
let slides = [];
const st = { from: CLOUD, idx: 0, T: 0, trans: true, camA: [0, 0, 1], view: 0, paused: false, want: null, clock: 0 };
const mouse = { x: 0, y: 0, k: 0, want: 0, tx: 0, ty: 0 };
const TOTAL = CFG.hold + CFG.zoom;

function show(i) {
  i = (i + slides.length) % slides.length;
  if (st.trans) { if (i !== st.idx) st.want = i; else st.want = null; return; }
  if (i === st.idx) { st.view = 0; return; }
  st.from = slides[st.idx]; st.camA = camera(st.from, zoomAt(st.view));
  st.idx = i; st.T = 0; st.trans = true; st.view = 0; label();
}
const zoomAt = v => Math.min(1, Math.max(0, (v - CFG.hold) / CFG.zoom));
const step = d => show((st.want ?? st.idx) + d);
function pause(v = !st.paused) {
  st.paused = v; document.body.classList.toggle('paused', v);
  $('play').setAttribute('aria-label', v ? 'Davom ettirish' : 'Pauza');
}
const label = () => { $('num').textContent = `${st.idx + 1} / ${slides.length}`; };

function advance(dt) {
  st.clock += dt;
  if (st.trans) {
    st.T += dt * (st.want != null ? 2.4 : 1) / (st.from.cloud ? CFG.intro : CFG.change);
    if (st.T >= 1) { st.trans = false; st.T = 0; st.view = 0; if (st.want != null) { const w = st.want; st.want = null; show(w); } }
  } else if (!st.paused) {
    st.view += dt;
    if (st.view >= TOTAL) { if (slides.length > 1) show(st.idx + 1); else st.view = 0; }
  }
  const f = 1 - Math.exp(-dt * 9);
  mouse.k += (mouse.want - mouse.k) * f; mouse.x += (mouse.tx - mouse.x) * f * 1.4; mouse.y += (mouse.ty - mouse.y) * f * 1.4;
  mouse.want *= Math.exp(-dt * 1.6);
}

function draw(dt) {
  const to = slides[st.idx]; let A, B, T;
  if (st.trans) { A = st.from; B = to; T = st.T; } else { A = B = to; T = 0; }
  const camB = camera(to, st.trans ? 0 : zoomAt(st.view)), camA = st.trans ? st.camA : camB;
  let pulse = 0, ring = 0;
  if (!st.trans) for (const [at, k] of CFG.bursts) {
    const t = st.view - CFG.hold - at;
    if (t >= 0 && t < 1.15) { pulse = k * Math.min(1, t / .09) * Math.exp(-t * 3.6) * Math.min(1, (1.15 - t) / .2); ring = t * 1.25; }
  }
  const energy = Math.max(st.trans ? Math.sin(Math.PI * Math.min(1, st.T)) : 0, pulse, mouse.k * .4);
  const keep = calm ? 0 : Math.pow(Math.min(.86, energy * 1.5), Math.max(.2, dt * 60));

  const src = fbo[cur], dst = fbo[cur ^= 1];
  gl.bindFramebuffer(gl.FRAMEBUFFER, dst.f); gl.viewport(0, 0, W, H); gl.disable(gl.BLEND);
  gl.bindVertexArray(vao);
  gl.activeTexture(gl.TEXTURE0);
  gl.useProgram(F.p); gl.bindTexture(gl.TEXTURE_2D, src.t); gl.uniform1f(F.u.keep, keep); gl.drawArrays(gl.TRIANGLES, 0, 3);

  gl.useProgram(P.p); attach(A, 0); attach(B, 2);
  gl.bindTexture(gl.TEXTURE_2D, atlas);
  gl.enable(gl.BLEND); gl.blendEquation(gl.MAX);
  gl.uniform3fv(P.u.camA, camA); gl.uniform3fv(P.u.camB, camB);
  gl.uniform2f(P.u.res, W, H); gl.uniform4f(P.u.mouse, mouse.x * dpr, mouse.y * dpr, mouse.k, 0);
  gl.uniform1f(P.u.T, T); gl.uniform1f(P.u.time, st.clock); gl.uniform1f(P.u.cloud, A.cloud ? 1 : 0);
  gl.uniform1f(P.u.pulse, pulse); gl.uniform1f(P.u.ring, ring); gl.uniform1f(P.u.amp, calm ? .35 : 1);
  gl.drawArrays(gl.POINTS, 0, MAX);
  gl.blendEquation(gl.FUNC_ADD); gl.disable(gl.BLEND);

  gl.bindTexture(gl.TEXTURE_2D, dst.t); gl.generateMipmap(gl.TEXTURE_2D);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.useProgram(C.p);
  gl.uniform2f(C.u.res, W, H); gl.uniform1f(C.u.bloom, .32 + (calm ? .2 : 1) * (pulse * .6 + (st.trans ? energy * .3 : 0)));
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  $('prog').style.transform = `scaleX(${st.trans ? 0 : st.view / TOTAL})`;
}

/* ---------- Boshqaruv ---------- */
$('prev').onclick = () => step(-1); $('next').onclick = () => step(1); $('play').onclick = () => pause();
let idle;
const wake = () => { document.body.classList.remove('idle'); clearTimeout(idle); idle = setTimeout(() => document.body.classList.add('idle'), 2600); };
addEventListener('keydown', e => {
  wake();
  if (e.key === 'ArrowRight') step(1); else if (e.key === 'ArrowLeft') step(-1);
  else if (e.key === 'm' || e.key === 'M') sound(!snd.on);
  else if (e.key === ' ' && e.target.tagName !== 'BUTTON') { e.preventDefault(); pause(); }
});
let down = null;
const touch = e => {
  mouse.tx = e.clientX - innerWidth / 2; mouse.ty = e.clientY - innerHeight / 2;
  if (mouse.k < .05) { mouse.x = mouse.tx; mouse.y = mouse.ty; }
  mouse.want = 1;
};
addEventListener('pointermove', e => { wake(); if (e.target === canvas) touch(e); });
canvas.addEventListener('pointerdown', e => { wake(); down = e; touch(e); });
addEventListener('pointerup', e => {
  if (down && e.pointerType !== 'mouse') {
    const dx = e.clientX - down.clientX, dy = e.clientY - down.clientY;
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) step(dx < 0 ? 1 : -1);
  }
  down = null;
});
canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); setTimeout(() => location.reload(), 500); });

/* ---------- Musiqa ----------
   Brauzer foydalanuvchi sahifaga tegmaguncha ovozni bloklashi mumkin:
   avval darhol urinamiz, bo'lmasa birinchi bosishda boshlaymiz. */
const music = $('music'), snd = { on: false, waiting: true, fade: 0 };
function fadeTo(v, done) {
  cancelAnimationFrame(snd.fade);
  const from = music.volume, t0 = performance.now();
  (function f() {
    const k = Math.min(1, Math.max(0, (performance.now() - t0) / 1200));
    music.volume = from + (v - from) * k;
    if (k < 1) snd.fade = requestAnimationFrame(f); else if (done) done();
  })();
}
function soundUI() {
  document.body.classList.toggle('silent', !snd.on);
  $('sound').setAttribute('aria-label', snd.on ? "Musiqani o'chirish" : 'Musiqani yoqish');
}
async function sound(v) {
  snd.on = v; soundUI();
  if (!v) { snd.waiting = false; $('hint').classList.remove('show'); return fadeTo(0, () => music.pause()); }
  try {
    if (music.paused) music.volume = 0;
    await music.play();
    snd.waiting = false; $('hint').classList.remove('show');
    if (snd.on) fadeTo(CFG.volume);
  } catch (e) {
    snd.on = false; soundUI();
    if (e.name === 'NotAllowedError' && snd.waiting) {
      $('hint').textContent = 'Musiqa uchun ekranga bosing'; $('hint').classList.add('show');
    } else if (e.name !== 'AbortError') { snd.waiting = false; $('hint').classList.remove('show'); console.error(e); }
  }
}
$('sound').onclick = () => sound(!snd.on);
for (const t of ['pointerup', 'keydown']) addEventListener(t, e => {
  if (!snd.waiting || snd.on || (e.target.closest && e.target.closest('#sound')) || /^m$/i.test(e.key || '')) return;
  sound(true);
});
document.addEventListener('visibilitychange', () => {
  if (!snd.on) return;
  if (document.hidden) music.pause(); else music.play().catch(() => { snd.on = false; snd.waiting = true; soundUI(); });
});
sound(true);

/* ---------- Ishga tushirish ---------- */
let last = 0, slow = 0, manual = false;
function frame(now) {
  if (manual) return;
  const raw = (now - last) / 1000, dt = Math.min(.05, Math.max(.001, raw)); last = now;
  // sekin qurilmada aniqlikni pasaytirib, harakatni silliq saqlaymiz
  slow = raw < .3 && raw > .042 ? slow + 1 : Math.max(0, slow - 2);
  if (slow > 70 && quality > .7 && !document.hidden) { quality *= .8; slow = 0; resize(); }
  advance(dt); draw(dt); requestAnimationFrame(frame);
}
Promise.all(PHOTOS.map(p => { const i = new Image(); i.src = p.src; return i.decode().then(() => i); })).then(imgs => {
  resize(); slides = PHOTOS.map((p, i) => digitize(p, imgs[i]));
  label(); wake(); requestAnimationFrame(t => { last = t; frame(t); });
}).catch(e => { console.error(e); fail("Rasmlarni ochib bo'lmadi."); });

// seek(sekund): animatsiyani qo'lda oldinga surish (video kadrlarini olish yoki tekshirish uchun)
window.portret = { next: () => step(1), prev: () => step(-1), pause, state: st, slides: () => slides,
  seek(sec) { manual = true; for (let t = 0; t < sec; t += 1 / 60) { advance(1 / 60); if (sec - t < .5) draw(1 / 60); } },
  play() { manual = false; last = performance.now(); requestAnimationFrame(frame); } };
})();
