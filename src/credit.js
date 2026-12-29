// The opening credit in the headset: two quiet lines that hang in the air ahead of you once, and dissolve. They stand still in the world; nothing is ever fixed to the face.
import * as THREE from '../vendor/three.module.js';
const ease = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const FAR = 4.2,
  UP = 0.42,
  IN = 2.2,
  UNTIL = 8.5,
  OUT = 11.5,
  MOST = 0.8; // metres ahead and above the eyes; seconds
export class Credit {
  constructor(scene, renderer) {
    const c = document.createElement('canvas'),
      g = c.getContext('2d'),
      face = '"Iowan Old Style","Palatino Linotype",Palatino,Georgia,serif';
    c.width = 1024;
    c.height = 384;
    const { t: tr = (s) => s, slanted = true, rtl } = window.words || {};
    if (rtl) g.direction = 'rtl';
    g.textAlign = 'center';
    g.textBaseline = 'alphabetic';
    g.fillStyle = '#c5d4ea';
    g.font = `${slanted ? 'italic ' : ''}400 76px ${face}`;
    g.fillText(tr('Berkay Labs presents'), 512, 104, 980);
    g.fillStyle = '#e8f1ff';
    g.font = `italic 400 168px ${face}`;
    g.fillText('Neon Forest', 512, 280, 980);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    renderer.initTexture(t);
    this.m = new THREE.Mesh(
      new THREE.PlaneGeometry(2.1, (2.1 * 384) / 1024),
      new THREE.MeshBasicMaterial({
        map: t,
        transparent: true,
        depthWrite: false,
        fog: false,
        toneMapped: false,
        opacity: 0,
      }),
    );
    this.m.renderOrder = 16;
    this.m.visible = false;
    scene.add(this.m);
    this.t = -1;
  }
  begin() {
    this.t = 0;
  }
  end() {
    this.t = -1;
    this.m.visible = false;
  }
  // until the first glimmer it follows where you look, so it is ahead of you whichever way you stood; then it stays
  update(dt, head, fwd) {
    if (this.t < 0) return;
    this.t += dt;
    const m = this.m;
    if (this.t > OUT) return this.end();
    if (this.t < IN) {
      const l = Math.hypot(fwd.x, fwd.z);
      if (l > 0.2) {
        m.position.set(head.x + (fwd.x / l) * FAR, head.y + UP, head.z + (fwd.z / l) * FAR);
        m.rotation.y = Math.atan2(-fwd.x, -fwd.z);
      }
    }
    m.material.opacity =
      MOST * ease(IN, IN + 2, this.t) * (1 - ease(UNTIL, OUT, this.t)) * ease(0.7, 2, m.position.distanceTo(head));
    m.visible = m.material.opacity > 0.002;
  }
}
