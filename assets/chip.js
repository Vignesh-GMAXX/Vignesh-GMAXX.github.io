/* The RV32I chip in 3-D, straight from its GDSII layout. WebGL 2, no libraries.

   chip-data.js holds every wire as a rectangle, one list for each drawn layer. Here each wire becomes
   a box, lit as metal, with vias where a wire ends on the layer above or below. Shadows are looked up
   in the layer masks themselves: a point is in shade if the ray to the light passes through metal.

   A scene is a plain object (see REST); home.js moves between them as the page scrolls.
   If anything needed is missing, Chip.start() resolves to null and the page stays as it is. */
(function () {
  "use strict";

  const LAYERS = { rail: 0, down: 1, across: 2, upper: 3, strap: 4, cell: 5, bond: 6, name: 7 };
  const N = 8;
  const MID = 386, PX = 0.01;                      // the picture is 772 pixels square; one pixel is a hundredth of a unit
  const PITCH = 7.94;                              // from one die to the next on the wafer

  /* bottom and top of each layer when the chip is whole */
  const Z = [[.02, .042], [.075, .098], [.13, .153], [.185, .212], [.25, .29], [.0, .05], [.05, .078], [.46, .565]];
  const LIFT = [0, 1, 2, 3, 4, 0, 0, 5];           // how many gaps a layer rises when they separate

  const REST = {
    eye: [0, -4.6, 4.1], at: [0, .05, 0], fov: 33, roll: 0, shift: [0, 0],
    gap: 0, drawn: 0, name: 1, grow: 1, wafer: 0, near: 1,
    alone: 0, light: [-.35, .55, .76], sweep: 0, focus: 6.1, blur: .5, glow: 1, dim: 0, pulse: 1, hot: -1
  };

  /* ------------------------------------------------------------ shaders */

  const COMMON = `#version 300 es
precision highp float; precision highp sampler2D;
`;

  const BOX_V = COMMON + `
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNor;
layout(location=2) in vec4 iBox;            // centre x, y and half sizes
layout(location=3) in vec4 iInf;            // lower layer, upper layer, is a via, seed
uniform mat4 uVP;
uniform float uLo[8], uHi[8], uShow[8];
uniform float uGrow, uName;
out vec3 vP; out vec3 vN; out vec2 vL;
flat out vec2 vH; flat out vec4 vI;
void main() {
  int a = int(iInf.x + .5), b = int(iInf.y + .5);
  bool via = iInf.z > .5;
  float seed = iInf.w;
  float z0 = via ? uHi[a] : uLo[a], z1 = via ? uLo[b] : uHi[a];
  vec2 c = iBox.xy, h = iBox.zw;
  float show = via ? min(uShow[a], uShow[b]) : uShow[a];
  float g = clamp((uGrow * 1.45 - seed * .45) , 0., 1.) * show;
  g = 1. - pow(1. - g, 3.);
  if (a == 7) {                              // the name settles onto the chip
    float n = clamp(uName * 1.6 - (c.x + 3.) / 6. * .5 - seed * .1, 0., 1.);
    n = 1. - pow(1. - n, 4.);
    float up = (1. - n) * 2.4;
    z0 += up; z1 += up; h *= step(.001, n);
  } else if (via) { h *= smoothstep(.75, 1., g); }
  else if (a == 5 || a == 6) { z1 = mix(z0, z1, g); }
  else if (h.x > h.y) { float x0 = c.x - h.x, x1 = c.x + h.x; if (seed > .5) x0 = mix(x1, x0, g); else x1 = mix(x0, x1, g); c.x = .5 * (x0 + x1); h.x = .5 * (x1 - x0); }
  else { float y0 = c.y - h.y, y1 = c.y + h.y; if (seed > .5) y0 = mix(y1, y0, g); else y1 = mix(y0, y1, g); c.y = .5 * (y0 + y1); h.y = .5 * (y1 - y0); }
  vec3 p = vec3(c + aPos.xy * h, mix(z0, z1, aPos.z));
  if (h.x * h.y == 0.) p = vec3(0., 0., -99.);
  vP = p; vN = aNor; vL = aPos.xy; vH = h; vI = iInf;
  gl_Position = uVP * vec4(p, 1.);
}`;

  /* light, metal and shade, shared by the boxes and the ground */
  const LIGHT = `
uniform vec3 uEye, uKey, uFogC;
uniform float uLo[8], uHi[8], uShow[8];
uniform float uTime, uDrawn, uDay, uSweep, uFog, uFocus, uBlur, uDim, uPulse, uNear, uHot;
uniform sampler2D uMask;                    // vertical, horizontal, upper with straps, name
const float PXU = 100.;                     // texels to a unit
vec2 uvOf(vec2 p) { return vec2(p.x, -p.y) / 7.72 + .5; }
float hash(float n) { return fract(sin(n * 127.1) * 43758.5453); }
vec4 maskAt(vec2 p, float lod) {
  vec2 u = uvOf(p);
  vec2 e = step(vec2(0.), u) * step(u, vec2(1.));
  return textureLod(uMask, u, lod) * e.x * e.y;
}
/* how much of the key light gets through the metal above */
float shade(vec3 p, int layer) {
  float s = 1.;
  vec2 k = uKey.xy / max(uKey.z, .25);
  for (int j = 0; j < 4; j++) {
    int l = j == 0 ? 1 : j == 1 ? 2 : j == 2 ? 3 : 7;
    float dz = uLo[l] - p.z;
    if (l <= layer || dz <= 0.) continue;
    float lod = clamp(log2(1. + dz * PXU * .34), 0., 7.);
    float m = maskAt(p.xy + k * dz, lod)[j] * uShow[l];
    s *= 1. - m * (.86 / (1. + dz * .55));
  }
  return s;
}
float open(vec3 p, int layer) {
  vec4 m = maskAt(p.xy, 3.2);
  float s = 1.;
  if (layer < 1) s *= 1. - .34 * m.r * uShow[1] / (1. + 9. * max(uLo[1] - p.z, 0.));
  if (layer < 2) s *= 1. - .42 * m.g * uShow[2] / (1. + 6. * max(uLo[2] - p.z, 0.));
  if (layer < 3) s *= 1. - .42 * m.b * uShow[3] / (1. + 5. * max(uLo[3] - p.z, 0.));
  if (layer < 7) s *= 1. - .5 * maskAt(p.xy, 4.6).a * uShow[7] / (1. + 1.4 * max(uLo[7] - p.z, 0.));
  return s;
}
/* a dark studio: one soft box that moves, a strip that sweeps, a low cool rim and very little else */
vec3 room(vec3 r, float rough, float bulb) {
  float d = dot(r, uKey);
  float w = .05 + rough * .42;
  vec3 lamp = bulb * vec3(1., .94, .86) * (smoothstep(.965 - w * .8, .995 + w * .05, d) * mix(.98, .55, rough) + pow(max(d, 0.), 7.) * .13);
  float t = (r.x * .82 + r.y * .38 - uSweep) / (.055 + rough * .3);
  vec3 strip = vec3(.90, .96, 1.) * exp(-t * t) * smoothstep(.0, .55, r.z) * mix(.62, .26, rough);
  vec3 rim = vec3(.16, .36, 1.) * pow(max(1. - abs(r.z), 0.), 2.5) * smoothstep(-.4, .9, -r.x - .2 * r.y) * .9;
  vec3 warm = vec3(1., .52, .2) * pow(max(1. - abs(r.z), 0.), 3.) * smoothstep(.1, .95, r.x) * .45;
  vec3 sky = mix(vec3(.010, .013, .022), vec3(.055, .066, .092), smoothstep(-.2, 1., r.z));
  vec3 night = lamp + strip + rim + warm + sky;
  vec3 day = lamp * .5 + strip * .55 + mix(vec3(.42, .46, .53), vec3(.98, .985, 1.), smoothstep(-.35, .85, r.z));
  return mix(night, day, uDay);
}
/* tone curve that keeps the colour of the metals (after the Khronos neutral one) */
vec3 tone(vec3 c) {
  c = max(c, 0.);
  float x = min(c.r, min(c.g, c.b)), off = x < .08 ? x - 6.25 * x * x : .04;
  c -= off * .6;
  float pk = max(c.r, max(c.g, c.b));
  if (pk > .72) { float d = 1. - .72, q = 1. - d * d / (pk + d - .72); c *= q / pk; c = mix(c, vec3(q), 1. - 1. / (.12 * (pk - q) + 1.)); }
  return pow(clamp(c, 0., 1.), vec3(1. / 2.2));
}
vec3 film(float cosv, float d) { return .5 + .5 * cos(6.2832 * (d * cosv * vec3(1., 1.23, 1.52) + vec3(0., .1, .22))); }
vec4 finish(vec3 col, vec3 p) {
  float dist = length(p - uEye);
  float f = 1. - exp(-pow(max(dist - uFog * .55, 0.) / uFog, 1.6) * 1.35);
  col = mix(col, uFogC, clamp(f, 0., 1.));
  col = mix(col, uFogC, uDim);
  float coc = clamp(abs(1. - uFocus / max(dist, .01)) * uBlur * 2.2, 0., 1.);
  return vec4(col, coc);
}
`;

  const BOX_F = COMMON + LIGHT + `
in vec3 vP; in vec3 vN; in vec2 vL;
flat in vec2 vH; flat in vec4 vI;
uniform sampler2D uRing;
out vec4 o;
const vec3 F0[8] = vec3[8](vec3(.15,.27,.62), vec3(.72,.84,.92), vec3(.98,.47,.30), vec3(1.,.68,.22), vec3(1.,.66,.24), vec3(.34,.33,.40), vec3(.93,.92,.90), vec3(.97,.95,.92));
const float RO[8] = float[8](.46, .34, .32, .28, .26, .5, .3, .22);
const vec3 INK[8] = vec3[8](vec3(0.,.447,.925), vec3(0.,.996,.996), vec3(.996,.635,.996), vec3(.996,.996,0.), vec3(.996,.996,0.), vec3(.6,0.,.9), vec3(.6,0.,.9), vec3(1.));
void main() {
  int a = int(vI.x + .5);
  bool via = vI.z > .5;
  float seed = vI.w;
  vec3 n = normalize(vN), v = normalize(uEye - vP);
  float day = uDay;

  /* as drawn: flat layer colours, straps hatched the way the layout editor shows them */
  vec3 ink = INK[a];
  if (day > .5) ink = a == 1 ? vec3(0., .62, .70) : a == 2 ? vec3(.80, .22, .72) : (a == 3 || a == 4) ? vec3(.80, .58, 0.) : a == 0 ? vec3(.07, .33, .85) : ink;
  vec3 paper = mix(vec3(0., 0., .004), vec3(.93, .94, .955), day);
  vec3 flatc = ink;
  if (a == 4) {
    vec2 q = vP.xy * PXU; vec2 e = (1. - abs(vL)) * vH * PXU;
    float w = fwidth(q.x) + fwidth(q.y);
    float line = 1. - smoothstep(1. - w * .5, 1. + w * .5, min(e.x, e.y));
    float dg = abs(fract((q.x - q.y) / 8.) - .5) * 8.;
    line = max(line, 1. - smoothstep(.55 - w * .5, .55 + w * .5, dg));
    line = mix(line, .5, smoothstep(1.2, 3.5, w));
    flatc = mix(paper, ink, line);
  }
  if (a == 5 || a == 6) {
    vec2 u = uvOf(vP.xy);
    flatc = texture(uRing, u).rgb;
    if (day > .5) flatc = mix(vec3(.93, .94, .955), flatc * vec3(.72, .66, .9), clamp(max(flatc.r, max(flatc.g, flatc.b)) * 1.1, 0., 1.));
  }
  if (via) flatc = mix(vec3(1.), vec3(.1), day);
  flatc *= n.z > .5 ? 1. : .62;

  /* as made: metal */
  vec3 f0 = F0[a]; float rough = RO[a];
  if (via) { f0 = vec3(.62, .60, .58); rough = .4; }
  float px = fwidth(vP.x) + fwidth(vP.y) + fwidth(vP.z);
  if (n.z > .5) {
    if (a == 7) {
      float k = .01;
      vec2 g = vec2(maskAt(vP.xy + vec2(k, 0.), 1.5).a - maskAt(vP.xy - vec2(k, 0.), 1.5).a, maskAt(vP.xy + vec2(0., k), 1.5).a - maskAt(vP.xy - vec2(0., k), 1.5).a);
      n = normalize(vec3(-g * 1.15, 1.));
      float brush = hash(floor(vP.y * 700.)) - .5;                       // a fine grain along the metal
      n.y += brush * .05 * (1. - smoothstep(.002, .012, px));
    } else if (a == 5) {
      vec3 t = texture(uRing, uvOf(vP.xy)).rgb;
      float m = dot(t, vec3(.34));
      f0 = mix(vec3(.16, .15, .24), mix(vec3(.86, .74, .55), t, .35), m);
      rough = mix(.62, .32, m);
    } else {
      float r = min(.0034, .42 * min(vH.x, vH.y));
      vec2 e = (1. - abs(vL)) * vH;
      vec2 bend = sign(vL) * smoothstep(r, 0., e) * (1. - smoothstep(r * .5, r * 3., px));
      n = normalize(vec3(bend * .9 + (vec2(hash(seed * 91.7), hash(seed * 37.3)) - .5) * .075, 1.));
    }
  }
  float nv = max(dot(n, v), .001);
  vec3 F = f0 + (1. - f0) * pow(1. - nv, 5.);
  vec3 r = reflect(-v, n);
  float sh = n.z > .5 ? shade(vP, a) : mix(.55, 1., shade(vP, a)) * (dot(n, uKey) > 0. ? 1. : .5);
  float ao = open(vP, a);
  if (n.z < .5) { float up = clamp((vP.z - uLo[a]) / max(uHi[a] - uLo[a], .001), 0., 1.); ao *= mix(.35, .9, up); }
  float soft = max(dot(n, uKey), 0.);
  vec3 c = F * room(r, rough, a == 7 ? .34 : .8) * mix(.32, 1., sh) * ao;
  c += f0 * soft * sh * mix(.11, .34, day) * vec3(1., .95, .88) + f0 * ao * mix(.02, .22, day);

  /* a few wires carry something */
  if (!via && a < 4 && a != 0) {
    float s = vH.x > vH.y ? vP.x : vP.y;
    float on = step(.86, hash(seed * 7.13));
    float speed = mix(.5, 1.3, hash(seed * 3.7)) * (hash(seed * 5.1) > .5 ? 1. : -1.);
    float ph = fract(s * .32 - uTime * speed * .32 + seed * 9.);
    float beat = pow(ph, 26.) * on * uPulse;
    c += mix(vec3(1., .72, .16), vec3(.75, .9, 1.), step(.5, hash(seed * 11.))) * beat * mix(5.5, 1.2, day);
  }
  if (a == 7) c = c * 1.05 + f0 * .035;
  if (uHot >= 0. && !via) c *= abs(float(a) - uHot) < .6 ? 1.35 : .72;

  vec3 col = mix(tone(c), flatc, uDrawn);
  if (uHot >= 0. && uDrawn > .5) col = mix(uFogC, col, abs(float(a) - uHot) < .6 ? 1. : .6);
  o = finish(col, vP);
}`;

  const GROUND_V = COMMON + `
layout(location=0) in vec2 aPos;
uniform mat4 uVP; uniform float uFar;
out vec3 vP;
void main() { vP = vec3(aPos * uFar, 0.); gl_Position = uVP * vec4(vP, 1.); }`;

  /* the oxide under the wires, and every other die on the wafer */
  const GROUND_F = COMMON + LIGHT + `
in vec3 vP;
uniform sampler2D uDie; uniform float uWafer, uRadius, uAlone;
out vec4 o;
vec3 bump(vec3 x) { return max(1. - x * x, 0.); }
vec3 spectrum(float w) { float x = (w - .40) / .30; return bump(vec3(4.) * (x - vec3(.80, .50, .22))); }
void main() {
  vec3 v = normalize(uEye - vP), n = vec3(0., 0., 1.);
  float R = length(vP.xy), px = fwidth(vP.x) + fwidth(vP.y);
  vec2 cell = floor(vP.xy / ${PITCH} + .5), q = vP.xy - cell * ${PITCH};
  bool home = abs(cell.x) + abs(cell.y) < .5;
  float inside = step(max(abs(q.x), abs(q.y)), 3.86);
  vec3 r = reflect(-v, n);

  /* bare oxide with a thin-film tint */
  float nv = max(v.z, .001);
  float thick = .86 + .05 * sin(vP.x * 1.1 + vP.y * .7) + .04 * sin(vP.y * 1.9 - vP.x * .5);
  vec3 tint = film(sqrt(1. - (1. - nv * nv) / 2.13), thick);
  vec3 f0 = mix(vec3(.035, .04, .06), tint * .10, .6);
  vec3 F = f0 + (1. - f0) * pow(1. - nv, 5.) * .5;
  float sh = home ? shade(vP, -1) : 1., ao = home ? open(vP, -1) : 1.;
  vec3 c = F * room(r, .22, 1.) * mix(.4, 1., sh) * ao + tint * .006 * ao;
  if (uDay > .5) c = mix(vec3(.80, .82, .86), tint, .07) * mix(.55, 1., sh) * mix(.6, 1., ao) * 1.05 + F * room(r, .3, 1.) * .15;
  vec3 paper = mix(vec3(0., 0., .004), vec3(.93, .94, .955), uDay);
  float edge = max(abs(q.x), abs(q.y));

  if (!home || uNear < .99) {                                            // neighbours are a picture of this die
    vec2 u = vec2(q.x, q.y) / 7.72 + .5;
    vec4 t = texture(uDie, u) * inside;
    vec3 lin = pow(t.rgb, vec3(2.2));
    vec3 other = lin * mix(.5, 1.05, uDay) + F * room(r, .3, 1.) * .35;
    other *= .6 + .8 * pow(max(dot(r, uKey), 0.), 2.);
    c = mix(c, other, (home ? 1. - uNear : 1.) * max(t.a, .2));
  }
  c *= mix(.35, 1., smoothstep(3.99, 3.9, edge));

  if (uWafer > 0.) {                                                     // lines this fine split light, as on a CD
    vec3 L = uKey; vec3 hv = L + v;
    float a = 0.; vec3 rain = vec3(0.);
    vec2 g = hv.xy;
    for (int i = 0; i < 2; i++) {
      float s = abs(i == 0 ? g.x : g.y), x = abs(i == 0 ? g.y : g.x);
      for (int k = 1; k < 5; k++) rain += spectrum(s * 2.1 / float(k)) * exp(-x * x * 26.) / float(k);
    }
    float s = length(g); for (int k = 1; k < 4; k++) rain += spectrum(s * 1.25 / float(k)) * .16;
    float die = mix(1., .72 + .28 * hash(cell.x * 17. + cell.y * 131.), .8);
    c = mix(c, c * .55 + rain * mix(.55, .4, uDay) * die * mix(.3, 1., inside), uWafer);
    c += vec3(1., .97, .92) * pow(max(dot(r, L), 0.), 2600.) * 1.6 * uWafer;
    float rimw = smoothstep(uRadius, uRadius - .5, R);
    c = mix(vec3(.16, .17, .2) + room(r, .3, 1.) * .3, c, rimw);
  }
  if (R > uRadius) discard;
  vec3 col = mix(tone(c), paper, home ? uDrawn : uDrawn * .999);
  if (uDrawn > 0. && home) { float l = 1. - smoothstep(0., px * 1.4, abs(edge - 3.84)); col = mix(col, vec3(.55), l * uDrawn * .7); }
  col = mix(col, uFogC, uAlone * (home ? smoothstep(3.95, 3.75, edge) * 0. + step(3.88, edge) : 1.));
  o = finish(col, vP);
}`;

  const QUAD_V = COMMON + `
const vec2 P[3] = vec2[3](vec2(-1.,-1.), vec2(3.,-1.), vec2(-1.,3.));
out vec2 u; void main() { vec2 p = P[gl_VertexID]; u = p * .5 + .5; gl_Position = vec4(p, 0., 1.); }`;

  /* half size: soften what is out of focus, gathering along a golden spiral */
  const BLUR_F = COMMON + `
in vec2 u; uniform sampler2D uSrc; uniform vec2 uPx; uniform float uMax; out vec4 o;
void main() {
  vec4 c = texture(uSrc, u); float own = c.a; vec3 s = c.rgb; float w = 1., k = own;
  float a = 0., r;
  for (int i = 1; i <= 26; i++) {
    r = sqrt(float(i) / 26.); a += 2.39996;
    vec4 t = texture(uSrc, u + vec2(cos(a), sin(a)) * r * uMax * uPx);
    float cover = smoothstep(r - .22, r + .08, min(t.a, max(own, t.a * .9)));
    vec3 lit = t.rgb * (1. + 2.2 * pow(max(max(t.r, t.g), t.b), 6.));       // bright points open into discs
    s += lit * cover; w += cover * (1. + 1.1 * pow(max(max(t.r, t.g), t.b), 6.)); k = max(k, t.a * cover);
  }
  o = vec4(s / w, k);
}`;

  const DOWN_F = COMMON + `
in vec2 u; uniform sampler2D uSrc; uniform vec2 uPx; uniform float uCut; out vec4 o;
void main() {
  vec3 c = texture(uSrc, u).rgb * 4.;
  c += texture(uSrc, u + uPx * vec2(1., 1.)).rgb + texture(uSrc, u + uPx * vec2(-1., 1.)).rgb + texture(uSrc, u + uPx * vec2(1., -1.)).rgb + texture(uSrc, u + uPx * vec2(-1., -1.)).rgb;
  c /= 8.;
  if (uCut > 0.) { float m = max(max(c.r, c.g), c.b); c *= smoothstep(uCut, 1., m); }
  o = vec4(c, 1.);
}`;

  const UP_F = COMMON + `
in vec2 u; uniform sampler2D uSrc; uniform vec2 uPx; out vec4 o;
void main() {
  vec3 c = vec3(0.);
  c += texture(uSrc, u + uPx * vec2(-2., 0.)).rgb + texture(uSrc, u + uPx * vec2(2., 0.)).rgb + texture(uSrc, u + uPx * vec2(0., 2.)).rgb + texture(uSrc, u + uPx * vec2(0., -2.)).rgb;
  c += 2. * (texture(uSrc, u + uPx).rgb + texture(uSrc, u - uPx).rgb + texture(uSrc, u + uPx * vec2(-1., 1.)).rgb + texture(uSrc, u + uPx * vec2(1., -1.)).rgb);
  o = vec4(c / 12., 1.);
}`;

  const LAST_F = COMMON + `
in vec2 u; uniform sampler2D uSrc, uSoft, uGlow; uniform float uT, uGl, uDay, uFlat; uniform vec2 uRes; uniform vec3 uFogC; out vec4 o;
float h(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
void main() {
  vec2 d = u - .5; float e = dot(d, d);
  vec4 c = texture(uSrc, u), s = texture(uSoft, u);
  vec2 ca = d * e * .010 * (1. - uFlat);
  c.r = texture(uSrc, u + ca).r; c.b = texture(uSrc, u - ca).b;
  float k = smoothstep(.03, .22, max(c.a, s.a * .95));
  vec3 col = mix(c.rgb, s.rgb, k);
  col += texture(uGlow, u).rgb * uGl * mix(1., .25, uDay);
  col = mix(col, uFogC, smoothstep(.18, .62, e) * mix(.6, .35, uDay) * (1. - uFlat));
  col += (h(u * uRes + fract(uT) * 61.) - .5) * mix(.028, .012, uDay);
  o = vec4(col, 1.);
}`;

  /* ------------------------------------------------------------ small maths */

  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const norm = (a) => { const l = Math.hypot(...a) || 1; return a.map((x) => x / l); };
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  function matrix(s, aspect) {
    const f = norm(sub(s.at, s.eye)), up0 = Math.abs(f[2]) > .9995 ? [0, 1, 0] : [0, 0, 1];
    let r = norm(cross(f, up0)), up = cross(r, f);
    if (Math.abs(f[2]) > .97) { r = norm(cross(f, [0, 1, 0])); up = cross(r, f); }
    if (s.roll) { const c = Math.cos(s.roll), n = Math.sin(s.roll), a = r.map((x, i) => x * c + up[i] * n); up = up.map((x, i) => x * c - r[i] * n); r = a; }
    const tall = aspect < 1 ? 1 : 1, t = 1 / Math.tan(s.fov * Math.PI / 360) * tall, n = .02, z = 900;
    const V = [r[0], up[0], -f[0], 0, r[1], up[1], -f[1], 0, r[2], up[2], -f[2], 0, -dot(r, s.eye), -dot(up, s.eye), dot(f, s.eye), 1];
    const P = [t / aspect, 0, 0, 0, 0, t, 0, 0, -s.shift[0], -s.shift[1], (z + n) / (n - z), -1, 0, 0, 2 * z * n / (n - z), 0];
    const M = new Float32Array(16);
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { let q = 0; for (let k = 0; k < 4; k++) q += P[k * 4 + j] * V[i * 4 + k]; M[i * 4 + j] = q; }
    return M;
  }

  /* ------------------------------------------------------------ unpacking */

  async function unpack() {
    const bin = Uint8Array.from(atob(window.CHIP_DATA), (c) => c.charCodeAt(0));
    const buf = await new Response(new Blob([bin]).stream().pipeThrough(new DecompressionStream("deflate-raw"))).arrayBuffer();
    const head = new Uint16Array(buf, 0, 9), W = head[0], H = head[1];
    let at = 18;
    const lists = [];
    for (let k = 0; k < 7; k++) {
      const n = head[2 + k], v = new Uint16Array(buf, at, n * 4);
      at += n * 8;
      const out = [];
      for (let i = 0; i < n; i++) out.push([v[i], v[n + i], v[2 * n + i], v[3 * n + i]]);
      lists.push(out);
    }
    return { W, H, lists, ring: new Uint8Array(buf, at, W * H) };
  }

  /* the name in the site's own typeface, on the layout grid: only right angles, as a mask shop wants it */
  function letters(lines, step, height) {
    const c = document.createElement("canvas"), g = c.getContext("2d", { willReadFrequently: true });
    const cell = 4, size = height / .72 / step * cell;
    const font = `800 ${size}px "Hubot Sans", "Arial Black", Arial, sans-serif`;
    c.width = 772 / step * cell; c.height = 772 / step * cell;
    const out = [];
    g.fillStyle = "#fff"; g.textBaseline = "alphabetic";
    const lead = height * 1.42;
    lines.forEach((word, li) => {
      g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, c.width, c.height);
      g.font = font; if ("fontStretch" in g) g.fontStretch = "expanded";
      const fit = 540 / step * cell / g.measureText(word).width;               // both words share one width
      g.setTransform(fit, 0, 0, 1, (772 - 540) / 2 / step * cell, c.height / 2);
      g.fillText(word, 0, 0);
      const d = g.getImageData(0, 0, c.width, c.height).data, nx = Math.floor(772 / step), ny = nx, on = new Uint8Array(nx * ny);
      for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) {
        let s = 0;
        for (let j = 0; j < cell; j++) for (let i = 0; i < cell; i++) s += d[((y * cell + j) * c.width + x * cell + i) * 4 + 3];
        on[y * nx + x] = s > 127 * cell * cell;
      }
      const base = (li - (lines.length - 1) / 2) * lead + height / 2 - 772 / 2 + MID;
      let open = new Map();
      for (let y = 0; y <= ny; y++) {
        const next = new Map();
        if (y < ny) for (let x = 0; x < nx;) {
          if (!on[y * nx + x]) { x++; continue; }
          let e = x; while (e < nx && on[y * nx + e]) e++;
          const k = x + ":" + e, o = open.get(k);
          if (o) { o[3] += step; next.set(k, o); open.delete(k); } else next.set(k, [x * step, y * step + base, (e - x) * step, step]);
          x = e;
        }
        open.forEach((o) => out.push(o));
        open = next;
      }
    });
    return out;
  }

  /* ------------------------------------------------------------ the engine */

  class Chip {
    constructor(canvas, gl) {
      this.canvas = canvas; this.gl = gl;
      this.scene = JSON.parse(JSON.stringify(REST));
      this.show = new Float32Array(N).fill(1);
      this.day = 0; this.fog = [.027, .031, .045]; this.radius = 300; this.css = [1, 1]; this.dead = false;
      /* a phone takes the graphics card away from a page in the background. What was on it is made again when it comes back */
      const on = document.documentElement.classList;
      canvas.addEventListener("webglcontextlost", (e) => { e.preventDefault(); this.dead = true; on.remove("gl"); });
      canvas.addEventListener("webglcontextrestored", () => {
        try { this.make(); this.portrait(); this.dead = false; on.add("gl"); dispatchEvent(new Event("resize")); } catch (e) { on.add("nogl"); }
      });
    }

    /* everything that lives on the graphics card */
    make() {
      this.w = this.h = 0; this.old = []; this.die = null;
      this.build(this.data, this.name);
      this.box = this.program(BOX_V, BOX_F); this.ground = this.program(GROUND_V, GROUND_F);
      this.blur = this.program(QUAD_V, BLUR_F); this.down = this.program(QUAD_V, DOWN_F); this.up = this.program(QUAD_V, UP_F); this.last = this.program(QUAD_V, LAST_F);
    }

    program(v, f) {
      const gl = this.gl, p = gl.createProgram();
      for (const [t, s] of [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]]) {
        const h = gl.createShader(t); gl.shaderSource(h, s); gl.compileShader(h); gl.attachShader(p, h);
        p["s" + t] = h;
      }
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
        throw new Error((gl.getShaderInfoLog(p["s" + gl.VERTEX_SHADER]) || "") + (gl.getShaderInfoLog(p["s" + gl.FRAGMENT_SHADER]) || "") + gl.getProgramInfoLog(p));
      }
      const u = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
      for (let i = 0; i < n; i++) { const a = gl.getActiveUniform(p, i).name; u[a.replace("[0]", "")] = gl.getUniformLocation(p, a); }
      return { p, u };
    }

    texture(w, h, data, o = {}) {
      const gl = this.gl, t = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
      if (o.mips) gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, o.mips ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, o.crisp ? gl.NEAREST : gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      const x = o.mips && gl.getExtension("EXT_texture_filter_anisotropic");
      if (x) gl.texParameterf(gl.TEXTURE_2D, x.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, gl.getParameter(x.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
      return t;
    }

    build(data, name) {
      const gl = this.gl, { W, H, lists, ring } = data, L = lists.concat([name]);
      /* boxes, top layer first so that hidden metal is never shaded */
      const box = [], put = (r, lo, hi, via) => box.push((r[0] + r[2] / 2 - MID) * PX, (MID - r[1] - r[3] / 2) * PX, r[2] / 2 * PX, r[3] / 2 * PX, lo, hi, via, Math.random());
      [7, 4, 3, 2, 1, 0, 6, 5].forEach((k) => L[k].forEach((r) => put(r, k, k, 0)));
      /* vias: where a wire stops on, or starts from, a wire of a neighbouring layer */
      const grid = new Map(), key = (x, y) => (y >> 4) * 64 + (x >> 4);
      const add = (k, r) => { for (let y = r[1]; y < r[1] + r[3] + 15; y += 16) for (let x = r[0]; x < r[0] + r[2] + 15; x += 16) { const q = k * 4096 + key(x, y); if (!grid.has(q)) grid.set(q, []); grid.get(q).push(r); } };
      L[2].forEach((r) => add(2, r));
      let vias = 0;
      const seen = new Set();
      [[1, 0], [3, 1]].forEach(([k, up]) => L[k].forEach((r) => {
        [[r[0], r[1]], [r[0], r[1] + r[3] - 1]].forEach(([x, y]) => {
          for (const h of grid.get(2 * 4096 + key(x, y)) || []) {
            if (x < h[0] - 1 || x > h[0] + h[2] || Math.abs(h[1] - y) > 3) continue;
            const id = x + ":" + h[1] + ":" + up;
            if (seen.has(id)) return;
            seen.add(id); vias++;
            put([x + .15, h[1] + .15, .7, .7], up ? 2 : 1, up ? 3 : 2, 1);
            return;
          }
        });
      }));
      L[1].forEach((r, i) => { if (i % 2) { const y = r[1] + 2 + (i * 7) % Math.max(1, r[3] - 3); if (y > 152 && y < 620) { put([r[0] + .15, y, .7, .7], 0, 1, 1); vias++; } } });
      L[4].forEach((r) => { for (let y = 176 + (r[0] * 7) % 40; y < 612; y += 74) { put([r[0] + r[2] / 2 - .5, y, 1, 1], 0, 4, 1); vias++; } });
      this.count = box.length / 8; this.vias = vias;

      const cube = [], face = (n, a, b) => {
        const q = (s, t) => { const p = [0, 0, 0]; const i = n.findIndex((x) => x); p[i] = n[i]; p[a] = s; p[b] = t; return [p[0], p[1], p[2] * .5 + .5, ...n]; };
        const f = n[0] + n[1] + n[2] > 0 ? 1 : -1, A = q(-1, -1), B = q(1, -1), C = q(1, 1), D = q(-1, 1);
        (f * (n[1] ? -1 : 1) > 0 ? [A, B, C, A, C, D] : [A, C, B, A, D, C]).forEach((v) => cube.push(...v));
      };
      face([0, 0, 1], 0, 1); face([1, 0, 0], 1, 2); face([-1, 0, 0], 1, 2); face([0, 1, 0], 0, 2); face([0, -1, 0], 0, 2);
      this.verts = cube.length / 6;
      this.vao = gl.createVertexArray(); gl.bindVertexArray(this.vao);
      const buf = (d) => { const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(d), gl.STATIC_DRAW); };
      buf(cube);
      gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 24, 0);
      gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 24, 12);
      buf(box);
      for (const [i, o] of [[2, 0], [3, 16]]) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 4, gl.FLOAT, false, 32, o); gl.vertexAttribDivisor(i, 1); }
      this.plane = gl.createVertexArray(); gl.bindVertexArray(this.plane);
      buf([-1, -1, 1, -1, -1, 1, 1, 1]);
      gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 8, 0);
      this.empty = gl.createVertexArray();

      const mask = new Uint8Array(W * H * 4), fill = (list, ch) => list.forEach(([x, y, w, h]) => {
        for (let j = Math.max(0, y | 0); j < Math.min(H, y + h); j++) for (let i = Math.max(0, x | 0); i < Math.min(W, x + w); i++) mask[(j * W + i) * 4 + ch] = 255;
      });
      fill(L[1], 0); fill(L[2], 1); fill(L[3], 2); fill(L[4], 2); fill(name, 3);
      this.mask = this.texture(W, H, mask, { mips: 1 });
      const pal = [[0, 0, 1], [0, 114, 236], [254, 254, 0], [152, 0, 230], [254, 162, 254], [160, 162, 0], [0, 254, 254], [198, 198, 198], [254, 20, 254], [140, 140, 166], [0, 226, 106], [216, 230, 254], [204, 204, 204], [254, 0, 0]];
      const rgb = new Uint8Array(W * H * 4);
      for (let i = 0; i < W * H; i++) { const c = pal[ring[i]]; rgb[i * 4] = c[0]; rgb[i * 4 + 1] = c[1]; rgb[i * 4 + 2] = c[2]; rgb[i * 4 + 3] = 255; }
      this.ring = this.texture(W, H, rgb, { mips: 1 });
    }

    targets(w, h) {
      const gl = this.gl;
      if (this.w === w && this.h === h) return;
      this.w = w; this.h = h;
      (this.old || []).forEach(([k, o]) => gl["delete" + k](o));
      this.old = [];
      const keep = (k, o) => { this.old.push([k, o]); return o; };
      const color = (tw, th) => {
        const t = keep("Texture", this.texture(tw, th, null)), f = keep("Framebuffer", gl.createFramebuffer());
        gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
        return { t, f, w: tw, h: th };
      };
      this.sharp = color(w, h);
      this.ms = keep("Framebuffer", gl.createFramebuffer());
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.ms);
      const n = Math.min(4, gl.getParameter(gl.MAX_SAMPLES));
      for (const [at, fmt] of [[gl.COLOR_ATTACHMENT0, gl.RGBA8], [gl.DEPTH_ATTACHMENT, gl.DEPTH_COMPONENT24]]) {
        const r = keep("Renderbuffer", gl.createRenderbuffer());
        gl.bindRenderbuffer(gl.RENDERBUFFER, r); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, n, fmt, w, h);
        gl.framebufferRenderbuffer(gl.FRAMEBUFFER, at, gl.RENDERBUFFER, r);
      }
      const half = (x, k) => Math.max(2, Math.round(x / k));
      this.half = color(half(w, 2), half(h, 2)); this.soft = color(half(w, 2), half(h, 2));
      this.glow = [4, 8, 16, 32].map((k) => color(half(w, k), half(h, k)));
      this.glowUp = [4, 8, 16].map((k) => color(half(w, k), half(h, k)));
    }

    uniforms(P, s, vp) {
      const gl = this.gl, u = P.u;
      const lo = new Float32Array(N), hi = new Float32Array(N);
      for (let i = 0; i < N; i++) { lo[i] = Z[i][0] + LIFT[i] * s.gap; hi[i] = Z[i][1] + LIFT[i] * s.gap; }
      const key = norm(s.light), set = (n, k, ...v) => { if (u[n]) gl["uniform" + k](u[n], ...v); };
      gl.uniformMatrix4fv(u.uVP, false, vp);
      set("uLo", "1fv", lo); set("uHi", "1fv", hi);
      const show = Float32Array.from(this.show); show[7] *= s.name > 0 ? 1 : 0;
      set("uShow", "1fv", show);
      set("uEye", "3fv", s.eye); set("uKey", "3fv", key); set("uFogC", "3fv", this.fog);
      set("uGrow", "1f", s.grow); set("uName", "1f", s.name); set("uTime", "1f", this.time % 1000); set("uDrawn", "1f", s.drawn);
      set("uDay", "1f", this.day); set("uSweep", "1f", s.sweep); set("uFog", "1f", s.fog || 13); set("uFocus", "1f", s.focus); set("uBlur", "1f", s.blur);
      set("uDim", "1f", s.dim); set("uPulse", "1f", s.pulse); set("uNear", "1f", s.near); set("uHot", "1f", s.hot);
      set("uWafer", "1f", s.wafer); set("uAlone", "1f", s.alone); set("uRadius", "1f", this.radius); set("uFar", "1f", Math.min(this.radius + 2, 400));
      [[this.mask, "uMask", 0], [this.ring, "uRing", 1], [this.die, "uDie", 2]].forEach(([t, n, i]) => {
        if (!u[n] || !t) return;
        gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, t); gl.uniform1i(u[n], i);
      });
    }

    world(s, vp) {
      const gl = this.gl;
      gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.enable(gl.CULL_FACE); gl.disable(gl.BLEND);
      gl.clearColor(...this.fog, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      if (s.near > .01) { gl.useProgram(this.box.p); this.uniforms(this.box, s, vp); gl.bindVertexArray(this.vao); gl.drawArraysInstanced(gl.TRIANGLES, 0, this.verts, this.count); }
      gl.disable(gl.CULL_FACE);
      gl.useProgram(this.ground.p); this.uniforms(this.ground, s, vp); gl.bindVertexArray(this.plane); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }

    pass(P, to, src, more) {
      const gl = this.gl;
      gl.bindFramebuffer(gl.FRAMEBUFFER, to ? to.f : null); gl.viewport(0, 0, to ? to.w : this.canvas.width, to ? to.h : this.canvas.height);
      gl.useProgram(P.p); gl.bindVertexArray(this.empty);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, src.t); gl.uniform1i(P.u.uSrc, 0);
      if (P.u.uPx) gl.uniform2f(P.u.uPx, 1 / src.w, 1 / src.h);
      if (more) more(P.u);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }

    /* a picture of the whole die from above, used for its neighbours */
    portrait() {
      const gl = this.gl, n = 1024;
      const t = this.texture(n, n, null, { mips: 1 }), f = gl.createFramebuffer(), d = gl.createRenderbuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
      gl.bindRenderbuffer(gl.RENDERBUFFER, d); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, n, n); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, d);
      gl.viewport(0, 0, n, n);
      const s = { ...JSON.parse(JSON.stringify(REST)), eye: [0, 0, 60], at: [0, 0, 0], fov: 2 * Math.atan(3.86 / 60) * 180 / Math.PI, name: 0, fog: 900, blur: 0, pulse: 0, sweep: .02, light: [-.1, .12, .98] };
      this.die = null; this.time = 0;
      this.world(s, matrix(s, 1));
      gl.bindTexture(gl.TEXTURE_2D, t); gl.generateMipmap(gl.TEXTURE_2D);
      gl.deleteFramebuffer(f); gl.deleteRenderbuffer(d);
      this.die = t;
    }

    draw(time) {
      if (this.dead) return;
      const gl = this.gl, c = this.canvas, s = this.scene, w = c.width, h = c.height;
      if (!w || !h) return;
      this.time = time;
      this.targets(w, h);
      const vp = this.vp = matrix(s, w / h);
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.ms); gl.viewport(0, 0, w, h);
      this.world(s, vp);
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, this.ms); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, this.sharp.f);
      gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
      gl.disable(gl.DEPTH_TEST);
      this.pass(this.blur, this.soft, this.sharp, (u) => gl.uniform1f(u.uMax, h * .022));
      this.pass(this.down, this.glow[0], this.sharp, (u) => gl.uniform1f(u.uCut, .8));
      for (let i = 1; i < 4; i++) this.pass(this.down, this.glow[i], this.glow[i - 1], (u) => gl.uniform1f(u.uCut, 0));
      let last = this.glow[3];
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
      for (let i = 2; i >= 0; i--) { this.pass(this.up, this.glow[i], last); last = this.glow[i]; }
      gl.disable(gl.BLEND);
      this.pass(this.last, null, this.sharp, (u) => {
        gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.soft.t); gl.uniform1i(u.uSoft, 1);
        gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, this.glow[0].t); gl.uniform1i(u.uGlow, 2);
        gl.uniform1f(u.uT, time); gl.uniform1f(u.uGl, .34 * s.glow * (1 - s.drawn)); gl.uniform1f(u.uDay, this.day); gl.uniform1f(u.uFlat, s.drawn);
        gl.uniform2f(u.uRes, w, h); gl.uniform3fv(u.uFogC, this.fog);
      });
    }

    /* where a point of the chip lands on the canvas, in CSS pixels */
    project(x, y, z) {
      const m = this.vp; if (!m) return null;
      const w = m[3] * x + m[7] * y + m[11] * z + m[15];
      return [(.5 + .5 * (m[0] * x + m[4] * y + m[8] * z + m[12]) / w) * this.css[0], (.5 - .5 * (m[1] * x + m[5] * y + m[9] * z + m[13]) / w) * this.css[1], w];
    }
    height(layer) { return Z[layer][1] + LIFT[layer] * this.scene.gap; }

    theme(day, fog) {
      this.day = day ? 1 : 0; this.fog = fog;
      if (this.die) this.gl.deleteTexture(this.die);
      this.portrait();
    }

    static async start(canvas, name) {
      try {
        if (!window.CHIP_DATA || !("DecompressionStream" in window)) return null;
        const gl = canvas.getContext("webgl2", { antialias: false, alpha: false, powerPreference: "high-performance", stencil: false, depth: false });
        if (!gl) return null;
        const c = new Chip(canvas, gl);
        c.data = await unpack();
        await window.fontsIn;
        c.name = letters(name, 1, 74);
        c.make();
        return c;
      } catch (e) {
        console.warn("The 3-D chip did not start:", e);
        return null;
      }
    }
  }

  window.Chip = Chip;
  Chip.REST = REST;
  Chip.LAYERS = LAYERS;
  Chip.matrix = matrix;
})();
