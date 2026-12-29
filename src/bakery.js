// The bakery: materials are built as real relief once, at load, and photographed into tiling maps.
//   maps:  RG tangent normal · B height · A cavity (ambient occlusion)
import * as THREE from '../vendor/three.module.js';
import { AA, dry } from './lean.js';
import { U } from './glsl.js';
import { rng } from './world.js';

const FS = 'varying vec2 vU; void main(){ vU=uv; gl_Position=vec4(position.xy,0.,1.); }';
const LIB = /* glsl */ `
precision highp float; varying vec2 vU; uniform sampler2D uNoise;
vec2 hh(vec2 p){ vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973)); q+=dot(q,q.yzx+33.33); return fract((q.xx+q.yz)*q.zy); }
vec4 N(vec2 p){ return texture2D(uNoise,p); }
// tiling cells: x nearest, y gap to the second nearest, z cell id
vec3 cell(vec2 uv,vec2 n,float j){ vec2 p=uv*n,i=floor(p),f=p-i; float a=9.,b=9.,id=0.; for(int y=-1;y<2;y++)for(int x=-1;x<2;x++){ vec2 g=vec2(float(x),float(y)),c=mod(i+g,n),h=hh(c+n.x*3.1); vec2 d=g+.5+(h-.5)*j-f; float q=dot(d,d); if(q<a){ b=a;a=q;id=h.x; } else if(q<b) b=q; } return vec3(sqrt(a),sqrt(b)-sqrt(a),id); }
float rdg(float x){ return 1.-abs(x*2.-1.); }
`;
const HEIGHTS = {
  // long plates pulled apart by growth, cracked across, fibrous inside the cracks
  bark: /* glsl */ `float H(vec2 u){ vec2 w=(vec2(N(u*2.).r,N(u*2.+.37).r)-.5); vec2 q=u+w*vec2(.10,.05)+(vec2(N(u*vec2(6.,3.)).r,0.)-.5)*.030;
    vec3 a=cell(q,vec2(6.,2.),.95), b=cell(q+vec2(0.,.13),vec2(11.,7.),.9), c=cell(q,vec2(22.,20.),.9);
    float fur=smoothstep(.02,.42,a.y), crk=smoothstep(.0,.20,b.y), sc=smoothstep(0.,.22,c.y);
    float fib=N(u*vec2(15.,1.)+w*.3).r*.6+N(u*vec2(31.,3.)).r*.4;
    float plate=fur*(.62+.16*a.z)+fur*crk*.20*(.6+b.z*.6)+fur*crk*sc*.07;
    return plate+fib*.16*(1.2-fur*.6)+(N(u*7.).b-.5)*.05+(N(u*3.).r-.5)*.18; }`,
  // smooth skin: soft puckers, pores, a few long wrinkles
  skin: /* glsl */ `float H(vec2 u){ vec2 w=(vec2(N(u*2.).r,N(u*2.+.4).r)-.5)*.08; vec3 a=cell(u+w,vec2(26.),.95), b=cell(u+w*.6,vec2(64.),.9); float wr=rdg(N(u*vec2(3.,5.)+w).r); return .5+.20*smoothstep(0.,.5,a.x)-.10*(1.-smoothstep(0.,.18,b.x))+(N(u*4.).r-.5)*.5-.16*smoothstep(.93,1.,wr)+(N(u*5.).b-.5)*.05; }`,
  // sea-worn rock: bedding, pits, fractures
  rock: /* glsl */ `float H(vec2 u){ vec2 w=(vec2(N(u).r,N(u+.4).r)-.5)*.22; vec3 a=cell(u+w,vec2(5.),1.), b=cell(u+w*.7,vec2(17.),1.), c=cell(u+w*.3,vec2(46.),1.); float bed=N(vec2(u.x,u.y*5.)+w).r; return .35*bed+.30*smoothstep(0.,.16,a.y)*(.6+.5*a.z)+.16*smoothstep(0.,.35,b.x)*(.5+b.z)-.13*(1.-smoothstep(.05,.30,c.x))*step(.55,c.z)+N(u*3.).r*.35+(N(u*6.).b-.5)*.09; }`,
  // wind and water combed sand
  sand: /* glsl */ `float H(vec2 u){ float w=(N(u).r-.5)*1.7+(N(u*3.).r-.5)*.35; float r=.5+.5*sin((u.y*9.+w)*6.28318); r=pow(r,.7); return r*.36*(.5+.9*N(u*2.+.2).r)+(N(u*4.).r-.5)*.25+(N(u*9.).b-.5)*.16; }`,
};

