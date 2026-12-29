// What lies beyond walking distance: three ranges of hills, each paler than the last. And moonbeams.
import * as THREE from '../vendor/three.module.js';
import { mat } from './glsl.js';
import { rng, lerp, sstep } from './world.js';
import { noise3 } from './sculpt.js';
import { pieces, blocks } from './herd.js';
export function makeFar(scene) {
  const pos = [],
    aL = [],
    cells = [];
  [
    [272, 80, 32, 0.62, 0],
    [380, 110, 76, 0.4, 1],
    [560, 160, 150, 0.24, 2],
  ].forEach(([R, D, amp, f, l]) => {
    const n = [420, 360, 300][l],
      m = [10, 24, 26][l],
      b = pos.length / 3,
      idx = [],
      W = 1.95 - l * 0.12;
    const hgt = (x, z, a) => {
      const u = (x / 60) * f,
        v = (z / 60) * f,
        w = noise3(u * 1.3 + l * 9, 5, v * 1.3) * 0.6;
      let r = 0,
        k = 0.55;
      for (let i = 0, s = 1; i < 5; i++, s *= 2.07, k *= 0.5)
        r += k * (1 - Math.abs(noise3(u * s + w, l * 7 + i, v * s) * 1.7));
      return (
        amp * Math.max(0, r - (l ? 0.28 : 0.42)) * 1.5 * (1 - sstep(W * 0.62, W, Math.abs(a))) +
        (l === 0
          ? 2.2 * Math.max(0, noise3(x * 0.55, 1, z * 0.55)) + 1.3 * Math.max(0, noise3(x * 1.4, 3, z * 1.4))
          : 0)
      );
    };
    for (let j = 0; j <= m; j++)
      for (let i = 0; i <= n; i++) {
        const a = ((i / n) * 2 - 1) * W,
          q = j / m,
          r = R + q * D,
          x = Math.sin(a) * r,
          z = Math.cos(a) * r + 4,
          env = Math.sin(Math.PI * Math.min(1, 0.06 + q * 0.94));
        pos.push(x, hgt(x, z, a) * Math.pow(env, 0.7) - 3 + (l === 0 ? 2 : 0), z);
        aL.push(l);
        if (i && j) {
          const k = b + j * (n + 1) + i;
          idx.push(k - n - 2, k - 1, k - n - 1, k - n - 1, k - 1, k);
        }
      }
    for (const l of blocks(idx, n, m, 10, 1)) {
      const B = new THREE.Box3(),
        p = new THREE.Vector3();
      for (const i of l) B.expandByPoint(p.fromArray(pos, i * 3));
      const o = B.getBoundingSphere(new THREE.Sphere());
      cells.push({ idx: [l], c: o.center, r: o.radius });
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aL', new THREE.Float32BufferAttribute(aL, 1));
  g.setIndex(cells.flatMap((c) => c.idx[0]));
  g.computeVertexNormals();
  const m = new THREE.Mesh(
    g,
    mat(
      `attribute float aL; varying vec3 vP,vN; varying float vL; void main(){ vP=position; vN=normal; vL=aL; gl_Position=projectionMatrix*viewMatrix*vec4(position,1.); }`,
      /* glsl */ `varying vec3 vP,vN; varying float vL;
    void main(){ vec3 d=vP-cameraPosition; float L=length(d); d/=L; vec3 N=normalize(vN); vec4 n=texture2D(uNoise,vP.xz*.011+vP.y*.013), k=texture2D(uNoise,vP.xz*.06+vP.y*.05);
      N=normalize(N+(vec3(k.r,.5,k.b)-.5)*.7); vec3 al=mix(vec3(.022,.032,.034),vec3(.050,.052,.058),smoothstep(.25,.8,n.r+vP.y*.004*vL)*step(.5,vL)); vec3 c=al*(MOON*uMoonK*max(dot(N,uMoon)*.8+.2,0.)*2.2+textureLod(uSky,vec2(.5),6.).rgb*1.6);
      vec3 s=textureLod(uSky,skyUV(normalize(vec3(d.x,max(d.y,.03),d.z))),3.).rgb; float f=1.-exp(-L HAZE*.0052*(.75+.7*uMist))*exp(-exp(-max(vP.y,0.)*mix(.16,.05,vL*.5))*.9); finish(mix(c,s*mix(vec3(.80,.86,.93),vec3(.93,.96,1.),vL*.5),f),1.); }`,
      { side: THREE.DoubleSide },
    ),
  );
  pieces(m, cells);
  m.renderOrder = 7;
  scene.add(m);
  // moonbeams: slanting sheets of lit air; the shadow map decides where the light gets through
  const n = 16,
    r = rng(61),
    q = new THREE.InstancedBufferGeometry();
  q.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, -1, 1, 0, 1, 1, 0], 3));
  q.setIndex([0, 1, 2, 2, 1, 3]);
  q.instanceCount = n;
  const o = new Float32Array(n * 4);
  for (let i = 0; i < n * 4; i++) o[i] = r();
  q.setAttribute('iO', new THREE.InstancedBufferAttribute(o, 4));
  const b = new THREE.Mesh(
    q,
    mat(
      /* glsl */ `attribute vec4 iO; varying vec3 vP; varying vec2 vU; varying float vA,vS;
    void main(){ const float R=19.; vec2 x=uHead.xz+mod(iO.xy*2.*R-uHead.xz+R,2.*R)-R; vec4 H=textureLod(uHgt,wuv(x),0.); vec3 c=vec3(x.x,H.r,x.y); vec3 v=normalize(cameraPosition-c), s=normalize(cross(uMoon,v)); vP=c+uMoon*position.y*11.+s*position.x*(.7+1.1*iO.z); vU=position.xy; vS=iO.w; float L=length(cameraPosition.xz-x);
      vA=smoothstep(8.,14.,H.b)*smoothstep(3.,7.,L)*(1.-smoothstep(R*.7,R*.98,L))*smoothstep(.1,.35,uMoon.y); gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.); if(vA<.01) gl_Position=vec4(0.,0.,-9.,1.); }`,
      /* glsl */ `varying vec3 vP; varying vec2 vU; varying float vA,vS;
    void main(){ float e=1.-vU.x*vU.x; e*=e*e; float y=smoothstep(0.,.10,vU.y)*(1.-smoothstep(.45,1.,vU.y)); float n=texture2D(uNoise,vec2(vU.x*.10+vS*7.,vU.y*.03)).r*.6+texture2D(uNoise,vec2(vU.x*.05+vS,vU.y*.25-uTime*.0025)).r*.6; float g=pow(max(dot(normalize(vP-cameraPosition),uMoon),0.),3.); finish(vec3(.55,.70,.95)*uMoonK*e*y*vA*moonlit(vP)*smoothstep(.42,.85,n)*(.010+.034*g)+.0,1.); }`,
      { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide },
    ),
  );
  b.frustumCulled = false;
  b.renderOrder = 14;
  b.userData.beams = true; // see post.js
  scene.add(b);
}
