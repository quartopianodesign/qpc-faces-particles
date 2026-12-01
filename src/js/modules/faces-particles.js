/**
 * Faces Particles — i volti come nuvole di particelle WebGL2, in morphing allo scroll.
 *
 * Le particelle non seguono un'animazione scritta: sono una simulazione. Ognuna ha
 * posizione e velocità, vive nella GPU e a ogni frame viene attratta dal suo punto
 * nel volto, deviata da un campo di flusso e spinta via dal puntatore. Cambiare
 * volto vuol dire solo cambiare il punto che la attrae: il resto lo fa la fisica.
 *
 * La simulazione gira nel vertex shader con il transform feedback: lo shader legge
 * lo stato da un buffer e scrive quello nuovo in un altro, poi i due si scambiano.
 * JS a ogni frame passa solo qualche numero (avanzamento, tempo, puntatore).
 *
 * Ogni frame: 1. simulazione, 2. particelle su una texture, 3. composizione finale
 * con fondo, grana e canali RGB sfalsati.
 */

import { createTextReveal } from './text-reveal.js';

const clamp = (v, min, max) => Math.min(max, Math.max(min, v));
// resto sempre positivo: la posizione cresce senza fine, i volti si ripetono in cerchio
const wrap = (v, n) => ((v % n) + n) % n;

// attributi, uguali in tutti gli shader
const POS = 0, VEL = 1, FROM = 2, TO = 3, SEED = 4;
// stato di una particella: x, y, z, luminosità + velocità (7 float)
const STRIDE = 7 * 4;

const VERT_UPDATE = `#version 300 es
layout(location = 0) in vec4 aPos;    // x, y, z + luminosità
layout(location = 1) in vec3 aVel;
layout(location = 2) in vec3 aFrom;   // x, y, luminosità nel volto di partenza
layout(location = 3) in vec3 aTo;     // lo stesso nel volto di arrivo
layout(location = 4) in vec4 aSeed;   // 4 numeri a caso, fissi per particella
uniform float uT;         // 0 → 1 fra i due volti
uniform float uTime;
uniform float uStep;      // 1 = un frame a 60 fps
uniform float uSnap;      // 1 = dritti al punto di arrivo (movimento ridotto)
uniform vec3 uPointer;    // x, y nel quadrato del volto + forza
uniform vec2 uPointerVel;
uniform vec3 uBurst;      // x, y del click nel quadrato del volto + forza
uniform float uDrift;     // raggio dell'oscillazione a riposo, nel quadrato del volto
out vec4 vPos;
out vec3 vVel;

// campo di flusso senza divergenza (ABC flow): le particelle ci scorrono dentro
// senza ammassarsi, e costa tre seni e tre coseni
vec3 flow(vec3 p) {
  return vec3(sin(p.z) + cos(p.y), sin(p.x) + cos(p.z), sin(p.y) + cos(p.x)) * .5;
}

void main() {
  // il cambio attraversa il volto dall'alto in basso: ogni particella passa al nuovo
  // volto quando l'onda la raggiunge (più un ritardo suo, per sfrangiare il fronte)
  float delay = (.5 - aFrom.y * .5) * .55 + aSeed.x * .25;
  vec3 face = uT > delay ? aTo : aFrom;
  // il punto sta sul piano della foto: z serve solo al viaggio, dove il flusso
  // porta le particelle un po' avanti e indietro
  vec3 target = vec3(face.xy, 0.);
  // a riposo il volto respira: il punto di ogni particella gira piano attorno al suo
  // posto, con raggio, ritmo e fase suoi. Si sposta il punto e non la particella:
  // è la stessa attrazione di sempre a inseguirlo, quindi il moto resta morbido
  float beat = uTime * (.5 + aSeed.x * .7) + aSeed.w * 6.2832;
  target.xy += vec2(sin(beat), cos(beat * .83 + aSeed.y * 6.2832)) * uDrift * (.4 + aSeed.z * .6);

  vec3 pos = aPos.xyz;
  vec3 toTarget = target - pos;
  float dist = length(toTarget);

  // spinta verso il punto: più è lontano più corre, e arrivando rallenta da sola
  vec3 speed = toTarget / max(dist, 1e-5) * min(dist, 1.) * .038 * (.6 + aSeed.y * .35);
  // un po' della velocità di prima, piegata dal flusso: è ciò che fa allargare le curve
  vec3 carry = aVel * (.6 + aSeed.z * .05) * flow(pos * 1.7) * 1.2;
  vec3 push = carry + speed;

  // il flusso cambia la direzione, non la forza: in viaggio la scia serpeggia, e
  // all'arrivo (forza quasi zero) ci si ferma. Resta sempre più debole della spinta
  // (sotto 1 in lunghezza): se la superasse, le particelle non arriverebbero mai
  // Negli ultimi passi sparisce: la particella si posa esatta, e il volto resta nitido
  vec3 wiggle = flow(pos * 2.3 + uTime * .9 + aSeed.w * 6.) * .55 * smoothstep(0., .06, dist);
  vec3 vel = normalize(normalize(push + 1e-6) + wiggle) * length(push);

  // puntatore: scosta appena le particelle vicine e le trascina nel suo verso.
  // La spinta è piccola rispetto all'attrazione: il volto si increspa, non si apre
  vec2 away = pos.xy - uPointer.xy;
  float near = smoothstep(.16, 0., length(away)) * uPointer.z;
  vel.xy += (normalize(away + 1e-5) * .0009 + uPointerVel * .06) * near;

  // click: uno scoppio che disperde le particelle attorno al punto toccato, ognuna con
  // una forza sua. Dura pochi frame: poi l'attrazione le riporta a comporre il volto
  vec2 out2 = pos.xy - uBurst.xy;
  float blast = uBurst.z * exp(-dot(out2, out2) * 2.5) * (.3 + aSeed.y * 1.2);
  vel += vec3(normalize(out2 + 1e-5), aSeed.z - .5) * blast;

  vPos = vec4(pos + vel * uStep, mix(aPos.w, face.z, min(1., .08 * uStep)));
  vVel = vel;

  if (uSnap > .5) {
    vPos = vec4(target, face.z);
    vVel = vec3(0.);
  }
}`;

