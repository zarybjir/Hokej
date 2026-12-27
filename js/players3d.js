'use strict';
// ---------- Hráči: model člověka s kostrou (Mixamo) + hokejová výstroj + procedurální animace ----------
const FT = 3.28084; // metry → stopy (model je v metrech, hra ve stopách)

const _hq1 = new THREE.Quaternion(), _hq2 = new THREE.Quaternion(), _hq3 = new THREE.Quaternion();
const _hq4 = new THREE.Quaternion(), _hv1 = new THREE.Vector3();
const UPPER = new Set(['spine_01', 'spine_02', 'spine_03', 'neck_01', 'Head', 'clavicle_l', 'clavicle_r', 'upperarm_l', 'upperarm_r', 'lowerarm_l', 'lowerarm_r', 'hand_l', 'hand_r']);
const _hp1 = new THREE.Vector3(), _hp2 = new THREE.Vector3(), _hd1 = new THREE.Vector3(), _hd2 = new THREE.Vector3();
const UPV = new THREE.Vector3(0, 1, 0);
function wpos(o, v = new THREE.Vector3()) { return v.setFromMatrixPosition(o.matrixWorld); }
// otočení kosti o rotaci zadanou ve světových souřadnicích
function rotWorld(bone, qWorld) {
  bone.parent.getWorldQuaternion(_hq1);
  _hq2.copy(_hq1).invert().multiply(qWorld).multiply(_hq1);
  bone.quaternion.premultiply(_hq2);
  bone.updateMatrixWorld(true);
}
// při skládání pózy se nepočítají prsty a výstroj na kostech (nikdo je tam nečte); dopočítá je až vykreslení
let POSING = 0;
const lazyMatrix = function (f) { if (!POSING) THREE.Object3D.prototype.updateMatrixWorld.call(this, f); };
function rotAxis(bone, axis, ang) { if (ang) rotWorld(bone, _hq3.setFromAxisAngle(axis, ang)); }
// natočí kost tak, aby její potomek mířil na cíl
function aimBone(bone, child, target) {
  wpos(bone, _hp1); wpos(child, _hp2);
  _hd1.subVectors(_hp2, _hp1); _hd2.subVectors(target, _hp1);
  if (_hd1.lengthSq() < 1e-9 || _hd2.lengthSq() < 1e-9) return;
  _hd1.normalize(); _hd2.normalize();
  rotWorld(bone, _hq3.setFromUnitVectors(_hd1, _hd2));
}
// analytická IK pro dvě kosti (stehno–holeň, paže–předloktí)
function ik2(a, b, c, target, pole, la, lb) {
  const A = wpos(a), dir = new THREE.Vector3().subVectors(target, A);
  let dist = dir.length(); dir.divideScalar(dist || 1);
  dist = clamp(dist, Math.abs(la - lb) + 1e-3, la + lb - 1e-3);
  const x = (la * la - lb * lb + dist * dist) / (2 * dist), h = Math.sqrt(Math.max(0, la * la - x * x));
  const pd = pole.clone().addScaledVector(dir, -pole.dot(dir));
  if (pd.lengthSq() < 1e-6) { pd.set(Math.abs(dir.y) > 0.9 ? 1 : 0, Math.abs(dir.y) > 0.9 ? 0 : 1, 0); pd.addScaledVector(dir, -pd.dot(dir)); }
  pd.normalize();
  const K = A.clone().addScaledVector(dir, x).addScaledVector(pd, h);
  aimBone(a, b, K);
  aimBone(b, c, A.clone().addScaledVector(dir, dist));
}

// ---------- materiál těla: barvy podle oblastí + objem výstroje ----------
const BODY_VERT_HEAD = `
uniform float uInfl, uFoot, uWear;
attribute float aArm, aAO;
attribute vec3 aRest;
varying float vAO;
varying vec3 vPos;
varying float vArm;
// trup pod dresem: místo úzkého pasu modelu souvislý tvar přes chrániče (elipsa v průřezu)
float torsoM0(vec3 p);
float torsoM(vec3 p) { return (1.0 - uFoot) * (1.0 - uWear) * torsoM0(p); }   // fotbalista nemá chrániče
float torsoM0(vec3 p) {
  float armM = aArm;
  return (1.0 - armM) * smoothstep(0.87, 0.96, p.y) * (1.0 - smoothstep(1.43, 1.5, p.y));
}
vec2 torsoR(float y) { float chest = smoothstep(1.05, 1.38, y), hem = 1.0 - smoothstep(0.96, 1.10, y); return vec2(0.208 + 0.041 * chest + 0.014 * hem, 0.145 + 0.025 * chest + 0.008 * hem); }   // volný dres přes chrániče: skoro rovný od ramen k bokům
`;
const LEG_FN = `
// nohy: hokejové kalhoty ke kolenům, chránič kolene a holeně pod štulpnou (válec kolem osy nohy)
float legM(vec3 p) { return (1.0 - uFoot) * (1.0 - uWear) * (1.0 - aArm) * smoothstep(0.1, 0.16, p.y) * (1.0 - smoothstep(0.93, 0.99, p.y)); }
vec2 legC(vec3 p) { return vec2(sign(p.x + 1e-5) * 0.105, mix(-0.045, -0.02, smoothstep(0.1, 0.9, p.y))); }
float legR(float y) {
  float r = mix(0.078, 0.093, smoothstep(0.44, 0.53, y));             // holeň → koleno
  r = mix(r, 0.125 + 0.03 * smoothstep(0.65, 0.92, y), smoothstep(0.56, 0.64, y)); // kalhoty
  return r * (1.0 + 0.25 * (uInfl - 1.0));
}
`;
const BODY_NORMAL = `
vec3 objectNormal = vec3( normal );
{
  float tm = torsoM(position);
  if (tm > 0.0) {
    vec2 h = vec2(position.x, position.z - 0.01), R = torsoR(position.y);
    vec3 rad = normalize(vec3(h.x / (R.x * R.x), 0.0, h.y / (R.y * R.y)) + vec3(0.0, 0.0001, 0.0));
    objectNormal = normalize(mix(objectNormal, rad, tm * 0.85));
  }
  float lm = legM(position);
  if (lm > 0.0) {
    vec2 h = vec2(position.x, position.z) - legC(position);
    float r = length(h);
    if (r > 1e-4 && r < legR(position.y)) objectNormal = normalize(mix(objectNormal, vec3(h.x / r, 0.0, h.y / r), lm * 0.8));
  }
}
#ifdef USE_TANGENT
  vec3 objectTangent = vec3( tangent.xyz );
#endif
`;
const BODY_VERT = `
vec3 transformed = vec3( position );
vPos = uWear > 0.5 ? aRest : position; vArm = aArm; vAO = uWear > 0.5 ? aAO : 1.0;   // nasimulované oblečení: barvy podle střihu (T-póza), ne podle záhybů
{
  float lm = legM(position);
  if (lm > 0.0) {
    vec2 c = legC(position), h = vec2(position.x, position.z) - c;
    float r = length(h), R = legR(position.y);
    if (r > 1e-4) { float nr = mix(r, max(r, R), lm); transformed.x = c.x + h.x / r * nr; transformed.z = c.y + h.y / r * nr; }
  }
}
{
  float tm = torsoM(position);
  if (tm > 0.0) {
    vec2 h = vec2(position.x, position.z - 0.01), R = torsoR(position.y);
    float r = length(h);
    if (r > 1e-4) {
      vec2 d = h / r;
      float Re = 1.0 / sqrt(d.x * d.x / (R.x * R.x) + d.y * d.y / (R.y * R.y));
      float nr = mix(r, max(r, Re), tm);
      transformed.x = d.x * nr; transformed.z = 0.01 + d.y * nr;
    }
  }
}
{
  float ax = abs(position.x), y = position.y;
  float armM = aArm;
  float bodyM = 1.0 - armM;
  float inf = 0.0;
  float back = 1.0 - smoothstep(-0.06, 0.02, position.z);
  inf += bodyM * smoothstep(0.56, 0.62, y) * (1.0 - smoothstep(0.9, 0.97, y)) * 0.0; // kalhoty: tvar řeší válec kolem osy nohy
  inf += bodyM * smoothstep(0.97, 1.04, y) * (1.0 - smoothstep(1.46, 1.5, y)) * (0.012 + 0.02 * smoothstep(1.25, 1.42, y)); // dres
  // chrániče holení: tvar řeší válec kolem osy nohy
  inf += armM * (1.0 - smoothstep(0.64, 0.68, ax)) * (0.036 + 0.042 * (1.0 - smoothstep(0.2, 0.34, ax)));   // rukávy, ramenní chrániče
  inf += armM * exp(-pow((ax - 0.45) / 0.04, 2.0)) * 0.024;                                         // loketní chránič
  inf += armM * smoothstep(0.64, 0.68, ax) * 0.02;                                                   // rukavice
  inf += (1.0 - uFoot) * bodyM * smoothstep(1.4, 1.47, y) * (1.0 - smoothstep(1.52, 1.57, y)) * 0.03;   // límec ramenních chráničů kolem krku
  if (uWear > 0.5) transformed += normal * 0.045 * (uInfl - 1.0); else   // záhyby už jsou v síti, jen mohutnost hráče
  transformed += normal * inf * uInfl * (1.0 - uFoot);
}
`;
const BODY_FRAG_HEAD = `
uniform vec3 uJersey, uStripe, uTrim, uPants, uGlove, uSkin, uSock;
uniform sampler2D uNum;
uniform sampler2D uFab;
uniform sampler2D uFace;
uniform vec3 uFaceC;
uniform float uHead, uNoHand, uSS;
uniform float uRef, uStyle, uYoke, uHasMap, uKit, uHem, uWear;
varying float vAO;
varying vec3 vPos;
varying float vArm;
// pruhy (lem dresu, rukávy, štulpny): t = vzdálenost od okraje v metrech
vec3 band(vec3 base, float t) {
  vec3 c = base;
  if (uStyle < 0.5) {            // klasika: široký pruh lemovaný linkami
    if (t > 0.035 && t < 0.085) c = uStripe;
    if ((t > 0.026 && t < 0.035) || (t > 0.085 && t < 0.094)) c = uTrim;
  } else if (uStyle < 1.5) {     // dva pruhy
    if ((t > 0.03 && t < 0.052) || (t > 0.066 && t < 0.088)) c = uStripe;
    if (t > 0.052 && t < 0.066) c = uTrim;
  } else if (uStyle < 2.5) {     // široký pás s linkou uprostřed
    if (t > 0.02 && t < 0.1) c = uStripe;
    if (t > 0.055 && t < 0.065) c = uTrim;
  } else {                       // tři tenké pruhy
    if ((t > 0.03 && t < 0.045) || (t > 0.06 && t < 0.075) || (t > 0.09 && t < 0.105)) c = uStripe;
  }
  return c;
}
`;
const BODY_FN = `
vec3 bodyCol(vec3 vPos, float vArm, vec3 mapC) {
  float ax = abs(vPos.x), y = vPos.y;
  float hemY = uWear > 0.5 ? 0.8 : uKit > 0.5 ? 0.99 : 0.9;   // hokejový dres splývá přes pas kalhot
  vec3 c;
  float fab = 1.0;
  if (vArm > 0.5 && uRef > 0.5) {
    // rozhodčí: pruhované rukávy, hlavní má oranžové pásky
    c = fract(atan(y - 1.438, vPos.z) / 6.2832 * 8.0) < 0.5 ? uJersey : uStripe;
    if (ax > 0.66) c = uGlove;
    else if (ax > 0.6) c = uStripe;
    else if (uRef > 1.5 && ax > 0.27 && ax < 0.33) c = vec3(1.0, 0.35, 0.0);
  } else if (vArm > 0.5) {
    // rukáv: barva dresu, pruhy u lokte, manžeta, sedlo přes rameno
    c = uJersey;
    if (ax > (uWear > 0.5 ? 0.72 : 0.66)) c = uGlove;
    else {
      c = band(c, 0.615 - ax + 0.06);
      if (ax > 0.6) c = uStripe;
      if (uWear > 0.5) { if (uYoke > 0.5) { float yk = max(1.425 + (vPos.z > 0.0 ? 0.02 : 0.0) - ax * 0.12, 1.395 + (ax - 0.3) * 1.2); if (y > yk) c = uStripe; else if (y > yk - 0.009) c = uTrim; } }
      else if (uYoke > 0.5 && ax < 0.3 && y > 1.44) c = uStripe;
      if (uWear < 0.5 && uYoke > 0.5 && ax > 0.3 && ax < 0.308 && y > 1.44) c = uTrim;
      fab = uWear > 0.5 ? 1.0 : 0.97 + 0.03 * sin(ax * 140.0);
    }
    // číslo na horní straně ramen / rukávů (čitelné z kamery shora)
    float n0 = uWear > 0.5 ? 0.26 : 0.19;
    if (ax > n0 && ax < n0 + 0.16 && y > 1.445) {
      vec2 st = vec2((ax - n0) / 0.16, 0.5 - sign(vPos.x) * vPos.z / 0.17);
      vec4 t = texture2D(uNum, vec2(st.x * 0.5, 0.11 + clamp(st.y, 0.0, 1.0) * 0.6));
      c = mix(c, t.rgb, t.a * step(0.0, st.y) * step(st.y, 1.0));
    }
  } else if (y > 1.535 && ax < 0.15) {
    c = uHasMap > 0.5 && uFaceC.z < 0.5 ? mapC : uSkin;   // s tváří z atlasu má celá hlava její barvu kůže
    // obličej z atlasu gfx/faces.jpg (10×8, viz faceOf) promítnutý zepředu na hlavu; uFaceC = sloupec, řádek, zapnuto
    if (uFaceC.z > 0.5 && vPos.z > 0.0) {
      // buňka atlasu: oči tváře (0,405 a 0,595 šířky, 0,41 shora) padnou na oči modelu (x ±0,033, y 1,699); 1 buňka = 0,345 jednotky modelu
      vec2 fu = vec2(0.5 + vPos.x / 0.345, 0.41 - (y - 1.699) / 0.345);
      if (abs(fu.x - 0.5) < 0.3 && fu.y > 0.05 && fu.y < 0.8) {
        vec3 fc = texture2D(uFace, vec2((uFaceC.x + fu.x) / 10.0, 1.0 - (uFaceC.y + fu.y) / 8.0)).rgb;
        float fe = smoothstep(0.3, 0.24, abs(fu.x - 0.5)) * smoothstep(0.05, 0.11, fu.y) * smoothstep(0.8, 0.75, fu.y);   // měkký okraj do barvy kůže
        if (distance(fc, vec3(0.827, 0.851, 0.894)) > 0.09) c = mix(c, fc, smoothstep(0.02, 0.075, vPos.z) * fe);
      }
    }
  }
  else if (y > 1.5 && ax < 0.08) c = uHead > 0.5 ? uSkin : vec3(0.06);     // chránič krku; s 3D hlavou holý krk, ať hlava nesedí na černém pruhu
  else if (y > hemY && uRef > 0.5) {
    c = fract(atan(vPos.x, vPos.z) / 6.2832 * 14.0) < 0.5 ? uJersey : uStripe;
    if (y > 1.44) c = uStripe;
  } else if (y > hemY) {
    // dres: lem s pruhy, sedlo s lemovkou, límec do V se šněrováním, znak, záda se jménem a číslem
    c = band(uJersey, y - hemY);
    if (uHem > 0.5 && y < hemY + 0.022) c = uTrim;                                 // spodní lem v barvě lemovky
    if (uYoke > 0.5) {
      float yk = 1.425 + (vPos.z > 0.0 ? 0.02 : 0.0) - ax * 0.12;
      if (y > yk) c = uStripe; else if (y > yk - 0.009) c = uTrim;
    } else if (y > 1.485) c = uStripe;
    if (y > 1.47 && ax < 0.11) c = uTrim;                                   // límec
    if (vPos.z > 0.02 && y > 1.42 && ax < (y - 1.42) * 0.5 + 0.004) {      // výstřih do V
      c = uTrim;
      if (ax < (y - 1.42) * 0.5 - 0.008) c = uStripe * 0.6;
      if (ax < 0.004 && fract(y * 60.0) < 0.5) c = uTrim;                   // šněrování
    }
    if (vPos.z < -0.03 && ax < 0.15 && y > 1.1 && y < 1.44) {
      vec4 t = texture2D(uNum, vec2((0.15 - vPos.x) / 0.6, (y - 1.1) / 0.34));
      c = mix(c, t.rgb, t.a);
    } else if (vPos.z > 0.03 && ax < 0.1 && y > 1.2 && y < 1.4) {
      vec4 t = texture2D(uNum, vec2(0.5 + (vPos.x + 0.1) / 0.4, (y - 1.2) / 0.2));
      c = mix(c, t.rgb, t.a);
    }
    // látka: jemné záhyby
    if (uWear < 0.5) fab = 0.95 + 0.05 * sin(y * 95.0 + sin(vPos.x * 30.0) * 2.0);
  } else if (y > 0.585) {
    // kalhoty: pas, boční pruh s linkami
    c = uPants;
    if (y > 0.955) c = uPants * 0.55;
    if (y < 0.66 && y > 0.625) c = uStripe;                                  // lem nohavic
    if ((y < 0.672 && y > 0.66) || (y < 0.625 && y > 0.613)) c = uTrim;
    fab = 0.93 + 0.07 * smoothstep(0.62, 0.7, y) * (1.0 - smoothstep(0.88, 0.95, y)) * sin(y * 70.0);
  } else if (y > 0.115) {
    // štulpny: stejné pruhy jako dres
    c = band(uSock, y - 0.29);
  } else c = vec3(0.03);
  if (uKit > 1.5 && uRef < 0.5) {
    // vodní pólo: plavky, jinak holá kůže
    if (vArm > 0.5 || y > 0.99 || y <= 0.6) { c = uSkin; fab = 1.0; } else c = uPants;
  } else if (uKit > 0.5 && uRef < 0.5) {
    // fotbalový dres: krátký rukáv, trenýrky nad kolena, podkolenky
    if (vArm > 0.5) { if (ax > 0.66) c = uGlove; else if (ax > 0.42) c = uSkin; }
    else if (y > 1.5 && y <= 1.535 && ax < 0.08) c = uSkin;
    else if (y <= 0.72 && y > 0.5) { c = uSkin; fab = 1.0; }
    else if (y <= 0.5 && y > 0.115) c = uSock;
  }
  // struktura látky (gfx/fabric.jpg): síťovina dresu promítnutá zepředu a z boku; kůže ji nemá
  if (distance(c, uSkin) > 0.02) fab *= 0.72 + 0.56 * mix(texture2D(uFab, vPos.xy * 0.9).r, texture2D(uFab, vPos.zy * 0.9).r, smoothstep(0.12, 0.2, abs(vPos.z)));
  // zastínění v podpaží, pod lemem a mezi nohama (bez něj vypadá výstroj jako z plastu)
  if (uWear < 0.5 && uKit < 0.5 && vArm < 0.5) {
    fab *= 1.0 - 0.3 * smoothstep(0.12, 0.17, ax) * smoothstep(1.12, 1.3, y) * (1.0 - smoothstep(1.36, 1.44, y));
    fab *= 1.0 - 0.35 * smoothstep(hemY - 0.07, hemY - 0.005, y) * step(y, hemY);
    fab *= 1.0 - 0.3 * (1.0 - smoothstep(0.0, 0.05, ax)) * step(y, 0.88);
  }
  return c * fab;
}
// záhyby látky (výška v metrech): dres se řasí u pasu a pod sedlem, rukáv u lokte a manžety, štulpny jemně
float foldH(vec3 P, float arm) {
  if (uKit > 0.5 || uRef > 0.5 || uWear > 0.5) return 0.0;
  float ax = abs(P.x), y = P.y, am = smoothstep(0.75, 1.0, arm), bm = 1.0 - smoothstep(0.0, 0.25, arm);   // na švu rukávu záhyby plynule mizí
  float a = atan(P.y - 1.438, P.z + 0.05);
  float hs = sin(ax * 74.0 + 1.6 * sin(a * 2.0 + ax * 9.0) + 1.2 * sin(a * 3.0)) * (0.3 + 0.8 * exp(-pow((ax - 0.42) / 0.09, 2.0)) + 0.5 * smoothstep(0.54, 0.62, ax)) * (1.0 - smoothstep(0.63, 0.66, ax)) * smoothstep(0.2, 0.3, ax);
  float w = (0.4 + 0.7 * (1.0 - smoothstep(1.02, 1.24, y)) + 0.35 * smoothstep(0.1, 0.17, ax)) * smoothstep(0.99, 1.01, y) * (1.0 - smoothstep(1.36, 1.46, y));
  float ht = (sin(y * 46.0 + 2.6 * sin(P.x * 11.0 + 1.0) + 1.8 * sin(P.z * 15.0)) + 0.6 * sin((y * 0.6 + P.x) * 38.0 + 2.0 * sin(y * 13.0))) * 0.7 * w;
  float hp = 0.5 * sin(y * 34.0 + 2.0 * sin(ax * 14.0 + P.z * 9.0)) * smoothstep(0.6, 0.66, y) * (1.0 - smoothstep(0.9, 0.97, y));
  float hk = 0.35 * sin(y * 60.0 + 1.5 * sin(P.x * 25.0)) * smoothstep(0.12, 0.2, y) * (1.0 - smoothstep(0.42, 0.5, y));
  return (hs * am + (ht + hp + hk) * bm) * 0.0105;
}

`;
const BODY_FRAG = `
{
  float ax = abs(vPos.x);
  if (uNoHand > 0.5 && vArm > 0.5 && ax > 0.735) discard;   // ruku nahrazuje rukavice z models/kit.glb
  if (uHead > 0.5 && vArm <= 0.5 && vPos.y > 1.535 && ax < 0.15) discard;   // hlavu nahrazuje model z models/heads.glb
  // hrany pruhů, čísel a sedla: čtyři vzorky v pixelu, jinak jsou zubaté a při pohybu blikají
  vec3 dx = dFdx(vPos), dy = dFdy(vPos), mc = diffuseColor.rgb; float ax1 = dFdx(vArm), ay1 = dFdy(vArm);
  diffuseColor.rgb = uSS < 0.5 ? bodyCol(vPos, vArm, mc) : 0.25 * (
    bodyCol(vPos + dx * 0.125 + dy * 0.375, vArm + ax1 * 0.125 + ay1 * 0.375, mc) + bodyCol(vPos + dx * 0.375 - dy * 0.125, vArm + ax1 * 0.375 - ay1 * 0.125, mc) +
    bodyCol(vPos - dx * 0.125 - dy * 0.375, vArm - ax1 * 0.125 - ay1 * 0.375, mc) + bodyCol(vPos - dx * 0.375 + dy * 0.125, vArm - ax1 * 0.375 + ay1 * 0.125, mc));
  if (uWear > 0.5) diffuseColor.rgb *= (0.3 + 0.7 * smoothstep(0.1, 0.85, vAO)) * (gl_FrontFacing ? 1.0 : 0.35);   // stín v záhybech, pod lemem a uvnitř rukávu
}
`;
const BODY_NORM = `
if (uSS > 0.5) {
  // sklon plochy ze záhybů; zdálky (záhyb menší než pár pixelů) se vytratí, ať nešumí
  float far = 1.0 - smoothstep(0.012, 0.035, length(fwidth(vPos)));
  if (far > 0.0) {
    float h0 = foldH(vPos, vArm) * 3.28 * far;
    vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition), r1 = cross(sy, normal), r2 = cross(normal, sx);
    float det = dot(sx, r1); vec3 gr = sign(det) * (dFdx(h0) * r1 + dFdy(h0) * r2);
    normal = normalize(abs(det) * normal - gr);
  }
}
`;

