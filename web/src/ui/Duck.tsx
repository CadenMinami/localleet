// The duck companion, drawn as one SVG. It grows with the streak (stage) and its
// face shows how the day is going (mood). Every stage shares one 96 x 90 canvas so
// swapping stages never shifts the layout.

import type { DuckMood, DuckStage } from '../domain/duck';

const YELLOW = '#ffd43b';
const WING = '#f2b600';
const BILL = '#ff8c1a';
const INK = '#1f1f1f';
const CHEEK = '#ff9e9e';
const TEAR = '#1cb0f6';
const EGG_FILL = '#fff3c4';
const EGG_LINE = '#e8b931';
const CROWN = '#ffb100';

// The words screen readers hear for each stage.
const STAGE_LABEL: Record<DuckStage, string> = {
  egg: 'egg',
  cracked: 'hatching',
  duckling: 'duckling',
  duck: 'duck',
  crowned: 'crowned duck',
};

type Props = {
  stage: DuckStage;
  mood: DuckMood;
  // Width in pixels; the height follows the canvas shape.
  size: number;
  animate?: 'hop' | 'pop' | null;
};

export function Duck({ stage, mood, size, animate = null }: Props) {
  const hatched = stage !== 'egg' && stage !== 'cracked';
  return (
    <svg
      role="img"
      aria-label={`Duck: ${STAGE_LABEL[stage]}, ${mood}`}
      class={animate ? `duck anim-${animate}` : 'duck'}
      width={size}
      height={Math.round((size * 90) / 96)}
      viewBox="0 0 96 90"
    >
      {hatched ? <Hatched stage={stage} mood={mood} /> : <Egg cracked={stage === 'cracked'} mood={mood} />}
      {mood === 'sleepy' && <Zzz />}
    </svg>
  );
}

// --- Eggs -------------------------------------------------------------------

// The egg is drawn on a small 46 x 56 grid and blown up to fill the canvas.
function Egg({ cracked, mood }: { cracked: boolean; mood: DuckMood }) {
  return (
    <g data-part="egg" transform="translate(13.5 5) scale(1.5)">
      <ellipse cx="23" cy="30" rx="19" ry="24" fill={EGG_FILL} stroke={EGG_LINE} stroke-width="3" />
      {cracked && (
        <>
          <path d="M8 28 l7 -5 6 5 6 -5 6 5 6 -5" fill="none" stroke={EGG_LINE} stroke-width="3" stroke-linejoin="round" />
          <PeekingEyes mood={mood} />
        </>
      )}
    </g>
  );
}

// Tiny eyes looking out through the crack.
function PeekingEyes({ mood }: { mood: DuckMood }) {
  if (mood === 'happy') {
    return <path d="M15.5 37 q2.5 -3.5 5 0 M25.5 37 q2.5 -3.5 5 0" fill="none" stroke={INK} stroke-width="2" stroke-linecap="round" />;
  }
  if (mood === 'sleepy') {
    return <path d="M15.5 36 h5 M25.5 36 h5" stroke={INK} stroke-width="2" stroke-linecap="round" />;
  }
  return (
    <>
      <circle cx="18" cy="36" r="2.5" fill={INK} />
      <circle cx="28" cy="36" r="2.5" fill={INK} />
      {mood === 'sad' && <ellipse data-part="tear" cx="14" cy="42" rx="1.5" ry="2.5" fill={TEAR} />}
    </>
  );
}

// --- Hatched ducks ----------------------------------------------------------

function Hatched({ stage, mood }: { stage: DuckStage; mood: DuckMood }) {
  const grown = stage === 'duck' || stage === 'crowned';
  const duck = (
    <>
      {grown && <Wings />}
      <ellipse data-part="body" cx="48" cy="50" rx="38" ry="36" fill={YELLOW} />
      {stage === 'crowned' ? <Crown /> : <Tuft />}
      {grown && <Cheeks />}
      <Face mood={mood} />
    </>
  );
  // The duckling is the same duck shrunk to three quarters, still sitting on the
  // bottom of the canvas.
  return grown ? duck : <g transform="translate(12 21.5) scale(0.75)">{duck}</g>;
}

function Wings() {
  return (
    <path data-part="wings" d="M6 50 q-6 -10 8 -12 M90 50 q6 -10 -8 -12" fill="none" stroke={WING} stroke-width="7" stroke-linecap="round" />
  );
}

// The little curl of feathers on top of the head.
function Tuft() {
  return <path data-part="tuft" d="M40 16 q4 -12 8 -2 q4 -10 8 2" fill="none" stroke={WING} stroke-width="4" stroke-linecap="round" />;
}

function Crown() {
  return <path data-part="crown" d="M30 16 l6 -12 l8 8 l4 -10 l4 10 l8 -8 l6 12z" fill={CROWN} />;
}

function Cheeks() {
  return (
    <g data-part="cheeks" fill={CHEEK} opacity=".6">
      <circle cx="22" cy="60" r="5" />
      <circle cx="74" cy="60" r="5" />
    </g>
  );
}

// Eyes and bill change together with the mood.
function Face({ mood }: { mood: DuckMood }) {
  switch (mood) {
    case 'happy':
      return (
        <>
          <path data-part="eyes" d="M26 44 q8 -10 16 0 M54 44 q8 -10 16 0" fill="none" stroke={INK} stroke-width="4.5" stroke-linecap="round" />
          <path data-part="bill" d="M34 58 q14 18 28 0 q-14 -5 -28 0z" fill={BILL} />
        </>
      );
    case 'sleepy':
      return (
        <>
          <path data-part="eyes" d="M26 46 h16 M54 46 h16" stroke={INK} stroke-width="4.5" stroke-linecap="round" />
          <path data-part="bill" d="M38 62 q10 6 20 0 q-10 -3 -20 0z" fill={BILL} />
        </>
      );
    case 'sad':
      return (
        <>
          <g data-part="eyes">
            <circle cx="34" cy="46" r="10" fill="#fff" />
            <circle cx="62" cy="46" r="10" fill="#fff" />
            <circle cx="34" cy="50" r="6" fill={INK} />
            <circle cx="62" cy="50" r="6" fill={INK} />
          </g>
          <path data-part="brows" d="M24 32 l16 6 M72 32 l-16 6" stroke={INK} stroke-width="3.5" stroke-linecap="round" />
          <path data-part="bill" d="M38 66 q10 -6 20 0 q-10 3 -20 0z" fill={BILL} />
          <ellipse data-part="tear" cx="24" cy="62" rx="3" ry="5" fill={TEAR} />
        </>
      );
    case 'waiting':
      return (
        <>
          <g data-part="eyes">
            <circle cx="34" cy="44" r="12" fill="#fff" />
            <circle cx="62" cy="44" r="12" fill="#fff" />
            <circle cx="36" cy="46" r="7" fill={INK} />
            <circle cx="60" cy="46" r="7" fill={INK} />
            <circle cx="38.5" cy="43" r="2.4" fill="#fff" />
            <circle cx="62.5" cy="43" r="2.4" fill="#fff" />
          </g>
          <path data-part="bill" d="M36 62 q12 8 24 0 q-12 -4 -24 0z" fill={BILL} />
        </>
      );
  }
}

// Two drifting z's in the top corner.
function Zzz() {
  return (
    <g data-part="zzz" fill={TEAR} font-family="system-ui, sans-serif" font-weight="900">
      <text x="76" y="20" font-size="16">z</text>
      <text x="84" y="10" font-size="12">z</text>
    </g>
  );
}
