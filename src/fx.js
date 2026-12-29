// Light you can hold: halos, fireflies, sparks, drifting mist, orbs, wands and hands.
import * as THREE from '../vendor/three.module.js';
import { mat, U, pal } from './glsl.js';
import { rng, height } from './world.js';
const ADD = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending };
const quad = (n) => {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, -1, 1, 0, 1, 1, 0], 3));
  g.setIndex([0, 1, 2, 2, 1, 3]);
  g.instanceCount = n;
  return g;
};
export const PX = { value: 1000 };

export class Fx {
  constructor(scene) {
    const put = (m, o) => {
      m.frustumCulled = false;
      m.renderOrder = o;
      scene.add(m);
      return m;
    };
    // halos — the glow a lens would add, done per-emitter instead of per-pixel
    this.N = 420;
    const g = (this.hg = quad(0));
    this.hA = new THREE.InstancedBufferAttribute(new Float32Array(this.N * 4), 4);
    this.hB = new THREE.InstancedBufferAttribute(new Float32Array(this.N * 4), 4);
    g.setAttribute('iA', this.hA);
    g.setAttribute('iB', this.hB);
    put(
      new THREE.Mesh(
        g,
        mat(
          /* glsl */ `attribute vec4 iA,iB; varying vec2 vU; varying vec3 vC;
      void main(){ vec3 d=cameraPosition-iA.xyz; float L=length(d); float s=iA.w*(1.+L*.022); vec3 p=iA.xyz+d/L*min(s*.6,L*.45);
        vec4 v=viewMatrix*vec4(p,1.); v.xy+=position.xy*s*(1.-min(s*.6,L*.45)/L); vU=position.xy; vC=iB.rgb*iB.a*smoothstep(.15,.9,L/max(s,.3))*exp(-L*.022); gl_Position=projectionMatrix*v; }`,
          `varying vec2 vU; varying vec3 vC; void main(){ float r=dot(vU,vU); if(r>1.) discard; float k=(1.-r); k*=k; finish(vC*k*(.42+.55*k*k),1.); }`,
          ADD,
        ),
      ),
      16,
    );
    // fireflies & spores
    {
      const r = rng(21),
        n = 520,
        p = [],
        a = [];
      for (let i = 0; i < n; i++) {
        p.push(r(), r(), r());
        a.push(i < 70 ? 1 : 0, r(), r(), r());
      }
      a[1] = 0.2;
      a[2] = 0.3;
      a[3] = 0;
      const f = new THREE.BufferGeometry();
      f.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
      f.setAttribute('aS', new THREE.Float32BufferAttribute(a, 4));
      put(
        new THREE.Points(
          f,
          mat(
            /* glsl */ `attribute vec4 aS; uniform float uPx; varying vec3 vC; varying float vK;
        void main(){ float R=aS.x>.5?15.:8.; float t=uTime*(aS.x>.5?.35:.12)+aS.y*60.;
          vec3 q=position*2.*R; q.xz+=vec2(sin(t)+.5*sin(t*2.3+aS.z*9.),cos(t*.83)+.5*cos(t*1.9+aS.w*9.))*1.1; q.y=mod(position.y*3.+uTime*.02*(1.-aS.x),1.);
          vec2 xz=uHead.xz+mod(q.xz-uHead.xz+R,2.*R)-R; vec4 H=textureLod(uHgt,wuv(xz),0.);
          vec3 p=vec3(xz.x,max(H.r,0.)+(aS.x>.5?.25+q.y*q.y*2.6:.1+q.y*4.)+.25*sin(t*1.7),xz.y);
          float land=smoothstep(-2.,6.,H.b); float fade=1.-smoothstep(R*.7,R,length(xz-uHead.xz));
          float held=0.; if(aS.x>.5) for(int i=0;i<2;i++){ float w=uHandP[i].w*step(aS.w,.55)*step(abs(float(i)-floor(aS.z*2.)),.5+0.);
              float a=uTime*(1.+aS.y*1.8)+aS.z*40.; vec3 o=vec3(cos(a),sin(a*.7+aS.w*20.)*.6+.5,sin(a))*(.10+.24*aS.y); w*=smoothstep(0.,1.,w*1.6-aS.y*.6); p=mix(p,uHandP[i].xyz+o,w); held=max(held,w); }
          // to someone who keeps still they come closer, each in its own time; one may settle on a hand
          float nr=0.; if(aS.x>.5&&fract(aS.w*13.7)<.5){ nr=smoothstep(aS.w*.55,aS.w*.55+.45,uCalm); float a=uTime*(.09+.10*aS.y)+aS.z*40., r=1.0+1.8*aS.y+.25*sin(uTime*.23+aS.w*30.); p=mix(p,uRest+vec3(cos(a)*r,-.95+1.05*fract(aS.w*7.1)+.10*sin(uTime*.7+aS.z*30.),sin(a)*r),nr*(1.-held)); }
          float ld=gl_VertexID==0?uLand.w:0.; p=mix(p,uLand.xyz,ld); nr=max(nr,ld);
          float bl=pow(.5+.5*sin(uTime*(.5+aS.y*.3)+aS.z*6.3+(xz.x+xz.y)*.35),5.);
          // six in ten keep time together, as some kinds do: one begins, those who see it follow, so it runs through the wood as a wave; a few soft beats, then dark
          if(aS.x>.5&&aS.z<.6){ float q=uTime+aS.y*.45-dot(xz,vec2(.8,.6))*.10, cy=mod(q,13.), be=cy/1.25; bl=be<5.?pow(sin(3.14159*fract(be)),6.)*(1.-.12*floor(be)):0.; } bl=mix(bl,.75+.25*sin(uTime*2.+aS.y*50.),held); bl=mix(bl,.30+.70*pow(.5+.5*sin(uTime*1.5),2.),ld);
          float hue=aS.x>.5?mix(.83,.75,aS.y):.42+.2*aS.y;
          vC=pal(mix(hue,.5+.4*sin(uTime*.2+aS.y),held*.4))*(aS.x>.5?.02+.75*bl:.05)*max(land,max(held,nr))*max(fade,max(held,nr))+rip(p)*.15*land;
          vec4 v=viewMatrix*vec4(p,1.); gl_Position=projectionMatrix*v; float L=-v.z; vC*=smoothstep(.15,.7,L);
          gl_PointSize=min(uPx*projectionMatrix[1][1]*.5*(aS.x>.5?.022+.020*bl:.012)/max(L,.1),26.); vK=aS.x; }`,
            `varying vec3 vC; varying float vK; void main(){ vec2 p=gl_PointCoord*2.-1.; float r=dot(p,p); float k=max(0.,1.-r); finish(vC*(k*k*.35+pow(k,14.)*2.2*vK+k*(1.-vK)*.5),1.); }`,
            ADD,
            { uPx: PX },
          ),
        ),
        17,
      );
    }
    // sparks
    {
      const n = (this.bn = 900),
        b = new THREE.BufferGeometry();
      this.b1 = new THREE.BufferAttribute(new Float32Array(n * 4).fill(-99), 4);
      this.b2 = new THREE.BufferAttribute(new Float32Array(n * 4), 4);
      this.b3 = new THREE.BufferAttribute(new Float32Array(n * 3), 3);
      b.setAttribute('position', this.b3);
      b.setAttribute('a1', this.b1);
      b.setAttribute('a2', this.b2);
      this.bi = 0;
      put(
        new THREE.Points(
          b,
          mat(
            /* glsl */ `attribute vec4 a1,a2; uniform float uPx; varying vec3 vC;
        void main(){ float a=uTime-a1.w, life=a2.w; float t=a/life; vec3 v0=a1.xyz; float g=position.y; float dr=(1.-exp(-a*1.7))/1.7; vec3 p=a2.xyz+v0*dr+vec3(0.,g*a*a*.5,0.); p+=vec3(sin(a*3.+v0.x*20.),0.,cos(a*2.7+v0.z*20.))*.05*a;
          vC=pal(position.x)*(1.-t)*(1.-t)*smoothstep(0.,.08,t)*1.4; vec4 v=viewMatrix*vec4(p,1.); gl_Position=projectionMatrix*v; gl_PointSize=min(uPx*projectionMatrix[1][1]*.5*position.z*(1.-t*.6)/max(-v.z,.15),70.); if(t<0.||t>1.){ gl_Position=vec4(0.,0.,-9.,1.); gl_PointSize=0.; } }`,
            `varying vec3 vC; void main(){ vec2 p=gl_PointCoord*2.-1.; float k=max(0.,1.-dot(p,p)); finish(vC*(k*k*.3+pow(k,10.)*1.6),1.); }`,
            ADD,
            { uPx: PX },
          ),
        ),
        18,
      );
    }
    // mist: a few wide veils that take their colour from the neon beneath them
    {
      const n = 34,
        r = rng(31),
        q = quad(n),
        o = new Float32Array(n * 4);
      for (let i = 0; i < n * 4; i++) o[i] = r();
      q.setAttribute('iO', new THREE.InstancedBufferAttribute(o, 4));
      this.mist = put(
        new THREE.Mesh(
          q,
          mat(
            /* glsl */ `attribute vec4 iO; varying vec2 vU; varying vec3 vC; varying float vS,vA;
        void main(){ const float R=24.; vec2 q=iO.xy*2.*R+vec2(uTime*.10,uTime*.05*(iO.z-.5)); vec2 xz=uHead.xz+mod(q-uHead.xz+R,2.*R)-R; vec4 H=textureLod(uHgt,wuv(xz),0.);
          vec2 s=vec2(4.5+iO.z*4.,.75+iO.w*.8); vec3 c=vec3(xz.x,max(H.r,0.)+.35+iO.w*.5,xz.y); vec3 d=cameraPosition-c; float L=length(d.xz); vec3 rt=normalize(vec3(d.z,0.,-d.x)); vec3 p=c+rt*position.x*s.x+vec3(0.,position.y*s.y,0.);
          vU=position.xy; vS=iO.w*7.; vC=textureLod(uGlow,wuv(xz),3.5).rgb*.42+textureLod(uSky,vec2(.5),6.).rgb*.75+rip(c)*.12; for(int i=0;i<4;i++){ vec3 e=uLit[i].xyz-c; vC+=uLitC[i]*.10/(1.+dot(e,e)*.4); }
          vA=smoothstep(2.5,7.,L)*(1.-smoothstep(R*.6,R*.95,L))*(.45+1.35*uMist); gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); }`,
            `varying vec2 vU; varying vec3 vC; varying float vS,vA; void main(){ float m=(1.-vU.x*vU.x)*(1.-vU.y*vU.y); m*=m; float n=texture2D(uNoise,vU*vec2(.20,.05)+vS+uTime*vec2(.004,.001)).r*.65+texture2D(uNoise,vU*vec2(.55,.16)-vS+uTime*vec2(-.006,.003)).r*.35; finish(vC*m*vA*smoothstep(.28,.75,n)*.75,1.); }`,
            { ...ADD, side: THREE.DoubleSide },
          ),
        ),
        15,
      );
    }
    // cores for thrown light
    this.orbM = new THREE.InstancedMesh(
      new THREE.IcosahedronGeometry(1, 9),
      mat(
        `attribute vec3 iC; varying vec3 vN,vP,vC; void main(){ vec3 p=position*(1.+.10*sin(position.y*7.+uTime*6.)*.6+.06*sin(position.x*9.-uTime*7.)); vec4 w=instanceMatrix*vec4(p,1.); vP=w.xyz; vN=normalize(mat3(instanceMatrix)*normal); vC=iC; gl_Position=projectionMatrix*viewMatrix*w; }`,
        `varying vec3 vN,vP,vC; void main(){ float nv=max(dot(normalize(vN),normalize(cameraPosition-vP)),0.); float n=texture2D(uNoise,vP.xy*3.+vP.z*2.+uTime*.03).r; finish(vC*nv*nv*nv*(.05+.75*n*n)+vec3(.9,.95,1.)*pow(nv,14.)*.10,1.); }`,
        { ...ADD },
      ),
      10,
    );
    this.orbC = new THREE.InstancedBufferAttribute(new Float32Array(30), 3);
    this.orbM.geometry.setAttribute('iC', this.orbC);
    this.orbM.count = 0;
    put(this.orbM, 4).userData.quick = true; // see post.js
    // hands: dark glass bones with neon marrow
    this.bone = new THREE.InstancedMesh(
      new THREE.CapsuleGeometry(1, 1, 5, 10),
      mat(
        `attribute vec4 iC; varying vec3 vN,vP; varying vec4 vC; void main(){ vec4 w=instanceMatrix*vec4(position.x,position.y,position.z,1.); vP=w.xyz; vN=normalize(mat3(instanceMatrix)*normal); vC=iC; gl_Position=projectionMatrix*viewMatrix*w; }`,
        `varying vec3 vN,vP; varying vec4 vC; void main(){ vec3 V=normalize(cameraPosition-vP); float nv=max(dot(normalize(vN),V),0.); float fl=.5+.5*sin(vP.y*70.+vP.x*50.-uTime*3.); vec3 c=vec3(.010,.014,.026)+vC.rgb*(pow(1.-nv,2.5)*.65+pow(nv,6.)*(.10+.22*fl+vC.a))+night(vP,normalize(vN))*.12; finish(c,1.); }`,
      ),
      64,
    );
    this.boneC = new THREE.InstancedBufferAttribute(new Float32Array(256), 4);
    this.bone.geometry.setAttribute('iC', this.boneC);
    this.bone.count = 0;
    put(this.bone, 0);
    this.hn = 0;
    this.on = 0;
    this.kn = 0;
    this.dim = 1; // a third where a lens makes its own glow, see post.js
  }
  begin() {
    this.hn = this.on = this.kn = 0;
  }
  halo(x, y, z, size, hue, k) {
    k *= 0.42;
    if (this.hn >= this.N || k < 0.004) return;
    k *= this.dim;
    const i = this.hn++,
      c = pal(hue, _c);
    this.hA.setXYZW(i, x, y, z, size);
    this.hB.setXYZW(i, c.x, c.y, c.z, k);
  }
  haloRGB(p, size, c, k) {
    k *= 0.42 * this.dim;
    if (this.hn >= this.N) return;
    const i = this.hn++;
    this.hA.setXYZW(i, p.x, p.y, p.z, size);
    this.hB.setXYZW(i, c.x, c.y, c.z, k);
  }
  orb(p, r, hue, k = 1) {
    if (this.on >= 10) return;
    const i = this.on++,
      c = pal(hue, _c);
    _m.makeScale(r, r, r).setPosition(p);
    this.orbM.setMatrixAt(i, _m);
    this.orbC.setXYZ(i, c.x * k, c.y * k, c.z * k);
    this.haloRGB(p, r * 5.5, c, 0.26 * k);
  }
  boneAB(a, b, r, hue, ex) {
    if (this.kn >= 64) return;
    const i = this.kn++;
    _d.subVectors(b, a);
    const L = Math.max(_d.length(), 1e-4);
    _q.setFromUnitVectors(_y, _d.divideScalar(L));
    _s.set(r, L * 0.62, r);
    _m.compose(_p.addVectors(a, b).multiplyScalar(0.5), _q, _s);
    this.bone.setMatrixAt(i, _m);
    const c = pal(hue, _c);
    this.boneC.setXYZW(i, c.x, c.y, c.z, ex);
  }
  end() {
    this.hg.instanceCount = this.hn;
    for (const [a, n] of [
      [this.hA, this.hn * 4],
      [this.hB, this.hn * 4],
      [this.orbM.instanceMatrix, this.on * 16],
      [this.orbC, this.on * 3],
      [this.bone.instanceMatrix, this.kn * 16],
      [this.boneC, this.kn * 4],
    ]) {
      a.clearUpdateRanges();
      a.addUpdateRange(0, n);
      a.needsUpdate = true;
    }
    this.orbM.count = this.on;
    this.orbM.visible = this.on > 0;
    this.bone.count = this.kn;
    this.bone.visible = this.kn > 0;
  }
  burst(p, n, hue, { v = 1, up = 0.6, g = -0.3, size = 0.05, life = 1.8, spread = 0.16, r = 0.03 } = {}) {
    const lo = this.bi;
    for (let k = 0; k < n; k++) {
      const i = this.bi;
      this.bi = (this.bi + 1) % this.bn;
      const a = Math.random() * 6.283,
        c = Math.random() * 2 - 1,
        s = Math.sqrt(1 - c * c),
        q = v * (0.25 + Math.random());
      const dx = Math.cos(a) * s,
        dz = Math.sin(a) * s;
      this.b1.setXYZW(i, dx * q, c * q + up * q, dz * q, U.uTime.value);
      this.b2.setXYZW(i, p.x + dx * r, p.y + c * r, p.z + dz * r, life * (0.5 + Math.random() * 0.7));
      this.b3.setXYZ(i, hue + (Math.random() - 0.5) * spread, g, size * (0.5 + Math.random()));
    }
    this.b1.needsUpdate = this.b2.needsUpdate = this.b3.needsUpdate = true;
  }
}
const _c = new THREE.Vector3(),
  _m = new THREE.Matrix4(),
  _d = new THREE.Vector3(),
  _p = new THREE.Vector3(),
  _q = new THREE.Quaternion(),
  _s = new THREE.Vector3(),
  _y = new THREE.Vector3(0, 1, 0);