export function bake(renderer) {
  const S = 1024,
    S2 = new THREE.Scene(),
    C2 = new THREE.Camera(),
    quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
  quad.frustumCulled = false;
  S2.add(quad);
  const target = (n, type, aa = 0) => {
    const t = new THREE.WebGLRenderTarget(n, n, {
      type,
      samples: aa,
      generateMipmaps: true,
      minFilter: THREE.LinearMipmapLinearFilter,
      magFilter: THREE.LinearFilter,
      wrapS: THREE.RepeatWrapping,
      wrapT: THREE.RepeatWrapping,
      anisotropy: 4,
      colorSpace: THREE.NoColorSpace,
    });
    return t;
  };
  const pass = (fs, uniforms, t) => {
    quad.material = new THREE.ShaderMaterial({
      vertexShader: FS,
      fragmentShader: LIB + fs,
      uniforms: { uNoise: U.uNoise, ...uniforms },
      depthTest: false,
      depthWrite: false,
    });
    renderer.setRenderTarget(t);
    renderer.render(S2, C2);
    renderer.setRenderTarget(null);
    quad.material.dispose();
  };
  // height field -> normal, height, multi-scale cavity
  const develop = (hTex, k, cav) => {
    const t = target(S, THREE.UnsignedByteType);
    pass(
      /* glsl */ `uniform sampler2D uH; uniform float k,cv; float h(vec2 o){ return textureLod(uH,vU+o/${S}.,0.).r; } float hl(vec2 o,float l){ return textureLod(uH,vU+o/${S}.,l).r; }
    void main(){ float c=h(vec2(0.)); vec2 g=vec2(h(vec2(1.,0.))-h(vec2(-1.,0.)),h(vec2(0.,1.))-h(vec2(0.,-1.)))*.5+vec2(hl(vec2(3.,0.),1.)-hl(vec2(-3.,0.),1.),hl(vec2(0.,3.),1.)-hl(vec2(0.,-3.),1.))*.12;
      vec3 n=normalize(vec3(-g*k,1.)); float o=0.; o+=max(0.,hl(vec2(0.),2.)-c)*1.2+max(0.,hl(vec2(0.),4.)-c)*1.1+max(0.,hl(vec2(0.),6.)-c)*.7; gl_FragColor=vec4(n.xy*.5+.5,clamp(c,0.,1.),exp(-o*cv)); }`,
      { uH: { value: hTex }, k: { value: k }, cv: { value: cav } },
      t,
    );
    dry(renderer, t);
    return t.texture;
  };
  const make = (name, k, cav) => {
    const h = target(S, THREE.HalfFloatType);
    pass(HEIGHTS[name] + 'void main(){ gl_FragColor=vec4(H(vU),0.,0.,1.); }', {}, h);
    const t = develop(h.texture, k, cav);
    h.dispose();
    return t;
  };
  U.uBark.value = make('bark', 26, 5);
  U.uSkin.value = make('skin', 20, 3);
  U.uRock.value = make('rock', 24, 4);
  U.uSand.value = make('sand', 24, 2.5);
  bakeFloor(renderer, target, develop);
  bakeLeaves(renderer);
}

