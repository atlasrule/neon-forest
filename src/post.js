// ?real=1 on a screen: the wood is drawn in linear light and developed once, at the very end, as a camera would. Never in the headset, where every
// material still finishes its own colour (see finish() in glsl.js).   ?bloom=0 leaves out the glow of the lens, ?exposure=fixed the exposure that follows the light
// All of it can be turned while you walk: the flags and the dials are listed in mods.js, turn() switches a part on or off
// Each frame is drawn smaller than the screen and a fraction of a dot aside, and the full picture is put together from many of them (RESOLVE).   ?taa=0 draws it whole, with MSAA
// ?shafts=0 and ?contact=0 leave out the two half-size passes that ask how far away things are: moonlight in the mist (BEAMS), and what small things close by keep away (NEAR)
// ?internal=0.65 fixes how much smaller; otherwise fluid() in main.js chooses, and ?bench=1 takes 0.65
import * as THREE from '../vendor/three.module.js';
import { SONG } from './song.js';
import { COMMON, FRAG_OUT, RECALL, SHAFT, U, linear, waves } from './glsl.js';
const LEVELS = 5,
  LUM = 64, // the small picture the exposure is read from
  KEY = -6.1, // what counts as an ordinary night: the average log2 of the light in the wood
  FOLLOW = 0.5, // how much of a difference is evened out: a dark place must stay a darker place
  MOST = 1.5, // stops, when it gets brighter
  OPEN = 0.35, // and when it gets darker: the deep wood is lit by what glows there, and stays dark in between
  PLAIN = 0.08, // how much of that is left out in the open: as much as the haze of mist() had there
  TALL = 19, // metres: above the highest leaf
  HALTON = [1, 2, 3, 4, 5, 6, 7, 8].map((i) => [halton(i, 2) - 0.5, halton(i, 3) - 0.5]); // where in its dot each of eight frames looks
function halton(i, b) {
  let r = 0;
  for (let f = 1 / b; i; i = Math.floor(i / b), f /= b) r += f * (i % b);
  return r;
}
const VS = 'varying vec2 vU; void main(){ vU=uv; gl_Position=vec4(position.xy,0.,1.); }',
  target = (w, h, o) =>
    new THREE.WebGLRenderTarget(w, h, {
      type: THREE.HalfFloatType,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: false,
      ...o,
    }),
  pass = (fs, uniforms, o) =>
    new THREE.ShaderMaterial({
      vertexShader: VS,
      fragmentShader: 'varying vec2 vU;' + fs,
      uniforms,
      depthTest: false,
      depthWrite: false,
      ...o,
    });
// 13 looks in five overlapping squares, so that nothing small flickers on its way down. The first time each square counts less the brighter it is: one hot pixel is not a lamp
const DOWN = /* glsl */ `uniform sampler2D t; uniform vec2 uPx;
  vec3 s(float x,float y){ return texture2D(t,vU+vec2(x,y)*uPx).rgb; }
  void main(){ vec3 a=s(-2.,2.),b=s(0.,2.),c=s(2.,2.),d=s(-2.,0.),e=s(0.,0.),f=s(2.,0.),g=s(-2.,-2.),h=s(0.,-2.),i=s(2.,-2.);
    vec3 m=(s(-1.,1.)+s(1.,1.)+s(-1.,-1.)+s(1.,-1.))*.25, A=(a+b+d+e)*.25, B=(b+c+e+f)*.25, C=(d+e+g+h)*.25, D=(e+f+h+i)*.25;
#ifdef FIRST
#define W(x) 1./(1.+4.*dot(x,vec3(.2126,.7152,.0722)))
    float w=.5*W(m), wa=.125*W(A), wb=.125*W(B), wc=.125*W(C), wd=.125*W(D); gl_FragColor=vec4((m*w+A*wa+B*wb+C*wc+D*wd)/(w+wa+wb+wc+wd),1.);
#else
    gl_FragColor=vec4(m*.5+(A+B+C+D)*.125,1.);
#endif
  }`,
  UP = /* glsl */ `uniform sampler2D t; uniform vec2 uPx; uniform float uWide; vec3 s(float x,float y){ return texture2D(t,vU+vec2(x,y)*uPx).rgb; }
  void main(){ gl_FragColor=vec4((s(0.,0.)*4.+(s(1.,0.)+s(-1.,0.)+s(0.,1.)+s(0.,-1.))*2.+s(1.,1.)+s(-1.,1.)+s(1.,-1.)+s(-1.,-1.))/16.,uWide); }`,
  // your own eyes (uEye) and the brightness you chose are taken out again, or the camera would undo them
  METER = /* glsl */ `uniform sampler2D t; uniform float uEye,uLight;
  void main(){ float s=0.; for(int y=0;y<4;y++) for(int x=0;x<4;x++) s+=log2(max(dot(textureLod(t,vU+(vec2(x,y)-1.5)/${4 * LUM}.,0.).rgb,vec3(.2126,.7152,.0722))/(uEye*uLight),1e-4)); gl_FragColor=vec4(s/16.); }`,
  // quick to close when it gets brighter, slow to open in the dark: nine tenths and more of the way in 1.5 s and in 6 s.   Something you ate never makes it close
  ADAPT = /* glsl */ `uniform sampler2D t,tWas; uniform float uDt,uTrip;
  void main(){ float was=texelFetch(tWas,ivec2(0),0).r, to=clamp((${KEY.toFixed(2)}-textureLod(t,vec2(.5),${Math.log2(LUM)}.).r)*${FOLLOW.toFixed(2)},-${MOST},${OPEN}); to=max(to,to*(1.-uTrip));
    gl_FragColor=vec4(uDt<0.?to:mix(was,to,1.-exp(-uDt*3./(to<was?1.5:6.)))); }`;

