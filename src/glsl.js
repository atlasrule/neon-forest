// Shared uniforms + GLSL. Every material in the world reads the same uniform objects,
// so one light-pulse, one moon and one music envelope touch everything at once.
import * as THREE from '../vendor/three.module.js';
import { real, NIGHT } from './lean.js';
import { SONG } from './song.js';

const v4 = (n) => Array.from({ length: n }, () => new THREE.Vector4(0, -999, 0, 0));
// The end of finish(), worked out once for every colour there is: AgX curve, night grade, back to screen values. A headset reads
// it from here instead of reckoning it anew for every pixel; the numbers are those of the full version.
function grade() {
  const N = 48,
    d = new Uint16Array(N * N * N * 4),
    H = THREE.DataUtils.toHalfFloat,
    one = H(1),
    M = [1.19688, -0.0980209, -0.0990297, -0.0528969, 1.1519, -0.0989612, -0.0529716, -0.0980435, 1.15107],
    curve = Float64Array.from({ length: N }, (_, i) => {
      const x = i / (N - 1),
        x2 = x * x,
        x4 = x2 * x2;
      return Math.max(
        15.5 * x4 * x2 - 40.14 * x4 * x + 31.96 * x4 - 6.868 * x2 * x + 0.4298 * x2 + 0.1191 * x - 0.00232,
        0,
      );
    }),
    bent = curve.map((x) => Math.pow(x, 1.52)),
    screen = (x) => (x <= 0.0031308 ? 12.92 * x : 1.055 * Math.pow(x, 1 / 2.4) - 0.055);
  for (let b = 0, o = 0; b < N; b++)
    for (let g = 0; g < N; g++)
      for (let r = 0; r < N; r++, o += 4) {
        const l = Math.pow(0.2126 * curve[r] + 0.7152 * curve[g] + 0.0722 * curve[b], 1.52),
          c = [bent[r], bent[g], bent[b]].map((x) => Math.max(l + (x - l) * 1.2, 0));
        for (let k = 0; k < 3; k++) {
          const v = Math.max(M[k * 3] * c[0] + M[k * 3 + 1] * c[1] + M[k * 3 + 2] * c[2], 0);
          d[o + k] = H(screen(Math.pow(v, 2.2)));
        }
        d[o + 3] = one;
      }
  const t = new THREE.Data3DTexture(d, N, N, N);
  t.type = THREE.HalfFloatType;
  t.format = THREE.RGBAFormat;
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}
export const U = {
  uTime: { value: 0 },
  uHead: { value: new THREE.Vector3(0, 1.6, 0) },
  uFwd: { value: new THREE.Vector3(0, 0, -1) },
  uRip: { value: Array.from({ length: 6 }, () => new THREE.Vector4(0, 0, 0, -100)) },
  uRipC: { value: v4(6) },
  uLit: { value: v4(4) }, // xyz + falloff
  uLitC: { value: Array.from({ length: 4 }, () => new THREE.Vector3()) },
  uHandP: { value: v4(2) }, // xyz + firefly attraction
  uMoon: { value: new THREE.Vector3(-0.6232, 0.5446, -0.5612).normalize() }, // it stays where it is: 48 degrees left of the open sea, 33 up
  uAud: { value: new THREE.Vector4() }, // bass, mid, high, note energy
  uTide: { value: 0 },
  uDream: { value: 0 },
  uSub: { value: new THREE.Vector2() }, // under water: x how deep your eyes are, y 1 while they are
  uAcid: { value: 0.3 }, // how far perception has loosened: grows while you stand still
  uTrip: { value: 0 },
  uTripG: { value: 1 },
  uBeat: { value: 0 },
  uFlow: { value: 0 },
  uTripO: { value: new THREE.Vector3() },
  // while the music of a trip plays, all 0 otherwise: see song.js
  uPeak: { value: 0 }, // how far a trip goes beyond its full strength, 0 .. .2. uTrip itself never passes 1: many a formula would turn over
  uThump: { value: new THREE.Vector2() }, // the soft thump of every bar: how strong, how near to you
  uKick: { value: 0 }, // the kick of the drum, 1 at its strongest: mushrooms swell and glow with it
  uChord: { value: new THREE.Vector4(0, 0, 0, 0) }, // the colour of the chord, and how far the others lean towards it
  uWave: { value: Array.from({ length: 4 }, () => new THREE.Vector4(0, 1, 1, 1)) }, // seconds since it set out, m/s, how far it gets, how long it takes to fade
  uWaveO: { value: Array.from({ length: 4 }, () => new THREE.Vector2()) }, // where: you stood there when it set out
  uWaveK: { value: new THREE.Vector4(0, 0, 0, 0) }, // how strong each of the four is
  uCover: { value: 0 }, // how much the patterns cover at least, however weak the trip is by then
  uLag: { value: 0 }, // how many seconds the patterns have fallen behind: they slow down towards the end
  uCall: { value: new THREE.Vector4() },
  uReach: { value: 24 }, // see trip.js
  uLight: { value: 1 }, // the visitor's own brightness dial
  uMist: { value: 0.35 }, // 0 clear .. 1 thick, see night.js
  uTrail: { value: null }, // where plants were trodden down, see touch.js
  uCalm: { value: 0 },
  uRest: { value: new THREE.Vector3() },
  uLand: { value: new THREE.Vector4(0, -999, 0, 0) },
  uMoonK: { value: 1 }, // how much moon there is tonight, on everything it shines on
  uMoonS: { value: 1 }, // and how much of it is seen: in the sky, around its disc, through the water. The same, but for NIGHT in lean.js
  uEye: { value: 1 }, // how far your eyes have got used to the dark
  uNoise: { value: null },
  uLace: { value: null }, // the endless surface, see fractal.js
  uGlow: { value: null },
  uHgt: { value: null },
  uSky: { value: null },
  uOpen: { value: null }, // how much sky is left above, at four heights: see bakeSky
  uBounce: { value: null },
  uMoonD: { value: null },
  uBaked: { value: 0 }, // see light.js
  uGlowD: { value: null }, // which way the nearest neon lies; with relief (lean.js) the last two say it finer, for the ground
  uBark: { value: null },
  uSkin: { value: null },
  uRock: { value: null },
  uSand: { value: null },
  uFloor: { value: null },
  uFloorC: { value: null },
  uLeafA: { value: null },
  uLeafB: { value: null },
  uGrade: { value: grade() }, // the film curve and the night grade, ready to be looked up
  uJog: { value: new THREE.Vector2() }, // with TAA: moves the grain of what dissolves, a little further every frame
  // what stands close by, as the frame before saw it: see NEAR in post.js
  uCon: { value: null }, // x how much moon, y how much of the light around, z how far away that was
  uConM: { value: new THREE.Matrix4() }, // from the screen now to the screen then
  uConS: { value: new THREE.Vector3() }, // one dot, and z: 1 when there is a frame before
  // ?real=1 : what the menu turns, see mods.js. Every shader reads them, so nothing has to be made anew
  uNeon: { value: 4 },
  uDusk: { value: NIGHT.sky }, // what is left of the light of the open sky, see NIGHT in lean.js
  uHaze: { value: 1 }, // how thick the mist is, times what night.js says
  uShafts: { value: 1 }, // 1 while moonbeams are followed in post.js
  uContact: { value: 1 }, // how much of what stands close by counts
  uTaa: { value: 1 }, // 1 while the picture is put together from many frames
};
// Where was this point a frame ago, and was it there at all? Of the four dots around it only those as far away as the point itself count; that is also what keeps
// the darkness beside a trunk from hanging in the air around it. q: place on the screen and depth, z: metres. The third number: how much was found
export const RECALL = /* glsl */ `
uniform sampler2D uCon; uniform mat4 uConM; uniform vec3 uConS;
vec3 recall(vec3 q,float z){
  vec4 h=uConM*vec4(q*2.-1.,1.); vec2 u=h.xy/h.w*.5+.5; if(uConS.z<.5||h.w<=0.||u!=clamp(u,0.,1.)) return vec3(1.,1.,0.);
  z*=h.w; vec2 x=(u/uConS.xy-.5)*.5, i=floor(x), f=x-i; ivec2 hi=textureSize(uCon,0)-1; vec3 o=vec3(0.);
  for(int k=0;k<4;k++){ vec2 a=vec2(k&1,k>>1); vec3 s=texelFetch(uCon,clamp(ivec2(i+a),ivec2(0),hi),0).rgb; vec2 b=mix(1.-f,f,a); o+=vec3(s.xy,1.)*(b.x*b.y*max(1.-abs(s.z-z)/(.03+.03*z),0.)); }
  return o.z>.01?vec3(o.xy/o.z,min(o.z*4.,1.)):vec3(1.,1.,0.); }
`;