// ---------- the forest floor: thousands of things fall on a 2 m tile, then it is photographed ----------
function leafBlade(nu, nv, shape) {
  // unit leaf along +x, up +y; shape(t) half width
  const p = [],
    uv = [],
    id = [];
  for (let i = 0; i <= nu; i++)
    for (let j = 0; j <= nv; j++) {
      const t = i / nu,
        v = (j / nv) * 2 - 1,
        w = shape(t);
      p.push(t, Math.abs(v) * w * 0.35 + Math.sin(t * 3) * 0.06, v * w);
      uv.push(t, v);
      if (i && j) {
        const k = i * (nv + 1) + j;
        id.push(k - nv - 2, k - nv - 1, k - 1, k - 1, k - nv - 1, k);
      }
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(id);
  g.computeVertexNormals();
  return g;
}
const oval = (t) => 0.3 * Math.pow(Math.sin(Math.PI * Math.min(1, t * 0.97 + 0.015)), 0.75) * (1 - 0.25 * t),
  lobed = (t) => oval(t) * (1.15 + 0.32 * Math.sin(t * 25)),
  lance = (t) => 0.11 * Math.pow(Math.sin(Math.PI * Math.min(1, t * 0.97 + 0.015)), 0.7);
export const leafShapes = { oval, lobed, lance };
export { leafBlade };

function bakeFloor(renderer, target, develop) {
  const r = rng(41),
    S = new THREE.Scene(),
    cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.01, 4);
  cam.position.set(0, 2, 0);
  cam.up.set(0, 0, -1);
  cam.lookAt(0, 0, 0);
  const M = new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms: { uNoise: U.uNoise, uK: { value: 0 } },
    vertexShader:
      'attribute vec4 iA; varying vec4 vA; varying vec3 vP; varying vec2 vU; void main(){ vec4 w=instanceMatrix*vec4(position,1.); vP=w.xyz; vA=iA; vU=uv; gl_Position=projectionMatrix*viewMatrix*w; }',
    fragmentShader:
      'varying vec4 vA; varying vec3 vP; varying vec2 vU; uniform sampler2D uNoise; void main(){ float h=vP.y*7.+.30, tone=vA.y, mo=0., gl=0.; if(vA.x<.5){ float vein=1.-smoothstep(0.,.10,abs(vU.y)); float sd=1.-smoothstep(0.,.35,abs(fract(vU.x*7.-abs(vU.y)*1.4)-.5)); h+=vein*.022-sd*.010; tone*=.75+.5*texture2D(uNoise,vU*vec2(.4,.12)+vA.z).r-vein*.15; float eat=texture2D(uNoise,vU*vec2(.25,.09)+vA.z).g; if(vA.w>.72&&eat<.10) discard; gl=vein*step(.93,vA.w); } else if(vA.x<1.5){ mo=1.; tone=vA.y*(.55+.6*vU.y); } else { tone=vA.y*(.7+.5*texture2D(uNoise,vP.xz*2.+vP.y).r); } gl_FragColor=vec4(h,tone,mo,gl); }',
  });
  const _m = new THREE.Matrix4(),
    _q = new THREE.Quaternion(),
    _e = new THREE.Euler(),
    _s = new THREE.Vector3(),
    _p = new THREE.Vector3();
  const heap = (geo, n, f) => {
    const mats = [],
      att = [];
    for (let i = 0; i < n; i++) {
      const o = f(i);
      for (const dx of [-2, 0, 2])
        for (const dz of [-2, 0, 2]) {
          const x = o.x + dx,
            z = o.z + dz;
          if (Math.abs(x) > 1.25 || Math.abs(z) > 1.25) continue;
          _m.compose(_p.set(x, o.y, z), _q.setFromEuler(_e.set(...o.r)), _s.set(...o.s));
          mats.push(..._m.elements);
          att.push(...o.a);
        }
    }
    const k = att.length / 4,
      m = new THREE.InstancedMesh(geo, M, k);
    m.instanceMatrix.array.set(mats);
    geo.setAttribute('iA', new THREE.InstancedBufferAttribute(new Float32Array(att), 4));
    m.frustumCulled = false;
    S.add(m);
  };
  // soil itself
  const N = 200,
    soil = new THREE.PlaneGeometry(2.02, 2.02, N, N).rotateX(-Math.PI / 2),
    nz = (() => {
      const d = U.uNoise.value.image.data;
      return (u, v) => {
        const x = ((((u * 512) | 0) % 512) + 512) % 512,
          y = ((((v * 512) | 0) % 512) + 512) % 512;
        return d[(y * 512 + x) * 4] / 255;
      };
    })();
  const land = (x, z) => (nz((x + 1) / 2, (z + 1) / 2) - 0.5) * 0.07 + (nz((x + 1) * 1.5, (z + 1) * 1.5) - 0.5) * 0.02;
  const sp = soil.attributes.position;
  for (let i = 0; i < sp.count; i++) sp.setY(i, land(sp.getX(i), sp.getZ(i)) - 0.012);
  heap(soil, 1, () => ({ x: 0, y: 0, z: 0, r: [0, 0, 0], s: [1, 1, 1], a: [2, 0.16, 0, 0] }));
  const R = () => r() * 2 - 1;
  heap(new THREE.IcosahedronGeometry(1, 3), 420, () => {
    const x = R(),
      z = R(),
      s = 0.004 + r() * r() * 0.03;
    return {
      x,
      z,
      y: land(x, z) + s * 0.1,
      r: [r() * 6, r() * 6, 0],
      s: [s * (1 + r()), s * 0.7, s],
      a: [2, 0.22 + r() * 0.35, 0, 0],
    };
  });
  heap(new THREE.CylinderGeometry(0.6, 1, 1, 9, 5).rotateZ(Math.PI / 2), 240, () => {
    const x = R(),
      z = R(),
      l = 0.06 + r() * 0.34,
      w = 0.0025 + r() * 0.006;
    return {
      x,
      z,
      y: land(x, z) + 0.012 + r() * 0.012,
      r: [r() * 6, r() * 6, R() * 0.1],
      s: [l, w, w],
      a: [2, 0.14 + r() * 0.28, 0, 0],
    };
  });
  const drop = (g, n, lo, hi) =>
    heap(g, n, () => {
      const x = R(),
        z = R(),
        s = lo + r() * (hi - lo),
        up = r() < 0.5;
      return {
        x,
        z,
        y: land(x, z) + 0.004 + r() * 0.02,
        r: [(up ? 0 : Math.PI) + R() * 0.45, r() * 6.28, R() * 0.3],
        s: [s, s * (0.5 + r()), s],
        a: [0, 0.16 + r() * r() * 0.75, r(), r()],
      };
    });
  drop(leafBlade(16, 6, oval), 900, 0.045, 0.13);
  drop(leafBlade(40, 6, lobed), 620, 0.06, 0.15);
  drop(leafBlade(12, 4, lance), 700, 0.05, 0.13);
  // moss: cushions made of thousands of little shoots
  const shoot = new THREE.ConeGeometry(1, 1, 5, 1).translate(0, 0.5, 0),
    cush = Array.from({ length: 26 }, () => ({ x: R(), z: R(), R: 0.07 + r() * 0.2, t: 0.5 + r() * 0.5 }));
  heap(shoot, 24000, (i) => {
    const c = cush[i % cush.length],
      a = r() * 6.28,
      q = Math.sqrt(r()),
      x = c.x + Math.cos(a) * q * c.R * (1 + 0.3 * Math.sin(a * 3 + c.t * 9)),
      z = c.z + Math.sin(a) * q * c.R,
      wx = ((((x + 1) % 2) + 2) % 2) - 1,
      wz = ((((z + 1) % 2) + 2) % 2) - 1;
    return {
      x: wx,
      z: wz,
      y: land(wx, wz) + 0.034 * Math.sqrt(1 - q * q * 0.98) - 0.006,
      r: [R() * 0.5, 0, R() * 0.5],
      s: [0.0035, 0.008 + r() * 0.012, 0.0035],
      a: [1, 0.5 + 0.5 * r() * c.t, 0, 0],
    };
  });
  const h = target(1024, THREE.HalfFloatType);
  renderer.setRenderTarget(h);
  renderer.setClearColor(0x4d2600, 1);
  renderer.clear();
  renderer.render(S, cam);
  renderer.setRenderTarget(null);
  renderer.setClearColor(0x010208, 1);
  U.uFloorC.value = h.texture;
  dry(renderer, h);
  U.uFloor.value = develop(h.texture, 11, 5);
  S.traverse((o) => o.geometry?.dispose());
}