// il transform feedback non disegna niente, ma un fragment shader serve comunque
const FRAG_NONE = `#version 300 es
precision mediump float;
void main() {}`;

const VERT_PARTICLES = `#version 300 es
layout(location = 0) in vec4 aPos;
layout(location = 1) in vec3 aVel;
layout(location = 4) in vec4 aSeed;
uniform float uSize;    // px di una particella a riposo
uniform float uAlpha;
uniform vec2 uScale;    // dal quadrato del volto allo schermo
out vec3 vColor;

const vec3 REST = vec3(1., .96, .92);
// rosso, azzurro e giallo: sommandosi, dove si incontrano tornano luce chiara
const vec3 RGB[3] = vec3[3](vec3(1., .12, .18), vec3(0.0, 0.66, 1.0), vec3(1.0, 0.98, 0.0));

void main() {
  // un po' sopra il centro: sotto restano nome e ruolo.
  // In viaggio chi è più avanti (z) si sposta e si ingrandisce un poco: a riposo z è 0
  float persp = 1. / (1. - aPos.z * .4);
  gl_Position = vec4(aPos.xy * persp * uScale + vec2(0., .1), 0., 1.);

  // il colore viene dalla velocità: ferma è luce calda; in corsa ogni particella è
  // rossa, verde o blu (a sorte), e la nuvola in viaggio è un miscuglio dei tre
  float speed = clamp(length(aVel) * 170., 0., 1.);
  speed *= speed;
  float lum = aPos.w;
  // pulviscolo: granelli piccoli e di taglie diverse, più grossi solo in corsa
  gl_PointSize = uSize * (.55 + aSeed.x * .9) * persp * (1. + speed * aSeed.w * 1.2);
  vec3 color = mix(REST, RGB[int(aSeed.z * 2.999)], speed);
  vColor = color * (.06 + .94 * lum * lum) * uAlpha * (1. + speed * .5);
}`;

