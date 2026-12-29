// A real night sky over latitude 40 N, looking south over the sea.
//  · the brightest stars stand where they truly stand; fainter ones follow the real counts per magnitude
//  · the Milky Way is baked once in galactic coordinates at 4096 x 1024 and turns with the stars
//  · air: moonlight scattered by air and haze, airglow, extinction and reddening near the horizon, thin cloud
//  · the result is also painted into a small map that sea, wet sand, skin and mist reflect
import * as THREE from '../vendor/three.module.js';
import { mat, U } from './glsl.js';
import { rng, clamp, lerp, sstep } from './world.js';
import { NIGHT } from './lean.js';

// right ascension (h), declination (deg), magnitude, colour index B-V
const CAT =
  `6.752 -16.72 -1.46 0 6.399 -52.7 -.74 .15 14.261 19.18 -.05 1.23 18.616 38.78 .03 0 5.278 46 .08 .8 5.242 -8.2 .13 -.03 7.655 5.22 .34 .42 5.919 7.41 .5 1.85 19.846 8.87 .77 .22 4.599 16.51 .85 1.54 16.49 -26.43 1.06 1.83 13.42 -11.16 .97 -.23 7.755 28.03 1.14 1 22.961 -29.62 1.16 .09 20.69 45.28 1.25 .09 10.139 11.97 1.4 -.11 7.577 31.89 1.58 .03 6.977 -28.97 1.5 -.21 17.56 -37.1 1.62 -.22 5.419 6.35 1.64 -.22 5.438 28.61 1.65 -.13 5.604 -1.2 1.69 -.18 5.679 -1.94 1.77 -.2 12.9 55.96 1.77 -.02 3.405 49.86 1.79 .48 11.062 61.75 1.79 1.07 7.14 -26.39 1.84 .68 18.403 -34.38 1.85 -.03 13.792 49.31 1.86 -.19 17.622 -43 1.87 .4 5.992 44.95 1.9 .03 6.629 16.4 1.92 0 6.378 -17.96 1.98 -.23 9.46 -8.66 1.98 1.44 2.53 89.26 1.98 .6 2.12 23.46 2 1.15 .727 -17.99 2.02 1.02 18.921 -26.3 2.02 -.22 1.162 35.62 2.05 1.58 .14 29.09 2.06 -.11 5.796 -9.67 2.09 -.17 14.845 74.16 2.08 1.47 17.582 12.56 2.07 .15 3.136 40.96 2.12 -.05 11.818 14.57 2.13 .09 10.333 19.84 2.08 1.13 20.37 40.26 2.23 .68 13.399 54.93 2.27 .02 15.578 26.71 2.23 -.02 .675 56.54 2.23 1.17 .945 60.72 2.47 -.15 .153 59.15 2.27 .34 5.533 -.3 2.23 -.22 17.943 51.49 2.23 1.52 2.065 42.33 2.26 1.37 16.005 -22.62 2.32 -.12 16.836 -34.29 2.29 1.15 14.75 27.07 2.37 .97 11.031 56.38 2.37 -.02 21.736 9.88 2.39 1.53 17.708 -39.03 2.41 -.22 11.897 53.69 2.44 0 23.063 28.08 2.42 1.67 17.173 -15.72 2.43 .06 21.31 62.59 2.51 .22 20.77 33.97 2.46 1.03 23.079 15.21 2.49 -.04 16.619 -10.57 2.56 .02 11.235 20.52 2.56 .12 16.091 -19.81 2.62 -.07 18.35 -29.83 2.7 1.38 19.043 -29.88 2.59 .08 15.283 -9.38 2.61 -.11 1.911 20.81 2.64 .13 14.848 -16.04 2.75 .15 15.738 6.43 2.65 1.17 1.43 60.24 2.68 .13 13.911 18.4 2.68 .58 19.771 10.61 2.72 1.52 17.53 -37.3 2.69 -.22 18.466 -25.42 2.81 1.04 12.257 57.03 3.31 .08 1.907 63.67 3.37 -.15 19.512 27.96 3.08 1.13 18.835 33.36 3.45 0 18.982 32.69 3.24 -.05 19.749 45.13 2.87 -.03 16.503 21.49 2.77 .94 16.688 31.6 2.81 .65 17.25 24.84 3.14 .08 17.25 36.81 3.16 1.44 17.507 52.3 2.79 .98 15.345 71.83 3.05 .05 15.734 77.79 4.32 .04 16.766 82.04 4.23 .89 17.537 86.59 4.36 .02 20.187 -.82 3.23 -.07 19.425 3.11 3.36 .32 19.09 13.86 2.99 .01 21.526 -5.57 2.91 .83 22.096 -.32 2.96 .98 21.784 -16.13 2.87 .29 20.35 -14.78 3.08 .79 3.791 24.11 2.87 -.09 3.819 24.05 3.63 -.09 3.747 24.11 3.7 -.11 3.763 24.37 3.87 -.07 3.772 23.95 4.18 -.06 3.753 24.47 4.3 -.11 4.33 15.63 3.65 .99 4.382 17.54 3.76 .98 4.478 15.87 3.4 .18 4.477 19.18 3.53 1.01 5.627 21.14 3 -.19 5.585 9.93 3.33 -.18 4.83 6.96 3.19 .45 5.588 -5.91 2.77 -.24 17.193 -43.24 3.33 .41 17.203 14.39 3.06 1.44 16.864 -38.05 3.08 -.2 16.91 -42.36 3.62 1.37 17.793 -40.13 3.03 .51 17.83 -37.04 3.21 1.17 16.353 -25.59 2.89 .13 16.598 -28.22 2.82 -.25 15.981 -26.11 2.89 -.19 18.097 -30.42 2.99 1 18.229 -21.06 3.86 .23 18.761 -26.99 3.17 -.11 19.163 -21.02 2.89 .35 19.116 -27.67 3.32 1.19 18.96 -21.11 3.51 1.18 21.216 30.23 3.2 .99 19.284 53.37 3.77 .96 20.66 15.91 3.77 -.06 20.625 14.6 3.63 .44 19.979 19.49 3.47 1.57 19.79 18.53 3.82 1.41 14.535 38.31 3.03 .19 15.032 40.39 3.5 .97 15.258 33.31 3.47 .95 13.036 10.96 2.83 .94 12.694 -1.45 2.74 .36 12.167 -22.62 3 1.33 12.573 -23.4 2.65 .89 12.263 -17.54 2.59 -.11 12.498 -16.52 2.95 -.05`
    .split(/\s+/)
    .map(Number);
