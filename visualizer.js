'use strict';
/* NEXUS — render 3D (Three.js): Central Energy Core, Frequency Spectrum, Particle System, Energy Rings.
   Mỗi hệ thống có trạng thái, làm mượt, easing, tốc độ phản hồi, biên độ và giới hạn riêng. */
(function () {
  if (window.NexusVisualizer) return;
  const T = window.THREE;
  if (!T) { console.error('[NEXUS] Three.js chưa được nạp'); return; }
  const TAU = Math.PI * 2;
  const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
  const lerp = (a, b, t) => a + (b - a) * t;
  const approach = (cur, tgt, rise, fall, dt) => cur + (tgt - cur) * (1 - Math.exp(-(tgt > cur ? rise : fall) * dt));
  function rng(seed) { return function () { seed |= 0; seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  const ADD = T.AdditiveBlending;
  const ZERO5 = Object.freeze([0, 0, 0, 0, 0]);   // dùng chung khi mất dữ liệu, không cấp phát mỗi frame

  const CORE_VS = `
    uniform float uTime,uMid,uBeat; varying vec3 vN; varying vec3 vP; varying vec3 vView;
    void main(){
      vec3 p=position;
      float n=sin(p.x*3.1+uTime*1.3)*sin(p.y*3.7-uTime*1.1)*sin(p.z*2.9+uTime*0.9);
      float n2=sin(p.x*7.0-uTime*2.0+p.y*5.0)*sin(p.z*6.0+uTime*1.7);
      float d=n*(0.03+uMid*0.12)+n2*uMid*0.04+uBeat*0.03;
      vec3 pos=p+normal*d; vP=pos; vN=normalize(normalMatrix*normal);
      vec4 mv=modelViewMatrix*vec4(pos,1.0); vView=-mv.xyz; gl_Position=projectionMatrix*mv; }`;
  const CORE_FS = `
    uniform float uTime,uBass,uBeat; varying vec3 vN; varying vec3 vP; varying vec3 vView;
    void main(){
      vec3 N=normalize(vN),V=normalize(vView);
      float fr=pow(1.0-max(dot(N,V),0.0),2.4);
      float w1=sin(vP.x*5.0+sin(vP.y*4.0+uTime*1.6)*2.0+uTime*2.0);
      float w2=sin(vP.y*6.0+sin(vP.z*5.0-uTime*1.3)*2.0-uTime*1.5);
      float w3=sin(vP.z*7.0+vP.x*3.0+uTime*2.4);
      float veins=pow(1.0-abs(w1*w2),6.0)*0.9+pow(1.0-abs(w3),10.0)*0.5;
      vec3 cy=vec3(0.0,0.9,1.0),vi=vec3(0.55,0.25,1.0);
      vec3 base=mix(vi,cy,0.5+0.5*w1*w3);
      vec3 col=base*(0.35+fr*1.2)+cy*veins*(0.5+uBass*0.7)+vec3(1.0)*fr*uBeat*0.5;
      col*=1.0+uBeat*0.6;
      float a=clamp(0.22+fr*0.8+veins*0.4+(uBass*0.35+uBeat*0.5)*0.2,0.0,1.0);
      gl_FragColor=vec4(col,a); }`;
  const RING_VS = `
    uniform float uTime,uAmp,uPhase; varying float vA;
    void main(){ vA=uv.x*6.2831853; vec3 p=position;
      p.z+=sin(vA*3.0+uTime*1.7+uPhase)*uAmp+sin(vA*5.0-uTime*2.3)*uAmp*0.4;
      gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.0); }`;
  const RING_FS = `
    uniform float uTime,uHead,uPulse,uBase; uniform vec3 uColor; varying float vA;
    void main(){
      float run=pow(max(0.0,0.5+0.5*cos(vA-uHead)),7.0);
      float idle=pow(max(0.0,0.5+0.5*cos(vA-uTime*0.7)),10.0)*0.35;
      float b=uBase+run*uPulse*1.6+idle;
      vec3 c=uColor*b+vec3(1.0)*run*uPulse*0.5;
      gl_FragColor=vec4(c,clamp(b,0.0,1.0)); }`;
  const PT_VS = `
    attribute float aSize; attribute float aGlow; attribute float aMix; uniform float uScale;
    varying float vGlow; varying float vMix;
    void main(){ vGlow=aGlow; vMix=aMix; vec4 mv=modelViewMatrix*vec4(position,1.0);
      gl_PointSize=aSize*(0.6+aGlow)*uScale/max(0.5,-mv.z); gl_Position=projectionMatrix*mv; }`;
  const PT_FS = `
    varying float vGlow; varying float vMix;
    void main(){ float d=length(gl_PointCoord-0.5); if(d>0.5) discard;
      float a=exp(-d*d*26.0);
      vec3 c=mix(vec3(0.0,0.9,1.0),vec3(0.62,0.3,1.0),vMix)+vec3(vGlow*0.35);
      gl_FragColor=vec4(c,a*clamp(vGlow,0.0,1.0)); }`;

  function glowTexture() {
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const g = c.getContext('2d'), gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.25, 'rgba(120,230,255,.55)');
    gr.addColorStop(0.6, 'rgba(110,70,255,.18)'); gr.addColorStop(1, 'rgba(60,0,160,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
    return new T.CanvasTexture(c);
  }

  class NexusVisualizer {
    constructor(canvas) {
      this.canvas = canvas; this.disposed = false; this.running = false; this.raf = 0;
      this.time = 0; this.last = 0; this.fps = 60; this.lowFrames = 0; this.quality = 0; this.lost = false;
      this.tg = { b: [0, 0, 0, 0, 0], rms: 0, spec: new Float32Array(64), wave: new Float32Array(32) };
      this.lastFeed = 0; this.sched = []; this.bursts = []; this.dom = 0.5;
      this.renderer = new T.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'high-performance' });
      this.renderer.setClearColor(0x000000, 0);
      this.dpr = Math.min(window.devicePixelRatio || 1, 2);
      this.scene = new T.Scene();
      this.camera = new T.PerspectiveCamera(45, 1, 0.1, 60);
      this.camera.position.set(0, 1.4, 9.2); this.camera.lookAt(0, -0.3, 0);
      this._buildCore(); this._buildSpectrum(); this._buildParticles(); this._buildRings();
      this._onLost = (e) => { e.preventDefault(); this.lost = true; };
      this._onRestored = () => { this.lost = false; };
      canvas.addEventListener('webglcontextlost', this._onLost); canvas.addEventListener('webglcontextrestored', this._onRestored);
      this._loop = this._loop.bind(this);
      this.resize(canvas.clientWidth || 300, canvas.clientHeight || 300);
    }

    /* ---------- CORE ---------- */
    _buildCore() {
      const g = this.coreGroup = new T.Group(); this.scene.add(g);
      this.coreU = { uTime: { value: 0 }, uBass: { value: 0 }, uMid: { value: 0 }, uBeat: { value: 0 } };
      this.coreMesh = new T.Mesh(new T.IcosahedronGeometry(1, 5), new T.ShaderMaterial({
        uniforms: this.coreU, vertexShader: CORE_VS, fragmentShader: CORE_FS, transparent: true, depthWrite: false, blending: ADD }));
      this.nucleus = new T.Mesh(new T.SphereGeometry(0.42, 24, 16), new T.MeshBasicMaterial({ color: 0xcff8ff, transparent: true, opacity: 0.9, blending: ADD, depthWrite: false }));
      this.shell1 = new T.Mesh(new T.IcosahedronGeometry(1.18, 2), new T.MeshBasicMaterial({ color: 0x35d6ff, wireframe: true, transparent: true, opacity: 0.16, blending: ADD, depthWrite: false }));
      this.shell2 = new T.Mesh(new T.IcosahedronGeometry(1.36, 1), new T.MeshBasicMaterial({ color: 0x8b5cff, wireframe: true, transparent: true, opacity: 0.12, blending: ADD, depthWrite: false }));
      this.glowTex = glowTexture();
      this.glow = new T.Sprite(new T.SpriteMaterial({ map: this.glowTex, transparent: true, blending: ADD, depthWrite: false, opacity: 0.8 }));
      this.glow.scale.set(5, 5, 1);
      g.add(this.glow, this.coreMesh, this.nucleus, this.shell1, this.shell2);
      // tia sáng treble
      const NR = this.NR = 40, r = rng(11);
      this.rayDir = new Float32Array(NR * 3); this.rayPos = new Float32Array(NR * 6); this.rayCol = new Float32Array(NR * 6);
      this.rayE = new Float32Array(NR); this.rayPh = new Float32Array(NR);
      for (let k = 0; k < NR; k++) {
        const y = 1 - 2 * (k + 0.5) / NR, rr = Math.sqrt(1 - y * y), phi = k * 2.399963;
        this.rayDir.set([Math.cos(phi) * rr, y, Math.sin(phi) * rr], k * 3); this.rayPh[k] = r() * TAU;
      }
      const rg = new T.BufferGeometry();
      rg.setAttribute('position', new T.BufferAttribute(this.rayPos, 3).setUsage(T.DynamicDrawUsage));
      rg.setAttribute('color', new T.BufferAttribute(this.rayCol, 3).setUsage(T.DynamicDrawUsage));
      this.rays = new T.LineSegments(rg, new T.LineBasicMaterial({ vertexColors: true, transparent: true, blending: ADD, depthWrite: false }));
      this.rays.frustumCulled = false; g.add(this.rays);
      // halo waveform
      this.haloPos = new Float32Array(65 * 3); this.waveS = new Float32Array(32);
      const hg = new T.BufferGeometry(); hg.setAttribute('position', new T.BufferAttribute(this.haloPos, 3).setUsage(T.DynamicDrawUsage));
      this.halo = new T.Line(hg, new T.LineBasicMaterial({ color: 0x66e8ff, transparent: true, opacity: 0.55, blending: ADD, depthWrite: false }));
      this.halo.frustumCulled = false; this.haloGroup = new T.Group(); this.haloGroup.rotation.x = 1.15; this.haloGroup.add(this.halo); g.add(this.haloGroup);
      this.core = { bass: 0, mid: 0, tre: 0, x: 0, v: 0, beat: 0, gain: 1, s1: 0, s2: 0 };
    }
    _updateCore(dt, tb) {
      const c = this.core;
      c.bass = approach(c.bass, tb[0], 14, 3.2, dt); c.mid = approach(c.mid, tb[2], 8, 4, dt); c.tre = approach(c.tre, tb[4], 18, 6, dt);
      const acc = (c.bass * 0.9 * c.gain - c.x) * 70 - c.v * 11; c.v += acc * dt; c.x = clamp(c.x + c.v * dt, -0.05, 1.15);
      c.beat *= Math.exp(-6 * dt);
      c.s1 = approach(c.s1, c.bass, 5, 2, dt); c.s2 = approach(c.s2, c.mid, 3, 1.5, dt);
      const sc = 1 + c.x * 0.32 + c.beat * 0.14;
      this.coreMesh.scale.setScalar(sc); this.nucleus.scale.setScalar(0.9 + c.beat * 0.5 + c.bass * 0.25);
      this.coreMesh.rotation.y += dt * (0.18 + c.mid * 0.5); this.coreMesh.rotation.x += dt * 0.07;
      this.shell1.scale.setScalar(1 + c.s1 * 0.18 + c.beat * 0.05); this.shell1.rotation.y -= dt * 0.25; this.shell1.rotation.z += dt * 0.1;
      this.shell2.scale.setScalar(1 + c.s2 * 0.12); this.shell2.rotation.x += dt * 0.18; this.shell2.rotation.y += dt * 0.12;
      this.glow.scale.setScalar(4.6 * (1 + c.bass * 0.15 + c.beat * 0.3)); this.glow.material.opacity = clamp(0.5 + c.bass * 0.3 + c.beat * 0.3, 0, 1);
      const u = this.coreU; u.uTime.value = this.time; u.uBass.value = c.bass; u.uMid.value = c.mid; u.uBeat.value = clamp(c.beat, 0, 1);
      // tia treble: mỗi tia có pha/độ trễ riêng
      const NR = this.NR, base = 1.08 * sc;
      for (let k = 0; k < NR; k++) {
        const gate = 0.5 + 0.5 * Math.sin(this.time * (2.2 + k * 0.31) + this.rayPh[k]);
        const tgt = clamp((c.tre - 0.18) * 1.9, 0, 1) * gate * gate;
        const e = this.rayE[k] = approach(this.rayE[k], tgt, 25, 7, dt);
        const dx = this.rayDir[k * 3], dy = this.rayDir[k * 3 + 1], dz = this.rayDir[k * 3 + 2], len = 0.05 + e * 0.8, o = k * 6;
        this.rayPos[o] = dx * base; this.rayPos[o + 1] = dy * base; this.rayPos[o + 2] = dz * base;
        this.rayPos[o + 3] = dx * (base + len); this.rayPos[o + 4] = dy * (base + len); this.rayPos[o + 5] = dz * (base + len);
        this.rayCol[o] = 0.1 * e; this.rayCol[o + 1] = 0.55 * e; this.rayCol[o + 2] = 0.95 * e;
        this.rayCol[o + 3] = e; this.rayCol[o + 4] = e; this.rayCol[o + 5] = e;
      }
      this.rays.geometry.attributes.position.needsUpdate = true; this.rays.geometry.attributes.color.needsUpdate = true;
      this.rays.rotation.y += dt * 0.12;
      // halo waveform
      for (let i = 0; i < 32; i++) this.waveS[i] = approach(this.waveS[i], this.tg.wave[i], 20, 12, dt);
      for (let j = 0; j <= 64; j++) {
        const jj = j % 64, s = jj < 32 ? jj : 63 - jj, a = jj / 64 * TAU, rad = 1.62 + this.waveS[s] * 0.2 * c.gain;
        this.haloPos[j * 3] = Math.cos(a) * rad; this.haloPos[j * 3 + 1] = Math.sin(a) * rad; this.haloPos[j * 3 + 2] = 0;
      }
      this.halo.geometry.attributes.position.needsUpdate = true; this.haloGroup.rotation.z += dt * 0.1;
    }

    /* ---------- SPECTRUM ---------- */
    _buildSpectrum() {
      const N = this.NB = 64, geo = new T.BoxGeometry(0.13, 1, 0.2); geo.translate(0, 0.5, 0);
      const mk = (op, side) => new T.MeshBasicMaterial({ transparent: true, opacity: op, blending: ADD, depthWrite: false, side });
      this.barMat = mk(0.8, T.FrontSide); this.refMat = mk(0.22, T.DoubleSide);
      this.bars = new T.InstancedMesh(geo, this.barMat, N); this.refl = new T.InstancedMesh(geo, this.refMat, N);
      this.bars.frustumCulled = this.refl.frustumCulled = false;
      this.specGroup = new T.Group(); this.specGroup.position.y = -1.75; this.specGroup.add(this.bars, this.refl); this.scene.add(this.specGroup);
      const c0 = new T.Color(0x00e5ff), c1 = new T.Color(0x2f6bff), c2 = new T.Color(0x9b4dff);
      this.barBase = []; for (let k = 0; k < 64; k++) { const t = k / 63; this.barBase.push(t < 0.5 ? c0.clone().lerp(c1, t * 2) : c1.clone().lerp(c2, (t - 0.5) * 2)); }
      this.barH = new Float32Array(N); this.barAtk = new Float32Array(N); this.barRel = new Float32Array(N);
      for (let p = 0; p < N; p++) { this.barAtk[p] = 12 + (p * 7) % 9; this.barRel[p] = 2.0 + ((p * 5) % 7) * 0.45; }
      this.dummy = new T.Object3D(); this.tmpC = new T.Color(); this.white = new T.Color(0xffffff);
      this.spec = { flash: 0, hi: 1 };
      for (let p = 0; p < N; p++) { this.bars.setColorAt(p, this.barBase[0]); this.refl.setColorAt(p, this.barBase[0]); }
    }
    _updateSpectrum(dt, stale) {
      const N = this.NB, R = 2.6, sp = this.spec; sp.flash *= Math.exp(-7 * dt);
      for (let p = 0; p < N; p++) {
        const bin = p < 32 ? p * 2 : (63 - p) * 2 + 1;
        let v = stale ? 0 : Math.pow(this.tg.spec[bin], 1.35);
        if (bin > 40) v *= sp.hi;
        const tgt = clamp(v, 0, 1);
        this.barH[p] = approach(this.barH[p], tgt, this.barAtk[p], this.barRel[p], dt);
        const h = 0.06 + this.barH[p] * 1.5, a = p / N * TAU - Math.PI / 2, d = this.dummy;
        d.position.set(Math.cos(a) * R, 0, Math.sin(a) * R); d.rotation.set(0, Math.PI / 2 - a, 0);
        d.scale.set(1, h, 1); d.updateMatrix(); this.bars.setMatrixAt(p, d.matrix);
        d.scale.set(1, -h * 0.45, 1); d.updateMatrix(); this.refl.setMatrixAt(p, d.matrix);
        this.tmpC.copy(this.barBase[bin]).lerp(this.white, clamp(this.barH[p] * 0.3 + sp.flash * 0.2, 0, 0.6));
        this.bars.setColorAt(p, this.tmpC); this.refl.setColorAt(p, this.tmpC);
      }
      this.bars.instanceMatrix.needsUpdate = this.refl.instanceMatrix.needsUpdate = true;
      this.bars.instanceColor.needsUpdate = this.refl.instanceColor.needsUpdate = true;
      this.barMat.opacity = clamp(0.78 + sp.flash * 0.2, 0, 1);
      this.specGroup.rotation.y += dt * 0.1;
    }

    /* ---------- PARTICLES ---------- */
    _buildParticles() {
      const N = this.NP = 600, r = rng(7), d = this.pd = {};
      for (const k of ['r', 'th', 'sp', 'inc', 'ph', 'resp', 'dly', 'gate', 'gain', 'size', 'mix', 'e', 'tx', 'ty', 'tz']) d[k] = new Float32Array(N);
      for (let i = 0; i < N; i++) {
        d.r[i] = 2.2 + Math.pow(r(), 1.4) * 2.8; d.th[i] = r() * TAU; d.sp[i] = (0.08 + r() * 0.22) * (r() < 0.5 ? -1 : 1);
        d.inc[i] = (r() - 0.5) * 1.8; d.ph[i] = r() * TAU; d.resp[i] = 3 + r() * 9; d.dly[i] = r() * 0.3;
        d.gate[i] = r() < 0.6 ? 1 : 0.15; d.gain[i] = 0.3 + r() * 0.7; d.size[i] = 0.6 + r() * 1.4; d.mix[i] = r();
      }
      this.ptPos = new Float32Array(N * 3); this.ptSize = new Float32Array(N); this.ptGlow = new Float32Array(N);
      const geo = new T.BufferGeometry();
      geo.setAttribute('position', new T.BufferAttribute(this.ptPos, 3).setUsage(T.DynamicDrawUsage));
      geo.setAttribute('aSize', new T.BufferAttribute(this.ptSize, 1).setUsage(T.DynamicDrawUsage));
      geo.setAttribute('aGlow', new T.BufferAttribute(this.ptGlow, 1).setUsage(T.DynamicDrawUsage));
      geo.setAttribute('aMix', new T.BufferAttribute(d.mix, 1));
      this.partU = { uScale: { value: 30 } };
      this.points = new T.Points(geo, new T.ShaderMaterial({ uniforms: this.partU, vertexShader: PT_VS, fragmentShader: PT_FS, transparent: true, blending: ADD, depthWrite: false }));
      this.points.frustumCulled = false;
      this.trPos = new Float32Array(N * 6); this.trCol = new Float32Array(N * 6);
      const tg = new T.BufferGeometry();
      tg.setAttribute('position', new T.BufferAttribute(this.trPos, 3).setUsage(T.DynamicDrawUsage));
      tg.setAttribute('color', new T.BufferAttribute(this.trCol, 3).setUsage(T.DynamicDrawUsage));
      this.trails = new T.LineSegments(tg, new T.LineBasicMaterial({ vertexColors: true, transparent: true, blending: ADD, depthWrite: false }));
      this.trails.frustumCulled = false; this.activeN = N; this.trailsOn = true;
      this.scene.add(this.points, this.trails);
      this.part = { tre: 0, bass: 0, beat: 0, gain: 1 };
    }
    _updateParticles(dt, tb) {
      const p = this.part, d = this.pd, N = this.activeN, t = this.time;
      p.tre = approach(p.tre, tb[4] * 0.7 + tb[3] * 0.3, 16, 5, dt); p.bass = approach(p.bass, tb[0], 6, 3, dt); p.beat *= Math.exp(-4 * dt);
      for (let k = this.bursts.length - 1; k >= 0; k--) if (t - this.bursts[k].t0 >= 1.6) this.bursts.splice(k, 1);
      const bs = this.bursts, nb = bs.length;
      const follow = 1 - Math.exp(-10 * dt);
      for (let i = 0; i < N; i++) {
        const e = d.e[i] = approach(d.e[i], p.tre, d.resp[i] * 1.4, d.resp[i] * 0.5, dt);
        d.th[i] += d.sp[i] * (1 + e * 2.2 * p.gain) * dt;
        let r = d.r[i] * (1 + p.bass * 0.035), push = 0;
        for (let k = 0; k < nb; k++) { const b = bs[k], a = t - b.t0 - d.dly[i]; if (a > 0) { const x = a / 0.45; push += b.p * d.gate[i] * d.gain[i] * x * Math.exp(1 - x) * 1.3; } }
        push = Math.min(push, 1.4); r += push;
        const fl = Math.sin(t * (1.3 + d.resp[i] * 0.2) + d.ph[i]) * 0.1 * e;
        const x = r * Math.cos(d.th[i]), y = r * Math.sin(d.th[i]) * Math.sin(d.inc[i]) * 0.9 + fl, z = r * Math.sin(d.th[i]) * Math.cos(d.inc[i]);
        const glow = clamp(0.25 + e * 0.9 + p.beat * d.gate[i] * 0.6 + push * 0.5, 0, 1.3);
        const o = i * 3; this.ptPos[o] = x; this.ptPos[o + 1] = y; this.ptPos[o + 2] = z;
        this.ptSize[i] = d.size[i] * (1 + e * 0.8 + p.beat * 0.3 * d.gate[i]); this.ptGlow[i] = glow;
        if (this.trailsOn) {
          d.tx[i] += (x - d.tx[i]) * follow; d.ty[i] += (y - d.ty[i]) * follow; d.tz[i] += (z - d.tz[i]) * follow;
          const q = i * 6, m = d.mix[i], k = glow * 0.5;
          this.trPos[q] = x - (x - d.tx[i]) * 2.5; this.trPos[q + 1] = y - (y - d.ty[i]) * 2.5; this.trPos[q + 2] = z - (z - d.tz[i]) * 2.5;
          this.trPos[q + 3] = x; this.trPos[q + 4] = y; this.trPos[q + 5] = z;
          this.trCol[q] = this.trCol[q + 1] = this.trCol[q + 2] = 0;
          this.trCol[q + 3] = lerp(0, 0.62, m) * k; this.trCol[q + 4] = lerp(0.9, 0.3, m) * k; this.trCol[q + 5] = k;
        }
      }
      const g = this.points.geometry; g.setDrawRange(0, N);
      g.attributes.position.needsUpdate = g.attributes.aSize.needsUpdate = g.attributes.aGlow.needsUpdate = true;
      this.trails.visible = this.trailsOn;
      if (this.trailsOn) { this.trails.geometry.setDrawRange(0, N * 2); this.trails.geometry.attributes.position.needsUpdate = this.trails.geometry.attributes.color.needsUpdate = true; }
    }

    /* ---------- ENERGY RINGS ---------- */
    _buildRings() {
      const cfg = [
        { R: 1.85, tilt: [1.1, 0.2], speed: 0.35, amp: 0.22, col: [0.0, 0.9, 1.0] },
        { R: 2.2, tilt: [0.5, -0.6], speed: -0.5, amp: 0.16, col: [0.3, 0.5, 1.0] },
        { R: 2.55, tilt: [-0.7, 0.9], speed: 0.7, amp: 0.12, col: [0.6, 0.3, 1.0] },
        { R: 3.0, tilt: [1.45, -0.3], speed: -0.28, amp: 0.09, col: [0.7, 0.9, 1.0] }
      ];
      this.rings = cfg.map((c, i) => {
        const u = { uTime: { value: 0 }, uAmp: { value: 0 }, uPhase: { value: i * 1.7 }, uHead: { value: 0 }, uPulse: { value: 0 }, uBase: { value: 0.35 }, uColor: { value: new T.Color(c.col[0], c.col[1], c.col[2]) } };
        const mesh = new T.Mesh(new T.TorusGeometry(c.R, 0.022 + i * 0.004, 8, 160), new T.ShaderMaterial({ uniforms: u, vertexShader: RING_VS, fragmentShader: RING_FS, transparent: true, depthWrite: false, blending: ADD }));
        const grp = new T.Group(); grp.rotation.set(c.tilt[0], 0, c.tilt[1]); grp.add(mesh); this.scene.add(grp);
        return { u, mesh, base: c.speed, ampMax: c.amp, lm: 0, bs: 0, vel: c.speed, rot: i * 1.3, pulse: 0, head: 0 };
      });
      this.ringGain = 1;
    }
    _updateRings(dt, tb) {
      for (let i = 0; i < this.rings.length; i++) {
        const r = this.rings[i];
        r.lm = approach(r.lm, tb[1], 4 + i, 1.5 + i * 0.3, dt); r.bs = approach(r.bs, tb[0], 6 + i * 0.8, 2 + i * 0.3, dt);
        r.vel = approach(r.vel, r.base * (1 + r.lm * 2.2 * this.ringGain), 2 + i * 0.5, 2 + i * 0.5, dt);
        r.rot += r.vel * dt; r.mesh.rotation.z = r.rot;
        r.pulse *= Math.exp(-(2.2 + i * 0.4) * dt); r.head += dt * (4 + r.pulse * 3);
        const u = r.u; u.uTime.value = this.time; u.uAmp.value = clamp(r.bs * r.ampMax * this.ringGain, 0, r.ampMax * 1.2);
        u.uHead.value = r.head; u.uPulse.value = clamp(r.pulse, 0, 1); u.uBase.value = 0.3 + r.bs * 0.35;
      }
    }

    /* ---------- ĐIỀU PHỐI ---------- */
    _after(delay, fn) { this.sched.push({ at: this.time + delay, fn }); }
    _onBeat(I) {
      this.core.beat = Math.max(this.core.beat, I);                                     // lõi: tức thì
      this.rings.forEach((r, i) => this._after(0.04 + i * 0.035, () => { r.pulse = Math.max(r.pulse, I * (1 - i * 0.12)); r.head = 0; }));
      this._after(0.07, () => { this.spec.flash = Math.max(this.spec.flash, I); });     // phổ: sau 70 ms
      this._after(0.10, () => { this.part.beat = Math.max(this.part.beat, I * 0.8); }); // hạt: sau 100 ms
    }
    _onTrans(I) { this.bursts.push({ t0: this.time, p: I * 0.9 }); if (this.bursts.length > 4) this.bursts.shift(); }
    feed(f) {
      // Khi đang ẩn/tạm dừng render thì bỏ qua: tránh tích tụ sự kiện beat/transient không được xử lý.
      if (!this.running || this.disposed || !f || !f.b || !f.spec || !f.wave) return;
      const n = (x) => (Number.isFinite(x) ? x : 0);
      this.lastFeed = performance.now();
      for (let i = 0; i < 5; i++) this.tg.b[i] = clamp(n(f.b[i]), 0, 1);
      this.tg.rms = n(f.rms);
      for (let i = 0; i < 64; i++) this.tg.spec[i] = clamp(n(f.spec[i]) / 255, 0, 1);
      for (let i = 0; i < 32; i++) this.tg.wave[i] = clamp(n(f.wave[i]) / 128, -1, 1);
      if (f.beat > 0) this._onBeat(clamp(n(f.beat), 0, 1));
      if (f.trans > 0) this._onTrans(clamp(n(f.trans), 0, 1));
    }
    update(dt) {
      const stale = performance.now() - this.lastFeed > 600, tb = stale ? ZERO5 : this.tg.b;
      for (let i = this.sched.length - 1; i >= 0; i--) if (this.sched[i].at <= this.time) { this.sched[i].fn(); this.sched.splice(i, 1); }
      // ưu tiên theo tần số chủ đạo
      this.dom = approach(this.dom, clamp(tb[0] / (tb[0] + tb[4] + 0.05), 0, 1), 3, 3, dt);
      this.core.gain = lerp(0.75, 1.1, this.dom); this.part.gain = lerp(1.15, 0.7, this.dom);
      this.ringGain = lerp(0.8, 1.1, this.dom); this.spec.hi = lerp(1.15, 1.0, this.dom);
      this._updateCore(dt, tb); this._updateSpectrum(dt, stale); this._updateParticles(dt, tb); this._updateRings(dt, tb);
      this.camera.position.x = Math.sin(this.time * 0.2) * 0.4; this.camera.lookAt(0, -0.3, 0);
    }
    _loop(ts) {
      if (!this.running || this.disposed) return;
      this.raf = requestAnimationFrame(this._loop);
      const t = ts / 1000; let dt = this.last ? t - this.last : 0.016; this.last = t;
      if (dt > 0 && dt < 0.2) { this.fps = lerp(this.fps, 1 / dt, 0.05); this.lowFrames = this.fps < 35 ? this.lowFrames + 1 : Math.max(0, this.lowFrames - 1); }
      if (this.lowFrames > 120) this._degrade();
      dt = Math.min(Math.max(dt, 0.001), 0.05); this.time += dt;
      if (this.lost) return;
      this.update(dt); this.renderer.render(this.scene, this.camera);
    }
    _degrade() {
      this.lowFrames = 0; if (this.quality >= 3) return; this.quality++;
      if (this.quality === 1) this.dpr = 1;
      if (this.quality === 2) { this.activeN = 360; this.trailsOn = false; }
      if (this.quality === 3) { this.dpr = 0.75; this.activeN = 240; }
      this.resize(this.w, this.h);
    }
    resize(w, h) {
      this.w = Math.max(2, Math.round(w)); this.h = Math.max(2, Math.round(h));
      this.renderer.setPixelRatio(this.dpr); this.renderer.setSize(this.w, this.h, false);
      this.camera.aspect = this.w / this.h; this.camera.updateProjectionMatrix();
      this.partU.uScale.value = this.h * this.dpr * 0.092;
    }
    setActive(on) {
      if (this.disposed) return;
      if (on && !this.running) { this.running = true; this.last = 0; this.fps = 60; this.lowFrames = 0; this.sched.length = 0; this.bursts.length = 0; this.raf = requestAnimationFrame(this._loop); }
      else if (!on && this.running) { this.running = false; cancelAnimationFrame(this.raf); this.raf = 0; }
    }
    dispose() {
      if (this.disposed) return; this.setActive(false); this.disposed = true; this.sched.length = 0; this.bursts.length = 0;
      this.canvas.removeEventListener('webglcontextlost', this._onLost); this.canvas.removeEventListener('webglcontextrestored', this._onRestored);
      this.scene.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) { if (o.material.map) o.material.map.dispose(); o.material.dispose(); } });
      if (this.glowTex) this.glowTex.dispose();
      this.bars.dispose(); this.refl.dispose();
      this.renderer.dispose(); try { this.renderer.forceContextLoss(); } catch {}
    }
  }
  window.NexusVisualizer = NexusVisualizer;
})();