const FRAG_PARTICLES = `#version 300 es
precision mediump float;
in vec3 vColor;
out vec4 color;
void main() {
  // granello netto: pieno fin quasi al bordo, sfumato solo sull'ultimo tratto
  float d = length(gl_PointCoord - .5);
  color = vec4(vColor * smoothstep(.5, .32, d), 1.);
}`;

// triangolo che copre lo schermo, generato dall'indice del vertice: niente buffer
const VERT_SCREEN = `#version 300 es
out vec2 vUv;
void main() {
  vUv = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  gl_Position = vec4(vUv * 2. - 1., 0., 1.);
}`;

// highp: l'hash della grana lavora su coordinate in pixel, e in mediump (16 bit sui
// telefoni) perderebbe le cifre che lo rendono casuale
const FRAG_FINAL = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uScene;
uniform float uShift;     // di quanto si sfalsano i canali, in frazione di schermo
uniform float uWarp;      // 0 a riposo, 1 a metà del cambio volto
uniform float uTime;
uniform float uAspect;
uniform vec3 uGround;     // colore del fondo
uniform vec3 uPointer;    // x, y sullo schermo (0-1) + forza
uniform vec2 uPointerVel;
uniform float uGrain;     // ampiezza della grana
uniform float uGrainColor; // 0 grana grigia, 1 un valore diverso per canale
out vec4 color;

// tre numeri a caso da un punto in 3D (hash di Dave Hoskins, senza seni)
vec3 hash(vec3 p) {
  p = fract(p * vec3(.1031, .1030, .0973));
  p += dot(p, p.yxz + 33.33);
  return fract((p.xxy + p.yxx) * p.zyx);
}

// la scena letta tre volte, una per canale: rosso e blu da due punti opposti
vec3 split(vec2 uv, vec2 offset) {
  return vec3(texture(uScene, uv + offset).r, texture(uScene, uv).g, texture(uScene, uv - offset).b);
}

