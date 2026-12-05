export function normalizeSegmentedIndex(items, value) {
  if (!Array.isArray(items) || items.length === 0) return -1;
  return items.findIndex((item) => item && item.id === value);
}

/**
 * Hairline divider at `dividerIndex` sits immediately before item `dividerIndex`
 * (between item `dividerIndex - 1` and item `dividerIndex`).
 * Hidden whenever either adjacent option is active or hovered.
 */
export function shouldShowSegmentedDivider(
  dividerIndex,
  activeIndex,
  hoveredIndex = -1
) {
  if (!Number.isInteger(dividerIndex) || dividerIndex <= 0) return false;
  if (activeIndex === dividerIndex || activeIndex === dividerIndex - 1) {
    return false;
  }
  if (hoveredIndex === dividerIndex || hoveredIndex === dividerIndex - 1) {
    return false;
  }
  return true;
}

/**
 * Determines connected folder-tab corner radii and concave fillet visibility.
 * When the first tab (index 0) is active, hide its left fillet and square off
 * the panel's top-left corner so they form a crisp vertical edge.
 */
export function getConnectedPanelRadiusState(activeIndex) {
  const valid = Number.isInteger(activeIndex) && activeIndex >= 0;
  const isFirstActive = activeIndex === 0;
  return {
    isFirstActive,
    showLeftFillet: valid && !isFirstActive,
    showRightFillet: valid,
    panelTopLeftSquare: valid && isFirstActive,
  };
}

export function measureElementRelativeBox(itemEl, containerEl = null) {
  if (!itemEl) return null;
  const width = itemEl.offsetWidth || 0;
  const height = itemEl.offsetHeight || 0;
  if (width <= 0 || height <= 0) return null;

  let left = itemEl.offsetLeft || 0;
  let top = itemEl.offsetTop || 0;

  if (containerEl) {
    let parent = itemEl.offsetParent;
    let guard = 0;
    while (parent && parent !== containerEl && guard < 16) {
      left += (parent.offsetLeft || 0) + (parent.clientLeft || 0);
      top += (parent.offsetTop || 0) + (parent.clientTop || 0);
      parent = parent.offsetParent;
      guard += 1;
    }
  }

  return {
    left,
    top,
    width,
    height,
  };
}
