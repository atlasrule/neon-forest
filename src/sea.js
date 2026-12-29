// Surf with real shoaling physics, and the things that live under it.
import * as THREE from '../vendor/three.module.js';
import { pieces, blocks, seaHidden } from './herd.js';
import { mat, U } from './glsl.js';
import { rng, lerp, clamp, sstep, SURF, WALK, shoreZ, seaward, height, surfJS, swashJS, Field } from './world.js';

const SEA =
  SURF +
  /* glsl */ `
vec3 swell(vec2 p,float t,float k){
  vec3 o=vec3(0.);
  vec2 d=normalize(vec2(.25,1.)); float w=.21,a=.20; float f=dot(d,p)*w-t*1.43; o+=vec3(d.x*cos(f)*.6,sin(f),d.y*cos(f)*.6)*a;
  d=normalize(vec2(-.6,1.)); w=.42;a=.09; f=dot(d,p)*w-t*2.03+1.; o+=vec3(d.x*cos(f)*.6,sin(f),d.y*cos(f)*.6)*a;
  d=normalize(vec2(.9,.8)); w=.95;a=.034; f=dot(d,p)*w-t*3.05+2.; o+=vec3(d.x*cos(f)*.6,sin(f),d.y*cos(f)*.6)*a;
  return o*k;
}
float seaY(float x,float s,float t){
  float w=surf(x,s,t).x*smoothstep(0.,3.2,s);
  return w+swash(x,t).x*(1.-smoothstep(-1.,5.,s))+uTide;
}
`;
export function seaHeight(x, z, t) {
  const s = seaward(x, z),
    k = sstep(6, 45, s),
    sw = (dx, dz, w, a, sp, o) => {
      const l = Math.hypot(dx, dz);
      return a * Math.sin(((dx * x + dz * z) / l) * w - t * sp + o);
    };
  return (
    surfJS(x, s, t).y * sstep(0, 3.2, s) +
    swashJS(x, t).y * (1 - sstep(-1, 5, s)) +
    k * (sw(0.25, 1, 0.21, 0.2, 1.43, 0) + sw(-0.6, 1, 0.42, 0.09, 2.03, 1) + sw(0.9, 0.8, 0.95, 0.034, 3.05, 2)) +
    U.uTide.value
  );
}

