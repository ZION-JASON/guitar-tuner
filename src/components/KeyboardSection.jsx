import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CHROMATIC_NOTES,
  CHORD_QUALITIES,
  SCALE_DEFINITIONS,
  getNoteName,
  shouldPreferFlats,
} from '../utils/musicTheory';
import { learnAudio } from '../utils/audioSynth';
import {
  KEYBOARD_CHORD_CATEGORIES,
  KEYBOARD_SPREAD_OPTIONS,
  KEYBOARD_VOICES,
  buildKeyboardChordVoicing,
  buildKeyboardScale,
  buildPianoKeys,
  detectChordFromMidis,
  getInversionLabel,
  getMaxInversionCount,
  midiToNoteInfo,
  parseKeyboardChordQuery,
} from '../utils/keyboardTheory';
import { DEFAULT_KEYBOARD_STATE } from '../utils/navigationHistory';
import PianoKeyboard, { MiniPianoChordPreview } from './PianoKeyboard';
import KeyboardKeyGame from './KeyboardKeyGame';
import {
  ConnectedFolderPanel,
  ConnectedFolderTabs,
  SegmentedPillControl,
  UnderlineHoverTabs,
} from './MotionNavPrimitives';

const KEYBOARD_TABS = [
  { id: 'chords', label: 'Chords & Library', mobileLabel: 'Chords' },
  { id: 'scales', label: 'Scales & Modes', mobileLabel: 'Scales' },
  { id: 'keygame', label: 'Guess the Key', mobileLabel: 'Key Game' },
];

const PLAY_STYLE_OPTIONS = [
  { id: 'block', label: 'Block' },
  { id: 'arpeggio', label: 'Arp' },
  { id: 'broken', label: 'Broken' },
];

const LABEL_MODE_OPTIONS = [
  { id: 'notes', label: 'Notes', mobileLabel: 'Notes' },
  { id: 'degrees', label: 'Degrees', mobileLabel: 'Deg' },
  { id: 'fingers', label: 'Fingers', mobileLabel: 'Fing' },
  { id: 'keys', label: 'Keys', mobileLabel: 'Keys', desktopOnly: true },
  { id: 'off', label: 'Off', mobileLabel: 'Off' },
];

const QUICK_CHORD_SEARCHES = ['Cmaj7', 'C/E', 'F#m7b5', 'Bbmaj9', 'G13', 'Dm7'];

function snapEndToNaturalBoundary(midi) {
  let m = Math.min(96, Math.round(midi));
  const pc = ((m % 12) + 12) % 12;
  // Avoid ending visually on a clipped black key
  if ([1, 3, 6, 8, 10].includes(pc)) {
    m += 1;
  }
  return Math.min(96, m);
}

function snapStartToNaturalBoundary(midi) {
  let m = Math.max(24, Math.round(midi));
  const pc = ((m % 12) + 12) % 12;
  if ([1, 3, 6, 8, 10].includes(pc)) {
    m -= 1;
  }
  return Math.max(24, m);
}

