function clampBoundLength(preferred, available) {
  return Number.isFinite(available) && available > 0
    ? Math.max(1, Math.min(preferred, Math.floor(available)))
    : preferred;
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
  if (
    !workArea
    || !Number.isFinite(workArea.x)
    || !Number.isFinite(workArea.y)
    || !Number.isFinite(workArea.width)
    || !Number.isFinite(workArea.height)
  ) {
    return { width: preferredWidth, height: preferredHeight };
  }

  const width = clampBoundLength(preferredWidth, workArea.width);
  const height = clampBoundLength(preferredHeight, workArea.height);
  const rawX = Math.round(workArea.x + (workArea.width - width) / 2);
  const rawY = Math.round(workArea.y + (workArea.height - height) / 2);
  const maxX = Math.max(workArea.x, workArea.x + workArea.width - width);
  const maxY = Math.max(workArea.y, workArea.y + workArea.height - height);

  return {
    width,
    height,
    x: Math.min(Math.max(rawX, workArea.x), maxX),
    y: Math.min(Math.max(rawY, workArea.y), maxY),
  };
}

module.exports = {
  clampBoundLength,
  getInitialSubWindowBounds,
};
