const STEP_MS = 220;
const MAX_HITS = 8;

const beat = {
  product: [1, 0, 0, 0, 1, 0, 0, 0],
  development: [0, 0, 1, 0, 0, 0, 1, 1],
  leads: [0, 1, 0, 1, 0, 1, 0, 0],
};

// Wave sources in drum space: centre is 0,0 and the rim is at distance 1. Match the .role positions in CSS.
const sources = {
  product: [-0.34, 0.46],
  development: [0.3, 0.04],
  leads: [-0.3, -0.44],
};

// Each drum is a sine tone that drops in pitch, like a struck skin.
const drums = {
  product: { from: 150, to: 48, length: 0.38, volume: 0.9 },
  development: { from: 300, to: 170, length: 0.2, volume: 0.55 },
  leads: { from: 640, to: 520, length: 0.13, volume: 0.35 },
};

const canvas = document.querySelector('canvas');
const caption = document.querySelector('.caption');
const play = document.querySelector('.play');
const motion = document.querySelector('.motion');
const roles = Object.fromEntries([...document.querySelectorAll('.role')].map((el) => [el.dataset.track, el]));

/* Sound */

let audio;

async function sound(track) {
  audio ??= new AudioContext();
  await audio.resume();
  const { from, to, length, volume } = drums[track];
  const now = audio.currentTime;
  const tone = audio.createOscillator();
  const gain = audio.createGain();
  tone.frequency.setValueAtTime(from, now);
  tone.frequency.exponentialRampToValueAtTime(to, now + length * 0.6);
  gain.gain.setValueAtTime(volume, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + length);
  tone.connect(gain).connect(audio.destination);
  tone.start(now);
  tone.stop(now + length);
}

/* Drum skin: waves from the three sources overlap, and the height is cut into flat bands of colour. */

const vertex = 'attribute vec2 a; varying vec2 p; void main() { p = a; gl_Position = vec4(a, 0., 1.); }';
const fragment = `
precision highp float;
varying vec2 p;
uniform float t, px;
uniform vec2 src[3];
uniform vec3 pointer;
uniform vec3 hits[${MAX_HITS}];

float height(vec2 q) {
  float h = 0.;
  for (int i = 0; i < 3; i++) h += sin(length(q - src[i]) * 15. - t * 1.3 + float(i) * 1.7);
  h += pointer.z * 1.4 * sin(length(q - pointer.xy) * 18. - t * 4.) * exp(-length(q - pointer.xy) * 3.);
  for (int i = 0; i < ${MAX_HITS}; i++) {
    float age = t - hits[i].z;
    float d = length(q - hits[i].xy) - age * 1.5;
    h += 2.6 * exp(-age * 1.7) * exp(-d * d * 40.) * cos(d * 22.);
  }
  return h;
}

void main() {
  float e = .004;
  float h = height(p);
  vec2 slope = vec2(height(p + vec2(e, 0.)) - h, height(p + vec2(0., e)) - h) / e;
  float aa = length(slope) * px + .01;

  vec3 c = vec3(.043, .067, .341);
  c = mix(c, vec3(.23, .36, 1.), smoothstep(-aa, aa, h + 1.35));
  c = mix(c, vec3(1., .353, .122), smoothstep(-aa, aa, h + .45));
  c = mix(c, vec3(1., .56, .753), smoothstep(-aa, aa, h - .55));
  c = mix(c, vec3(1., .957, .902), smoothstep(-aa, aa, h - 1.45));

  // Light from the top left gives the bands relief.
  vec3 n = normalize(vec3(-slope * .035, 1.));
  float light = dot(n, normalize(vec3(-.5, .6, .75)));
  c *= .62 + .55 * light;
  c += .3 * pow(max(light, 0.), 24.);
  c *= 1. - .35 * smoothstep(.82, 1., length(p));
  gl_FragColor = vec4(c, 1.);
}`;

const hits = Array.from({ length: MAX_HITS }, () => [0, 0, -100]);
const pointer = { x: 0, y: 0, strength: 0, target: 0 };
let clock = 0;
let nextHit = 0;
let draw = () => {};

