import {
  CHROMATIC_NOTES,
  CHORD_QUALITIES,
  INTERVAL_LABELS,
  SCALE_DEFINITIONS,
  getNoteName,
  shouldPreferFlats,
} from './musicTheory.js';

export const BLACK_PC_SET = new Set([1, 3, 6, 8, 10]);
export const NATURAL_PC_SET = new Set([0, 2, 4, 5, 7, 9, 11]);
export const NATURAL_KEY_NOTES = CHROMATIC_NOTES.filter((n) => NATURAL_PC_SET.has(n.index));

export const KEYBOARD_VOICES = [
  { id: 'piano', label: 'Grand Piano', shortLabel: 'Piano', desc: 'Studio sampled acoustic grand' },
  { id: 'epiano', label: 'Electric EP', shortLabel: 'EP', desc: 'Warm Rhodes-style tines' },
  { id: 'pad', label: 'Warm Pad', shortLabel: 'Pad', desc: 'Soft sustained keys for ear training' },
];

export const KEYBOARD_CHORD_CATEGORIES = [
  'All',
  'Triads',
  'Sevenths',
  'Suspended',
  'Extended',
  'Altered / Dim',
];

export const KEYBOARD_SPREAD_OPTIONS = [
  { id: 'close', label: 'Close' },
  { id: 'open', label: 'Drop 2' },
  { id: 'lh_rh', label: 'LH + RH' },
];

export const KEYBOARD_GAME_STORAGE_KEY = 'chromatuner.keyboardGameStats.v1';
export const KEYBOARD_QUIZ_ROUNDS = 10;
export const KEYBOARD_BLITZ_SEC = 60;

export const KEYBOARD_GAME_MODES = [
  { id: 'practice', label: 'Practice' },
  { id: 'blitz60', label: '60s Blitz' },
  { id: 'quiz10', label: '10-Quiz' },
];

export const KEYBOARD_CHALLENGE_TYPES = [
  { id: 'note', label: 'Guess the Key', mobileLabel: 'Key' },
  { id: 'ear', label: 'Ear Training', mobileLabel: 'Ear' },
  { id: 'chord', label: 'Guess the Chord', mobileLabel: 'Chord' },
];

export const KEYBOARD_GAME_RANGES = [
  { id: '1oct', label: '1 Oct (C4–B4)', startMidi: 60, endMidi: 71 },
  { id: '2oct', label: '2 Oct (C3–B4)', startMidi: 48, endMidi: 71 },
];

export const KEYBOARD_CHORD_DIFFICULTIES = [
  { id: 'triads', label: 'Triads', qualityIds: ['major', 'minor', 'dim', 'aug'] },
  {
    id: 'sevenths',
    label: 'Triads + 7ths',
    qualityIds: ['major', 'minor', '7', 'maj7', 'm7', 'm7b5', 'dim7'],
  },
  {
    id: 'all',
    label: 'Full Library',
    qualityIds: [
      'major', 'minor', 'dim', 'aug', 'sus2', 'sus4',
      '7', 'maj7', 'm7', 'm7b5', 'dim7', 'm_maj7',
      '6', 'm6', 'add9', 'maj9', '9', 'm9',
    ],
  },
];

// Computer keyboard bindings mapped relative to the displayed startMidi (typically C4 or C3)
const COMPUTER_KEY_MAP = [
  'a', 'w', 's', 'e', 'd', 'f', 't', 'g', 'y', 'h', 'u', 'j',
  'k', 'o', 'l', 'p', ';', "'",
];

export function isBlackKeyPc(pc) {
  const norm = ((pc % 12) + 12) % 12;
  return BLACK_PC_SET.has(norm);
}

export function midiToNoteInfo(midi, preferFlats = false) {
  const safeMidi = Math.round(midi);
  const pc = ((safeMidi % 12) + 12) % 12;
  const octave = Math.floor(safeMidi / 12) - 1;
  const meta = CHROMATIC_NOTES[pc];
  const noteName = preferFlats ? meta.flatName : meta.name;
  return {
    midi: safeMidi,
    pc,
    octave,
    sharpName: meta.name,
    flatName: meta.flatName,
    noteName,
    dualLabel: meta.label,
    fullName: `${noteName}${octave}`,
    isBlack: BLACK_PC_SET.has(pc),
    isNatural: NATURAL_PC_SET.has(pc),
  };
}

/**
 * Generates exact visual geometry for a piano keyboard spanning startMidi..endMidi.
 * Ensures outer ends always align cleanly onto white-key slots for crisp mobile scrolling.
 */