// a sheet of water, finest where you are likely to look: rows[j] is how far row j lies out to sea
function sheet(rows) {
  const nx = 150,
    ns = rows.length - 1,
    pos = [],
    idx = [];
  for (const s of rows)
    for (let i = 0; i <= nx; i++) {
      const a = (i / nx) * 2 - 1;
      pos.push(Math.sign(a) * (Math.abs(a) * 52 + Math.pow(Math.abs(a), 4) * 330), 0, s);
    }
  for (let j = 0; j < ns; j++)
    for (let i = 0; i < nx; i++) {
      const a = j * (nx + 1) + i,
        b = a + nx + 1;
      idx.push(a, a + 1, b, b, a + 1, b + 1);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  return g;
}
const ROW = 0.45; // metres between rows close to a swimmer
export function makeWater(scene) {
  // one sheet is fixed to the beach. Far out a second takes its place, whose fine middle travels with you
  const beach = sheet(Array.from({ length: 136 }, (_, j) => -7 + (j / 135) * 42 + Math.pow(j / 135, 5) * 430)),
    open = sheet(
      Array.from({ length: 191 }, (_, j) => {
        const a = (j - 90) / 90;
        return a * 90 * ROW + Math.sign(a) * Math.pow(Math.abs(a), 4) * (a < 0 ? 165 : 280);
      }),
    ),
    from = { value: 0 };
  const m = new THREE.Mesh(
    beach,
    mat(
      SEA +
        /* glsl */ `
    uniform float uFrom; varying vec3 vP, vN; varying vec2 vS;
    void main(){
      float x=position.x+floor(uHead.x/.6933+.5)*.6933, s=max(position.z+uFrom,-7.), t=uTime; float z=shoreZ(x)-s;
      float k=smoothstep(6.,45.,s);
      float e=.12+s*.006; float y0=seaY(x,s,t), ys=seaY(x,s+e,t), yx=seaY(x+e*2.,s,t);
      vec2 p=vec2(x,z); vec3 g0=swell(p,t,k), g1=swell(p+vec2(e*2.,0.),t,k), g2=swell(p-vec2(0.,e),t,k);
      vec3 P=vec3(x,y0,z)+g0;
      float bx=shoreZ(x+e*2.)-shoreZ(x);
      vec3 X=vec3(e*2.,yx-y0,bx)+(g1-g0), S=vec3(0.,ys-y0,-e)+(g2-g0);
      vN=normalize(cross(X,S)); if(vN.y<0.) vN=-vN;
      vP=P; vS=vec2(x,s); gl_Position=projectionMatrix*viewMatrix*vec4(P,1.);
    }`,
      SEA +
        /* glsl */ `
    varying vec3 vP, vN; varying vec2 vS;
    void main(){
      float x=vS.x, s=vS.y, t=uTime;
      vec3 V=cameraPosition-vP; float L=length(V); V/=L;
      if(uSub.y>.5){ // from below: the whole sky pressed into one round window, and around it a mirror of the deep
        float nr=1./(1.+L*.12); vec2 sl=((texture2D(uNoise,vP.xz*.16+t*vec2(.012,.030)).rb-.47)*.50+(texture2D(uNoise,vP.xz*.43+t*vec2(-.021,.038)).br-.47)*.42+(texture2D(uNoise,vP.xz*1.3+t*vec2(.03,.05)).rb-.47)*.26)*(.35+.65*nr);
        vec3 N=normalize(vN+vec3(sl.x,0.,sl.y)), r=-V, T=refract(r,-N,1.333), c=brine(reflect(r,-N))*1.05; float ci=max(dot(r,N),0.), k=smoothstep(.665,.80,ci);
        if(k>0.){ float md=max(dot(T,uMoon),0.); vec3 sk=textureLod(uSky,skyUV(T),2.).rgb*1.6+MOON*uMoonS*(pow(md,260.)*.9+pow(md,26.)*.10); c=mix(c,sk*vec3(.62,.95,1.)+vec3(.002,.010,.012),k); }
        c+=vec3(.05,.10,.11)*uMoonS*exp(-pow((ci-.70)*16.,2.))*.35;                        // the bright rim of the window
        vec3 sf=surf(x,s,t); c=mix(c,vec3(.030,.055,.062)*(.4+uMoonK),clamp(sf.y*.7,0.,.8)); c+=rip(vP)*.05;
        finish(mist (c,vP),1.); return; }
      float ground=textureLod(uHgt,wuv(vP.xz),0.).r; if(max(abs(vP.x),abs(vP.z))>239.) ground=-6.;
      float dep=vP.y-ground; if(dep<.002) discard;
      vec3 sf=surf(x,s,t);
      // ripples ride the long waves, and blur away with distance
      float nr=1./(1.+L*.055);
      vec2 wv=(texture2D(uNoise,vP.xz*.021+t*.002).rg-.5)*1.6; vec4 a=texture2D(uNoise,vP.xz*.16+wv+t*vec2(.012,.030)), b=texture2D(uNoise,vP.xz*.43+t*vec2(-.021,.038)), c0=texture2D(uNoise,vP.xz*1.3+t*vec2(.03,.05));
      vec2 sl=(a.rb-.47)*.30+(b.br-.47)*.20+(c0.rb-.47)*.13;
      vec3 N=normalize(vN+vec3(sl.x,0.,sl.y)*mix(.30,1.,smoothstep(.0,1.2,dep))*(.25+.75*nr));
      float nv=max(dot(N,V),0.); float fr=.02+.98*pow(1.-nv,5.); fr*=mix(1.,.72,smoothstep(10.,80.,L));
      vec3 R=reflect(-V,N); R.y=abs(R.y)+.02;
      vec3 sky=textureLod(uSky,skyUV(normalize(R)),1.5+2.*(1.-nr)).rgb;
      vec3 deep=mix(vec3(.004,.020,.028),vec3(.0015,.006,.013),smoothstep(.2,3.,dep));
      float crest=smoothstep(-.02,.42,sf.x)*smoothstep(1.,6.,s)*(1.-.9*smoothstep(30.,70.,s));   // light shines through a thin crest, not through the broad backs of the open sea
      vec3 c=deep+vec3(.006,.075,.085)*crest*(.4+.6*max(dot(-V,uMoon)*.5+.5,0.));
      c=mix(c,sky*1.15,fr);
#ifdef REAL
      gS=sky*1.15*fr; gN=N; gF=fr;
#endif
      // moon road
      vec2 mh=normalize(uMoon.xz), rh=normalize(R.xz+1e-5); float az=1.-dot(mh,rh), el=R.y-uMoon.y;
      float road=exp(-az*mix(90.,48.,nr)-el*el*2.6)*step(0.,dot(mh,rh));
      // a glint is a facet of water tilted just so that it throws the moon at the eye; far off they melt into a sheen
      vec4 gl=texture2D(uNoise,vP.xz*2.7+t*vec2(-.07,.06),.7); vec3 H=normalize(V+uMoon); vec2 fd=N.xz/max(N.y,.2)+(c0.rb-.47)*.22+(gl.rb-.47)*.26-H.xz/max(H.y,.05); float ff=smoothstep(2.,38.,L), fs=.0012+.046*ff, glint=exp(-dot(fd,fd)/fs)*mix(.60,.15,ff)*smoothstep(.80,.96,vN.y)*(.45+.8*gl.g);
      c+=vec3(.95,.92,.82)*(glint*(1.-.8*min(sf.y,1.))+road*.012)*.70*smoothstep(-.03,.12,uMoon.y);
      // breaking light: plankton fire wherever water is torn
      float web=1.-smoothstep(.02,.26,texture2D(uNoise,vP.xz*.30+vec2(0.,t*.05)+sl*.12).g);
      float web2=1.-smoothstep(.03,.30,texture2D(uNoise,vP.xz*.85+vec2(t*.02,t*.07)).g);
      float lace=clamp(web*.75+web2*.45*nr,0.,1.);
      float fo=sf.y; float solid=smoothstep(.55,1.05,fo+lace*.35)*.8;
      float foam=clamp(fo*lace*1.25+solid*fo,0.,1.2);
      vec2 sw=swash(x,t);
      float edge=exp(-dep*26.)*(1.-smoothstep(1.,4.,s))*(.35+.65*(1.-sw.y));
      foam+=edge*(.35+.65*lace)*.85;
      vec3 bio=mix(vec3(.01,.24,.85),vec3(.05,.80,.95),clamp(foam,0.,1.));
      float zone=.35+.65*smoothstep(.40,.62,texture2D(uNoise,vec2(x*.011,t*.004)).r+.12*uDream+.10*uTrip+.08*uAud.x);
      c+=bio*foam*(.012+.050*zone*(.6+.8*c0.r));                    // foam is foam: white in the moon, with only a breath of blue in it
      c+=vec3(.16,.19,.24)*foam*(.45+.9*lace)*(.35+.55*uMoonK);
      float stir=0.;
      
      
      // whatever moves in the water wakes it
      float me=length(vP.xz-uHead.xz); float wk=exp(-me*me*1.3)*(.5+.5*sin(me*16.-t*7.));
      for(int i=0;i<2;i++){ vec3 q=vP-uHandP[i].xyz; wk+=exp(-dot(q,q)*9.)*(.6+.4*sin(length(q)*40.-t*12.)); }
      stir=wk;
      if(uTrip>.01){ float hb=heart(vP), w3=1.-smoothstep(.0,.20,texture2D(uNoise,vP.xz*.085+sl*.05+vec2(t*.006,-t*.004)).g); c+=mix(vec3(.05,.55,.85),vec3(.55,.16,.85),.5+.5*sin(vP.x*.09+vP.z*.13+t*.05))*(w3*(.05+.42*hb)+web*.10*hb)*(1.-fr)*uTrip*uTripG*exp(-L*.025); }   // the net goes on under the sea
      c+=rip(vP)*(.04+.25*lace+.08*crest);
      c+=lamps(vP,N)*vec3(.12,.2,.24);
      float al=clamp(smoothstep(0.,.55,dep)*.78+fr*.5+foam*.6+.22,0.,1.); al=mix(al,1.,smoothstep(1.,2.4,dep));
      // the glowing dust on the bed, seen through moving water
      float bed=smoothstep(1.55,.45,dep)*smoothstep(.0,.03,dep); if(bed>.01&&L<70.){ vec3 D=refract(-V,vec3(0.,1.,0.),.75); vec2 bx=vP.xz+D.xz*dep/max(-D.y,.3)+(textureLod(uNoise,vP.xz*.19+t*vec2(.013,-.021),3.).rb-.5)*min(dep,.8)*.16; c+=sparkle(bx,normalize(V.xz+1e-4),max(-D.y*.55,V.y),L,.0010+.0028*dep,stir+sf.y*.9)*bed*exp(-dep*.8)*(1.-fr)*(1.-min(foam,.8))/max(al,.25); }
      vec3 m=mistW(c,vP);
      finish(m,al*smoothstep(0.,.03,dep));
    }`,
      { transparent: true, depthWrite: false, side: THREE.DoubleSide },
      { uFrom: from },
      { WAVES: '' },
    ),
  );
  // cut into blocks, so that what is behind you, or behind the dunes, costs nothing
  const sheets = new Map(
    [beach, open].map((g) => {
      m.geometry = g;
      const p = g.attributes.position.array,
        ns = p.length / 3 / 151 - 1,
        L = blocks(g.index.array, 150, ns, 10, 6).map((l) => {
          let [a, b, c, d] = [1e9, -1e9, 1e9, -1e9];
          for (const i of l) {
            a = Math.min(a, p[i * 3]);
            b = Math.max(b, p[i * 3]);
            c = Math.min(c, p[i * 3 + 2]);
            d = Math.max(d, p[i * 3 + 2]);
          }
          return { idx: [l], c: new THREE.Vector3(), r: 0, box: [a, b, c, d] };
        });
      pieces(m, L);
      return [g, [L, m.onBeforeRender]];
    }),
  );
  m.geometry = beach;
  const last = new THREE.Vector3(1e9, 0, 0);
  m.userData.step = (h) => {
    if (last.distanceToSquared(h) > 0.25) {
      last.copy(h);
      m.userData.hid = seaHidden(h);
    }
    const s = seaward(h.x, h.z),
      out = s > (m.geometry === open ? 21 : 24);
    m.geometry = out ? open : beach;
    from.value = out ? Math.round(s / ROW) * ROW : 0;
    const [L, go] = sheets.get(m.geometry);
    m.onBeforeRender = go;
    for (const o of L) {
      const [a, b, c, d] = o.box,
        s0 = Math.max(c + from.value, -7),
        s1 = Math.max(d + from.value, -7),
        x = h.x + (a + b) / 2;
      o.c.set(x, 0, -13 - (s0 + s1) / 2);
      o.r = Math.hypot((b - a) / 2, (s1 - s0) / 2 + 3.7) + 2.5; // the shore swings by 3.7 m, waves and snapping take the rest
    }
  };
  m.renderOrder = 10;
  scene.add(m);
  return m;
}

// Light from below the surface: dims with depth and with how flat you look at the water
const SUB =
  SEA +
  /* glsl */ `
// the real, moving surface above a point, not one flat level
float roof(vec2 p){ float s=shoreZ(p.x)-p.y; return seaY(p.x,s,uTime)+swell(p,uTime,smoothstep(6.,45.,s)).y; }
// Water bends light: seen from the air a deep thing looks shallow, and at a low angle it is pressed flat into the water. Returns how much light gets out.
float sunk(inout vec3 p){ float top=roof(p.xz), d=max(top-p.y,.04); vec3 v=cameraPosition-vec3(p.x,top,p.z); float L=length(v), c=clamp(v.y/L,.0,1.); if(v.y<0.) { p.y=top-d; return exp(-d*.5); }
  float ct=sqrt(1.-(1.-c*c)/1.777); p.y=top-max(d*clamp(.75*pow(c/ct,1.5)*1.6,.13,.75),.03); float fr=pow(1.-c,5.);
  { vec2 wb=textureLod(uNoise,p.xz*.33+uTime*vec2(.021,-.034),0.).rb-.47; p.xz+=wb*min(d,1.2)*.42; }   // and the ripples bend it to and fro
  vec2 q=p.xz*.55+uTime*vec2(.03,.05); float rp=textureLod(uNoise,q,0.).r*.6+textureLod(uNoise,q*2.7+.3,0.).b*.4; return exp(-d/ct*.55)*(1.-fr)*(.45+1.1*smoothstep(.30,.68,rp)); }
`;

// ---------- jellyfish: a bell with thickness, frilled arms, threads. They live in the water and stay there ----------
function jellyGeo(lod) {
  const pos = [],
    aA = [],
    idx = [],
    S = [72, 26][lod],
    m = [26, 9][lod],
    quad = (b, w, j, i) => {
      const k = b + j * w + i;
      idx.push(k - w - 1, k - w, k - 1, k - 1, k - w, k);
    };
  // outer bell, then folded under to an inner one; the margin is scalloped into lappets
  for (const inn of [0, 1]) {
    const b = pos.length / 3;
    for (let j = 0; j <= m; j++)
      for (let i = 0; i <= S; i++) {
        const t = j / m,
          a = (i / S) * 6.28318,
          th = t * 1.95,
          lap = Math.pow(t, 9) * 0.1 * Math.abs(Math.cos(a * 8));
        const r =
            Math.sin(Math.min(th, 1.62)) *
            (1 - 0.3 * Math.max(0, th - 1.62)) *
            (1 + 0.022 * t * Math.cos(a * 16)) *
            (inn ? 0.9 - 0.04 * (1 - t) : 1),
          y = Math.cos(th) * 0.78 - lap;
        pos.push(Math.cos(a) * r, inn ? y * 0.74 - 0.04 : y, Math.sin(a) * r);
        aA.push(inn ? 0.25 : 0, t, a, 0);
        if (j && i) quad(b, S + 1, j, i);
      }
  }
  const r = rng(3);
  // threads (always turned to you in the shader)
  const T = [32, 16][lod],
    tn = [26, 9][lod];
  for (let k = 0; k < T; k++) {
    const a = ((k + r() * 0.5) / T) * 6.283,
      L = 1.7 + r() * r() * 2.6,
      b = pos.length / 3;
    for (let j = 0; j <= tn; j++)
      for (const u of [0, 1]) {
        const t = j / tn;
        pos.push(Math.cos(a) * 0.9, -0.22 - t * L, Math.sin(a) * 0.9);
        aA.push(1, t, a + k * 20, u * 2 - 1);
        if (j && u) quad(b, 2, j, u);
      }
  }
  // mouth arms: long curtains whose edges are longer than their middles, so they ruffle
  const A = 4,
    an = [40, 12][lod],
    aw = [6, 2][lod];
  for (let k = 0; k < A; k++) {
    const a = (k / A) * 6.283 + 0.3,
      L = 1.9 + r() * 0.7,
      b = pos.length / 3;
    for (let j = 0; j <= an; j++)
      for (let i = 0; i <= aw; i++) {
        const t = j / an,
          u = (i / aw) * 2 - 1,
          w = (0.2 * Math.pow(1 - t, 0.7) + 0.02) * (1 + 0.15 * Math.sin(t * 30 + k)),
          f = u * u * Math.sin(t * 34 * (1 + 0.1 * u) + k * 2 + (u > 0 ? 1.5 : 0)) * w * 0.75,
          R = 0.16 + 0.1 * t;
        pos.push(
          Math.cos(a) * (R + f) - Math.sin(a) * u * w,
          -0.02 - t * L,
          Math.sin(a) * (R + f) + Math.cos(a) * u * w,
        );
        aA.push(2, t, a, u);
        if (j && i) quad(b, aw + 1, j, i);
      }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aA', new THREE.Float32BufferAttribute(aA, 4));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
const jellyMat = () =>
  mat(
    SUB +
      /* glsl */ `
  attribute vec4 aA,iA,iB; varying vec3 vP,vN,vR; varying vec4 vA,vI; varying float vF;
  // the bell: a quick squeeze, a long glide
  float squeeze(float x){ x=fract(x/6.28318); return smoothstep(0.,.22,x)*(1.-smoothstep(.22,1.,x)); }
  void main(){ vec3 p=position; float ph=iB.x; float pu=squeeze(ph), k=aA.y*aA.y;
    if(aA.x<.5){ float e=squeeze(ph-k*.7); p.xz*=1.-.30*k*e+.06*k; p.y*=1.+.14*pu; p.y-=.06*k*k*(1.-e)*sin(aA.z*8.+uTime*.6); }
    else { float t=aA.y; p.xz*=1.-.30*squeeze(ph-.7)*(1.-t)*step(aA.x,1.5); float lag=ph-t*3.6; vec2 w=vec2(sin(lag*.5+aA.z*1.3),cos(lag*.43+aA.z*.9))*t*t*(aA.x>1.5?.22:.42)+vec2(sin(t*7.-uTime*.5+aA.z),cos(t*6.-uTime*.4+aA.z*2.))*t*.07; p.xz+=w; p.y*=.95+.09*squeeze(lag); }
    vec4 w=instanceMatrix*vec4(p,1.); 
    if(aA.x>.5&&aA.x<1.5){ vec3 v=cameraPosition-w.xyz; float L=length(v); vec3 up=normalize(instanceMatrix[1].xyz); w.xyz+=normalize(cross(up,v/L)+1e-4)*aA.w*max(.010*length(instanceMatrix[1].xyz)*(1.-aA.y*.75),L*.0007); }
    float seen=sunk(w.xyz);                                    // nothing of it ever leaves the water
    vP=w.xyz; vN=normalize(mat3(instanceMatrix)*normal); vA=aA; vI=iA; vF=seen; vR=rip(vP); gl_Position=projectionMatrix*viewMatrix*w; }`,
    /* glsl */ `
  varying vec3 vP,vN,vR; varying vec4 vA,vI; varying float vF;
  vec3 gls(float h){ return mix(vec3(.30,.37,.44),pal(h),.07)*(.22+.55*uMoonK); }          // clear jelly has no light of its own: it only gathers the moon's
  void main(){ vec3 V=cameraPosition-vP; float L=length(V); V/=L; float nv=abs(dot(normalize(vN),V)); vec3 c; float hue=vI.x, ex=vI.z, near=1.-smoothstep(4.,18.,L);
    vec4 n=texture2D(uNoise,vec2(cos(vA.z),sin(vA.z))*vA.y*.35+vI.y);
    if(vA.x<.5){ float in_=step(.1,vA.x), rim=pow(1.-nv,2.6);
      float canal=pow(.5+.5*cos(vA.z*16.+n.r*1.5*vA.y),24.)*smoothstep(.12,.4,vA.y), net=smoothstep(.75,1.,n.a)*smoothstep(.45,.8,vA.y), ring=smoothstep(.90,.985,vA.y);
      vec2 g=vec2(cos(vA.z*2.+.8),0.); float q=length(vec2((vA.y-.27)*6.,(1.-g.x*g.x)*1.5)); float org=smoothstep(.95,.78,q)*smoothstep(.45,.70,q);   // four horseshoes
      c=gls(hue)*(.020+.26*rim+.07*canal+.05*net+.15*ring)*(in_>.5?.55:1.)+gls(hue+.14)*org*.22*in_; c+=mix(vec3(.06,.08,.12),gls(hue)*.1,.4)*(.3+.7*n.r)*.35; }
    else if(vA.x<1.5){ float bead=pow(.5+.5*sin(vA.y*60.+vA.z*9.),4.); c=gls(hue+.05*vA.y)*(.07+.12*bead)*(1.-vA.y); }
    else { float ed=smoothstep(.6,1.,abs(vA.w)); c=gls(hue+.10)*(.045+.10*ed+.05*n.b+.08*pow(1.-nv,2.))*pow(1.-vA.y,.7); }
    c*=.55+.45*near+ex*.25; c+=vR*.03;
    if(V.y>0.){ // from above you see it through moving water: outlines dissolve, light gathers and parts in the ripples
      float flat_=1.-smoothstep(.12,.62,V.y); vec4 r1=texture2D(uNoise,vP.xz*vec2(.55,.9)+uTime*vec2(.035,-.05)), r2=texture2D(uNoise,vP.xz*vec2(1.5,2.4)-uTime*vec2(.05,.03));
      c*=mix(1.,.62,flat_); float rp=smoothstep(.26,.66,r1.r*.6+r2.b*.4); vec3 body=gls(hue+.05*vA.x)*(vA.x<.5?.075*(1.-.75*smoothstep(.35,1.,vA.y)):.03*(1.-vA.y)); c=mix(c,body*(.8+ex),.35+.55*flat_)*mix(1.,.15+1.45*rp,.45+.5*flat_)*(1.-(vA.x<.5?smoothstep(.55,1.,vA.y)*.8*flat_:0.)); }
    finish(c*mix(.17,.30,uSub.y)*vF*exp(-L*mix(.022,.15,uSub.y)),1.); }`,
    { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide },
  );

// ---------- fish ----------
function makeFish(scene, sch, near) {
  const n = 320,
    g = new THREE.InstancedBufferGeometry();
  const fp = [],
    fi = [],
    R = 7,
    C = 6;
  for (let j = 0; j <= R; j++)
    for (let i = 0; i < C; i++) {
      const t = j / R,
        a = (i / C) * 6.28318,
        h = 0.3 * Math.pow(Math.sin(Math.PI * Math.pow(t * 0.93 + 0.02, 0.62)), 0.8) + 0.03;
      fp.push(Math.sin(a) * h * 0.55, Math.cos(a) * h, 1 - t * 1.75);
      if (j) {
        const k = (j - 1) * C,
          q = (i + 1) % C;
        fi.push(k + i, k + q, k + C + i, k + C + i, k + q, k + C + q);
      }
    }
  const fin = (l) => {
    const b = fp.length / 3;
    fp.push(...l);
    fi.push(b, b + 1, b + 2, b, b + 2, b + 3);
  };
  fin([0, 0, -0.68, 0, 0.36, -1.18, 0, 0.1, -1.0, 0, 0, -0.95]);
  fin([0, 0, -0.68, 0, -0.36, -1.18, 0, -0.1, -1.0, 0, 0, -0.95]);
  fin([0, 0.26, 0.35, 0, 0.46, 0.02, 0, 0.3, -0.12, 0, 0.22, -0.1]);
  fin([0.12, -0.08, 0.42, 0.34, -0.18, 0.12, 0.24, -0.18, 0.1, 0.1, -0.1, 0.25]);
  fin([-0.12, -0.08, 0.42, -0.34, -0.18, 0.12, -0.24, -0.18, 0.1, -0.1, -0.1, 0.25]);
  g.setAttribute('position', new THREE.Float32BufferAttribute(fp, 3));
  g.setIndex(fi);
  g.instanceCount = n;
  const r = rng(8),
    o = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) {
    o[i * 4] = i % 5;
    o[i * 4 + 1] = r();
    o[i * 4 + 2] = r();
    o[i * 4 + 3] = r();
  }
  g.setAttribute('iO', new THREE.InstancedBufferAttribute(o, 4));
  const m = new THREE.Mesh(
    g,
    mat(
      SUB +
        /* glsl */ `
    attribute vec4 iO; uniform vec4 uSch[5]; uniform float uNear[5]; varying vec3 vC; varying float vF;
    // a flock is one body: everyone follows the same line a moment apart, and the whole shape stretches and folds
    vec3 path(float t){ float k=iO.x*2.4, u=t+(iO.y-.5)*1.5; vec3 c=vec3(sin(u*.31+k)*2.6+sin(u*.17+k*2.)*1.2,0.,cos(u*.26+k)*1.7); float a=iO.z*6.283+t*.10, r=sqrt(iO.w)*(.75+.25*sin(t*.23+k)); return c+vec3(cos(a)*r*1.15,-.16-.42*fract(iO.z*7.3)+.07*sin(u*.8+iO.w*6.),sin(a)*r*.75)+.04*sin(vec3(1.3,1.7,1.1)*t+iO.yzw*30.); }
    void main(){ vec4 s=uSch[int(iO.x+.5)]; float gt=uNear[int(iO.x+.5)], ex=(1.+s.w*1.6)*mix(1.,.30,gt); vec3 p=path(uTime)*vec3(ex,1.,ex), q=path(uTime+.05)*vec3(ex,1.,ex); vec3 f=normalize(q-p), rt=normalize(cross(vec3(0.,1.,0.),f)), u=cross(f,rt);
      float sz=.042+.034*fract(iO.w*5.1); vec3 l=position*sz; l.x+=sin(uTime*8.+iO.y*40.+position.z*3.)*.17*sz*(1.-position.z)*mix(1.,.6,gt); vec3 w=s.xyz+p+rt*l.x+u*l.y+f*l.z*1.5; { vec2 e=w.xz-uHead.xz; w.xz+=e/(length(e)+.05)*mix(.22,.55,uSub.y)*exp(-dot(e,e)*mix(7.,1.6,uSub.y))*max(gt,uSub.y); } w.y=max(w.y,textureLod(uHgt,wuv(w.xz),0.).r+.08); float sn=sunk(w);
      vF=sn*exp(-distance(w,cameraPosition)*mix(.018,.17,uSub.y)); float fl=pow(.5+.5*sin(uTime*.9+iO.y*6.3),4.); float spine=exp(-position.y*position.y*60.); float flash=pow(.5+.5*dot(rt,normalize(vec3(uMoon.x,0.,uMoon.z)))*sin(uTime*.7+iO.y*3.+iO.x),6.); vC=vec3(.016,.024,.032)*(.6+.4*smoothstep(-.2,.3,position.y))+vec3(.050,.066,.082)*(flash*(.35+.65*spine)+.25*spine*fl)*uMoonK+vec3(.05,.07,.09)*s.w*uMoonK+rip(w)*.03; vC*=mix(1.,.16,gt); gl_Position=projectionMatrix*viewMatrix*vec4(w,1.); }`,
      `varying vec3 vC; varying float vF; void main(){ finish(vC,.62*vF); }`,
      { transparent: true, depthWrite: false, side: THREE.DoubleSide },
      { uSch: { value: sch }, uNear: { value: near } },
    ),
  );
  m.frustumCulled = false;
  m.renderOrder = 12;
  scene.add(m);
  return m;
}

export class Sea {
  constructor(scene) {
    this.water = makeWater(scene);
    this.jf = new Field(scene, jellyMat(), [jellyGeo(0), jellyGeo(1)], [14, 30], [11], 95);
    this.jf.sets.forEach((s) => (s.m.renderOrder = 13));
    const r = rng(12);
    this.jelly = [];
    for (let i = 0; i < 230; i++) {
      // the first keep to the coast; the others drift anywhere out to where you can swim, and a little beyond
      const coast = i < 74,
        x = coast ? lerp(-194, 194, (((i + r()) / 74) * 7) % 1) : (r() * 2 - 1) * (WALK + 10),
        sc = 0.16 + r() * r() * 0.95,
        s = coast ? 7 + sc * 12 + r() * 20 : 38 + r() * (WALK - 30),
        z = shoreZ(x) - s;
      if (!coast && Math.hypot(x, z - 4) > WALK + 14) continue;
      const j = this.jf.add({
        pos: new THREE.Vector3(x, 0, z),
        scale: sc,
        rad: sc * 3.5,
        cy: 0,
        yaw: r() * 6,
        a: [[0.5, 0.33, 0.17, 0.42, 0.24][i % 5], r(), 0, 0],
        b: [r() * 6, 0, 0, 0],
      });
      Object.assign(j, { ox: x, oz: z, sp: 0.9 + r() * 0.6, call: 0, sd: r() * 9, sc, kind: 'jelly' });
      this.jelly.push(j);
    }
    this.sch = [0, 1, 2, 3, 4].map(() => new THREE.Vector4());
    this.bait = null;
    this.near = [0, 0, 0, 0, 0];
    this.guests = null;
    this.feet = null;
    this.fish = makeFish(scene, this.sch, this.near);
  }
  scare() {
    if (this.guests) for (const i of this.guests) if (this.near[i] > 0.15) this.sch[i].w = 1;
    this.feet = null;
  }
  update(t, dt, head, ev) {
    for (const j of this.jelly) {
      if (Math.hypot(j.ox - head.x, j.oz - head.z) > 104) continue; // too far away to matter
      j.b[0] += dt * j.sp * (1.5 + j.a[2] * 1.2);
      j.a[2] *= Math.exp(-dt * 0.5);
      j.call = Math.max(0, j.call - dt * 0.02);
      const glide = Math.sin(j.b[0] - 1.2),
        x = j.ox + Math.sin(t * 0.025 + j.sd) * 4,
        z = j.oz + Math.cos(t * 0.021 + j.sd * 2) * 3;
      // they rise to look at the light, stop well short of the air, and sink again
      const top = seaHeight(x, z, t),
        roof = top - 0.92 * j.sc - 0.42,
        deep = (0.5 + 0.5 * Math.sin(t * 0.07 + j.sd)) * 1.5 * (1 - j.call);
      j.b[1] = top - U.uTide.value;
      j.pos.set(
        x,
        Math.min(roof, Math.max(roof - deep, Math.min(roof, height(x, z) + 0.5 * j.sc))) +
          Math.min(0, glide * 0.1 * j.sc - 0.1 * j.sc),
        z,
      );
      const tx = Math.sin(t * 0.2 + j.sd) * 0.22,
        tz = Math.cos(t * 0.17 + j.sd) * 0.22;
      _e.set(tx, j.yaw + t * 0.03, tz);
      _q.setFromEuler(_e);
      _s.setScalar(j.sc);
      j.mat.compose(j.pos, _q, _s);
    }
    this.jf.update(head, U.uFwd.value);
    {
      // what lies wholly behind you is not drawn
      const f = U.uFwd.value,
        l = Math.hypot(f.x, f.z),
        fx = f.x / l,
        fz = f.z / l,
        flat = l > 0.75,
        inland = head.z - shoreZ(head.x);
      this.water.visible = !(flat && inland > 9 && fz > 0.9);
      this.fish.visible = this.sch.some((s) => {
        const x = s.x - head.x,
          z = s.z - head.z,
          d = Math.hypot(x, z);
        return d < 62 && (!flat || d < 12 || x * fx + z * fz > d * 0.35 - 5);
      });
    }
    // two flocks come to the feet of someone who stands quietly at the water, and are gone at the first sudden move
    const ft = this.feet;
    if (ft && !this.guests)
      this.guests = [0, 1, 2, 3, 4]
        .sort(
          (a, b) =>
            Math.hypot(this.sch[a].x - ft.x, this.sch[a].z - ft.z) -
            Math.hypot(this.sch[b].x - ft.x, this.sch[b].z - ft.z),
        )
        .slice(0, 2);
    if (!ft && this.near.every((v) => v < 0.02)) this.guests = null;
    this.along = lerp(this.along ?? head.x, clamp(head.x, -196, 196), 1 - Math.exp(-dt * 0.05)); // the shoals wander along the coast with you
    this.out = lerp(this.out ?? 0, Math.max(0, seaward(head.x, head.z) - 14), 1 - Math.exp(-dt * 0.12)); // and out to sea, when you swim there
    this.water.userData.step(head);
    this.sch.forEach((s, i) => {
      const a = t * 0.06 + i * 2.1;
      let x = this.along + Math.sin(a) * (12 + i * 6),
        sd = 6 + i * 3 + Math.sin(a * 1.7) * 2.5 + this.out,
        z = shoreZ(x) - sd;
      if (this.bait) {
        x = lerp(x, this.bait.x, 0.8);
        z = lerp(z, this.bait.z, 0.8);
      }
      const g = ft && this.guests.includes(i) ? 1 : 0;
      if (g) {
        x = ft.x + Math.sin(t * 0.13 + i * 2) * 0.5;
        z = ft.z - 0.3 + Math.cos(t * 0.11 + i) * 0.3;
      }
      this.near[i] = lerp(this.near[i], g, 1 - Math.exp(-dt * (g ? 0.22 : 2.5)));
      const k = 1 - Math.exp(-dt * (g ? 0.28 : 0.5));
      s.x = lerp(s.x || x, x, k);
      s.z = lerp(s.z || z, z, k);
      {
        const dp = -height(s.x, s.z),
          q = this.swim && !g ? clamp(dp * (0.3 + 0.1 * i) - 0.3, 0, 2.2) : 0;
        s.dn = lerp(s.dn || 0, q, 1 - Math.exp(-dt * 0.25));
        s.y = U.uTide.value - 0.1 - s.dn;
      }
      s.w *= Math.exp(-dt * 0.7);
    });
  }
}
const _e = new THREE.Euler(),
  _q = new THREE.Quaternion(),
  _s = new THREE.Vector3(),
  _v = new THREE.Vector3();
