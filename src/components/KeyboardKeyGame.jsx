import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CHROMATIC_NOTES } from '../utils/musicTheory';
import { learnAudio } from '../utils/audioSynth';
import {
  KEYBOARD_BLITZ_SEC,
  KEYBOARD_CHALLENGE_TYPES,
  KEYBOARD_CHORD_DIFFICULTIES,
  KEYBOARD_GAME_MODES,
  KEYBOARD_GAME_RANGES,
  KEYBOARD_QUIZ_ROUNDS,
  NATURAL_KEY_NOTES,
  buildKeyboardGameQuestion,
  evaluateKeyboardGuess,
  loadKeyboardGameStats,
  saveKeyboardGameStats,
} from '../utils/keyboardTheory';
import PianoKeyboard from './PianoKeyboard';
import { SegmentedPillControl } from './MotionNavPrimitives';

const KeyboardKeyGame = ({ voice = 'piano', refFrequency = 440 }) => {
  const [challengeType, setChallengeType] = useState('note'); // 'note' | 'ear' | 'chord'
  const [gameMode, setGameMode] = useState('practice'); // 'practice' | 'blitz60' | 'quiz10'
  const [rangeId, setRangeId] = useState('1oct');
  const [notePool, setNotePool] = useState('natural'); // 'natural' | 'chromatic'
  const [chordDifficulty, setChordDifficulty] = useState('triads');
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [showCLandmarks, setShowCLandmarks] = useState(false);

  const [target, setTarget] = useState(null);
  const [answerResult, setAnswerResult] = useState(null);
  const [questionNum, setQuestionNum] = useState(1);
  const [score, setScore] = useState(0);
  const [attempts, setAttempts] = useState(0);
  const [streak, setStreak] = useState(0);
  const [sessionBestStreak, setSessionBestStreak] = useState(0);
  const [missedLog, setMissedLog] = useState([]);
  const [timeLeft, setTimeLeft] = useState(KEYBOARD_BLITZ_SEC);
  const [sessionDone, setSessionDone] = useState(false);
  const [stats, setStats] = useState(() => loadKeyboardGameStats());
  const [newRecordBanner, setNewRecordBanner] = useState(false);

  const autoAdvanceRef = useRef(null);
  const blitzTimerRef = useRef(null);
  const questionStartRef = useRef(Date.now());
  const statsRef = useRef(stats);
  statsRef.current = stats;

  const activeRange = useMemo(
    () => KEYBOARD_GAME_RANGES.find((r) => r.id === rangeId) || KEYBOARD_GAME_RANGES[0],
    [rangeId]
  );

  const startMidi = challengeType === 'chord' ? 48 : activeRange.startMidi;
  const endMidi = challengeType === 'chord' ? 76 : activeRange.endMidi;

  const guessButtons = useMemo(
    () => (notePool === 'natural' ? NATURAL_KEY_NOTES : CHROMATIC_NOTES),
    [notePool]
  );

  const playQuestionAudio = useCallback(
    (q) => {
      if (!q || !soundEnabled) return;
      if (q.kind === 'chord') {
        learnAudio.playPianoChord(q.midiNotes, refFrequency, {
          voice,
          style: 'block',
          sustain: true,
        });
      } else if (Number.isFinite(q.midi)) {
        learnAudio.playPianoNote(q.midi, refFrequency, {
          voice,
          durationSec: 1.8,
          volume: 0.56,
        });
      }
    },
    [soundEnabled, refFrequency, voice]
  );

  const replayAudioAlways = useCallback(
    (q) => {
      if (!q) return;
      if (q.kind === 'chord') {
        learnAudio.playPianoChord(q.midiNotes, refFrequency, {
          voice,
          style: 'block',
          sustain: true,
        });
      } else if (Number.isFinite(q.midi)) {
        learnAudio.playPianoNote(q.midi, refFrequency, {
          voice,
          durationSec: 1.8,
          volume: 0.58,
        });
      }
    },
    [refFrequency, voice]
  );

  const startFreshSession = useCallback(
    () => {
      if (autoAdvanceRef.current) {
        clearTimeout(autoAdvanceRef.current);
        autoAdvanceRef.current = null;
      }
      if (blitzTimerRef.current) {
        clearInterval(blitzTimerRef.current);
        blitzTimerRef.current = null;
      }
      const firstQ = buildKeyboardGameQuestion({
        challengeType,
        rangeId,
        notePool,
        chordDifficulty,
        prevTarget: null,
      });
      setTarget(firstQ);
      setAnswerResult(null);
      setQuestionNum(1);
      setScore(0);
      setAttempts(0);
      setStreak(0);
      setSessionBestStreak(0);
      setMissedLog([]);
      setSessionDone(false);
      setNewRecordBanner(false);
      setTimeLeft(KEYBOARD_BLITZ_SEC);
      questionStartRef.current = Date.now();
    },
    [challengeType, rangeId, notePool, chordDifficulty]
  );

  useEffect(() => {
    startFreshSession();
    return () => {
      if (autoAdvanceRef.current) clearTimeout(autoAdvanceRef.current);
      if (blitzTimerRef.current) clearInterval(blitzTimerRef.current);
    };
  }, [startFreshSession]);

  // Countdown for 60s Blitz
  useEffect(() => {
    if (gameMode !== 'blitz60' || sessionDone) return undefined;
    const id = setInterval(() => {
      setTimeLeft((prev) => {
        if (prev <= 1) {
          clearInterval(id);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    blitzTimerRef.current = id;
    return () => {
      clearInterval(id);
      if (blitzTimerRef.current === id) blitzTimerRef.current = null;
    };
  }, [gameMode, sessionDone]);

  useEffect(() => {
    if (gameMode !== 'blitz60' || timeLeft > 0 || sessionDone) return;
    setSessionDone(true);
    const prev = statsRef.current;
    const isRecord = score > prev.bestBlitzScore && score > 0;
    const updated = saveKeyboardGameStats({
      ...prev,
      bestBlitzScore: Math.max(prev.bestBlitzScore, score),
      bestStreak: Math.max(prev.bestStreak, sessionBestStreak),
      totalCorrect: prev.totalCorrect + score,
      totalAttempts: prev.totalAttempts + attempts,
    });
    setStats(updated);
    setNewRecordBanner(isRecord);
  }, [gameMode, timeLeft, sessionDone, score, attempts, sessionBestStreak]);

  const advanceQuestion = useCallback(
    (currentTarget = target) => {
      if (autoAdvanceRef.current) {
        clearTimeout(autoAdvanceRef.current);
        autoAdvanceRef.current = null;
      }
      if (sessionDone) return;
      if (gameMode === 'quiz10' && questionNum >= KEYBOARD_QUIZ_ROUNDS) {
        setSessionDone(true);
        return;
      }
      const nextQ = buildKeyboardGameQuestion({
        challengeType,
        rangeId,
        notePool,
        chordDifficulty,
        prevTarget: currentTarget,
      });
      setTarget(nextQ);
      setAnswerResult(null);
      setQuestionNum((prev) => prev + 1);
      questionStartRef.current = Date.now();
      playQuestionAudio(nextQ);
    },
    [
      target,
      sessionDone,
      gameMode,
      questionNum,
      challengeType,
      rangeId,
      notePool,
      chordDifficulty,
      playQuestionAudio,
    ]
  );

  const handleGuess = useCallback(
    (guessVal) => {
      if (!target || sessionDone || answerResult) return;
      const elapsed = Date.now() - questionStartRef.current;
      const evaluation = evaluateKeyboardGuess(target, guessVal, elapsed);
      setAnswerResult(evaluation);
      playQuestionAudio(target);

      const nextAttempts = attempts + 1;
      const nextScore = evaluation.isCorrect ? score + 1 : score;
      const nextStreak = evaluation.isCorrect ? streak + 1 : 0;
      const nextBestStreak = Math.max(sessionBestStreak, nextStreak);

      setAttempts(nextAttempts);
      setScore(nextScore);
      setStreak(nextStreak);
      setSessionBestStreak(nextBestStreak);

      if (!evaluation.isCorrect) {
        setMissedLog((prev) => [
          ...prev,
          {
            id: `${questionNum}-${target.id}`,
            label: target.kind === 'chord' ? target.answerLabel : target.fullName,
            midiNotes: target.midiNotes,
            kind: target.kind,
            guessedLabel: evaluation.guessedLabel,
            correctLabel: evaluation.correctLabel,
          },
        ]);
      }

      if (gameMode === 'quiz10' && questionNum >= KEYBOARD_QUIZ_ROUNDS) {
        const prev = statsRef.current;
        const isRecord = nextScore > prev.bestQuizScore && nextScore > 0;
        const updated = saveKeyboardGameStats({
          ...prev,
          bestQuizScore: Math.max(prev.bestQuizScore, nextScore),
          bestStreak: Math.max(prev.bestStreak, nextBestStreak),
          totalCorrect: prev.totalCorrect + nextScore,
          totalAttempts: prev.totalAttempts + nextAttempts,
        });
        setStats(updated);
        setNewRecordBanner(isRecord);
        autoAdvanceRef.current = setTimeout(() => {
          setSessionDone(true);
        }, 720);
      } else if (gameMode === 'practice') {
        const prev = statsRef.current;
        const updated = saveKeyboardGameStats({
          ...prev,
          bestStreak: Math.max(prev.bestStreak, nextBestStreak),
          totalCorrect: prev.totalCorrect + (evaluation.isCorrect ? 1 : 0),
          totalAttempts: prev.totalAttempts + 1,
        });
        setStats(updated);
      } else if (gameMode === 'blitz60') {
        autoAdvanceRef.current = setTimeout(
          () => advanceQuestion(target),
          evaluation.isCorrect ? 420 : 800
        );
      }
    },
    [
      target,
      sessionDone,
      answerResult,
      playQuestionAudio,
      attempts,
      score,
      streak,
      sessionBestStreak,
      questionNum,
      gameMode,
      advanceQuestion,
    ]
  );

  // Allow direct clicking on the piano keys themselves to answer in Ear Training mode!
  const handlePianoKeyClick = (midi) => {
    if (!target) return;
    if (challengeType === 'ear' && !answerResult && !sessionDone) {
      handleGuess(((midi % 12) + 12) % 12);
      return;
    }
    learnAudio.playPianoNote(midi, refFrequency, { voice, durationSec: 1.4, volume: 0.52 });
  };

  // Desktop shortcuts: A-G to answer notes, Space to replay sound, Enter to advance
  useEffect(() => {
    const KEY_TO_PC = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 };
    const onKeyDown = (e) => {
      if (
        e.target &&
        (e.target.tagName === 'INPUT' ||
          e.target.tagName === 'SELECT' ||
          e.target.tagName === 'TEXTAREA')
      ) {
        return;
      }
      if (e.key === 'Enter' && answerResult && !sessionDone) {
        e.preventDefault();
        advanceQuestion(target);
        return;
      }
      if (e.key === ' ' && target && !sessionDone) {
        e.preventDefault();
        replayAudioAlways(target);
        return;
      }
      if (challengeType !== 'chord' && !answerResult && !sessionDone) {
        const lower = e.key.toLowerCase();
        if (Object.prototype.hasOwnProperty.call(KEY_TO_PC, lower)) {
          let pc = KEY_TO_PC[lower];
          if (e.shiftKey && notePool === 'chromatic') pc = (pc + 1) % 12;
          if (notePool === 'natural' && ![0, 2, 4, 5, 7, 9, 11].includes(pc)) return;
          e.preventDefault();
          handleGuess(pc);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [answerResult, sessionDone, target, challengeType, notePool, advanceQuestion, replayAudioAlways, handleGuess]);

  const hintMidis = useMemo(() => {
    if (!showCLandmarks) return null;
    const cs = new Set();
    for (let m = startMidi; m <= endMidi; m += 1) {
      if (m % 12 === 0) cs.add(m);
    }
    return cs;
  }, [showCLandmarks, startMidi, endMidi]);

  const targetState = answerResult
    ? answerResult.isCorrect
      ? 'correct'
      : 'wrong'
    : 'ask';

  const hideVisualTarget = challengeType === 'ear' && !answerResult;
  const accuracyPct = attempts > 0 ? Math.round((score / attempts) * 100) : 100;

  return (
    <section aria-label="Keyboard Guess the Key Game" className="flex flex-col gap-4">
      {/* Setup & Mode Controls */}
      <div className="glass-recessed rounded-[14px] p-3.5 sm:p-4 flex flex-col gap-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
          <div>
            <h2 className="font-display font-bold text-lg sm:text-xl text-white">
              Guess the Key Trainer
            </h2>
            <p className="mt-0.5 font-sans text-xs sm:text-sm text-slate-300">
              {challengeType === 'chord'
                ? 'Look at the highlighted chord keys, listen to the Grand Piano, and identify the chord.'
                : challengeType === 'ear'
                  ? 'Listen to the piano note and tap the matching key or note button.'
                  : 'Spot the highlighted piano key using the groups of 2 and 3 black keys as landmarks.'}
            </p>
          </div>

          <SegmentedPillControl
            ariaLabel="Keyboard Game Mode"
            items={KEYBOARD_GAME_MODES}
            value={gameMode}
            onChange={setGameMode}
            variant="cyan"
            size="sm"
            responsiveGridCols="grid-cols-3 sm:inline-flex"
            className="w-full lg:w-auto shrink-0"
          />
        </div>

        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-2 pt-2.5 border-t border-white/10">
          <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-2">
            <SegmentedPillControl
              ariaLabel="Challenge Type"
              items={KEYBOARD_CHALLENGE_TYPES.map((ct) => ({
                id: ct.id,
                label: (
                  <>
                    <span className="sm:hidden">{ct.mobileLabel}</span>
                    <span className="hidden sm:inline">{ct.label}</span>
                  </>
                ),
                ariaLabel: ct.label,
              }))}
              value={challengeType}
              onChange={setChallengeType}
              variant="subtle"
              size="xs"
              responsiveGridCols="grid-cols-3 sm:inline-flex"
              className="w-full sm:w-auto shrink-0"
            />

            {challengeType === 'chord' ? (
              <SegmentedPillControl
                ariaLabel="Chord Difficulty"
                items={KEYBOARD_CHORD_DIFFICULTIES.map((d) => ({
                  id: d.id,
                  label: d.label,
                }))}
                value={chordDifficulty}
                onChange={setChordDifficulty}
                variant="subtle"
                size="xs"
                responsiveGridCols="grid-cols-3 sm:inline-flex"
                className="w-full sm:w-auto shrink-0"
              />
            ) : (
              <SegmentedPillControl
                ariaLabel="Keyboard Range"
                items={KEYBOARD_GAME_RANGES.map((r) => ({
                  id: r.id,
                  label: r.id === '1oct' ? '1 Oct' : '2 Oct',
                  ariaLabel: r.label,
                }))}
                value={rangeId}
                onChange={setRangeId}
                variant="subtle"
                size="xs"
                responsiveGridCols="grid-cols-2 sm:inline-flex"
                className="w-full sm:w-auto shrink-0"
              />
            )}

            <SegmentedPillControl
              ariaLabel="Key Pool Difficulty"
              items={[
                { id: 'natural', label: challengeType === 'chord' ? 'White Roots' : 'White Keys' },
                { id: 'chromatic', label: 'All 12 Keys' },
              ]}
              value={notePool}
              onChange={setNotePool}
              variant="subtle"
              size="xs"
              responsiveGridCols="grid-cols-2 sm:inline-flex"
              className="w-full sm:w-auto shrink-0"
            />
          </div>

          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setSoundEnabled((p) => !p)}
              aria-pressed={soundEnabled}
              className={`min-h-[38px] px-3 py-1 rounded-[8px] border font-mono text-[11px] font-semibold cursor-pointer transition-colors ${
                soundEnabled
                  ? 'bg-cyan-400/18 text-cyan-200 border-cyan-300/45'
                  : 'bg-white/[0.04] text-slate-400 border-white/14'
              }`}
            >
              Sound: {soundEnabled ? 'On' : 'Off'}
            </button>

            <button
              type="button"
              onClick={() => setShowCLandmarks((p) => !p)}
              aria-pressed={showCLandmarks}
              className={`min-h-[38px] px-3 py-1 rounded-[8px] border font-mono text-[11px] font-semibold cursor-pointer transition-colors ${
                showCLandmarks
                  ? 'bg-indigo-400/20 text-indigo-200 border-indigo-300/50'
                  : 'bg-white/[0.05] text-slate-300 border-white/15 hover:bg-white/[0.1]'
              }`}
            >
              {showCLandmarks ? 'Hide C Guide' : 'Show C Guide'}
            </button>
          </div>
        </div>
      </div>

      {/* Live HUD Bar */}
      <div className="glass-recessed rounded-[12px] px-3.5 py-2.5 sm:px-5 sm:py-3 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-4 sm:gap-6 font-mono text-xs tabular-nums">
          <div>
            <span className="text-slate-400">Score </span>
            <span className="text-white font-bold text-sm">
              {gameMode === 'quiz10' ? `${score} / ${KEYBOARD_QUIZ_ROUNDS}` : score}
            </span>
          </div>
          <div>
            <span className="text-slate-400">Streak </span>
            <span className="text-emerald-300 font-bold text-sm">{streak}</span>
            <span className="text-slate-400 text-[11px]">
              {' '}(Best {Math.max(stats.bestStreak, sessionBestStreak)})
            </span>
          </div>
          <div>
            <span className="text-slate-400">Acc </span>
            <span className="text-cyan-300 font-bold text-sm">{accuracyPct}%</span>
          </div>
          {gameMode === 'blitz60' && (
            <div>
              <span className="text-slate-400">Time </span>
              <span className={`font-bold text-sm ${timeLeft <= 10 ? 'text-rose-300' : 'text-amber-300'}`}>
                {timeLeft}s
              </span>
            </div>
          )}
          {gameMode === 'quiz10' && !sessionDone && (
            <div>
              <span className="text-slate-400">Round </span>
              <span className="text-cyan-200 font-bold text-sm">
                {Math.min(KEYBOARD_QUIZ_ROUNDS, questionNum)} / {KEYBOARD_QUIZ_ROUNDS}
              </span>
            </div>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {target && !sessionDone && (
            <button
              type="button"
              onClick={() => replayAudioAlways(target)}
              className="min-h-[38px] px-3 py-1.5 rounded-[8px] border border-cyan-300/40 bg-cyan-400/14 hover:bg-cyan-400/24 text-cyan-200 font-mono text-xs font-semibold cursor-pointer transition-colors"
            >
              {target.kind === 'chord' ? 'Play Chord' : 'Play Note'}
            </button>
          )}
          <button
            type="button"
            onClick={startFreshSession}
            className="min-h-[38px] px-3 py-1.5 rounded-[8px] border border-white/16 bg-white/[0.06] hover:bg-white/[0.14] text-slate-200 font-mono text-xs font-semibold cursor-pointer transition-colors"
          >
            {sessionDone ? 'Play Again' : 'New Round'}
          </button>
        </div>
      </div>

      {sessionDone ? (
        <div className="glass-recessed rounded-[14px] p-5 sm:p-6 border border-cyan-300/35 flex flex-col gap-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="font-display font-bold text-xl sm:text-2xl text-white">
                {gameMode === 'blitz60' ? '60s Blitz Complete' : '10-Round Quiz Complete'}
              </h3>
              <p className="mt-0.5 font-mono text-xs text-cyan-300">
                {newRecordBanner
                  ? 'New Personal Best saved!'
                  : `${KEYBOARD_CHALLENGE_TYPES.find((c) => c.id === challengeType)?.label || 'Trainer'} Summary`}
              </p>
            </div>
            <button
              type="button"
              onClick={startFreshSession}
              className="min-h-[44px] px-5 py-2 rounded-[10px] border border-cyan-300 bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-mono text-xs font-bold cursor-pointer transition-colors"
            >
              Play Again
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 font-mono">
            <div className="rounded-[10px] bg-white/[0.04] border border-white/10 p-3">
              <div className="text-[11px] text-slate-400">Final Score</div>
              <div className="mt-0.5 text-xl font-bold text-white tabular-nums">
                {gameMode === 'quiz10' ? `${score} / ${KEYBOARD_QUIZ_ROUNDS}` : score}
              </div>
            </div>
            <div className="rounded-[10px] bg-white/[0.04] border border-white/10 p-3">
              <div className="text-[11px] text-slate-400">Accuracy</div>
              <div className="mt-0.5 text-xl font-bold text-cyan-300 tabular-nums">{accuracyPct}%</div>
            </div>
            <div className="rounded-[10px] bg-white/[0.04] border border-white/10 p-3">
              <div className="text-[11px] text-slate-400">Round Streak</div>
              <div className="mt-0.5 text-xl font-bold text-emerald-300 tabular-nums">{sessionBestStreak}</div>
            </div>
            <div className="rounded-[10px] bg-white/[0.04] border border-white/10 p-3">
              <div className="text-[11px] text-slate-400">Best Saved</div>
              <div className="mt-0.5 text-xl font-bold text-amber-300 tabular-nums">
                {gameMode === 'blitz60' ? stats.bestBlitzScore : `${stats.bestQuizScore} / 10`}
              </div>
            </div>
          </div>

          {missedLog.length > 0 ? (
            <div className="rounded-[10px] bg-white/[0.03] border border-white/10 p-3.5 flex flex-col gap-2">
              <div className="font-display font-semibold text-sm text-white">
                Review Missed ({missedLog.length}) — tap to replay
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                {missedLog.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() =>
                      m.kind === 'chord'
                        ? learnAudio.playPianoChord(m.midiNotes, refFrequency, { voice })
                        : learnAudio.playPianoNote(m.midiNotes[0], refFrequency, { voice })
                    }
                    className="min-h-[42px] rounded-[8px] border border-white/12 bg-white/[0.04] hover:bg-white/[0.1] px-3 py-2 flex items-center justify-between gap-2 text-left font-mono text-xs cursor-pointer transition-colors"
                  >
                    <span className="text-slate-200 font-semibold">{m.label}</span>
                    <span className="text-rose-300 line-through text-[11px]">{m.guessedLabel}</span>
                    <span className="text-emerald-300 font-bold">{m.correctLabel}</span>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="rounded-[10px] border border-emerald-300/35 bg-emerald-400/10 p-3.5 font-mono text-xs text-emerald-200">
              Clean sweep — zero missed answers!
            </div>
          )}
        </div>
      ) : (
        <>
          {/* Piano Stage */}
          <PianoKeyboard
            startMidi={startMidi}
            endMidi={endMidi}
            targetMidi={hideVisualTarget || target?.kind === 'chord' ? null : target?.midi}
            targetMidis={
              hideVisualTarget || target?.kind !== 'chord' ? null : target?.midiNotes
            }
            targetState={targetState}
            hideTargetLabel={!answerResult}
            hintMidis={hintMidis}
            labelMode={answerResult ? 'notes' : 'off'}
            onKeyDown={handlePianoKeyClick}
            ariaLabel="Keyboard Game Piano Stage"
          />

          {/* Answer Panel */}
          <div className="glass-recessed rounded-[14px] p-3.5 sm:p-4 flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-display font-bold text-base text-white">
                {target?.kind === 'chord'
                  ? 'Which chord is highlighted?'
                  : challengeType === 'ear'
                    ? 'Which key did you hear?'
                    : 'Which key is highlighted?'}
              </div>
              <span className="font-mono text-[11px] text-slate-400">
                {target?.kind === 'chord'
                  ? 'Pick the matching chord symbol (Space to replay)'
                  : challengeType === 'ear'
                    ? 'Tap a piano key or button (Space to replay)'
                    : 'Tap the note (or press A–G on desktop)'}
              </span>
            </div>

            {target?.kind === 'chord' ? (
              <div
                role="group"
                aria-label="Chord Guess Choices"
                className="grid grid-cols-2 sm:grid-cols-4 gap-2"
              >
                {target.options.map((opt) => {
                  const isAnswer = answerResult && answerResult.answerId === opt.id;
                  const isWrong =
                    answerResult && !answerResult.isCorrect && answerResult.guessedId === opt.id;

                  let btnClass =
                    'bg-white/[0.06] hover:bg-cyan-400/20 border-white/16 hover:border-cyan-300/60 text-white';
                  if (isAnswer) {
                    btnClass = 'bg-emerald-400 border-emerald-200 text-slate-950';
                  } else if (isWrong) {
                    btnClass = 'bg-rose-500/30 border-rose-300 text-rose-100';
                  } else if (answerResult) {
                    btnClass = 'bg-white/[0.03] border-white/10 text-slate-500';
                  }

                  return (
                    <button
                      key={opt.id}
                      type="button"
                      disabled={Boolean(answerResult)}
                      onClick={() => handleGuess(opt.id)}
                      className={`min-h-[58px] px-3 py-2 rounded-[10px] border flex flex-col items-center justify-center gap-0.5 cursor-pointer disabled:cursor-default active:scale-[0.98] transition-colors ${btnClass}`}
                    >
                      <span className="font-display font-bold text-lg leading-none">{opt.label}</span>
                      <span className="font-mono text-[10px] opacity-80 leading-none">
                        {opt.subLabel}
                      </span>
                    </button>
                  );
                })}
              </div>
            ) : (
              <div
                role="group"
                aria-label="Key Guess Choices"
                className={
                  notePool === 'natural'
                    ? 'grid grid-cols-4 sm:grid-cols-7 gap-2'
                    : 'grid grid-cols-3 sm:grid-cols-6 lg:grid-cols-12 gap-2'
                }
              >
                {guessButtons.map((note) => {
                  const isAnswer = answerResult && answerResult.targetPc === note.index;
                  const isWrong =
                    answerResult && !answerResult.isCorrect && answerResult.guessedPc === note.index;

                  let btnClass =
                    'bg-white/[0.06] hover:bg-cyan-400/20 border-white/16 hover:border-cyan-300/60 text-white';
                  if (isAnswer) {
                    btnClass = 'bg-emerald-400 border-emerald-200 text-slate-950';
                  } else if (isWrong) {
                    btnClass = 'bg-rose-500/30 border-rose-300 text-rose-100';
                  } else if (answerResult) {
                    btnClass = 'bg-white/[0.03] border-white/10 text-slate-500';
                  }

                  return (
                    <button
                      key={`kb-guess-${note.index}`}
                      type="button"
                      disabled={Boolean(answerResult)}
                      onClick={() => handleGuess(note.index)}
                      className={`min-h-[48px] px-2 py-2 rounded-[10px] border font-mono text-sm font-bold whitespace-nowrap active:scale-[0.97] disabled:cursor-default cursor-pointer transition-colors ${btnClass}`}
                    >
                      {note.label}
                    </button>
                  );
                })}
              </div>
            )}

            {/* Feedback & Landmark Tip Banner */}
            <div
              aria-live="polite"
              className={`rounded-[10px] p-3.5 border flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 ${
                answerResult
                  ? answerResult.isCorrect
                    ? 'bg-emerald-400/12 border-emerald-300/45'
                    : 'bg-rose-500/12 border-rose-300/45'
                  : 'bg-white/[0.03] border-white/10'
              }`}
            >
              {answerResult ? (
                <>
                  <div className="flex flex-col gap-0.5">
                    <div
                      className={`font-display font-bold text-sm sm:text-base ${
                        answerResult.isCorrect ? 'text-emerald-200' : 'text-rose-200'
                      }`}
                    >
                      {answerResult.feedbackTitle}
                    </div>
                    <p className="font-sans text-xs text-slate-300">{answerResult.landmarkTip}</p>
                  </div>
                  {gameMode !== 'blitz60' && (
                    <button
                      type="button"
                      onClick={() => advanceQuestion(target)}
                      className="min-h-[42px] px-4 py-1.5 rounded-[9px] border border-cyan-300 bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-mono text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer transition-colors"
                    >
                      {gameMode === 'quiz10' && questionNum >= KEYBOARD_QUIZ_ROUNDS
                        ? 'See Final Score →'
                        : 'Next →'}
                    </button>
                  )}
                </>
              ) : (
                <p className="font-mono text-xs text-slate-300">
                  {challengeType === 'ear'
                    ? 'Tap "Play Note" (or Space) anytime to hear it again.'
                    : target?.kind === 'chord'
                      ? `Identify the ${target.midiNotes.length}-note chord highlighted on the keys.`
                      : 'Tip: Toggle "Show C Guide" if you want C keys marked as visual anchors.'}
                </p>
              )}
            </div>
          </div>
        </>
      )}
    </section>
  );
};

export default KeyboardKeyGame;