export const SHAFT = 45; // how far moonbeams are followed
export const COMMON = /* glsl */ `
// LITE: the same light for a chip that must draw every pixel twice, 72 times a second. What changes slowly from place to place
// (air, neon spill, mist) is worked out at the corners of each triangle and carried across; what is fine stays per pixel.
#if defined(LITE) && defined(HAS_P)
#define CARRY
varying vec3 vLf, vLs, vLk; varying vec4 vLg, vLb, vLd;
#endif
uniform float uTime, uTide, uDream, uMoonK, uMoonS, uEye, uAcid, uMist, uCalm, uLight, uTrip, uTripG, uBeat, uFlow, uReach; uniform vec3 uTripO; uniform vec4 uCall;
uniform vec2 uSub; uniform vec3 uHead, uFwd, uMoon, uRest; uniform float uBaked; uniform vec4 uLand;
uniform vec4 uRip[6]; uniform vec4 uRipC[6];
uniform vec4 uLit[4]; uniform vec3 uLitC[4];
uniform vec4 uHandP[2];
uniform vec4 uAud;
#if defined(LITE) && defined(FRAG)
uniform highp sampler3D uGrade;
#endif
uniform sampler2D uNoise, uGlow, uGlowD, uHgt, uSky, uOpen, uBounce, uMoonD, uLace, uTrail;
#ifdef TAA
uniform vec2 uJog; uniform float uTaa;
#define GRAIN fract(52.9829189*fract(dot(floor(gl_FragCoord.xy)+uJog*uTaa,vec2(.06711056,.00583715))))
#else
#define GRAIN fract(52.9829189*fract(dot(floor(gl_FragCoord.xy),vec2(.06711056,.00583715))))
#endif

// what stands close by: x keeps the moon away, y the light from everywhere else. See NEAR in post.js
#if defined(CONTACT) && defined(FRAG)
${RECALL}
uniform float uContact;
vec2 gNr=vec2(-1.);
vec2 nigh(){ if(gNr.x<0.){ gNr=vec2(1.); float z=1./gl_FragCoord.w; if(z<30.&&uContact>0.){ vec3 r=recall(gl_FragCoord.xyz*vec3(uConS.xy,1.),z); gNr=max(mix(vec2(1.),r.xy,r.z*uContact),0.); } } return gNr; }
#else
vec2 nigh(){ return vec2(1.); }
#endif

// the colour of deep water along a line of sight: light comes down from the surface, most of it from where the moon stands
vec3 brine(vec3 r){ float m=max(dot(r,uMoon),0.), h=.5+.5*cos(6.28318*uBeat); return (mix(vec3(.0012,.0052,.0085),vec3(.0065,.030,.038),smoothstep(-.7,.95,r.y))+vec3(.010,.042,.050)*uMoonS*(.35*m*m+pow(m,7.)))*exp(-uSub.x*.16)*mix(vec3(1.),vec3(1.5+h,.95,1.7),uTrip*.6); }
float sat(float x){ return clamp(x,0.,1.); }
float h11(float p){ p=fract(p*.1031); p*=p+33.33; p*=p+p; return fract(p); }
float h21(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
vec2 h22(vec2 p){ vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973)); q+=dot(q,q.yzx+33.33); return fract((q.xx+q.yz)*q.zy); }
mat2 rot(float a){ float c=cos(a),s=sin(a); return mat2(c,-s,s,c); }

// neon hue wheel: 0 red · .17 magenta · .33 blue · .5 cyan · .67 green · .83 amber
vec3 pal(float h){ vec3 c=.5+.5*cos(6.28318*(h+vec3(0.,.33,.67))); return c*c; }

// one slow heartbeat for the whole wood, spreading at a walking pace from where you ate
float heart(vec3 p){ float x=.5+.5*cos(6.28318*(uBeat-length(p.xz-uTripO.xz)*.020)); return x*x*x; }
#ifdef REAL
// One scale for everything that glows. The neon map counts in the light of a gill (see tools/bake.py): .30 of it at rest, 1.15 when touched. A surface that
// glows shows NEON times that, and whatever stands around it receives NEON times what the map says.
uniform float uNeon, uDusk, uHaze, uShafts, uPeak, uLag, uCover, uKick; uniform vec2 uThump, uWaveO[4]; uniform vec4 uChord, uWave[4], uWaveK;
#define NEON uNeon
#define HAZE *uHaze
#define DRIFT (uTime-uLag)
#define COVER max(uTrip,uCover)
#define RISE ${SONG.rise.toFixed(2)}
// the waves of the music (song.js), rings of light running out over the ground from where you stood: how much of them is here now, 1 at most
float wave(vec3 p){ if(uWaveK==vec4(0.)) return 0.; float o=0.;
  for(int i=0;i<4;i++){ vec4 w=uWave[i]; float d=distance(p.xz,uWaveO[i]), s=w.x-d/w.y, x=min(d/w.z,1.); x=1.-x*x; o+=uWaveK[i]*x*x*smoothstep(0.,RISE,s)*(1.-smoothstep(RISE,RISE+w.w,s)); }
  return min(o,1.); }
// and what they do to all that grows: it leans away as the front passes, swings back a little too far and settles. Which way, and how far: 1 at most
vec2 bent(vec3 p){ if(uWaveK==vec4(0.)) return vec2(0.); vec2 o=vec2(0.);
  for(int i=0;i<4;i++){ vec4 w=uWave[i]; vec2 v=p.xz-uWaveO[i]; float d=length(v), s=w.x-d/w.y, q=max(s-RISE,0.)*3./w.w, x=min(d/w.z,1.); x=1.-x*x; o+=v/(d+.5)*(uWaveK[i]*x*x*smoothstep(0.,RISE,s)*exp(-.6*q*q)*cos(1.6*q)); }
  return o/max(length(o),1.); }
float gGo=0.;                          // how much of that there is at this dot, for STIR
#define SWAYS gGo=length(bent(vP));
// Heartbeat, thump and wave never add up: the brightest of them counts.   pound: what plants feel close to you, flare: what everything else feels, throb: all three
float pound(vec3 p){ float h=heart(p); return uThump.x>0.?max(h,uThump.x*(1.-smoothstep(uThump.y*.5,uThump.y,distance(p.xz,uHead.xz)))):h; }
float flare(vec3 p){ return max(heart(p),wave(p)); }
float throb(vec3 p){ return max(pound(p),wave(p)); }
vec3 tuned(vec3 c){ return mix(c,uChord.rgb,uChord.w); }
float gW=0.;                           // how much wave there is at this dot: so far its colours lean towards the chord
vec3 hued(float h){ return mix(pal(h),uChord.rgb,uChord.w*gW); }
// touched: what a hand has lit already. While music plays that counts too, and only what goes beyond it is added
float unlit(float k,float touched){ return max(k-min(touched,1.)*sign(uChord.w),0.); }
// .30 is what they have at rest: a kick makes all of it stronger, on them and around them, whatever else lights them just then
float rouse(vec3 p,float touched){ float r=uDream*.125+unlit(max(uTrip*(.05+.375*pound(p)),.85*wave(p)),.85*touched); return r+uKick*${SONG.kick.glow.toFixed(2)}*(.30+r); }
float rouse(vec3 p){ return rouse(p,0.); }   // what a dream or a trip adds to the light of things at rest, on them and around them
// what the patterns of a trip (reveal, below) throw on the wood around them, counted like the neon map: their middle colour, coming and going with the heartbeat
vec3 pulse(vec3 p){ return uTrip>.004?tuned(pal(.33+.20*sin(p.x*.21+p.z*.17+DRIFT*.011)))*(max(heart(p)*uTrip,wave(p))*uTripG*.07*(1.+uPeak)):vec3(0.); }
#else
#define HAZE
#define DRIFT uTime
#define COVER uTrip
#define throb heart
#define flare heart
#define hued pal
#define gW 0.
#define unlit(k,t) (k)
#define SWAYS
#endif
// the colour of the air, once you can see that it has one: wide, slow, the same for sky and mist
vec3 aura(vec3 s, vec3 d, float L){ if(uTrip<.004) return s; float l=dot(s,vec3(.3,.45,.25)); float t=.5+.28*sin(d.x*1.3+uTime*.021)+.22*sin(d.z*1.7-uTime*.017+d.y*2.); vec3 a=mix(vec3(.10,.42,.72),vec3(.62,.24,.78),smoothstep(.15,.85,t)); a=mix(a,vec3(.86,.34,.46),smoothstep(.78,1.,t)*.7); return mix(s,l*(.30+1.75*a),uTrip*.42*(1.-.55*max(d.y,0.))); }

// plants bent by someone passing: direction xy, strength z; they need about 18 s to stand up again
vec3 trod(vec2 x){ vec4 t=textureLod(uTrail,x/25.6,0.); return t.yzw*(1.-smoothstep(1.5,18.,uTime-t.x)); }
vec2 wuv(vec2 xz){ return xz/480.+.5; }
vec2 skyUV(vec3 d){ return d.xz/(1.+max(d.y,-.15))*.42+.5; }

// lay a baked tangent-space normal onto a surface
vec3 bend3(vec3 n,vec3 t,vec3 b,vec2 m,float k){ m=(m*2.-1.)*k; return normalize(n+t*m.x+b*m.y); }

// travelling light: every interaction sends one of these through the whole world
vec3 rip(vec3 p){
  vec3 o=vec3(0.);
  for(int i=0;i<6;i++){
    float a=uTime-uRip[i].w;
    if(a<0.||a>6.) continue;
    float d=distance(p,uRip[i].xyz)-a*7.;
    float w=.7+a*.45;
    float k=max(0.,1.-abs(d)/(w*(d<0.?2.6:.5)));
    o+=uRipC[i].rgb*(uRipC[i].a*k*k*(1.-a/6.));
  }
  return o;
}
vec3 lamps(vec3 p, vec3 n){
  vec3 o=vec3(0.);
  for(int i=0;i<4;i++){
    vec3 v=uLit[i].xyz-p; float d2=dot(v,v);
#ifdef REAL
    // true to the distance: 1/w is how strong it is a metre away. The lamp itself is .15 m wide, so nothing ever stands nearer than that, and past 8 m it has gone
    float cut=max(1.-d2*d2/4096.,0.); o+=uLitC[i]*(max(dot(n,v),0.)*inversesqrt(d2+1e-4)*cut*cut/((d2+.0225)*max(uLit[i].w,.01)));
#else
    o+=uLitC[i]*(max(dot(n,v)*inversesqrt(d2+1e-4)*.65+.35,0.)/(1.+d2*uLit[i].w));
#endif
  }
  return o;
}
// Moon shadows, path traced beforehand on four sheets that follow the land: .05, 1.5, 5 and 8.5 m up. The moon never moves, so a point
// looks up the sheet above it along the moon's own ray: whatever stands between that sheet and the moon throws its true shadow here.
float moonH(vec3 p,vec3 n,float h){
  vec2 m=uMoon.xz/uMoon.y, x=p.xz+n.xz*.14*smoothstep(.15,.6,h); float l=clamp(log2(distance(p,cameraPosition)*.045),0.,4.);
  if(uBaked<.5) return smoothstep(.22,.62,textureLod(uOpen,wuv(x+m*3.),0.).g);
  float a=smoothstep(.35,.60,h), b=smoothstep(1.5,1.65,h), c=smoothstep(4.7,5.,h), v;
  if(b<=0.){ v=a<1.?textureLod(uMoonD,wuv(x),l).r:0.; if(a>0.) v=mix(v,textureLod(uMoonD,wuv(x+m*(1.5-h)),l).g,a); }
  else { v=c<1.?textureLod(uMoonD,wuv(x+m*max(5.-h,0.)),l).b:0.; if(b<1.) v=mix(textureLod(uMoonD,wuv(x),l).g,v,b); if(c>0.) v=mix(v,mix(textureLod(uMoonD,wuv(x+m*max(8.5-h,0.)),l).a,1.,smoothstep(8.,9.5,h)),c); }
  v*=v; return max(abs(p.x),abs(p.z))>238.?1.:v;
}
// Inside a crown there is no edge between lit and dark: light thins out leaf by leaf. The sheet above a leaf and the sheet below it, read
// along the same ray of the moon, say how much came in and how much was left; in between it fades. What was lost (sc) went into the leaves around.
float moonC(vec3 p,float h,out float sc){
  sc=0.; if(uBaked<.5||h<1.5||max(abs(p.x),abs(p.z))>236.) return moonH(p,vec3(0.),h);
  vec2 m=uMoon.xz/uMoon.y; float l=clamp(log2(distance(p,cameraPosition)*.045),0.,4.)+.4; vec2 s=h<5.?vec2(1.5,5.):h<8.5?vec2(5.,8.5):vec2(8.5,13.);
  vec4 A=textureLod(uMoonD,wuv(p.xz-m*(h-s.x)),l), B=h<8.5?textureLod(uMoonD,wuv(p.xz+m*(s.y-h)),l):vec4(1.);
  float lo=h<5.?A.g:h<8.5?A.b:A.a, hi=h<5.?B.b:h<8.5?B.a:1.; lo*=lo; hi*=hi; lo=min(lo,hi); float f=min((h-s.x)/(s.y-s.x),1.); sc=(hi-lo)*(.35+.65*f); return mix(lo,hi,f);
}
float moonlit(vec3 p){ return moonH(p,vec3(0.),max(p.y-textureLod(uHgt,wuv(p.xz),0.).r,0.)); }
// share of open sky above a point, and (y) how open its surroundings are
vec2 sky4(vec3 p,float h){ vec2 u=wuv(p.xz); vec4 o=textureLod(uOpen,u,0.); float v=h<2.2?mix(o.r,o.g,sat((h-.1)/2.1)):h<5.?mix(o.g,o.b,(h-2.2)/2.8):h<10.?mix(o.b,o.a,(h-5.)*.2):mix(o.a,1.,sat((h-10.)*.2)); float m=smoothstep(230.,240.,max(abs(p.x),abs(p.z))); return mix(vec2(v,o.g),vec2(.62),m); }
const float BNC=2.6;
const vec3 MOON=vec3(.84,.94,1.10);
float gF=0.;                           // how much the last highlight sent back at the surface, before anything could get in
float gSh=0.;                          // how much moon reached the last point asked about: spares gloss() from asking again
// everything but the moon itself: open sky, neon arriving from where it really is, and moonlight at second hand
struct Air { vec3 g, bn, up, ld; float gs, op, hh; };
#ifdef REAL
float gLow=0.;                         // 1 where leaves lie flat enough to ask on which side of each the neon stands
#endif
#if defined(CARRY) && defined(FRAG)
Air air(vec3 p){ Air a; a.g=vLg.rgb; a.gs=vLg.a; a.bn=vLb.rgb; a.op=vLb.a; a.ld=vec3(vLd.x,sqrt(max(1.-dot(vLd.xy,vLd.xy),0.)),vLd.y); a.up=vec3(.115,.085,.060)*vLd.w; a.hh=vLd.z;
#ifdef REAL
  if(a.hh>.79) a.ld.y=-a.ld.y;
#endif
  return a; }
#else
Air air(vec3 p){ Air a; vec2 u=wuv(p.xz); a.hh=max(p.y-textureLod(uHgt,u,0.).r,0.); vec2 op=sky4(p,a.hh); a.op=op.x;
  vec4 g4=textureLod(uGlow,u,1.)*exp(-a.hh*.42); vec3 g=g4.rgb; float live=min(g4.a/(max(g.r,max(g.g,g.b))+1e-4),1.);
#ifdef REAL
  g*=mix(1.+rouse(p)/.30,1.,live); g=mix(g,uChord.rgb*max(g.r,max(g.g,g.b)),uChord.w*wave(p)*(1.-live)); a.g=(g+pulse(p)*exp(-a.hh*.15))*NEON;
  vec4 g2=textureLod(uGlowD,u,0.); vec2 gd=mix(g2.rg,g2.ba,gLow); a.gs=min(length(gd),1.); a.ld=normalize(vec3(gd.x,max(.30-.38*a.hh,-.9),gd.y)+1e-4);   // caps stand knee-high: what is taller is lit from below
#else
  g=mix(vec3(dot(g,vec3(.30,.45,.25)))*vec3(.92,1.,1.08),g,mix(.45,.92,live)); a.g=g*mix(.46,1.10,live)/(1.+dot(g,vec3(mix(1.3,.55,live))));   // things at rest barely tint their surroundings; what has just been lit truly lights them
  vec2 gd=textureLod(uGlowD,u,0.).rg; a.gs=min(length(gd),1.); a.ld=normalize(vec3(gd.x,.30,gd.y)+1e-4);
#endif
  a.bn=(uBaked>.5?textureLod(uBounce,u,.5).rgb*mix(1.,.72,sat(a.hh*.2)):vec3(.030,.034,.026)*(.12+1.1*op.y))*uMoonK;   // it carries the colour of what it touched: litter, moss, leaves
  a.up=vec3(.115,.085,.060)*(uBaked>.5?textureLod(uMoonD,u,5.).r:op.y)*uMoonK*exp(-a.hh*.10);      // and what the moonlit ground nearby sends back up, into the undersides of things
  return a; }
#endif
vec3 around(Air a,vec3 n){
#ifdef REAL
  float lam=mix(.5+.5*n.y*clamp(1.-1.27*a.hh,-1.,1.),min(max(dot(n,a.ld),0.)*3.3,1.5),a.gs);   // 1 for level ground, which is what the map was baked for
#else
  float lam=mix(.55+.45*max(n.y,0.),.10+1.25*pow(max(dot(n,a.ld)*.5+.5,0.),2.),a.gs);
#endif
#if defined(CARRY) && defined(FRAG)
  vec3 sk=vLk;
#else
  vec3 sk=textureLod(uSky,skyUV(normalize(vec3(n.x,max(n.y,0.)+.35,n.z))),6.).rgb;
#endif
  vec3 c=(sk*vec3(.80,1.,1.22)*(1.35+.90*n.y)+vec3(.0080,.0125,.0235)*(.6+.4*n.y))*(.10+1.25*a.op);   // a clearing sees the whole sky, the deep wood only scraps of it
#ifdef REAL
  c*=mix(uDusk,1.,uSub.y);
#endif
#ifdef CONTACT
  float k=nigh().y; return (c+a.bn*(.60+.40*n.y)*BNC+a.up*(.5-.5*n.y))*k+a.g*(lam*mix(1.,k,.35)); }   // neon stands so low that it shines into most corners itself
#else
  return c+a.bn*(.60+.40*n.y)*BNC+a.up*(.5-.5*n.y)+a.g*lam; }
#endif
vec3 moonOn(float mw){ float mo=max(mw,0.); mo=mix(mo,pow(max(mw*.74+.26,0.),1.6),.45); return MOON*mix(vec3(.80,.96,1.22),vec3(1.03,1.,.95),clamp(mo*1.5,0.,1.))*uMoonK*mo*2.15; }
#ifdef REAL
Air gA;                                // the air at the last point asked about, for the highlights that follow
vec3 gS=vec3(0.), gB=vec3(.04);        // what a surface mirrors, all highlights together, and what it sends back of the light that gets in: for acid() and reveal()
vec3 gN=vec3(0.);                      // the way the surface itself faces, without its bumps; mat() fills it in
#endif
// all the light that reaches a surface
vec3 nightS(vec3 p, vec3 n, float ms, float ao){ Air a=air(p);
#ifdef REAL
  gA=a;
#endif
  float k=nigh().x; vec3 c=around(a,n)*ao; float mw=dot(n,uMoon); gSh=0.; if(mw>-.35&&ms>0.){ gSh=moonH(p,n,a.hh)*k; c+=moonOn(mw)*gSh*ms; } return c; }
vec3 night(vec3 p, vec3 n){ return nightS(p,n,1.,1.); }
// both faces of a leaf at once, for little more than the price of one
void night2(vec3 p, vec3 n, out vec3 li, out vec3 bk){ Air a=air(p);
#ifdef REAL
  gA=a; bk=lamps(p,-n);
#else
  bk=vec3(0.);
#endif
  float mw=dot(n,uMoon); float sc; gSh=moonC(p,a.hh,sc)*nigh().x; vec3 sg=MOON*vec3(.17,.30,.12)*(sc*uMoonK); li=around(a,n)+moonOn(mw)*gSh+sg; bk+=around(a,-n)+moonOn(-mw)*gSh+sg; }
void nightF(vec3 p, vec3 n, float ao, out vec3 li, out vec3 bk){ Air a=air(p);
#ifdef REAL
  gA=a; bk=lamps(p,-n);
#else
  bk=vec3(0.);
#endif
  float mw=dot(n,uMoon); gSh=moonH(p,n,a.hh)*nigh().x; li=around(a,n)*ao+moonOn(mw)*gSh; bk+=around(a,-n)+moonOn(-mw)*gSh; }
// soft flesh: light goes in at one place and comes out at another, red furthest, so the shadow line is wide and warm and a thin margin glows against the moon
vec3 wander(vec3 n, vec3 v, float thin){ float mw=dot(n,uMoon), th=max(dot(-v,uMoon),0.); vec3 r=vec3(.70,.45,.30), w=max((mw+r)/(1.+r),0.); w=max(w*w-max(mw,0.)*.8,0.); th*=th;
#ifdef REAL
  { float nw=dot(n,gA.ld), nt=max(dot(-v,gA.ld),0.); vec3 q=max((nw+r)/(1.+r),0.); q=max(q*q-max(nw,0.)*.8,0.);      // neon goes through flesh the way the moon does
    return MOON*(uMoonK*gSh)*(w*1.5+th*th*thin*vec3(2.2,1.5,.95))+gA.g*gA.gs*(q*.7+nt*nt*thin*vec3(1.,.7,.44)); }
#endif
  return MOON*(uMoonK*gSh)*(w*1.5+th*th*thin*vec3(2.2,1.5,.95)); }
// a believable reflectance: soot sends back .03 of the light, a white cap .6. m: what the light is multiplied with where a is used
vec3 fair(vec3 a,float m){
#ifdef REAL
  float l=dot(a,vec3(.2126,.7152,.0722))*m; a*=clamp(l,.03,.6)/max(l,1e-4);
#endif
  return a; }
// what a thin thing sends back and what it lets through, together, are never more than nine tenths of what arrived
vec3 share(vec3 back,vec3 thru){ return .9/max(back+thru,.9); }
// where rain has stayed: flat, damp hollows between the trees. x place, H height map there, up how level the land is
float puddle(vec2 x, vec4 H, float up){ if(H.b<9.) return 0.; vec4 a=textureLod(uNoise,x*.067+.13,1.), b=textureLod(uNoise,x*.31,1.); return smoothstep(.60,.66,a.r*.74+H.a*.24+(b.r-.5)*.16)*smoothstep(.985,.996,up)*smoothstep(9.,14.,H.b)*(1.-smoothstep(.02,.12,H.g)); }
// roundness: which side of a small thing faces the light, wherever that light comes from
float form(vec3 p, vec3 n, vec3 v){ vec2 gd=textureLod(uGlowD,wuv(p.xz),0.).rg; vec3 k=normalize(uMoon*uMoonK*1.1+vec3(gd.x,.25,gd.y)*1.1); float w=max(dot(n,k)*.5+.5,0.); return (.16+1.25*w*w)*mix(.50,1.,smoothstep(0.,.75,max(dot(n,v),0.))); }
#ifdef FRAG
// the endless surface (fractal.js) at the size the eye can just resolve: x, y its slope in the plane it lies in, z its height, w its rings. Asked for twice, read once
vec4 gL; bool gLd=false, gLt, gLs;
vec4 relief(vec3 p,float L){ if(gLd) return gL; gLd=true;
  vec3 n=normalize(cross(dFdx(p),dFdy(p))+1e-9), an=abs(n)+(texture2D(uNoise,p.xz*2.+p.y*1.7).rgb-.5)*.35; gLt=an.y>max(an.x,an.z); gLs=an.x>an.z; vec2 q=gLt?p.xz:gLs?p.zy:p.xy;
  float px=max(length(dFdx(p)),length(dFdy(p)))*1024., lv=-log2(max(L,.06)*.62), i=floor(lv), f=lv-i; vec4 o=vec4(0.); float w=0.;
  for(int j=0;j<3;j++){ float l=i+float(j), s=exp2(l), g=j==0?1.-f:j==1?1.:f; mat2 r=rot(l*1.3); vec4 t=textureLod(uLace,r*q*s+l*.37,max(log2(px*s),0.)); o+=vec4((t.rg-.5)*r,t.b,t.a)*g; w+=g; }
  return gL=o/w; }
#endif
// wet and waxy highlights: a rough mirror of the moon and the sky
#ifdef REAL
// GGX with the shadowing of Smith, both ways at once, and the Fresnel of Schlick. a: roughness squared.   Counted like all light here, in what a white wall would send back
float ggx(vec3 n,vec3 v,vec3 l,float a,float f0){
  float nl=dot(n,l); if(nl<=0.) return 0.; float nv=max(dot(n,v),1e-3), a2=a*a; vec3 h=normalize(v+l); float nh=max(dot(n,h),0.), d=nh*nh*(a2-1.)+1.;
  float vis=.5/(nl*sqrt(nv*nv*(1.-a2)+a2)+nv*sqrt(nl*nl*(1.-a2)+a2)); return a2/(d*d)*vis*(f0+(1.-f0)*pow(1.-max(dot(h,v),0.),5.))*nl; }
vec3 glossK(vec3 p,vec3 n,vec3 v,float rough,float f0,float sh){
#ifdef FRAG
  if(uTrip>.004){ float L=distance(p,cameraPosition), k=(1.-smoothstep(1.4,5.,L))*min(uTrip*2.,1.)*smoothstep(.15,.30,rough);      // on a trip the endless relief is there for the highlights too; water stays water
    if(k>.01){ vec2 s=relief(p,L).xy*k*1.3; n=normalize(n+(gLt?vec3(s.x,0.,s.y):gLs?vec3(0.,s.y,s.x):vec3(s,0.))); } }
#endif
  float a=max(rough*rough,.012), nv=max(dot(n,v),0.);                     // 2. below: no mirror is brighter than the moon in it
#ifdef FRAG
  { vec3 x=dFdx(n), y=dFdy(n); a=sqrt(a*a+min((dot(x,x)+dot(y,y))*.5,.18)); }     // a bump finer than a pixel is roughness, not glitter
#endif
  vec4 q=rough*vec4(-1.,-.0275,-.572,.022)+vec4(1.,.0425,1.04,-.04); float e=min(q.x*q.x,exp2(-9.28*nv))*q.x+q.y; gF=sat(f0*(q.z-1.04*e)+q.w+1.04*e);   // the whole share that is mirrored, from every side together
  float q0=2.15*ggx(n,v,uMoon,a,f0); vec3 c=MOON*(uMoonK*sh*q0/(1.+q0*2.)), r=reflect(-v,n); float up=smoothstep(-.25,.25,r.y); r.y=abs(r.y)+.02; float seen=gF*mix(.25,1.,up)*min(.10+1.25*gA.op,1.);
  // the neon in it: the four lights that move, each as wide as it looks from here ...
  for(int i=0;i<4;i++){ vec3 l=uLit[i].xyz-p; float d2=dot(l,l), cut=max(1.-d2*d2/4096.,0.); if(cut>0.) c+=uLitC[i]*(cut*cut/((d2+.0225)*max(uLit[i].w,.01))*ggx(n,v,l*inversesqrt(d2+1e-4),min(a+.075*inversesqrt(d2+.0225),1.),f0)); }
  // ... and the things that stand: a broad shine from the side where they are, and in anything smooth the lights themselves, found where the mirrored ray passes at the height of a cap
  c+=gA.g*(gA.gs*2.*ggx(n,v,gA.ld,max(a,.22),f0));
  { vec3 m=reflect(-v,n); float t=min(abs(.5-gA.hh)/max(abs(m.y),.06),7.);
    c+=textureLod(uGlow,wuv(p.xz+m.xz*t),clamp(log2(1.+t*(a*2.+.05)*4.3)+.5,0.,7.)).rgb*(NEON*3.*gF*(1.+rouse(p)/.30)*exp(-max(gA.hh-1.,0.)*.42)); }
#if defined(CARRY) && defined(FRAG)
  if(rough>.28) return c+vLk*seen;
#endif
  return c+textureLod(uSky,skyUV(normalize(r)),1.+rough*6.).rgb*seen;
}
#else
vec3 glossK(vec3 p,vec3 n,vec3 v,float rough,float f0,float sh){
  float a=rough*rough, nv=max(dot(n,v),0.); vec3 h=normalize(v+uMoon); float nh=max(dot(n,h),0.), nl=max(dot(n,uMoon),0.);
  float d=nh*nh*(a*a-1.)+1.; float D=a*a/(3.1416*d*d); float F=f0+(1.-f0)*pow(1.-max(dot(h,v),0.),5.);
  vec3 c=vec3(0.); if(nl>0.) c=MOON*uMoonK*1.15*min(D*.25*F*nl/(max(nv,nl)*(1.-a*.5)+.1),6.)*sh;
  vec3 r=reflect(-v,n); float up=smoothstep(-.25,.25,r.y); r.y=abs(r.y)+.02; float fr=f0+(1.-f0)*pow(1.-nv,5.)*(1.-rough*.7);
#if defined(CARRY) && defined(FRAG)
  if(rough>.28) return c+vLk*fr*mix(.25,1.,up);
#endif
  return c+textureLod(uSky,skyUV(normalize(r)),1.+rough*6.).rgb*fr*mix(.25,1.,up);
}
#endif
// lay a highlight over a surface. In REAL what is mirrored never gets in: the matter below receives that much less
vec3 over(vec3 c,vec3 s,float k){
#ifdef REAL
  c*=1.-min(gF*k,1.); gS=gS*(1.-min(gF*k,1.))+s*k;
#endif
  return c+s*k; }
vec3 gloss(vec3 p,vec3 n,vec3 v,float rough,float f0){
#ifdef REAL
  gA=air(p);
#endif
  return glossK(p,n,v,rough,f0,dot(n,uMoon)>0.?moonH(p,n,max(p.y-textureLod(uHgt,wuv(p.xz),0.).r,0.))*nigh().x:0.); }
// mist: takes the sky's colour at that bearing and scatters nearby neon into the air
#if defined(CARRY) && defined(FRAG)
vec3 mist(vec3 c, vec3 wp){ c=mix(c,vec3(dot(c,vec3(.25,.45,.30)))*vec3(.80,1.,1.20),vLf.g*.42); return c*(1.-vLf)+vLs; }
#else
vec3 mistF;
vec3 mist(vec3 c, vec3 wp){
  vec3 d=wp-cameraPosition; float L=length(d); vec3 r=d/L;
  if(uSub.y>.5){ vec3 q=1.-exp(-L*vec3(.36,.150,.135)); mistF=q; return c*(1.-q)+brine(r)*q; }   // water swallows red first, and everything soon after
  vec3 mp=cameraPosition+d*.55; float bank=textureLod(uNoise,mp.xz*.018+uTime*vec2(.0022,.0013),2.).r;
  float tau=L HAZE*(.0185*(.82+.60*uMist)+.062*(.45+1.55*uMist)*smoothstep(.34,.66,bank)*exp(-max(min(wp.y,mp.y)-.3,0.)*.42));
  vec3 f=1.-exp(-tau*vec3(.84,1.,1.20));                                       mistF=f;   // blue is lost first, and is what the air gives back
  vec3 s=textureLod(uSky,skyUV(normalize(vec3(r.x,max(r.y,.03),r.z))),3.).rgb;
  s=aura(s,r,L);
  vec3 g=textureLod(uGlow,wuv(cameraPosition.xz+d.xz*.45),4.5).rgb
        +textureLod(uGlow,wuv(wp.xz),4.).rgb;
  float inMap=step(max(abs(wp.x),abs(wp.z)),240.);
  c=mix(c,vec3(dot(c,vec3(.25,.45,.30)))*vec3(.80,1.,1.20),f.g*.42);                                // colour fades with distance before shape does
  float op=mix(1.,textureLod(uOpen,wuv(mp.xz),3.).g,step(max(abs(mp.x),abs(mp.z)),238.)*exp(-max(mp.y-4.,0.)*.25)); s*=.50+.72*op;   // air under closed crowns has little to glow with
  float mr=max(dot(r,uMoon),0.); vec3 veil=MOON*uMoonK*(pow(mr,9.)*.012+pow(mr,2.)*.012+.0060)*(1.-exp(-L*.03));          // air between you and the moonlit side
#ifdef SHAFTS
  // the first ${SHAFT} m of it are followed step by step in post.js: here only what lies beyond is added
  if(uShafts>.5){ float q=min(L,${SHAFT}.)/L; veil*=max(1.-(1.-exp(-L*q*.03))*(1.-exp(-tau*q))/max((1.-exp(-L*.03))*(1.-exp(-tau)),1e-6),0.); }
#endif
#ifdef REAL
  s*=mix(uDusk,1.,max(smoothstep(60.,240.,L),smoothstep(.85,1.,op)));                                        // the haze nearby is as dark as the wood; far out and over the sea it still has to meet the sky
  g=g*NEON*.7+(pulse(cameraPosition+d*.45)+pulse(wp))*NEON;                                  // a beat that passes lights the air it passes through
#else
  g=mix(vec3(dot(g,vec3(.33)))*vec3(.85,1.,1.2),g,.45);
#endif
  return c*(1.-f)+(s*.95+veil)*f+g*inMap*(f*(.115-.045*uMist)*exp(-max(wp.y,0.)*.16));
}
#endif
#if defined(CARRY) && !defined(FRAG)
void carry(vec3 p){ vLs=mist(vec3(0.),p); vLf=mistF; Air a=air(p); vLg=vec4(a.g,a.gs); vLb=vec4(a.bn,a.op); vLd=vec4(a.ld.xz,a.hh,a.up.r/.115); vLk=textureLod(uSky,vec2(.5),6.).rgb; }
#endif
`;

