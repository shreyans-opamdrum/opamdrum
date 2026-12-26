const STEPS = 8;
const STEP_MS = 220;

const beat = {
  product: [1, 0, 0, 0, 1, 0, 0, 0],
  development: [0, 0, 1, 0, 0, 0, 1, 1],
  leads: [0, 1, 0, 1, 0, 1, 0, 0],
};

let audio;
let timer;
let step = 0;

// Each drum is a sine tone that drops in pitch, like a struck skin.
const drums = {
  product: { from: 150, to: 48, length: 0.38, volume: 0.9 },
  development: { from: 300, to: 170, length: 0.2, volume: 0.55 },
  leads: { from: 640, to: 520, length: 0.13, volume: 0.35 },
};

function strike(track) {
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

function wakeAudio() {
  audio ??= new AudioContext();
  return audio.resume();
}

const pads = {};
for (const row of document.querySelectorAll('.track')) {
  const track = row.dataset.track;
  const label = row.querySelector('h2').textContent;
  pads[track] = beat[track].map((on, i) => {
    const pad = document.createElement('button');
    pad.type = 'button';
    pad.className = 'pad';
    pad.setAttribute('aria-label', `${label}, beat ${i + 1}`);
    pad.setAttribute('aria-pressed', String(Boolean(on)));
    pad.addEventListener('click', async () => {
      beat[track][i] = beat[track][i] ? 0 : 1;
      pad.setAttribute('aria-pressed', String(Boolean(beat[track][i])));
      if (beat[track][i] && !timer) {
        await wakeAudio();
        strike(track);
      }
    });
    return pad;
  });
  row.querySelector('.pads').append(...pads[track]);
}

function showStep(current) {
  for (const row of Object.values(pads)) {
    row.forEach((pad, i) => pad.classList.toggle('now', i === current));
  }
}

function tick() {
  showStep(step);
  for (const track in beat) {
    if (beat[track][step]) strike(track);
  }
  step = (step + 1) % STEPS;
}

const play = document.querySelector('.play');

function stop() {
  clearInterval(timer);
  timer = undefined;
  showStep(-1);
  play.textContent = 'Play the beat';
}

play.addEventListener('click', async () => {
  if (timer) return stop();
  step = 0;
  timer = setInterval(tick, STEP_MS);
  play.textContent = 'Stop';
  await wakeAudio();
});

document.addEventListener('visibilitychange', () => {
  if (document.hidden && timer) stop();
});

document.querySelector('.controls').hidden = false;
