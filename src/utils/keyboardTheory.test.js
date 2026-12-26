import test from 'node:test';
import assert from 'node:assert/strict';

import {
  buildKeyboardChordVoicing,
  buildKeyboardGameQuestion,
  buildKeyboardScale,
  buildPianoKeys,
  detectChordFromMidis,
  evaluateKeyboardGuess,
  loadKeyboardGameStats,
  parseKeyboardChordQuery,
  saveKeyboardGameStats,
} from './keyboardTheory.js';
import { CHROMATIC_NOTES, CHORD_QUALITIES } from './musicTheory.js';

test('buildPianoKeys produces accurate white/black geometry and keyboard shortcuts', () => {
  const kb = buildPianoKeys(48, 72); // C3..C5 (2 octaves + top C)
  assert.equal(kb.whiteKeys.length, 15);
  assert.equal(kb.blackKeys.length, 10);
  assert.equal(kb.allKeys.length, 25);
  assert.equal(kb.whiteKeys[0].fullName, 'C3');
  assert.equal(kb.whiteKeys[kb.whiteKeys.length - 1].fullName, 'C5');
  assert.equal(kb.keyByShortcut.get('a'), 48);
  assert.equal(kb.keyByShortcut.get('w'), 49);
  assert.ok(kb.blackKeys.every((bk) => bk.leftPct > 0 && bk.leftPct < 100));
});

test('all 12 roots x 25 chord qualities build valid ascending keyboard voicings and inversions', () => {
  for (const note of CHROMATIC_NOTES) {
    for (const q of CHORD_QUALITIES) {
      const rootVoicing = buildKeyboardChordVoicing({
        rootPc: note.index,
        qualityId: q.id,
        inversion: 0,
        baseOctave: 4,
      });
      assert.equal(rootVoicing.midiNotes.length, q.intervals.length);
      for (let i = 1; i < rootVoicing.midiNotes.length; i += 1) {
        assert.ok(rootVoicing.midiNotes[i] > rootVoicing.midiNotes[i - 1]);
      }

      if (q.intervals.length >= 3) {
        const inv1 = buildKeyboardChordVoicing({
          rootPc: note.index,
          qualityId: q.id,
          inversion: 1,
          baseOctave: 4,
        });
        assert.equal(inv1.inversion, 1);
        assert.ok(inv1.symbol.includes('/'));
      }
    }
  }
});

test('parseKeyboardChordQuery handles slash inversions and extended symbols', () => {
  const ce = parseKeyboardChordQuery('C/E');
  assert.ok(ce.exact);
  assert.equal(ce.exact.rootPc, 0);
  assert.equal(ce.exact.quality.id, 'major');
  assert.equal(ce.exact.inversion, 1);
  assert.equal(ce.exact.symbol, 'C/E');

  const fsharp = parseKeyboardChordQuery('F#m7b5');
  assert.ok(fsharp.exact);
  assert.equal(fsharp.exact.rootPc, 6);
  assert.equal(fsharp.exact.quality.id, 'm7b5');

  const bb = parseKeyboardChordQuery('Bbmaj7');
  assert.ok(bb.exact);
  assert.equal(bb.exact.rootPc, 10);
  assert.equal(bb.exact.quality.id, 'maj7');
});

test('detectChordFromMidis identifies root-position and inverted chords', () => {
  const cMaj = detectChordFromMidis([60, 64, 67]);
  assert.equal(cMaj.symbol, 'C');

  const cInv1 = detectChordFromMidis([64, 67, 72]);
  assert.equal(cInv1.symbol, 'C/E');

  const g7 = detectChordFromMidis([55, 59, 62, 65]);
  assert.equal(g7.symbol, 'G7');

  assert.equal(detectChordFromMidis([60]), null);
});

test('buildKeyboardScale computes notes, fingerings, diatonic triads and 7th chords', () => {
  const cMaj = buildKeyboardScale(0, 'major', 1, 4);
  assert.deepEqual(cMaj.noteNames, ['C', 'D', 'E', 'F', 'G', 'A', 'B']);
  assert.equal(cMaj.ascendingMidi.length, 8);
  assert.equal(cMaj.diatonicTriads.length, 7);
  assert.equal(cMaj.diatonicSevenths.length, 7);
  assert.equal(cMaj.diatonicSevenths[0].symbol, 'Cmaj7');
  assert.equal(cMaj.diatonicSevenths[4].symbol, 'G7');
  assert.equal(cMaj.diatonicSevenths[6].symbol, 'Bm7b5');
});

test('Guess the Key game generates valid note/chord questions, evaluates answers, and persists stats', () => {
  const noteQ = buildKeyboardGameQuestion({
    challengeType: 'note',
    rangeId: '1oct',
    notePool: 'natural',
    rngFn: () => 0.1,
  });
  assert.equal(noteQ.kind, 'note');
  assert.equal(evaluateKeyboardGuess(noteQ, noteQ.pc).isCorrect, true);
  assert.equal(evaluateKeyboardGuess(noteQ, (noteQ.pc + 1) % 12).isCorrect, false);

  const chordQ = buildKeyboardGameQuestion({
    challengeType: 'chord',
    chordDifficulty: 'sevenths',
    rngFn: () => 0.25,
  });
  assert.equal(chordQ.kind, 'chord');
  assert.equal(chordQ.options.length, 4);
  assert.equal(evaluateKeyboardGuess(chordQ, chordQ.answerId).isCorrect, true);

  const mem = {};
  const storage = {
    getItem: (k) => (k in mem ? mem[k] : null),
    setItem: (k, v) => { mem[k] = String(v); },
  };
  saveKeyboardGameStats({ bestBlitzScore: 14, bestQuizScore: 9, bestStreak: 7, totalCorrect: 20, totalAttempts: 24 }, storage);
  const loaded = loadKeyboardGameStats(storage);
  assert.deepEqual(loaded, { bestBlitzScore: 14, bestQuizScore: 9, bestStreak: 7, totalCorrect: 20, totalAttempts: 24 });
});