// The wood breathes. Applied to every vertex as a function of its place in the world, so both eyes, all levels of detail
// and all neighbours agree. Nothing moves within 3 m (your footing) nor beyond 70 m (your horizon).
const BREATHE = /* glsl */ `
void main(){ main0();
#ifdef CARRY
  if(gl_Position.z==2.&&gl_Position.w==1.) return; carry(vP);
#endif
  float w=gl_Position.w; if(uAcid<.01||w<2.) return;
  vec3 v=vec3((gl_Position.x-projectionMatrix[2][0]*-w)/projectionMatrix[0][0],(gl_Position.y-projectionMatrix[2][1]*-w)/projectionMatrix[1][1],-w); float L=length(v);
  float k=smoothstep(3.,16.,L)*(1.-smoothstep(40.,70.,L)); if(k<=0.) return;
  vec3 p=v*mat3(viewMatrix)+cameraPosition; float t=uTime*.30;
  vec3 d=vec3(sin(p.y*.55+t+p.z*.21)+.5*sin(p.z*.47-t*.7),.55*sin(p.x*.33+t*.8)+.45*sin(p.z*.29-t),sin(p.x*.41-t*.9)+.5*sin(p.y*.62+t*.6));
  vec4 q=projectionMatrix*vec4(mat3(viewMatrix)*(d*.0062*min(L,26.)*k*min(uAcid,1.2)),0.); gl_Position.xy+=q.xy; }
`;

