// Zavaděč: načte Three.js (ES modul) a pak klasické skripty hry
import * as THREE from 'three';
import { Reflector } from '../lib/Reflector.js';
import { GLTFLoader } from '../lib/loaders/GLTFLoader.js';
import { MeshoptDecoder } from '../lib/meshopt_decoder.module.js';
import * as SkeletonUtils from '../lib/utils/SkeletonUtils.js';
import { EffectComposer } from '../lib/postprocessing/EffectComposer.js';
import { RenderPass } from '../lib/postprocessing/RenderPass.js';
import { ShaderPass } from '../lib/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from '../lib/postprocessing/UnrealBloomPass.js';
import { OutputPass } from '../lib/postprocessing/OutputPass.js';
import { GTAOPass } from '../lib/postprocessing/GTAOPass.js';
window.THREE = THREE;
window.Reflector = Reflector;
window.GLTFLoader = GLTFLoader;
window.MeshoptDecoder = MeshoptDecoder;
window.SkeletonUtils = SkeletonUtils;
window.PP = { EffectComposer, RenderPass, ShaderPass, UnrealBloomPass, OutputPass, GTAOPass };

const msg = document.getElementById('msg');
// data, která prohlížeč ztratil (smazaný profil) nebo poškodil, se vezmou ze zálohy na disku (server.py)
if (/^(127\.0\.0\.1|localhost)$/.test(location.hostname)) await Promise.all(['hokej98', 'hokej98-career2', 'hokej98-ach', 'hokej98-teams'].map(async (k) => {
  try {
    try { if (JSON.parse(localStorage.getItem(k))) return; } catch (e) {}
    const r = await (await fetch('api/save?key=' + k, { signal: AbortSignal.timeout(1500) })).json(); if (r.ok) localStorage.setItem(k, JSON.stringify(r.data));
  } catch (e) {}
}));
const files = ['util', 'data', 'audio', 'input', 'game', 'game-lines', 'game-rules', 'game-actions', 'game-physics', 'game-ai', 'game-flow', 'curling', 'led', 'render', 'touch', 'render3d', 'players3d', 'career', 'club', 'mgmt', 'ach', 'update', 'app'];
try {
  // stahují se naráz, spouštějí se v tomto pořadí (async = false)
  await Promise.all(files.map((f) => new Promise((res, rej) => {
    const s = document.createElement('script');
    s.src = 'js/' + f + '.js'; s.charset = 'utf-8'; s.async = false;
    s.onload = res; s.onerror = () => rej(new Error('Nelze načíst ' + f + '.js'));
    document.body.appendChild(s);
  })));
  msg.remove();
} catch (e) {
  msg.textContent = 'Chyba při načítání: ' + e.message;
}