const LAT = (40 * Math.PI) / 180,
  BASE = (x, y) => {
    const o = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
    o.frustumCulled = false;
    return o;
  };
const GAL = new THREE.Matrix3().set(
  -0.0548755604,
  -0.8734370902,
  -0.4838350155,
  0.4941094279,
  -0.44482963,
  0.7469822445,
  -0.867666149,
  -0.1980763734,
  0.4559837762,
);

export function makeSky(scene, renderer) {
  let starWeb;
  const S = new THREE.Scene(),
    C = new THREE.Camera(),
    quad = BASE();
  S.add(quad);
  const draw = (m, rt) => {
    quad.material = m;
    const xr = renderer.xr.enabled,
      cur = renderer.getRenderTarget();
    renderer.xr.enabled = false;
    renderer.setRenderTarget(rt);
    renderer.render(S, C);
    renderer.setRenderTarget(cur);
    renderer.xr.enabled = xr;
  };
  const VS = 'varying vec2 vU; void main(){ vU=uv; gl_Position=vec4(position.xy,0.,1.); }',
    LIB =
      'precision highp float; varying vec2 vU; uniform sampler2D uNoise; vec2 h22(vec2 p){ vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973)); q+=dot(q,q.yzx+33.33); return fract((q.xx+q.yz)*q.zy); }';
  const once = (w, h, fs, wrap) => {
    const t = new THREE.WebGLRenderTarget(w, h, {
      generateMipmaps: true,
      minFilter: THREE.LinearMipmapLinearFilter,
      magFilter: THREE.LinearFilter,
      wrapS: wrap,
      anisotropy: 4,
      depthBuffer: false,
    });
    const m = new THREE.ShaderMaterial({
      vertexShader: VS,
      fragmentShader: LIB + fs,
      uniforms: { uNoise: U.uNoise },
      depthTest: false,
      depthWrite: false,
    });
    draw(m, t);
    m.dispose();
    return t.texture;
  };

  // ---------- air: moonlight scattered once on its way down, solved ahead of time for every height of view and moon ----------
  //   x view altitude (squared), y moon altitude   rgb: air molecules per wavelength (with ozone)   a: haze
  const airRT = new THREE.WebGLRenderTarget(256, 64, {
    type: THREE.HalfFloatType,
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    depthBuffer: false,
  });
  {
    const m = new THREE.ShaderMaterial({
      vertexShader: VS,
      depthTest: false,
      depthWrite: false,
      fragmentShader: /* glsl */ `precision highp float; varying vec2 vU; const float R=6371.,A=6451.; const vec3 bR=vec3(5.8e-3,13.5e-3,33.1e-3), bO=vec3(.65e-3,1.88e-3,.085e-3); const float bM=.010;
    float edge(vec2 o,vec2 d){ float b=dot(o,d); return -b+sqrt(max(b*b-dot(o,o)+A*A,0.)); }
    vec3 dens(float h){ return vec3(exp(-h/8.),exp(-h/1.3),max(0.,1.-abs(h-25.)/15.)); }
    vec3 depth(vec2 o,vec2 d,float L){ vec3 s=vec3(0.); for(int i=0;i<16;i++){ vec2 p=o+d*L*(float(i)+.5)/16.; s+=dens(length(p)-R); } return s*L/16.; }
    vec3 T(vec3 q){ return exp(-(bR*q.x+bM*1.1*q.y+bO*q.z)); }
    void main(){ float h=vU.x*vU.x, m=vU.y; vec2 o=vec2(0.,R+.05), d=vec2(sqrt(1.-h*h),h), l=vec2(sqrt(1.-m*m),m); float L=edge(o,d), x0=0.; vec3 od=vec3(0.), r=vec3(0.); float mi=0.;
      for(int i=0;i<48;i++){ float x1=L*pow(float(i+1)/48.,2.), ds=x1-x0; vec2 p=o+d*(x0+ds*.5); vec3 q=dens(length(p)-R); od+=q*ds; vec3 t=T(od+depth(p,l,edge(p,l))); r+=t*bR*q.x*ds; mi+=dot(t,vec3(.333))*bM*q.y*ds; x0=x1; }
      gl_FragColor=vec4(r,mi); }`,
    });
    draw(m, airRT);
    m.dispose();
  }
  // ---------- the galaxy: x longitude, y latitude -50..50 deg, stored as a square root ----------
  const galaxy = once(
    4096,
    1024,
    /* glsl */ `
    float fb(vec2 p){ return texture2D(uNoise,p).r*.50+texture2D(uNoise,p*vec2(2.,2.)+.3).r*.27+texture2D(uNoise,p*vec2(5.,5.)+.7).r*.15+texture2D(uNoise,p*vec2(11.,11.)+.1).r*.08; }
    float rg(vec2 p){ return 1.-abs(texture2D(uNoise,p).r*2.-1.); }
    void main(){ float l=(vU.x-.5)*6.28318, b=(vU.y-.5)*1.74533; vec2 q=vec2(vU.x*3.,b*3./6.28318);
      float a=fb(q), w=fb(q*2.+.21+a*.12), v=fb(q*5.+.4+w*.10), x=fb(q*13.+.6+v*.15), y=fb(q*29.+.2); float bb=b+(a-.5)*.13;
      float disc=exp(-abs(bb)/.085)*(.26+.74*exp(-l*l/1.5)+.24*exp(-pow(l-1.35,2.)/.06)), thick=exp(-abs(bb)/.22)*.09, bulge=exp(-sqrt(l*l/.075+b*b/.016));
      float grain=.55+1.0*smoothstep(.28,.74,w*.35+v*.40+x*.17+y*.08);                                     // star clouds: bright knots, thin places between them
      vec3 c=mix(vec3(.66,.78,1.),vec3(1.,.90,.76),clamp(bulge*1.5+.30*exp(-l*l/.6),0.,1.))*(disc*(.25+1.4*w)*grain+thick*(.5+a)+bulge*1.05*mix(1.,grain,.6));
      // dust: the Great Rift from Cygnus to Sagittarius, and torn lanes along the plane. Veils over veils, none of them with an edge
      float mid=b-.026-.045*sin(l*2.2)-(w-.5)*.14-(v-.5)*.06, rift=exp(-pow(mid/(.034+.05*a),2.))*smoothstep(-.6,.2,l)*(1.-smoothstep(1.0,1.8,l)), lane=exp(-pow(bb/.050,2.));
      float fil=rg(q*vec2(2.3,3.9)+w*.5)*.6+rg(q*vec2(5.1,8.3)+v*.45)*.3+rg(q*vec2(11.,17.)+x*.3)*.1;                               // threads, drawn out by the turning
      float d=rift*(.35+1.7*smoothstep(.25,.90,w*.62+x*.13+fil*.25))+lane*(.9*smoothstep(.40,.95,v*.7+fil*.35))+lane*.12*smoothstep(.40,.75,y*.5+x*.5); c*=exp(-d*vec3(.92,1.12,1.42));
      float neb=smoothstep(.60,.82,v*.5+a*.5)*exp(-pow(bb/.045,2.)); c+=vec3(.26,.06,.11)*neb*.35;
      // the uncounted faint stars
      for(int i=0;i<3;i++){ vec2 k=vec2(1500.,417.)*(1.+float(i)*.8), p=vU*k, id=floor(p), h=h22(id+float(i)*31.); float s=step(1.-.62*clamp(dot(c,vec3(.45)),0.,1.)-.015,h.x); vec2 k2=fract(p)-.5-(h22(id+7.+float(i))-.5)*.7; s*=exp(-dot(k2,k2)*30.); c+=mix(vec3(1.,.85,.7),vec3(.75,.87,1.),h.y)*s*(.05+.34*h.y*h.y*h.y); }
      c*=smoothstep(.87,.55,abs(b)); gl_FragColor=vec4(sqrt(clamp(c*.55,0.,1.)),1.); }`,
    THREE.RepeatWrapping,
  );

  // ---------- the moon's near side: seas and rays in their true places, craters by the thousand ----------
  const luna = once(
    1024,
    1024,
    /* glsl */ `
    vec2 S(float lon,float lat){ lon*=.0174533; lat*=.0174533; return vec2(sin(lon)*cos(lat),sin(lat)); }
    float sea(vec2 p,vec2 c,vec2 r){ vec2 d=(p-c)/r; return exp(-dot(d,d)*1.15); }
    float mare(vec2 p){ vec2 o=p; p+=(vec2(texture2D(uNoise,p*.31).r,texture2D(uNoise,p*.31+.5).r)-.5)*.16+(vec2(texture2D(uNoise,p*1.1).r,texture2D(uNoise,p*1.1+.5).r)-.5)*.03+(vec2(texture2D(uNoise,p*3.1).r,texture2D(uNoise,p*3.1+.5).r)-.5)*.012; float m=0.;
      m+=sea(p,S(-16.,33.),vec2(.28,.26)); m+=sea(p,S(18.,28.),vec2(.17,.17)); m+=sea(p,S(30.,9.),vec2(.23,.18)); m+=sea(p,S(59.,17.),vec2(.07,.10)); m+=sea(p,S(50.,-7.),vec2(.12,.19)); m+=sea(p,S(35.,-15.),vec2(.09,.09)); m+=sea(p,S(-16.,-20.),vec2(.20,.16)); m+=sea(p,S(-38.,-24.),vec2(.11,.11)); m+=sea(p,S(-56.,16.),vec2(.20,.42))*.95; m+=sea(p,S(-33.,-4.),vec2(.26,.18))*.85; m+=sea(p,S(-35.,45.),vec2(.18,.14))*.6; m+=sea(p,S(0.,57.),vec2(.42,.05))*.6; m+=sea(p,S(3.,13.),vec2(.10,.07))*.6;
      return smoothstep(.06,.86,m)*(.82+.36*(texture2D(uNoise,o*.8+.2).r)); }
    float pits(vec2 u,float n,float sd,float few){ vec2 p=u*n,i=floor(p),f=p-i; float h=0.; for(int y=-1;y<2;y++)for(int x=-1;x<2;x++){ vec2 g=vec2(float(x),float(y)),r=h22(i+g+sd),q=h22(i+g+sd+71.); if(q.x<few) continue; float R=.12+.34*q.y*q.y; float d=length(g+r-f)/R; h+=R*((d<1.?(d*d-1.)*.62:0.)+.34*exp(-pow((d-1.)/.24,2.))); } return h/n; }
    float H(vec2 p,float m){ float z=sqrt(max(1.-dot(p,p),0.)); vec2 u=p/(.45+.55*z); float k=1.-m*.82; return pits(u,7.,3.,.45+.4*m)*1.0*k+pits(u,17.,9.,.25+.5*m)*k+pits(u,41.,17.,.2+.35*m)*(1.-m*.5)+pits(u,95.,29.,.2)*(1.-m*.4)+(texture2D(uNoise,u*.8).r-.5)*.012; }
    float rays(vec2 p,vec2 c,float R,float s){ vec2 d=p-c; float r=length(d), a=atan(d.y,d.x)/6.28318; float st=smoothstep(.52,.80,texture2D(uNoise,vec2(a*2.,s)).r*.6+texture2D(uNoise,vec2(a*5.,s+.3+r*.05)).r*.5); return (st*exp(-r/R)+.9*exp(-r*r/(R*R*.012)))*smoothstep(0.,.02,r); }
    void main(){ vec2 p=(vU*2.-1.)*1.02; float r=length(p); if(r>1.) p/=r; float m=mare(p), e=.0022; float h=H(p,m), hx=H(p+vec2(e,0.),mare(p+vec2(e,0.))), hy=H(p+vec2(0.,e),mare(p+vec2(0.,e))); vec2 g=vec2(hx-h,hy-h)/e;
      float al=mix(.80,.47,min(m,1.))+(texture2D(uNoise,p*.9).r-.5)*.22+(texture2D(uNoise,p*3.).r-.5)*.10; al+=rays(p,S(-11.,-43.),.42,.1)*.11+rays(p,S(-20.,10.),.16,.4)*.16+rays(p,S(-38.,8.),.10,.6)*.30+rays(p,S(-47.,24.),.07,.8)*.45; al-=.10*(1.-smoothstep(.0,.045,length((p-S(-9.,51.))*vec2(1.,1.6))));
      gl_FragColor=vec4(clamp(g*.35+.5,0.,1.),clamp(al,0.,1.),1.); }`,
    THREE.ClampToEdgeWrapping,
  );
  // tonight's phase, from the calendar; the thinnest crescents are held back so the wood always has a little moon
  const age = ((((Date.now() - Date.UTC(2000, 0, 6, 18, 14)) / 864e5 / 29.530588) % 1) + 1) % 1,
    full = clamp(age, 0.18, 0.82),
    ph = full * 2 * Math.PI,
    lit = (1 - Math.cos(ph)) / 2,
    sun = new THREE.Vector3(Math.sin(ph), 0, -Math.cos(ph)).applyAxisAngle(new THREE.Vector3(0, 0, 1), 0.38);
  U.uMoonS.value = 0.7 * (0.6 + 0.4 * lit);
  U.uMoonK.value = U.uMoonS.value * NIGHT.moon;

  // ---------- the painted sky: rgb light, a how much starlight gets through ----------
  const N = 640,
    rt = new THREE.WebGLRenderTarget(N, N, {
      type: THREE.HalfFloatType,
      generateMipmaps: true,
      minFilter: THREE.LinearMipmapLinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: false,
    });
  U.uSky.value = rt.texture;
  const gal = { value: new THREE.Matrix3() },
    toWorld = { value: new THREE.Matrix3() },
    GALU = /* glsl */ `uniform sampler2D uMW; uniform mat3 uGal; vec3 milky(vec3 d,float lod){ vec3 g=uGal*d; vec2 u=vec2(atan(g.y,g.x)/6.28318+.5,asin(clamp(g.z,-1.,1.))/1.74533+.5); vec3 c=textureLod(uMW,u,lod).rgb; return c*c*step(abs(u.y-.5),.5); }`;
  const paintM = new THREE.ShaderMaterial({
    depthTest: false,
    depthWrite: false,
    uniforms: {
      uTime: U.uTime,
      uNoise: U.uNoise,
      uMoon: U.uMoon,
      uDream: U.uDream,
      uMoonK: U.uMoonS,
      uMist: U.uMist,
      uMW: { value: galaxy },
      uGal: gal,
      uAir: { value: airRT.texture },
    },
    vertexShader: VS,
    fragmentShader:
      'precision highp float; varying vec2 vU; uniform float uTime,uDream,uMoonK,uMist; uniform sampler2D uNoise,uAir; uniform vec3 uMoon;' +
      GALU +
      /* glsl */ `
    void main(){
      vec2 p=(vU-.5)/.42; float r2=dot(p,p); float y=(1.-r2)/(1.+r2); vec3 d=normalize(vec3(p.x*(1.+y),y,p.y*(1.+y))); float h=max(d.y,0.); d.y=h; 
      float am=1./(h+.028);  vec3 tR=vec3(.045,.10,.22); float tM=.055;
      vec3 T=exp(-(tR+tM)*am);
      float mu=dot(d,uMoon), gg=.78;
      vec4 air=texture2D(uAir,vec2(sqrt(h),clamp(uMoon.y,.01,.99))); vec3 ray=air.rgb*.75*(1.+mu*mu); float mie=air.a*(1.-gg*gg)/pow(1.+gg*gg-2.*gg*mu,1.5);
      vec3 c=(ray*vec3(.0175,.0180,.0190)+vec3(1.,.97,.92)*mie*.0010)*uMoonK*1.3+vec3(.0006,.0015,.0050)+vec3(.0016,.0026,.0032)*clamp(1.-uMoonK,0.,1.);
      float vr=1./sqrt(1.-pow(.985*sqrt(1.-h*h),2.)); c+=vec3(.0007,.0011,.0009)*vr*T;                      // airglow: brightest a hand above the horizon
      c+=vec3(.0035,.0058,.0150)*exp(-h*6.);
      // thin high cloud, drifting, silvered around the moon
      vec2 q=d.xz/(h+.24); float c1=texture2D(uNoise,q*.038+uTime*vec2(.00042,.00018)).r, c2=texture2D(uNoise,q*.13+c1*.10+uTime*vec2(.0007,.0002)).r, c3=texture2D(uNoise,q*.41+c2*.12+uTime*vec2(.0009,.0004)).r;
      float cl=smoothstep(.50,.86,c1*.72+c2*.30+c3*.10+(uMist-.35)*.10)*smoothstep(.02,.22,h);
      c+=milky(d,3.)*(.052+.06*uDream)*vec3(.88,1.,1.18)*T*(1.-cl*.8);
      vec3 cc=vec3(.011,.0145,.023)*uMoonK+vec3(.13,.145,.165)*uMoonK*(pow(max(mu,0.),14.)*.12+pow(max(mu,0.),90.)*.10); c=mix(c,cc*(.55+.75*c3),cl*.62);
      gl_FragColor=vec4(max(c,0.),dot(T,vec3(.3,.4,.3))*(1.-cl*.85)); }`,
  });
  const eq = new THREE.Matrix3(),
    sl = Math.sin(LAT),
    cl = Math.cos(LAT);
  const paint = () => {
    const th = (18.7 / 12) * Math.PI + U.uTime.value * 0.0000729,
      c = Math.cos(th),
      s = Math.sin(th); // the true turning of the sky, too slow to see: it belongs with a moon that stays
    eq.set(s, c * cl, -c * sl, -c, s * cl, -s * sl, 0, sl, cl);
    gal.value.copy(GAL).multiply(eq);
    toWorld.value.copy(eq).transpose();
    draw(paintM, rt);
  };

  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(500, 48, 32),
    mat(
      `varying vec3 vD; void main(){ vD=position; vec4 p=projectionMatrix*viewMatrix*vec4(position+cameraPosition,1.); gl_Position=p.xyww; }`,
      GALU +
        `varying vec3 vD;
    // the sky's own flower: circles through the centres of circles, each ring the last one grown larger, opening outward without end.
    // The plane is wrapped so that every circle stays a circle; it hangs as far away as the stars and turns no faster than they do.
    vec3 bloom(vec3 d){ const vec3 A=vec3(.0995,.6171,-.7805); vec3 X=normalize(cross(A,vec3(0.,1.,0.))), Y=cross(X,A); float z=dot(d,A); vec2 p=vec2(dot(d,X),dot(d,Y))/(1.+max(z,-.6)); float r=length(p)+1e-4, px=max(length(dFdx(p)),length(dFdy(p)))/r*1.9099;
      p+=(textureLod(uNoise,p*.22+uTime*.0009,0.).rg-.5)*.10*r; px=max(px,1e-4); vec2 q=vec2(atan(p.y,p.x)+uTime*.0011,log(r))*1.9099; q.y-=uTime*.0065; vec3 c=vec3(0.); float hb=.5+.5*cos(6.28318*(uBeat+q.y*.16)); hb*=hb;
      for(int i=0;i<2;i++){ vec2 f=fract(q)-.5; float R=i==0?.7071+.10*sin(uTime*.021+floor(q.y)*1.3):.5+.2071*sin(uTime*.017), e=1e3; for(int k=0;k<4;k++){ vec2 o=vec2(k<2?-.5:.5,(k==0||k==2)?-.5:.5); e=min(e,abs(length(f-o)-R)); } e=min(e,abs(length(f)-R*.5)); float w=max(px*.5,.00032*1.91/r), l=(1.-smoothstep(w,w+px*1.3,e))*min(1.,.010/w+.25)+exp(-e*20.)*.05; c+=mix(vec3(.6,.72,1.),mix(vec3(.55,.35,.95),vec3(1.,.62,.40),.5+.5*sin(q.y*.9+float(i)*1.7+uTime*.02)),.75)*l*(i==0?1.:.45); q=q*2.+.5; px*=2.; }
      vec4 n=textureLod(uNoise,p*.35+uTime*.0011,2.); float dust=(.25+1.2*smoothstep(.36,.66,textureLod(uNoise,p*.9+uTime*.0007,3.).b))*(.82+.36*textureLod(uNoise,p*9.,1.).g); c*=dust; float seen=smoothstep(.98-.68*uTrip*(1.8-.8*uTrip),1.36-.68*uTrip*(1.8-.8*uTrip),n.r*.8+n.g*.4+.10); return c*(.024+.080*hb)*seen*smoothstep(.10,.6,uTrip)*smoothstep(.04,.30,d.y)*smoothstep(.02,.10,r)*(1.-smoothstep(.35,1.0,r))*uTripG; }
    void main(){ vec3 d=normalize(vD); d.y=max(d.y,0.012); d=normalize(d); vec4 s=textureLod(uSky,skyUV(d),0.); vec3 g=uGal*d; float in_=1.-smoothstep(.70,.76,abs(g.z)); vec3 fine=vec3(0.);
#ifndef LITE
 if(in_>0.){ vec3 lo=milky(d,3.); fine=(milky(d,0.)-lo)*in_; }
#endif
 vec3 c=aura(max(s.rgb+fine*(.135+.08*uDream+.10*uTrip)*s.a,0.),d,40.);
#ifdef REAL
 if(uTrip>.02) c+=bloom(d)*s.a*NEON;                            // the scale of everything that glows, see glsl.js
#else
 if(uTrip>.02) c+=bloom(d)*s.a;
#endif
 finish(c,1.); }`,
      { side: THREE.BackSide, depthWrite: false },
      { uMW: { value: galaxy }, uGal: gal },
    ),
  );
  dome.frustumCulled = false;
  dome.renderOrder = 8;
  scene.add(dome);

  // ---------- stars ----------
  const pos = [],
    a = [],
    put = (x, y, z, m, bv, r) => {
      pos.push(x, y, z);
      a.push(m, bv, r);
    },
    r = rng(404),
    v = new THREE.Vector3(),
    gp = new THREE.Vector3(-0.867666149, -0.1980763734, 0.4559837762),
    gc = new THREE.Vector3(-0.0548755604, -0.8734370902, -0.4838350155);
  for (let i = 0; i < CAT.length; i += 4) {
    const A = (CAT[i] / 12) * Math.PI,
      D = (CAT[i + 1] * Math.PI) / 180;
    put(Math.cos(D) * Math.cos(A), Math.cos(D) * Math.sin(A), Math.sin(D), CAT[i + 2], CAT[i + 3], r());
  }
  let n = 0;
  while (n < 10500) {
    v.set(r() * 2 - 1, r() * 2 - 1, r() * 2 - 1);
    const l = v.length();
    if (l > 1 || l < 0.05) continue;
    v.divideScalar(l);
    const m = 7.25 + 2 * Math.log10(r() + 1e-9); // three times as many for every magnitude fainter, as in the real sky
    if (m < 3.4) continue;
    const b = Math.abs(v.dot(gp)),
      w =
        lerp(0.42, 0.16, sstep(4.5, 7.2, m)) +
        0.84 * Math.exp(-b / lerp(0.4, 0.17, sstep(4.5, 7.2, m))) * (0.72 + 0.28 * v.dot(gc)); // the fainter, the closer they crowd the Milky Way
    if (r() > w) continue;
    const t = r();
    put(v.x, v.y, v.z, m, t < 0.5 ? -0.1 + t * 0.8 : 0.3 + (t - 0.5) * 2.4, r());
    n++;
  }
  const sg = new THREE.BufferGeometry();
  sg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  sg.setAttribute('aS', new THREE.Float32BufferAttribute(a, 3));
  const su = {
    uPx: { value: 1 },
    uPoint: { value: [new THREE.Vector4(0, -1, 0, 0), new THREE.Vector4(0, -1, 0, 0)] },
    uWorld: toWorld,
  };
  const stars = new THREE.Points(
    sg,
    mat(
      /* glsl */ `
    attribute vec3 aS; uniform float uPx; uniform mat3 uWorld; uniform vec4 uPoint[2]; varying vec3 vC; varying float vS;
    void main(){ vec3 d=uWorld*position; float h=max(d.y,0.), am=1./(h+.028);
      // what a star sends is what the catalogue says: every magnitude 2.512 times fainter than the last, with nothing evened out
      float f=pow(10.,-.4*(aS.x-1.));
      // black bodies from 25000 K down to 3000 K, by colour index
      float bv=aS.y; vec3 tint=bv<.0?mix(vec3(.60,.73,1.),vec3(.76,.85,1.),sat((bv+.3)/.3)):bv<.6?mix(vec3(.76,.85,1.),vec3(1.,.96,.91),bv/.6):mix(vec3(1.,.96,.91),vec3(1.,.66,.36),sat((bv-.6)/1.2));
      // a star is steady most of the time; now and then a ripple of air passes and it pulses softly for a few seconds, more often low down, where it also splits into colours
      float low=min(.05*am,1.), p=aS.z*99., cy=fract(uTime/(26.+60.*fract(aS.z*7.3))+aS.z*13.), sp=.10+.16*low, now=smoothstep(0.,.035,cy)*(1.-smoothstep(sp-.05,sp,cy)), k=now*(.42+.30*low)+.05*low; float tw=1.-k*(.5+.5*sin(uTime*(1.5+aS.z*1.3)+p)*sin(uTime*(.7+aS.z*.6)+p*1.7)); vec3 split=1.+k*low*.45*vec3(sin(uTime*2.3+p),sin(uTime*2.7+p*1.3),sin(uTime*3.1+p*1.9));
      float cloud=textureLod(uSky,skyUV(normalize(vec3(d.x,h,d.z))),2.).a; vec3 ext=exp(-vec3(.07,.12,.22)*(am-1.));
      float near=0.; for(int i=0;i<2;i++) near+=uPoint[i].w*smoothstep(.984,.9995,dot(d,uPoint[i].xyz));
      float glare=1.-.80*smoothstep(.93,.999,dot(d,uMoon));
      float e=f*7.5*tw*(1.+uDream*.6+min(near,1.)*1.2)*smoothstep(.0,.25,cloud)*glare*smoothstep(0.,.02,d.y); vC=tint*split*ext*e;
      gl_Position=projectionMatrix*viewMatrix*vec4(d*480.+cameraPosition,1.); gl_Position.z=gl_Position.w*.99999; if(d.y<0.||e<.004) gl_Position=vec4(0.,0.,-9.,1.);
#ifdef TAA
      if(uTaa>.5&&dot(d,uMoon)>.99975) gl_Position=vec4(0.,0.,-9.,1.);          // drawn after the moon there, so the ones behind it must go
#endif
      vS=2.2+1.7*pow(e*ext.g*2.,.42); vS=min(vS,15.)*uPx; gl_PointSize=max(vS*2.,4.); vS=max(vS,2.); }`,
      // The eye blurs every star the same way: a small core, and wings that fall off as the cube of the distance. A bright star looks bigger
      // only because more of its wings rise above the dark. The core is summed exactly over each pixel, so it neither crawls nor blinks as your head moves.
      `varying vec3 vC; varying float vS; uniform float uPx; void main(){ vec2 q=(gl_PointCoord*2.-1.)*vS; float R=length(q), r=R/uPx, a=2.3/uPx;
  vec2 b=.5*(tanh((q+.5)*a)-tanh((q-.5)*a)); float core=b.x*b.y*1.55*uPx*uPx, wing=.0125/pow(1.+r*r*.55,1.5); vec3 c=vC*(core+wing);
  float l=max(c.r,max(c.g,c.b)); c=mix(c,vec3(l),.75*smoothstep(.35,2.2,l)); finish(c*(1.-smoothstep(.70,1.,R/vS)),1.); }`,
      { blending: THREE.AdditiveBlending, depthWrite: false, transparent: true },
      su,
    ),
  ); // the core burns white, the colour lives in the wings
  stars.frustumCulled = false;
  stars.renderOrder = 8.5;
  stars.userData.sky = true; // see post.js
  scene.add(stars);

  // ---------- threads between the stars: each bright one reaches for its two nearest, and light walks along them ----------
  {
    const S = [];
    for (let i = 0; i < CAT.length / 4; i++)
      if (CAT[i * 4 + 2] < 4.1) S.push(new THREE.Vector3(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]));
    const P = [],
      B = [],
      C = [],
      idx = [],
      seen = new Set(),
      q = rng(5150);
    S.forEach((s, i) => {
      S.map((o, j) => [s.distanceToSquared(o), j])
        .sort((x, y) => x[0] - y[0])
        .slice(1, 3)
        .forEach(([d, j]) => {
          const k = i < j ? i * 1e4 + j : j * 1e4 + i;
          if (seen.has(k) || d > 0.1 || d < 6e-5) return;
          seen.add(k);
          const o = S[j],
            h = q(),
            n = P.length / 3,
            K = 6;
          for (let e = 0; e <= K; e++)
            for (const w of [-1, 1]) {
              P.push(s.x, s.y, s.z);
              B.push(o.x, o.y, o.z);
              C.push(e / K, w, h);
            }
          for (let e = 0; e < K; e++) {
            const a = n + e * 2;
            idx.push(a, a + 1, a + 2, a + 2, a + 1, a + 3);
          }
        });
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
    g.setAttribute('aB', new THREE.Float32BufferAttribute(B, 3));
    g.setAttribute('aC', new THREE.Float32BufferAttribute(C, 3));
    g.setIndex(idx);
    const web = new THREE.Mesh(
      g,
      mat(
        /* glsl */ `attribute vec3 aB,aC; uniform mat3 uWorld; varying vec3 vC; varying float vW;
      void main(){ vec3 a=uWorld*position, b=uWorld*aB, ax=normalize(cross(a,b)); vec3 d=normalize(mix(a,b,aC.x)); d=normalize(d+ax*sin(3.1416*aC.x)*.07*length(b-a)*(aC.z-.5)*2.); vec3 sd=normalize(cross(d,b-a)); float end=smoothstep(0.,.08,aC.x)*smoothstep(1.,.92,aC.x);
        float born=smoothstep(aC.z*.55+.25,aC.z*.55+.45,uTrip); float run=pow(.5+.5*cos(6.28318*(uBeat*.5+aC.z*3.-aC.x*.8)),8.); vC=mix(vec3(.55,.70,1.),pal(aC.z+uTime*.003),.55)*(.030+.13*run)*born*end*uTripG*textureLod(uSky,skyUV(normalize(vec3(d.x,max(d.y,0.),d.z))),2.).a*smoothstep(.03,.25,d.y); vW=aC.y;
        gl_Position=projectionMatrix*viewMatrix*vec4((d+sd*aC.y*.0016)*480.+cameraPosition,1.); gl_Position.z=gl_Position.w*.99998; if(born<=0.||d.y<0.) gl_Position=vec4(0.,0.,-9.,1.); }`,
        `varying vec3 vC; varying float vW; void main(){ float k=1.-vW*vW; finish(vC*k*k,1.); }`,
        { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide },
        { uWorld: toWorld },
      ),
    );
    web.frustumCulled = false;
    web.renderOrder = 8.4;
    web.visible = false;
    scene.add(web);
    starWeb = web;
  }

  // ---------- moon ----------
  const moon = new THREE.Mesh(
    new THREE.PlaneGeometry(2, 2),
    mat(
      /* glsl */ `varying vec2 vU;
    void main(){ vU=position.xy*4.; vec3 r=normalize(cross(vec3(0.,1.,0.),uMoon))*-1., u=cross(r,uMoon); vec3 w=cameraPosition+uMoon*470.+(r*position.x+u*position.y)*10.6*4.; gl_Position=projectionMatrix*viewMatrix*vec4(w,1.); }`,
      /* glsl */ `varying vec2 vU; uniform sampler2D uLuna; uniform vec3 uSun;
    void main(){ float r=length(vU), w=fwidth(r); vec3 c=vec3(0.); float disc=1.-smoothstep(.925-w,1.006+w,r);   // a soft edge, as through a little air
      if(r<1.02){ vec2 p=vU/max(1.,r+.001); vec3 n=vec3(p,sqrt(max(1.-dot(p,p),0.))); vec4 t=texture2D(uLuna,p/1.02*.5+.5); float rim=smoothstep(.10,.48,n.z); vec3 m=normalize(n-vec3((t.rg-.5)*1.15*rim,0.));   // relief rests at the limb, where one pixel holds a hundred craters
        float m0=max(dot(m,uSun),0.)*smoothstep(-.02,.06,dot(n,uSun)), li=2.*m0/(m0+max(n.z,.12)); li=min(li,1.25)*mix(1.,mix(.78,1.,sqrt(n.z)),.8);      // dust scatters straight back, so the limb darkens only gently
        vec3 al=mix(vec3(.66,.67,.70),vec3(1.,.975,.93),t.b)*t.b*t.b*.72; c=al*(li*.95+.008); float am=1./(max(uMoon.y,0.)+.05); c*=exp(-vec3(.03,.06,.11)*(am-1.)); c*=disc; }
      float q=max(r-1.,0.); float halo=(exp(-q*2.2)*.0018+exp(-q*6.)*.0050)*uMoonS*(1.-smoothstep(1.6,3.9,r));
      c+=vec3(.62,.70,.86)*halo;
      // corona: when thin cloud crosses the moon its droplets spread the light into soft rings, blue inside, rust outside
      float cloud=1.-smoothstep(.35,.92,textureLod(uSky,skyUV(uMoon),1.).a/exp(-.16/(max(uMoon.y,0.)+.028))); vec3 x=(r-1.)/vec3(1.55,1.38,1.22); vec3 ring=exp(-x*x*1.5)*.55+exp(-pow((x-1.75)/.34,vec3(2.)))*.16; c+=ring*vec3(1.,.97,.93)*cloud*.022*uMoonS*(1.-disc)*(1.-smoothstep(3.0,3.9,r)); finish(c,disc); }`,
      {
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.CustomBlending,
        blendSrc: THREE.OneFactor,
        blendDst: THREE.OneMinusSrcAlphaFactor,
      },
      { uLuna: { value: luna }, uSun: { value: sun } },
    ),
  );
  moon.frustumCulled = false;
  moon.renderOrder = 8.7;
  scene.add(moon);

  // ---------- meteors ----------
  const K = 6,
    g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([0, -1, 0, 0, 1, 0, 1, -1, 0, 1, 1, 0], 3));
  g.setIndex([0, 1, 2, 2, 1, 3]);
  g.instanceCount = K;
  const A = new THREE.InstancedBufferAttribute(new Float32Array(K * 4).fill(-100), 4),
    B = new THREE.InstancedBufferAttribute(new Float32Array(K * 4), 4);
  g.setAttribute('iA', A);
  g.setAttribute('iB', B);
  const sm = new THREE.Mesh(
    g,
    mat(
      /* glsl */ `attribute vec4 iA,iB; varying vec2 vU; varying vec3 vC;
    void main(){ float far=step(iB.w,-.5), t=(uTime-iA.w)/mix(1.15,.75,far); vec3 dir=iB.xyz-iA.xyz; float hd=t*t*.55+t*.45; float tl=max(0.,hd-mix(.16+.1*t,.45,far)); vec3 p=iA.xyz+dir*mix(tl,hd,position.x);
      vec3 s=normalize(cross(dir,p-cameraPosition)); float L=distance(p,cameraPosition); p+=s*position.y*mix(.0026*L+.006,.0011*L,far)*(.25+position.x);
      vU=position.xy; vC=mix(pal(iB.w)*.6+.4,vec3(.85,.95,1.)*.55*sin(3.1416*clamp(t,0.,1.)),far); gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); if(t<0.||t>1.) gl_Position=vec4(0.,0.,-9.,1.); }`,
      `varying vec2 vU; varying vec3 vC; void main(){ float k=pow(vU.x,3.)*pow(1.-vU.y*vU.y,2.); finish(vC*k*1.4,1.); }`,
      { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide },
    ),
  );
  sm.frustumCulled = false;
  sm.renderOrder = 8.6;
  sm.userData.quick = true; // see post.js
  scene.add(sm);
  let si = 0,
    next = 40;
  const shoot = (from, to, hue) => {
    A.setXYZW(si, from.x, from.y, from.z, U.uTime.value);
    B.setXYZW(si, to.x, to.y, to.z, hue);
    A.needsUpdate = B.needsUpdate = true;
    si = (si + 1) % K;
  };
  const _f = new THREE.Vector3(),
    _t = new THREE.Vector3();
  const wander = (dt) => {
    next -= dt;
    if (next > 0) return;
    next = 45 + Math.random() * 95;
    const H = U.uHead.value,
      az = Math.random() * 6.28,
      el = 0.5 + Math.random() * 0.6;
    _f.set(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el));
    _t.set(Math.random() - 0.5, -0.5 - Math.random() * 0.5, Math.random() - 0.5)
      .normalize()
      .multiplyScalar(0.16 + Math.random() * 0.2)
      .add(_f)
      .normalize();
    shoot(_f.multiplyScalar(420).add(H), _t.multiplyScalar(420).add(H), -1);
  };
  return {
    get web() {
      return starWeb;
    },
    paint,
    shoot,
    wander,
    starU: su,
    lit,
  };
}