export const FRAG_OUT = /* glsl */ `
const float LAID=3.0;
// What the wood has been drawing all along: mirrored six ways, folded into itself four times, slowly turning over.
// It lives on the surface at a fixed place in the world, comes up in patches, and is brightest when the heartbeat passes.
vec3 reveal(vec3 c, vec3 p){
  if(uTrip<.02) return c; float L=distance(p,cameraPosition), far=1.-smoothstep(uReach*.45,uReach,L); if(far<=0.) return c;
  vec3 dx=dFdx(p), dy=dFdy(p), n=abs(normalize(cross(dx,dy)+1e-9)); float ax=max(n.x,max(n.y,n.z)), px=max(length(dx),length(dy));
  vec2 q=n.y==ax?p.xz:n.x==ax?p.zy+vec2(0.,.3):p.xy+vec2(.7,.3); float S=n.y==ax?2.6:1.25;
  vec4 w=textureLod(uNoise,p.xz*.045+p.y*.06+DRIFT*.0016,4.), w2=textureLod(uNoise,q*.13-DRIFT*.0021,5.); float kt=COVER*(1.8-.8*COVER), up=smoothstep(.98-.50*kt,1.20-.50*kt,w.r*.9+w2.g*.45+.02);
  if(up<=0.) return c; q+=(w2.rb-.5)*.9;                                     // grown, not ruled
  vec2 g=q/S; g=abs(mod(g,2.)-1.)*S;                                         // mirrored cells, so no seam ever shows
  float th=.62+.30*sin(DRIFT*.031+w.g*3.)+.05*heart(p), s=1., d=1e3, tr=0.; vec2 z=g;
  z=abs(z); z-=2.*min(dot(vec2(-.8660,.5),z),0.)*vec2(-.8660,.5);
  for(int i=0;i<3;i++){ z=abs(z)-vec2(.46,.27)*S*.62; z=rot(th+float(i)*.31)*z*1.62; s*=1.62; float e=abs(length(z)-.42*S)/s; if(e<d){ d=e; tr=float(i); } }
  float wd=.0055+.0035*heart(p), ln=1.-smoothstep(wd,wd+px*1.6,d); ln*=min(1.,wd*2.6/px+.12); float hz=exp(-d*22.);
  float h=heart(p), l=dot(c,vec3(.3,.5,.2)); vec3 col=pal(.27+.20*sin(p.x*.21+p.z*.17+DRIFT*.011+w.b*9.)+tr*.06+length(g)*.06);
  float k=up*far*smoothstep(.5,.72,ax)*uTripG*smoothstep(.04,.4,uTrip);
#ifdef REAL
  // the lines are lamps, on the scale of everything that glows; what lies beside them is lit by them, as strongly as its own colour allows, and less the further off
  h=flare(p); col=tuned(col)*(.05+.24*h)*k*(1.+.9*uAud.x)*(1.+uPeak)*NEON*3.3; float hot=1.-smoothstep(0.,wd*.7+px,d); return c+col*(ln*.16+hot*hot*min(1.,wd*2.6/px+.12)*.9+gB*(wd*5./(d+wd*5.)*(1.-smoothstep(.10,.45,d))));
#endif
  c*=1.-.35*k*(1.-hz); return c+col*(ln*(.05+.24*h)+hz*(.012+.050*h))*k*(1.+.9*uAud.x)*(.55+min(l*5.,.6)); }
#ifdef REAL
// ?real=1, on a trip: the marbling is a film on the surface, thinner than light is long. Its colour turns with the angle you see it at, and it is the mirrored light it colours most:
// that is taken out first (peel) and laid back in the film's colours (sheen), never more of it than arrived
float peel(inout vec3 c,vec3 p,out vec3 s){ float f=min(uTrip*2.,1.), v=dot(gN,gN)>0.?abs(dot(gN,normalize(cameraPosition-p))):1.; s=min(gS,c)*f; c-=s; return f*2.6*(sqrt(1.-(1.-v*v)*.44)-1.); }
vec3 sheen(vec3 s,vec3 p,float turn,float band,float k){ if(k*dot(s,s)<1e-9) return s; float f=max(gF,.02), t=textureLod(uNoise,(p.xz+p.y*vec2(.62,-.79))*.11+uTime*vec2(.0012,-.0009),4.).r;   // it runs thick and thin slowly, in wide bands
  return s*mix(vec3(1.),min((pal(t*4.5+uTime*.004+turn)*1.7+.36)*(1.+2.*band),max(f,.4)/f),min(k*3.,1.)); }
#endif
// Pattern surfacing in real matter: slow marbled contours that bend the colour already there. It adds no light where there is none.
#ifdef LITE
vec3 acid(vec3 c, vec3 p){ // the same marbling from one reading instead of four
  float L=distance(p,cameraPosition), k=uAcid*.55*(1.-smoothstep(5.,16.,L)); if(k<.02) return c; float l=dot(c,vec3(.3,.5,.2)); k*=1.-.45*smoothstep(.03,.16,l);
  vec4 b=texture2D(uNoise,(p.xz+p.y*vec2(.62,-.79))*.27+uTime*vec2(.0012,-.0009)); float ph=(b.r*.65+b.b*.35)*26.-uTime*.20, band=.5+.5*sin(ph); k*=1.-smoothstep(1.2,3.,fwidth(ph));
#ifdef REAL
  { vec3 s; float turn=peel(c,p,s); l=dot(c,vec3(.3,.5,.2)); vec3 ir=pal(b.r*2.2+.30+uTime*.004+L*.015+turn); c=mix(c,l*(ir*2.3+.12),k*(.05+.26*band*band)*(1.-turn)); return c*(1.+k*(.16*band-.10))+sheen(s,p,turn,band,k); }
#endif
  vec3 ir=pal(b.r*2.2+.30+uTime*.004+L*.015); c=mix(c,l*(ir*2.3+.12),k*(.05+.26*band*band)); return c*(1.+k*(.16*band-.10)); }
#else
vec3 acid(vec3 c, vec3 p){
  float L=distance(p,cameraPosition), k=uAcid*.55*(1.-smoothstep(6.,30.,L)); if(k<.01) return c; k*=1.-.45*smoothstep(.03,.16,dot(c,vec3(.3,.5,.2)));   // bright things need no help
#ifdef REAL
  vec3 s; float turn=peel(c,p,s);
#endif
  vec3 fa=abs(normalize(cross(dFdx(p),dFdy(p))+1e-9)); float flatn=1.-smoothstep(.55,.95,fa.y);       // broad and faint underfoot, finer on trunks and caps
  fa=pow(fa,vec3(3.)); fa/=fa.x+fa.y+fa.z; vec2 q=p.xz+p.y*vec2(.62,-.79); k*=mix(.55,1.,flatn);
  vec4 a=texture2D(uNoise,q*.15+uTime*vec2(.0014,-.0010)), b=vec4(0.); { vec2 wq=(a.rg-.5)*2.4-uTime*.0036; if(fa.y>.08) b+=fa.y*texture2D(uNoise,(p.xz+wq)*.33); if(fa.x>.08) b+=fa.x*texture2D(uNoise,(p.zy+wq)*.33); if(fa.z>.08) b+=fa.z*texture2D(uNoise,(p.xy+wq)*.33); }
  float h=b.r*.65+a.b*.35, ph=h*mix(24.,38.,flatn)-uTime*.20, aa=1.-smoothstep(1.2,3.,fwidth(ph)), l=dot(c,vec3(.3,.5,.2));
  float band=.5+.5*sin(ph), fine=.5+.5*sin(ph*3.+b.g*8.)*flatn*(1.-smoothstep(.5,1.2,fwidth(ph)));
  float an=(band-.5)*.9*k*aa*smoothstep(.004,.04,l), cs=cos(an), sn=sin(an); vec3 g=vec3(.57735); c=max(c*cs+cross(g,c)*sn+g*dot(g,c)*(1.-cs),0.);
#ifdef REAL
  vec3 ir=pal(h*2.2+.30+uTime*.004+L*.015+turn); c=mix(c,l*(ir*2.3+.12),k*aa*(.05+.24*band*band)*(1.-turn));
  return c*(1.+k*aa*(.30*band*fine-.10))+sheen(s,p,turn,band,k*aa);
#else
  vec3 ir=pal(h*2.2+.30+uTime*.004+L*.015); c=mix(c,l*(ir*2.3+.12),k*aa*(.05+.24*band*band));
  return c*(1.+k*aa*(.30*band*fine-.10));
#endif
}
#endif
// Detail without end: three sizes of the same grown pattern, one fading out as you approach while a finer one fades in
vec3 lace(vec3 c, vec3 p){
  float L=distance(p,cameraPosition);
#ifdef LITE
  float k=1.-smoothstep(1.2,3.2,L);
#else
  float k=1.-smoothstep(1.4,5.,L);
#endif
  if(k<.01) return c;
  vec4 t=relief(p,L); bool top=gLt, side=gLs; vec2 q=top?p.xz:side?p.zy:p.xy, m=top?uMoon.xz:side?uMoon.zy:uMoon.xy;
  vec3 o=vec3(dot(t.xy,m),t.zw); float up=top?.55:1.; k*=up; float groove=1.-smoothstep(.25,.62,o.y);
  c*=clamp(1.+o.x*2.3*k,.5,1.7)*mix(1.,.55+.80*o.y,k*.85);
  float l0=dot(c,vec3(.3,.5,.2)); vec3 ir=pal(o.z*.9+q.x*.13+q.y*.09+.35+uTime*.006);
  c=mix(c,l0*(ir*2.2+.15),k*uAcid*.12*groove);
  return c+ir*groove*groove*uAcid*k*(1.-smoothstep(.25,1.3,L))*.020; }       // only for those who come very close
vec3 mistW(vec3 c, vec3 p){ return mist(acid(c,p),p); }
vec3 mistR(vec3 c, vec3 p){ return mist(reveal(acid(lace(c,p),p),p),p); }
vec3 mistA(vec3 c, vec3 p){ return mist(acid(lace(c,p),p),p); }
// what a camera and an eye make of the light: once for every material, or with ?real=1 once for the whole picture (post.js)
void film(vec3 c, float a){
  float l=dot(c,vec3(.3,.5,.2));
  // in the dark, rods take over: reds sink, blue-greens lift, colour thins out
  float rod=dot(c,vec3(.05,.52,.55)); c=mix(c,rod*vec3(.74,1.,1.24),.30*(1.-.6*uAcid)*smoothstep(.3,.9,uEye)*(1.-smoothstep(.004,.075,l)));
  // vivid where something truly glows, untouched in the dark; and no glow may grow loud enough to drown the night
  { float hi=max(c.r,max(c.g,c.b)), lo=min(c.r,min(c.g,c.b)), v=smoothstep(.02,.14,l)*smoothstep(.25,.7,(hi-lo)/(hi+1e-4)); c=max(mix(vec3(l),c,1.+.55*v+.42*uTrip),0.); c*=1./(1.+max(l-.30,0.)*1.0*v); }
  { float hi=max(c.r,max(c.g,c.b)), lo=min(c.r,min(c.g,c.b)), s=(hi-lo)/(hi+1e-4); c=mix(c,vec3(hi*.45+l*.55),.20*smoothstep(.55,1.,s)*(1.-.6*uTrip)); }   // nothing in nature is one pure colour
  c+=max(l-1.,0.)*.25;                 // hot cores bleach towards white
  // AgX film curve: bright colour bleaches the way film does, instead of clipping to a pure hue; then a night grade
  c=mat3(.842479,.0423283,.0423757,.0784336,.878469,.0784336,.0792237,.0791661,.879143)*(c*1.80);
  c=clamp((log2(max(c,1e-10))+13.9)/17.93,0.,1.);
#ifdef LITE
  gl_FragColor=vec4(textureLod(uGrade,c*(47./48.)+.5/48.,0.).rgb,a);      // see grade()
#else
  vec3 x2=c*c, x4=x2*x2;
  c=max(15.5*x4*x2-40.14*x4*c+31.96*x4-6.868*x2*c+.4298*x2+.1191*c-.00232,0.);
  float lg=dot(c,vec3(.2126,.7152,.0722)); c=pow(c,vec3(1.52)); lg=pow(lg,1.52); c=max(lg+(c-lg)*1.20,0.);
  c=mat3(1.19688,-.0528969,-.0529716,-.0980209,1.1519,-.0980435,-.0990297,-.0989612,1.15107)*c; c=pow(max(c,0.),vec3(2.2));
  gl_FragColor=vec4(c,a);
  #include <colorspace_fragment>
#endif
  // dither: 8-bit panels band badly in near-black gradients
  gl_FragColor.rgb+=(fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))-.5)/255.;
}
void finish(vec3 c, float a){
  c=max(c,vec3(0.))*uEye*uLight;
#ifdef HDR
#ifdef ADDS
  // light laid over light: the film's curve comes after the sum now and flattens it. LAID gives that back, the more the brighter a thing glows; faint stars and beams need none
  { float l=dot(c,vec3(.3,.5,.2)); c*=1.+LAID*l/(l+.02); }
#endif
#if defined(TAA) && defined(STIR)
  if(uTaa>.5) a=STIR;                  // what the wind moves says so in the alpha nobody else needs: whole numbers stand still, see post.js
#endif
  gl_FragColor=vec4(min(c,vec3(99.)),a);
#else
  film(c,a);
#endif
}
`;