// What the frames before have gathered (tWas: YCoCg, evened out by EVEN so that one hot dot cannot flicker, and in a how much of the sky shows) is fetched from where each point was
// then, held to what its neighbourhood looks like now, and a little of this frame is added: more where a sample fell close by, more where wind or waves move things
const EVEN = 4,
  SMALL = 'ivec2(floor(vU*uIn+uJit))',
  RESOLVE = /* glsl */ `uniform sampler2D tNow,tDepth,tWas; uniform vec2 uIn,uOut,uJit; uniform mat4 uBack; uniform float uCut,uNear,uFar;
  vec3 pack(vec3 c){ c=min(max(c,0.),99.); c/=1.+${EVEN}.*dot(c,vec3(.25,.5,.25)); return vec3(dot(c,vec3(.25,.5,.25)),.5*(c.r-c.b),.5*c.g-.25*(c.r+c.b)); }
  void main(){ vec2 p=vU*uIn+uJit, k=uOut/uIn; ivec2 c=${SMALL}, hi=ivec2(uIn)-1; vec4 m1=vec4(0.), m2=vec4(0.), sum=vec4(0.); float ws=0., wm=0., d=1., stir=0.;
    for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){ ivec2 q=clamp(c+ivec2(x,y),ivec2(0),hi); vec4 s=texelFetch(tNow,q,0); float z=texelFetch(tDepth,q,0).r, a=fract(s.a); a=2.*min(a,1.-a);
      vec4 v=vec4(pack(s.rgb),z==1.&&a<.1?1.:0.); vec2 o=(vec2(q)+.5-p)*k; float w=exp(-2.29*dot(o,o)); sum+=v*w; ws+=w; wm=max(wm,w); m1+=v; m2+=v*v; d=min(d,z); stir=max(stir,a); }
    vec4 now=sum/ws, h=uBack*vec4(vU*2.-1.,d*2.-1.,1.); vec2 u=h.xy/h.w*.5+.5; if(uCut>.5||h.w<=0.||u!=clamp(u,0.,1.)){ gl_FragColor=now; return; }
    // Catmull-Rom in five looks: the picture is fetched again every frame, and anything softer would melt it
    vec2 x=u*uOut, t1=floor(x-.5)+.5, f=x-t1, w0=f*(-.5+f*(1.-.5*f)), w1=1.+f*f*(-2.5+1.5*f), w2=f*(.5+f*(2.-1.5*f)), w3=f*f*(-.5+.5*f), w12=w1+w2, a=(t1-1.)/uOut, b=(t1+w2/w12)/uOut, e=(t1+2.)/uOut;
    vec4 was=(texture2D(tWas,b)*w12.x+texture2D(tWas,vec2(a.x,b.y))*w0.x+texture2D(tWas,vec2(e.x,b.y))*w3.x)*w12.y+(texture2D(tWas,vec2(b.x,a.y))*w0.y+texture2D(tWas,vec2(b.x,e.y))*w3.y)*w12.x;
    was/=(w12.x+w0.x+w3.x)*w12.y+(w0.y+w3.y)*w12.x;
    float move=min(length((u-vU)*uOut),1.), L=2.*uNear*uFar/(uFar+uNear-(d*2.-1.)*(uFar-uNear)); stir/=1.+L*.08;      // the same breeze moves a far leaf by less than a dot
    m1/=9.; vec4 r=sqrt(max(m2/9.-m1*m1,0.))*mix(2.,1.,max(move,stir))+1e-4, g=was-m1; vec3 n=abs(g.rgb/r.rgb); g.rgb/=max(max(n.r,max(n.g,n.b)),1.); g.a=clamp(g.a,-r.a,r.a);
    gl_FragColor=mix(m1+g,now,max(mix(.06,.16,move)*max(wm,.1),stir*.30)); }`,
  // back to plain light, with the depth of this frame beneath it for what is still to come
  SPREAD = /* glsl */ `uniform sampler2D tWas,tDepth; uniform vec2 uIn,uJit;
  void main(){ vec4 s=texelFetch(tWas,ivec2(gl_FragCoord.xy),0); float t=s.x-s.z; vec3 c=max(vec3(t+s.y,s.x+s.z,t-s.y),0.); gl_FragColor=vec4(c/max(1.-${EVEN}.*dot(c,vec3(.25,.5,.25)),.002),clamp(s.a,0.,1.));
    gl_FragDepth=texelFetch(tDepth,clamp(${SMALL},ivec2(0),ivec2(uIn)-1),0).r; }`;