// ---------- leaf sprays: modelled in 3D, then photographed into an atlas of 2 x 3 fields ----------
//   four sprays, one per foliage kind, and in the fifth field one single leaf of each kind (for the leaves you meet up close)
//   A: RG normal · B how much light passes · A coverage     B: R vein light · G tone · B depth in the spray · A which leaf
const VEINS = /* glsl */ `
  vec2 hh(vec2 p){ vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973)); q+=dot(q,q.yzx+33.33); return fract((q.xx+q.yz)*q.zy); }
  float cellGap(vec2 p){ vec2 i=floor(p),f=p-i; float a=9.,b=9.; for(int y=-1;y<2;y++)for(int x=-1;x<2;x++){ vec2 g=vec2(float(x),float(y)),d=g+.5+(hh(i+g)-.5)*.85-f; float q=dot(d,d); if(q<a){ b=a;a=q; } else if(q<b) b=q; } return sqrt(b)-sqrt(a); }
  // a leaf's plumbing: one midrib, side veins that leave it by turns and arch towards the tip, and a net between them.
  //   x height of the blade (veins sink on top, the flesh between them swells)   y midrib   z side veins   w net
  vec4 veins(vec2 u,float n,float seed){
    float s=u.y<0.?0.:.5, v=abs(u.y), mid=1.-smoothstep(.018+.03*(1.-u.x),.05+.05*(1.-u.x),v);
    float q=u.x*n+s-v*(1.55-.75*v)-.12*sin(v*5.+seed*9.), f=fract(q), e=min(f,1.-f), w=mix(.11,.035,v), sd=(1.-smoothstep(w*.45,w*1.3,e))*smoothstep(1.,.86,v)*smoothstep(.0,.05,u.x);
    float gap=cellGap(vec2(q*4.,v*7.+seed*13.)), net=1.-smoothstep(.02,.16,gap);
    float h=.55*sqrt(max(sin(3.14159*f),0.))*(1.-v*.35)+.10*smoothstep(0.,.35,gap)-.60*mid-.18*sd; return vec4(h,mid,sd,net); }`;
