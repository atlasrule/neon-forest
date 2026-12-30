// Fresh water: the stream and the tide pools, one mesh and one draw. And who lives in the pools.
import * as THREE from '../vendor/three.module.js';
import { pans } from './geology.js';
import { mat, U } from './glsl.js';
import { pieces, hidden } from './herd.js';
import { SURF, LAND, height, rng, noise2, clamp } from './world.js';

export function makeWater(scene) {
  const pos = [],
    W = [],
    F = [],
    idx = [],
    K = 8,
    add = (x, y, z, w, f) => {
      pos.push(x, y, z);
      W.push(...w);
      F.push(...f);
    };
  for (const S of LAND.streams)
    S.forEach((p, i) => {
      const a = S[Math.max(0, i - 1)],
        b = S[Math.min(S.length - 1, i + 1)],
        l = Math.hypot(b.x - a.x, b.z - a.z) || 1,
        fx = (b.x - a.x) / l,
        fz = (b.z - a.z) / l,
        w = p.w * 1.22;
      for (let k = 0; k <= K; k++) {
        const u = (k / K) * 2 - 1;
        add(p.x - fz * u * w, p.y, p.z + fx * u * w, [u, p.s, p.fall, 0], [fx, fz, w, p.d]);
        // at the falls the ribbon ends, and another begins below: what is in between is no longer a stream (geology.js)
        if (k && i && p.y - S[i - 1].y < 1) {
          const q = pos.length / 3 - 1;
          idx.push(q, q - 1, q - K - 1, q - 1, q - K - 2, q - K - 1);
        }
      }
    });
  for (const p of [...LAND.pools, ...pans()]) {
    const c = pos.length / 3,
      n = 22;
    add(p.x, p.y, p.z, [0, p.seed * 40, 0, 1], [1, 0, p.r, p.d]);
    for (let i = 0; i <= n; i++) {
      const a = (i / n) * 6.28318;
      add(p.x + Math.cos(a) * p.r * 1.2, p.y, p.z + Math.sin(a) * p.r * 1.2, [1, p.seed * 40, 0, 1], [1, 0, p.r, p.d]);
      if (i) idx.push(c, c + i + 1, c + i);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aW', new THREE.Float32BufferAttribute(W, 4));
  g.setAttribute('aF', new THREE.Float32BufferAttribute(F, 4));
  // in stretches of sixteen metres, so that what is behind you or beyond a rise costs nothing
  const parts = new Map(),
    v = new THREE.Vector3();
  for (let i = 0; i < idx.length; i += 3) {
    const k = Math.floor(pos[idx[i] * 3] / 16) + ',' + Math.floor(pos[idx[i] * 3 + 2] / 16);
    if (!parts.has(k)) parts.set(k, []);
    parts.get(k).push(idx[i], idx[i + 1], idx[i + 2]);
  }
  const cells = [...parts.values()].map((l) => {
    const B = new THREE.Box3();
    for (const i of l) B.expandByPoint(v.fromArray(pos, i * 3));
    const s = B.getBoundingSphere(new THREE.Sphere());
    return { idx: [l], c: s.center, r: s.radius + 0.5, top: B.max.y + 0.3, R: s.radius };
  });
  const m = new THREE.Mesh(
    g,
    mat(
      /* glsl */ `attribute vec4 aW,aF; varying vec3 vP; varying vec4 vW,vF;
    void main(){ vP=position; vW=aW; vF=aF; vec3 d=cameraPosition-vP; float L=length(d); vec3 p=vP+d/L*clamp(L*.03-.22,0.,min(1.1,L*.5)); gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); }`,
      SURF +
        /* glsl */ `varying vec3 vP; varying vec4 vW,vF;
    void main(){ vec3 V=cameraPosition-vP; float L=length(V); V/=L; float t=uTime, pool=vW.w, rif=smoothstep(.015,.075,vW.z)*(1.-pool);
      float e=1.-abs(vW.x), n0=texture2D(uNoise,vP.xz*.9).r, a=smoothstep(.10,.34,e+(n0-.5)*.22)*smoothstep(.2,2.4,-(shoreZ(vP.x)-vP.z)+pool*3.); if(a<.01) discard;
      vec2 f=vF.xy, g=vec2(-f.y,f.x), q=vec2(vW.x*vF.z,vW.y); float slow=1.-vW.x*vW.x*.6, v=mix(.16,.62,rif)*slow*(1.-pool), k1=fract(t*.10), k2=fract(t*.10+.5), kk=abs(k1*2.-1.);
      // the current carries the ripples along; two phases take turns, so they never stretch
      vec2 s=vec2(1.05,.72); vec4 a1=texture2D(uNoise,(q+vec2(0.,v*k1*10.))*s), a2=texture2D(uNoise,(q+vec2(0.,v*k2*10.))*s+.37), b1=texture2D(uNoise,(q+vec2(0.,v*1.3*k1*10.))*s*2.9+.2), b2=texture2D(uNoise,(q+vec2(0.,v*1.3*k2*10.))*s*2.9+.6); vec4 A=mix(a1,a2,kk), B=mix(b1,b2,kk);
      vec2 m2=(A.rb-vec2(.5,.47))*.8+(B.rb-vec2(.5,.47))*.55*(1.-smoothstep(4.,16.,L)); if(pool>.5) m2=(texture2D(uNoise,vP.xz*.7+t*vec2(.012,.009)).rb-vec2(.5,.47))*.5;
      float amp=mix(mix(.24,.55,rif),.06,pool); vec2 sl=(g*m2.x+f*m2.y)*amp; vec3 N=normalize(vec3(sl.x,1.,sl.y)), r=reflect(-V,N); r.y=max(r.y,.04);
      float hh=max(vP.y-textureLod(uHgt,wuv(vP.xz),0.).r,0.), deep=sat(hh/.34), fr=.03+.97*pow(1.-max(dot(N,V),0.),5.), seen=mix(.30,1.,smoothstep(.12,.75,textureLod(uOpen,wuv(vP.xz+r.xz/max(r.y,.12)*4.),1.2).b));
      vec3 nl=night(vP,N); float sh=gSh; vec3 sk=textureLod(uSky,skyUV(r),1.).rgb;
      vec3 c=mix(vec3(.022,.024,.022),vec3(.004,.010,.013),deep)*nl*1.5+lamps(vP,N)*.02;
#ifdef REAL
      vec3 mo=glossK(vP,N,V,mix(.14,.20,rif),.03,sh); gS=mo; gN=N;
#else
      c+=textureLod(uGlow,wuv(vP.xz),1.5).rgb*.05*(.3+fr); vec3 mo=glossK(vP,N,V,mix(.10,.17,rif),.03,sh)*seen;
#endif
      float crest=smoothstep(.30,.95,.5+dot(m2,vec2(1.9,1.4))); c+=(sk*(fr*2.4+.22)+vec3(.030,.042,.058)*(fr*.9+.18)*(.20+1.6*crest))*seen*mix(1.,.55,pool)+mo*1.25/(1.+dot(mo,vec3(.6)));
#ifdef REAL
      c+=mo-mo*1.25/(1.+dot(mo,vec3(.6)));                   // nothing holds the moon down here
#endif
      float fk=texture2D(uNoise,vP.xz*2.3+f*t*-.05).a, foam=smoothstep(.03,.10,vW.z)*(1.-pool)*smoothstep(.56,.80,A.r*.5+B.r*.5+(fk-.5)*.55+(1.-e)*.08)*(1.-.75*smoothstep(5.,18.,L)); c+=vec3(.24,.27,.30)*nl*foam*.75;
      if(pool>.5&&L<40.) c+=sparkle(vP.xz,normalize(V.xz+1e-4),abs(V.y),L,.0006,0.)*.55*step(vP.y,1.5);   // sea water glows, rain does not
      c+=rip(vP)*.10*(.3+fr); a*=mix(1.,smoothstep(.0,.035,hh),pool); finish(mistR(c,vP),a*clamp(mix(mix(.66,.94,deep),mix(.40,.88,deep),pool)+fr*.5+foam*.4,0.,1.)); }`,
      { transparent: true, depthWrite: false, side: THREE.DoubleSide },
      {},
      { WAVES: '' },
    ),
  );
  pieces(m, cells);
  let turn = 0;
  m.userData.step = (h) => {
    turn++;
    cells.forEach((c, i) => {
      if ((turn + i) % 12 === 0) c.off = hidden(h, c.c.x, c.top, c.c.z, c.R);
    });
  };
  m.renderOrder = 5.7;
  scene.add(m);
  life(scene);
  return m;
}

// anemones on the rock under the surface, small fish between them. Neither has any light of its own; a finger makes the arms fold and glow a moment
function life(scene) {
  const r = rng(616),
    A = [],
    B = [];
  for (const p of LAND.pools) {
    const n = Math.round((1 + 4 * r()) * Math.min(1.2, p.r / 0.7));
    for (let i = 0; i < n; i++) {
      const a = r() * 6.28,
        d = p.r * (0.25 + 0.5 * r()),
        x = p.x + Math.cos(a) * d,
        z = p.z + Math.sin(a) * d;
      A.push([x, height(x, z), z, 0.045 + 0.055 * r()]);
    }
    if (p.r > 0.55)
      for (let i = 0, k = (2 + r() * 4) | 0; i < k; i++) B.push([p.x, p.y - p.d * 0.42, p.z, p.r * (0.35 + 0.3 * r())]);
  }
  const inst = (pos, extra, idx, L, shade) => {
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('aA', new THREE.Float32BufferAttribute(extra, 4));
    g.setIndex(idx);
    g.setAttribute('iO', new THREE.InstancedBufferAttribute(new Float32Array(L.flat()), 4));
    g.setAttribute('iQ', new THREE.InstancedBufferAttribute(new Float32Array(L.length * 4).map(r), 4));
    g.instanceCount = L.length;
    const o = new THREE.Mesh(g, shade);
    o.frustumCulled = false;
    o.name = 'pool life';
    Object.defineProperty(o, 'visible', {
      get: () => LAND.pools.some((p) => Math.hypot(p.x - U.uHead.value.x, p.z - U.uHead.value.z) < 14 + p.r),
      set() {},
    }); // nobody home unless you are near a pool
    o.renderOrder = 3;
    scene.add(o);
    return o;
  };
  {
    const P = [],
      E = [],
      I = [],
      T = 34,
      S = 4,
      N = 5;
    for (let i = 0; i < T; i++) {
      const a = i * 2.39996,
        q = Math.sqrt((i + 0.5) / T);
      for (let j = 0; j <= S; j++)
        for (let k = 0; k < N; k++) {
          const b = P.length / 3,
            w = (k / N) * 6.28318;
          P.push(Math.cos(w), j / S, Math.sin(w));
          E.push(a, q, j / S, i / T);
          if (j) {
            const k2 = (k + 1) % N,
              c = b - k + k2;
            I.push(b - N, c - N, b, b, c - N, c);
          }
        }
    }
    inst(
      P,
      E,
      I,
      A,
      mat(
        /* glsl */ `attribute vec4 aA,iO,iQ; varying vec3 vP,vN; varying vec4 vA; varying float vT,vH;
      void main(){ float s=iO.w, t=aA.z, touch=0.; for(int i=0;i<2;i++){ vec3 h=iO.xyz-uHandP[i].xyz; touch+=exp(-dot(h,h)*26.); } touch=sat(touch*1.3); vec2 d=vec2(cos(aA.x),sin(aA.x)); float out_=aA.y*(1.-touch*.75);
        vec2 sw=vec2(sin(uTime*.55+iQ.x*40.+aA.x*1.3+t),cos(uTime*.47+iQ.y*40.+aA.x*1.7+t))*.20*t*t; vec3 c=vec3(d.x*out_*(.42+.80*t),(.35+t*(1.25-.75*aA.y))*(1.-touch*.5),d.y*out_*(.42+.80*t)); c.xz+=sw; float w=.085*(1.-.72*t)+.02;
        vP=iO.xyz+c*s+vec3(position.x,0.,position.z)*w*s; vN=normalize(vec3(position.x,.25,position.z)); vA=iQ; vT=t; vH=touch; if(distance(vP.xz,uHead.xz)>14.){ gl_Position=vec4(0.,0.,2.,1.); return; } gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.); }`,
        /* glsl */ `varying vec3 vP,vN; varying vec4 vA; varying float vT,vH;
      void main(){ vec3 N=normalize(vN), V=normalize(cameraPosition-vP); vec3 a=mix(vec3(.105,.050,.060),vec3(.060,.085,.060),step(.5,vA.z)); a=mix(a,vec3(.12,.10,.085),step(.8,vA.w)); a*=.45+.95*vT; vec3 li,bk; night2(vP,N,li,bk); vec3 c=(a*(li+lamps(vP,N))*2.6+a*(a*5.+.4)*bk*2.)*(.35+.65*vT)+pal(.80+.2*vA.x)*vH*vT*vT*.22; finish(mist(c,vP),1.); }`,
      ),
    );
  }
  if (B.length) {
    const P = [],
      E = [],
      I = [],
      S = 7,
      N = 6;
    for (let j = 0; j <= S; j++) {
      const t = j / S,
        w = Math.sin(Math.pow(t, 0.7) * 3.14159) * 0.2 + 0.012 + 0.13 * Math.pow(Math.max(0, t - 0.82) / 0.18, 1.4);
      for (let k = 0; k < N; k++) {
        const a = (k / N) * 6.28318;
        P.push(Math.cos(a) * w * (t > 0.8 ? 0.25 : 0.55), Math.sin(a) * w, t - 0.4);
        E.push(t, 0, 0, 0);
        if (j) {
          const b = P.length / 3 - 1,
            c = b - k + ((k + 1) % N);
          I.push(b - N, b, c - N, c - N, b, c);
        }
      }
    }
    inst(
      P,
      E,
      I,
      B,
      mat(
        /* glsl */ `attribute vec4 aA,iO,iQ; varying vec3 vP,vN; varying float vT;
      void main(){ vec3 e=iO.xyz-uHead; float shy=1.-smoothstep(1.0,2.4,length(e.xz)); for(int i=0;i<2;i++){ vec3 h=iO.xyz-uHandP[i].xyz; shy=max(shy,exp(-dot(h,h)*8.)); } float dir=iQ.w<.5?-1.:1., t=uTime*(.16+.10*iQ.x)+.25*sin(uTime*.31+iQ.y*30.)+iQ.z*6.283+shy*.5, a=t*dir, R=iO.w*(1.+.35*sin(uTime*.23+iQ.x*50.))*mix(1.,1.25,shy);
        vec2 c=vec2(cos(a),sin(a))*R*vec2(1.,.75+.25*iQ.y), f=normalize(vec2(-sin(a),cos(a)*(.75+.25*iQ.y))*dir), g=vec2(-f.y,f.x); vec3 p=position*.052*(.7+.6*iQ.y); float wag=sin(uTime*(6.+5.*shy)+iQ.z*30.-aA.x*4.)*.010*aA.x*aA.x; vP=vec3(iO.x+c.x-f.x*p.z+g.x*(p.x+wag),iO.y+p.y+.012*sin(uTime*.5+iQ.x*20.),iO.z+c.y-f.y*p.z+g.y*(p.x+wag)); vN=normalize(vec3(g.x*position.x*2.,position.y,g.y*position.x*2.)); vT=position.y; if(length(e.xz)>12.){ gl_Position=vec4(0.,0.,2.,1.); return; } gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.); }`,
        /* glsl */ `varying vec3 vP,vN; varying float vT;
      void main(){ vec3 N=normalize(vN), V=normalize(cameraPosition-vP); vec3 a=mix(vec3(.10,.105,.10),vec3(.030,.036,.032),smoothstep(-.06,.08,vT)); vec3 c=over(a*night(vP,N)*2.6,gloss(vP,N,V,.35,.05),.5); finish(mist(c,vP),1.); }`,
        { side: THREE.DoubleSide },
      ),
    );
  }
}