// sdílená textura látky; dokud se nenačte, je jednobarevně šedá (vzhled se nemění)
let _fabTex = null;
function fabricTex() {
  if (_fabTex) return _fabTex;
  const c = document.createElement('canvas'); c.width = c.height = 2; const g = c.getContext('2d'); g.fillStyle = 'rgb(128,128,128)'; g.fillRect(0, 0, 2, 2);
  _fabTex = new THREE.Texture(c); _fabTex.wrapS = _fabTex.wrapT = THREE.RepeatWrapping; _fabTex.needsUpdate = true;
  const im = new Image(); im.onload = () => { _fabTex.dispose(); _fabTex.image = im; _fabTex.needsUpdate = true; }; im.src = 'gfx/fabric.jpg';   // dispose: jiná velikost než zástupná textura
  return _fabTex;
}
let _faceTex = null;
function faceTex() { if (!_faceTex) { _faceTex = new THREE.TextureLoader().load('gfx/faces.jpg'); _faceTex.colorSpace = THREE.SRGBColorSpace; } return _faceTex; }
function bodyMaterial(T, p) {
  const [c, g] = mkCanvas(1024, 640);
  if (p.isRef) return bodyMaterialFinish(T, p, c, true);
  const trim = T.trim || '#ffffff';
  const outer = lightness(T.stripe) > 0.85 && lightness(T.jersey) > 0.7 ? T.def.c1 : T.stripe;
  // levá polovina: záda (jméno + číslo s dvojitým obrysem)
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
  g.font = 'bold 78px "DejaVu Sans", Arial, sans-serif';
  const nm = p.name.toUpperCase(); const nw = g.measureText(nm).width;
  g.save(); g.translate(256, 72); g.scale(Math.min(1, 440 / nw), 1);
  g.lineWidth = 8; g.strokeStyle = outer; g.strokeText(nm, 0, 0); g.fillStyle = T.numCol; g.fillText(nm, 0, 0); g.restore();
  g.font = 'bold 400px "DejaVu Sans", Arial, sans-serif';
  const num = String(p.num), w = g.measureText(num).width;
  g.save(); g.translate(256, 384); g.scale(Math.min(1, 470 / w), 1);
  g.lineWidth = 46; g.strokeStyle = outer; g.strokeText(num, 0, 0);
  g.lineWidth = 22; g.strokeStyle = trim === T.numCol ? T.def.c3 : trim; g.strokeText(num, 0, 0);
  g.fillStyle = T.numCol; g.fillText(num, 0, 0); g.restore();
  // pravá polovina: znak týmu na hrudi (textura je v poměru 1 : 1.25, proto protažení)
  g.save(); g.translate(768, 320); g.scale(1, 1.25);
  drawEmblem(g, T.def, 440);
  g.restore();
  return bodyMaterialFinish(T, p, c, false);
}
function bodyMaterialFinish(T, p, c, ref) {
  const tex = canvasTex(c, true, 4);
  const trim = T.trim || '#ffffff';
  const col = (h) => new THREE.Color(h);
  const fh = faceOf(p), hd = !ref && SPORT === 'hockey' && G3.pheads ? G3.pheads[fh % G3.pheads.length] : null;   // tvář z atlasu, nebo celá hlava z modelu
  const idx = TEAMS.indexOf(T.def), kit = SPORT === 'hockey' && T.def ? KITS[T.def.abbr] : null;
  const m = new THREE.MeshStandardMaterial({ roughness: 0.72, metalness: 0 });
  m.userData.uniforms = {
    uInfl: { value: (p.isGoalie && SPORT === 'hockey' ? 1.55 : 1) * (p.kg && p.cm && !ref ? clamp(1 + ((p.kg / 88) / (p.cm / 184) - 1) * 2.4, 0.55, 1.7) : 1) },   // mohutnost podle váhy vůči výšce
    uFoot: { value: SPORT !== 'hockey' || ref ? 1 : 0 }, uKit: { value: SPORT === 'football' ? 1 : SPORT === 'polo' ? 2 : 0 },
    uJersey: { value: col(T.jersey) }, uStripe: { value: col(T.stripe) }, uTrim: { value: col(trim) },
    uPants: { value: col(T.pants) }, uGlove: { value: col(ref ? '#d6a184' : SPORT === 'polo' || SPORT === 'curling' ? '#d6a184' : p.isGoalie ? '#f2f2f2' : SPORT === 'football' ? '#d6a184' : (T.helmet === T.jersey ? T.pants : T.helmet)) },
    uSS: { value: G3.quality === 'low' ? 0 : 1 }, uSkin: { value: ref ? col('#d6a184') : hd ? col(hd.skin) : col(FACE_SKIN[fh]) }, uHead: { value: hd ? 1 : 0 }, uNoHand: { value: !ref && !p.isGoalie && SPORT === 'hockey' && (G3.grip || G3.hgeo.kit_gloveL) ? 1 : 0 }, uSock: { value: col(ref ? '#111111' : T.jersey) }, uNum: { value: tex }, uFab: { value: fabricTex() }, uFace: { value: faceTex() }, uFaceC: { value: new THREE.Vector3(fh % 10, Math.floor(fh / 10), ref ? 0 : 1) },
    uWear: { value: hd && G3.cloth ? 1 : 0 },   // nasimulované oblečení (tools/wear.py)
    uRef: { value: ref ? (p.kind === 'R' ? 2 : 1) : 0 },
    uHasMap: { value: 0 },
    uStyle: { value: ref ? 0 : kit ? kit.style : (idx < 0 ? 0 : idx % 4) }, uYoke: { value: ref ? 0 : kit ? kit.yoke : (idx < 0 ? 1 : (idx * 7 % 3 ? 1 : 0)) }, uHem: { value: !ref && kit && kit.hem ? 1 : 0 },
  };
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, m.userData.uniforms);
    sh.vertexShader = BODY_VERT_HEAD + LEG_FN + sh.vertexShader.replace('#include <beginnormal_vertex>', BODY_NORMAL).replace('#include <begin_vertex>', BODY_VERT);
    sh.fragmentShader = BODY_FRAG_HEAD + BODY_FN + sh.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\n' + BODY_FRAG).replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + BODY_NORM);
  };
  m.customProgramCacheKey = () => 'hokej-body13';
  m.userData.tex = tex;
  m.userData.head = hd; if (m.userData.uniforms.uWear.value) m.side = THREE.DoubleSide;
  return m;
}

// helma s číslem vzadu a po stranách
function helmetMaterial(T, p) {
  const [c, g] = mkCanvas(512, 128);
  g.fillStyle = T.helmet; g.fillRect(0, 0, 512, 128);
  // větrací otvory na temeni a hrana skořepiny
  g.fillStyle = 'rgba(0,0,0,0.55)';
  for (const [u, w] of [[128, 14], [104, 10], [152, 10], [384, 16], [356, 10], [412, 10]]) g.fillRect(u - w / 2, 34, w, 22);
  g.fillStyle = 'rgba(0,0,0,0.35)'; g.fillRect(0, 120, 512, 8);
  if (!p.isRef) {
    const nc = lightness(T.helmet) > 0.55 ? '#111111' : '#ffffff';
    g.fillStyle = nc; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = 'bold 54px "DejaVu Sans", Arial, sans-serif';
    g.fillText(String(p.num), 384, 88);
    // znak na bocích helmy
    for (const x of [0, 256, 512]) { g.save(); g.translate(x, 74); g.scale(1.25, 1); drawEmblem(g, T.def, 56); g.restore(); }
  }
  const m = new THREE.MeshPhysicalMaterial({ map: canvasTex(c, true, 4), roughness: 0.35, clearcoat: 1, clearcoatRoughness: 0.08 });
  return m;
}

// ---------- model hráče ----------
// kosti postavy (Quaternius/UE) → jména, se kterými pracuje animační kód (Mixamo)
const BONE_ALIAS = { pelvis: 'Hips', spine_01: 'Spine', spine_02: 'Spine1', spine_03: 'Spine2', neck_01: 'Neck', Head: 'Head' };
for (const [s, S] of [['l', 'Left'], ['r', 'Right']]) Object.assign(BONE_ALIAS, {
  ['clavicle_' + s]: S + 'Shoulder', ['upperarm_' + s]: S + 'Arm', ['lowerarm_' + s]: S + 'ForeArm', ['hand_' + s]: S + 'Hand',
  ['middle_01_' + s]: S + 'HandMiddle1', ['thigh_' + s]: S + 'UpLeg', ['calf_' + s]: S + 'Leg', ['foot_' + s]: S + 'Foot', ['ball_' + s]: S + 'ToeBase' });
// polohy kloubů původní figuríny (výstroj je laděná vůči nim, na nové postavě se posune s klouby)
const XB = { Head: [0, 1.596, -0.01], LeftFoot: [0.082, 0.084, -0.022], LeftHand: [0.713, 1.438, -0.05], LeftLeg: [0.082, 0.529, 0.008], LeftUpLeg: [0.082, 0.972, 0.005] };
// jednorázová příprava sdílené postavy: dekvantizace geometrie (shader barví podle polohy v metrech)
function prepBase(scene) {
  if (scene.userData.prepped) return; scene.userData.prepped = true;
  scene.updateMatrixWorld(true);
  scene.traverse((o) => {
    if (!o.isSkinnedMesh) return;
    const g = o.geometry;
    for (const k of ['position', 'normal']) {
      const a = g.attributes[k]; if (!a || a.array instanceof Float32Array && !a.normalized) continue;
      const f = new Float32Array(a.count * 3);
      for (let i = 0; i < a.count; i++) { f[i * 3] = a.getX(i); f[i * 3 + 1] = a.getY(i); f[i * 3 + 2] = a.getZ(i); }
      g.setAttribute(k, new THREE.BufferAttribute(f, 3));
    }
    g.applyMatrix4(o.matrix); o.position.set(0, 0, 0); o.quaternion.identity(); o.scale.set(1, 1, 1);
    o.updateMatrixWorld(true);
    // u kvantizovaných skinovaných sítí je převod na metry schovaný v inverzních maticích kostí:
    // D = kost(svět) × inverze → přenést do geometrie a z inverzí odebrat
    const sk = o.skeleton;
    sk.bones.forEach((b) => b.updateMatrixWorld(true));
    const D = new THREE.Matrix4().multiplyMatrices(o.matrixWorld.clone().invert(), new THREE.Matrix4().multiplyMatrices(sk.bones[0].matrixWorld, sk.boneInverses[0]));
    const isId = D.elements.every((v, i) => Math.abs(v - (i % 5 === 0 ? 1 : 0)) < 1e-5);
    if (!isId) {
      g.applyMatrix4(D);
      const Di = D.clone().invert();
      sk.boneInverses.forEach((m) => m.multiply(Di));
    }
    // podíl vah kostí paže → rukáv (barvení nezávislé na tvaru postavy)
    const si = g.attributes.skinIndex, sw = g.attributes.skinWeight, armB = new Set();
    o.skeleton.bones.forEach((b, i) => { if (/upperarm|lowerarm|hand|thumb|index|middle|ring|pinky|Arm|Hand/.test(b.name) && !/clavicle|Shoulder/.test(b.name)) armB.add(i); });
    const arm = new Float32Array(g.attributes.position.count);
    if (si && sw) for (let i = 0; i < arm.length; i++) {
      let a = 0; for (let k = 0; k < 4; k++) if (armB.has(si.getComponent(i, k))) a += sw.getComponent(i, k);
      arm[i] = a;
    }
    g.setAttribute('aArm', new THREE.BufferAttribute(arm, 1));
    o.updateMatrixWorld(true); o.bind(o.skeleton, o.matrixWorld);
    g.computeBoundingSphere();
  });
}