void main() {
  // fondo scuro, un po' più chiaro al centro: la grana altrimenti non si vedrebbe
  vec2 d = vUv - .5;
  vec3 c = uGround * (1.8 - .8 * smoothstep(0., .75, length(d)));

  // durante il cambio l'immagine ondeggia a fasce orizzontali
  vec2 uv = vUv;
  uv.x += sin(vUv.y * 26. + uTime * 5.) * sin(vUv.y * 7. - uTime * 3.) * .006 * uWarp;

  // lo sfalsamento gira lentamente e cresce verso i bordi, come in una lente
  float a = uTime * .25;
  vec2 offset = vec2(cos(a), sin(a)) * uShift * (.6 + dot(d, d) * 5.);

  // attorno al puntatore i canali si aprono nel verso in cui si muove
  vec2 fromPointer = (vUv - uPointer.xy) * vec2(uAspect, 1.);
  offset += uPointerVel * uPointer.z * exp(-dot(fromPointer, fromPointer) * 40.);

  c += split(uv, offset);

  // grana: rumore per pixel, che cambia 24 volte al secondo come una pellicola.
  // Il fotogramma è la terza coordinata dell'hash: sommarlo a x e y spostava la
  // stessa grana in diagonale, e la si vedeva scorrere a 45°. Il modulo tiene il
  // numero piccolo, e 997 fotogrammi (41 s) non si riconoscono come ripetizione
  vec3 n = hash(vec3(gl_FragCoord.xy, mod(floor(uTime * 24.), 997.))) - .5;
  // cromatica: ogni canale ha il suo valore, e la grana si colora come una pellicola
  // a colori; grigia: lo stesso valore sui tre canali
  c += mix(vec3(n.x), n, uGrainColor) * uGrain;
  color = vec4(c, 1.);
}`;

// varyings: le uscite del vertex shader da salvare nel buffer (solo per la simulazione)
function createProgram(gl, vert, frag, varyings) {
  const program = gl.createProgram();
  [[gl.VERTEX_SHADER, vert], [gl.FRAGMENT_SHADER, frag]].forEach(([type, source]) => {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
    gl.attachShader(program, shader);
  });
  if (varyings) gl.transformFeedbackVaryings(program, varyings, gl.INTERLEAVED_ATTRIBS);
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));

  // le uniform si leggono una volta sola: program.u.nome
  program.u = {};
  for (let i = 0; i < gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS); i++) {
    const { name } = gl.getActiveUniform(program, i);
    program.u[name] = gl.getUniformLocation(program, name);
  }
  return program;
}

/**
 * @param {Object} options - il risultato di QPC.loadFaces(), più le opzioni
 * @param {Element} options.el - il blocco .qpc-faces-particles
 * @param {{el: Element, points: Float32Array}[]} options.faces
 * @param {number} options.count - particelle per volto
 * @param {number} [options.distortion=1] - intensità dello sfalsamento RGB
 * @param {number} [options.speed=4] - prontezza con cui il cambio segue il gesto
 * @param {number} [options.hover=1] - forza con cui il puntatore scosta le particelle (0 = spento)
 * @param {number} [options.burst=1] - forza dello scoppio al click (0 = spento)
 * @param {number} [options.size=1] - taglia dei granelli
 * @param {number} [options.grain=1] - intensità della grana del fondo (0 = spenta)
 * @param {number} [options.grainColor=1] - grana cromatica: 1 a colori, 0 grigia, in mezzo un misto
 * @param {number} [options.drift=1] - ampiezza del movimento delle particelle a volto fermo (0 = ferme)
 * @param {string} [options.background] - colore del fondo, scuro (default: quello del CSS, --ground)
 */
export function createFacesParticles({
  el, faces, count,
  distortion = 1, speed = 4, hover = 1, burst: burstForce = 1, size = 1, grain = 1, grainColor = 1, drift = 1, background,
} = {}) {
  let canvas;
  mos('.qpc-faces-particles__stage', node => { canvas ||= node; }, el);

  const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, powerPreference: 'high-performance' });
  if (!gl) throw new Error('[QPC] WebGL2 non disponibile');

  // il fondo lo disegna lo shader: il colore arriva dall'opzione o dal CSS, e per
  // tradurlo in numeri (qualunque formato CSS) lo si dipinge su un canvas di 1 px
  if (background) el.style.setProperty('--ground', background);
  const pixel = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  pixel.fillStyle = getComputedStyle(el).backgroundColor;
  pixel.fillRect(0, 0, 1, 1);
  const ground = [...pixel.getImageData(0, 0, 1, 1).data].slice(0, 3).map(v => v / 255);

  const update = createProgram(gl, VERT_UPDATE, FRAG_NONE, ['vPos', 'vVel']);
  const particles = createProgram(gl, VERT_PARTICLES, FRAG_PARTICLES);
  const final = createProgram(gl, VERT_SCREEN, FRAG_FINAL);

  const buffer = (data, usage = gl.STATIC_DRAW) => {
    const b = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, b);
    gl.bufferData(gl.ARRAY_BUFFER, data, usage);
    return b;
  };
  const attribute = (location, size, stride = 0, offset = 0) => {
    gl.enableVertexAttribArray(location);
    gl.vertexAttribPointer(location, size, gl.FLOAT, false, stride, offset);
  };

  // all'apertura le particelle sono sparse attorno alla scena, ferme: il primo
  // volto si forma da sé, perché la simulazione le porta al loro posto
  const start = new Float32Array(count * 7);
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2;
    const r = 1.2 + Math.random() * 1.6;
    start.set([Math.cos(a) * r, Math.sin(a) * r, Math.random() - .5, .5], i * 7);
  }

  // due copie dello stato: si legge da una e si scrive nell'altra, poi si scambiano.
  // Ogni copia ha due VAO: uno per la simulazione (stato + volti) e uno per il disegno
  const seeds = buffer(Float32Array.from({ length: count * 4 }, Math.random));
  const targets = faces.map(face => buffer(face.points));
  const states = [0, 1].map(() => {
    const state = { buffer: buffer(start, gl.DYNAMIC_COPY), update: gl.createVertexArray(), draw: gl.createVertexArray() };
    [state.update, state.draw].forEach(vao => {
      gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, state.buffer);
      attribute(POS, 4, STRIDE, 0);
      attribute(VEL, 3, STRIDE, 16);
      gl.bindBuffer(gl.ARRAY_BUFFER, seeds);
      attribute(SEED, 4);
    });
    return state;
  });
  const screen = gl.createVertexArray();
  let read = 0;

  // partenza e arrivo si scelgono puntando gli attributi sui buffer di due volti
  let pair = -1;
  const bindPair = from => {
    if (from === pair) return;
    pair = from;
    states.forEach(state => {
      gl.bindVertexArray(state.update);
      // dopo l'ultimo volto viene di nuovo il primo
      [from, (from + 1) % faces.length].forEach((face, i) => {
        gl.bindBuffer(gl.ARRAY_BUFFER, targets[face]);
        attribute(FROM + i, 3);
      });
    });
  };

  // la scena si disegna su una texture: la passata finale la rilegge canale per canale
  const scene = { fbo: gl.createFramebuffer(), tex: gl.createTexture() };
  gl.bindTexture(gl.TEXTURE_2D, scene.tex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.bindFramebuffer(gl.FRAMEBUFFER, scene.fbo);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, scene.tex, 0);

  let side = 0;
  let drawn = count;
  let dirty = true;
  const resize = () => {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(el.clientWidth * dpr);
    canvas.height = Math.round(el.clientHeight * dpr);
    gl.bindTexture(gl.TEXTURE_2D, scene.tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, canvas.width, canvas.height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    // il volto sta nel quadrato della foto, che ha margini neri: il quadrato può
    // uscire dallo schermo, così il volto riempie la scena
    side = Math.min(canvas.width * 1.5, canvas.height * 1.2);
    // sugli schermi piccoli il volto è piccolo: bastano meno particelle
    drawn = Math.round(count * (el.clientWidth < 768 ? .6 : 1));
    dirty = true;
  };

  // --- avanzamento ---
  // settled: il volto su cui si è fermi; offset: quanto il gesto in corso se ne è
  // allontanato (da -1 a 1 volti); p: la posizione disegnata, che insegue le altre due.
  // Nessuna delle tre ha un limite: i volti girano in cerchio, e il volto è la posizione modulo il loro numero
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
  let settled = 0, offset = 0, p = 0;
  let locked = false, timer = 0, touchY = 0;
  let active = -1;

  const step = dir => { settled += dir; };

  // fine del gesto: oltre il 15% si passa al volto vicino, sotto si torna indietro
  const release = () => {
    if (Math.abs(offset) > .15) step(Math.sign(offset));
    offset = 0;
  };

  const move = delta => {
    el.classList.add('qpc-faces-particles--moved');
    if (locked) return;
    offset = clamp(offset + delta, -1, 1);
    // movimento ridotto: le particelle non seguono il gesto, il volto cambia e basta;
    // poi si aspetta la fine del gesto, o l'inerzia del touchpad ne farebbe passare altri
    if (reduce.matches && Math.abs(offset) > .15) {
      release();
      locked = true;
    }
  };

  const end = () => {
    release();
    locked = false;
  };

  // rotella e touchpad non hanno un "fine gesto": lo si deduce dal silenzio
  el.addEventListener('wheel', e => {
    e.preventDefault();
    move(e.deltaY * (e.deltaMode ? 16 : 1) / 500);
    clearTimeout(timer);
    timer = setTimeout(end, 140);
  }, { passive: false });

  el.addEventListener('touchstart', e => { touchY = e.touches[0].clientY; }, { passive: true });
  el.addEventListener('touchmove', e => {
    const y = e.touches[0].clientY;
    move((touchY - y) / (el.clientHeight * .35));
    touchY = y;
  }, { passive: true });
  el.addEventListener('touchend', end);
  el.addEventListener('touchcancel', end);

  window.addEventListener('keydown', e => {
    const dir = { ArrowDown: 1, ArrowRight: 1, PageDown: 1, ' ': 1, ArrowUp: -1, ArrowLeft: -1, PageUp: -1 }[e.key];
    if (!dir) return;
    e.preventDefault();
    el.classList.add('qpc-faces-particles--moved');
    step(dir);
  });

  // --- puntatore ---
  // mouse, penna o dito: sul touch il dito che scorre cambia volto e intanto increspa
  // le particelle che tocca. x, y da -1 a 1 sullo schermo; force sale entrando e scende uscendo
  const pointer = { x: 0, y: 0, vx: 0, vy: 0, force: 0, over: false };
  const burst = { x: 0, y: 0, force: 0 };
  let down = null;

  const locate = e => {
    const box = el.getBoundingClientRect();
    return [(e.clientX - box.left) / box.width * 2 - 1, 1 - (e.clientY - box.top) / box.height * 2];
  };

  el.addEventListener('pointermove', e => {
    const [x, y] = locate(e);
    // al rientro niente strattone: la velocità riparte da zero
    if (pointer.over) {
      pointer.vx += x - pointer.x;
      pointer.vy += y - pointer.y;
    }
    Object.assign(pointer, { x, y, over: true });
  });

  el.addEventListener('pointerdown', e => {
    const [x, y] = locate(e);
    // il dito non ha un "prima": parte da dove tocca
    Object.assign(pointer, { x, y, over: true });
    down = { x: e.clientX, y: e.clientY, time: e.timeStamp };
  });

  el.addEventListener('pointerup', e => {
    // un dito sollevato non è più sopra niente
    if (e.pointerType === 'touch') pointer.over = false;
    // click o tocco fermo e breve (non una strisciata, non l'icona info): scoppio
    const tap = down && Math.hypot(e.clientX - down.x, e.clientY - down.y) < 10 && e.timeStamp - down.time < 500;
    down = null;
    if (!tap || !burstForce || reduce.matches || e.target.closest('.qpc-info')) return;
    el.classList.add('qpc-faces-particles--moved');
    Object.assign(burst, { x: pointer.x, y: pointer.y, force: 1 });
  });

  ['pointerleave', 'pointercancel'].forEach(type => el.addEventListener(type, () => { pointer.over = false; }));

  // --- disegno ---
  const draw = (time, dt) => {
    const from = Math.floor(p);
    const t = p - from;
    const still = reduce.matches;
    const w = canvas.width, h = canvas.height;
    const scaleX = side / w, scaleY = side / h;

    // 1. simulazione: legge lo stato da una copia e scrive quello nuovo nell'altra
    const write = 1 - read;
    bindPair(wrap(from, faces.length));
    gl.useProgram(update);
    gl.bindVertexArray(states[read].update);
    gl.uniform1f(update.u.uT, t);
    gl.uniform1f(update.u.uTime, time);
    gl.uniform1f(update.u.uStep, Math.min(dt * 60, 2));
    gl.uniform1f(update.u.uSnap, still ? 1 : 0);
    // dallo schermo al quadrato del volto (che è spostato in alto di .1, vedi shader)
    gl.uniform3f(update.u.uPointer, pointer.x / scaleX, (pointer.y - .1) / scaleY, pointer.force * hover);
    gl.uniform2f(update.u.uPointerVel, pointer.vx / scaleX, pointer.vy / scaleY);
    gl.uniform3f(update.u.uBurst, burst.x / scaleX, (burst.y - .1) / scaleY, burst.force * .03 * burstForce);
    // drift 1: circa un granello e mezzo di raggio. Con movimento ridotto niente
    gl.uniform1f(update.u.uDrift, still ? 0 : drift * .004);
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
    gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER, 0, states[write].buffer);
    gl.enable(gl.RASTERIZER_DISCARD);
    gl.beginTransformFeedback(gl.POINTS);
    gl.drawArrays(gl.POINTS, 0, drawn);
    gl.endTransformFeedback();
    gl.disable(gl.RASTERIZER_DISCARD);
    gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER, 0, null);
    read = write;

    // 2. particelle sulla texture della scena, sommate fra loro
    gl.bindFramebuffer(gl.FRAMEBUFFER, scene.fbo);
    gl.viewport(0, 0, w, h);
    gl.clearColor(0, 0, 0, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    gl.useProgram(particles);
    gl.bindVertexArray(states[read].draw);
    gl.uniform1f(particles.u.uSize, side / 520 * size);
    // tarato su 100000 particelle di taglia 1: la luce a testa segue numero e area dei granelli
    gl.uniform1f(particles.u.uAlpha, .5 * 100000 / drawn / (size * size));
    gl.uniform2f(particles.u.uScale, scaleX, scaleY);
    gl.drawArrays(gl.POINTS, 0, drawn);
    gl.disable(gl.BLEND);

    // 3. fondo + scena a canali sfalsati + grana, sullo schermo
    // i canali si sfalsano durante il cambio volto e, per un attimo, dopo un click
    const warp = still ? 0 : Math.max(Math.sin(t * Math.PI), burst.force);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.useProgram(final);
    gl.bindVertexArray(screen);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, scene.tex);
    gl.uniform1i(final.u.uScene, 0);
    gl.uniform1f(final.u.uShift, distortion * (.0004 + warp * .009));
    gl.uniform1f(final.u.uWarp, distortion * warp);
    gl.uniform1f(final.u.uTime, time);
    gl.uniform1f(final.u.uAspect, w / h);
    gl.uniform3f(final.u.uGround, ...ground);
    gl.uniform3f(final.u.uPointer, pointer.x * .5 + .5, pointer.y * .5 + .5, pointer.force * hover);
    gl.uniform2f(final.u.uPointerVel, pointer.vx * distortion * .12, pointer.vy * distortion * .12);
    // grain 1 vale .1: prima era fissa a .075, un filo troppo timida sul fondo scuro
    gl.uniform1f(final.u.uGrain, grain * .1);
    gl.uniform1f(final.u.uGrainColor, grainColor);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };

  // nome e ruolo di ogni membro, divisi in lettere
  const reveals = faces.map(face => createTextReveal(face.el));

  let then = 0, age = 0;
  const frame = now => {
    requestAnimationFrame(frame);
    const dt = Math.min((now - then) / 1000, .1);
    then = now;
    age += dt;

    const goal = settled + offset;
    const before = p;
    const still = reduce.matches;
    if (still) {
      // movimento ridotto: stato finale subito
      p = settled;
    } else {
      p += (goal - p) * (1 - Math.exp(-dt * speed));
      if (Math.abs(goal - p) < .0005) p = goal;
    }

    // il puntatore: la forza sale e scende morbida, la velocità si spegne da sola
    pointer.force += ((pointer.over && !still ? 1 : 0) - pointer.force) * (1 - Math.exp(-dt * 6));
    pointer.vx *= Math.exp(-dt * 9);
    pointer.vy *= Math.exp(-dt * 9);
    burst.force *= Math.exp(-dt * 9);

    // nome e ruolo: solo quando il volto è formato (all'apertura: dopo che si è composto)
    const closest = Math.round(p);
    const next = (still || age > 1.8) && Math.abs(p - closest) < .08 ? wrap(closest, faces.length) : -1;
    if (next !== active) {
      reveals[active]?.hide(still);
      reveals[next]?.show(still);
      active = next;
      faces.forEach((face, i) => face.el.classList.toggle('is-active', i === active));
    }

    // movimento ridotto: grana e particelle ferme, si ridisegna solo quando cambia qualcosa
    if (still) {
      if (dirty || p !== before) draw(0, 0);
    } else {
      draw(now / 1000, dt);
    }
    dirty = false;
  };

  new ResizeObserver(resize).observe(el);
  resize();
  requestAnimationFrame(frame);
}
