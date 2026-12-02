// ─────────────────────────────────────────────────────────────────────────
// The pigeon's LOOK: pixel art written as text.
//
// Each letter is one pixel and each string is one row. "." means transparent.
// Instead of a PNG sprite sheet, the art lives in code for now, so you can
// change the bird just by editing letters. A real drawing can replace it later.
// ─────────────────────────────────────────────────────────────────────────

export const PALETTE = {
  K: '#2b2b33', // outline
  G: '#8a8f9e', // body grey
  L: '#b8bccb', // light chest
  D: '#5f6372', // dark wing stripe
  P: '#4f9e86', // shiny green neck
  E: '#111111', // eye (open)
  B: '#4a4a4a', // beak
  O: '#e0846b', // pink feet
};

// The body, facing right. The legs are added separately so they can move.
const BODY = [
  '..........KKK...',
  '.........KGGGK..',
  '.........KGEGKBB',
  '.........KPPGK..',
  '..KKK....KPPK...',
  '.KLLLKKKKPPGK...',
  'KLLGGGGGGGGGGK..',
  'KLGGGGGGGGGGGK..',
  '.KLGGGGDDGGGK...',
  '..KGGGGDDGGK....',
  '...KKKKKKKK.....',
];

// Three leg poses. Switching between walkA and walkB looks like walking.
const LEGS = {
  stand: ['.......O.O......', '......OO.OO.....'],
  walkA: ['......O...O.....', '.....OO...OO....'],
  walkB: ['........OO......', '.......OOOO.....'],
};

/** Build one full frame from a leg pose; `eyesClosed` swaps the eye pixel for outline. */
export function frame(legs = 'stand', eyesClosed = false) {
  const body = eyesClosed ? BODY.map((row) => row.replace('E', 'K')) : BODY;
  return [...body, ...LEGS[legs]];
}

export const SPRITE_W = 16; // pixels wide
export const SPRITE_H = 13; // pixels tall

/** Paint a frame onto a canvas, one `scale`×`scale` square per letter. */
export function drawFrame(ctx, rows, scale) {
  rows.forEach((row, y) => {
    [...row].forEach((ch, x) => {
      if (ch === '.') return; // transparent pixel: skip
      ctx.fillStyle = PALETTE[ch];
      ctx.fillRect(x * scale, y * scale, scale, scale);
    });
  });
}
