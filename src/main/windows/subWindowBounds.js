function clampBoundLength(preferred, available) {
  return Number.isFinite(available) && available > 0
    ? Math.max(1, Math.min(preferred, Math.floor(available)))
    : preferred;
}

function isFiniteRect(rect) {
  return Boolean(rect)
    && Number.isFinite(rect.x)
    && Number.isFinite(rect.y)
    && Number.isFinite(rect.width) && rect.width > 0
    && Number.isFinite(rect.height) && rect.height > 0;
}

/**
 * Shrinks `bounds` to fit `workArea`, then moves it the minimum distance needed to sit fully inside.
 */
function clampBoundsToWorkArea(bounds, workArea) {
  const width = clampBoundLength(bounds.width, workArea.width);
  const height = clampBoundLength(bounds.height, workArea.height);
  const maxX = Math.max(workArea.x, workArea.x + workArea.width - width);
  const maxY = Math.max(workArea.y, workArea.y + workArea.height - height);

  return {
    width,
    height,
    x: Math.min(Math.max(bounds.x, workArea.x), maxX),
    y: Math.min(Math.max(bounds.y, workArea.y), maxY),
  };
}

function getInitialSubWindowBounds(screenApi, preferredWidth, preferredHeight) {
  if (
    typeof screenApi?.getCursorScreenPoint !== 'function'
    || typeof screenApi?.getDisplayNearestPoint !== 'function'
  ) {
    return { width: preferredWidth, height: preferredHeight };
  }

  const cursor = screenApi.getCursorScreenPoint();
  const display = screenApi.getDisplayNearestPoint(cursor);
  const workArea = display?.workArea;
  if (!isFiniteRect(workArea)) {
    return { width: preferredWidth, height: preferredHeight };
  }

  const width = clampBoundLength(preferredWidth, workArea.width);
  const height = clampBoundLength(preferredHeight, workArea.height);

  return clampBoundsToWorkArea({
    width,
    height,
    x: Math.round(workArea.x + (workArea.width - width) / 2),
    y: Math.round(workArea.y + (workArea.height - height) / 2),
  }, workArea);
}

module.exports = {
  clampBoundLength,
  clampBoundsToWorkArea,
  getInitialSubWindowBounds,
  isFiniteRect,
};
