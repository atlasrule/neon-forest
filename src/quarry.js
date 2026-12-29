// A worker: shapes one piece of the bedrock after another beside the page. What to shape, and how, is in geology.js.
import * as THREE from '../vendor/three.module.js';
import { work } from './geology.js';
self.onmessage = ({ data: [job, moon] }) => {
  const o = work(job, new THREE.Vector3(...moon));
  self.postMessage(o, [...new Set(o.parts.flatMap((p) => p.geos.flat()).map((a) => a.buffer))]);
};