// Both work at half the size of what is drawn: the dot at x, y looks where the drawn dot 2x, 2y does
const EYE = /* glsl */ `uniform sampler2D tDepth; uniform vec4 uPj; uniform vec2 uIn; uniform float uNear,uFar;
  float deep(ivec2 q){ return 2.*uNear*uFar/(uFar+uNear-(texelFetch(tDepth,clamp(q,ivec2(0),ivec2(uIn)-1),0).r*2.-1.)*(uFar-uNear)); }
  vec3 ray(vec2 q){ return vec3((q/uIn*2.-1.+uPj.zw)/uPj.xy,-1.); }
`,
  // What small things close by keep away: x of the moon (12 steps towards it, .35 m), y of the light around (four ways, three looks each, half a metre). The baked shadows know nothing
  // so small. The surfaces ask for it in the next frame, while light from the moon and light from around are still two things: see nigh() in glsl.js
  NEAR = /* glsl */ `${RECALL}${EYE}uniform vec3 uTo; uniform vec2 uJog;
  float grain(vec2 p){ return fract(52.9829189*fract(dot(floor(p)+uJog,vec2(.06711056,.00583715)))); }
  void main(){ ivec2 c=ivec2(gl_FragCoord.xy)*2; float z=deep(c); if(z>30.){ gl_FragColor=vec4(1.,1.,z,1.); return; }
    vec2 m=vec2(c)+.5; vec3 P=ray(m)*z; float g=grain(gl_FragCoord.xy), j=grain(gl_FragCoord.yx+37.);
    float zr=deep(c+ivec2(1,0)), zl=deep(c-ivec2(1,0)), zu=deep(c+ivec2(0,1)), zd=deep(c-ivec2(0,1));      // which way the surface faces: on each side the neighbour that belongs to it
    vec3 dx=abs(zr-z)<abs(zl-z)?ray(m+vec2(1.,0.))*zr-P:P-ray(m-vec2(1.,0.))*zl, dy=abs(zu-z)<abs(zd-z)?ray(m+vec2(0.,1.))*zu-P:P-ray(m-vec2(0.,1.))*zd, N=normalize(cross(dx,dy)+vec3(0.,0.,1e-9));
    float R=min(.25*uPj.y*uIn.y/z,90.), oc=0.;
    for(int i=0;i<4;i++){ float a=(float(i)+g)*1.5708, h=0.; vec2 d=vec2(cos(a),sin(a))*R; for(int k=0;k<3;k++){ vec2 q=floor(m+d*(float(k)+j+.1)/3.)+.5; vec3 v=ray(q)*deep(ivec2(q))-P; float l=dot(v,v); h=max(h,(dot(v,N)*inversesqrt(l+1e-5)-.12)*max(1.-l*4.,0.)); } oc+=h; }
    // a surface turned away from the moon is not asked: its light, if any, comes through it
    float sh=1., mw=dot(N,uTo); if(mw>0.){ vec3 O=P+N*(.004+.002*z); for(int i=0;i<12;i++){ float t=(float(i)+j)/12.; vec3 p=O+uTo*(t*.35); if(p.z>-uNear) break; vec2 q=(uPj.xy*p.xy/-p.z-uPj.zw)*.5+.5; if(q!=clamp(q,0.,1.)) break;
      float d=-p.z-deep(ivec2(q*uIn)); if(d>.006+.003*z&&d<.08+.004*z){ sh=smoothstep(.5,1.,t); break; } } sh=mix(1.,sh,smoothstep(0.,.25,mw)); }     // what is further in front than a few steps is something else, with air behind it
    vec2 o=mix(vec2(sh,max(1.-oc*.22,.35)),vec2(1.),smoothstep(18.,30.,z)); vec3 was=recall(vec3(m/uIn,texelFetch(tDepth,c,0).r),z);
    gl_FragColor=vec4(mix(o,was.xy,was.z*.85),z,1.); }`,
  // Moonlight on its way through the mist, 20 steps from the eye to what is seen there or ${SHAFT} m. x the light, y how far away
  // The mist is that of mist() in glsl.js, only asked for at every step. Seen against the moon it shines most (Henyey and Greenstein, g = .6)
  BEAMS = /* glsl */ `
#define cameraPosition uFrom
  uniform vec3 uFrom; uniform mat4 uCam;
  ${COMMON}${EYE}
  // above 8.5 m there is no sheet to look up to: there the light is followed back down the moon's ray to the last one. What was stopped anywhere up there counts as dark. No crown is taller than ${TALL} m
  float through(vec3 p){ float h=max(p.y-textureLod(uHgt,wuv(p.xz),0.).r,0.), v=h<8.5?moonH(p,vec3(0.),h):1., k=smoothstep(7.5,8.5,h)*(1.-smoothstep(${TALL - 2}.,${TALL}.,h)); if(h>${TALL}.) return 1.;
    if(k>0.&&uBaked>.5&&max(abs(p.x),abs(p.z))<236.){ float a=textureLod(uMoonD,wuv(p.xz-uMoon.xz/uMoon.y*(h-8.5)),clamp(log2(distance(p,uFrom)*.045),0.,4.)).a; v=mix(v,a*a,k); } return v; }
  void main(){ ivec2 c=ivec2(gl_FragCoord.xy)*2; float z=deep(c); vec3 r=mat3(uCam)*ray(vec2(c)+.5); float l=length(r), own=z<240.?${PLAIN}:0., dx=min(z*l,${SHAFT}.)/20., j=GRAIN, T=1., s=0.; r/=l;
    for(int i=0;i<20;i++){ vec3 p=uFrom+r*((float(i)+j)*dx); float b=textureLod(uNoise,p.xz*.018+uTime*vec2(.0022,.0013),2.).r;
      float e=exp(-dx HAZE*(.0185*(.82+.60*uMist)+.062*(.45+1.55*uMist)*smoothstep(.34,.66,b)*exp(-max(p.y-.3,0.)*.42)));
      vec2 a=p.xz+uMoon.xz/uMoon.y*(6.-max(p.y,0.)); float o=mix(1.,textureLod(uOpen,wuv(a),3.5).g,step(max(abs(a.x),abs(a.y)),238.));      // where the light came in: under open sky there are no beams, only haze; and the sky itself is painted with its own
      s+=T*(1.-e)*through(p)*mix(1.,own,smoothstep(.35,.70,o)); T*=e; }
    gl_FragColor=vec4(s*.0509/pow(1.36-1.2*dot(r,uMoon),1.5),z,0.,1.); }`,
  // laid over the picture before anything else looks at it. Only looks as deep as this dot count, and beyond ${SHAFT} m all are the same
  LAY = /* glsl */ `${COMMON}${EYE}uniform sampler2D tNow,tBeams; uniform float uShine;
  void main(){ ivec2 q=ivec2(gl_FragCoord.xy), hi=textureSize(tBeams,0)-1; float z=min(deep(q),${SHAFT}.), ws=0., s=0.; vec2 x=(gl_FragCoord.xy-.5)*.5; ivec2 i=ivec2(floor(x+.5));
    for(int a=-1;a<=1;a++) for(int b=-1;b<=1;b++){ ivec2 k=clamp(i+ivec2(a,b),ivec2(0),hi); vec2 t=texelFetch(tBeams,k,0).rg, o=vec2(k)-x; float w=exp(-dot(o,o))/(.02+abs(min(t.y,${SHAFT}.)-z)/z); s+=t.x*w; ws+=w; }
    vec4 c=texelFetch(tNow,q,0); gl_FragColor=vec4(c.rgb+MOON*vec3(.84,1.,1.20)*(uMoonK*uEye*uLight*uShine*s/ws),c.a); }`;
