import React, { useEffect, useMemo, useRef, useState } from 'react';
import { buildPianoKeys, isBlackKeyPc } from '../utils/keyboardTheory';

/**
 * Compact lightweight SVG keyboard preview for Chord Library cards.
 * Shows 1–2 octaves aligned to C with highlighted chord tones and distinct root marker.
 */
export const MiniPianoChordPreview = ({
  midiNotes = [],
  rootPc = 0,
  className = '',
}) => {
  const minMidi = midiNotes.length > 0 ? Math.min(...midiNotes) : 60;
  const maxMidi = midiNotes.length > 0 ? Math.max(...midiNotes) : 72;
  // Snap cleanly to C..B octaves (1 or 2 octaves max for crystal clarity)
  const startOctMidi = Math.floor(minMidi / 12) * 12;
  const endMidi = maxMidi - startOctMidi >= 12 ? startOctMidi + 23 : startOctMidi + 11;

  const whiteKeys = [];
  const blackKeys = [];
  const activeSet = new Set(midiNotes);

  let whiteIdx = 0;
  for (let m = startOctMidi; m <= endMidi; m += 1) {
    const pc = ((m % 12) + 12) % 12;
    const isBlack = isBlackKeyPc(pc);
    const isActive = activeSet.has(m);
    const isRoot = isActive && pc === rootPc;
    if (isBlack) {
      blackKeys.push({ m, pc, isActive, isRoot, whiteIdx: Math.max(0, whiteIdx - 1) });
    } else {
      whiteKeys.push({ m, pc, isActive, isRoot, whiteIdx });
      whiteIdx += 1;
    }
  }

  const totalW = Math.max(7, whiteKeys.length);
  const wW = 100 / totalW;
  const bW = wW * 0.64;

  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 100 32"
      preserveAspectRatio="none"
      className={`w-full h-11 sm:h-12 select-none ${className}`}
    >
      {/* White keys */}
      {whiteKeys.map((wk) => {
        const x = wk.whiteIdx * wW;
        const fill = wk.isRoot
          ? '#fbbf24'
          : wk.isActive
            ? '#22d3ee'
            : '#e2e8f0';
        return (
          <g key={`mw-${wk.m}`}>
            <rect
              x={x + 0.25}
              y={0.5}
              width={Math.max(1, wW - 0.5)}
              height={31}
              rx={0.9}
              fill={fill}
              stroke="#0f172a"
              strokeWidth="0.6"
            />
          </g>
        );
      })}

      {/* Black keys */}
      {blackKeys.map((bk) => {
        const x = (bk.whiteIdx + 1) * wW - bW / 2;
        const fill = bk.isRoot
          ? '#f59e0b'
          : bk.isActive
            ? '#06b6d4'
            : '#0f172a';
        return (
          <rect
            key={`mb-${bk.m}`}
            x={x}
            y={0.5}
            width={bW}
            height={19.5}
            rx={0.7}
            fill={fill}
            stroke={bk.isActive ? '#e0f2fe' : '#334155'}
            strokeWidth={bk.isActive ? '0.65' : '0.45'}
          />
        );
      })}
    </svg>
  );
};

/**
 * Responsive, multi-touch playable interactive piano keyboard.
 * Supports:
 * - Multi-touch taps & glissando drag across keys
 * - Mobile horizontal scrolling with generous >= 44px white key targets
 * - Chord/scale highlighting, root coloring, live pressed feedback, and game target states
 * - Studio squircle/bevel aesthetic AND crisp 0px Pixel Theme compatibility
 */