function setUpSkin() {
  const gl = canvas.getContext('webgl', { antialias: false });
  if (!gl) return false;
  const program = gl.createProgram();
  for (const [type, code] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, code);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    console.error('Drum shader failed', gl.getProgramInfoLog(program));
    return false;
  }
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const corner = gl.getAttribLocation(program, 'a');
  gl.enableVertexAttribArray(corner);
  gl.vertexAttribPointer(corner, 2, gl.FLOAT, false, 0, 0);
  const at = (name) => gl.getUniformLocation(program, name);
  const u = { t: at('t'), px: at('px'), pointer: at('pointer'), hits: at('hits') };
  gl.uniform2fv(at('src'), Object.values(sources).flat());

  draw = () => {
    gl.uniform1f(u.t, clock);
    gl.uniform3f(u.pointer, pointer.x, pointer.y, pointer.strength);
    gl.uniform3fv(u.hits, hits.flat());
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };

  new ResizeObserver(() => {
    const size = Math.min(1400, Math.round(canvas.clientWidth * Math.min(devicePixelRatio, 1.5)));
    canvas.width = canvas.height = size;
    gl.viewport(0, 0, size, size);
    gl.uniform1f(u.px, 2 / size);
    draw();
  }).observe(canvas);
  return true;
}

/* Animation loop, paused when the drum is off screen or motion is turned off */

let moving = !matchMedia('(prefers-reduced-motion: reduce)').matches;
let visible = true;
let frame = 0;
let last = 0;

function loop(now) {
  const seconds = Math.min((now - last) / 1000, 0.05);
  last = now;
  clock += seconds;
  pointer.strength += (pointer.target - pointer.strength) * Math.min(1, seconds * 5);
  draw();
  frame = requestAnimationFrame(loop);
}

function updateLoop() {
  cancelAnimationFrame(frame);
  if (moving && visible) {
    last = performance.now();
    frame = requestAnimationFrame(loop);
  }
  motion.textContent = moving ? 'Pause motion' : 'Start motion';
}

function ripple([x, y]) {
  if (!moving) return;
  hits[nextHit] = [x, y, clock];
  nextHit = (nextHit + 1) % MAX_HITS;
}

function strike(track, point = sources[track]) {
  ripple(point);
  sound(track);
  roles[track].classList.add('hit');
  setTimeout(() => roles[track].classList.remove('hit'), 130);
}

/* Interaction */

function drumPoint(event) {
  const box = canvas.getBoundingClientRect();
  return [((event.clientX - box.left) / box.width) * 2 - 1, 1 - ((event.clientY - box.top) / box.height) * 2];
}

function nearest([x, y]) {
  const distance = (track) => Math.hypot(sources[track][0] - x, sources[track][1] - y);
  return Object.keys(sources).reduce((a, b) => (distance(a) <= distance(b) ? a : b));
}

function meet(track, point) {
  strike(track, point);
  caption.textContent = roles[track].dataset.line;
}

for (const track in roles) roles[track].addEventListener('click', () => meet(track));

canvas.addEventListener('click', (event) => {
  const point = drumPoint(event);
  meet(nearest(point), point);
});

canvas.addEventListener('pointermove', (event) => {
  if (event.pointerType !== 'mouse') return;
  [pointer.x, pointer.y] = drumPoint(event);
  pointer.target = 1;
});
canvas.addEventListener('pointerleave', () => (pointer.target = 0));

let timer;

function stopBeat() {
  clearInterval(timer);
  timer = undefined;
  play.textContent = 'Play the beat';
}

play.addEventListener('click', () => {
  if (timer) return stopBeat();
  let step = 0;
  const tick = () => {
    for (const track in beat) if (beat[track][step]) strike(track);
    step = (step + 1) % 8;
  };
  tick();
  timer = setInterval(tick, STEP_MS);
  play.textContent = 'Stop the beat';
});

motion.addEventListener('click', () => {
  moving = !moving;
  updateLoop();
});

document.addEventListener('visibilitychange', () => {
  if (document.hidden && timer) stopBeat();
});

if (setUpSkin()) {
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    updateLoop();
  }).observe(canvas);
  updateLoop();
  Object.values(sources).forEach((point, i) => setTimeout(ripple, 500 + i * 260, point));
} else {
  motion.hidden = true;
}
document.querySelector('.controls').hidden = false;