// every material made here can be switched between its full and its lite self; both stay compiled once seen
// and what the visitor asked for in the address stays on through every change
const MATS = [],
  STAY = real ? { REAL: '' } : {},
  DEF = { ...STAY };
export const lite = { on: false };
export function dress(d) {
  for (const k in DEF) delete DEF[k];
  const { PRE, PLAIN, ...rest } = d;
  Object.assign(DEF, rest, STAY);
  lite.on = 'LITE' in d;
  for (const m of MATS) {
    m.defines = { ...m.own, ...DEF };
    if (PRE !== undefined && 'LEAFY' in m.own) m.defines.PRE = '';
    if (PLAIN && PLAIN === m.tag) m.defines.PLAIN = '';
    m.dressed?.(m.defines);
    m.needsUpdate = true;
  }
}
// water is laid over what is there exactly as before; only the alpha below it is halved, which marks it as moving (see STIR in finish)
const WAVES = {
  blending: THREE.CustomBlending,
  blendSrc: THREE.SrcAlphaFactor,
  blendDst: THREE.OneMinusSrcAlphaFactor,
  blendSrcAlpha: THREE.ZeroFactor,
  blendDstAlpha: THREE.ConstantAlphaFactor,
  blendAlpha: 0.5,
};
// with ?real=1 on a screen the materials hand on plain linear light, and post.js develops it. In the headset they finish it themselves
export function linear(on) {
  if ('HDR' in STAY === on) return;
  for (const d of [STAY, DEF, ...MATS.map((m) => m.defines)]) {
    on ? (d.HDR = '') : delete d.HDR;
    on ? (d.TAA = '') : delete d.TAA;
    on ? (d.SHAFTS = '') : delete d.SHAFTS;
    on ? (d.CONTACT = '') : delete d.CONTACT;
  }
  waves(on && U.uTaa.value > 0.5);
  for (const m of MATS) m.needsUpdate = true;
}
export function waves(on) {
  for (const m of MATS) if ('WAVES' in m.own) Object.assign(m, on ? WAVES : { blending: THREE.NormalBlending });
}
export function mat(vs, fs, opts = {}, extra = {}, defs = {}) {
  const own = {
      ...defs,
      ...(/varying vec3 [^;]*\bvP\b/.test(vs) ? { HAS_P: '' } : {}),
      ...(real && opts.blending === THREE.AdditiveBlending ? { ADDS: '' } : {}),
    },
    m = new THREE.ShaderMaterial({
      uniforms: { ...U, ...extra },
      vertexShader: COMMON + vs.replace(/void\s+main\s*\(\s*\)/, 'void main0()') + BREATHE,
      fragmentShader:
        '#define FRAG\n' +
        COMMON +
        FRAG_OUT +
        fs
          .replace(/\bmist\(/g, 'mistA(')
          .replace(
            /void\s+main\s*\(\s*\)\s*\{/,
            '$&\n' +
              (/\bvN\b/.test(fs) ? '#ifdef REAL\n  gN=normalize(vN);\n#endif\n' : '') +
              '#if defined(FLAT) || (defined(PLAIN) && !defined(LEAFY))\n  gl_FragColor=vec4(.010,.018,.022,1.); return;\n#endif\n',
          ),
      ...opts,
      defines: { ...own, ...DEF },
    });
  m.own = own;
  MATS.push(m);
  return m;
}
// lets a Field dissolve one level of detail into the next: iF 0 whole, +k arriving, -k leaving, both by the same grain so together they are always one plant
export function soften(m) {
  const v = m.vertexShader,
    f = m.fragmentShader;
  m.soft = true;
  m.vertexShader = 'attribute float iF; varying float vFd;\n' + v.replace(/void main0\(\)\s*\{/, '$& vFd=iF;');
  m.fragmentShader =
    'varying float vFd;\n' +
    f.replace(
      /void\s+main\s*\(\s*\)\s*\{/,
      '$&\n#ifdef PREDONE\n if(uFirst>.5)\n#endif\n if(vFd!=0.){ float g=GRAIN; if(vFd>0.?g>=vFd:g<-vFd) discard; }\n',
    );
  if (m.vertexShader.indexOf('vFd=iF') < 0 || m.fragmentShader.indexOf('discard; }') < 0)
    throw new Error('soften: main not found');
  return m;
}
// JS twin of pal()
export function pal(h, out = new THREE.Vector3()) {
  const f = (o) => {
    const c = 0.5 + 0.5 * Math.cos(6.28318 * (h + o));
    return c * c;
  };
  return out.set(f(0), f(0.33), f(0.67));
}