const PianoKeyboard = ({
  startMidi = 48,
  endMidi = 72,
  preferFlats = false,
  highlightedMidis = null, // Set<number> | number[]
  highlightedPcs = null, // Set<number>
  rootPc = null,
  activeMidis = null, // Set<number> (pressed or playing step)
  targetMidi = null, // number (for Guess the Key game)
  targetState = 'ask', // 'ask' | 'correct' | 'wrong'
  targetMidis = null, // Set<number> | number[] (for Guess the Chord game)
  hintMidis = null, // Set<number> (landmark keys e.g. Middle C)
  degreeByPc = null,
  fingersByMidi = null,
  labelMode = 'notes', // 'notes' | 'degrees' | 'fingers' | 'keys' | 'off'
  interactive = true,
  hideTargetLabel = false,
  compactHeight = false,
  scrollRef = null,
  onKeyDown,
  onKeyUp,
  ariaLabel = 'Interactive Piano Keyboard',
}) => {
  const localScrollRef = useRef(null);
  const activeScrollerRef = scrollRef || localScrollRef;
  const pointerMidiMapRef = useRef(new Map());
  const [pressedMidis, setPressedMidis] = useState(() => new Set());
  const [dragPlayMode, setDragPlayMode] = useState(false);

  const layout = useMemo(
    () => buildPianoKeys(startMidi, endMidi, preferFlats),
    [startMidi, endMidi, preferFlats]
  );

  const highlightMidiSet = useMemo(() => {
    if (!highlightedMidis) return new Set();
    return highlightedMidis instanceof Set ? highlightedMidis : new Set(highlightedMidis);
  }, [highlightedMidis]);

  const activeMidiSet = useMemo(() => {
    const merged = new Set(pressedMidis);
    if (activeMidis) {
      for (const m of activeMidis) merged.add(m);
    }
    return merged;
  }, [pressedMidis, activeMidis]);

  const targetMidiSet = useMemo(() => {
    const s = new Set();
    if (Number.isFinite(targetMidi)) s.add(targetMidi);
    if (targetMidis) {
      for (const m of targetMidis) s.add(m);
    }
    return s;
  }, [targetMidi, targetMidis]);

  const hintSet = useMemo(() => {
    if (!hintMidis) return new Set();
    return hintMidis instanceof Set ? hintMidis : new Set(hintMidis);
  }, [hintMidis]);

  // Keep highlighted chord/scale/target centered in the scrollable mobile viewport
  const focusKey = useMemo(() => {
    if (Number.isFinite(targetMidi)) return `t:${targetMidi}`;
    if (targetMidiSet.size > 0) return `tm:${Array.from(targetMidiSet).sort((a, b) => a - b).join(',')}`;
    if (highlightMidiSet.size > 0) return `hm:${Array.from(highlightMidiSet).sort((a, b) => a - b).join(',')}`;
    return 'none';
  }, [targetMidi, targetMidiSet, highlightMidiSet]);

  useEffect(() => {
    const scroller = activeScrollerRef.current;
    if (!scroller || focusKey === 'none') return undefined;

    const scrollToFocus = () => {
      if (scroller.scrollWidth <= scroller.clientWidth + 4) return;
      const focusMidis =
        targetMidiSet.size > 0
          ? Array.from(targetMidiSet)
          : Array.from(highlightMidiSet);
      if (focusMidis.length === 0) return;

      const minM = Math.min(...focusMidis);
      const maxM = Math.max(...focusMidis);
      const avgM = (minM + maxM) / 2;

      const fraction = Math.max(
        0,
        Math.min(1, (avgM - layout.startMidi) / Math.max(1, layout.endMidi - layout.startMidi))
      );
      const targetLeft = Math.max(0, fraction * scroller.scrollWidth - scroller.clientWidth / 2);
      scroller.scrollTo({ left: targetLeft, behavior: 'auto' });
    };

    const rafId = requestAnimationFrame(scrollToFocus);
    let ro = null;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(scrollToFocus);
      ro.observe(scroller);
    }
    return () => {
      cancelAnimationFrame(rafId);
      if (ro) ro.disconnect();
    };
  }, [focusKey, activeScrollerRef, layout.startMidi, layout.endMidi, targetMidiSet, highlightMidiSet]);

  const triggerDown = (midi, pointerId = 'click') => {
    if (!interactive) return;
    const prev = pointerMidiMapRef.current.get(pointerId);
    if (prev === midi) return;
    if (prev !== undefined) {
      triggerUp(pointerId);
    }
    pointerMidiMapRef.current.set(pointerId, midi);
    setPressedMidis((old) => {
      const next = new Set(old);
      next.add(midi);
      return next;
    });
    if (onKeyDown) onKeyDown(midi);
  };

  const triggerUp = (pointerId = 'click') => {
    const midi = pointerMidiMapRef.current.get(pointerId);
    if (midi === undefined) return;
    pointerMidiMapRef.current.delete(pointerId);
    setPressedMidis((old) => {
      const next = new Set(old);
      next.delete(midi);
      return next;
    });
    if (onKeyUp) onKeyUp(midi);
  };

  const handlePointerMove = (e) => {
    if (!dragPlayMode || !pointerMidiMapRef.current.has(e.pointerId)) return;
    const el = document.elementFromPoint(e.clientX, e.clientY);
    const keyBtn = el?.closest?.('[data-piano-midi]');
    if (!keyBtn) return;
    const nextMidi = Number(keyBtn.getAttribute('data-piano-midi'));
    if (Number.isFinite(nextMidi)) {
      triggerDown(nextMidi, e.pointerId);
    }
  };

  const getKeyVisualState = (key) => {
    const isPressed = activeMidiSet.has(key.midi);
    const isTarget = targetMidiSet.has(key.midi);
    const isHighlighted =
      highlightMidiSet.has(key.midi) ||
      Boolean(highlightedPcs && highlightedPcs.has(key.pc));
    const isRoot = rootPc !== null && key.pc === rootPc && isHighlighted;
    const isHint = hintSet.has(key.midi);

    return { isPressed, isTarget, isHighlighted, isRoot, isHint };
  };

  const getKeyLabelText = (key, state) => {
    if (state.isTarget && hideTargetLabel && targetState === 'ask') {
      return '?';
    }
    if (labelMode === 'off') {
      return key.pc === 0 ? key.fullName : '';
    }
    if (labelMode === 'keys') {
      return key.shortcutLabel || (key.pc === 0 ? key.fullName : '');
    }
    if (labelMode === 'degrees') {
      if (state.isHighlighted && degreeByPc && degreeByPc[key.pc]) {
        return degreeByPc[key.pc];
      }
      return key.pc === 0 ? key.fullName : '';
    }
    if (labelMode === 'fingers') {
      if (state.isHighlighted && fingersByMidi && fingersByMidi[key.midi]) {
        return fingersByMidi[key.midi];
      }
      return key.pc === 0 ? key.fullName : '';
    }
    // 'notes'
    if (key.isBlack) {
      return state.isHighlighted || state.isPressed || state.isTarget ? key.noteName : '';
    }
    return key.pc === 0 ? key.fullName : key.noteName;
  };

  // Ensure every white key is >= 44px wide on mobile (scrollable), while fitting comfortably on desktop
  const minTrackWidthPx = layout.totalWhite * 44;
  const heightClass = compactHeight
    ? 'h-[148px] sm:h-[168px]'
    : 'h-[164px] sm:h-[208px] lg:h-[224px]';

  return (
    <div className="flex flex-col gap-2">
      {/* Compact mobile touch interaction strip when scrolling is needed */}
      <div className="flex items-center justify-between gap-2 sm:hidden">
        <span className="font-mono text-[11px] text-slate-400">
          {dragPlayMode ? 'Glide across keys to play' : 'Tap keys or swipe to scroll'}
        </span>
        <button
          type="button"
          onClick={() => setDragPlayMode((prev) => !prev)}
          aria-pressed={dragPlayMode}
          className={`min-h-[34px] px-2.5 py-1 rounded-[8px] border font-mono text-[11px] font-semibold cursor-pointer transition-colors ${
            dragPlayMode
              ? 'bg-cyan-400/20 text-cyan-200 border-cyan-300/50'
              : 'bg-white/[0.05] text-slate-300 border-white/14'
          }`}
        >
          {dragPlayMode ? 'Slide Mode: On' : 'Scroll Mode'}
        </button>
      </div>

      {/* Piano Keybed Housing */}
      <div
        ref={activeScrollerRef}
        role="region"
        aria-label={ariaLabel}
        onPointerMove={handlePointerMove}
        onPointerUp={(e) => triggerUp(e.pointerId)}
        onPointerCancel={(e) => triggerUp(e.pointerId)}
        className={`piano-keybed-scroll relative overflow-x-auto no-scrollbar rounded-[12px] bg-[#070b13] border border-white/15 p-1.5 sm:p-2 shadow-[inset_0_4px_14px_rgba(2,6,23,0.9)] ${
          dragPlayMode ? 'touch-none' : 'touch-scroll-x'
        }`}
      >
        <div
          className={`relative select-none mx-auto ${heightClass}`}
          style={{
            minWidth: `${minTrackWidthPx}px`,
            maxWidth: layout.totalWhite <= 8 ? '780px' : undefined,
            width: '100%',
          }}
        >
          {/* Red felt rail along the top of the keybed */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute top-0 inset-x-0 h-[5px] bg-gradient-to-b from-rose-900/90 to-rose-950/60 z-20 rounded-t-[4px]"
          />

          {/* White Keys */}
          {layout.whiteKeys.map((wk) => {
            const state = getKeyVisualState(wk);
            const label = getKeyLabelText(wk, state);

            let surfaceClass =
              'bg-gradient-to-b from-[#f8fafc] via-[#f1f5f9] to-[#dce3ec] text-slate-700 border-slate-400/80 hover:from-white hover:to-[#e6ecf4]';
            let badgeClass = wk.pc === 0 ? 'text-slate-900 font-bold' : 'text-slate-500';

            if (state.isTarget) {
              if (targetState === 'correct') {
                surfaceClass =
                  'bg-gradient-to-b from-emerald-300 via-emerald-400 to-emerald-500 text-slate-950 border-emerald-200';
                badgeClass = 'text-slate-950 font-extrabold';
              } else if (targetState === 'wrong') {
                surfaceClass =
                  'bg-gradient-to-b from-rose-300 via-rose-400 to-rose-500 text-slate-950 border-rose-200';
                badgeClass = 'text-slate-950 font-extrabold';
              } else {
                surfaceClass =
                  'bg-gradient-to-b from-amber-200 via-amber-300 to-amber-400 text-slate-950 border-amber-100';
                badgeClass = 'text-slate-950 font-extrabold';
              }
            } else if (state.isPressed) {
              surfaceClass =
                'bg-gradient-to-b from-cyan-300 via-cyan-400 to-sky-500 text-slate-950 border-cyan-200';
              badgeClass = 'text-slate-950 font-extrabold';
            } else if (state.isRoot) {
              surfaceClass =
                'bg-gradient-to-b from-amber-100 via-amber-200 to-amber-300 text-slate-950 border-amber-400/80';
              badgeClass = 'text-amber-950 font-extrabold';
            } else if (state.isHighlighted) {
              surfaceClass =
                'bg-gradient-to-b from-cyan-100 via-cyan-200 to-sky-300 text-slate-950 border-cyan-500/70';
              badgeClass = 'text-slate-950 font-bold';
            } else if (state.isHint) {
              surfaceClass =
                'bg-gradient-to-b from-indigo-100 via-indigo-200 to-indigo-300 text-slate-950 border-indigo-400/80';
              badgeClass = 'text-indigo-950 font-bold';
            }

            return (
              <button
                key={`wk-${wk.midi}`}
                type="button"
                data-piano-midi={wk.midi}
                aria-label={`${wk.fullName} key${state.isTarget ? ' (target)' : ''}`}
                onPointerDown={(e) => {
                  if (dragPlayMode && e.currentTarget.setPointerCapture) {
                    try {
                      e.currentTarget.setPointerCapture(e.pointerId);
                    } catch {
                      // ignore
                    }
                  }
                  triggerDown(wk.midi, e.pointerId);
                }}
                onPointerUp={(e) => triggerUp(e.pointerId)}
                onPointerLeave={(e) => {
                  if (!dragPlayMode) triggerUp(e.pointerId);
                }}
                onPointerCancel={(e) => triggerUp(e.pointerId)}
                style={{
                  left: `${wk.leftPct}%`,
                  width: `${wk.widthPct}%`,
                  transform: state.isPressed ? 'translateY(2.5px)' : 'translateY(0px)',
                }}
                className={`piano-key piano-key-white absolute top-0 bottom-0 border-x border-b rounded-b-[7px] flex flex-col items-center justify-end pb-2 sm:pb-2.5 cursor-pointer select-none transition-[transform,background-color] duration-75 shadow-[inset_0_-6px_0_rgba(15,23,42,0.12)] ${surfaceClass}`}
              >
                {state.isHint && !state.isTarget && (
                  <span
                    aria-hidden="true"
                    className="mb-1 text-[9px] font-mono font-bold text-indigo-800 uppercase leading-none"
                  >
                    C
                  </span>
                )}
                {state.isTarget && hideTargetLabel && targetState === 'ask' ? (
                  <span className="font-mono text-sm sm:text-base font-extrabold text-slate-950 leading-none">
                    ?
                  </span>
                ) : (
                  label && (
                    <span className={`font-mono text-[10px] sm:text-[11px] leading-none tracking-tight ${badgeClass}`}>
                      {label}
                    </span>
                  )
                )}
              </button>
            );
          })}

          {/* Black Keys */}
          {layout.blackKeys.map((bk) => {
            const state = getKeyVisualState(bk);
            const label = getKeyLabelText(bk, state);

            let surfaceClass =
              'bg-gradient-to-b from-[#1e293b] via-[#0f172a] to-[#020617] text-slate-300 border-[#334155]/90 hover:from-[#293548]';
            let badgeClass = 'text-slate-300';

            if (state.isTarget) {
              if (targetState === 'correct') {
                surfaceClass =
                  'bg-gradient-to-b from-emerald-300 via-emerald-400 to-emerald-600 text-slate-950 border-emerald-200';
                badgeClass = 'text-slate-950 font-extrabold';
              } else if (targetState === 'wrong') {
                surfaceClass =
                  'bg-gradient-to-b from-rose-300 via-rose-400 to-rose-600 text-slate-950 border-rose-200';
                badgeClass = 'text-slate-950 font-extrabold';
              } else {
                surfaceClass =
                  'bg-gradient-to-b from-amber-300 via-amber-400 to-amber-500 text-slate-950 border-amber-100';
                badgeClass = 'text-slate-950 font-extrabold';
              }
            } else if (state.isPressed) {
              surfaceClass =
                'bg-gradient-to-b from-cyan-300 via-cyan-400 to-sky-600 text-slate-950 border-cyan-100';
              badgeClass = 'text-slate-950 font-extrabold';
            } else if (state.isRoot) {
              surfaceClass =
                'bg-gradient-to-b from-amber-300 via-amber-400 to-amber-600 text-slate-950 border-amber-200';
              badgeClass = 'text-slate-950 font-extrabold';
            } else if (state.isHighlighted) {
              surfaceClass =
                'bg-gradient-to-b from-cyan-400 via-cyan-500 to-sky-700 text-slate-950 border-cyan-200';
              badgeClass = 'text-slate-950 font-bold';
            }

            return (
              <button
                key={`bk-${bk.midi}`}
                type="button"
                data-piano-midi={bk.midi}
                aria-label={`${bk.dualLabel} ${bk.octave} key${state.isTarget ? ' (target)' : ''}`}
                onPointerDown={(e) => {
                  e.stopPropagation();
                  if (dragPlayMode && e.currentTarget.setPointerCapture) {
                    try {
                      e.currentTarget.setPointerCapture(e.pointerId);
                    } catch {
                      // ignore
                    }
                  }
                  triggerDown(bk.midi, e.pointerId);
                }}
                onPointerUp={(e) => {
                  e.stopPropagation();
                  triggerUp(e.pointerId);
                }}
                onPointerLeave={(e) => {
                  if (!dragPlayMode) triggerUp(e.pointerId);
                }}
                onPointerCancel={(e) => triggerUp(e.pointerId)}
                style={{
                  left: `${bk.leftPct}%`,
                  width: `${bk.widthPct}%`,
                  transform: state.isPressed ? 'translateY(2.5px)' : 'translateY(0px)',
                }}
                className={`piano-key piano-key-black absolute top-[3px] h-[61%] z-10 border-x border-b-2 rounded-b-[6px] flex flex-col items-center justify-end pb-1.5 sm:pb-2 cursor-pointer select-none transition-[transform,background-color] duration-75 shadow-[0_6px_12px_rgba(2,6,23,0.65),inset_0_-3px_0_rgba(255,255,255,0.08)] ${surfaceClass}`}
              >
                {state.isTarget && hideTargetLabel && targetState === 'ask' ? (
                  <span className="font-mono text-xs font-extrabold text-slate-950 leading-none">
                    ?
                  </span>
                ) : (
                  label && (
                    <span className={`font-mono text-[9px] leading-none tracking-tight ${badgeClass}`}>
                      {label}
                    </span>
                  )
                )}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};

export default PianoKeyboard;