// what the visitor asks of the picture itself, before the film and after it. Nothing asked, nothing done
const GRADE = /* glsl */ `uniform vec4 uGrade; uniform vec2 uRim;      // contrast, colour, warmth, - ; how dark the corners, how much grain
  vec3 grade(vec3 c){ c*=exp2(vec3(.55,.05,-.75)*uGrade.z); float l=max(dot(c,vec3(.2126,.7152,.0722)),1e-5);
    float k=pow(clamp(l,1e-4,1.)/.015,uGrade.x-1.); c=max(mix(vec3(l),c,uGrade.y),0.)*k;      // .015: an ordinary night, which stays as bright as it is
    vec2 q=vU*2.-1.; return c*(1.-uRim.x*smoothstep(.25,1.7,dot(q,q))); }
  void dust(){ vec3 p=vec3(floor(gl_FragCoord.xy),floor(uTime*24.)); float l=dot(gl_FragColor.rgb,vec3(.3,.6,.1));
    gl_FragColor.rgb+=(h21(p.xy+p.z*vec2(17.13,9.71))+h21(p.yx+p.z*vec2(5.39,23.3))-1.)*uRim.y*.10*(.35+.65*smoothstep(0.,.25,l))*(1.-.6*l); }
`;
const STARS = {
  blending: THREE.CustomBlending,
  blendSrc: THREE.DstAlphaFactor,
  blendDst: THREE.OneFactor,
  blendSrcAlpha: THREE.ZeroFactor,
  blendDstAlpha: THREE.OneFactor,
  depthTest: false,
};