export function buildPianoKeys(startMidi = 48, endMidi = 72, preferFlats = false) {
  const safeStart = Math.max(24, Math.min(96, Math.round(startMidi)));
  const safeEnd = Math.max(safeStart, Math.min(108, Math.round(endMidi)));

  const whiteKeys = [];
  const blackKeys = [];
  const allKeys = [];
  const keyByShortcut = new Map();

  let whiteIndex = 0;
  for (let midi = safeStart; midi <= safeEnd; midi += 1) {
    const info = midiToNoteInfo(midi, preferFlats);
    const offset = midi - safeStart;
    const shortcut = offset >= 0 && offset < COMPUTER_KEY_MAP.length ? COMPUTER_KEY_MAP[offset] : null;
    const keyObj = {
      ...info,
      shortcut,
      shortcutLabel: shortcut ? shortcut.toUpperCase() : null,
      whiteIndex: info.isBlack ? Math.max(0, whiteIndex - 1) : whiteIndex,
    };
    if (shortcut) {
      keyByShortcut.set(shortcut, midi);
    }
    if (info.isBlack) {
      blackKeys.push(keyObj);
    } else {
      whiteKeys.push(keyObj);
      whiteIndex += 1;
    }
    allKeys.push(keyObj);
  }

  const totalWhite = Math.max(1, whiteKeys.length);
  const whiteWidthPct = 100 / totalWhite;
  const blackWidthPct = whiteWidthPct * 0.62;

  const positionedWhites = whiteKeys.map((k, idx) => ({
    ...k,
    leftPct: idx * whiteWidthPct,
    widthPct: whiteWidthPct,
  }));

  // Slightly nudge black keys for authentic acoustic spacing (C# slightly left, D# slightly right, F# left, A# right)
  const BLACK_NUDGE = { 1: -0.08, 3: 0.08, 6: -0.1, 8: 0, 10: 0.1 };
  const positionedBlacks = blackKeys.map((k) => {
    const nudge = (BLACK_NUDGE[k.pc] || 0) * whiteWidthPct;
    const boundaryPct = (k.whiteIndex + 1) * whiteWidthPct;
    return {
      ...k,
      leftPct: boundaryPct - blackWidthPct / 2 + nudge,
      widthPct: blackWidthPct,
    };
  });

  return {
    startMidi: safeStart,
    endMidi: safeEnd,
    totalWhite,
    whiteWidthPct,
    blackWidthPct,
    whiteKeys: positionedWhites,
    blackKeys: positionedBlacks,
    allKeys,
    keyByShortcut,
  };
}

/**
 * Normalizes a chord quality interval list into strictly ascending offsets relative to the root.
 * Extended tones (2, 5, 9 when placed above a 7th) are voiced up an octave so chords sound musical on piano.
 */
export function buildAscendingChordOffsets(intervals = [0, 4, 7]) {
  if (!Array.isArray(intervals) || intervals.length === 0) return [0];
  const out = [];
  for (let i = 0; i < intervals.length; i += 1) {
    let val = intervals[i];
    if (i > 0 && val <= out[out.length - 1]) {
      while (val <= out[out.length - 1]) {
        val += 12;
      }
    }
    out.push(val);
  }
  return out;
}

export function getInversionLabel(inversion = 0) {
  const safe = Math.max(0, Math.round(inversion));
  if (safe === 0) return 'Root Pos';
  if (safe === 1) return '1st Inv';
  if (safe === 2) return '2nd Inv';
  if (safe === 3) return '3rd Inv';
  return `${safe}th Inv`;
}

export function getMaxInversionCount(quality) {
  const count = quality?.intervals?.length || 1;
  return Math.min(4, Math.max(1, count));
}

/**
 * Builds a realistic piano voicing for any root, quality, inversion, and spread.
 */
