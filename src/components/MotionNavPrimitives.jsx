import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  getConnectedPanelRadiusState,
  measureElementRelativeBox,
  normalizeSegmentedIndex,
  shouldShowSegmentedDivider,
} from '../utils/motionNav';

function usePrefersReducedMotion() {
  const [reduced, setReduced] = useState(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return false;
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  });

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return undefined;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = () => setReduced(mq.matches);
    onChange();
    if (mq.addEventListener) {
      mq.addEventListener('change', onChange);
      return () => mq.removeEventListener('change', onChange);
    }
    mq.addListener(onChange);
    return () => mq.removeListener(onChange);
  }, []);

  return reduced;
}

const MOTION_CURVE = 'cubic-bezier(0.19, 1, 0.22, 1)';

function useContainerResizeSync(containerRef, callback) {
  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(() => {
      callback();
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [containerRef, callback]);
}

function ConcaveFolderFillet({ side }) {
  const isLeft = side === 'left';
  return (
    <svg
      aria-hidden="true"
      data-smooth-svg="true"
      viewBox="0 0 11 10"
      width="11"
      height="10"
      className={`folder-fillet pointer-events-none absolute bottom-0 w-[11px] h-[10px] ${
        isLeft ? '-left-[11px]' : '-right-[11px]'
      }`}
    >
      {isLeft ? (
        <>
          <path
            d="M 11 0 L 10.5 0 C 10.5 6.2, 6.2 9.5, 0 9.5 L 0 10 L 11 10 Z"
            className="folder-fillet-fill"
          />
          <path
            d="M 10.5 0 C 10.5 6.2, 6.2 9.5, 0 9.5"
            fill="none"
            className="folder-fillet-stroke"
            strokeWidth="1"
          />
        </>
      ) : (
        <>
          <path
            d="M 0 0 L 0.5 0 C 0.5 6.2, 4.8 9.5, 11 9.5 L 11 10 L 0 10 Z"
            className="folder-fillet-fill"
          />
          <path
            d="M 0.5 0 C 0.5 6.2, 4.8 9.5, 11 9.5"
            fill="none"
            className="folder-fillet-stroke"
            strokeWidth="1"
          />
        </>
      )}
    </svg>
  );
}

export const SegmentedPillControl = ({
  items = [],
  value,
  onChange,
  ariaLabel,
  role = 'group',
  variant = 'cyan', // 'cyan' | 'subtle'
  size = 'md', // 'xs' | 'sm' | 'md'
  className = '',
  buttonClassName = '',
  responsiveGridCols = null, // e.g. 'grid-cols-3 sm:inline-flex'
  showDividers = true,
}) => {
  const trackRef = useRef(null);
  const itemRefs = useRef(new Map());
  const readyForTransitionRef = useRef(false);
  const reducedMotion = usePrefersReducedMotion();

  const [hoveredIdx, setHoveredIdx] = useState(-1);
  const [activeBox, setActiveBox] = useState(null);

  const activeIdx = normalizeSegmentedIndex(items, value);

  const measureActive = useCallback(() => {
    if (activeIdx < 0 || !items[activeIdx]) {
      setActiveBox(null);
      return;
    }
    const el = itemRefs.current.get(items[activeIdx].id);
    const box = measureElementRelativeBox(el, trackRef.current);
    setActiveBox(box);
  }, [activeIdx, items]);

  useLayoutEffect(() => {
    measureActive();
    const rafId = requestAnimationFrame(() => {
      readyForTransitionRef.current = true;
    });
    return () => cancelAnimationFrame(rafId);
  }, [measureActive]);

  useContainerResizeSync(trackRef, measureActive);

  const sizeClass =
    size === 'xs'
      ? 'min-h-[38px] sm:min-h-[34px] px-2 py-1 text-[11px]'
      : size === 'sm'
        ? 'min-h-[40px] sm:min-h-[36px] px-2.5 sm:px-3 py-1 text-xs'
        : 'min-h-[44px] sm:min-h-[38px] px-3 sm:px-3.5 py-1.5 text-xs';

  const containerLayout = responsiveGridCols
    ? `grid ${responsiveGridCols}`
    : 'inline-flex';

  const pillColorClass =
    variant === 'cyan'
      ? 'bg-cyan-400 shadow-[0_2px_12px_rgba(34,211,238,0.28)] motion-pill-cyan'
      : 'bg-white/[0.18] border border-white/18 motion-pill-subtle';

  return (
    <div
      ref={trackRef}
      role={role}
      aria-label={ariaLabel}
      onMouseLeave={() => setHoveredIdx(-1)}
      className={`motion-pill-track relative ${containerLayout} items-center gap-1 glass-recessed rounded-[12px] p-1 ${className}`}
    >
      {/* Slowly gliding & width-morphing background squircle pill */}
      {activeBox && (
        <span
          aria-hidden="true"
          className={`motion-pill-indicator pointer-events-none absolute top-0 left-0 rounded-[9px] z-0 ${pillColorClass}`}
          style={{
            width: `${activeBox.width}px`,
            height: `${activeBox.height}px`,
            transform: `translate3d(${activeBox.left}px, ${activeBox.top}px, 0)`,
            transition:
              !readyForTransitionRef.current || reducedMotion
                ? 'none'
                : `transform 520ms ${MOTION_CURVE}, width 520ms ${MOTION_CURVE}, height 520ms ${MOTION_CURVE}`,
          }}
        />
      )}

      {items.map((item, idx) => {
        const active = idx === activeIdx;
        const dividerVisible =
          showDividers && shouldShowSegmentedDivider(idx, activeIdx, hoveredIdx);
        const itemRole = role === 'tablist' ? 'tab' : undefined;
        const stateProps =
          role === 'tablist'
            ? { 'aria-selected': active }
            : { 'aria-pressed': active };

        return (
          <div key={item.id} className="relative flex items-center min-w-0">
            {idx > 0 && showDividers && (
              <span
                aria-hidden="true"
                className={`pointer-events-none absolute -left-[2.5px] top-1/2 -translate-y-1/2 w-px h-4 bg-white/15 z-[1] transition-opacity duration-300 ${
                  dividerVisible ? 'opacity-100' : 'opacity-0'
                }`}
              />
            )}
            <button
              ref={(node) => {
                if (node) itemRefs.current.set(item.id, node);
                else itemRefs.current.delete(item.id);
              }}
              type="button"
              role={itemRole}
              disabled={item.disabled}
              title={item.title}
              aria-label={item.ariaLabel}
              onClick={() => onChange && onChange(item.id)}
              onMouseEnter={() => setHoveredIdx(idx)}
              onFocus={() => setHoveredIdx(idx)}
              onBlur={() => setHoveredIdx(-1)}
              {...stateProps}
              className={`relative z-10 w-full ${sizeClass} rounded-[9px] font-mono font-semibold whitespace-nowrap inline-flex items-center justify-center transition-colors duration-300 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                active
                  ? variant === 'cyan'
                    ? 'text-slate-950'
                    : 'text-white'
                  : 'text-slate-300 hover:text-white'
              } ${buttonClassName}`}
            >
              {item.render ? item.render(active) : item.label}
            </button>
          </div>
        );
      })}
    </div>
  );
};

export const UnderlineHoverTabs = ({
  items = [],
  value,
  onChange,
  ariaLabel,
  role = 'navigation', // 'navigation' | 'tablist' | 'group'
  size = 'md', // 'sm' | 'md'
  className = '',
  trackClassName = '',
  showBottomBorder = true,
}) => {
  const scrollRef = useRef(null);
  const trackRef = useRef(null);
  const itemRefs = useRef(new Map());
  const readyRef = useRef(false);
  const reducedMotion = usePrefersReducedMotion();

  const [hoveredId, setHoveredId] = useState(null);
  const [hoverBox, setHoverBox] = useState(null);
  const [activeBox, setActiveBox] = useState(null);

  const activeIdx = normalizeSegmentedIndex(items, value);
  const activeItem = activeIdx >= 0 ? items[activeIdx] : null;

  const measureBoxes = useCallback(() => {
    if (activeItem) {
      setActiveBox(measureElementRelativeBox(itemRefs.current.get(activeItem.id), trackRef.current));
    } else {
      setActiveBox(null);
    }
    if (hoveredId !== null) {
      const hBox = measureElementRelativeBox(itemRefs.current.get(hoveredId), trackRef.current);
      if (hBox) setHoverBox(hBox);
    }
  }, [activeItem, hoveredId]);

  useLayoutEffect(() => {
    measureBoxes();
    const rafId = requestAnimationFrame(() => {
      readyRef.current = true;
    });
    return () => cancelAnimationFrame(rafId);
  }, [measureBoxes]);

  useEffect(() => {
    if (!activeItem) return;
    const el = itemRefs.current.get(activeItem.id);
    if (el && typeof el.scrollIntoView === 'function') {
      try {
        el.scrollIntoView({
          behavior: reducedMotion ? 'auto' : 'smooth',
          block: 'nearest',
          inline: 'center',
        });
      } catch {
        // ignore environments without scrollIntoView options
      }
    }
  }, [activeItem?.id, reducedMotion]);

  useContainerResizeSync(trackRef, measureBoxes);

  const handleHoverEnter = (id) => {
    setHoveredId(id);
    const box = measureElementRelativeBox(itemRefs.current.get(id), trackRef.current);
    if (box) setHoverBox(box);
  };

  const sizeClass =
    size === 'sm'
      ? 'min-h-[40px] sm:min-h-[36px] px-3 py-1.5 text-xs sm:text-xs'
      : 'min-h-[44px] sm:min-h-[38px] px-3.5 py-1.5 text-xs';

  const ContainerTag = role === 'navigation' ? 'nav' : 'div';
  const containerRoleProp = role === 'navigation' ? {} : { role };

  return (
    <ContainerTag
      ref={scrollRef}
      {...containerRoleProp}
      aria-label={ariaLabel}
      className={`relative overflow-x-auto touch-scroll-x no-scrollbar ${
        showBottomBorder ? 'border-b border-white/14' : ''
      } ${className}`}
    >
      <div
        ref={trackRef}
        onMouseLeave={() => setHoveredId(null)}
        className={`relative inline-flex items-center gap-1 min-w-full pb-1.5 ${trackClassName}`}
      >
        {/* Soft squircle hover pill gliding slowly behind tabs and fading out on leave */}
        {hoverBox && (
          <span
            aria-hidden="true"
            className="motion-hover-pill pointer-events-none absolute top-0 left-0 rounded-[9px] bg-white/[0.08] z-0"
            style={{
              width: `${hoverBox.width}px`,
              height: `${hoverBox.height}px`,
              opacity: hoveredId !== null ? 1 : 0,
              transform: `translate3d(${hoverBox.left}px, ${hoverBox.top}px, 0)`,
              transition:
                !readyRef.current || reducedMotion
                  ? 'none'
                  : `transform 420ms ${MOTION_CURVE}, width 420ms ${MOTION_CURVE}, height 420ms ${MOTION_CURVE}, opacity 280ms ease`,
            }}
          />
        )}

        {/* Crisp slowly sliding & resizing active underline bar */}
        {activeBox && (
          <span
            aria-hidden="true"
            className="motion-underline-bar pointer-events-none absolute bottom-0 left-0 h-[2px] rounded-t-[2px] bg-cyan-400 shadow-[0_0_10px_rgba(34,211,238,0.45)] z-20"
            style={{
              width: `${activeBox.width}px`,
              transform: `translate3d(${activeBox.left}px, 0, 0)`,
              transition:
                !readyRef.current || reducedMotion
                  ? 'none'
                  : `transform 520ms ${MOTION_CURVE}, width 520ms ${MOTION_CURVE}`,
            }}
          />
        )}

        {items.map((item) => {
          const active = activeItem?.id === item.id;
          const isTab = role === 'tablist';
          const stateProps = isTab
            ? { role: 'tab', 'aria-selected': active }
            : { 'aria-pressed': active };

          return (
            <button
              key={item.id}
              ref={(node) => {
                if (node) itemRefs.current.set(item.id, node);
                else itemRefs.current.delete(item.id);
              }}
              type="button"
              disabled={item.disabled}
              title={item.title}
              aria-label={item.ariaLabel}
              onClick={() => onChange && onChange(item.id)}
              onMouseEnter={() => handleHoverEnter(item.id)}
              onFocus={() => handleHoverEnter(item.id)}
              onBlur={() => setHoveredId(null)}
              {...stateProps}
              className={`relative z-10 ${sizeClass} rounded-[9px] font-mono font-semibold whitespace-nowrap shrink-0 inline-flex items-center justify-center transition-colors duration-300 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                active ? 'text-cyan-200' : 'text-slate-300 hover:text-white'
              }`}
            >
              {item.render ? item.render(active) : item.label}
            </button>
          );
        })}
      </div>
    </ContainerTag>
  );
};

export const VerticalSidebarNav = ({
  items = [],
  value,
  onChange,
  ariaLabel,
  className = '',
}) => {
  const listRef = useRef(null);
  const itemRefs = useRef(new Map());
  const readyRef = useRef(false);
  const reducedMotion = usePrefersReducedMotion();

  const [hoveredId, setHoveredId] = useState(null);
  const [hoverBox, setHoverBox] = useState(null);
  const [activeBox, setActiveBox] = useState(null);

  const activeIdx = normalizeSegmentedIndex(items, value);
  const activeItem = activeIdx >= 0 ? items[activeIdx] : null;

  const measureBoxes = useCallback(() => {
    if (activeItem) {
      setActiveBox(measureElementRelativeBox(itemRefs.current.get(activeItem.id), listRef.current));
    } else {
      setActiveBox(null);
    }
    if (hoveredId !== null) {
      const hBox = measureElementRelativeBox(itemRefs.current.get(hoveredId), listRef.current);
      if (hBox) setHoverBox(hBox);
    }
  }, [activeItem, hoveredId]);

  useLayoutEffect(() => {
    measureBoxes();
    const rafId = requestAnimationFrame(() => {
      readyRef.current = true;
    });
    return () => cancelAnimationFrame(rafId);
  }, [measureBoxes]);

  useContainerResizeSync(listRef, measureBoxes);

  const handleHoverEnter = (id) => {
    setHoveredId(id);
    const box = measureElementRelativeBox(itemRefs.current.get(id), listRef.current);
    if (box) setHoverBox(box);
  };

  return (
    <nav
      ref={listRef}
      aria-label={ariaLabel}
      onMouseLeave={() => setHoveredId(null)}
      className={`relative flex flex-col gap-1 ${className}`}
    >
      {/* Pointer-tracked vertical hover pill */}
      {hoverBox && (
        <span
          aria-hidden="true"
          className="motion-hover-pill pointer-events-none absolute top-0 left-0 right-0 rounded-[6px] bg-white/[0.06] z-0"
          style={{
            height: `${hoverBox.height}px`,
            opacity: hoveredId !== null ? 1 : 0,
            transform: `translate3d(0, ${hoverBox.top}px, 0)`,
            transition:
              !readyRef.current || reducedMotion
                ? 'none'
                : `transform 210ms ${MOTION_CURVE}, height 210ms ${MOTION_CURVE}, opacity 150ms ease`,
          }}
        />
      )}

      {/* Active background pill + sliding thin left accent rail */}
      {activeBox && (
        <>
          <span
            aria-hidden="true"
            className="motion-sidebar-active pointer-events-none absolute top-0 left-0 right-0 rounded-[6px] bg-cyan-400/14 border border-cyan-300/28 z-[1]"
            style={{
              height: `${activeBox.height}px`,
              transform: `translate3d(0, ${activeBox.top}px, 0)`,
              transition:
                !readyRef.current || reducedMotion
                  ? 'none'
                  : `transform 250ms ${MOTION_CURVE}, height 250ms ${MOTION_CURVE}`,
            }}
          />
          <span
            aria-hidden="true"
            className="motion-sidebar-rail pointer-events-none absolute top-0 left-0 w-[2.5px] rounded-full bg-cyan-400 shadow-[0_0_8px_rgba(34,211,238,0.65)] z-20"
            style={{
              height: `${Math.max(18, activeBox.height - 14)}px`,
              transform: `translate3d(0, ${activeBox.top + 7}px, 0)`,
              transition:
                !readyRef.current || reducedMotion
                  ? 'none'
                  : `transform 250ms ${MOTION_CURVE}, height 250ms ${MOTION_CURVE}`,
            }}
          />
        </>
      )}

      {items.map((item) => {
        const active = activeItem?.id === item.id;
        return (
          <button
            key={item.id}
            ref={(node) => {
              if (node) itemRefs.current.set(item.id, node);
              else itemRefs.current.delete(item.id);
            }}
            type="button"
            aria-pressed={active}
            onClick={() => onChange && onChange(item.id)}
            onMouseEnter={() => handleHoverEnter(item.id)}
            onFocus={() => handleHoverEnter(item.id)}
            onBlur={() => setHoveredId(null)}
            className={`relative z-10 w-full min-h-[40px] pl-3.5 pr-3 py-2 rounded-[6px] text-left font-mono text-xs font-semibold flex items-center justify-between gap-2 transition-colors duration-150 cursor-pointer ${
              active ? 'text-cyan-100' : 'text-slate-300 hover:text-white'
            }`}
          >
            <span className="truncate">{item.label}</span>
            {item.badge && (
              <span className="text-[10px] text-slate-400 shrink-0">
                {item.badge}
              </span>
            )}
          </button>
        );
      })}
    </nav>
  );
};

export const ConnectedFolderTabs = ({
  items = [],
  value,
  onChange,
  ariaLabel,
  className = '',
}) => {
  const stripRef = useRef(null);
  const tabRefs = useRef(new Map());
  const readyRef = useRef(false);
  const reducedMotion = usePrefersReducedMotion();

  const [hoveredId, setHoveredId] = useState(null);
  const [hoverBox, setHoverBox] = useState(null);
  const [activeBox, setActiveBox] = useState(null);

  const activeIdx = normalizeSegmentedIndex(items, value);
  const activeItem = activeIdx >= 0 ? items[activeIdx] : null;
  const radiusState = getConnectedPanelRadiusState(activeIdx);

  const measureBoxes = useCallback(() => {
    if (activeItem) {
      setActiveBox(
        measureElementRelativeBox(itemRefsGet(tabRefs.current, activeItem.id), stripRef.current)
      );
    } else {
      setActiveBox(null);
    }
    if (hoveredId && hoveredId !== activeItem?.id) {
      const box = measureElementRelativeBox(
        itemRefsGet(tabRefs.current, hoveredId),
        stripRef.current
      );
      if (box) setHoverBox(box);
    }
  }, [hoveredId, activeItem?.id]);

  useLayoutEffect(() => {
    measureBoxes();
    const rafId = requestAnimationFrame(() => {
      readyRef.current = true;
    });
    return () => cancelAnimationFrame(rafId);
  }, [measureBoxes]);

  useContainerResizeSync(stripRef, measureBoxes);

  const handleTabHover = (id) => {
    if (id === activeItem?.id) {
      setHoveredId(null);
      return;
    }
    setHoveredId(id);
    const box = measureElementRelativeBox(itemRefsGet(tabRefs.current, id), stripRef.current);
    if (box) setHoverBox(box);
  };

  const showRisingTab = hoveredId !== null && hoveredId !== activeItem?.id && hoverBox;
  const enableMotion = readyRef.current && !reducedMotion;

  return (
    <div className={`relative ${className}`}>
      {/* Desktop: Connected Folder-Style Browser Tabs with Animated Gliding Backdrop & Concave Bottom Fillets */}
      <div
        ref={stripRef}
        role="tablist"
        aria-label={ariaLabel}
        onMouseLeave={() => setHoveredId(null)}
        className="hidden sm:flex items-end gap-1 relative px-0"
      >
        {/* Rising tinted squircle folder tab behind panel (z-[5] < panel z-10) */}
        {hoverBox && (
          <span
            aria-hidden="true"
            className="folder-hover-tab pointer-events-none absolute top-0 -bottom-px left-0 rounded-t-[13px] z-[5]"
            style={{
              width: `${hoverBox.width}px`,
              opacity: showRisingTab ? 1 : 0,
              transform: `translate3d(${hoverBox.left}px, ${showRisingTab ? '0px' : '7px'}, 0)`,
              transition: !enableMotion
                ? 'none'
                : `transform 440ms ${MOTION_CURVE}, width 440ms ${MOTION_CURVE}, opacity 300ms ease`,
            }}
          />
        )}

        {/* Smoothly gliding & width-morphing active folder backdrop with concave fillets (z-20 > panel z-10) */}
        {activeBox && (
          <span
            aria-hidden="true"
            className="folder-active-backdrop pointer-events-none absolute top-0 -bottom-px left-0 rounded-t-[13px] z-20"
            style={{
              width: `${activeBox.width}px`,
              height: `${activeBox.height + 1}px`,
              transform: `translate3d(${activeBox.left}px, 0, 0)`,
              transition: !enableMotion
                ? 'none'
                : `transform 520ms ${MOTION_CURVE}, width 520ms ${MOTION_CURVE}, height 520ms ${MOTION_CURVE}`,
            }}
          >
            <span
              className="pointer-events-none"
              style={{
                opacity: radiusState.showLeftFillet ? 1 : 0,
                transition: !enableMotion
                  ? 'none'
                  : radiusState.showLeftFillet
                    ? `opacity 320ms ${MOTION_CURVE} 100ms`
                    : 'opacity 180ms ease',
              }}
            >
              <ConcaveFolderFillet side="left" />
            </span>
            {radiusState.showRightFillet && <ConcaveFolderFillet side="right" />}
          </span>
        )}

        {items.map((item) => {
          const active = activeItem?.id === item.id;
          return (
            <button
              key={item.id}
              ref={(node) => {
                if (node) tabRefs.current.set(item.id, node);
                else tabRefs.current.delete(item.id);
              }}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => onChange && onChange(item.id)}
              onMouseEnter={() => handleTabHover(item.id)}
              onFocus={() => handleTabHover(item.id)}
              onBlur={() => setHoveredId(null)}
              className={`folder-tab-btn relative z-30 min-h-[42px] px-4 py-2.5 rounded-t-[13px] border border-transparent font-mono text-xs font-semibold whitespace-nowrap shrink-0 inline-flex items-center justify-center transition-colors duration-300 cursor-pointer ${
                active ? 'text-white' : 'text-slate-300 hover:text-white'
              }`}
            >
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>

      {/* Mobile fallback: smooth horizontal scrolling underline + hover-pill tabs */}
      <div className="sm:hidden mb-2">
        <UnderlineHoverTabs
          items={items.map((item) => ({
            ...item,
            label: item.mobileLabel || item.label,
          }))}
          value={value}
          onChange={onChange}
          ariaLabel={ariaLabel}
          role="tablist"
          size="md"
        />
      </div>
    </div>
  );
};

function itemRefsGet(map, id) {
  return map.get(id);
}

export const ConnectedFolderPanel = ({
  activeIndex = 0,
  children,
  className = '',
  as = 'div',
  ariaLabel,
}) => {
  const { panelTopLeftSquare } = getConnectedPanelRadiusState(activeIndex);
  const Tag = as;

  return (
    <Tag
      aria-label={ariaLabel}
      data-panel-tl-square={panelTopLeftSquare ? 'true' : 'false'}
      className={`folder-panel relative z-10 rounded-[18px] ${
        panelTopLeftSquare ? 'sm:rounded-tl-none' : ''
      } ${className}`}
    >
      {children}
    </Tag>
  );
};