// f fold along the midrib · wa waves along the edge · dr how far the tip hangs · te teeth · every blade keeps its stalk
function blade(nu, nv, shape, { f = 0.3, wa = 0.03, dr = 0.16, te = 0, nt = 13 } = {}) {
  const p = [],
    uv = [],
    id = [];
  for (let i = 0; i <= nu; i++)
    for (let j = 0; j <= nv; j++) {
      const t = i / nu,
        v = (j / nv) * 2 - 1,
        a = Math.abs(v),
        x = (t * nt) % 1,
        w = shape(t) * (1 - te * (1 - x) * (t > 0.12 && t < 0.94 ? 1 : 0) * a);
      p.push(
        t + a * a * w * 0.1,
        a * w * f * (1 - 0.4 * a) + Math.sin(t * 17 + (v > 0 ? 1.4 : 0)) * wa * a * a - dr * t * t,
        v * w,
      );
      uv.push(t, v);
      if (i && j) {
        const k = i * (nv + 1) + j;
        id.push(k - nv - 2, k - nv - 1, k - 1, k - 1, k - nv - 1, k);
      }
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(id);
  g.computeVertexNormals();
  return g;
}
const stalk = (t) => 0.012 + 0.03 * Math.max(0, t - 0.05),
  pointed = (t) =>
    t < 0.1
      ? stalk(t)
      : Math.max(0.006, 0.3 * Math.pow(Math.sin(Math.PI * Math.pow((t - 0.1) / 0.9, 0.8)), 0.85) * (1 - 0.3 * t)); // widest below the middle, drawn out to a drip tip
function bakeLeaves(renderer) {
  const N = 2048,
    r = rng(99),
    scenes = [0, 1, 2, 3, 4, 5, 6, 7].map(() => new THREE.Scene()),
    R = () => r() * 2 - 1;
  const mk = (mode) =>
    new THREE.ShaderMaterial({
      side: THREE.DoubleSide,
      uniforms: { uNoise: U.uNoise },
      vertexShader:
        'attribute vec4 iA; varying vec4 vA; varying vec3 vN,vP,vT,vB; varying vec2 vU; void main(){ vec4 w=instanceMatrix*vec4(position,1.); vP=w.xyz; vA=iA; vU=uv; vN=mat3(instanceMatrix)*normal; vT=mat3(instanceMatrix)*vec3(1.,0.,0.); vB=mat3(instanceMatrix)*vec3(0.,0.,1.); gl_Position=projectionMatrix*viewMatrix*w; }',
      fragmentShader: `varying vec4 vA; varying vec3 vN,vP,vT,vB; varying vec2 vU; uniform sampler2D uNoise; ${VEINS}
      void main(){ vec3 n=normalize(vN); if(n.z<0.) n=-n; float leaf=step(vA.x,.5), needle=step(vA.w,1.5); vec4 t=texture2D(uNoise,vU*vec2(.55,.16)+vA.z*7.), t2=texture2D(uNoise,vU*vec2(1.7,.5)+vA.z*3.); vec4 k=vec4(0.);
      if(leaf>.5&&needle<.5){ k=veins(vU,vA.w,vA.z); const float e=.012; float hx=veins(vU+vec2(e,0.),vA.w,vA.z).x-k.x, hy=veins(vU+vec2(0.,e),vA.w,vA.z).x-k.x; n=normalize(n-(normalize(vT)*hx+normalize(vB)*hy)*mix(1.9,.6,smoothstep(.2,.05,abs(vU.y)))+vec3(t2.rb-.5,0.)*.10);
        // a summer of weather: something has been eating at the edges of a few of them
        float bite=texture2D(uNoise,vU*vec2(.30,.11)+vA.z*5.).g; if(fract(vA.z*17.3)>.80&&bite<.17*smoothstep(.25,.9,abs(vU.y))+.05) discard; }
      else if(leaf>.5) k.y=1.-smoothstep(.10,.5,abs(vU.y));
      float wear=smoothstep(.62,.80,t.r+.18*smoothstep(.5,1.,abs(vU.y))), old=fract(vA.z*5.7);
      ${mode ? 'gl_FragColor=vec4(clamp(k.y*.95+k.z*.62+k.w*.16,0.,1.),vA.y*(.80+.40*t2.r)*(1.-.40*wear*step(.45,old))*(1.+.22*(k.y+k.z*.7)),clamp(vP.z*2.2+.5,0.,1.),leaf>.5?.12+.76*fract(vA.z*3.1):.5);' : 'gl_FragColor=vec4(n.xy*.5+.5,leaf*(1.-k.y*.72-k.z*.36-k.w*.10)*(.74+.30*t.r)*(1.-.3*wear*step(.45,old)),1.);'} }`,
    });
  const mA = mk(0),
    mB = mk(1),
    _m = new THREE.Matrix4(),
    X = new THREE.Vector3(),
    Y = new THREE.Vector3(),
    Z = new THREE.Vector3();
  const put = (k, geo, list) => {
    const m = new THREE.InstancedMesh(geo.clone(), mA, list.length),
      a = new Float32Array(list.length * 4);
    list.forEach((o, i) => {
      // o: p, d (direction), roll, l, w, tone, veins, leaf?
      X.set(...o.d).normalize();
      Z.set(o.roll || 0, 0, 1);
      Z.addScaledVector(X, -Z.dot(X)).normalize();
      Y.crossVectors(Z, X); // blade up (+y) faces the lens (+z)
      _m.makeBasis(
        X.clone().multiplyScalar(o.l),
        Z.clone().multiplyScalar(o.w),
        Y.clone().multiplyScalar(-o.w),
      ).setPosition(...o.p);
      m.setMatrixAt(i, _m);
      a.set([o.wood ? 1 : 0, o.tone ?? 0.4 + r() * 0.6, r(), o.v || 11], i * 4);
    });
    m.geometry.setAttribute('iA', new THREE.InstancedBufferAttribute(a, 4));
    m.frustumCulled = false;
    scenes[k].add(m);
  };
  const twig = new THREE.CylinderGeometry(0.75, 1, 1, 7, 1).rotateZ(-Math.PI / 2).translate(0.5, 0, 0),
    wood = (k, pts, w0, w1) =>
      put(
        k,
        twig,
        pts.slice(1).map((p, i) => {
          const q = pts[i],
            d = [p[0] - q[0], p[1] - q[1], p[2] - q[2]],
            l = Math.hypot(...d),
            w = w0 + ((w1 - w0) * i) / pts.length;
          return { p: q, d, l: l * 1.05, w, wood: 1, tone: 0.35 };
        }),
      );
  const stem = (x, y, a, L, n, wob, f) => {
    const p = [[x, y, 0]];
    for (let i = 0; i < n; i++) {
      a += R() * wob;
      x += (Math.cos(a) * L) / n;
      y += (Math.sin(a) * L) / n;
      p.push([x, y, 0]);
      f?.(x, y, a, (i + 1) / n, i);
    }
    return p;
  };
  {
    // broad leaves, spiral phyllotaxy, side shoots
    const L = [],
      bl = blade(52, 8, (t) => pointed(t) * 1.15, { te: 0.13 }),
      go = (x, y, a, len, lv) => {
        const p = stem(x, y, a, len, 11, 0.12, (x, y, a, t, i) => {
          const s = i % 2 ? 1 : -1;
          if (!lv && i > 0 && i < 8 && i % 2) go(x, y, a - s * 0.85, len * (0.56 - 0.03 * i), 1);
          const n = lv ? 1 : 1;
          for (let k = 0; k < n; k++)
            L.push({
              p: [x, y, R() * 0.03],
              d: [Math.cos(a + s * (0.7 + r() * 0.5)), Math.sin(a + s * (0.7 + r() * 0.5)), R() * 0.6],
              roll: R() * 1.0,
              l: (0.23 + r() * 0.11) * (1 - 0.3 * t),
              w: (0.2 + r() * 0.08) * (1 - 0.25 * t),
              v: 9,
            });
        });
        wood(0, p, lv ? 0.0032 : 0.006, 0.0018);
        const e = p[p.length - 1];
        L.push({ p: e, d: [Math.cos(a), Math.sin(a), 0.2], roll: R() * 0.4, l: 0.24, w: 0.21, v: 9 });
      };
    go(0, -0.97, 1.57, 1.62, 0);
    put(0, bl, L);
  }
  {
    // willow: long blades trailing from three threads
    const L = [];
    for (let s = 0; s < 3; s++)
      wood(
        1,
        stem((s - 1) * 0.3, -0.97, 1.57 + (s - 1) * 0.1, 1.82, 30, 0.05, (x, y, a, t, i) => {
          for (const q of [1, -1])
            if (r() < 0.66)
              L.push({
                p: [x, y, R() * 0.02],
                d: [Math.cos(a + q * (0.35 + r() * 0.35)), Math.sin(a + q * (0.35 + r() * 0.35)), R() * 0.4],
                roll: R() * 1.2,
                l: (0.19 + r() * 0.11) * (1 - 0.35 * t),
                w: 0.11 + r() * 0.05,
                v: 17,
              });
        }),
        0.0045,
        0.0015,
      );
    put(
      1,
      blade(20, 4, (t) => lance(t) * 1.5, { f: 0.4, wa: 0.01, dr: 0.1 }),
      L,
    );
  }
  {
    // conifer: needles all round the shoot
    const L = [],
      go = (x, y, a, len, lv) =>
        wood(
          2,
          stem(x, y, a, len, lv ? 34 : 60, 0.035, (x, y, a, t, i) => {
            for (let k = 0; k < 5; k++) {
              const s = k % 2 ? 1 : -1,
                b = a + s * (0.45 + r() * 0.75),
                z = R() * 0.9;
              L.push({
                p: [x, y, 0],
                d: [Math.cos(b), Math.sin(b), z],
                l: (0.075 + r() * 0.03) * (1 - 0.45 * t * t),
                w: 0.03,
                v: 1,
              });
            }
            if (!lv && i % 6 === 3 && i < 52)
              go(x, y, a + (i % 12 === 3 ? 1 : -1) * (0.8 + R() * 0.1), len * (0.5 - 0.0065 * i), 1);
          }),
          lv ? 0.0045 : 0.008,
          0.002,
        );
    go(0, -0.97, 1.57, 1.86, 0);
    put(
      2,
      leafBlade(3, 2, (t) => 0.1 * (1 - t * t * 0.9)),
      L,
    );
  }
  {
    // fiddle: fronds that finish as spirals
    const L = [],
      go = (x, y, a, len, d, lv) => {
        const p = [[x, y, 0]],
          n = 54;
        for (let i = 0; i < n; i++) {
          const t = i / n;
          a += d * (0.008 + 0.27 * t * t * t);
          const s = (len / n) * (1 - 0.6 * t);
          x += Math.cos(a) * s;
          y += Math.sin(a) * s;
          p.push([x, y, lv * 0.02]);
          if (i > 1)
            for (const q of [1, -1])
              L.push({
                p: [x, y, 0],
                d: [Math.cos(a + q * 1.15), Math.sin(a + q * 1.15), 0.25 + R() * 0.2],
                roll: R() * 0.3,
                l: (q === d ? 0.55 : 1) * (lv ? 0.085 : 0.13) * (1 - t * 0.78),
                w: (lv ? 0.06 : 0.085) * (1 - t * 0.7),
                v: 7,
              });
          if (!lv && i % 8 === 5 && i < 40)
            go(x, y, a + (i % 16 === 5 ? 1 : -1) * 0.85, len * 0.36, i % 16 === 5 ? -1 : 1, 1);
        }
        wood(3, p, lv ? 0.005 : 0.01, 0.003);
      };
    go(-0.12, -0.97, 1.66, 2.35, -1, 0);
    put(
      3,
      blade(12, 6, (t) => oval(t) * 1.4, { f: 0.35, dr: 0.08 }),
      L,
    );
  }
  [[pointed, 1.35, 11, 0.15], [(t) => lance(t) * 1.5, 1.5, 17, 0], null, [(t) => oval(t) * 1.2, 1.35, 9, 0.05]].forEach(
    (q, i) =>
      put(
        4 + i,
        q
          ? blade(90, 14, q[0], { te: q[3], f: 0.22, dr: 0.05, wa: 0.015 })
          : leafBlade(3, 2, (t) => 0.1 * (1 - t * t * 0.9)),
        q
          ? [{ p: [0, -0.97, 0], d: [0, 1, 0], l: 1.94, w: 1.9 * q[1], v: q[2], tone: 0.72 }]
          : Array.from({ length: 70 }, (_, k) => {
              const y = -0.95 + (k / 70) * 1.6,
                a = 1.57 + (k % 2 ? 1 : -1) * (0.45 + r() * 0.7);
              return { p: [0, y, 0], d: [Math.cos(a), Math.sin(a), R() * 0.8], l: 0.42, w: 0.2, v: 1 };
            }),
      ),
  );
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.01, 6);
  cam.position.z = 3;
  const old = renderer.getViewport(new THREE.Vector4());
  const shoot = (mode, clear, a) => {
    const t = new THREE.WebGLRenderTarget(N, N * 1.5, {
        samples: AA,
        generateMipmaps: true,
        minFilter: THREE.LinearMipmapLinearFilter,
        magFilter: THREE.LinearFilter,
        anisotropy: 4,
      }),
      h = N / 2;
    t.scissorTest = true;
    renderer.autoClear = false;
    scenes.forEach((s, i) => {
      s.children.forEach((m) => (m.material = mode ? mB : mA));
      const q = i < 4 ? [(i % 2) * h, (i >> 1) * h, h] : [((i % 2) * h) / 2, N + (((i - 4) >> 1) * h) / 2, h / 2];
      t.viewport.set(q[0], q[1], q[2], q[2]);
      t.scissor.set(q[0], q[1], q[2], q[2]);
      renderer.setRenderTarget(t);
      renderer.setClearColor(clear, a);
      renderer.clear();
      renderer.render(s, cam);
    });
    renderer.setRenderTarget(null);
    renderer.autoClear = true;
    dry(renderer, t);
    return t.texture;
  };
  U.uLeafA.value = shoot(0, new THREE.Color().setRGB(0.5, 0.5, 0.55, THREE.LinearSRGBColorSpace), 0);
  U.uLeafB.value = shoot(1, new THREE.Color().setRGB(0.1, 0.32, 0.5, THREE.LinearSRGBColorSpace), 0.5);
  renderer.setClearColor(0x010208, 1);
  renderer.setViewport(old);
  scenes.forEach((s) => s.children.forEach((m) => m.geometry.dispose()));
}
