// Small helpers for running simulations on the GPU: full-screen passes and a 2D FFT.
import * as THREE from 'three';

const scene = new THREE.Scene(), cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
const geo = new THREE.BufferGeometry();
geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
const quad = new THREE.Mesh(geo); quad.frustumCulled = false; scene.add(quad);

export function pass(renderer, material, target) {
  const ac = renderer.autoClear; renderer.autoClear = false;
  quad.material = material; renderer.setRenderTarget(target);
  const gl = renderer.getContext(); if (target) gl.invalidateFramebuffer(gl.FRAMEBUFFER, target.textures.map((_, i) => gl.COLOR_ATTACHMENT0 + i));   // every pixel is about to be replaced, so don't load the old ones. Tuned for Chrome: Safari runs this very slowly
  renderer.render(scene, cam);
  renderer.autoClear = ac;
}
export function simMaterial(fragmentShader, uniforms = {}, defines = {}) {
  return new THREE.RawShaderMaterial({
    glslVersion: THREE.GLSL3, depthTest: false, depthWrite: false, uniforms, defines,
    vertexShader: 'in vec3 position; void main(){ gl_Position = vec4(position.xy, 0., 1.); }',
    fragmentShader: `precision highp float; precision highp int; precision highp sampler2D;
      #define PI 3.14159265359
      #define G 9.81
      vec2 cmul(vec2 a, vec2 b){ return vec2(a.x*b.x-a.y*b.y, a.x*b.y+a.y*b.x); }
      vec2 waveVec(ivec2 p, int n, float L){ ivec2 m = ivec2(p.x < n/2 ? p.x : p.x-n, p.y < n/2 ? p.y : p.y-n); return vec2(m)*(2.*PI/L); }
      ${fragmentShader}`,
  });
}
export function target(n, { tiles = 1, count = 1, type = THREE.FloatType, mips = false, linear = mips, aniso = 1 } = {}) {
  return new THREE.WebGLRenderTarget(n * tiles, n, {
    count, type, format: THREE.RGBAFormat, depthBuffer: false, generateMipmaps: mips, anisotropy: aniso,
    minFilter: mips ? THREE.LinearMipmapLinearFilter : linear ? THREE.LinearFilter : THREE.NearestFilter,
    magFilter: linear ? THREE.LinearFilter : THREE.NearestFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping,
  });
}

// Stockham FFT taking up to 8 values per step, so 512 points need 3 steps instead of 9 (every step is a separate GPU pass, and passes are what cost time).
// Each RGBA texel carries two complex numbers. Several transforms can lie side by side in one wide target (tiles) and are done together.
export class FFT {
  constructor(n, count = 1) {
    this.n = n; this.count = count; this.mats = {}; this.steps = [];
    for (let left = n, s = 1; left > 1;) { const r = left % 8 === 0 && left !== 16 ? 8 : left % 4 === 0 ? 4 : 2; s *= r; left /= r; this.steps.push([r, s]); this.mats[r] ||= this.make(r); }
  }
  make(r) {
    const two = this.count > 1;
    return simMaterial(`
      uniform sampler2D t0; layout(location=0) out vec4 o0;
      ${two ? 'uniform sampler2D t1; layout(location=1) out vec4 o1;' : ''}
      uniform int uS; uniform bool uH; uniform float uSign;
      void main(){
        ivec2 g = ivec2(gl_FragCoord.xy), t = ivec2(g.x/${this.n}*${this.n},0), p = g-t; int i = uH ? p.x : p.y, hs = uS/${r}, e = (i/uS)*hs + i%hs, m = i%uS; vec4 a = vec4(0)${two ? ', b = vec4(0)' : ''}, x;
        for (int j=0;j<${r};j++) {
          int k = e+j*${this.n / r}; ivec2 q = t + (uH ? ivec2(k,p.y) : ivec2(p.x,k)); float an = uSign*2.*PI*float((m*j)%uS)/float(uS); vec2 w = vec2(cos(an), sin(an));
          x = texelFetch(t0,q,0); a += vec4(cmul(w,x.xy), cmul(w,x.zw));
          ${two ? 'x = texelFetch(t1,q,0); b += vec4(cmul(w,x.xy), cmul(w,x.zw));' : ''}
        }
        o0 = a; ${two ? 'o1 = b;' : ''}
      }`, { t0: { value: null }, t1: { value: null }, uS: { value: 2 }, uH: { value: true }, uSign: { value: 1 } });
  }
  /** transforms src; uses src/tmp as ping-pong and returns the target holding the result (always src: even pass count) */
  run(renderer, src, tmp, sign) {
    let a = src, b = tmp;
    for (const h of [true, false]) for (const [r, s] of this.steps) {
      const mat = this.mats[r], u = mat.uniforms; u.uSign.value = sign; u.uH.value = h; u.uS.value = s; u.t0.value = a.textures[0]; if (this.count > 1) u.t1.value = a.textures[1];
      pass(renderer, mat, b); [a, b] = [b, a];
    }
    return a;
  }
}
