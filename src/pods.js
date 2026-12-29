// Star-pods: seven sleeping flowers. Sung to, they open, and there is a piece of sky inside.
import * as THREE from '../vendor/three.module.js';
import { mat, U } from './glsl.js';
import { noise2 } from './world.js';
export function podGeo(hi) {
  const pos = [],
    aA = [],
    idx = [];
  const grid = (m, n, f) => {
    const b = pos.length / 3;
    for (let j = 0; j <= m; j++)
      for (let i = 0; i <= n; i++) {
        const [p, a] = f(j / m, i / n);
        pos.push(...p);
        aA.push(...a);
        if (j && i) {
          const k = b + j * (n + 1) + i;
          idx.push(k - n - 2, k - n - 1, k - 1, k - 1, k - n - 1, k);
        }
      }
  };
  for (let w = 0; w < 2; w++)
    for (let i = 0; i < 6; i++)
      grid(hi ? 30 : 9, hi ? 14 : 5, (s, u) => [
        [s, u * 2 - 1, w],
        [0, s, u * 2 - 1, (i + w * 0.5) / 6],
      ]);
  grid(hi ? 32 : 10, hi ? 44 : 14, (v, u) => {
    const t = v * Math.PI,
      a = u * 6.28318;
    return [
      [Math.sin(t) * Math.cos(a), Math.cos(t), Math.sin(t) * Math.sin(a)],
      [1, v, u, 0],
    ];
  });
  grid(hi ? 10 : 5, hi ? 24 : 10, (v, u) => {
    const a = u * 6.28318,
      r = 0.3 * Math.pow(1 - v, 1.7) + 0.115 + 0.05 * Math.sin(v * 3.14);
    const k = 1 + 0.12 * Math.cos(a * 7 + v * 2) * (1 - v);
    return [
      [Math.cos(a) * r * k, -0.12 + v * 0.42, Math.sin(a) * r * k],
      [2, v, u, 0],
    ];
  });
  for (let i = 0; i < (hi ? 13 : 7); i++) {
    const a0 = i * 2.39996,
      L = 0.8 + 0.9 * Math.abs(Math.sin(i * 7.3));
    let a = a0,
      x = Math.cos(a) * 0.2,
      z = Math.sin(a) * 0.2;
    const C = [];
    for (let j = 0; j <= 14; j++) {
      const t = j / 14;
      C.push([
        x,
        0.1 * Math.pow(1 - t, 3) + 0.02 - 0.06 * t + 0.02 * Math.sin(t * 11 + i),
        z,
        0.055 * Math.pow(1 - t, 0.8) + 0.006,
        a,
      ]);
      a += noise2(i * 3.1, t * 3) * 0.5;
      x += (Math.cos(a) * L) / 14;
      z += (Math.sin(a) * L) / 14;
    }
    grid(14, hi ? 10 : 3, (s, u) => {
      const c = C[Math.round(s * 14)],
        q = u * 6.28318;
      return [
        [
          c[0] - Math.sin(c[4]) * Math.cos(q) * c[3],
          c[1] + Math.sin(q) * c[3],
          c[2] + Math.cos(c[4]) * Math.cos(q) * c[3],
        ],
        [3, s, u, i / 13],
      ];
    });
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(new Float32Array(pos.length), 3));
  g.setAttribute('aA', new THREE.Float32BufferAttribute(aA, 4));
  g.setIndex(idx);
  const p = g.clone();
  p.computeVertexNormals();
  g.setAttribute('normal', p.attributes.normal);
  return g;
}
export const COSMOS = /* glsl */ `
// a deep sky seen through a surface: layers slide against each other as you move your head
vec3 cosmos(vec3 q, vec3 dir, float hue){
  vec3 c=vec3(0.);
  vec4 a=texture2D(uNoise,(q.xz+dir.xz*.5+q.y*.3)*.23+uTime*.0015), b=texture2D(uNoise,(q.xz+dir.xz*1.1-q.y*.4)*.55+a.rg*.12);
  c+=pal(hue+a.r*.4)*pow(b.r,3.)*1.0+pal(hue+.22)*pow(a.a,3.)*b.r*.55;
  for(int i=0;i<3;i++){ float z=.35+float(i)*.6; vec2 s=(q.xz+vec2(q.y*.7,-q.y*.5)+dir.xz*z)*(9.+float(i)*7.); vec2 id=floor(s); float h=h21(id+float(i)*17.); vec2 f=fract(s)-.5-(h22(id)-.5)*.6; c+=mix(vec3(1.,.8,.65),vec3(.65,.85,1.),h22(id+3.).x)*step(.80,h)*exp(-dot(f,f)*mix(160.,50.,h22(id).y))*(.6+.4*sin(uTime*(1.+h)+h*90.))*1.6; }
  return c;
}
`;
// iA: hue, seed, excite, open
export const podMaterial = () =>
  mat(
    /* glsl */ `
  attribute vec4 aA,iA,iB; varying vec3 vP,vN,vR,vL; varying vec4 vA,vI;
  void main(){ vec3 p=position,n=normal; float op=iA.w, br=.5+.5*sin(uTime*.7+iA.y*30.);
    if(aA.x<.5){ float wh=position.z, s=aA.y, u=aA.z; float o=clamp(op*1.15-wh*.12,0.,1.)*.96+.045*br+iA.z*.15;
      vec2 q=vec2(.09-.02*wh,.26); float L=1.32-.16*wh; vec2 d=vec2(0.,1.); float N=10.; for(int i=0;i<10;i++){ float t=(float(i)+.5)/N*s; float f=mix(.98-1.90*t,.85+1.05*t+.75*t*t*(1.+.3*sin(aA.w*40.)),o); d=vec2(sin(f),cos(f)); q+=d*L*s/N; }
      float w=.40*pow(sin(3.14159*pow(clamp(s*.93+.05,0.,1.),.72)),.85)*(1.-.14*wh); float cup=mix(.85,.30,o)*u*u*w;
      float rf=sin(u*9.+s*14.+aA.w*50.)*.018*s*o; vec2 pn=vec2(d.y,-d.x); q-=pn*(cup-rf);
      float a=aA.w*6.28318+iA.y*6.+sin(uTime*.4+aA.w*20.)*.02; p=vec3(q.x,q.y,u*w); n=normalize(vec3(pn.x,pn.y,-u*.8)); p.xz=rot(a)*p.xz; n.xz=rot(a)*n.xz; }
    else if(aA.x<1.5){ float r=mix(.10,.235,op)*(1.+.05*br+.18*iA.z); p=position*r*(1.+.025*sin(position.y*7.+position.x*5.+uTime*.8)*op); p.y+=.52+op*.32+.03*sin(uTime*.9+iA.y*9.)*op; n=position; }
    vec4 w=instanceMatrix*vec4(p,1.); vP=w.xyz; vL=p; vN=normalize(mat3(instanceMatrix)*n); vA=aA; vI=iA; vR=rip(vP); gl_Position=projectionMatrix*viewMatrix*w; }`,
    COSMOS +
      /* glsl */ `
  uniform sampler2D uSkin,uBark; varying vec3 vP,vN,vR,vL; varying vec4 vA,vI;
  void main(){ vec3 V=cameraPosition-vP; float L=length(V); V/=L; vec3 N=normalize(vN); float hue=vI.x,op=vI.w,ex=vI.z; vec3 c;
    if(vA.x<.5){ bool inner=gl_FrontFacing==false; float nf=dot(N,V); if(nf<0.) N=-N; float ins=step(0.,-nf);
      float mid=1.-smoothstep(0.,.07,abs(vA.z)); float vn=smoothstep(.55,.95,texture2D(uNoise,vec2(vA.z*.33+vA.y*.25*sign(vA.z)+vA.w,vA.y*.55)).a); float rim=smoothstep(.80,1.,abs(vA.z))+smoothstep(.93,1.,vA.y);
      vec4 t=texture2D(uNoise,vec2(vA.z*.6+vA.w*3.,vA.y*1.1));
      vec4 s=texture2D(uSkin,vec2(vA.z*.55+vA.w*3.,vA.y*1.5)), fb=texture2D(uNoise,vec2(vA.z*2.6+vA.w*5.,vA.y*.35)); vec3 M=normalize(N+(vec3(s.r,.5,s.g)-.5)*.9);
      vec3 al=mix(vec3(.080,.058,.044),pal(hue)*.045+vec3(.040,.052,.030),.30+.45*t.r)*(.45+.75*s.b)*(.7+.6*fb.r); al=mix(al,vec3(.15,.12,.10),smoothstep(.80,1.,vA.y)*.6+smoothstep(.12,0.,vA.y)*.5);
      float fm=form(vP,M,V); vec3 skin=al*(nightS(vP,M,1.,fm)*2.8+lamps(vP,M)*2.4+night(vP,-M)*.3)*s.a*mix(.35,1.,smoothstep(0.,.35,vA.y))*(1.-.5*smoothstep(.55,1.,abs(vA.z))); skin=over(skin,gloss(vP,M,V,.46,.035),.5);
      vec3 out_=skin+pal(hue)*(vn*vn*.050+mid*.010+rim*rim*.020)*(.5+.5*op+ex);
      vec3 in_=skin*.4+cosmos(vL*1.4+vA.w,-V,hue)*(.08+.30*op)*(1.-.5*vA.y)+pal(hue+.08)*(vn*.34+mid*.18+rim*.24)*(.07+.7*op)+vec3(1.,.97,.95)*vn*vn*op*.10+pal(hue)*.12*op*exp(-vA.y*3.2);
      float glowThrough=op*.10+.014*(1.-op)*(.5+.5*sin(uTime*.7+vI.y*30.)); 
      c=mix(out_+pal(hue+.05)*glowThrough*exp(-pow((vA.y-.35)*2.6,2.)),in_,ins)+pal(hue)*ex*(.10+.4*vn); }
    else if(vA.x<1.5){ float nv=max(dot(N,V),0.); c=cosmos(N*.6+vP*.3,-V*1.3+N*.4,hue)*(.25+.75*op)+pal(hue)*pow(1.-nv,2.)*(.12+.45*op)+pal(hue+.1)*pow(nv,4.)*.18*op+pal(hue)*ex*.6;
#ifdef REAL
      c*=NEON*2.;                                            // the lamp in the flower; the light around it would allow more, but then it bleaches to white
#endif
    }
    else { if(!gl_FrontFacing) N=-N; vec4 t=texture2D(uNoise,vP.xz*.9+vP.y*.5); vec3 al; vec4 k=texture2D(uBark,vec2(vA.z*1.0,vA.y*1.6+vA.w*3.)); float top=max(N.y,0.); N=normalize(N+(vec3(k.r,k.g,k.r)-.5)*vec3(1.2,.6,1.2)); al=mix(vec3(.035,.026,.026),vec3(.135,.108,.100),k.b)*(.6+.7*t.r); al=mix(al,vec3(.024,.055,.026)*(.4+1.2*k.b),smoothstep(.45,.6,t.r+.1*k.b)*top); c=over(al*(night(vP,N)*2.8+lamps(vP,N)*2.6)*k.a,gloss(vP,N,V,.6,.03),.4*k.a); float run=vA.x>2.5?pow(.5+.5*sin(vA.y*7.+uTime*.7+vA.w*30.),6.)*(1.-k.b)*.6:0.; c+=pal(hue)*(smoothstep(.6,.95,texture2D(uNoise,vec2(vA.z,vA.y*.6)+vA.w).a)*.10+run*.22)*(.35+op+ex); }
    c+=vR*(.10+.2*pow(1.-max(dot(N,V),0.),2.)); finish(mist(c,vP),1.); }`,
    { side: THREE.DoubleSide },
    { uSkin: U.uSkin, uBark: U.uBark },
  );