// rukavice: střed sevřené dlaně v geometrii [x, y], natočení manžety k předloktí a poloha úchopu vůči zápěstí v základní póze (metry; prsty +x, dlaň −y)
const GLOVE_G = [-0.045, 0.028], GLOVE_A = Math.PI * 0.74, GRIP = [0.105, -0.035, 0.0];
class HModel {
  constructor(G, p) {
    this.G = G; this.goalie = p.isGoalie; this.turn = 0; this.phase = Math.random() * 6.28;
    const T = p.team, tm = G.teamMats(T);
    this.isRef = !!p.isRef;
    this.helmetMat = helmetMaterial(T, p);
    this.root = new THREE.Group();
    prepBase(G.base.scene);
    const sc = SkeletonUtils.clone(G.base.scene);
    this.root.add(sc);
    this.mat = bodyMaterial(T, p);
    const B = this.b = {}, U = this.ue = {}, bodyMesh = [];
    sc.traverse((o) => {
      if (o.isBone) { U[o.name] = o; B[BONE_ALIAS[o.name] || o.name.replace('mixamorig', '')] = o; }
      if (o.isSkinnedMesh) {
        o.frustumCulled = false;
        // oči a obočí si nechají vlastní materiál, tělo dostane dres a výstroj
        if (/eye/i.test(o.name)) { o.castShadow = false; if (this.mat.userData.uniforms.uFaceC.value.z > 0.5 || this.mat.userData.head) o.visible = false; return; }   // s tváří z atlasu se oči modelu schovají
        if (o.material && o.material.map && !this.mat.map) { this.mat.map = o.material.map; this.mat.userData.uniforms.uHasMap.value = 1; }
        o.material = this.mat; o.castShadow = true; bodyMesh.push(o); if (this.mat.userData.uniforms.uWear.value) o.geometry = G.cloth;   // dres, kalhoty a štulpny se záhyby na stejné kostře
      }
    });
    // hlava z modelu (models/heads.glb): drží se kosti hlavy stejně jako původní hlava (bind matice), kterou shader zahodí
    const hd = this.mat.userData.head, hsk = hd && bodyMesh[0] && bodyMesh[0].skeleton, hi = hsk ? hsk.bones.indexOf(B.Head) : -1;
    if (hi >= 0) { const hm = new THREE.Mesh(hd.geo, hd.mat); hm.matrixAutoUpdate = false; hm.matrix.multiplyMatrices(hsk.boneInverses[hi], bodyMesh[0].bindMatrix); hm.frustumCulled = false; B.Head.add(hm); }
    this.root.updateMatrixWorld(true);
    this.bones = Object.values(U).length ? Object.values(U) : Object.values(B);
    if (SPORT === 'hockey' && B.Head && B.Neck) { B.Head.scale.setScalar(1.04); B.Neck.position.multiplyScalar(0.88); }   // helma sedí níž mezi ramenními chrániči (kratší krk, o něco větší hlava)
    this.bind = this.bones.map((b) => [b.quaternion.clone(), b.position.clone()]);
    this.hq = { 1: B.LeftHand.getWorldQuaternion(new THREE.Quaternion()), '-1': B.RightHand.getWorldQuaternion(new THREE.Quaternion()) };   // základní natočení rukou (pro úchop hole)
    this.hb = { 1: B.LeftHand.quaternion.clone(), '-1': B.RightHand.quaternion.clone() };
    this.fq = [B.LeftFoot.getWorldQuaternion(new THREE.Quaternion()), B.RightFoot.getWorldQuaternion(new THREE.Quaternion())];   // a chodidel (nůž naplocho)
    // výstroj (v metrech, v bind póze) připnutá ke kostem
    const bname = new Map(Object.entries(B).map(([k, v]) => [v, k]));
    const add = (bone, geo, mat, x, y, z, shadow = true) => {
      // posun o rozdíl polohy kloubu oproti původní figuríně
      const k = bname.get(bone), right = /^Right/.test(k), ref = XB[right ? k.replace('Right', 'Left') : k];
      if (ref) { const w = wpos(bone); x += w.x - (right ? -ref[0] : ref[0]); y += w.y - ref[1]; z += w.z - ref[2]; }
      const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = shadow;
      this.root.add(m); m.updateMatrixWorld(true); bone.attach(m); return m;
    };
    const blk = G.mat.boot, steel = G.mat.steel, white = G.mat.whitePlastic;
    const foot = this.foot = SPORT !== 'hockey';   // ostatní sporty: žádné brusle s noži, helma, rukavice (hůl jen jako koště v curlingu)
    this.kit = SPORT;
    for (const s of [1, -1]) {
      const F = s > 0 ? B.LeftFoot : B.RightFoot, x = s * 0.082;
      if (G.hgeo.skBoot && !foot) {   // brusle z modelu: bota s texturou (šněrování), plastový držák, ocelový nůž
        add(F, G.hgeo.skBoot, G.hgeo.skBootMat, x, 0, 0.045); add(F, G.hgeo.skHolder, white, x, 0, 0.045); add(F, G.hgeo.skRunner, steel, x, 0, 0.045, false);
        continue;
      }
      add(F, G.hgeo.boot, blk, x, 0.06, 0.04);
      add(F, G.hgeo.toeCap, blk, x, 0.035, 0.15);
      if (foot) continue;
      add(F, G.hgeo.tendon, blk, x, 0.12, -0.07);
      add(F, G.hgeo.holder, white, x, -0.005, 0.045);
      add(F, G.hgeo.runner, steel, x, -0.032, 0.045, false);
    }
    if (foot) {
      // vlasy: přiléhavá čepička v přirozené barvě (podle jména, ať je hráč pořád stejný)
      let hh = 5; for (const ch of String(p.name) + p.num) hh = (hh * 31 + ch.charCodeAt(0)) >>> 0;
      const hair = add(B.Head, G.hgeo.helmet, new THREE.MeshStandardMaterial({ color: SPORT === 'polo' ? new THREE.Color(p.isGoalie ? '#d0101a' : T.jersey) : [0x2a1d14, 0x4a3320, 0x7a5a32, 0xc9a45a, 0x1a1a1c, 0x8a4a22][hh % 6], roughness: SPORT === 'polo' ? 0.5 : 0.95 }), 0, 1.675, -0.012);   // vlasy / čepička
      hair.scale.multiplyScalar(0.9);
    } else if (p.isRef) {
      add(B.Head, G.hgeo.helmet, this.helmetMat, 0, 1.69, -0.006);
    } else if (!p.isGoalie) {
      if (G.hgeo.kit_helmet) {   // helma z Meshy v barvě týmu s plexi
        add(B.Head, G.hgeo.kit_helmet, G.kitMat('helmet', tm.helmet.color), 0, 1.69, -0.006);
        add(B.Head, G.hgeo.kit_helmetVisor, G.mat.visor, 0, 1.69, -0.006, false);
        if (G.hgeo.kit_helmetLiner) add(B.Head, G.hgeo.kit_helmetLiner, G.kitCage, 0, 1.69, -0.006, false);   // tmavá vložka pod skořepinou
      } else {
        add(B.Head, G.hgeo.helmet, this.helmetMat, 0, 1.69, -0.006);
        add(B.Head, G.hgeo.visor, G.mat.visor, 0, 1.685, -0.006, false);
        for (const s of [1, -1]) add(B.Head, G.hgeo.earGuard, tm.helmet, s * 0.112, 1.63, 0.0);
      }
      for (const s of [1, -1]) {
        const H = s > 0 ? B.LeftHand : B.RightHand;
        if (G.grip) {   // rukavice sevřená kolem násady: v základní póze leží osa násady podél z v bodě GRIP
          const w = wpos(H), m = new THREE.Mesh(G.grip[s > 0 ? 0 : 1], [G.kitMat('grip', tm.glove.color), G.gripPalm]); m.position.copy(w).add(_hv1.set(s * GRIP[0], GRIP[1], GRIP[2])); m.castShadow = true;
          this.root.add(m); m.updateMatrixWorld(true); H.attach(m); continue;
        }
        if (G.hgeo.kit_gloveL) {   // rukavice z Meshy (manžeta je její součástí), tmavá dlaň zvlášť
          // geometrie má manžetu šikmo k +x a prsty k −x: natočí se manžetou k předloktí a prsty dolů od dlaně; střed úchopu = GRIP
          for (const [gm, mt] of [[s > 0 ? G.hgeo.kit_gloveL : G.hgeo.kit_gloveR, G.kitMat('glove', tm.glove.color)], [s > 0 ? G.hgeo.kit_gloveLPalm : G.hgeo.kit_gloveRPalm, G.kitCage]]) {   // drobné díly bez stínu (výkon)
            const m = add(H, gm, mt, 0, 0, 0, false), hw = wpos(H); H.remove(m); this.root.add(m);
            m.quaternion.setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI).premultiply(_hq1.setFromAxisAngle(new THREE.Vector3(0, 0, 1), s * GLOVE_A));
            m.scale.setScalar(1); m.position.set(s * GLOVE_G[0], GLOVE_G[1], 0).applyQuaternion(m.quaternion).negate().add(hw).add(_hv1.set(s * GRIP[0], GRIP[1], GRIP[2])); m.updateMatrixWorld(true); H.attach(m);
          }
          continue;
        }
        add(H, G.hgeo.glove, tm.glove, s * 0.8, 1.438, -0.045);
        add(H, G.hgeo.cuff, tm.glove, s * 0.695, 1.438, -0.05);
      }
    } else {
      if (G.hgeo.kit_mask) { add(B.Head, G.hgeo.kit_mask, G.kitMat('mask', tm.mask.color), 0, 1.685, 0.0); add(B.Head, G.hgeo.kit_maskCage, G.kitCage, 0, 1.685, 0.0, false); }   // maska z Meshy s mřížkou
      else { add(B.Head, G.hgeo.mask, tm.mask, 0, 1.685, 0.0); add(B.Head, G.hgeo.cage, G.mat.cage, 0, 1.655, 0.02, false); }
      for (const s of [1, -1]) {
        const Lg = s > 0 ? B.LeftLeg : B.RightLeg, UL = s > 0 ? B.LeftUpLeg : B.RightUpLeg;
        if (G.hgeo.kit_gpad) { add(Lg, G.hgeo.kit_gpad, tm.pad, s * 0.085, 0.33, 0.08); continue; }   // beton z Meshy (sahá nad koleno)
        add(Lg, G.hgeo.pad, tm.pad, s * 0.085, 0.33, 0.08);
        add(UL, G.hgeo.thighPad, tm.pad, s * 0.09, 0.66, 0.08);
      }
      if (G.hgeo.kit_chest) add(B.Spine2, G.hgeo.kit_chest, G.kitMat('chest', T.jersey), 0, 0, 0);   // hrudní chránič pod dresem: jen objem v barvě dresu
      if (G.hgeo.kit_catcher) add(B.LeftHand, G.hgeo.kit_catcher, G.hgeo.kitM_catcher, 0.83, 1.43, 0.02);   // lapačka z Meshy (s manžetou)
      else { add(B.LeftHand, G.hgeo.catcher, G.mat.goalieGear, 0.79, 1.43, 0.02); add(B.LeftHand, G.hgeo.catcherCuff, tm.pad, 0.69, 1.438, -0.04); }
      add(B.RightHand, G.hgeo.kit_gblocker || G.hgeo.blocker, tm.pad, -0.78, 1.44, -0.12);   // vyrážečka z Meshy, jinak deska
      add(B.RightHand, G.hgeo.cuff, G.mat.goalieGear, -0.695, 1.438, -0.05);
    }
    // výška hráče (mírně): vyšší hráč je větší model
    this.fsc = SPORT === 'football' ? 0.62 : 1;   // fotbal: menší postavy, ať hřiště působí větší
    this.hScale = p.cm && !p.isRef ? p.cm / 184 : 1;
    this.root.scale.setScalar(this.fsc * FT * this.hScale);   // přirozený poměr výšek hráčů, bez umělého zvětšování rozdílů
    this.root.updateMatrixWorld(true);
    const len = (a, b) => wpos(a).distanceTo(wpos(b));
    this.L = {
      thigh: len(B.LeftUpLeg, B.LeftLeg), shin: len(B.LeftLeg, B.LeftFoot),
      upper: len(B.LeftArm, B.LeftForeArm), fore: len(B.LeftForeArm, B.LeftHand),
      toe: wpos(B.LeftToeBase).sub(wpos(B.LeftFoot)),
    };
    // hokejka (umístěná ve světě)
    this.stick = new THREE.Group();
    const sm = (geo, mat) => { const m = new THREE.Mesh(geo, mat); m.castShadow = true; this.stick.add(m); return m; };
    this.shaft = sm(G.geo.shaft, G.mat.shaft);
    if (p.isGoalie) { this.paddle = sm(G.geo.paddle, G.mat.paddle); this.blade = sm(G.geo.gBlade, G.mat.gblade); }
    // hokejka z Meshy (jeden kus): násada se natáhne mezi patu a ruku, čepel má skutečnou velikost; bez modelu zůstává skládaná
    const sk = SPORT === 'hockey' && !p.isRef && G.hgeo[p.isGoalie ? 'kit_gstick' : 'kit_pstick'];
    if (sk) {
      const L = G.hgeo[p.isGoalie ? 'kit_gstickL' : 'kit_pstickL'];
      G.stickMats = G.stickMats || [new THREE.MeshStandardMaterial({ color: 0x141518, roughness: 0.45, metalness: 0.15 }), new THREE.MeshStandardMaterial({ color: 0xeef0f2, roughness: 0.8 })];
      this.full = new THREE.Group(); this.full.matrixAutoUpdate = false; this.stick.add(this.full);
      for (const [g, m] of [[sk, G.stickMats[0]], [L, G.stickMats[1]]]) if (g) { const o = new THREE.Mesh(g, m); o.castShadow = true; this.full.add(o); }
    }
    else { const cu = SPORT === 'curling'; this.blade = sm(cu ? G.geo.broom : G.geo.blade, cu ? G.mat.broom : G.mat.blade); this.tape = sm(G.hgeo.tape, G.mat.tape); this.tape.visible = false; }   // omotávka je teď v textuře čepele
    G.scene.add(this.root, this.stick);
    // kontaktní stín: měkká tmavá skvrna na ledě pod bruslemi (hráč „stojí“ na ledě, nevznáší se)
    if (!G.blobMat) { const [c, g] = mkCanvas(64, 64), gr = g.createRadialGradient(32, 32, 2, 32, 32, 31); gr.addColorStop(0, 'rgba(0,0,0,0.7)'); gr.addColorStop(0.55, 'rgba(0,0,0,0.34)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
      G.blobMat = new THREE.MeshBasicMaterial({ map: canvasTex(c, false), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }); G.blobGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2); }
    this.blob = new THREE.Mesh(G.blobGeo, G.blobMat); this.blob.renderOrder = 2; G.scene.add(this.blob);
    this.lazyBones();
  }
  // skrytý hráč nepočítá matice kostí (na soupisce je jich přes 30 a každý má 65 kostí)
  setVisible(v) { if (v !== this.shown) { this.shown = v; if (v) delete this.root.updateMatrixWorld; else this.root.updateMatrixWorld = () => {}; } if (this.blob) this.blob.visible = v && this.kit !== 'polo'; this.root.visible = v; this.stick.visible = v && !this.isRef && (!this.foot || this.kit === 'curling'); }
  dispose() {
    this.helmetMat.map.dispose(); this.helmetMat.dispose();
    this.G.scene.remove(this.root, this.stick, this.blob);
    this.root.traverse((o) => { if (o.isSkinnedMesh && o.skeleton) o.skeleton.dispose(); });
    this.mat.userData.tex.dispose(); this.mat.dispose();
  }
  // vrstva motion capture: vzorek klipu na horní polovinu těla (váha w)
  applyClip(name, frac, w) {
    const C = this.G.clips && this.G.clips[name]; if (!C || w <= 0) return false;
    const tt = clamp(frac, 0, 1) * C.duration;
    for (const tr of C.tracks) {
      const b = this.ue[tr.bone]; if (!b || !UPPER.has(tr.bone)) continue;
      _hq3.fromArray(tr.interp.evaluate(tt)); b.quaternion.slerp(_hq3, w);
    }
    this.root.updateMatrixWorld(true);
    return true;
  }
  // co právě hraje: střela (golfový švih z mocapu), oslava gólu (plácnutí)
  clipState(p) {
    if (this.isRef || this.goalie || !this.G.clips || p.downT > 0) return null;
    // strkanice: horní polovina těla z nahrávky přetahování dvou lidí (každý hráč v jiné fázi), hůl opřená o led
    if (p.scrum && this.G.clips.wrestle) { const C = this.G.clips.wrestle; return { clip: 'wrestle', frac: ((this.lastT || 0) / C.duration + (this.phase || 0) * 0.37) % 1, w: 1, yaw: 0 }; }
    if (p.celebT > 0) {
      // oslava gólu: každý hráč má svou (pumpování pěstí, plácnutí, radost, mávání do hlediště)
      const k = Math.min(1, p.celebT), kind = (p.ref || p).celebK || ['highfive', 'joy', 'wave'][(p.num || 0) % 3], C = this.G.clips[kind];   // střelec pumpuje pěstí (celebK = 'pump', klip z Uthany)
      if (kind === 'highfive' || !C) return { clip: 'highfive', frac: 0.42 + 0.22 * (0.5 + 0.5 * Math.sin(p.celebT * 5)), w: k, yaw: 0 };
      return { clip: kind, frac: (Math.max(0, 3 - p.celebT) / C.duration) % 1, w: k, yaw: 0 };
    }
    return null;
  }
  reset() { this.bones.forEach((b, i) => { b.quaternion.copy(this.bind[i][0]); b.position.copy(this.bind[i][1]); }); }
  pose(p, t) { POSING++; try { return this.pose0(p, t); } finally { POSING--; } }
  // větve kostry, které póza nepoužívá: pod nimi není žádná kost z this.b ani hokejka
  lazyBones() { const use = new Set(); for (const k in this.b) if (!/(Thumb|Index|Middle|Ring|Pinky)[2-4]$|^(thumb|index|middle|ring|pinky)|leaf|eye/i.test(k) || /Middle1$/.test(k)) for (let o = this.b[k]; o; o = o.parent) use.add(o);
    const go = (o) => { for (const c of o.children) if (use.has(c) || c.children.some((q) => q.isSkinnedMesh)) go(c); else if (!c.isSkinnedMesh) c.updateMatrixWorld = lazyMatrix; }; go(this.root); }
  pose0(p, t) {
    this.skContacts = null;
    // rychlost otáčení (pro náklon v zatáčce a překládání)
    const dtp = clamp(t - (this.lastT == null ? t : this.lastT), 0, 0.1); this.lastT = t; this.dtp = dtp;
    // Po vhazování, střídání nebo skoku v záznamu neodvozuj zrychlení z přesunu postavy.
    if (this.so && Math.hypot(p.x - this.so.x, -p.y - this.so.z) > Math.max(3, dtp * 55)) {
      this.so = null; this.sv = p.spdN || 0; this.sAcc = this.sBack = this.sSide = this.sBrake = this.sTurn = this.sCap = this.turn = this.sDrive = 0; this.prevDir = null; this.sb = null;
    }
    if (this.prevDir != null && dtp > 0) { const tr = angDiff(this.prevDir, p.dir) / dtp; this.turn += (clamp(tr, -6, 6) - this.turn) * Math.min(1, dtp * 8); }
    this.prevDir = p.dir;
    // střela: postoj bokem k cíli (jako při golfovém švihu z mocapu); plynulý přechod
    const cs = this.clipState(p);
    this.cs = cs;
    this.yawK = (this.yawK || 0) + ((cs ? cs.yaw * cs.w : 0) - (this.yawK || 0)) * Math.min(1, dtp * 14);
    // pád z nahrávky: dopředu (na břicho), když hráč padá ve směru, kam jede, jinak dozadu; tělo se natočí podle směru pádu
    const FL = p.downT > 0 && !this.isRef && !this.goalie && this.kit !== 'polo' && !(this.foot && p.slideT > 0) && !(p.blockT > 0) && this.G.falls;
    if (FL && !this.fl) { const fw = Math.abs(angDiff(p.dir, p.lie)) < Math.PI / 2; this.fl = { k: fw ? 'F' : 'B', yaw: fw ? p.lie : p.lie + Math.PI, T: Math.max(0.5, p.downT), e: 0 }; }
    else if (!FL) this.fl = null;
    const d = (this.fl ? this.fl.yaw : p.dir) - Math.PI / 2 * this.yawK, c = Math.cos(d), s = Math.sin(d);
    const O = new THREE.Vector3(p.x, 0, -p.y), F = new THREE.Vector3(c, 0, -s), Lv = new THREE.Vector3(-s, 0, -c);
    const fs = this.fsc, J = (a, b, z) => new THREE.Vector3(O.x + (F.x * a + Lv.x * b) * fs, z * fs, O.z + (F.z * a + Lv.z * b) * fs);   // menší postava: míry pózy ve stejném poměru
    this.reset();
    this.root.quaternion.setFromAxisAngle(UPV, Math.atan2(F.x, F.z));
    this.stick.position.set(0, 0, 0); this.stick.quaternion.identity();
    const down = p.downT > 0;
    if (this.blob) { const s = (this.goalie ? 4.2 : 3.0) * (this.fsc || 1); this.blob.position.set(p.x, 0.04, -p.y); this.blob.scale.set(down ? s * 1.9 : s, 1, down ? s * 1.3 : s); this.blob.rotation.y = d; }
    if (p.sit != null) { if (this.blob) this.blob.position.y = (p.lift || 0) + 0.04; return this.poseSit(p, t, O, F, Lv, J); }
    if (this.isRef) return this.poseRef(p, t, O, F, Lv, J);
    if (this.kit === 'polo') this.posePolo(p, t, O, F, Lv, J);
    else if (this.foot) this.poseFoot(down ? { ...p, spdN: 0, windT: 0, stride: 0 } : p, t, O, F, Lv, J);
    else if (this.goalie) this.poseGoalie(p, t, O, F, Lv, J);
    else this.poseSkater(down ? { ...p, spdN: 0, windT: 0, pokeA: 0, carry: false, stride: 0 } : p, t, O, F, Lv, J, down);
    if (this.fl) this.playFall(p, dtp);
    if (this.blob && !down && !this.foot) {   // skvrna stínu leží pod bruslemi (při náklonu jsou stranou od středu hráče), protažená podle toho, jak jsou daleko od sebe
      const a = wpos(this.b.LeftFoot), b = wpos(this.b.RightFoot), dx = a.x - b.x, dz = a.z - b.z, l = Math.hypot(dx, dz), w = (this.goalie ? 3.2 : 2.1) * fs;
      this.blob.position.set(lerp((a.x + b.x) / 2, p.x, 0.2), 0.04, lerp((a.z + b.z) / 2, -p.y, 0.2)); this.blob.scale.set(w + l * 0.75, 1, w); if (l > 0.2) this.blob.rotation.y = Math.atan2(-dz, dx);
    }
    if (down && !(this.foot && p.slideT > 0) && this.kit !== 'polo') {
      // pád: tělo se překlopí kolem bodu na ledě, hůl leží vedle (bez nahrávky pádu jen ručně spočítané překlopení)
      const dl = [Math.cos(p.lie), Math.sin(p.lie)], k3 = new THREE.Vector3(-dl[1], 0, -dl[0]);
      // plynule: 0,25 s se kácí, při dopadu se lehce odrazí, poslední 0,35 s se zvedá; končetiny se rozhodí (ne prkno)
      this.dnT = (this.dnT || 0) + dtp;
      if (!this.fl) {
      const sm = (v) => { v = clamp(v, 0, 1); return v * v * (3 - 2 * v); }, fk = sm(this.dnT / 0.25) * sm(p.downT / 0.35);
      const hit = Math.sin(clamp((this.dnT - 0.25) / 0.22, 0, 1) * Math.PI) * 0.16, w = this.phase || 0;
      const q = new THREE.Quaternion().setFromAxisAngle(k3, 1.5 * fk), pivot = O.clone();
      this.root.position.sub(pivot).applyQuaternion(q).add(pivot); this.root.position.y += 0.55 * fk + hit;
      this.root.quaternion.premultiply(q);
      this.root.updateMatrixWorld(true);
      { const B = this.b, al = new THREE.Vector3(dl[0], 0, -dl[1]), s1 = Math.sin(w * 7) > 0 ? 1 : -1;
        rotAxis(B.Spine, k3, -0.3 * fk); rotAxis(B.Head, k3, -0.35 * fk);
        rotAxis(B.LeftUpLeg, k3, (0.55 + 0.2 * s1) * fk); rotAxis(B.LeftLeg, k3, -(0.9 + 0.3 * s1) * fk);
        rotAxis(B.RightUpLeg, k3, (0.3 - 0.2 * s1) * fk); rotAxis(B.RightLeg, k3, -(0.5 - 0.3 * s1) * fk);
        rotAxis(B.LeftUpLeg, al, 0.3 * fk); rotAxis(B.RightUpLeg, al, -0.3 * fk);
        rotAxis(B.LeftArm, al, 0.8 * fk); rotAxis(B.RightArm, al, -0.8 * fk); rotAxis(B.LeftArm, k3, -0.7 * s1 * fk); rotAxis(B.RightArm, k3, 0.5 * s1 * fk);
        this.root.updateMatrixWorld(true); }
      }
      const side = new THREE.Vector3(-dl[1], 0, -dl[0]), along = new THREE.Vector3(dl[0], 0, -dl[1]);
      const heel = O.clone().addScaledVector(side, 1.6).addScaledVector(along, -1.5).setY(0.1);
      const top = heel.clone().addScaledVector(along, 4.6).addScaledVector(side, 0.6).setY(0.12);
      if (this.full) {   // hůl vypadne z rukou na led vedle hráče a při vstávání si ji zase bere (dřív trčela šikmo skrz ležící tělo)
        const e = (v) => { v = clamp(v, 0, 1); return v * v * (3 - 2 * v); }, k = e(this.dnT / 0.3) * e(p.downT / 0.35), M = this.full.matrix, h0 = new THREE.Vector3().setFromMatrixPosition(M), y0 = new THREE.Vector3().setFromMatrixColumn(M, 1).normalize();
        this.placeStick(h0.clone().lerp(heel, k), h0.addScaledVector(y0, 4.6).lerp(top, k), side.clone().negate(), along);
      } else if (this.tape) this.placeStick(heel, top, side.clone().negate(), along);
      else seg(this.shaft, heel, top, along);
    } else this.dnT = 0;
  }
  // pád z nahrávky: rychlý pád, ležení (tělo po ledě dojede do polohy, ze které se vstává), vstávání tak, aby hráč stál, když zase hraje
  playFall(p, dtp) {
    const fl = this.fl, D = this.G.falls[fl.k]; if (!D) return;
    fl.e += dtp;
    const T = fl.T, e = fl.e, rem = Math.max(0, p.downT), nf = D.nf, nu = D.nu;
    const fd = Math.min(0.6, T * 0.38), gd = Math.min(1.35, T * 0.55), gs = Math.max(0, Math.round(nu - 1 - gd * D.fps * 2.6));   // vstávání nejvýš 2,6× rychleji než ve skutečnosti
    const sm = (v) => { v = clamp(v, 0, 1); return v * v * (3 - 2 * v); };
    let fa, fb, f;   // dva snímky a míra prolnutí
    if (rem > gd) { const x = clamp(e / fd, 0, 1) * (nf - 1); if (x < nf - 1) { fa = Math.floor(x); fb = fa + 1; f = x - fa; } else { fa = nf - 1; fb = nf + gs; f = sm((e - fd) / Math.max(0.2, T - gd - fd)); } }   // ležení: prolnutí do první polohy vstávání
    else { const x = gs + (1 - rem / gd) * (nu - 1 - gs), i = Math.min(nu - 2, Math.floor(x)); fa = nf + i; fb = fa + 1; f = x - i; }
    let w = sm(e / 0.1) * sm(rem / 0.08);
    // pád na záda: nahrávka uklouznutí převrací tělo nohama vzhůru → místo ní se hráč plynule svalí rovnou do polohy vleže na zádech
    if (fl.k === 'B' && rem > gd) { fa = fb = nf + gs; f = 0; w = sm(e / fd) * sm(rem / 0.08); }
    for (const [bn, a] of Object.entries(D.bones)) {
      const b = this.ue[bn]; if (!b) continue;
      _hq3.fromArray(a, fa * 4); _hq4.fromArray(a, fb * 4); _hq3.slerp(_hq4, f); b.quaternion.slerp(_hq3, w);
    }
    const pv = this.ue.pelvis; if (pv) { const P = D.pp; pv.position.lerp(_hv1.set(lerp(P[fa * 3], P[fb * 3], f), lerp(P[fa * 3 + 1], P[fb * 3 + 1], f), lerp(P[fa * 3 + 2], P[fb * 3 + 2], f)), w); }
    this.root.updateMatrixWorld(true);
  }
  legs(fL, fR, poleL, poleR, splayL, splayR, F, lift) {
    const B = this.b, ah = this.G.hgeo.skBoot && !this.foot ? 0.485 : 0.42;   // brusle z modelu mají vyšší držák s nožem (o 2 cm)
    for (const [up, lo, ft, toe, tgt, pole, spl] of [[B.LeftUpLeg, B.LeftLeg, B.LeftFoot, B.LeftToeBase, fL, poleL, splayL], [B.RightUpLeg, B.RightLeg, B.RightFoot, B.RightToeBase, fR, poleR, splayR]]) {
      const target = tgt.clone(); target.y += ah * this.fsc * this.hScale;
      // brusle nesmí viset ve vzduchu: když cíl leží dál, než noha z kyčle dosáhne, zkrátí se vodorovně (výška zůstane na ledě)
      const hp = wpos(up), rch = (this.L.thigh + this.L.shin) * 0.985, dy = hp.y - target.y, dx = target.x - hp.x, dz = target.z - hp.z, dh = Math.hypot(dx, dz);
      if (Math.abs(dy) < rch && Math.hypot(dh, dy) > rch && dh > 1e-4) { const k = Math.sqrt(rch * rch - dy * dy) / dh; target.x = hp.x + dx * k; target.z = hp.z + dz * k; }
      ik2(up, lo, ft, target, pole, this.L.thigh, this.L.shin);
      const fd = F.clone().applyAxisAngle(UPV, spl);
      const tp = wpos(ft).addScaledVector(fd, Math.hypot(this.L.toe.x, this.L.toe.z)).add(new THREE.Vector3(0, this.L.toe.y, 0));
      aimBone(ft, toe, tp);
    }
  }
  // ruka sd (1 levá, −1 pravá) sevře násadu v bodě grip: palec k čepeli, zápěstí o šířku dlaně od hole směrem k lokti; k = váha úchopu
  // Loket se kolem spojnice rameno–zápěstí natočí tak, aby předloktí šlo do rukavice rovně (zápěstí člověka uhne nejvýš asi o 30°) a loket nebyl v těle.
  holdStick(sd, grip, sdir, pole) {
    const B = this.b, S = sd > 0 ? 'Left' : 'Right', A = B[S + 'Arm'], E = B[S + 'ForeArm'], H = B[S + 'Hand'], u = FT * this.fsc * this.hScale, la = this.L.upper, lb = this.L.fore;
    const X = new THREE.Vector3(), Y = new THREE.Vector3(), q = new THREE.Quaternion(), m = new THREE.Matrix4(), a = wpos(A), W = grip.clone(), D = new THREE.Vector3(), P = new THREE.Vector3(), Q = new THREE.Vector3(), e = new THREE.Vector3(), f = new THREE.Vector3(), c = wpos(B.Spine1), up = wpos(B.Neck).sub(c).normalize();
    const elbow = (v) => { D.subVectors(W, a); let d = D.length(); D.divideScalar(d || 1); d = clamp(d, Math.abs(la - lb) + 1e-3, la + lb - 1e-3); const x = (la * la - lb * lb + d * d) / (2 * d), h = Math.sqrt(Math.max(0, la * la - x * x)); P.copy(pole).addScaledVector(D, -pole.dot(D)).normalize(); Q.crossVectors(D, P); return e.copy(a).addScaledVector(D, x).addScaledVector(P, h * Math.cos(v)).addScaledVector(Q, h * Math.sin(v)); };
    // ruka pro daný loket: prsty kolmo na násadu, šikmo do dlaně nejvýš o 23°; vrátí zbylé zalomení zápěstí
    const hand = () => { f.subVectors(W, e).normalize(); const k = f.dot(sdir); X.copy(f).addScaledVector(sdir, -k); if (X.lengthSq() < 1e-6) X.set(1, 0, 0); X.normalize(); const dv = Math.asin(clamp(k, -1, 1)), tl = clamp(dv * 0.6, -0.4, 0.4); X.multiplyScalar(Math.cos(tl)).addScaledVector(sdir, Math.sin(tl)).multiplyScalar(sd); Y.crossVectors(sdir, X).normalize(); Q.crossVectors(X, Y); q.setFromRotationMatrix(m.makeBasis(X, Y, Q)); return Math.abs(dv - tl); };
    const wrist = () => W.set(sd * GRIP[0], GRIP[1], GRIP[2]).multiplyScalar(-u).applyQuaternion(q).add(grip);
    const SW = this.sw || (this.sw = {}), o = SW[sd];
    let v = o == null ? 0 : o; elbow(v); hand(); wrist(); elbow(v); hand(); wrist();
    let best = 1e9, bv = 0; const W0 = W.clone();
    for (let i = -9; i <= 9; i++) {
      const w = i * 0.17; W.copy(W0); elbow(w); const r = hand(), hi = Math.max(0, e.y - a.y + 0.15 * u); e.sub(c); const ins = Math.max(0, 0.95 * u / FT - e.addScaledVector(up, -e.dot(up)).length()), C = r * r * 3 + w * w * 0.15 + ins * ins * 4 + hi * hi * 2 + (o == null ? 0 : (w - o) ** 2 * 0.6);
      if (C < best) { best = C; bv = w; }
    }
    v = SW[sd] = o == null ? bv : o + (bv - o) * Math.min(1, (this.dtp || 0) * 20); W.copy(W0);
    for (let i = 0; i < 2; i++) { elbow(v); hand(); wrist(); }
    ik2(A, E, H, W, elbow(v).clone().sub(a), la, lb);
    // otočení ruky kolem osy předloktí: polovinu převezme předloktí (rukáv), ať se zápěstí nezkroutí
    const tw = () => { H.parent.getWorldQuaternion(_hq1); f.subVectors(wpos(H), wpos(E)).normalize(); const r = _hq2.copy(q).multiply(this.hq[sd]).multiply(_hq3.copy(_hq1).multiply(this.hb[sd]).invert()); return 2 * Math.atan2(r.x * f.x + r.y * f.y + r.z * f.z, r.w); };
    let t = tw(); if (t > Math.PI) t -= 2 * Math.PI; if (t < -Math.PI) t += 2 * Math.PI; rotAxis(E, f.clone(), clamp(t * 0.5, -1.2, 1.2));
    H.quaternion.copy(H.parent.getWorldQuaternion(_hq1).invert().multiply(q).multiply(this.hq[sd])); H.updateMatrixWorld(true);
    return _hv1.set(sd * GRIP[0], GRIP[1], GRIP[2]).multiplyScalar(u).applyQuaternion(q).add(wpos(H)).clone();   // kde ruka násadu skutečně drží
  }
  // hokejka z jednoho kusu: pata v heel, knoflík kousek nad horní rukou, špička čepele ve směru toeDir (zrcadlí se podle držení)
  // flat 0–1: čepel leží celou hranou na ledě a míří do toeDir (model má pevné zalomení, zbytek sklonu srovná zkosení)
  placeFull(heel, knob, toeDir, mirror, flat = 0) {
    const Y = _hv1.subVectors(knob, heel), L = Y.length(); Y.divideScalar(L || 1);
    const Z = toeDir.clone().addScaledVector(Y, -toeDir.dot(Y)).normalize(), X = new THREE.Vector3().crossVectors(Y, Z), s = 0.8;
    const Yc = Y.clone().multiplyScalar(L / 5); Z.multiplyScalar(s); if (flat > 0) { Z.lerp(toeDir.clone().multiplyScalar(1.02).addScaledVector(Yc, 0.9).divideScalar(1.24), flat); X.crossVectors(Yc, Z).normalize(); }
    this.full.matrix.makeBasis(X.multiplyScalar((flat > 0 ? 0.65 : s) * mirror), Yc, Z).setPosition(heel);
    for (const m of [this.shaft, this.blade, this.tape, this.paddle]) if (m) m.visible = false;
  }
  placeStick(heel, top, toeDir, F, wide, flat) {
    if (this.full && !wide) { const dir = new THREE.Vector3().subVectors(top, heel).normalize(); this.placeFull(heel, top.clone().addScaledVector(dir, 0.15), toeDir, this.bh || 1, flat); return; }
    const dir = new THREE.Vector3().subVectors(top, heel).normalize();
    seg(this.shaft, wide ? heel : heel.clone().addScaledVector(dir, -0.12), top.clone().addScaledVector(dir, 0.15), F);   // násada zajíždí do paty čepele
    if (wide) return;
    put(this.blade, heel.clone().addScaledVector(toeDir, 0.45).add(new THREE.Vector3(0, 0.02, 0)), toeDir);
    put(this.tape, heel.clone().addScaledVector(toeDir, 0.45).add(new THREE.Vector3(0, 0.02, 0)), toeDir);
    if (this.kit !== 'curling') this.blade.scale.x = -(this.bh || 1);   // zahnutí čepele podle toho, na kterou stranu hráč drží hůl
  }
  // doznění skoku: když se cíl (brusle, čepel) mezi snímky přesune o víc než lim stop vůči tělu, rozdíl se během asi 0,1 s rozpustí místo cuknutí
  settle(key, v, O, F, Lv, lim, k) {
    const M = this.stl || (this.stl = {}), S = M[key], dx = v.x - O.x, dz = v.z - O.z, a = [dx * F.x + dz * F.z, dx * Lv.x + dz * Lv.z, v.y];
    if (!S) { M[key] = { l: a, o: [0, 0, 0] }; return v; }
    const d = Math.hypot(a[0] - S.l[0], a[1] - S.l[1], a[2] - S.l[2]);
    for (let i = 0; i < 3; i++) { if (d > lim) S.o[i] = clamp(S.o[i] + S.l[i] - a[i], -4, 4); S.o[i] *= 1 - k; S.l[i] = a[i]; }
    return v.addScaledVector(F, S.o[0]).addScaledVector(Lv, S.o[1]).setY(v.y + S.o[2]);
  }
  poseSkater(p, t, O, F, Lv, J, down) {
    if (down) this.stl = null;
    this.bh = p.hand;
    if (!this.hdF) { this.root.updateMatrixWorld(true); this.hdF = F.clone().applyQuaternion(this.b.Head.getWorldQuaternion(new THREE.Quaternion()).invert()); }   // kam v základní póze kouká hlava
    const B = this.b, spd = Math.min(1, (p.spdN || 0) / 26), wind = p.windT || 0, poke = p.pokeA || 0;
    // dojezd bez šlapání (rychlost jen pomalu klesá): hráč klouže na obou bruslích, kroky ustanou
    this.sCo = (this.sCo || 0) + ((!down && spd > 0.12 && !p.turbo && (this.sAcc || 0) < -1.2 && !((this.sBack || 0) > 0.5) ? 1 : 0) - (this.sCo || 0)) * Math.min(1, (this.dtp || 0) * ((this.sAcc || 0) < -1.2 ? 4 : 7)); const co = this.sCo;
    // takt kroků podle skutečné rychlosti (podle videí: 25 km/h ≈ 0,8 s na levý + pravý odraz, pomalá jízda ≈ 1,4 s a víc)
    this.skPh = (this.skPh || 0) + (this.dtp || 0) * (1.0 + 0.17 * (p.spdN || 0)) * (0.55 + 0.7 * clamp(this.sPush == null ? 0.5 : this.sPush, 0.3, 1.1)) * (1 + 0.7 * (this.sBack || 0)) * (1 - 0.9 * co);   // vzad kratší a rychlejší obloučky; při rozjezdu výrazně rychlejší
    // každý půlkrok: rychlé zaříznutí a odraz, pak pomalé klouzání a návrat nohy (plynulé zrychlení a zpomalení fáze)
    const hp = Math.floor(this.skPh / Math.PI), u0 = this.skPh - hp * Math.PI, ph = hp * Math.PI + u0 + 0.3 * (1 - Math.cos(2 * u0)) / 2;
    const cT0 = p.hip ? 0.35 : 0.4, cT = down ? 0 : p.checkT > 0 ? p.checkT : p.hitFT > 0 ? p.hitFT / 0.34 * cT0 * 0.55 : 0;   // po nárazu animace pokračuje výbuchem z nohou a dojetím
    const chk = cT > 0 ? Math.sin(clamp(cT / 0.4, 0, 1) * Math.PI) : 0;   // bodyček: rameno dopředu
    // bodyček ve dvou fázích: podřep a natočení (nápřah), pak výbušné vytažení z nohou do soupeře ramenem
    const cu = cT > 0 ? 1 - clamp(cT / cT0, 0, 1) : -1, cLoad = cu < 0 ? 0 : Math.sin(clamp(cu / 0.4, 0, 1) * Math.PI / 2) * (1 - clamp((cu - 0.4) / 0.2, 0, 1)), cHit = cu < 0.35 ? 0 : Math.sin(clamp((cu - 0.35) / 0.65, 0, 1) * Math.PI);
    // směr akce (přihrávka, střela) omezený na to, kam hůl před tělem dosáhne
    const aimA = (a) => (a == null ? p.dir : p.dir + clamp(angDiff(p.dir, a), -1.9, 1.9));
    // postoj na buly: vhazující hluboko v předklonu s holí na ledě, ostatní v připraveném podřepu
    const take = !down && p.foTake ? 1 : 0, ready = !down && (p.foReady || take) ? 1 : 0, swipe = p.foSwipe > 0 ? p.foSwipe / 0.35 : 0;
    const breathe = Math.sin(t * 2.6 + this.phase) * 0.03 * (1 - spd);
    // plynulé bruslení: z pohybu modelu se odhadne zrychlení, brzdění a jízda vzad a póza mezi nimi plynule přechází
    const dts = this.dtp || 0, K = (r) => Math.min(1, dts * r);
    if (this.so && dts > 0 && !down) {
      const vx = (O.x - this.so.x) / dts, vz = (O.z - this.so.z) / dts, v = Math.hypot(vx, vz);
      if (v < 90) {
        const a0 = (v - (this.sv || 0)) / dts; this.sv = v;
        this.sAcc = (this.sAcc || 0) + (clamp(a0, -90, 90) - (this.sAcc || 0)) * K(7);
        const fwd = v > 2 ? (vx * F.x + vz * F.z) / v : 1, side = v > 2 ? (vx * Lv.x + vz * Lv.z) / v : 0;
        this.sBack = (this.sBack || 0) + ((fwd < -0.25 ? 1 : 0) - (this.sBack || 0)) * K(6);
        this.sSide = (this.sSide || 0) + (side - (this.sSide || 0)) * K(6);
      }
    }
    this.so = this.so || new THREE.Vector3(); this.so.copy(O);
    const acc = down ? 0 : this.sAcc || 0, back = down ? 0 : this.sBack || 0;
    const push = clamp(0.35 + acc / 22 + (p.turbo ? 0.4 : 0), 0.22, 1.15) * (1 - back * 0.4);   // síla odrazu: při rozjezdu dlouhé kroky, při dojezdu klouže
    const brake = spd > 0.2 ? clamp((-acc - 24) / 34, 0, 1) : 0, bs = (this.sSide || 0) >= 0 ? 1 : -1;   // prudké brzdění: zastavení hranami bokem
    this.sPush = (this.sPush == null ? push : this.sPush + (push - this.sPush) * K(5)); this.sBrake = (this.sBrake || 0) + (brake - (this.sBrake || 0)) * K(brake > (this.sBrake || 0) ? 14 : 5);
    const pw = this.sPush, br = this.sBrake;
    // švih z nasnímané střely a přihrávky (Uthana přes Scenario, moves.json → shot/pass): natočení boků, přetočení ramen proti bokům, předklon a podřep
    // nápřah při držení střely, po uvolnění rychlý úder a dohmat; dohmat se otočí podle strany hole (p.hand)
    const wMx = this.wMx = wind > 0 ? Math.max(this.wMx || 0, wind) : 0, wDn = wMx - wind > 0.03 ? 1 - wind / wMx : 0;   // wDn = úder: hůl i trup jdou z nápřahu dopředu (0–1)
    const SWm = this.G.moves; let swK = null, swU = 0, swW = 0, swA = 0;
    if (SWm && SWm.shot && SWm.pass && !down && !ready) {
      const K1 = SWm.shot, sd = p.shotSlap ? 0.5 : 0.32;
      if (wind > 0) { swK = K1; const w1 = clamp(wDn ? wMx : wind, 0, 1); swU = wDn ? lerp(K1.uw * w1, K1.ui, wDn) : K1.uw * w1; swW = clamp((wDn ? 1 : wind) * 3, 0, 1); swA = (0.35 + 0.65 * w1) * 0.6; }
      else if (p.shotFT > 0) { const e = clamp(1 - p.shotFT / sd, 0, 1); swK = K1; swU = lerp(K1.ui, 1, e); swW = clamp(p.shotFT / (sd * 0.35), 0, 1); swA = p.shotSlap ? 0.42 : 0.26; }
      else if (p.passFT > 0) { const e = clamp(1 - p.passFT / 0.25, 0, 1); swK = SWm.pass; swU = lerp(swK.ui, swK.ui + 0.3, e); swW = Math.sin(e * Math.PI); swA = 0.3; }
      // bodyček: podřep a výbuch ramenem do soupeře (moves.json → check); smyk: boky napříč, hluboký podřep a záklon (→ stop)
      else if (cu >= 0 && SWm.check) { const K2 = SWm.check, c = clamp(cu, 0, 1); swK = K2; swU = c < 0.4 ? lerp(0.1, K2.uw, c / 0.4) : lerp(K2.uw, K2.ui + 0.15, (c - 0.4) / 0.6); swW = Math.sin(c * Math.PI); swA = 0.5; }
      else if (br > 0.05 && SWm.stop) { swK = SWm.stop; swU = lerp(swK.uw, swK.ui, br); swW = br * br * (3 - 2 * br); swA = 0.45; }
    }
    const swV = (k) => (swK ? this.mv(swK, k, swU)[0] : k === 'pz' ? 1 : 0), swF = swW * swA, swS = !swK ? p.hand : swK === SWm.stop ? bs : swK === SWm.check ? p.hand : -p.hand;   // střela a přihrávka jsou nahrané od střelce s holí vpravo (hand −1): nápřah vytáčí hrudník na stranu hole
    const swChk = swK && swK === SWm.check ? swW : 0, swStop = swK && swK === SWm.stop ? swF : 0;
    // v klidu hráč stojí skoro vzpřímeně (kolena jen lehce pokrčená), do podřepu a předklonu jde až s jízdou; přechod plynulý
    this.sMv = (this.sMv == null ? 0 : this.sMv) + (clamp(spd / 0.22, 0, 1) - (this.sMv || 0)) * K(3.5); const mvk = down ? 0 : this.sMv;
    const drop = (swK ? (1 - swV('pz')) * 3 * swF * (swStop > 0 ? 0.4 : 1) : 0) + (down ? 0.05 : 0.45 * cLoad - 0.2 * cHit + 0.17 + 0.15 * mvk + 0.46 * spd * (0.75 + 0.3 * pw) + 0.4 * wind + 0.25 * ready + 0.25 * take + breathe + 0.3 * br + 0.3 * back * mvk);
    // přenos váhy nad klouzající bruslí a pohupování při každém odrazu
    // výška: při každém odrazu tělo klesne do pokrčené nohy a zvedne se (asi 5 cm), s odrazem kousek vystřelí dopředu
    const glide = down ? 0 : spd * clamp(0.4 + 0.6 * pw, 0.5, 1.1) * (1 - br) * (1 - back * 0.6) * (p.carry ? 0.6 : 1) * (1 - clamp(poke * 2, 0, 1)) /* s pukem a při šťouchnutí se tělo vychyluje méně, ať sedí dosah hole */, wx = Math.sin(ph) * 0.3 * glide, spr = clamp((pw - 0.5) / 0.5, 0, 1), bob = (1 - Math.cos(2 * ph)) * (0.1 + 0.14 * spr) * glide, surge = Math.sin(2 * ph - 0.5) * (0.2 + 0.3 * spr) * glide;
    // vlnovka: s každým krokem se tělo i brusle přenesou kus do strany a brusle se natočí po oblouku (ne v zatáčce, vzad ani při brzdění)
    const wk = glide * (1 - back) * (1 - clamp(Math.abs(this.turn || 0) * spd / 1.5, 0, 1)), weave = Math.sin(ph - 0.6) * 0.3 * wk, wYaw = Math.cos(ph - 0.6) * 0.24 * wk;
    this.root.position.set(O.x + Lv.x * (wx + weave) + F.x * surge, 0.15 - drop - bob, O.z + Lv.z * (wx + weave) + F.z * surge);
    this.root.updateMatrixWorld(true);
    // trup: předklon, kolébání do stran při odrazu
    const cs = this.cs, cw0 = cs ? cs.w : 0;
    const hipP = (down ? 0.05 : (0.2 + 0.12 * mvk + 0.22 * spd * (0.6 + 0.5 * pw) + 0.15 * wind + 0.18 * ready + 0.22 * take) * (1 - 0.4 * br) * (1 - 0.45 * back)) * (1 - 0.55 * cw0) * (p.scrum ? 0.45 : 1);   // při brzdění zůstává trup v mírném předklonu
    rotAxis(B.Hips, Lv, hipP);
    rotAxis(B.Hips, UPV, -Math.sin(ph) * 0.2 * spd * clamp(pw, 0.3, 1.1) * (1 - back) + bs * br * 0.55 * (1 - swStop) + wYaw * 0.7);   // při brzdění se boky stočí napříč jízdě
    if (br > 0) rotAxis(B.Hips, F, -bs * br * 0.3);
    if (swF > 0) rotAxis(B.Hips, UPV, swS * swV('hy') * swF);
    const turn = down ? 0 : this.turn, cross = clamp(Math.abs(turn) * spd / 2.2, 0, 1), ts = Math.sign(turn);
    const roll = Math.sin(ph) * spd * clamp(pw, 0.3, 1) * (1 - br) * (1 - back);
    rotAxis(B.Hips, F, -roll * 0.13 - clamp(turn * 0.13 * spd, -0.45, 0.45)); // celé tělo se nakloní nad opěrnou nohu (odrazová noha a trup v jedné čáře), náklon do zatáčky
    const tired = p.stamina != null ? 1 - clamp(p.stamina / 0.45, 0, 1) : 0;   // unavený hráč se hrbí
    const lean = down ? 0.1 : (0.16 + 0.06 * mvk + 0.19 * spd * (0.55 + 0.55 * pw)) * (1 - 0.3 * br) * (1 - 0.4 * back) + 0.15 * wind + 0.2 * ready + 0.3 * take - 0.25 * swipe + 0.35 * chk + 0.16 * tired - (p.scrum ? 0.18 : 0);
    if (p.stagT > 0 && !down) rotAxis(B.Hips, F, Math.sin(p.stagT * 22) * 0.16 * (p.stagT / 0.4));   // zapotácení po srážce
    if (p.battleT > 0 && !down && p.battleDir != null) { const rel = angDiff(p.dir, p.battleDir), k = Math.min(1, p.battleT / 0.1); rotAxis(B.Hips, UPV, clamp(rel, -1.1, 1.1) * 0.7 * k); rotAxis(B.Hips, Lv, (0.3 + Math.sin(t * 13 + this.phase) * 0.07) * k); }   // souboj: rameno do soupeře, tlačí se a cuká
    if (chk > 0) rotAxis(B.Spine1, UPV, (p.hip ? 0.9 : 0.5) * p.hand * chk * (1 - swChk));
    if (cLoad + cHit > 0) { rotAxis(B.Spine1, UPV, 0.35 * p.hand * cLoad * (1 - swChk)); rotAxis(B.Spine1, F, -0.3 * p.hand * cHit); rotAxis(B.Head, Lv, 0.25 * cHit); }   // nápřah ramenem, pak náklon do soupeře a hlava dolů
    if (cs) this.applyClip(cs.clip, cs.frac, cs.w);
    for (const b of [B.Spine, B.Spine1, B.Spine2]) rotAxis(b, Lv, (lean + (swStop > 0 ? 0 : swV('ln') * swF)) / 3 * (1 - cw0));
    rotAxis(B.Spine1, UPV, Math.sin(ph) * 0.03 * spd + p.hand * wind * 0.35 * (1 - swW) + p.hand * swipe * 0.5);
    // ramena proti nohám a náklon k odrazové noze; hlava drží směr jízdy
    // pohyb se rozloží do celé páteře, krku a klíčních kostí, každý článek o kousek později (dobíhá), malé výchylky
    if (glide > 0) {
      const g = glide, S = (k) => Math.sin(ph - k);
      rotAxis(B.Hips, Lv, (1 - Math.cos(2 * ph - 0.3)) * 0.04 * g);
      for (const [b, k, a] of [[B.Spine, 0.15, 0.05], [B.Spine1, 0.3, 0.06], [B.Spine2, 0.45, 0.05]]) { rotAxis(b, UPV, S(k) * a * g); rotAxis(b, F, -S(k + 0.1) * a * 1.7 * g); }   // ramena proti pánvi (zůstávají rovně), trup nad opěrnou nohu
      rotAxis(B.Neck, UPV, S(0.6) * 0.03 * g); rotAxis(B.Head, UPV, S(0.75) * 0.03 * g);
      if (B.LeftShoulder && B.RightShoulder) { rotAxis(B.LeftShoulder, F, S(0.5) * 0.05 * g); rotAxis(B.RightShoulder, F, S(0.5) * 0.05 * g); }
    }
    if (swF > 0) { const tw = swS * swV('tw') * swF; rotAxis(B.Spine, UPV, tw * 0.25); rotAxis(B.Spine1, UPV, tw * 0.4); rotAxis(B.Spine2, UPV, tw * 0.35); rotAxis(B.Neck, UPV, -tw * 0.15); }   // přetočení po celé páteři, hlava drží cíl
    const headUp = -(hipP + lean) * 0.8;   // hlava vyrovnává skutečný předklon trupu (dívá se dopředu, ne do stropu)
    rotAxis(B.Neck, Lv, headUp * 0.55); rotAxis(B.Head, Lv, headUp * 0.45);
    // nohy: střídavé odrazy do stran
    const sw = Math.sin(ph) * spd * clamp(pw, 0.2, 1.1) * (p.carry ? 0.8 : 1), cw = Math.cos(ph);   // s pukem kratší odrazy
    // odraz do strany a dozadu, návrat pod tělo; v zatáčce vnější brusle překračuje vnitřní
    // nohy jdou proti sobě (podle videí skutečných hráčů): jedna se po ledě odráží šikmo ven a dozadu až do napnutí, druhá se mezitím vzduchem vrací pod tělo
    // a hned přebírá váhu – nikdy nejsou obě u sebe v dřepu. e = vysunutí nohy 0–1; roste = odraz na ledě, klesá = návrat (blíž k tělu, nad ledem)
    const amp = spd * clamp(0.3 + 0.8 * pw, 0.45, 1.15) * (p.carry ? 0.8 : 1), s1 = Math.sin(ph), eR = (1 + s1) / 2, eL = (1 - s1) / 2, recR = cw < 0, recL = cw > 0;
    const puL = amp * eL, puR = amp * eR, base = 0.6 + 0.2 * (1 - Math.min(1, amp * 2.5)) * (1 - take);   // brusle vždy na šířku ramen i víc (shora musí být nohy vidět vedle těla, ne schované pod ním)
    let latL = base + 1.5 * amp * (recL ? eL * eL : Math.pow(eL, 1.5)) + 0.22 * ready + 0.15 * take, latR = -base - 1.5 * amp * (recR ? eR * eR : Math.pow(eR, 1.5)) - 0.22 * ready - 0.15 * take;
    if (cross > 0) {
      const outerUp = Math.max(0, ts > 0 ? sw : -sw), innerPush = Math.max(0, ts > 0 ? -sw : sw);
      if (ts > 0) { latR = lerp(latR, 0.55 * outerUp - 0.3, cross); latL = lerp(latL, 0.35 - 0.9 * innerPush, cross); }
      else { latL = lerp(latL, -0.55 * outerUp + 0.3, cross); latR = lerp(latR, -0.35 + 0.9 * innerPush, cross); }
    }
    // jízda vzad: brusle kreslí střídavé obloučky do stran bez zvedání; brzdění: obě brusle napříč před tělem
    const fw = 1 - 0.85 * back, lift = 0.3 * amp * (1 - back) * (1 - br);   // vracející se noha jde asi 9 cm nad ledem
    if (back > 0) { latL += 1.3 * back * eL * spd; latR -= 1.3 * back * eR * spd; }   // vzad: široké obloučky do stran, obě brusle na ledě
    const f0 = (0.45 + 0.35 * amp) * (1 - 0.8 * back), bk2 = 0.55 * back * spd;   // vzad jsou brusle pod tělem a střídavě vyjíždějí dopředu
    const fL = J(f0 + bk2 * eL - 3.1 * amp * eL * eL * fw, latL, recL ? 4 * eL * (1 - eL) * lift : 0), fR = J(f0 + bk2 * eR - 3.1 * amp * eR * eR * fw, latR, recR ? 4 * eR * (1 - eR) * lift : 0);
    if (br > 0) { fL.lerp(J(0.75 + 0.25 * bs, 0.5 + 0.1 * bs, 0), br); fR.lerp(J(0.75 - 0.25 * bs, -0.5 + 0.1 * bs, 0), br); }
    if (weave) { fL.addScaledVector(Lv, weave * this.fsc); fR.addScaledVector(Lv, weave * this.fsc); }
    const Fw = wYaw ? F.clone().applyAxisAngle(UPV, wYaw) : F, poleL = Fw.clone().addScaledVector(Lv, 0.25), poleR = Fw.clone().addScaledVector(Lv, -0.25);
    this.legs(fL, fR, poleL, poleR, 0.15 + 0.4 * puL + bs * br * 1.3, -0.15 - 0.4 * puR + bs * br * 1.3, Fw);   // špička odrazové nohy se vytáčí ven
    // bruslení ze skutečného videa (G.skcap): při jízdě vpřed přebírá celé tělo nasnímaný cyklus – váha se přenáší na opěrnou nohu, odrazová se napne;
    // při běžné jízdě se v napnuté poloze déle klouže (zpomalená fáze), ve sprintu jde cyklus plynule a rychle
    const c0 = clamp((cross - 0.3) / 0.45, 0, 1), crs = c0 * c0 * (3 - 2 * c0);   // držená póza zatáčky jen v ostrém oblouku; v mírném se bruslí dál (jen s náklonem)
    const SC = this.G.skcap, wC = SC && !down ? clamp((spd - 0.12) / 0.3, 0, 1) * (1 - back) * (1 - br) * (1 - ready) * (1 - crs) * (1 - Math.min(1, wind * 3)) * (chk > 0 || swF > 0 ? 0 : 1) * (p.scrum ? 0 : 1) * (1 - 0.6 * co) : 0;
    this.sCap = down || !SC ? 0 : (this.sCap || 0) + (wC - (this.sCap || 0)) * K(8);
    if (SC && !down && this.sCap > 0.02) {
      // jeden čistý cyklus (levá + pravá) pro celou jízdu; klip ustálené jízdy (SC.cruise) má v cyklu dva kroky a odráží jen levá, hráč s ním cupital
      const w = this.sCap, uu = ((this.skPh / TAU) % 1 + 1) % 1, px3 = [0, 0, 0];
      const smp = (C, k) => { const n = C.n, x = uu * n, i0 = Math.floor(x) % n, i1 = (i0 + 1) % n, f = x - Math.floor(x), P = C.pp;
        for (const bn in C.bones) { const b = this.ue[bn], a = C.bones[bn]; if (!b) continue; _hq3.fromArray(a, i0 * 4); _hq4.fromArray(a, i1 * 4); _hq3.slerp(_hq4, f); b.quaternion.slerp(_hq3, k); }
        for (let c = 0; c < 3; c++) px3[c] = lerp(px3[c], lerp(P[i0 * 3 + c], P[i1 * 3 + c], f), k === w ? 1 : k); };
      smp(SC, w);
      const pv = this.ue.pelvis; if (pv) { const r0 = this.pvRest || (this.pvRest = this.bind[this.bones.indexOf(pv)][1].clone()); pv.position.lerp(_hv1.set(r0.x + px3[0], r0.y + px3[1], r0.z + px3[2]), w); }
      this.root.position.set(O.x, lerp(this.root.position.y, 0, w), O.z); this.root.updateMatrixWorld(true);
      // nižší brusle na led
      const yl = wpos(B.LeftFoot).y, yr = wpos(B.RightFoot).y, ah = (this.G.hgeo.skBoot ? 0.485 : 0.42) * this.fsc * this.hScale;
      this.root.position.y += (ah - Math.min(yl, yr)) * w; this.root.updateMatrixWorld(true);
    }
    // ostrá zatáčka ze skutečného videa (SC.turn): hluboký podřep, široký postoj a náklon dovnitř oblouku; pro druhý směr zrcadlová póza
    const TP = SC && SC.turn, wT = TP && !down ? crs * ts * (1 - back) * (1 - br) * (wind > 0 || chk > 0 || swF > 0 || p.scrum ? 0 : 1) : 0;
    this.sTurn = down || !TP ? 0 : (this.sTurn || 0) + (wT - (this.sTurn || 0)) * K(6);
    if (TP && Math.abs(this.sTurn) > 0.03) {
      const w = Math.min(1, Math.abs(this.sTurn)) * 0.85, Bn = (this.sTurn > 0) === (TP.s > 0) ? TP.bones : TP.bonesM;
      for (const bn in Bn) { const b = this.ue[bn]; if (b) b.quaternion.slerp(_hq3.fromArray(Bn[bn]), w); }
      const pv = this.ue.pelvis; if (pv) { const r0 = this.pvRest || (this.pvRest = this.bind[this.bones.indexOf(pv)][1].clone()); pv.position.lerp(_hv1.set(r0.x, r0.y, r0.z + TP.dz), w); }
      this.root.position.set(O.x, lerp(this.root.position.y, 0, w), O.z); this.root.updateMatrixWorld(true);
      const yl = wpos(B.LeftFoot).y, yr = wpos(B.RightFoot).y, ah = (this.G.hgeo.skBoot ? 0.485 : 0.42) * this.fsc * this.hScale;
      this.root.position.y += (ah - Math.min(yl, yr)) * w; this.root.updateMatrixWorld(true);
    }
    // rovnováha: klipy z videa mají vlastní těžiště, proto se celé tělo vyklopí tak, aby bylo nad opěrnou bruslí;
    // náklon zůstane jen takový, jaký odpovídá zrychlení (dopředu/dozadu) a odstředivé síle v zatáčce (dovnitř oblouku)
    let wBal = 0;
    if (!down) {
      const ah = (this.G.hgeo.skBoot ? 0.485 : 0.42) * this.fsc * this.hScale;
      const ground = () => { this.root.position.y += ah - Math.min(wpos(B.LeftFoot).y, wpos(B.RightFoot).y); this.root.updateMatrixWorld(true); };
      const wB = clamp((spd - 0.1) / 0.2, 0, 1) * (1 - back) * (1 - ready) * (wind > 0 || chk > 0 || p.shotFT > 0 || p.scrum || p.battleT > 0 || p.stagT > 0 || cs ? 0 : 1); wBal = wB;
      const lf = wpos(B.LeftFoot), rf = wpos(B.RightFoot), mn = Math.min(lf.y, rf.y), wl = Math.exp((mn - lf.y) / 0.12), wr = Math.exp((mn - rf.y) / 0.12);
      const c = _hv1.set(0, 0, 0); for (const [b, k] of [[B.Hips, 0.35], [B.Spine2, 0.4], [B.Head, 0.08], [B.LeftLeg, 0.085], [B.RightLeg, 0.085]]) c.addScaledVector(wpos(b), k);
      const sx = (lf.x * wl + rf.x * wr) / (wl + wr) - c.x, sz = (lf.z * wl + rf.z * wr) / (wl + wr) - c.z, h = Math.max(1.5, c.y - mn);
      let wantF = clamp(acc / 40, -0.42, 0.24), wantL = Math.tan(clamp(Math.atan((this.turn || 0) * (p.spdN || 0) / 32) * 0.75, -0.62, 0.62));
      // hokejové zastavení (stav „brzdí“ ze hry, ne odhad ze zrychlení): tělo zakloněné proti směru jízdy
      const v2 = Math.hypot(p.vx || 0, p.vy || 0), stop = p.braking && v2 > 5 && wB > 0;
      if (stop) { this.sVx = p.vx / v2; this.sVz = -p.vy / v2; if ((this.sStop || 0) < 0.1) this.sSd = Math.sign(this.sVx * F.z - this.sVz * F.x) || bs; }   // na kterou stranu se vytáčí
      this.sStop = clamp((this.sStop || 0) + (stop ? dts * 14 : -dts * 5), 0, 1);
      const sS = this.sStop, st = sS * sS * (3 - 2 * sS) * wB, Vx = this.sVx || 0, Vz = this.sVz || 0;
      if (st > 0) { wantF = lerp(wantF, -0.5 * (Vx * F.x + Vz * F.z), st); wantL = lerp(wantL, -0.5 * (Vx * Lv.x + Vz * Lv.z), st); }
      const Kb = (r) => K(r + 6 * st), eF = clamp(wantF + (sx * F.x + sz * F.z) / h, -0.55, 0.55) * wB, eL = clamp(wantL + (sx * Lv.x + sz * Lv.z) / h, -0.5, 0.5) * wB;
      // průměr přes celý krok (vyhlazení), ať zůstane přirozené přenášení váhy z nohy na nohu
      this.bF = (this.bF || 0) + (eF - (this.bF || 0)) * Kb(5); this.bL = (this.bL || 0) + (eL - (this.bL || 0)) * Kb(5); this.bT = (this.bT || 0) + (wantL * wB * (1 - st) - (this.bT || 0)) * K(6);
      if (Math.abs(this.bF) + Math.abs(this.bL) > 0.005) {
        rotAxis(B.Hips, Lv, this.bF); rotAxis(B.Hips, F, -this.bL);
        rotAxis(B.LeftFoot, Lv, -this.bF); rotAxis(B.RightFoot, Lv, -this.bF);   // nůž zůstává naplocho na ledě
        rotAxis(B.Neck, Lv, -this.bF * 0.6); rotAxis(B.Neck, F, this.bL * 0.6);   // hlava drží pohled dopředu
        this.root.position.addScaledVector(Lv, -this.bT * h * 0.35);   // při náklonu jsou brusle vně a tělo uvnitř oblouku, střed zůstává nad stínem
      }
      ground();
      // brusle: klip z videa stojí na špičkách a jezdí po ledě bokem. Opěrná a odrazová brusle proto leží nožem na ledě a míří tam, kam skutečně jede
      // (odraz do strany = špička ven), náklon hrany podle holeně; odraz jde víc do strany než dozadu, vracející se noha jen kousek nad ledem
      const wK = clamp(this.sCap * 3, 0, 1);
      if (wK > 0.01) {
        const hp = wpos(B.Hips), ks = this.ks || (this.ks = [{ y: 0 }, { y: 0 }]);
        [[B.LeftUpLeg, B.LeftLeg, B.LeftFoot, 1], [B.RightUpLeg, B.RightLeg, B.RightFoot, -1]].forEach(([ul, l, f, sd], i) => {
          const a = wpos(f), kn = wpos(l), h0 = wpos(ul), S = ks[i], up = Math.max(0, a.y - ah), on = 1 - clamp((up - 0.1) / 0.25, 0, 1) * (1 - co);
          let f0 = (a.x - hp.x) * F.x + (a.z - hp.z) * F.z, l0 = ((a.x - hp.x) * Lv.x + (a.z - hp.z) * Lv.z) * sd;
          f0 = f0 < 0 ? f0 * 0.65 : f0; l0 = Math.max(0.24, l0 > 0.4 ? 0.4 + (1.7 + 0.45 * Math.min(1, spd)) * Math.tanh((l0 - 0.4) * 1.35) : l0);   // odrazová noha se napne skoro do propnutí
          if (co > 0) { f0 = lerp(f0, 0.1 + 0.28 * sd * p.hand, co); l0 = lerp(l0, 0.85, co); }   // klouzání: brusle na šířku ramen, jedna kousek vpředu
          a.set(hp.x + F.x * f0 + Lv.x * l0 * sd, ah + Math.max(0, up - 0.1) * 0.4 * (1 - co), hp.z + F.z * f0 + Lv.z * l0 * sd);
          // směr nože = směr, kterým se brusle pohybuje po ledě
          if (S.x != null && dts > 0) { const vx = (a.x - S.x) / dts, vz = (a.z - S.z) / dts, v = Math.hypot(vx, vz), y = v > 3 && v < 90 ? clamp(Math.atan2(vx * Lv.x + vz * Lv.z, vx * F.x + vz * F.z), -0.9, 0.9) : 0.12 * sd; S.y += (lerp(0.06 * sd, y, on) - S.y) * K(16); }
          S.x = a.x; S.z = a.z;
          const Z = F.clone().applyAxisAngle(UPV, S.y), sh = kn.clone().sub(a).normalize(), Y = UPV.clone().lerp(sh, 0.45); Y.addScaledVector(Z, -Y.dot(Z)).normalize();
          a.y += ah * (Y.y - 1);
          { const rch = (this.L.thigh + this.L.shin) * 0.985, dy = h0.y - a.y, dx = a.x - h0.x, dz = a.z - h0.z, dh = Math.hypot(dx, dz), m = Math.sqrt(Math.max(0, rch * rch - dy * dy)); if (dh > m) { a.x = h0.x + dx * m / dh; a.z = h0.z + dz * m / dh; } }   // dál noha nedosáhne, nůž zůstane na ledě
          const q0 = [ul, l, f].map((x) => x.quaternion.clone()), fq = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3().crossVectors(Y, Z), Y, Z));
          ik2(ul, l, f, a, kn.sub(h0).addScaledVector(F, 0.6).addScaledVector(Lv, 0.15 * sd), this.L.thigh, this.L.shin);
          if (on < 1) fq.premultiply(_hq3.setFromAxisAngle(new THREE.Vector3().crossVectors(UPV, Z), 0.35 * (1 - on)));   // ve vzduchu špička mírně dolů
          f.quaternion.copy(f.parent.getWorldQuaternion(_hq1).invert().multiply(fq).multiply(this.fq[i]));
          if (wK < 1) [ul, l, f].forEach((x, k) => { _hq3.copy(x.quaternion); x.quaternion.copy(q0[k]).slerp(_hq3, wK); });
          ul.updateMatrixWorld(true);
        });
      } else if (this.ks) this.ks[0].x = this.ks[1].x = null;
      // ostrý oblouk: obě brusle na ledě, vnitřní vpředu, vnější vzadu, obě vně těžiště podle náklonu
      // zastavení: obě brusle rovnoběžně napříč směru jízdy, kus před tělem
      const wP = Math.max(st, clamp(Math.abs(this.sTurn || 0) * 1.6, 0, 1) * wB);
      if (wP > 0.01) {
        const q = [B.LeftUpLeg, B.LeftLeg, B.LeftFoot, B.RightUpLeg, B.RightLeg, B.RightFoot], q0 = q.map((x) => x.quaternion.clone()), s = Math.sign(this.sTurn), k = this.fsc;
        this.root.position.y -= 0.22 * (1 - st) * wP * k; this.root.updateMatrixWorld(true);   // v oblouku jede níž, vnější noha zůstává pokrčená
        const hp = wpos(B.Hips);
        // překládání: v delším oblouku, kde hráč šlape, vnější noha přechází vzduchem před vnitřní, ta se pod tělem odráží ven; prudký oblouk se jen drží
        const tr = Math.abs(this.turn || 0); this.xo = (this.xo || 0) + ((st < 0.05 && co < 0.4 && spd > 0.3 && tr > 0.6 && tr < 2.6 ? 1 : 0) - (this.xo || 0)) * K(6);
        const xo = this.xo, xs = Math.sin(ph), xc = Math.cos(ph), xu = Math.max(0, xs), xd = Math.max(0, -xs);
        const at = (sd) => { const out = sd !== s, l = lerp(0.95, out ? 0.24 + 0.82 * xc : 0.24 + 0.6 * xc, xo), f = lerp(0.25 + sd * s * 0.5, out ? 0.2 + 0.5 * xu : 0.35 - 0.8 * (xs > 0 ? (1 - xc) / 2 : (1 - xc) / 2 * (1 - xd)), xo);
          return new THREE.Vector3(hp.x, 0.26 * xo * (out ? xu : xd) * k, hp.z).addScaledVector(Lv, -this.bT * hp.y * 0.6 + sd * l * k).addScaledVector(F, f * k); };
        if (st > 0.01) {
          const sd = this.sSd || 1, T = new THREE.Vector3(-Vz * sd, 0, Vx * sd), hy = hp.y * 0.42, S = (q) => new THREE.Vector3(hp.x + Vx * (hy + q * sd * 0.55 * k), 0, hp.z + Vz * (hy + q * sd * 0.55 * k)).addScaledVector(T, 0.1 * k);
          this.legs(at(1).lerp(S(1), st), at(-1).lerp(S(-1), st), T, T, 0, 0, F.clone().lerp(T, st).normalize());
        } else this.legs(at(1), at(-1), F.clone().addScaledVector(Lv, 0.2), F.clone().addScaledVector(Lv, -0.2), s * 0.15, s * 0.15, F);
        q.forEach((x, i) => { _hq3.copy(x.quaternion); x.quaternion.copy(q0[i]).slerp(_hq3, wP); });
        this.root.updateMatrixWorld(true); ground();
      }
    } else this.bF = this.bL = this.bT = this.sStop = 0;
    // ramena: klip vznikl s volnými pažemi a vytáčí je o desítky stupňů; s hokejkou v obou rukou zůstávají klidná, spodní rameno kousek vpřed a níž
    if (!down && this.sCap > 0.02 && !p.scrum) {
      const sv = wpos(B.LeftArm).sub(wpos(B.RightArm)), yw = Math.atan2(-(sv.x * F.x + sv.z * F.z), sv.x * Lv.x + sv.z * Lv.z), rl = Math.atan2(sv.y, Math.hypot(sv.x, sv.z)), fr = this.sFree || 0, w = this.sCap * wBal;
      const dy = (yw * lerp(0.25, 0.6, fr) - 0.16 * p.hand * (1 - fr) - yw) * w, dr = (rl * 0.45 - 0.07 * p.hand - rl) * w;
      for (const b of [B.Spine, B.Spine1, B.Spine2]) { rotAxis(b, UPV, dy / 3); rotAxis(b, F, dr / 3); }
    }
    if (!down && Math.abs(this.sTurn || 0) > 0.03) {   // v oblouku se klopí hlavně nohy, ramena zůstávají skoro vodorovně a čelem ke směru
      const sv = wpos(B.LeftArm).sub(wpos(B.RightArm)), rl = Math.atan2(sv.y, Math.hypot(sv.x, sv.z)), w = Math.min(1, Math.abs(this.sTurn) * 1.2), dr = (-0.24 * Math.sign(this.sTurn) - rl) * 0.85 * w;
      if (rl * this.sTurn < 0) for (const b of [B.Spine, B.Spine1, B.Spine2]) rotAxis(b, F, dr / 3);
      rotAxis(B.Spine, Lv, -0.12 * w); rotAxis(B.Spine1, Lv, -0.1 * w);
    }
    if (!down && !cs && !p.scrum) {   // na místě, vzad a při bulích: spodní rameno se natočí k holi, ať na ni ruka dosáhne
      const w = (1 - Math.min(1, (this.sCap || 0) * wBal)) * (1 - Math.min(1, wind * 3)) * (chk > 0 || p.shotFT > 0 || (this.sStop || 0) > 0.2 ? 0 : 1);
      if (w > 0) { rotAxis(B.Spine1, UPV, -0.14 * p.hand * w); rotAxis(B.Spine2, UPV, -0.12 * p.hand * w); rotAxis(B.Spine1, F, -0.09 * p.hand * w); rotAxis(B.Neck, UPV, 0.2 * p.hand * w); }
    }
    // pohled: hlava se plynule otáčí za pukem (nejvýš asi 70° od těla), nosič se dívá před sebe k brance; oči ve výšce hry, ne do ledu ani do stropu
    if (!down && !cs && this.G.pkNow) {
      const pk = this.G.pkNow, gx = p.team && p.team.dir ? p.team.dir * RINK.GOAL_X : pk.x, look = p.carry && !wind ? [gx, 0] : [pk.x, pk.y], ld = Math.hypot(look[0] - p.x, look[1] - p.y);
      const hq = B.Head.getWorldQuaternion(_hq4), v = _hv1.copy(this.hdF).applyQuaternion(hq), cy = Math.atan2(-v.z, v.x), cp = Math.asin(clamp(v.y, -1, 1));
      const ty = p.dir + clamp(angDiff(p.dir, Math.atan2(look[1] - p.y, look[0] - p.x)), -1.2, 1.2) * (p.carry ? 0.6 : 1), tp = -clamp(4.5 / Math.max(ld, 6), 0.06, 0.5);
      const wy = ld > 1.5 ? clamp(angDiff(cy, ty), -1.3, 1.3) : 0;
      this.lkY = (this.lkY || 0) + (wy - (this.lkY || 0)) * K(9); this.lkP = (this.lkP || 0) + (clamp(tp - cp, -0.6, 0.6) - (this.lkP || 0)) * K(9);
      rotAxis(B.Neck, UPV, this.lkY * 0.4); rotAxis(B.Head, UPV, this.lkY * 0.6);
      const sA = new THREE.Vector3(Math.sin(cy + this.lkY), 0, Math.cos(cy + this.lkY)); rotAxis(B.Neck, sA, this.lkP * 0.4); rotAxis(B.Head, sA, this.lkP * 0.6);
    } else this.lkY = this.lkP = 0;
    if (!down && !cs) for (const [n, ul, l, f] of [['l', B.LeftUpLeg, B.LeftLeg, B.LeftFoot], ['r', B.RightUpLeg, B.RightLeg, B.RightFoot]]) {
      const a = wpos(f), b = this.settle(n, a.clone(), O, F, Lv, 0.4, K(16)); if (a.distanceToSquared(b) < 4e-4) continue;
      const q = f.getWorldQuaternion(new THREE.Quaternion()); b.y = Math.max(b.y, a.y - 0.02);
      ik2(ul, l, f, b, wpos(l).sub(wpos(ul)).addScaledVector(F, 0.6), this.L.thigh, this.L.shin); f.quaternion.copy(f.parent.getWorldQuaternion(_hq1).invert().multiply(q)); f.updateMatrixWorld(true);
    }
    // Stopy se odvozují od výsledné pózy z videa, ne od odhadované dráhy.
    if (!down) {
      const ah = (this.G.hgeo.skBoot ? 0.485 : 0.42) * this.fsc * this.hScale;
      const contact = bone => { const v = wpos(bone); return { x: v.x, y: -v.z, on: v.y < ah + 0.15 }; };
      this.skContacts = [contact(B.LeftFoot), contact(B.RightFoot)];
    }
    // hůl a ruce
    const bo = bladeOffset(p.dir, p.hand, p.carry && !wind, t, wind, poke, p.reach || (p.ref && p.ref.reach) || 1, p.stk);
    if (p.carry && p.pkOff && !wind) { bo[0] = p.pkOff[0]; bo[1] = p.pkOff[1]; }   // čepel přesně u puku
    // živá hůl bez puku: čepel se v rytmu bruslení pohupuje a poblíž puku ho sleduje po ledě (aktivní hůl), plynule
    if (!p.carry && !wind && !poke && !ready && !down) {
      const lx0 = -Math.sin(p.dir), ly0 = Math.cos(p.dir), sway = Math.sin(ph) * 0.45 * spd * clamp(pw, 0.3, 1); bo[0] += lx0 * sway; bo[1] += ly0 * sway;
      const pkn = this.G.pkNow, ddx = pkn ? pkn.x - p.x : 99, ddy = pkn ? pkn.y - p.y : 99, dd = Math.hypot(ddx, ddy);
      if (dd < 12 && dd > 1.6 && !(pkn.z > 2)) { const a = p.dir + clamp(angDiff(p.dir, Math.atan2(ddy, ddx)), -1.3, 1.3), r = Math.min(dd - 0.5, 3.7 * (p.reach || 1)), w = clamp((12 - dd) / 5, 0, 1); bo[0] = lerp(bo[0], Math.cos(a) * r, w); bo[1] = lerp(bo[1], Math.sin(a) * r, w); }
      if (this.sb) { const kk = K(10); this.sb[0] += (bo[0] - this.sb[0]) * kk; this.sb[1] += (bo[1] - this.sb[1]) * kk; bo[0] = this.sb[0]; bo[1] = this.sb[1]; } else this.sb = [bo[0], bo[1]];
    } else this.sb = null;
    {
      const fx = Math.cos(p.dir), fy = Math.sin(p.dir), lx = -fy, ly = fx;
      // buly: čepel na ledě u bodu vhazování, hůl se mírně chvěje, po vhození rychlé švihnutí dozadu
      if (take) { const jig = Math.sin(t * 9 + this.phase) * 0.12; bo[0] = fx * 3.1 + lx * (p.hand * 0.2 + jig); bo[1] = fy * 3.1 + ly * (p.hand * 0.2 + jig); bo[2] = 0; }
      else if (ready && !p.carry) { bo[0] = fx * 3.4 + lx * p.hand * 0.9; bo[1] = fy * 3.4 + ly * p.hand * 0.9; bo[2] = 0; }
      if (swipe > 0) { const k = Math.sin(swipe * Math.PI); bo[0] += (-fx * 1.6 + lx * p.hand * 1.4) * k; bo[1] += (-fy * 1.6 + ly * p.hand * 1.4) * k; }
      // přihrávka: krátký švih čepele dopředu po ledě
      const pf = p.passFT > 0 ? Math.sin(clamp(p.passFT / 0.22, 0, 1) * Math.PI) : 0;
      if (pf > 0) { const a = aimA(p.actDir), ax = Math.cos(a), ay = Math.sin(a); bo[0] = lerp(bo[0], ax * 4.0, pf); bo[1] = lerp(bo[1], ay * 4.0, pf); bo[2] = lerp(bo[2], 0.35, pf); rotAxis(B.Spine1, UPV, -p.hand * pf * 0.25); }
      // šťouchnutí / zvednutí hole: čepel jede přesně tam, kde hra počítá zásah
      if (poke > 0 && p.pokeDir != null) { const pb = pokeBlade(p.pokeDir, poke, p.reach || 1); bo[0] = pb[0]; bo[1] = pb[1]; bo[2] = p.pokeLift && poke < 0.5 ? 2.2 * Math.sin((1 - 2 * poke) * Math.PI) : 0; }
      // bodyček: hůl k tělu
      if (chk > 0) { bo[0] = lerp(bo[0], fx * 1.8 + lx * p.hand * 1.2, chk); bo[1] = lerp(bo[1], fy * 1.8 + ly * p.hand * 1.2, chk); bo[2] = lerp(bo[2], 1.6, chk); }
      // v klidu občas ťukne holí o led
      if (!p.carry && !ready && spd < 0.15 && !wind && !poke) bo[2] += Math.pow(Math.max(0, Math.sin(t * 3.1 + this.phase * 3)), 16) * 0.55;
    }
    // nápřah: čepel jde hned obloukem dozadu a nahoru až k rameni (jen vzhled; hra počítá čepel v bladeOffset), při úderu se stejnou cestou vrací
    if (wind > 0 && !down) { const k0 = clamp(wind * 1.5, 0, 1), k = k0 * k0 * (3 - 2 * k0), fx = Math.cos(p.dir), fy = Math.sin(p.dir), f = lerp(2.8, -2.7, k), l = p.hand * (0.9 + 2.5 * Math.sin(k * Math.PI / 2)); bo[0] = fx * f - fy * l; bo[1] = fy * f + fx * l; bo[2] = 3.8 * Math.pow(k, 1.4); }
    // dokončení střely: hůl jde vysoko dopředu přes tělo
    const ftk = p.shotFT > 0 ? clamp(p.shotFT / (p.shotSlap ? 0.5 : 0.32), 0, 1) : 0;
    if (ftk > 0) {
      // protažení střely ve směru, kam puk letí: čepel od ledu rychle vpřed a nahoru, pak zpět (bekhend níž)
      const u = 1 - ftk, k = Math.sin(clamp(u / 0.3, 0, 1) * Math.PI * 0.5) * clamp((1 - u) / 0.45, 0, 1) * (p.shotSlap ? 1 : 0.75);
      const a = aimA(p.actDir), fx = Math.cos(a), fy = Math.sin(a), hi = (p.shotSlap ? 3.4 : 2.2) * (p.shotBh ? 0.5 : 1) * clamp(u / 0.3, 0, 1);
      bo[0] = lerp(bo[0], fx * 4.6 + fy * p.hand * 0.5, k); bo[1] = lerp(bo[1], fy * 4.6 - fx * p.hand * 0.5, k); bo[2] = lerp(bo[2], hi, k);
      rotAxis(B.Spine1, UPV, -p.hand * k * 0.25);
    }
    this.stick.visible = this.root.visible && !(p.noStick > 0);   // zlomená hůl: hráč je chvíli bez ní
    const heel = new THREE.Vector3(O.x + bo[0], bo[2] + 0.1, O.z - bo[1]);
    const H = wpos(B.Hips);
    const topSide = -p.hand; // horní ruka je na opačné straně než čepel
    // horní ruka drží konec hole u boku těsně před tělem (hůl tak vychází dlouhá a položená, ne krátká a strmá)
    const pk1 = !p.carry && !down ? Math.sin(clamp(poke, 0, 1) * Math.PI) : 0;   // vypíchnutí jednou rukou: horní ruka se natáhne daleko před tělo
    // sprint bez puku (silný rozjezd): hokejka jen v horní ruce a obě paže střídavě máchají do stran a nahoru, vždy ta na opačné straně než odrazová noha;
    // jinak obě ruce na holi před tělem (při jízdě v předklonu jsou ruce pod rameny, ne u boků). fa = plynulý přechod mezi obojím
    const freeArm = !p.carry && !down && spd > 0.3 && (pw > 0.75 || (p.turbo && spd > 0.5)) && br < 0.1 && wind === 0 && poke === 0 && ftk === 0 && !ready;
    this.sFree = (this.sFree || 0) + ((freeArm ? clamp((pw - 0.6) / 0.4, p.turbo ? 0.8 : 0.4, 1) : 0) - (this.sFree || 0)) * K(freeArm ? 5 : 9); const fa = this.sFree;
    const tA = topSide > 0 ? B.LeftArm : B.RightArm;
    const [bA, bF, bH] = topSide > 0 ? [B.RightArm, B.RightForeArm, B.RightHand] : [B.LeftArm, B.LeftForeArm, B.LeftHand];
    const dn = new THREE.Vector3(0, -1, 0);
    if (cs && cs.w > 0.5) { const pm = cs.clip === 'pump'; this.placeStick(J(0.5, pm ? 1.1 : p.hand * 1.1, 0.1), wpos(pm ? B.LeftHand : bH), F.clone(), F); return; }   // (při pumpování drží hůl levá ruka, pravá pumpuje)   // oslava: ruce podle klipu, hůl opřená o led u ruky (jinak by zůstala ležet tam, kde byla naposled)
    // Úchop: hokejka má stálou délku Ls. Horní ruka drží konec hole u boku (loket ohnutý, vzadu), spodní asi půl metru níž; obě ruce hůl opravdu svírají.
    const u = this.fsc * this.hScale, Ls = 4.75 * u, S1 = wpos(tA), hvy = heel.y, free = wind > 0.12 || ftk > 0 || (!p.carry && !poke && !take && !(swipe > 0) && !(p.passFT > 0));   // free: čepel smí jinam, než počítá hra (jen vzhled)
    const sF = (S1.x - O.x) * F.x + (S1.z - O.z) * F.z, sL = (S1.x - O.x) * Lv.x + (S1.z - O.z) * Lv.z, act = Math.max(clamp(wind * 3, 0, 1), ftk, chk, p.scrum || down ? 1 : 0);
    const hF = (heel.x - O.x) * F.x + (heel.z - O.z) * F.z, hL = (heel.x - O.x) * Lv.x + (heel.z - O.z) * Lv.z, soT = Math.max(0, Math.sin(ph) * topSide) * fa, snT = Math.sin(ph) * topSide * fa;
    let gL = sL + topSide * (0.2 - 0.32 * (1 - (this.sCap || 0) * wBal) + 0.25 * soT) * u, gY = S1.y - (0.78 + 0.32 * (1 - mvk) - 0.3 * soT) * u, gF;
    { // z polohy čepele a délky hole vyjde, jak daleko vpředu je horní ruka; puk u nohou = ruka výš a dozadu, puk daleko = natažená paže
      const H1 = wpos(B.Hips), H2 = wpos(B.Spine2), tY = clamp((gY - H1.y) / (H2.y - H1.y), 0, 1), lo = (lerp(H1.x, H2.x, tY) - O.x) * F.x + (lerp(H1.z, H2.z, tY) - O.z) * F.z + 0.8 * u /* ruka před dresem, ne v něm */, hi = sF + (0.45 + 0.35 * snT + 1.1 * pk1 + (free ? 0 : 0.35)) * u, sq = (y) => { const d = Ls * Ls - (y - hvy) ** 2 - (hL - gL) ** 2; return d > 0 ? Math.sqrt(d) : 0; };
      gF = hF - sq(gY);
      if (gF < lo) {   // puk blízko: ruka zůstane před tělem a zvedne se k hrudi; když to nestačí, drží hůl o kousek níž a konec přečnívá (nikdy za zády)
        gF = lo; const d2 = Ls * Ls - (hF - gF) ** 2 - (hL - gL) ** 2; if (d2 > 0) gY = clamp(hvy + Math.sqrt(d2), gY, S1.y - 0.75 * u);
      } else if (gF > hi) gF = hi;
    }
    if (act > 0) {   // nápřah, dohmat, bodyček: ruka u pasu před tělem
      gF = lerp(gF, sF + (0.25 - wind * 0.35 + ftk * 0.75) * u, act); gL = lerp(gL, sL - topSide * (0.25 + 0.35 * ftk + 0.8 * wind) * u, act); gY = lerp(gY, S1.y - (0.95 - 0.25 * wind - 0.45 * ftk) * u, act);
    }
    { // ruka nesmí být nalepená u ramene (paže složená napůl): níž, loket pak má asi 90–110°
      const dF = gF - sF, dL = gL - sL, m2 = (1.22 * u) ** 2 - dF * dF - dL * dL; if (m2 > 0) gY = Math.min(gY, S1.y - Math.sqrt(m2)); }
    const gs = this.gs, kg = gs ? K(22) : 1, GT = this.gs = [gs ? lerp(gs[0], gF, kg) : gF, gs ? lerp(gs[1], gL, kg) : gL, gs ? lerp(gs[2], gY, kg) : gY];
    const g1 = O.clone().addScaledVector(F, GT[0]).addScaledVector(Lv, GT[1]).setY(GT[2]), pT = new THREE.Vector3(0, -0.3, 0).addScaledVector(Lv, topSide * 1.3).addScaledVector(F, -1.0 + 1.6 * Math.min(1, wind * 2));   // loket horní ruky dozadu a ven
    // čepel leží ve směru násady, jen mírně přivřená; puk je u jejího středu na straně, kam hráč jede
    const hx = heel.x - g1.x, hz = heel.z - g1.z, ha = Math.atan2(-hz, hx), ta = ha + p.hand * (p.carry && !wind ? 0.3 : 0.1), toe = new THREE.Vector3(Math.cos(ta), 0, -Math.sin(ta));
    if (p.carry && !wind && !poke) { const rel = angDiff(p.dir, ta), sd = clamp(rel / 0.35, -1, 1), na = ta - Math.PI / 2; heel.x -= toe.x * 0.5 + Math.cos(na) * 0.34 * sd; heel.z -= toe.z * 0.5 - Math.sin(na) * 0.34 * sd; }
    if (free) {
      const dy = g1.y - heel.y, hd = Math.hypot(hx, hz), need = Math.sqrt(Math.max(0.01, Ls * Ls - dy * dy));
      if (hvy < 0.8 && hd > 1e-3) { heel.x = g1.x + hx / hd * need; heel.z = g1.z + hz / hd * need; } else { heel.sub(g1).setLength(Ls).add(g1); if (heel.y < 0.1) { heel.y = 0.1; const q = Math.hypot(heel.x - g1.x, heel.z - g1.z) || 1, r = Math.sqrt(Math.max(0.01, Ls * Ls - (g1.y - 0.1) ** 2)) / q; heel.x = g1.x + (heel.x - g1.x) * r; heel.z = g1.z + (heel.z - g1.z) * r; } }   // ne pod led
    }
    if (!down && !cs) this.settle('b', heel, O, F, Lv, 0.6, K(p.carry ? 40 : 18)).setY(Math.max(0.1, heel.y));
    const sdir = new THREE.Vector3().subVectors(heel, g1), sl0 = sdir.length(); sdir.divideScalar(sl0);
    if (sl0 < Ls || free) { /* ruka na konci hole, případně o kousek níž */ } else g1.addScaledVector(sdir, Math.min(sl0 - Ls, 0.5 * u));   // čepel dál, než paže dosáhne: tělo se natáhne za ní
    const top = this.holdStick(topSide, g1, sdir, pT); if (!free) sdir.subVectors(heel, top).normalize();
    const sh = wpos(bA);
    if (pk1 > 0.15 && !p.scrum) {
      // spodní ruka pustí hůl a jde dozadu do strany pro rovnováhu
      const tgt = sh.clone().addScaledVector(Lv, -topSide * 0.9 * pk1).addScaledVector(F, -0.9 * pk1).add(new THREE.Vector3(0, -1.3, 0));
      ik2(bA, bF, bH, tgt, dn.clone().addScaledVector(F, -0.6).addScaledVector(Lv, -topSide * 0.7), this.L.upper, this.L.fore);
    } else if (p.scrum && !down) {
      // strkanice: spodní ruka drží soupeře za dres na hrudi a škube, hůl zůstává v horní ruce
      const tg = new THREE.Vector3(p.scrum.x, (4.25 + 0.25 * p.scrum.k) * this.fsc, -p.scrum.y).addScaledVector(F, -0.55).addScaledVector(Lv, -topSide * 0.35);
      ik2(bA, bF, bH, tg, dn.clone().addScaledVector(Lv, -topSide * 0.9), this.L.upper, this.L.fore);
    } else {
      // spodní ruka: co nejblíž 1,5 stopy pod horní, kam paže s mírně ohnutým loktem dosáhne; při sprintu hůl pustí a máchá (váha fa)
      const rch = (this.L.upper + this.L.fore) * 0.93 + 0.3 * u, w = sh.clone().sub(top), t0 = w.dot(sdir), pd = Math.sqrt(Math.max(0, w.lengthSq() - t0 * t0)), hw = Math.sqrt(Math.max(0, rch * rch - pd * pd));
      let td = clamp(clamp(1.4 * u, t0 - hw, t0 + hw), 0.85 * u, 2.1 * u); const nr = (1.4 * u) ** 2 - pd * pd; if (nr > 0 && Math.abs(td - t0) < Math.sqrt(nr)) td = clamp(t0 + Math.sqrt(nr), 0.85 * u, 2.4 * u);   // hůl u ramene (nápřah): ruka dál po násadě
      const arm = [bA, bF, bH], cap = arm.map((b) => b.quaternion.clone());
      this.holdStick(-topSide, top.clone().addScaledVector(sdir, td), sdir, new THREE.Vector3(0, -0.4, 0).addScaledVector(Lv, -topSide * 1.6).addScaledVector(F, -0.2));
      if (fa > 0.01) {   // volná paže: mírné máchání do strany (nejvýš k hrudi) smíchané s pohybem z videa, ať nelétá nad hlavu
        const hold = arm.map((b) => b.quaternion.clone()), sdB = -topSide, sn = Math.sin(ph) * sdB, so = Math.max(0, sn);
        bH.quaternion.copy(cap[2]);
        ik2(bA, bF, bH, sh.clone().addScaledVector(Lv, sdB * (0.35 + 0.5 * so)).addScaledVector(F, 0.3 + 0.55 * sn).add(new THREE.Vector3(0, -1.35 + 0.5 * so, 0)), new THREE.Vector3(0, -0.35, 0).addScaledVector(Lv, sdB * 1.5).addScaledVector(F, -0.4), this.L.upper, this.L.fore);
        if (this.sCap > 0.5) arm.forEach((b, k) => b.quaternion.slerp(cap[k], 0.3));
        const wf = Math.min(1, fa * 1.6); arm.forEach((b, k) => { _hq3.copy(b.quaternion); b.quaternion.copy(hold[k]).slerp(_hq3, wf); }); bA.updateMatrixWorld(true);
      }
    }
    this.placeStick(heel, heel.clone().addScaledVector(sdir, -clamp(heel.distanceTo(top) + 0.45 * u, free ? Ls * 0.85 : 0, Math.max(Ls, free ? 0 : heel.distanceTo(top)))), toe, F, false, clamp(1 - (hvy - 0.3) / 0.8, 0, 1));
  }
  // náhradník na střídačce / hráč na trestné lavici: sit 1 = sedí, 0 = stojí; při gólu svého týmu vstane a mává (cheer); lift = výška podlahy
  poseSit(p, t, O, F, Lv, J) {
    const B = this.b, ch = p.cheer || 0, st = clamp(p.sit, 0, 1) * (1 - 0.85 * ch), y0 = p.lift || 0, fs = this.fsc, ph = this.phase || 0;
    this.root.position.set(O.x, y0 + (-0.15 - 1.35 * st + 0.12 * ch * Math.abs(Math.sin(t * 7 + ph))) * fs, O.z); this.root.updateMatrixWorld(true);
    rotAxis(B.Hips, Lv, 0.1 + 0.12 * st);
    const fx = 0.2 + 1.25 * st, fL = J(fx, 0.5, 0), fR = J(fx, -0.5, 0); fL.y += y0; fR.y += y0;
    this.legs(fL, fR, F.clone().addScaledVector(Lv, 0.2), F.clone().addScaledVector(Lv, -0.2), 0.15, -0.15, F);
    for (const sd of [1, -1]) {
      const [A, Fa, Hd] = sd > 0 ? [B.LeftArm, B.LeftForeArm, B.LeftHand] : [B.RightArm, B.RightForeArm, B.RightHand], sh = wpos(A);
      const rest = sh.clone().addScaledVector(Lv, sd * 0.25).addScaledVector(F, 0.7 + 0.3 * st).add(new THREE.Vector3(0, -1.45, 0));
      const up = sh.clone().addScaledVector(Lv, sd * (0.6 + 0.25 * Math.sin(t * 9 + ph + sd))).addScaledVector(F, 0.3).add(new THREE.Vector3(0, 1.45 + 0.25 * Math.sin(t * 11 + ph), 0));
      ik2(A, Fa, Hd, rest.lerp(up, ch), new THREE.Vector3(0, -1, 0).addScaledVector(Lv, sd * 0.8).addScaledVector(F, -0.3), this.L.upper, this.L.fore);
    }
    this.stick.visible = false;
  }
  // ---------- vodní pólo: tělo pod hladinou, kraul, šlapání vody, hod ----------
  posePolo(p, t, O, F, Lv, J) {
    const B = this.b, G = this.goalie, spd = Math.min(1, (p.spdN || 0) / 9), ph = (p.stride || 0) * 2.2, wind = Math.min(1, p.windT || 0);
    const thr = Math.max(wind, p.shotFT > 0 ? p.shotFT / 0.5 : 0, p.passFT > 0 ? p.passFT / 0.3 : 0), sv = G && p.saveT > 0 ? 1 : 0;
    // při plavání leží tělo na vodě, jinak je venku jen hlava a ramena (při hodu a zákroku se vynoří)
    const up = Math.max(thr, sv) * 1.5 + (p.carry ? 0.25 : 0) + Math.sin(t * 2.4 + this.phase) * 0.12;
    this.root.position.set(O.x, -4.25 + up + 0.7 * spd, O.z); this.root.updateMatrixWorld(true);
    const lie = 1.15 * spd * (1 - Math.max(thr, sv));
    rotAxis(B.Hips, Lv, lie); rotAxis(B.Neck, Lv, -lie * 0.8);
    rotAxis(B.Hips, F, Math.sin(ph) * 0.25 * spd);
    const dn = new THREE.Vector3(0, -1, 0);
    for (const sd of [1, -1]) {
      const [A, Fa, Hd] = sd > 0 ? [B.LeftArm, B.LeftForeArm, B.LeftHand] : [B.RightArm, B.RightForeArm, B.RightHand];
      const sh = wpos(A), a = ph + (sd > 0 ? 0 : Math.PI), thrower = (p.hand >= 0) === (sd > 0);
      // kraul: paže krouží přes hladinu; v klidu hrabou pod vodou do stran
      let tgt = sh.clone().addScaledVector(F, Math.cos(a) * 2.0 * spd + 0.4).addScaledVector(Lv, sd * (0.5 + 0.9 * (1 - spd))).add(new THREE.Vector3(0, Math.max(-0.2, Math.sin(a)) * 1.3 * spd - 0.5 * (1 - spd) + Math.sin(t * 3 + sd) * 0.15, 0));
      if (thr > 0 && thrower) tgt = sh.clone().addScaledVector(F, wind > 0 ? -1.1 * wind : 1.6).addScaledVector(Lv, sd * 0.6).add(new THREE.Vector3(0, wind > 0 ? 1.9 : 0.9, 0));   // nápřah nad hlavu, pak švih
      if (sv) tgt = sh.clone().addScaledVector(Lv, sd * 1.5).addScaledVector(F, 0.4).add(new THREE.Vector3(0, 2.1, 0));
      else if (G && spd < 0.3 && !thr) tgt = sh.clone().addScaledVector(Lv, sd * 1.4).addScaledVector(F, 0.6).add(new THREE.Vector3(0, 0.5, 0));
      ik2(A, Fa, Hd, tgt, dn.clone().addScaledVector(F, -0.5).addScaledVector(Lv, sd * 0.6), this.L.upper, this.L.fore);
    }
  }
  // ---------- fotbal: běh, kop, skluz, brankář ----------
  // vzorek nasnímaného pohybu: dráha `key` v čase u (0–1), `loop` = cyklus; vrací [dopředu, do strany, nahoru] v délkách nohy
  mv(c, key, u, loop) {
    const a = c[key], n = c.n, k = a.length === n ? 1 : 3, x = loop ? ((u % 1) + 1) % 1 * n : clamp(u, 0, 1) * (n - 1), i = Math.floor(x), j = loop ? (i + 1) % n : Math.min(n - 1, i + 1), f = x - i, o = [];
    for (let q = 0; q < k; q++) o.push(a[i * k + q] + (a[j * k + q] - a[i * k + q]) * f);
    return o;
  }
  poseFoot(p, t, O, F, Lv, J) {
    const B = this.b, G = this.goalie, spd = Math.min(1, (p.spdN || 0) / 24), ph = (p.stride || 0) * 1.6 / this.fsc, wind = Math.min(1, p.windT || 0);
    const slide = p.slideT > 0, sv = G && p.saveT > 0 ? p.saveKind : 0, ready = G ? 1 - spd : 0;
    const kick = Math.max(p.shotFT > 0 ? p.shotFT / (p.shotSlap ? 0.5 : 0.32) : 0, p.passFT > 0 ? p.passFT / 0.3 : 0), kk = Math.sin(clamp(kick, 0, 1) * Math.PI);
    const tired = p.stamina != null ? 1 - clamp(p.stamina / 0.45, 0, 1) : 0;
    const lunge = p.lunge || 0;   // curling: výpad při odhodu kamene
    // nasnímaný běh a kop: chodidla, ruce a pánev jdou po drahách z motion capture, klouby dopočítá IK
    const MV = this.G.moves, Lg = this.L.thigh + this.L.shin, mvOn = MV && !G && !slide && lunge < 0.3;
    let mF = null, mH = null, mZ = 0; const fs = this.fsc, Lg1 = Lg / fs;
    if (mvOn) {
      const u = ph / TAU, kr = clamp((spd - 0.45) / 0.3, 0, 1), w = clamp((spd - 0.04) / 0.3, 0, 1), amp = 0.6 + 0.4 * spd;
      const S = (key, c3) => { const a = this.mv(MV.jog, key, u, true), b = this.mv(MV.run, key, u, true); return a.map((v, i) => v + (b[i] - v) * kr); };
      const foot = (q, sd) => { const r = lerp(sd * 0.42 / Lg, q[1], w); return [(q[0] - 0.13) * amp * w + 0.02, r, Math.max(0, q[2] - 0.045) * w]; };
      mF = [foot(S('fl'), 1), foot(S('fr'), -1)]; mH = [S('hl'), S('hr')]; mZ = (lerp(S('pz')[0], this.mv(MV.run, 'pz', u, true)[0], 0) - lerp(MV.jog.pz0, MV.run.pz0, kr)) * w;
      const wk = Math.max(wind, Math.min(1, kick * 4));
      if (wk > 0) {
        // kop: napřažení při držení, švih po uvolnění; klip je kopnutý pravou nohou, pro leváka se zrcadlí
        const K = MV.kick, uk = kick > 0 ? 0.32 + 0.68 * Math.pow(1 - clamp(kick, 0, 1), 0.6) : 0.08 + 0.2 * wind, mir = p.hand >= 0 ? (K.foot < 0) : (K.foot > 0);
        const g = (key) => { const q = this.mv(K, mir ? key[0] + (key[1] === 'l' ? 'r' : 'l') : key, uk); if (mir) q[1] = -q[1]; return q; };
        const kf = [g('fl'), g('fr')].map((q) => [q[0] - 0.13, q[1], Math.max(0, q[2] - 0.03)]), kh = [g('hl'), g('hr')];
        for (let i = 0; i < 2; i++) for (let c = 0; c < 3; c++) { mF[i][c] = lerp(mF[i][c], kf[i][c], wk); mH[i][c] = lerp(mH[i][c], kh[i][c], w > 0 ? wk : 1); }
        mZ = lerp(mZ, this.mv(K, 'pz', uk)[0] - K.pz[0], wk);
        mH.kick = wk;
      }
      mH.w = Math.max(w, mH.kick || 0);
    }
    this.root.position.set(O.x, mZ * Lg + fs * 0.15 - fs * (slide ? 2.0 : sv === 1 ? 1.0 : 0.1 + 0.2 * spd * (1 - lunge) + 0.32 * ready + 0.15 * wind + 1.75 * lunge), O.z);
    this.root.updateMatrixWorld(true);
    const lean = slide ? -0.95 : 0.06 + 0.32 * spd + 0.14 * ready + 0.1 * tired - 0.25 * kk;
    rotAxis(B.Hips, Lv, lean * 0.55);
    rotAxis(B.Hips, UPV, Math.sin(ph) * 0.14 * spd);
    if (sv === 2 || sv === 3) rotAxis(B.Hips, F, (sv === 2 ? -1 : 1) * 0.75);   // skok po míči do strany
    if (p.stagT > 0) rotAxis(B.Hips, F, Math.sin(p.stagT * 22) * 0.16 * (p.stagT / 0.4));
    const cs = this.cs; if (cs) this.applyClip(cs.clip, cs.frac, cs.w);
    for (const b of [B.Spine, B.Spine1, B.Spine2]) rotAxis(b, Lv, lean * 0.45 / 3 * (cs ? 1 - cs.w : 1));
    rotAxis(B.Neck, Lv, -lean * 0.4);
    // nohy: běžecký krok, stojná šířka podle postoje
    const sw = Math.sin(ph) * spd, cw = Math.cos(ph), st = 0.42 + 0.5 * ready;
    let fL = J(0.05 - 1.5 * sw, st, Math.max(0, cw) * 1.0 * spd), fR = J(0.05 + 1.5 * sw, -st, Math.max(0, -cw) * 1.0 * spd);
    // kop: noha u míče se napřáhne dozadu a švihne dopředu
    const kf = wind > 0 ? J(-1.7 * wind, p.hand * 0.5, 1.3 * wind) : kk > 0 ? J(0.5 + 2.2 * kk, p.hand * 0.5, 1.5 * kk) : null;
    if (kf) { if (p.hand >= 0) fL = kf; else fR = kf; }
    if (mF) { fL = J(mF[0][0] * Lg1, mF[0][1] * Lg1, mF[0][2] * Lg1); fR = J(mF[1][0] * Lg1, mF[1][1] * Lg1, mF[1][2] * Lg1); }
    if (slide) { fL = J(2.7, 0.4, 0.3); fR = J(1.3, -0.55, 0.1); }
    if (lunge > 0.3) { fL = J(1.5, 0.4, 0); fR = J(-2.5, -0.35, 0.05); }
    if (sv === 1) { fL = J(-0.2, 1.7, 0); fR = J(-0.2, -1.7, 0); }
    this.legs(fL, fR, F.clone().addScaledVector(Lv, 0.2), F.clone().addScaledVector(Lv, -0.2), 0.12, -0.12, F);
    if (cs && cs.w > 0.5) return;   // oslava gólu
    // ruce: při běhu proti nohám, brankář je má připravené od těla
    const dn = new THREE.Vector3(0, -1, 0);
    for (const sd of [1, -1]) {
      const [A, Fa, Hd] = sd > 0 ? [B.LeftArm, B.LeftForeArm, B.LeftHand] : [B.RightArm, B.RightForeArm, B.RightHand];
      const sh = wpos(A), a = sd > 0 ? sw : -sw;
      let tgt = sh.clone().addScaledVector(Lv, sd * 0.3).addScaledVector(F, 0.3 + 1.0 * a).add(new THREE.Vector3(0, -1.35 + 0.55 * Math.abs(a), 0));
      if (mH && mH.w > 0) { const h = mH[sd > 0 ? 0 : 1]; tgt.lerp(J(h[0] * Lg1, h[1] * Lg1, h[2] * Lg1 - (0.1 + 0.2 * spd)), mH.w); }
      if (G) tgt = sh.clone().addScaledVector(Lv, sd * (0.9 + 0.3 * ready)).addScaledVector(F, 0.9).add(new THREE.Vector3(0, -0.7 + ((sv === 2 && sd > 0) || (sv === 3 && sd < 0) ? 1.9 : sv === 1 ? -0.9 : 0), 0));
      if (slide) tgt = sh.clone().addScaledVector(Lv, sd * 0.9).addScaledVector(F, -0.8).add(new THREE.Vector3(0, -0.9, 0));
      if (lunge > 0.3) tgt = sd < 0 ? J(2.5, 0, 0.7) : sh.clone().addScaledVector(Lv, 1.2).add(new THREE.Vector3(0, -0.6, 0));   // pravá ruka drží kámen
      if (this.kit === 'curling' && !p.noBroom && !lunge) continue;   // ruce na koštěti (níže)
      if (fs !== 1 && !(mH && mH.w > 0)) tgt = sh.clone().add(tgt.sub(sh).multiplyScalar(fs));
      ik2(A, Fa, Hd, tgt, dn.clone().addScaledVector(F, -0.6).addScaledVector(Lv, sd * 0.5), this.L.upper, this.L.fore);
    }
    if (this.kit === 'curling') {
      // koště: hlavice na ledě (před hráčem, nebo tam, kam ukazuje / kde zametá), obě ruce na násadě
      const show = !p.noBroom && !lunge; this.stick.visible = this.root.visible && show;
      if (show) {
        const heel = p.broomAt ? new THREE.Vector3(p.broomAt[0], 0.08, -p.broomAt[1]) : J(2.3, -0.5, 0.08);
        const top = wpos(B.Spine2).addScaledVector(F, 1.0).add(new THREE.Vector3(0, -0.2, 0)), mid = top.clone().lerp(heel, 0.35);
        ik2(B.LeftArm, B.LeftForeArm, B.LeftHand, top, dn.clone().addScaledVector(Lv, 0.7), this.L.upper, this.L.fore);
        ik2(B.RightArm, B.RightForeArm, B.RightHand, mid, dn.clone().addScaledVector(Lv, -0.7), this.L.upper, this.L.fore);
        this.placeStick(heel, top, F.clone(), F, true); put(this.blade, heel, Lv);   // koště: násada + hlavice napříč
      }
    }
  }
  poseRef(p, t, O, F, Lv, J) {
    const B = this.b, spd = Math.min(1, (p.spdN || 0) / 24), ph = p.stride || 0;
    this.root.position.set(O.x, 0.15 - (0.2 + 0.35 * spd), O.z);
    this.root.updateMatrixWorld(true);
    rotAxis(B.Hips, Lv, 0.15 + 0.25 * spd);
    rotAxis(B.Hips, UPV, Math.sin(ph) * 0.12 * spd);
    for (const b of [B.Spine, B.Spine1, B.Spine2]) rotAxis(b, Lv, (0.05 + 0.2 * spd) / 3);
    rotAxis(B.Neck, Lv, -0.25 * spd);
    const sw = Math.sin(ph) * spd, cw = Math.cos(ph);
    const fL = J(0.1 - 0.75 * sw, 0.48 + 0.45 * Math.max(0, -sw), Math.max(0, cw) * 0.35 * spd);
    const fR = J(0.1 + 0.75 * sw, -0.48 - 0.45 * Math.max(0, sw), Math.max(0, -cw) * 0.35 * spd);
    this.legs(fL, fR, F.clone().addScaledVector(Lv, 0.2), F.clone().addScaledVector(Lv, -0.2), 0.12, -0.12, F);
    const H = wpos(B.Hips), dn = new THREE.Vector3(0, -1, 0), back = F.clone().negate();
    for (const side of [1, -1]) {
      const [A, Fa, Hd] = side > 0 ? [B.LeftArm, B.LeftForeArm, B.LeftHand] : [B.RightArm, B.RightForeArm, B.RightHand];
      const sh = wpos(A);
      let tgt = H.clone().addScaledVector(Lv, side * 0.85).addScaledVector(F, 0.35 + Math.sin(ph + (side > 0 ? Math.PI : 0)) * 0.5 * spd).add(new THREE.Vector3(0, -0.35, 0));
      if (side < 0 && p.arm === 1) tgt = sh.clone().add(new THREE.Vector3(0, 2.3, 0)).addScaledVector(Lv, -0.3);
      if (side < 0 && p.arm === 2) { const a = p.armDir || 0; tgt = sh.clone().add(new THREE.Vector3(Math.cos(a) * 2.2, 0.4, -Math.sin(a) * 2.2)); }
      if (side < 0 && p.arm === 3) tgt = sh.clone().addScaledVector(F, 1.9).add(new THREE.Vector3(0, -0.4, 0));
      ik2(A, Fa, Hd, tgt, p.arm && side < 0 ? back.clone() : dn.clone().addScaledVector(Lv, side * 0.5).addScaledVector(F, -0.4), this.L.upper, this.L.fore);
    }
  }
  poseGoalie(p, t, O, F, Lv, J) {
    // zákrok nabíhá a doznívá plynule (k), postoj se prohlubuje podle blízkosti puku, tělo i hlava puk sledují
    const B = this.b, sv = p.saveT > 0 ? p.saveKind : 0, pk = this.G.pkNow;
    const held = !!pk && pk.held === (p.ref || p), W = goaliePoseWeights(p.saveT, sv, held), k = W.k;
    const an = (p.ant || 0) * (1 - k) * (held ? 0 : 1), aL = p.antL || 0, aZ = p.antZ || 0;   // čtení střely před zásahem
    const bf = Math.max(W.butterfly, an * (aZ < 1.4 ? 0.7 : 0.2), held && (p.saveKind === 1 || p.saveKind === 4) ? (this.gCover || 0) * 0.85 : 0), kick = W.kick, sL = p.saveL || 0, sZ = p.saveZ || 0, ks = sL >= 0 ? 1 : -1;
    const near = p.near == null ? 0.6 : p.near, trk = p.trk || 0, dts = this.dtp || 0;
    this.gT = (this.gT || 0) + (trk - (this.gT || 0)) * Math.min(1, dts * 6); this.gN = (this.gN == null ? near : this.gN + (near - this.gN) * Math.min(1, dts * 3));
    const tr = this.gT, nr = this.gN, smooth = r => 1 - Math.exp(-dts * r);
    this.gCover = lerp(this.gCover || 0, W.cover, smooth(14)); const cover = this.gCover;
    // Pohyb do strany v postoji: jedna brusle tlačí, druhá klouže do směru jízdy.
    const vx = p.vx || 0, vy = p.vy || 0, lateral = -vx * Math.sin(p.dir) + vy * Math.cos(p.dir), forward = vx * Math.cos(p.dir) + vy * Math.sin(p.dir);
    const shift = clamp(lateral / 12, -1, 1) * (1 - bf) * (1 - cover), travel = clamp(forward / 14, -1, 1) * (1 - bf);
    const phase = (p.stride || 0) * 1.8, shuffle = Math.abs(shift) * Math.sin(phase), sway = shift * 0.13 + Math.sin(t * 2.2 + this.phase) * 0.012;
    const drop = lerp(0.65 + 0.32 * nr + Math.abs(shift) * 0.13, 1.76, bf) + cover * 0.3;
    this.root.position.set(O.x + Lv.x * shift * 0.2, 0.15 - drop, O.z + Lv.z * shift * 0.2);
    this.root.updateMatrixWorld(true);
    rotAxis(B.Hips, Lv, lerp(0.32 + 0.16 * nr, 0.15, bf) + cover * 0.16);
    rotAxis(B.Hips, F, sway - tr * 0.1 * (1 - bf) - ks * kick * 0.22);
    rotAxis(B.Hips, UPV, tr * 0.28 * (1 - bf));                       // natočení ramen za pukem
    for (const b of [B.Spine, B.Spine1, B.Spine2]) rotAxis(b, Lv, lerp(0.05, -0.02, bf));
    if (sv === 2 || sv === 3) rotAxis(B.Spine1, F, -ks * k * 0.2);  // úklon za rukou
    rotAxis(B.Neck, Lv, lerp(-0.3, -0.1, bf)); rotAxis(B.Head, Lv, -0.15 + cover * 0.28); rotAxis(B.Neck, UPV, tr * 0.45 * (1 - cover));
    // nohy: základní postoj → rozklek (betony do stran na ledě); vykopnutý beton míří tam, kam jde puk
    const st = 1.0 + 0.25 * nr, fL = J(0.1 - 0.22 * travel, st + shift * 0.4 + shuffle * 0.28, 0).lerp(J(-0.78, 2.05, 0), bf), fR = J(0.1 + 0.22 * travel, -st + shift * 0.4 - shuffle * 0.28, 0).lerp(J(-0.78, -2.05, 0), bf);
    if (kick > 0) (ks > 0 ? fL : fR).lerp(J(0.2, ks * clamp(Math.abs(sL) + 0.6, 2.2, 3.3), 0.05), kick);
    // Kolena míří dopředu a při rozkleku k ledu, betony se rozloží do stran.
    const poleL = F.clone().addScaledVector(Lv, -0.16).lerp(F.clone().addScaledVector(UPV, -1.35).addScaledVector(Lv, -0.3), bf).normalize(), poleR = F.clone().addScaledVector(Lv, 0.16).lerp(F.clone().addScaledVector(UPV, -1.35).addScaledVector(Lv, 0.3), bf).normalize();
    this.legs(fL, fR, poleL, poleR, lerp(0.35, 1.2, bf), lerp(-0.35, -1.2, bf), F);
    const H = wpos(B.Hips), down = new THREE.Vector3(0, -1, 0), up3 = (y) => new THREE.Vector3(0, y, 0);
    // ruce: lapačka vlevo, vyrážečka vpravo; při zákroku ruka vyjede přesně do dráhy puku
    const glove = H.clone().addScaledVector(F, 1.25).addScaledVector(Lv, 1.35 + 0.15 * nr).add(up3(0.55 + 0.15 * nr));
    const block = H.clone().addScaledVector(F, 1.3).addScaledVector(Lv, -1.15).add(up3(0.15));
    const hit = (side) => J(0.9, clamp(sL, side > 0 ? 0.3 : -2.6, side > 0 ? 2.6 : -0.3), clamp(sZ, 1.2, 4.6) + 0.25);
    if (an > 0 && aZ >= 1) (aL > 0 ? glove : block).lerp(J(0.9, clamp(aL, aL > 0 ? 0.3 : -2.6, aL > 0 ? 2.6 : -0.3), clamp(aZ, 1.2, 4.6) + 0.25), an * 0.45);
    if (sv === 2) glove.lerp(hit(1), W.catch);
    if (sv === 3) block.lerp(hit(-1), W.blocker);
    // Po chycení se lapačka stáhne k tělu a zůstane zavřená až do rozehrání.
    glove.lerp(H.clone().addScaledVector(F, 0.95).addScaledVector(Lv, 0.48).add(up3(0.52)), cover);
    block.lerp(H.clone().addScaledVector(F, 1.0).addScaledVector(Lv, -0.88).add(up3(0.1)), cover * 0.55);
    ik2(B.LeftArm, B.LeftForeArm, B.LeftHand, glove, down.clone().addScaledVector(Lv, 0.8), this.L.upper, this.L.fore);
    ik2(B.RightArm, B.RightForeArm, B.RightHand, block, down.clone().addScaledVector(Lv, -0.8), this.L.upper, this.L.fore);
    const bh = wpos(B.RightHand);
    const heel = J(1.65 + 0.22 * nr, -0.2 + shift * 0.2 + (kick > 0 && ks < 0 ? -0.75 * kick : 0), 0.12);   // hokejka kryje mezeru u vykopnutého betonu
    aimBone(B.RightHand, B.RightHandMiddle1, bh.clone().add(new THREE.Vector3().subVectors(heel, bh).normalize()));
    const pTop = bh.clone().lerp(heel, 0.55);
    seg(this.shaft, pTop, bh.clone().add(new THREE.Vector3(0, 0.3, 0)), F);
    seg(this.paddle, heel.clone().add(new THREE.Vector3(0, 0.1, 0)), pTop, F);
    put(this.blade, heel, Lv);
    if (this.full) this.placeFull(heel, bh.clone().add(new THREE.Vector3(0, 0.3, 0)), Lv, 1);
  }
}
