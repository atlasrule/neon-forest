// One endless surface. Cells within cells within cells, the way skin, moss and lichen grow, baked once as slope + height + growth rings.
// lace() lays it on real matter at whatever size the eye can just resolve, so coming closer always uncovers something smaller.
import * as THREE from '../vendor/three.module.js';
import { U } from './glsl.js';
export function bakeFractal(renderer) {
  const t = new THREE.WebGLRenderTarget(1024, 1024, {
    generateMipmaps: true,
    minFilter: THREE.LinearMipmapLinearFilter,
    magFilter: THREE.LinearFilter,
    wrapS: THREE.RepeatWrapping,
    wrapT: THREE.RepeatWrapping,
    anisotropy: 2,
    depthBuffer: false,
  });
  const m = new THREE.ShaderMaterial({
    depthTest: false,
    depthWrite: false,
    uniforms: { uNoise: U.uNoise },
    vertexShader: 'varying vec2 vU; void main(){ vU=uv; gl_Position=vec4(position.xy,0.,1.); }',
    fragmentShader: /* glsl */ `precision highp float; varying vec2 vU; uniform sampler2D uNoise;
    vec2 h2(vec2 p){ vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973)); q+=dot(q,q.yzx+33.33); return fract((q.xx+q.yz)*q.zy); }
    // nearest cell: x distance to its wall, y distance to its heart, z its own number
    vec3 cell(vec2 u,float n){ vec2 p=u*n, i=floor(p), f=p-i; float a=9., b=9., id=0.; for(int y=-1;y<2;y++) for(int x=-1;x<2;x++){ vec2 g=vec2(float(x),float(y)), h=h2(mod(i+g,n)+n), r=g+.12+.76*h-f; float d=length(r); if(d<a){ b=a; a=d; id=h.x*.6+h.y*.4; } else if(d<b) b=d; } return vec3(b-a,a,id); }
    vec2 fold(vec2 u){ vec2 w=u+(texture2D(uNoise,u).rg-.5)*.10+(texture2D(uNoise,u*3.+.37).rg-.5)*.035+(texture2D(uNoise,u*9.+.1).rg-.5)*.010; float h=0., ring=0., keep=1.;
      vec3 a=cell(w,6.), b=cell(w,17.), c=cell(w,47.), d=cell(w,127.);
      h+=.40*sqrt(smoothstep(0.,.55,a.x)); ring+=sin(a.y*17.+a.z*20.)*.5+.5; h+=.05*ring*smoothstep(.05,.3,a.x);
      h+=.28*sqrt(smoothstep(0.,.50,b.x))*(.55+.45*step(.35,b.z)); h+=.18*sqrt(smoothstep(0.,.50,c.x))*(.4+.6*c.z); h+=.10*smoothstep(0.,.5,d.x);
      h-=.10*smoothstep(.16,.05,b.y)*step(.6,b.z);                       // a pore here and there
      return vec2(clamp(h,0.,1.),fract(a.z*.5+b.z*.35+.25*ring+.12*b.y)*.9+.05); }
    void main(){ float e=1.4/1024.; vec2 c=fold(vU); float x=fold(vU+vec2(e,0.)).x-fold(vU-vec2(e,0.)).x, y=fold(vU+vec2(0.,e)).x-fold(vU-vec2(0.,e)).x; gl_FragColor=vec4(clamp(vec2(x,y)*1.6+.5,0.,1.),c); }`,
  });
  const S = new THREE.Scene(),
    q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), m);
  q.frustumCulled = false;
  S.add(q);
  renderer.setRenderTarget(t);
  renderer.render(S, new THREE.Camera());
  renderer.setRenderTarget(null);
  m.dispose();
  U.uLace.value = t.texture;
}