export function buildKeyboardChordVoicing({
  rootPc = 0,
  qualityId = 'major',
  inversion = 0,
  baseOctave = 4,
  preferFlats = null,
  spread = 'close',
} = {}) {
  const safeRootPc = ((Math.round(rootPc) % 12) + 12) % 12;
  const flats = preferFlats === null ? shouldPreferFlats(safeRootPc) : Boolean(preferFlats);
  const quality = CHORD_QUALITIES.find((q) => q.id === qualityId) || CHORD_QUALITIES[0];
  const rootName = getNoteName(safeRootPc, flats);

  const offsets = buildAscendingChordOffsets(quality.intervals);
  const rootMidi = (baseOctave + 1) * 12 + safeRootPc;
  let closeNotes = offsets.map((off) => rootMidi + off);

  const maxInv = getMaxInversionCount(quality);
  const safeInv = Math.max(0, Math.min(maxInv - 1, Math.round(inversion)));

  // Rotate bottom notes up an octave for inversions
  for (let step = 0; step < safeInv; step += 1) {
    if (closeNotes.length <= 1) break;
    const lowest = closeNotes.shift();
    closeNotes.push(lowest + 12);
  }

  // Keep inverted close voicings centered cleanly in a comfortable middle register
  while (closeNotes.length > 0 && closeNotes[closeNotes.length - 1] > 84) {
    closeNotes = closeNotes.map((m) => m - 12);
  }
  while (closeNotes.length > 0 && closeNotes[0] < 48) {
    closeNotes = closeNotes.map((m) => m + 12);
  }

  let midiNotes = [...closeNotes];
  if (spread === 'open' && midiNotes.length >= 3) {
    // Drop-2 voicing: drop the second-highest voice down an octave for rich piano spread
    const dropIdx = midiNotes.length - 2;
    const dropped = midiNotes[dropIdx] - 12;
    midiNotes = midiNotes
      .map((m, idx) => (idx === dropIdx ? dropped : m))
      .sort((a, b) => a - b);
  } else if (spread === 'lh_rh') {
    // Left-hand bass root 1 octave below the right-hand chord voicing
    const bassMidi = Math.max(36, rootMidi - 12);
    const rhNotes = closeNotes.filter((m) => m !== bassMidi);
    midiNotes = [bassMidi, ...rhNotes];
  }

  // Ensure uniqueness & ascending order
  midiNotes = Array.from(new Set(midiNotes)).sort((a, b) => a - b);

  const bassPc = ((midiNotes[0] % 12) + 12) % 12;
  const bassName = getNoteName(bassPc, flats);
  const baseSymbol = `${rootName}${quality.symbol}`;
  const symbol = safeInv > 0 ? `${baseSymbol}/${bassName}` : baseSymbol;

  const pitchClassSet = new Set(quality.intervals.map((i) => (safeRootPc + i) % 12));
  const degreeByPc = {};
  quality.intervals.forEach((semi, idx) => {
    const pc = (safeRootPc + semi) % 12;
    degreeByPc[pc] = quality.degrees[idx] || String(idx + 1);
  });

  const notes = quality.intervals.map((semi) => getNoteName((safeRootPc + semi) % 12, flats));
  const voicingNoteNames = midiNotes.map((m) => getNoteName(m % 12, flats));

  // Simple ergonomic right-hand fingering suggestions
  const rhFingers = suggestChordFingers(closeNotes.length);
  const fingersByMidi = {};
  if (spread === 'lh_rh' && midiNotes.length > 1) {
    fingersByMidi[midiNotes[0]] = 'LH 5';
    midiNotes.slice(1).forEach((m, idx) => {
      fingersByMidi[m] = String(rhFingers[idx] || idx + 1);
    });
  } else {
    midiNotes.forEach((m, idx) => {
      fingersByMidi[m] = String(rhFingers[idx] || Math.min(5, idx + 1));
    });
  }

  return {
    rootPc: safeRootPc,
    rootName,
    preferFlats: flats,
    quality,
    baseSymbol,
    symbol,
    inversion: safeInv,
    inversionLabel: getInversionLabel(safeInv),
    spread,
    bassPc,
    bassName,
    notes,
    voicingNoteNames,
    midiNotes,
    pitchClassSet,
    degreeByPc,
    fingersByMidi,
    spanStartMidi: midiNotes[0],
    spanEndMidi: midiNotes[midiNotes.length - 1],
  };
}

function suggestChordFingers(noteCount) {
  if (noteCount <= 1) return [1];
  if (noteCount === 2) return [1, 5];
  if (noteCount === 3) return [1, 3, 5];
  if (noteCount === 4) return [1, 2, 3, 5];
  return [1, 2, 3, 4, 5];
}

const QUALITY_ALIAS_MAP = [
  ['m(maj7)', 'm_maj7'],
  ['mmaj7', 'm_maj7'],
  ['maj9', 'maj9'],
  ['maj7', 'maj7'],
  ['m7b5', 'm7b5'],
  ['dim7', 'dim7'],
  ['7sus4', '7sus4'],
  ['7#9', '7sharp9'],
  ['7b9', '7b9'],
  ['6/9', '6_9'],
  ['69', '6_9'],
  ['add9', 'add9'],
  ['sus2', 'sus2'],
  ['sus4', 'sus4'],
  ['m11', 'm11'],
  ['m9', 'm9'],
  ['m7', 'm7'],
  ['m6', 'm6'],
  ['min7', 'm7'],
  ['min', 'minor'],
  ['dim', 'dim'],
  ['aug', 'aug'],
  ['13', '13'],
  ['9', '9'],
  ['7', '7'],
  ['6', '6'],
  ['5', '5'],
  ['m', 'minor'],
  ['', 'major'],
];

