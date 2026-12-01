// Loads the two Blender models (web build: GLTFLoader over the network).
// The Xiaohongshu mini-tool build swaps this file for models-mt.js, which decodes the
// same .glb files from the package itself (no network there).
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

export function loadModels(base, onProgress) {
  const gl = new GLTFLoader();
  const got = { bag: 0, candy: 0 }, tot = { bag: 850000, candy: 570000 };
  const report = () => onProgress((got.bag + got.candy) / (tot.bag + tot.candy));
  const one = (key) => new Promise((res, rej) => gl.load(base + key + '.glb', res, (e) => {
    got[key] = e.loaded; if (e.total) tot[key] = e.total; report();
  }, rej));
  return Promise.all([one('bag'), one('candy')]).then(([bag, candy]) => ({ bag, candy }));
}