const KeyboardSection = ({
  refFrequency = 440,
  keyboardState,
  onUpdateKeyboard,
  canGoBack = false,
  prevLabel = null,
  onGoBack,
}) => {
  const kb = { ...DEFAULT_KEYBOARD_STATE, ...(keyboardState || {}) };
  const {
    tab,
    rootPc,
    qualityId,
    inversion,
    spread,
    chordCategory,
    chordQuery,
    scaleId,
    scaleOctaves,
    voice,
    playStyle,
    labelMode,
    octaveShift,
  } = kb;

  const [sustainOn, setSustainOn] = useState(true);
  const [diatonicMode, setDiatonicMode] = useState('sevenths'); // 'triads' | 'sevenths'
  const [previewDiatonicChord, setPreviewDiatonicChord] = useState(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [playbackLabel, setPlaybackLabel] = useState('');
  const [animActiveMidis, setAnimActiveMidis] = useState(() => new Set());
  const [heldMidis, setHeldMidis] = useState(() => new Set());

  const activeTokensRef = useRef(new Map());
  const compKeyDownRef = useRef(new Map());
  const stepClearTimerRef = useRef(null);

  const updateKb = useCallback(
    (patch, options) => {
      if (onUpdateKeyboard) onUpdateKeyboard(patch, options);
    },
    [onUpdateKeyboard]
  );

  // Warm sampled Grand Piano audio on entry and stop hanging voices on unmount
  useEffect(() => {
    learnAudio.warmInstrument('piano');
    return () => {
      if (stepClearTimerRef.current) clearTimeout(stepClearTimerRef.current);
      learnAudio.stopAll();
      learnAudio.stopPianoKeys();
      activeTokensRef.current.clear();
      compKeyDownRef.current.clear();
    };
  }, []);

  const stopPlayback = useCallback(() => {
    if (stepClearTimerRef.current) {
      clearTimeout(stepClearTimerRef.current);
      stepClearTimerRef.current = null;
    }
    learnAudio.stopAll();
    learnAudio.stopPianoKeys();
    activeTokensRef.current.clear();
    setHeldMidis(new Set());
    setAnimActiveMidis(new Set());
    setIsPlaying(false);
    setPlaybackLabel('');
  }, []);

  // Clear temporary scale chord preview when root, scale, or tab changes
  useEffect(() => {
    setPreviewDiatonicChord(null);
  }, [rootPc, scaleId, tab]);

  const activeTabIndex = Math.max(
    0,
    KEYBOARD_TABS.findIndex((t) => t.id === tab)
  );
  const preferFlats = shouldPreferFlats(rootPc);
  const baseOctave = 4 + octaveShift;

  // Active chord voicing
  const activeChord = useMemo(
    () =>
      buildKeyboardChordVoicing({
        rootPc,
        qualityId,
        inversion,
        baseOctave,
        spread,
      }),
    [rootPc, qualityId, inversion, baseOctave, spread]
  );

  const maxInversions = getMaxInversionCount(activeChord.quality);

  // Active scale data (includes diatonicTriads and diatonicSevenths)
  const activeScale = useMemo(
    () => buildKeyboardScale(rootPc, scaleId, scaleOctaves, baseOctave),
    [rootPc, scaleId, scaleOctaves, baseOctave]
  );

  // Determine the visible piano range so highlighted notes are never clipped
  const { startMidi, endMidi } = useMemo(() => {
    let lo = 48 + octaveShift * 12; // Default C3
    let hi = 72 + octaveShift * 12; // Default C5

    if (tab === 'chords') {
      const minNote = Math.min(...activeChord.midiNotes);
      const maxNote = Math.max(...activeChord.midiNotes);
      if (minNote < lo) lo = Math.floor(minNote / 12) * 12;
      if (maxNote > hi) hi = Math.max(hi, Math.ceil((maxNote + 1) / 12) * 12);
    } else if (tab === 'scales') {
      const notesToFit = previewDiatonicChord
        ? previewDiatonicChord.midiNotes
        : activeScale.ascendingMidi;
      const minNote = Math.min(...notesToFit);
      const maxNote = Math.max(...notesToFit);
      if (minNote < lo) lo = Math.floor(minNote / 12) * 12;
      if (maxNote > hi) hi = maxNote;
    }

    // Clamp to reasonable acoustic piano bounds and end on white keys
    return {
      startMidi: snapStartToNaturalBoundary(Math.max(24, lo)),
      endMidi: snapEndToNaturalBoundary(Math.min(96, Math.max(lo + 12, hi))),
    };
  }, [tab, octaveShift, activeChord, activeScale, previewDiatonicChord]);

  const pianoRangeLabel = useMemo(() => {
    const startInfo = midiToNoteInfo(startMidi);
    const endInfo = midiToNoteInfo(endMidi);
    return `${startInfo.fullName}–${endInfo.fullName}`;
  }, [startMidi, endMidi]);

  const shortcutMap = useMemo(
    () => buildPianoKeys(startMidi, endMidi, preferFlats).keyByShortcut,
    [startMidi, endMidi, preferFlats]
  );

  // Live chord detector from held notes
  const heldSorted = useMemo(
    () => Array.from(heldMidis).sort((a, b) => a - b),
    [heldMidis]
  );
  const detectedChord = useMemo(
    () => detectChordFromMidis(heldSorted),
    [heldSorted]
  );

  const combinedActiveMidis = useMemo(() => {
    if (heldMidis.size === 0 && animActiveMidis.size === 0) return null;
    const merged = new Set(heldMidis);
    for (const m of animActiveMidis) merged.add(m);
    return merged;
  }, [heldMidis, animActiveMidis]);

  // Pointer & computer-key sound handlers
  const handleKeyDown = useCallback(
    (midi) => {
      if (activeTokensRef.current.has(midi)) return;
      const token = learnAudio.startPianoKey(midi, refFrequency, {
        voice,
        sustain: sustainOn,
        velocity: 0.94,
      });
      if (token) activeTokensRef.current.set(midi, token);
      setHeldMidis((prev) => {
        const next = new Set(prev);
        next.add(midi);
        return next;
      });
    },
    [refFrequency, voice, sustainOn]
  );

  const handleKeyUp = useCallback(
    (midi) => {
      const token = activeTokensRef.current.get(midi);
      if (token) {
        learnAudio.releasePianoKey(token, { sustain: sustainOn });
        activeTokensRef.current.delete(midi);
      }
      setHeldMidis((prev) => {
        if (!prev.has(midi)) return prev;
        const next = new Set(prev);
        next.delete(midi);
        return next;
      });
    },
    [sustainOn]
  );

  // Desktop computer-keyboard playability on Chords & Scales tabs
  useEffect(() => {
    if (tab === 'keygame') return undefined;

    const onKeyDown = (e) => {
      if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
      const tag = e.target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      const key = e.key.toLowerCase();
      const midi = shortcutMap.get(key);
      if (midi === undefined || compKeyDownRef.current.has(key)) return;
      compKeyDownRef.current.set(key, midi);
      handleKeyDown(midi);
    };

    const onKeyUp = (e) => {
      const key = e.key.toLowerCase();
      const midi = compKeyDownRef.current.get(key);
      if (midi === undefined) return;
      compKeyDownRef.current.delete(key);
      handleKeyUp(midi);
    };

    const onBlur = () => {
      compKeyDownRef.current.forEach((midi) => handleKeyUp(midi));
      compKeyDownRef.current.clear();
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [tab, shortcutMap, handleKeyDown, handleKeyUp]);

  // Playback actions
  const playChordVoicing = useCallback(
    (chord, overrideStyle = playStyle) => {
      if (!chord || !chord.midiNotes?.length) return;
      if (stepClearTimerRef.current) clearTimeout(stepClearTimerRef.current);
      setIsPlaying(true);
      setPlaybackLabel(chord.symbol);
      if (overrideStyle === 'block') {
        setAnimActiveMidis(new Set(chord.midiNotes));
      } else {
        setAnimActiveMidis(new Set());
      }
      learnAudio.playPianoChord(chord.midiNotes, refFrequency, {
        voice,
        style: overrideStyle,
        sustain: sustainOn,
        onStep:
          overrideStyle === 'block'
            ? null
            : (midi) => {
                setAnimActiveMidis(new Set([midi]));
              },
        onComplete: () => {
          setAnimActiveMidis(new Set());
          setIsPlaying(false);
          setPlaybackLabel('');
        },
      });
    },
    [playStyle, refFrequency, voice, sustainOn]
  );

  const playScalePattern = useCallback(
    (direction = 'up') => {
      const asc = activeScale.ascendingMidi;
      let seq = asc;
      let label = `${activeScale.rootName} ${activeScale.scale.name}`;
      if (direction === 'down') {
        seq = [...asc].reverse();
        label = `${label} ↓`;
      } else if (direction === 'updown') {
        seq = [...asc, ...asc.slice(0, -1).reverse()];
        label = `${label} ↑↓`;
      } else {
        label = `${label} ↑`;
      }

      if (stepClearTimerRef.current) clearTimeout(stepClearTimerRef.current);
      setPreviewDiatonicChord(null);
      setIsPlaying(true);
      setPlaybackLabel(label);
      learnAudio.playPianoSequence(seq, refFrequency, {
        voice,
        stepMs: direction === 'updown' ? 195 : 225,
        onStep: (_idx, midi) => {
          setAnimActiveMidis(new Set([midi]));
        },
        onComplete: () => {
          setAnimActiveMidis(new Set());
          setIsPlaying(false);
          setPlaybackLabel('');
        },
      });
    },
    [activeScale, refFrequency, voice]
  );

  // Chord search & filtered library
  const parsedSearch = useMemo(
    () => parseKeyboardChordQuery(chordQuery, rootPc),
    [chordQuery, rootPc]
  );

  const filteredLibraryChords = useMemo(() => {
    const trimmed = chordQuery.trim();
    if (trimmed) {
      return parsedSearch.matches;
    }
    const qualities =
      chordCategory === 'All'
        ? CHORD_QUALITIES
        : CHORD_QUALITIES.filter((q) => q.category === chordCategory);
    return qualities.map((q) =>
      buildKeyboardChordVoicing({
        rootPc,
        qualityId: q.id,
        inversion: 0,
        baseOctave: 4,
        preferFlats,
      })
    );
  }, [chordQuery, parsedSearch, chordCategory, rootPc, preferFlats]);

  const handleLoadChord = useCallback(
    (chord, shouldPlay = false) => {
      updateKb(
        {
          rootPc: chord.rootPc,
          qualityId: chord.quality.id,
          inversion: chord.inversion || 0,
        },
        { replace: true }
      );
      if (shouldPlay) {
        playChordVoicing(chord, playStyle);
      }
    },
    [updateKb, playChordVoicing, playStyle]
  );

  const handleSelectRoot = (nextRootPc) => {
    const safeInv = Math.min(inversion, Math.max(0, maxInversions - 1));
    updateKb({ rootPc: nextRootPc, inversion: safeInv }, { replace: true });
    if (tab === 'chords') {
      const nextChord = buildKeyboardChordVoicing({
        rootPc: nextRootPc,
        qualityId,
        inversion: safeInv,
        baseOctave,
        spread,
      });
      playChordVoicing(nextChord, 'block');
    }
  };

  const handleTabChange = (nextTab) => {
    if (nextTab === tab) return;
    stopPlayback();
    updateKb({ tab: nextTab });
  };

  const scaleDiadList =
    diatonicMode === 'sevenths'
      ? activeScale.diatonicSevenths
      : activeScale.diatonicTriads;

  // Determine what the main PianoKeyboard highlights on Scales tab
  const scaleHighlightMidis = previewDiatonicChord
    ? previewDiatonicChord.midiNotes
    : activeScale.ascendingMidi;
  const scaleRootPc = previewDiatonicChord ? previewDiatonicChord.rootPc : rootPc;
  const scaleDegreeByPc = previewDiatonicChord
    ? previewDiatonicChord.degreeByPc
    : activeScale.degreeByPc;
  const scaleFingersByMidi = previewDiatonicChord
    ? previewDiatonicChord.fingersByMidi
    : activeScale.fingersByMidi;

  const groupedScales = useMemo(() => {
    const groups = new Map();
    SCALE_DEFINITIONS.forEach((s) => {
      if (!groups.has(s.category)) groups.set(s.category, []);
      groups.get(s.category).push(s);
    });
    return Array.from(groups.entries());
  }, []);

  const activeVoiceMeta =
    KEYBOARD_VOICES.find((v) => v.id === voice) || KEYBOARD_VOICES[0];

  const desktopLabelItems = LABEL_MODE_OPTIONS.map((opt) => ({
    id: opt.id,
    label: opt.label,
  }));
  const mobileLabelItems = LABEL_MODE_OPTIONS.filter((o) => !o.desktopOnly).map((opt) => ({
    id: opt.id,
    label: opt.mobileLabel,
  }));

  return (
    <div className="flex flex-col gap-3.5 sm:gap-4">
      {/* Top Keyboard Lab Header Panel */}
      <section className="glass-panel rounded-[18px] p-3.5 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-3.5">
        <div className="flex flex-col gap-1.5 min-w-0">
          {canGoBack && prevLabel && onGoBack && (
            <button
              type="button"
              onClick={onGoBack}
              className="self-start inline-flex items-center gap-1.5 font-mono text-[11px] text-cyan-300 hover:text-cyan-200 cursor-pointer mb-0.5"
            >
              <span aria-hidden="true">←</span>
              <span>Back to {prevLabel}</span>
            </button>
          )}
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <h1 className="font-display font-bold text-xl sm:text-2xl text-white tracking-tight">
              Keyboard &amp; Piano Lab
            </h1>
            <span className="font-mono text-[11px] text-cyan-300">
              {activeVoiceMeta.desc}
            </span>
          </div>
          <p className="font-sans text-xs sm:text-sm text-slate-300">
            Explore chords, inversions, 7ths, scales, and diatonic harmony with realistic sampled Grand Piano audio, or train your eye and ear in Guess the Key.
          </p>
        </div>

        {/* Voice Switcher */}
        <SegmentedPillControl
          ariaLabel="Keyboard Sound Voice"
          items={KEYBOARD_VOICES.map((v) => ({
            id: v.id,
            label: (
              <>
                <span className="sm:hidden">{v.shortLabel}</span>
                <span className="hidden sm:inline">{v.label}</span>
              </>
            ),
            ariaLabel: v.label,
          }))}
          value={voice}
          onChange={(nextVoice) => {
            updateKb({ voice: nextVoice }, { replace: true });
            if (nextVoice === 'piano') learnAudio.warmInstrument('piano');
          }}
          variant="cyan"
          size="sm"
          responsiveGridCols="grid-cols-3 sm:inline-flex"
          className="w-full lg:w-auto shrink-0"
        />
      </section>

      {/* Connected Folder-Style Tabs + Main Panel */}
      <div>
        <ConnectedFolderTabs
          ariaLabel="Keyboard Lab Sections"
          items={KEYBOARD_TABS}
          value={tab}
          onChange={handleTabChange}
        />

        <ConnectedFolderPanel
          activeIndex={activeTabIndex}
          ariaLabel="Keyboard Lab Content"
          className="p-3 sm:p-5 flex flex-col gap-4"
        >
          {/* Shared Keyboard Controls Bar (Chords & Scales) */}
          {tab !== 'keygame' && (
            <div className="glass-recessed rounded-[12px] p-2.5 sm:px-3.5 sm:py-2.5 flex flex-col xl:flex-row xl:items-center justify-between gap-2.5">
              <div className="flex flex-wrap items-center gap-2">
                {/* Octave Range Shift */}
                <div
                  role="group"
                  aria-label="Octave Range Shift"
                  className="inline-flex items-center rounded-[10px] border border-white/14 bg-white/[0.04] overflow-hidden shrink-0"
                >
                  <button
                    type="button"
                    disabled={octaveShift <= -1}
                    onClick={() => updateKb({ octaveShift: octaveShift - 1 }, { replace: true })}
                    aria-label="Shift keyboard down one octave"
                    className="min-h-[36px] min-w-[34px] px-2 font-mono text-sm font-bold text-slate-200 hover:bg-white/10 disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
                  >
                    −
                  </button>
                  <span className="px-2.5 font-mono text-[11px] font-semibold text-cyan-200 tabular-nums whitespace-nowrap border-x border-white/10">
                    {pianoRangeLabel}
                  </span>
                  <button
                    type="button"
                    disabled={octaveShift >= 1}
                    onClick={() => updateKb({ octaveShift: octaveShift + 1 }, { replace: true })}
                    aria-label="Shift keyboard up one octave"
                    className="min-h-[36px] min-w-[34px] px-2 font-mono text-sm font-bold text-slate-200 hover:bg-white/10 disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
                  >
                    +
                  </button>
                </div>

                {/* Sustain Toggle */}
                <button
                  type="button"
                  onClick={() => setSustainOn((p) => !p)}
                  aria-pressed={sustainOn}
                  className={`min-h-[36px] px-3 py-1 rounded-[10px] border font-mono text-[11px] font-semibold whitespace-nowrap cursor-pointer transition-colors ${
                    sustainOn
                      ? 'bg-amber-400/18 text-amber-200 border-amber-300/45'
                      : 'bg-white/[0.04] text-slate-400 border-white/14 hover:text-slate-200'
                  }`}
                >
                  Sustain: {sustainOn ? 'On' : 'Off'}
                </button>

                {/* Play Style (Chords Tab) */}
                {tab === 'chords' && (
                  <SegmentedPillControl
                    ariaLabel="Chord Playback Style"
                    items={PLAY_STYLE_OPTIONS}
                    value={playStyle}
                    onChange={(nextStyle) => updateKb({ playStyle: nextStyle }, { replace: true })}
                    variant="subtle"
                    size="xs"
                    className="shrink-0"
                  />
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between xl:justify-end gap-2">
                {/* Live Chord Detector Readout */}
                <div
                  aria-live="polite"
                  className={`min-h-[34px] px-2.5 py-1 rounded-[9px] border border-white/10 bg-white/[0.03] font-mono text-[11px] items-center gap-2 whitespace-nowrap ${
                    isPlaying || heldSorted.length > 0 ? 'flex' : 'hidden sm:flex'
                  }`}
                >
                  {isPlaying && playbackLabel ? (
                    <>
                      <span className="inline-block w-1.5 h-1.5 rounded-full bg-cyan-400 animate-pulse" />
                      <span className="text-cyan-200 font-semibold">{playbackLabel}</span>
                    </>
                  ) : heldSorted.length > 0 ? (
                    <>
                      <span className="text-slate-300">
                        {heldSorted.map((m) => midiToNoteInfo(m, preferFlats).noteName).join(' · ')}
                      </span>
                      {detectedChord && (
                        <span className="text-amber-300 font-bold">
                          → {detectedChord.symbol}
                        </span>
                      )}
                    </>
                  ) : (
                    <span className="text-slate-400">Tap keys to play &amp; detect chords</span>
                  )}
                </div>

                {/* Key Label Mode */}
                <div className="hidden sm:block shrink-0">
                  <SegmentedPillControl
                    ariaLabel="Key Labels Mode"
                    items={desktopLabelItems}
                    value={labelMode}
                    onChange={(nextMode) => updateKb({ labelMode: nextMode }, { replace: true })}
                    variant="subtle"
                    size="xs"
                  />
                </div>
                <div className="sm:hidden shrink-0">
                  <SegmentedPillControl
                    ariaLabel="Key Labels Mode"
                    items={mobileLabelItems}
                    value={labelMode === 'keys' ? 'notes' : labelMode}
                    onChange={(nextMode) => updateKb({ labelMode: nextMode }, { replace: true })}
                    variant="subtle"
                    size="xs"
                  />
                </div>
              </div>
            </div>
          )}

          {/* TAB 1: CHORDS & LIBRARY */}
          {tab === 'chords' && (
            <div className="flex flex-col gap-4">
              {/* Interactive Main Piano Stage */}
              <PianoKeyboard
                startMidi={startMidi}
                endMidi={endMidi}
                preferFlats={preferFlats}
                highlightedMidis={activeChord.midiNotes}
                rootPc={activeChord.rootPc}
                activeMidis={combinedActiveMidis}
                degreeByPc={activeChord.degreeByPc}
                fingersByMidi={activeChord.fingersByMidi}
                labelMode={labelMode}
                onKeyDown={handleKeyDown}
                onKeyUp={handleKeyUp}
                ariaLabel={`${activeChord.symbol} interactive piano keyboard`}
              />

              {/* Active Chord Spotlight Card */}
              <div className="glass-recessed rounded-[14px] p-3.5 sm:p-4 flex flex-col gap-3">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                  <div className="flex flex-col gap-1 min-w-0">
                    <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                      <h2 className="font-display font-bold text-2xl sm:text-3xl text-white tracking-tight">
                        {activeChord.symbol}
                      </h2>
                      <span className="font-mono text-xs font-semibold text-amber-300">
                        {activeChord.quality.name}
                      </span>
                      <span className="font-mono text-[11px] text-slate-400">
                        {activeChord.inversionLabel} · {activeChord.quality.category}
                      </span>
                    </div>
                    <p className="font-sans text-xs sm:text-sm text-slate-300">
                      {activeChord.quality.description}
                    </p>
                    <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 font-mono text-xs">
                      <span>
                        <span className="text-slate-400">Notes </span>
                        <span className="text-cyan-200 font-semibold">
                          {activeChord.voicingNoteNames.join(' · ')}
                        </span>
                      </span>
                      <span>
                        <span className="text-slate-400">Formula </span>
                        <span className="text-slate-200 font-semibold">
                          {activeChord.quality.degrees.join(' – ')}
                        </span>
                      </span>
                      <span className="text-[11px] text-slate-400">
                        <span className="inline-block w-2 h-2 rounded-[2px] bg-amber-300 mr-1 align-middle" />
                        Root
                        <span className="inline-block w-2 h-2 rounded-[2px] bg-cyan-300 ml-2.5 mr-1 align-middle" />
                        Chord Tone
                      </span>
                    </div>
                  </div>

                  {/* Playback Buttons */}
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => playChordVoicing(activeChord, playStyle)}
                      className="min-h-[42px] px-4 py-2 rounded-[10px] border border-cyan-300 bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-mono text-xs font-bold whitespace-nowrap cursor-pointer active:scale-[0.98] transition-colors"
                    >
                      Play {activeChord.symbol}
                    </button>
                    <button
                      type="button"
                      onClick={() => playChordVoicing(activeChord, 'arpeggio')}
                      className="min-h-[42px] px-3.5 py-2 rounded-[10px] border border-cyan-300/40 bg-cyan-400/14 hover:bg-cyan-400/24 text-cyan-200 font-mono text-xs font-semibold whitespace-nowrap cursor-pointer transition-colors"
                    >
                      Arpeggio
                    </button>
                    {isPlaying && (
                      <button
                        type="button"
                        onClick={stopPlayback}
                        className="min-h-[42px] px-3.5 py-2 rounded-[10px] border border-rose-400/45 bg-rose-500/20 hover:bg-rose-500/30 text-rose-200 font-mono text-xs font-semibold whitespace-nowrap cursor-pointer transition-colors"
                      >
                        Stop
                      </button>
                    )}
                  </div>
                </div>

                {/* Inversion & Spread Controls */}
                <div className="pt-2.5 border-t border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-[11px] text-slate-400 uppercase tracking-wider">
                      Inversion
                    </span>
                    <SegmentedPillControl
                      ariaLabel="Chord Inversion"
                      items={Array.from({ length: maxInversions }, (_, idx) => ({
                        id: String(idx),
                        label: getInversionLabel(idx),
                      }))}
                      value={String(Math.min(inversion, maxInversions - 1))}
                      onChange={(val) => {
                        const nextInv = Number(val) || 0;
                        updateKb({ inversion: nextInv }, { replace: true });
                        const nextChord = buildKeyboardChordVoicing({
                          rootPc,
                          qualityId,
                          inversion: nextInv,
                          baseOctave,
                          spread,
                        });
                        playChordVoicing(nextChord, playStyle);
                      }}
                      variant="subtle"
                      size="xs"
                    />
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-[11px] text-slate-400 uppercase tracking-wider">
                      Voicing
                    </span>
                    <SegmentedPillControl
                      ariaLabel="Chord Voicing Spread"
                      items={KEYBOARD_SPREAD_OPTIONS}
                      value={spread}
                      onChange={(nextSpread) => {
                        updateKb({ spread: nextSpread }, { replace: true });
                        const nextChord = buildKeyboardChordVoicing({
                          rootPc,
                          qualityId,
                          inversion,
                          baseOctave,
                          spread: nextSpread,
                        });
                        playChordVoicing(nextChord, playStyle);
                      }}
                      variant="subtle"
                      size="xs"
                    />
                  </div>
                </div>
              </div>

              {/* 12-Note Root Selector */}
              <div className="flex flex-col gap-2">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-[11px] text-slate-400 uppercase tracking-wider">
                    Root Note
                  </span>
                  <span className="font-mono text-[11px] text-slate-400">
                    All 12 Keys × {CHORD_QUALITIES.length} Qualities
                  </span>
                </div>
                <div
                  role="group"
                  aria-label="Root Note Selector"
                  className="grid grid-cols-6 sm:grid-cols-12 gap-1.5"
                >
                  {CHROMATIC_NOTES.map((note) => {
                    const selected = note.index === rootPc;
                    const display = getNoteName(note.index, shouldPreferFlats(note.index));
                    return (
                      <button
                        key={`kb-root-${note.index}`}
                        type="button"
                        aria-pressed={selected}
                        onClick={() => handleSelectRoot(note.index)}
                        className={`min-h-[40px] rounded-[9px] border font-mono text-xs font-bold cursor-pointer active:scale-[0.97] transition-colors ${
                          selected
                            ? 'bg-cyan-400 border-cyan-200 text-slate-950 shadow-[0_2px_10px_rgba(34,211,238,0.28)]'
                            : 'bg-white/[0.05] hover:bg-white/[0.12] border-white/14 text-slate-200'
                        }`}
                      >
                        {display}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Search Bar + Quick Symbols */}
              <div className="flex flex-col gap-2">
                <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                  <div className="relative flex-1 min-w-0">
                    <input
                      type="search"
                      value={chordQuery}
                      onChange={(e) => updateKb({ chordQuery: e.target.value }, { replace: true })}
                      placeholder="Search chord or slash inversion (e.g. Cmaj7, C/E, F#m7b5, Bbm9, G13)..."
                      aria-label="Search keyboard chords"
                      className="w-full min-h-[42px] px-3.5 py-2 rounded-[10px] border border-white/16 bg-[#070b13]/80 text-white placeholder:text-slate-500 font-mono text-xs focus:outline-none focus:border-cyan-300/60"
                    />
                  </div>
                  {chordQuery.trim() && (
                    <button
                      type="button"
                      onClick={() => updateKb({ chordQuery: '' }, { replace: true })}
                      className="min-h-[42px] px-3.5 py-2 rounded-[10px] border border-white/16 bg-white/[0.06] hover:bg-white/[0.12] text-slate-200 font-mono text-xs font-semibold cursor-pointer shrink-0"
                    >
                      Clear
                    </button>
                  )}
                  {parsedSearch.exact && (
                    <button
                      type="button"
                      onClick={() => handleLoadChord(parsedSearch.exact, true)}
                      className="min-h-[42px] px-4 py-2 rounded-[10px] border border-amber-300/60 bg-amber-400/20 hover:bg-amber-400/30 text-amber-200 font-mono text-xs font-bold whitespace-nowrap cursor-pointer shrink-0"
                    >
                      Load &amp; Play {parsedSearch.exact.symbol}
                    </button>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="font-mono text-[10px] text-slate-400 uppercase tracking-wider mr-1">
                    Quick
                  </span>
                  {QUICK_CHORD_SEARCHES.map((sym) => (
                    <button
                      key={`q-${sym}`}
                      type="button"
                      onClick={() => {
                        updateKb({ chordQuery: sym }, { replace: true });
                        const parsed = parseKeyboardChordQuery(sym, rootPc);
                        if (parsed.exact) handleLoadChord(parsed.exact, true);
                      }}
                      className="min-h-[30px] px-2.5 py-1 rounded-[7px] border border-white/12 bg-white/[0.04] hover:bg-white/[0.1] font-mono text-[11px] text-slate-300 hover:text-white cursor-pointer transition-colors"
                    >
                      {sym}
                    </button>
                  ))}
                </div>
              </div>

              {/* Category Filter Tabs */}
              {!chordQuery.trim() && (
                <UnderlineHoverTabs
                  ariaLabel="Chord Category Filter"
                  role="tablist"
                  size="sm"
                  items={KEYBOARD_CHORD_CATEGORIES.map((cat) => ({
                    id: cat,
                    label: cat,
                  }))}
                  value={chordCategory}
                  onChange={(nextCat) => updateKb({ chordCategory: nextCat }, { replace: true })}
                />
              )}

              {/* Chord Library Grid */}
              {filteredLibraryChords.length === 0 ? (
                <div className="glass-recessed rounded-[12px] p-6 text-center font-mono text-xs text-slate-400">
                  No chords matched &ldquo;{chordQuery}&rdquo;. Try symbols like Cmaj7, Dm9, G13, or C/E.
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
                  {filteredLibraryChords.map((chord) => {
                    const isSelected =
                      chord.rootPc === activeChord.rootPc &&
                      chord.quality.id === activeChord.quality.id &&
                      chord.inversion === activeChord.inversion;
                    return (
                      <article
                        key={`${chord.rootPc}-${chord.quality.id}-${chord.inversion}`}
                        className={`rounded-[13px] border p-3 flex flex-col gap-2.5 transition-colors ${
                          isSelected
                            ? 'bg-cyan-400/12 border-cyan-300/55 shadow-[0_0_20px_rgba(34,211,238,0.12)]'
                            : 'bg-white/[0.035] border-white/12 hover:bg-white/[0.06] hover:border-white/22'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="font-display font-bold text-lg text-white leading-tight truncate">
                              {chord.symbol}
                            </div>
                            <div className="font-mono text-[10px] text-slate-400 truncate">
                              {chord.quality.name}
                            </div>
                          </div>
                          <span className="font-mono text-[10px] px-1.5 py-0.5 rounded-[5px] border border-white/12 bg-white/[0.04] text-slate-300 shrink-0">
                            {chord.quality.degrees.join('·')}
                          </span>
                        </div>

                        <MiniPianoChordPreview
                          midiNotes={chord.midiNotes}
                          rootPc={chord.rootPc}
                          className="rounded-[6px] overflow-hidden border border-white/12 bg-[#070b13]"
                        />

                        <div className="flex items-center justify-between gap-2 pt-0.5">
                          <span className="font-mono text-[11px] text-cyan-200/90 truncate">
                            {chord.notes.join(' · ')}
                          </span>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => handleLoadChord(chord, true)}
                              className="min-h-[32px] px-2.5 py-1 rounded-[7px] border border-cyan-300/45 bg-cyan-400/18 hover:bg-cyan-400/30 text-cyan-100 font-mono text-[11px] font-semibold cursor-pointer transition-colors"
                            >
                              Play
                            </button>
                            <button
                              type="button"
                              onClick={() => handleLoadChord(chord, false)}
                              className={`min-h-[32px] px-2.5 py-1 rounded-[7px] border font-mono text-[11px] font-semibold cursor-pointer transition-colors ${
                                isSelected
                                  ? 'border-amber-300/50 bg-amber-400/20 text-amber-100'
                                  : 'border-white/14 bg-white/[0.05] hover:bg-white/[0.12] text-slate-200'
                              }`}
                            >
                              {isSelected ? 'Loaded' : 'Load'}
                            </button>
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* TAB 2: SCALES & MODES */}
          {tab === 'scales' && (
            <div className="flex flex-col gap-4">
              {/* Interactive Scale Piano Stage */}
              <PianoKeyboard
                startMidi={startMidi}
                endMidi={endMidi}
                preferFlats={activeScale.preferFlats}
                highlightedMidis={scaleHighlightMidis}
                rootPc={scaleRootPc}
                activeMidis={combinedActiveMidis}
                degreeByPc={scaleDegreeByPc}
                fingersByMidi={scaleFingersByMidi}
                labelMode={labelMode}
                onKeyDown={handleKeyDown}
                onKeyUp={handleKeyUp}
                ariaLabel={`${activeScale.rootName} ${activeScale.scale.name} interactive piano keyboard`}
              />

              {/* Scale Spotlight & Playback Controls */}
              <div className="glass-recessed rounded-[14px] p-3.5 sm:p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                <div className="flex flex-col gap-1 min-w-0">
                  <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                    <h2 className="font-display font-bold text-2xl sm:text-3xl text-white tracking-tight">
                      {activeScale.rootName} {activeScale.scale.name}
                    </h2>
                    <span className="font-mono text-[11px] text-cyan-300">
                      {activeScale.scale.category}
                    </span>
                    {previewDiatonicChord && (
                      <button
                        type="button"
                        onClick={() => setPreviewDiatonicChord(null)}
                        className="font-mono text-[11px] px-2 py-0.5 rounded-[6px] border border-amber-300/50 bg-amber-400/18 text-amber-200 cursor-pointer"
                      >
                        Showing {previewDiatonicChord.symbol} · Back to Scale
                      </button>
                    )}
                  </div>
                  <p className="font-sans text-xs sm:text-sm text-slate-300">
                    {activeScale.scale.description}
                  </p>
                  <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 font-mono text-xs">
                    <span>
                      <span className="text-slate-400">Notes </span>
                      <span className="text-cyan-200 font-semibold">
                        {activeScale.noteNames.join(' · ')}
                      </span>
                    </span>
                    <span>
                      <span className="text-slate-400">Degrees </span>
                      <span className="text-slate-200 font-semibold">
                        {activeScale.scale.degrees.join(' – ')}
                      </span>
                    </span>
                    <span>
                      <span className="text-slate-400">Intervals </span>
                      <span className="text-slate-300">
                        {activeScale.intervalLabels.join(' · ')}
                      </span>
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <SegmentedPillControl
                    ariaLabel="Scale Octaves"
                    items={[
                      { id: '1', label: '1 Oct' },
                      { id: '2', label: '2 Oct' },
                    ]}
                    value={String(scaleOctaves)}
                    onChange={(v) => updateKb({ scaleOctaves: Number(v) === 2 ? 2 : 1 }, { replace: true })}
                    variant="subtle"
                    size="xs"
                  />
                  <button
                    type="button"
                    onClick={() => playScalePattern('up')}
                    className="min-h-[40px] px-3.5 py-1.5 rounded-[9px] border border-cyan-300 bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-mono text-xs font-bold cursor-pointer"
                  >
                    Play ↑
                  </button>
                  <button
                    type="button"
                    onClick={() => playScalePattern('down')}
                    className="min-h-[40px] px-3 py-1.5 rounded-[9px] border border-cyan-300/40 bg-cyan-400/14 hover:bg-cyan-400/24 text-cyan-200 font-mono text-xs font-semibold cursor-pointer"
                  >
                    Play ↓
                  </button>
                  <button
                    type="button"
                    onClick={() => playScalePattern('updown')}
                    className="min-h-[40px] px-3 py-1.5 rounded-[9px] border border-white/16 bg-white/[0.06] hover:bg-white/[0.12] text-slate-200 font-mono text-xs font-semibold cursor-pointer"
                  >
                    ↑↓
                  </button>
                  {isPlaying && (
                    <button
                      type="button"
                      onClick={stopPlayback}
                      className="min-h-[40px] px-3 py-1.5 rounded-[9px] border border-rose-400/45 bg-rose-500/20 text-rose-200 font-mono text-xs font-semibold cursor-pointer"
                    >
                      Stop
                    </button>
                  )}
                </div>
              </div>

              {/* Root Note Selector */}
              <div
                role="group"
                aria-label="Scale Root Selector"
                className="grid grid-cols-6 sm:grid-cols-12 gap-1.5"
              >
                {CHROMATIC_NOTES.map((note) => {
                  const selected = note.index === rootPc;
                  const display = getNoteName(note.index, shouldPreferFlats(note.index));
                  return (
                    <button
                      key={`sc-root-${note.index}`}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => updateKb({ rootPc: note.index }, { replace: true })}
                      className={`min-h-[40px] rounded-[9px] border font-mono text-xs font-bold cursor-pointer active:scale-[0.97] transition-colors ${
                        selected
                          ? 'bg-cyan-400 border-cyan-200 text-slate-950 shadow-[0_2px_10px_rgba(34,211,238,0.28)]'
                          : 'bg-white/[0.05] hover:bg-white/[0.12] border-white/14 text-slate-200'
                      }`}
                    >
                      {display}
                    </button>
                  );
                })}
              </div>

              {/* Diatonic Chords & 7ths Strip */}
              {scaleDiadList.length > 0 && (
                <div className="glass-recessed rounded-[14px] p-3.5 sm:p-4 flex flex-col gap-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                      <h3 className="font-display font-bold text-base text-white">
                        Diatonic Harmony in {activeScale.rootName} {activeScale.scale.name}
                      </h3>
                      <p className="font-mono text-[11px] text-slate-400">
                        Tap any degree to play and preview its voicing directly on the keys.
                      </p>
                    </div>
                    <SegmentedPillControl
                      ariaLabel="Diatonic Chord Type"
                      items={[
                        { id: 'triads', label: 'Triads' },
                        { id: 'sevenths', label: '7th Chords' },
                      ]}
                      value={diatonicMode}
                      onChange={setDiatonicMode}
                      variant="subtle"
                      size="xs"
                      className="self-start sm:self-auto"
                    />
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
                    {scaleDiadList.map((chord) => {
                      const activePreview =
                        previewDiatonicChord &&
                        previewDiatonicChord.symbol === chord.symbol &&
                        previewDiatonicChord.degree === chord.degree;
                      return (
                        <button
                          key={`dia-${diatonicMode}-${chord.degree}`}
                          type="button"
                          onClick={() => {
                            setPreviewDiatonicChord(chord);
                            playChordVoicing(chord, 'block');
                          }}
                          className={`min-h-[68px] rounded-[10px] border p-2.5 flex flex-col items-center justify-center gap-0.5 cursor-pointer active:scale-[0.97] transition-colors ${
                            activePreview
                              ? 'bg-amber-400/20 border-amber-300/60 text-white'
                              : 'bg-white/[0.04] hover:bg-cyan-400/14 border-white/12 hover:border-cyan-300/45 text-slate-100'
                          }`}
                        >
                          <span className="font-mono text-[10px] font-semibold text-amber-300">
                            {chord.roman}
                          </span>
                          <span className="font-display font-bold text-base leading-tight">
                            {chord.symbol}
                          </span>
                          <span className="font-mono text-[10px] text-slate-400">
                            {chord.notes.join('·')}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* All 14 Scales & Modes Selector */}
              <div className="flex flex-col gap-3">
                {groupedScales.map(([category, list]) => (
                  <div key={category} className="flex flex-col gap-1.5">
                    <span className="font-mono text-[11px] text-slate-400 uppercase tracking-wider">
                      {category}
                    </span>
                    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-2">
                      {list.map((sc) => {
                        const selected = sc.id === scaleId;
                        return (
                          <button
                            key={sc.id}
                            type="button"
                            aria-pressed={selected}
                            onClick={() => {
                              updateKb({ scaleId: sc.id }, { replace: true });
                              setPreviewDiatonicChord(null);
                            }}
                            className={`min-h-[44px] px-3 py-2 rounded-[10px] border text-left cursor-pointer active:scale-[0.98] transition-colors flex flex-col justify-center ${
                              selected
                                ? 'bg-cyan-400/20 border-cyan-300/60 text-cyan-100'
                                : 'bg-white/[0.04] hover:bg-white/[0.1] border-white/12 text-slate-200'
                            }`}
                          >
                            <span className="font-display font-semibold text-xs sm:text-[13px] leading-tight truncate">
                              {sc.name}
                            </span>
                            <span className="font-mono text-[10px] text-slate-400 truncate mt-0.5">
                              {sc.degrees.join(' · ')}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* TAB 3: GUESS THE KEY GAME */}
          {tab === 'keygame' && (
            <KeyboardKeyGame voice={voice} refFrequency={refFrequency} />
          )}
        </ConnectedFolderPanel>
      </div>
    </div>
  );
};

export default KeyboardSection;