export class Post {
  constructor(renderer) {
    this.r = renderer;
    this.taa = this.shafts = this.contact = this.bloom = this.auto = true;
    this.speed = 1; // of the exposure
    this.hold = 0; // 1: it stays as it is, see song.js
    // the dials. bloom: how much of the light the lens spreads, wide: how much of each size of glow comes from the next wider one, shine: how bright the mist is where the moon gets in
    // between the crowns, gain: times the exposure
    this.dials = {
      bloom: { value: 0.04 },
      wide: { value: 0.6 },
      shine: { value: 0.3 },
      gain: { value: 1 },
      grade: { value: new THREE.Vector4(1, 1, 0, 0) },
      rim: { value: new THREE.Vector2() },
    };
    const D = this.dials;
    this.on = false;
    this.fresh = true; // the first look at a place is exposed for at once
    this.size = new THREE.Vector2();
    this.cam = new THREE.Camera();
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
    this.quad.frustumCulled = false;
    this.hdr = target(1, 1, { depthBuffer: true, depthTexture: new THREE.DepthTexture(1, 1) });
    this.n = 0;
    this.eyes = {
      tDepth: { value: this.hdr.depthTexture },
      uPj: { value: new THREE.Vector4() },
      uIn: { value: new THREE.Vector2() },
      uNear: { value: 1 },
      uFar: { value: 1 },
      uFrom: { value: new THREE.Vector3() },
      uCam: { value: new THREE.Matrix4() },
      uTo: { value: new THREE.Vector3() },
    };
    this.seen = new THREE.Matrix4();
    this.con = [target(1, 1), target(1, 1)];
    this.near = pass(NEAR, { ...U, ...this.eyes });
    this.beams = target(1, 1, { format: THREE.RGFormat });
    this.half = [...this.con, this.beams];
    this.lit = target(1, 1);
    const defines = { FRAG: '', REAL: '', TAA: '' };
    this.march = pass(BEAMS, { ...U, ...this.eyes }, { defines });
    this.lay = pass(
      LAY,
      {
        ...U,
        ...this.eyes,
        tNow: { value: this.hdr.texture },
        tBeams: { value: this.beams.texture },
        uShine: D.shine,
      },
      { defines },
    );
    this.full = target(1, 1, { depthBuffer: true }); // the whole picture, at the size of the screen
    this.pinned = false; // a size somebody asked for, which fluid() leaves alone
    this.scale = 0.75;
    this.was = [target(1, 1), target(1, 1)];
    this.vp = new THREE.Matrix4();
    this.vpWas = new THREE.Matrix4();
    this.eye = new THREE.Vector3();
    this.plain = new THREE.Matrix4();
    const u = {
      tNow: { value: this.hdr.texture },
      tDepth: { value: this.hdr.depthTexture },
      tWas: { value: null },
      uIn: { value: new THREE.Vector2() },
      uOut: { value: this.size },
      uJit: { value: new THREE.Vector2() },
      uBack: { value: new THREE.Matrix4() },
      uCut: { value: 1 },
      uNear: { value: 1 },
      uFar: { value: 1 },
    };
    this.resolve = pass(RESOLVE, u);
    this.spread = pass(SPREAD, u, { depthTest: true, depthFunc: THREE.AlwaysDepth, depthWrite: true });
    this.cut = true; // nothing gathered yet, or nothing that still holds
    document.addEventListener('visibilitychange', () => (this.cut = true));
    this.glow = Array.from({ length: LEVELS }, () => target(1, 1));
    const px = () => ({ t: { value: null }, uPx: { value: new THREE.Vector2() } });
    this.first = pass(DOWN, px(), { defines: { FIRST: '' } });
    this.down = pass(DOWN, px());
    this.up = pass(UP, { ...px(), uWide: { value: 0 } }, { transparent: true });
    this.lum = target(LUM, LUM, { generateMipmaps: true, minFilter: THREE.LinearMipmapNearestFilter });
    // whole floats: with half of them a slow step would be too small to count, and the exposure would stick
    const one = { type: THREE.FloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter };
    this.exp = [target(1, 1, one), target(1, 1, one)];
    this.meter = pass(METER, { t: { value: null }, uEye: U.uEye, uLight: U.uLight });
    this.adapt = pass(ADAPT, {
      t: { value: this.lum.texture },
      tWas: { value: null },
      uDt: { value: 0 },
      uTrip: U.uTrip,
    });
    this.last = new THREE.ShaderMaterial({
      uniforms: {
        ...U,
        tHdr: { value: null },
        tGlow: { value: null },
        tExp: { value: null },
        uAuto: { value: 1 },
        uBloom: { value: 0 },
        uGain: D.gain,
        uAsked: { value: 0 },
        uGrade: D.grade,
        uRim: D.rim,
      },
      depthTest: false,
      depthWrite: false,
      vertexShader: /* glsl */ `varying vec2 vU; varying float vE; uniform sampler2D tExp; uniform float uAuto,uGain;
      void main(){ vU=uv; vE=uGain; if(uAuto>.5) vE*=exp2(texelFetch(tExp,ivec2(0),0).r); gl_Position=vec4(position.xy,0.,1.); }`,
      fragmentShader:
        '#define FRAG\n' +
        COMMON +
        FRAG_OUT +
        'varying vec2 vU; varying float vE; uniform sampler2D tHdr,tGlow; uniform float uBloom,uAsked;' +
        GRADE +
        /* glsl */ `
      void main(){ vec3 c=texelFetch(tHdr,ivec2(gl_FragCoord.xy),0).rgb; if(uBloom>0.) c=mix(c,texture2D(tGlow,vU).rgb,uBloom); c*=vE;
        if(uAsked>.5) c=grade(c); film(c,1.); if(uAsked>.5&&uRim.y>0.) dust(); }`,
    });
  }
  // one part on or off, at once. What it kept in the graphics chip goes when it is not needed, and comes back by itself: three makes a picture when it is first drawn into
  turn(k, on) {
    if (this[k] === on) return;
    this[k] = on;
    if (k === 'taa') {
      U.uTaa.value = +on;
      waves(on && this.on);
      this.hdr.samples = on ? 0 : 4;
      this.hdr.dispose();
      for (const t of [this.full, ...this.was]) t.dispose();
      this.cut = true;
    }
    if (k === 'shafts') U.uShafts.value = +on;
    if (k === 'shafts' && !on) for (const t of [this.beams, this.lit]) t.dispose();
    if (k === 'contact') for (const t of this.con) t.dispose();
    if (k !== 'bloom' && k !== 'auto') U.uConS.value.z = 0; // nobody has looked at what stands close by yet
    if (k === 'bloom' && !on) for (const t of this.glow) t.dispose();
    if (k === 'auto') this.fresh = true;
  }
  // the same size as the picture on the screen, whoever changed it: fluid(), the window or the benchmark. setSize() lets go of the old one
  fit() {
    const { x, y } = this.r.getDrawingBufferSize(this.size),
      k = this.taa ? this.scale : 1,
      w = Math.round(x * k),
      h = Math.round(y * k),
      hw = (w + 1) >> 1,
      hh = (h + 1) >> 1,
      set = (t, w, h) => (t.width !== w || t.height !== h) && !t.setSize(w, h);
    set(this.hdr, w, h);
    set(this.lit, w, h);
    if (set(this.full, x, y)) this.cut = true;
    for (const t of this.was) set(t, x, y);
    this.glow.forEach((t, i) => set(t, Math.max(1, x >> (i + 1)), Math.max(1, y >> (i + 1))));
    for (const t of this.half) if (set(t, hw, hh)) U.uConS.value.z = 0;
  }
  // the wood itself, and what is worked out from how far away everything in it is. Returns the picture with the mist in it
  wood(scene, camera) {
    const { r, hdr, eyes, seen, shafts, contact } = this;
    r.setRenderTarget(hdr);
    if (!shafts && !contact) {
      r.render(scene, camera);
      return hdr.texture;
    }
    camera.updateWorldMatrix(true, false);
    const e = camera.projectionMatrix.elements,
      now = new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    eyes.uPj.value.set(e[0], e[5], e[8], e[9]);
    eyes.uIn.value.set(hdr.width, hdr.height);
    eyes.uNear.value = camera.near;
    eyes.uFar.value = camera.far;
    eyes.uCam.value.copy(camera.matrixWorld);
    eyes.uFrom.value.setFromMatrixPosition(camera.matrixWorld);
    eyes.uTo.value.copy(U.uMoon.value).transformDirection(camera.matrixWorldInverse);
    if (contact) {
      U.uConS.value.set(1 / hdr.width, 1 / hdr.height, U.uConS.value.z);
      U.uConM.value.copy(now).invert().premultiply(seen);
      U.uCon.value = this.con[0].texture;
    }
    seen.copy(now);
    r.render(scene, camera);
    r.autoClear = false;
    if (contact) {
      this.draw(this.near, this.con[1]);
      this.con.reverse();
      U.uCon.value = null;
      U.uConS.value.z = 0; // whatever else is drawn now has another size
    }
    if (!shafts || U.uSub.value.y > 0.5) return hdr.texture; // under water there is no mist
    this.draw(this.march, this.beams);
    this.draw(this.lay, this.lit);
    return this.lit.texture;
  }
  // one small frame, looked at from a fraction of a dot aside, and with it the full picture
  gather(scene, camera) {
    const { r, hdr, was, vp, eye, plain } = this,
      u = this.resolve.uniforms,
      [x, y] = HALTON[(this.n - 1) % 8],
      quick = this.quick.filter((o) => o.visible),
      e = camera.projectionMatrix.elements;
    u.uIn.value.set(hdr.width, hdr.height);
    u.uJit.value.set(x, y);
    plain.copy(camera.projectionMatrix);
    e[8] -= (2 * x) / hdr.width;
    e[9] -= (2 * y) / hdr.height;
    for (const o of quick) o.visible = false;
    u.tNow.value = this.wood(scene, camera);
    for (const o of quick) o.visible = true;
    camera.projectionMatrix.copy(plain); // aiming, and all else that asks the camera, never sees it move
    this.vpWas.copy(vp);
    vp.multiplyMatrices(plain, camera.matrixWorldInverse);
    u.uBack.value.copy(vp).invert().premultiply(this.vpWas);
    const [a, b, c] = camera.matrixWorld.elements.slice(12);
    if (Math.hypot(a - eye.x, b - eye.y, c - eye.z) > 2) this.cut = true; // nobody walks two metres in a frame
    eye.set(a, b, c);
    u.uNear.value = camera.near;
    u.uFar.value = camera.far;
    u.uCut.value = +this.cut;
    this.cut = false;
    r.autoClear = false;
    u.tWas.value = was[0].texture;
    this.draw(this.resolve, was[1]);
    was.reverse();
    u.tWas.value = was[0].texture;
    this.draw(this.spread, this.full);
    // Small lights are drawn into the full picture, every frame anew: gathered, they would smear or be taken for flicker. Light adds up, so it does not matter that they come last.
    // Stars ask how much of the sky has shown there and not what this one frame hides, or they would blink between the twigs
    for (const o of quick) {
      if (o.userData.sky) Object.assign(o.material, STARS);
      r.render(o, camera);
      if (o.userData.sky) Object.assign(o.material, { blending: THREE.AdditiveBlending, depthTest: true });
    }
  }
  // make the programs for this kind of picture while the page is still loading
  warm(scene, camera) {
    this.on = true;
    linear(true);
    this.r.setRenderTarget(this.hdr);
    this.r.compile(scene, camera);
    this.quick = [];
    this.sheets = [];
    scene.traverse((o) => (o.isPoints || o.userData.quick) && this.quick.push(o));
    scene.traverse((o) => o.userData.beams && this.sheets.push(o));
    this.quick.sort((a, b) => a.renderOrder - b.renderOrder);
    this.r.setRenderTarget(null);
  }
  draw(m, to, from) {
    if (from) {
      m.uniforms.t.value = from;
      m.uniforms.uPx.value.set(1 / from.image.width, 1 / from.image.height);
    }
    this.quad.material = m;
    this.r.setRenderTarget(to);
    this.r.render(this.quad, this.cam);
  }
  // over: what does not go through finish() and is meant for the screen as it is. It is laid on top of the finished picture
  frame(scene, camera, dt, over) {
    const r = this.r,
      { taa, bloom, auto, dials } = this,
      { grade: g, rim } = dials,
      glow = bloom ? this.glow : [],
      L = this.last.uniforms,
      ac = r.autoClear;
    this.on = true;
    linear(true);
    this.fit();
    over = over.filter((o) => o?.visible);
    for (const o of over) o.visible = false;
    for (const o of this.sheets) o.visible = !this.shafts;
    U.uJog.value.setScalar((++this.n % 64) * 5.588238);
    let full = this.full.texture;
    if (taa) this.gather(scene, camera);
    else full = this.wood(scene, camera);
    if (this.contact) U.uConS.value.z = 1;
    L.tHdr.value = full;
    L.tGlow.value = bloom ? glow[0].texture : null;
    // every kick of the music opens the bloom, see song.js
    const [most, far] = SONG.kick.bloom,
      up = (v, to) => v + Math.max(to - v, 0) * U.uKick.value;
    this.up.uniforms.uWide.value = up(dials.wide.value, far);
    L.uBloom.value = bloom ? up(dials.bloom.value * (1 + U.uPeak.value), most) : 0;
    L.uAuto.value = +auto;
    L.uAsked.value = +(g.x !== 1 || g.y !== 1 || g.z !== 0 || rim.x > 0 || rim.y > 0);
    for (const o of over) o.visible = true;
    r.autoClear = false;
    glow.forEach((t, i) => this.draw(i ? this.down : this.first, t, i ? glow[i - 1].texture : full));
    for (let i = glow.length - 1; i > 0; i--) this.draw(this.up, glow[i - 1], glow[i].texture);
    if (auto) {
      const u = this.adapt.uniforms;
      this.meter.uniforms.t.value = full;
      this.draw(this.meter, this.lum);
      u.tWas.value = this.exp[0].texture;
      u.uDt.value = this.fresh ? -1 : dt * this.speed * (1 - this.hold);
      this.fresh = false;
      this.draw(this.adapt, this.exp[1]);
      this.exp.reverse();
      L.tExp.value = this.exp[0].texture;
    }
    this.draw(this.last, null);
    for (const o of over) r.render(o, camera);
    r.autoClear = ac;
  }
  // into the headset: everything is given back, and the materials finish their own colours again
  free() {
    if (!this.on) return;
    this.on = false;
    linear(false);
    const own = [this.hdr, this.lit, this.lum, this.full, ...this.glow, ...this.exp, ...this.was, ...this.half];
    for (const o of this.sheets) o.visible = true;
    U.uConS.value.z = 0;
    for (const t of own) t.dispose();
    this.fresh = this.cut = true;
  }
}