const NOTE_TOKEN_TO_PC = {
  c: 0, 'c#': 1, db: 1,
  d: 2, 'd#': 3, eb: 3,
  e: 4, fb: 4, 'e#': 5,
  f: 5, 'f#': 6, gb: 6,
  g: 7, 'g#': 8, ab: 8,
  a: 9, 'a#': 10, bb: 10,
  b: 11, cb: 11, 'b#': 0,
};

/**
 * Parses chord symbols including optional slash inversions (e.g., "C/E", "F#m7b5", "G7/B", "Bbmaj7").
 */
export function parseKeyboardChordQuery(rawQuery = '', fallbackRootPc = 0) {
  const trimmed = String(rawQuery || '').trim();
  if (!trimmed) return { exact: null, matches: [] };

  // Handle slash bass inversion first (avoid splitting "6/9")
  let chordPart = trimmed;
  let slashBassToken = null;
  const slashMatch = /^(.+?)\/([A-Ga-g][#b]?)$/.exec(trimmed);
  if (slashMatch) {
    chordPart = slashMatch[1].trim();
    slashBassToken = slashMatch[2].toLowerCase();
  }

  const noteMatch = /^([A-Ga-g][#b]?)(.*)$/.exec(chordPart);
  if (noteMatch) {
    const rawRoot = noteMatch[1].toLowerCase();
    const rootPc = NOTE_TOKEN_TO_PC[rawRoot];
    const preferFlats = rawRoot.includes('b') ? true : rawRoot.includes('#') ? false : null;
    const rest = noteMatch[2].trim().toLowerCase().replace(/\s+/g, '');

    if (rootPc !== undefined) {
      const exactAlias = QUALITY_ALIAS_MAP.find(([alias]) => alias === rest);
      if (exactAlias) {
        const qualityId = exactAlias[1];
        const quality = CHORD_QUALITIES.find((q) => q.id === qualityId);
        let inversion = 0;
        if (slashBassToken && NOTE_TOKEN_TO_PC[slashBassToken] !== undefined && quality) {
          const bassPc = NOTE_TOKEN_TO_PC[slashBassToken];
          const toneIdx = quality.intervals.findIndex(
            (semi) => (rootPc + semi) % 12 === bassPc
          );
          if (toneIdx >= 0) {
            inversion = Math.min(getMaxInversionCount(quality) - 1, toneIdx);
          }
        }
        const exact = buildKeyboardChordVoicing({
          rootPc,
          qualityId,
          inversion,
          preferFlats,
        });
        return { exact, matches: [exact] };
      }

      // Keyword partial matches on that root
      const kwMatches = CHORD_QUALITIES.filter(
        (q) =>
          q.id.toLowerCase().includes(rest) ||
          q.symbol.toLowerCase().includes(rest) ||
          q.name.toLowerCase().includes(rest) ||
          q.category.toLowerCase().includes(rest)
      ).map((q) =>
        buildKeyboardChordVoicing({
          rootPc,
          qualityId: q.id,
          preferFlats,
        })
      );
      return { exact: kwMatches[0] || null, matches: kwMatches };
    }
  }

  // Fallback: match quality keywords against active root
  const lower = trimmed.toLowerCase();
  const matches = CHORD_QUALITIES.filter(
    (q) =>
      q.name.toLowerCase().includes(lower) ||
      q.symbol.toLowerCase().includes(lower) ||
      q.category.toLowerCase().includes(lower) ||
      q.description.toLowerCase().includes(lower)
  ).map((q) =>
    buildKeyboardChordVoicing({
      rootPc: fallbackRootPc,
      qualityId: q.id,
    })
  );

  return { exact: null, matches };
}

/**
 * Detects matching chord symbol(s) from currently pressed MIDI notes on the keyboard.
 */
export function detectChordFromMidis(midiNotes = []) {
  if (!Array.isArray(midiNotes) || midiNotes.length < 2) return null;
  const sorted = Array.from(new Set(midiNotes.map((m) => Math.round(m)))).sort((a, b) => a - b);
  const uniquePcs = Array.from(new Set(sorted.map((m) => ((m % 12) + 12) % 12)));
  if (uniquePcs.length < 2) return null;

  const bassPc = ((sorted[0] % 12) + 12) % 12;
  const inputSet = new Set(uniquePcs);
  const candidates = [];

  for (const rootPc of uniquePcs) {
    for (const q of CHORD_QUALITIES) {
      const qPcs = new Set(q.intervals.map((i) => (rootPc + i) % 12));
      if (qPcs.size !== inputSet.size) continue;
      let match = true;
      for (const pc of qPcs) {
        if (!inputSet.has(pc)) {
          match = false;
          break;
        }
      }
      if (!match) continue;
      const isRootPos = rootPc === bassPc;
      const flats = shouldPreferFlats(rootPc);
      const rootName = getNoteName(rootPc, flats);
      const bassName = getNoteName(bassPc, flats);
      candidates.push({
        rootPc,
        qualityId: q.id,
        qualityName: q.name,
        symbol: isRootPos ? `${rootName}${q.symbol}` : `${rootName}${q.symbol}/${bassName}`,
        isRootPos,
        tierScore: (isRootPos ? 10 : 0) + (q.tier === 'core' ? 4 : 0) - CHORD_QUALITIES.indexOf(q) * 0.01,
      });
    }
  }

  if (candidates.length === 0) return null;
  candidates.sort((a, b) => b.tierScore - a.tierScore);
  return candidates[0];
}

// Standard 1-octave right-hand piano fingerings (thumb = 1, pinky = 5)
const DEFAULT_RH_SCALE_FINGERS = {
  7: [1, 2, 3, 1, 2, 3, 4, 5],
  6: [1, 2, 3, 1, 2, 3, 4],
  5: [1, 2, 3, 1, 2, 3],
};

export function getScaleFingering(rootPc = 0, scaleId = 'major', length = 8) {
  const normRoot = ((rootPc % 12) + 12) % 12;
  // Classic F Major avoids thumb on Bb
  if (scaleId === 'major' && normRoot === 5 && length === 8) {
    return [1, 2, 3, 4, 1, 2, 3, 4];
  }
  // B / Bb / Eb / Ab major start on non-thumb where black keys appear early
  if (scaleId === 'major' && [3, 8, 10].includes(normRoot) && length === 8) {
    return [2, 1, 2, 3, 4, 1, 2, 3];
  }
  const base = DEFAULT_RH_SCALE_FINGERS[length - 1] || [];
  if (base.length === length) return base;
  return Array.from({ length }, (_, idx) => (idx % 5) + 1);
}

/**
 * Builds piano scale notes, degrees, fingerings, and diatonic Triads & 7th chords.
 */
export function buildKeyboardScale(rootPc = 0, scaleId = 'major', octaves = 1, baseOctave = 4) {
  const safeRootPc = ((Math.round(rootPc) % 12) + 12) % 12;
  const flats = shouldPreferFlats(safeRootPc);
  const scaleDef = SCALE_DEFINITIONS.find((s) => s.id === scaleId) || SCALE_DEFINITIONS[0];
  const safeOctaves = Math.max(1, Math.min(2, Math.round(octaves)));

  const startMidi = (baseOctave + 1) * 12 + safeRootPc;
  const ascendingMidi = [];
  const degreeByPc = {};
  const pitchClassSet = new Set();

  for (let oct = 0; oct < safeOctaves; oct += 1) {
    scaleDef.intervals.forEach((semi, idx) => {
      const midi = startMidi + oct * 12 + semi;
      ascendingMidi.push(midi);
      const pc = (safeRootPc + semi) % 12;
      pitchClassSet.add(pc);
      if (oct === 0) {
        degreeByPc[pc] = scaleDef.degrees[idx];
      }
    });
  }
  // Include top octave tonic for complete resolution
  ascendingMidi.push(startMidi + safeOctaves * 12);

  const noteNames = scaleDef.intervals.map((semi) => getNoteName((safeRootPc + semi) % 12, flats));
  const fingerPattern = getScaleFingering(safeRootPc, scaleDef.id, scaleDef.intervals.length + 1);
  const fingersByMidi = {};
  ascendingMidi.forEach((midi, idx) => {
    fingersByMidi[midi] = String(
      fingerPattern[idx % scaleDef.intervals.length] || (idx === ascendingMidi.length - 1 ? 5 : 1)
    );
  });

  // Derive both diatonic Triads and diatonic 7th chords for any 7-note scale
  const diatonicTriads = [];
  const diatonicSevenths = [];
  if (scaleDef.intervals.length === 7) {
    const romanMajor = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII'];
    for (let deg = 0; deg < 7; deg += 1) {
      const degRootPc = (safeRootPc + scaleDef.intervals[deg]) % 12;
      const thirdSemi =
        (scaleDef.intervals[(deg + 2) % 7] - scaleDef.intervals[deg] + 12) % 12;
      const fifthSemi =
        (scaleDef.intervals[(deg + 4) % 7] - scaleDef.intervals[deg] + 12) % 12;
      const seventhSemi =
        (scaleDef.intervals[(deg + 6) % 7] - scaleDef.intervals[deg] + 12) % 12;

      let triadQuality = 'major';
      let triadRoman = romanMajor[deg];
      if (thirdSemi === 3 && fifthSemi === 6) {
        triadQuality = 'dim';
        triadRoman = `${romanMajor[deg].toLowerCase()}°`;
      } else if (thirdSemi === 4 && fifthSemi === 8) {
        triadQuality = 'aug';
        triadRoman = `${romanMajor[deg]}+`;
      } else if (thirdSemi === 3) {
        triadQuality = 'minor';
        triadRoman = romanMajor[deg].toLowerCase();
      }

      let seventhQuality = 'maj7';
      let seventhRoman = `${romanMajor[deg]}maj7`;
      if (triadQuality === 'major' && seventhSemi === 10) {
        seventhQuality = '7';
        seventhRoman = `${romanMajor[deg]}7`;
      } else if (triadQuality === 'minor' && seventhSemi === 10) {
        seventhQuality = 'm7';
        seventhRoman = `${romanMajor[deg].toLowerCase()}7`;
      } else if (triadQuality === 'minor' && seventhSemi === 11) {
        seventhQuality = 'm_maj7';
        seventhRoman = `${romanMajor[deg].toLowerCase()}(maj7)`;
      } else if (triadQuality === 'dim' && seventhSemi === 10) {
        seventhQuality = 'm7b5';
        seventhRoman = `${romanMajor[deg].toLowerCase()}ø7`;
      } else if (triadQuality === 'dim' && seventhSemi === 9) {
        seventhQuality = 'dim7';
        seventhRoman = `${romanMajor[deg].toLowerCase()}°7`;
      }

      const triad = buildKeyboardChordVoicing({
        rootPc: degRootPc,
        qualityId: triadQuality,
        baseOctave,
        preferFlats: flats,
      });
      diatonicTriads.push({ ...triad, roman: triadRoman, degree: deg + 1 });

      const seventh = buildKeyboardChordVoicing({
        rootPc: degRootPc,
        qualityId: seventhQuality,
        baseOctave,
        preferFlats: flats,
      });
      diatonicSevenths.push({ ...seventh, roman: seventhRoman, degree: deg + 1 });
    }
  }

  return {
    rootPc: safeRootPc,
    rootName: getNoteName(safeRootPc, flats),
    preferFlats: flats,
    scale: scaleDef,
    octaves: safeOctaves,
    noteNames,
    ascendingMidi,
    degreeByPc,
    pitchClassSet,
    fingersByMidi,
    diatonicTriads,
    diatonicSevenths,
    intervalLabels: scaleDef.intervals.map((semi) => {
      const found = INTERVAL_LABELS.find((i) => i.semitones === semi);
      return found ? found.short : `${semi}st`;
    }),
  };
}

/**
 * Generates questions for the Keyboard "Guess the Key" / Ear / Chord game.
 */
export function buildKeyboardGameQuestion({
  challengeType = 'note', // 'note' | 'ear' | 'chord'
  rangeId = '1oct',
  notePool = 'natural', // 'natural' | 'chromatic'
  chordDifficulty = 'triads',
  prevTarget = null,
  rngFn = Math.random,
} = {}) {
  const rand = typeof rngFn === 'function' ? rngFn : Math.random;
  const pickOne = (arr) => arr[Math.min(arr.length - 1, Math.max(0, Math.floor(rand() * arr.length)))];

  if (challengeType === 'chord') {
    const diff =
      KEYBOARD_CHORD_DIFFICULTIES.find((d) => d.id === chordDifficulty) ||
      KEYBOARD_CHORD_DIFFICULTIES[0];
    const rootCandidates = notePool === 'natural' ? NATURAL_KEY_NOTES.map((n) => n.index) : CHROMATIC_NOTES.map((n) => n.index);

    let rootPc = pickOne(rootCandidates);
    let qualityId = pickOne(diff.qualityIds);
    // Avoid immediate duplicate chord
    if (prevTarget && prevTarget.kind === 'chord' && rootCandidates.length > 1) {
      let guard = 0;
      while (rootPc === prevTarget.rootPc && qualityId === prevTarget.qualityId && guard < 8) {
        rootPc = pickOne(rootCandidates);
        qualityId = pickOne(diff.qualityIds);
        guard += 1;
      }
    }

    const chord = buildKeyboardChordVoicing({ rootPc, qualityId, baseOctave: 4 });
    // Build 4 unique multiple-choice options mixing same-root qualities & nearby-root same-quality
    const optionMap = new Map();
    optionMap.set(chord.baseSymbol, {
      id: `${chord.rootPc}:${chord.quality.id}`,
      rootPc: chord.rootPc,
      qualityId: chord.quality.id,
      label: chord.baseSymbol,
      subLabel: chord.quality.name,
    });

    const otherQualities = diff.qualityIds.filter((qid) => qid !== chord.quality.id);
    if (otherQualities.length > 0) {
      const altQ = pickOne(otherQualities);
      const alt = buildKeyboardChordVoicing({ rootPc: chord.rootPc, qualityId: altQ, baseOctave: 4 });
      optionMap.set(alt.baseSymbol, {
        id: `${alt.rootPc}:${alt.quality.id}`,
        rootPc: alt.rootPc,
        qualityId: alt.quality.id,
        label: alt.baseSymbol,
        subLabel: alt.quality.name,
      });
    }

    let attempts = 0;
    while (optionMap.size < 4 && attempts < 30) {
      const rPc = pickOne(rootCandidates);
      const qId = pickOne(diff.qualityIds);
      const candidate = buildKeyboardChordVoicing({ rootPc: rPc, qualityId: qId, baseOctave: 4 });
      if (!optionMap.has(candidate.baseSymbol)) {
        optionMap.set(candidate.baseSymbol, {
          id: `${candidate.rootPc}:${candidate.quality.id}`,
          rootPc: candidate.rootPc,
          qualityId: candidate.quality.id,
          label: candidate.baseSymbol,
          subLabel: candidate.quality.name,
        });
      }
      attempts += 1;
    }

    // Deterministic fallback ensures 4 distinct options even under skewed RNG or tight collisions
    if (optionMap.size < 4) {
      for (const rPc of rootCandidates) {
        if (optionMap.size >= 4) break;
        for (const qId of diff.qualityIds) {
          if (optionMap.size >= 4) break;
          const candidate = buildKeyboardChordVoicing({ rootPc: rPc, qualityId: qId, baseOctave: 4 });
          if (!optionMap.has(candidate.baseSymbol)) {
            optionMap.set(candidate.baseSymbol, {
              id: `${candidate.rootPc}:${candidate.quality.id}`,
              rootPc: candidate.rootPc,
              qualityId: candidate.quality.id,
              label: candidate.baseSymbol,
              subLabel: candidate.quality.name,
            });
          }
        }
      }
    }

    // Shuffle options deterministically via rand
    const options = Array.from(optionMap.values());
    for (let i = options.length - 1; i > 0; i -= 1) {
      const j = Math.floor(rand() * (i + 1));
      [options[i], options[j]] = [options[j], options[i]];
    }

    return {
      kind: 'chord',
      id: `chord:${chord.rootPc}:${chord.quality.id}`,
      rootPc: chord.rootPc,
      qualityId: chord.quality.id,
      answerId: `${chord.rootPc}:${chord.quality.id}`,
      answerLabel: chord.baseSymbol,
      midiNotes: chord.midiNotes,
      notesLabel: chord.notes.join(' · '),
      formulaLabel: chord.quality.degrees.join('–'),
      qualityName: chord.quality.name,
      options,
    };
  }

  // Single key / Ear note challenge
  const range =
    KEYBOARD_GAME_RANGES.find((r) => r.id === rangeId) || KEYBOARD_GAME_RANGES[0];
  const pool = [];
  for (let midi = range.startMidi; midi <= range.endMidi; midi += 1) {
    const info = midiToNoteInfo(midi);
    if (notePool === 'natural' && !info.isNatural) continue;
    pool.push(info);
  }

  let candidates = pool;
  if (prevTarget && prevTarget.kind === 'note' && pool.length > 1) {
    const diffPc = pool.filter((n) => n.pc !== prevTarget.pc);
    if (diffPc.length > 0) candidates = diffPc;
  }

  const chosen = pickOne(candidates);
  return {
    kind: 'note',
    challengeType,
    id: `note:${chosen.midi}`,
    midi: chosen.midi,
    pc: chosen.pc,
    octave: chosen.octave,
    sharpName: chosen.sharpName,
    flatName: chosen.flatName,
    dualLabel: chosen.dualLabel,
    fullName: chosen.fullName,
    isBlack: chosen.isBlack,
    midiNotes: [chosen.midi],
  };
}

export function buildKeyboardLandmarkTip(target) {
  if (!target) return '';
  if (target.kind === 'chord') {
    return `${target.answerLabel} (${target.qualityName}) uses notes ${target.notesLabel} (formula ${target.formulaLabel}).`;
  }
  const { pc, dualLabel, isBlack, fullName } = target;
  if (pc === 0) return `${fullName} sits immediately to the left of the group of 2 black keys.`;
  if (pc === 1) return `${fullName} is the left black key in the group of 2 (between C and D).`;
  if (pc === 2) return `${fullName} sits centered between the group of 2 black keys.`;
  if (pc === 3) return `${fullName} is the right black key in the group of 2 (between D and E).`;
  if (pc === 4) return `${fullName} sits immediately to the right of the group of 2 black keys.`;
  if (pc === 5) return `${fullName} sits immediately to the left of the group of 3 black keys.`;
  if (pc === 6) return `${fullName} is the leftmost black key in the group of 3 (between F and G).`;
  if (pc === 7) return `${fullName} sits inside the group of 3 black keys, just right of F#.`;
  if (pc === 8) return `${fullName} is the middle black key in the group of 3 (between G and A).`;
  if (pc === 9) return `${fullName} sits inside the group of 3 black keys, just left of Bb/A#.`;
  if (pc === 10) return `${fullName} is the rightmost black key in the group of 3 (between A and B).`;
  if (isBlack) return `${dualLabel} sits on a black key group.`;
  return `${fullName} sits immediately to the right of the group of 3 black keys.`;
}

export function evaluateKeyboardGuess(target, guess, responseMs = 0) {
  if (!target) return null;
  const landmarkTip = buildKeyboardLandmarkTip(target);

  if (target.kind === 'chord') {
    const isCorrect = guess === target.answerId;
    const guessedOpt = target.options.find((o) => o.id === guess);
    return {
      isCorrect,
      kind: 'chord',
      answerId: target.answerId,
      guessedId: guess,
      correctLabel: target.answerLabel,
      guessedLabel: guessedOpt ? guessedOpt.label : '?',
      feedbackTitle: isCorrect
        ? `Correct! That chord is ${target.answerLabel}`
        : `Not quite — you picked ${guessedOpt ? guessedOpt.label : '?'}, answer is ${target.answerLabel}`,
      landmarkTip,
      responseMs: Math.max(0, Number(responseMs) || 0),
    };
  }

  const guessedPc = ((Math.round(Number(guess)) % 12) + 12) % 12;
  const isCorrect = guessedPc === target.pc;
  const guessedMeta = CHROMATIC_NOTES[guessedPc];
  return {
    isCorrect,
    kind: 'note',
    targetPc: target.pc,
    guessedPc,
    correctLabel: target.dualLabel,
    guessedLabel: guessedMeta ? guessedMeta.label : '?',
    feedbackTitle: isCorrect
      ? `Correct! That key is ${target.dualLabel} (${target.fullName})`
      : `Not quite — you picked ${guessedMeta ? guessedMeta.label : '?'}, answer is ${target.dualLabel} (${target.fullName})`,
    landmarkTip,
    responseMs: Math.max(0, Number(responseMs) || 0),
  };
}

const DEFAULT_KB_STATS = {
  bestBlitzScore: 0,
  bestQuizScore: 0,
  bestStreak: 0,
  totalCorrect: 0,
  totalAttempts: 0,
};

function getSafeStorage(storageOverride) {
  if (storageOverride) return storageOverride;
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    return null;
  }
  return null;
}

export function loadKeyboardGameStats(storageOverride = null) {
  const storage = getSafeStorage(storageOverride);
  if (!storage) return { ...DEFAULT_KB_STATS };
  try {
    const raw = storage.getItem(KEYBOARD_GAME_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_KB_STATS };
    const parsed = JSON.parse(raw);
    return {
      bestBlitzScore: Math.max(0, Number(parsed?.bestBlitzScore) || 0),
      bestQuizScore: Math.max(0, Number(parsed?.bestQuizScore) || 0),
      bestStreak: Math.max(0, Number(parsed?.bestStreak) || 0),
      totalCorrect: Math.max(0, Number(parsed?.totalCorrect) || 0),
      totalAttempts: Math.max(0, Number(parsed?.totalAttempts) || 0),
    };
  } catch {
    return { ...DEFAULT_KB_STATS };
  }
}

export function saveKeyboardGameStats(stats, storageOverride = null) {
  const safe = {
    bestBlitzScore: Math.max(0, Number(stats?.bestBlitzScore) || 0),
    bestQuizScore: Math.max(0, Number(stats?.bestQuizScore) || 0),
    bestStreak: Math.max(0, Number(stats?.bestStreak) || 0),
    totalCorrect: Math.max(0, Number(stats?.totalCorrect) || 0),
    totalAttempts: Math.max(0, Number(stats?.totalAttempts) || 0),
  };
  const storage = getSafeStorage(storageOverride);
  if (storage) {
    try {
      storage.setItem(KEYBOARD_GAME_STORAGE_KEY, JSON.stringify(safe));
    } catch {
      // ignore storage quota errors
    }
  }
  return safe;
}
