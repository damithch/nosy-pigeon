// ─────────────────────────────────────────────────────────────────────────
// The pigeon's BODY: drawing, moving and reacting (JavaScript frontend).
//
// The Rust backend (src-tauri/src/main.rs) sends a "mood" event every few
// seconds. This file:
//   1. listens for that event and stores the mood,
//   2. runs an animation loop about 60 times a second that moves the bird
//      and redraws it according to its mood.
// ─────────────────────────────────────────────────────────────────────────

import { frame, drawFrame, SPRITE_W, SPRITE_H } from './art.js';

const SCALE = 4;                      // each art pixel becomes a 4×4 block
const BIRD_W = SPRITE_W * SCALE;      // 64 px on screen
const BIRD_H = SPRITE_H * SCALE;      // 52 px on screen
const GROUND_GAP = 70;                // keep clear of the taskbar/dock

// How each mood behaves. Change these numbers to change the pigeon's personality.
const MOODS = {
  focused:    { speed: 0,   stepEvery: 0,    bubble: 'z',    eyesClosed: true  }, // napping
  idle:       { speed: 35,  stepEvery: 0.25, bubble: 'coo?', eyesClosed: false }, // pottering about
  distracted: { speed: 260, stepEvery: 0.08, bubble: 'HEY!', eyesClosed: false }, // charging at you
};

const canvas = document.getElementById('stage');
const ctx = canvas.getContext('2d');

// Everything the pigeon "is" at this moment.
const bird = {
  x: 200,          // left edge, in screen pixels
  dir: 1,          // 1 = facing right, -1 = facing left
  mood: 'focused',
  legPhase: 0,     // which walking frame we're on
  stepTimer: 0,    // seconds until the next leg swap
  peckTimer: 3,    // seconds until the next peck (idle mood)
  peckLeft: 0,     // seconds left in the current peck
  t: 0,            // total time alive, for bobbing and "zzz"
};

// ── 1. Listen to the backend ────────────────────────────────────────────
// `withGlobalTauri: true` in tauri.conf.json puts the Tauri API on
// `window.__TAURI__`. In a normal browser it doesn't exist, so we fall
// back to a keyboard demo, which is handy for testing the drawing.
if (window.__TAURI__) {
  window.__TAURI__.event.listen('mood', (event) => {
    // event.payload is the MoodUpdate struct from Rust, as JSON.
    setMood(event.payload.mood);
  });
} else {
  document.getElementById('demo').style.display = 'block';
  const keys = { 1: 'focused', 2: 'distracted', 3: 'idle' };
  window.addEventListener('keydown', (e) => keys[e.key] && setMood(keys[e.key]));
  const fromUrl = new URLSearchParams(location.search).get('mood');
  if (fromUrl) setMood(fromUrl);
}

function setMood(mood) {
  if (MOODS[mood]) bird.mood = mood;
}

// ── 2. Keep the canvas the same size as the window ──────────────────────
// devicePixelRatio handles high-DPI screens, where 1 CSS pixel can be 2
// physical pixels, so the art stays crisp instead of blurry.
function resize() {
  const dpr = window.devicePixelRatio || 1;
  canvas.width = Math.round(innerWidth * dpr);
  canvas.height = Math.round(innerHeight * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.imageSmoothingEnabled = false; // keep pixel art sharp
}
window.addEventListener('resize', resize);
resize();

// ── 3. Update: move the bird forward by `dt` seconds ────────────────────
function update(dt) {
  const m = MOODS[bird.mood];
  bird.t += dt;

  // Walk, and turn around at the screen edges.
  bird.x += m.speed * bird.dir * dt;
  if (bird.x < 0) { bird.x = 0; bird.dir = 1; }
  if (bird.x > innerWidth - BIRD_W) { bird.x = innerWidth - BIRD_W; bird.dir = -1; }

  // Swap legs every `stepEvery` seconds, so faster moods step faster.
  if (m.stepEvery > 0) {
    bird.stepTimer -= dt;
    if (bird.stepTimer <= 0) { bird.legPhase ^= 1; bird.stepTimer = m.stepEvery; }
  }

  // When idle, stop now and then to peck at the ground.
  if (bird.mood === 'idle') {
    if (bird.peckLeft > 0) bird.peckLeft -= dt;
    else if ((bird.peckTimer -= dt) <= 0) { bird.peckLeft = 0.6; bird.peckTimer = 2 + Math.random() * 4; }
  } else {
    bird.peckLeft = 0;
  }
}

// ── 4. Draw: paint the current state onto the canvas ────────────────────
function draw() {
  ctx.clearRect(0, 0, innerWidth, innerHeight); // wipe last frame (back to transparent)

  const m = MOODS[bird.mood];
  const pecking = bird.peckLeft > 0;
  const walking = m.speed > 0 && !pecking;
  const legs = walking ? (bird.legPhase ? 'walkA' : 'walkB') : 'stand';

  // Little hop when distracted, gentle breathing otherwise.
  const bob = bird.mood === 'distracted'
    ? -Math.abs(Math.sin(bird.t * 18)) * 6
    : Math.sin(bird.t * 2) * 1;
  const y = innerHeight - GROUND_GAP - BIRD_H + bob;

  ctx.save();
  // Move the drawing origin to the bird's feet so we can flip and tilt around them.
  ctx.translate(bird.x + BIRD_W / 2, y + BIRD_H);
  ctx.scale(bird.dir, 1);                 // -1 mirrors the art to face left
  if (pecking) ctx.rotate(0.45);          // tip forward to peck
  ctx.translate(-BIRD_W / 2, -BIRD_H);
  drawFrame(ctx, frame(legs, m.eyesClosed), SCALE);
  ctx.restore();

  drawBubble(bubbleText(m), bird.x + BIRD_W / 2, y - 10);
}

function bubbleText(m) {
  if (bird.mood === 'focused') return 'z'.repeat(1 + (Math.floor(bird.t) % 3)); // z, zz, zzz
  if (bird.mood === 'idle') return bird.peckLeft > 0 ? 'peck' : m.bubble;
  return m.bubble;
}

// A small rounded speech bubble centred above the bird.
function drawBubble(text, cx, bottom) {
  ctx.font = 'bold 14px system-ui, sans-serif';
  const w = ctx.measureText(text).width + 16;
  const h = 24;
  const x = cx - w / 2;
  const y = bottom - h;
  ctx.fillStyle = '#ffffffee';
  ctx.strokeStyle = '#2b2b33';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 8);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#2b2b33';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, cx, y + h / 2 + 1);
}

// ── 5. The game loop ────────────────────────────────────────────────────
// requestAnimationFrame calls us right before each screen refresh (~60/s).
// `dt` = seconds since the last frame, so speed is the same on fast and slow PCs.
let last = performance.now();
function loop(now) {
  const dt = Math.min((now - last) / 1000, 0.1); // cap, in case the tab was asleep
  last = now;
  update(dt);
  draw();
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);
