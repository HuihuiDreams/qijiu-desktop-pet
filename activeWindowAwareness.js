const { getActiveWindowPlatformRelativeToBounds, isValidRect } = require('./displayBounds');
const { unavailableActiveWindowInfo } = require('./activeWindowProvider');

/**
 * Convert native window bounds (physical px on Windows) to DIP once at sampling time.
 */
function normalizeActiveWindowInfo(info, screenToDipRect) {
  const rawBounds = info?.window?.bounds;
  if (!info?.active || !info.window || !isValidRect(rawBounds) || typeof screenToDipRect !== 'function') {
    return info;
  }

  try {
    const converted = screenToDipRect(rawBounds);
    if (!isValidRect(converted)) {
      return info;
    }
    return {
      ...info,
      window: {
        ...info.window,
        bounds: {
          x: converted.x,
          y: converted.y,
          width: converted.width,
          height: converted.height,
        },
      },
    };
  } catch {
    return info;
  }
}

function buildActiveWindowPayload(activeWindowInfo, windowBounds, displays, options = {}) {
  const rawInfo = activeWindowInfo || unavailableActiveWindowInfo('unavailable');
  if (!rawInfo.active) {
    return {
      ...rawInfo,
      platform: null,
    };
  }

  const info = normalizeActiveWindowInfo(rawInfo, options.screenToDipRect);
  return {
    ...info,
    platform: getActiveWindowPlatformRelativeToBounds(info, windowBounds, displays, options),
  };
}

function rectKey(rect) {
  if (!rect) return 'null';
  const scaleSuffix = Number.isFinite(rect.scaleRatio) ? `,${rect.scaleRatio}` : '';
  return `${rect.x},${rect.y},${rect.width},${rect.height},${rect.source || ''}${scaleSuffix}`;
}

function activeWindowPayloadKey(payload) {
  const windowInfo = payload?.window;
  if (!payload?.active || !windowInfo) {
    return `inactive:${payload?.source || ''}:${payload?.reason || ''}`;
  }

  return [
    'active',
    windowInfo.id || '',
    windowInfo.title || '',
    windowInfo.ownerName || '',
    rectKey(windowInfo.bounds),
    windowInfo.isMinimized ? 'min' : '',
    windowInfo.isMaximized ? 'max' : '',
    windowInfo.isFullScreen ? 'full' : '',
    rectKey(payload.platform),
  ].join('|');
}

function payloadSampleTime(payload) {
  const sampledAt = Number(payload?.sampledAt);
  return Number.isFinite(sampledAt) ? sampledAt : Date.now();
}

function createActiveWindowSampler(options) {
  const {
    provider,
    getWindowBounds,
    getDisplays,
    getWindowScaleFactor,
    onChange,
    intervalMs = 1000,
    refreshUnchangedIntervalMs = Infinity,
    platformOptions,
    screenToDipRect,
    setIntervalImpl = setInterval,
    clearIntervalImpl = clearInterval,
  } = options;
  let lastKey = null;
  let lastPayload = null;
  let lastEmittedAt = null;
  let timer = null;
  let inFlightSample = null;
  let inFlightToken = null;
  let generation = 0;

  function shouldEmit(nextKey, payload) {
    if (nextKey !== lastKey) return true;
    if (!Number.isFinite(refreshUnchangedIntervalMs) || refreshUnchangedIntervalMs <= 0) return false;
    if (lastEmittedAt == null) return true;
    return payloadSampleTime(payload) - lastEmittedAt >= refreshUnchangedIntervalMs;
  }

  function emit(payload, nextKey) {
    lastKey = nextKey;
    lastEmittedAt = payloadSampleTime(payload);
    onChange?.(payload);
  }

  function sampleOnce() {
    if (inFlightSample) return inFlightSample;
    const sampleGeneration = generation;
    const sampleToken = {};
    let settled = false;
    inFlightToken = sampleToken;
    const run = (async () => {
      try {
        const providerInfo = await provider.getActiveWindowInfo();
        if (sampleGeneration !== generation) {
          return getLastPayload();
        }
        const windowScaleFactor = typeof getWindowScaleFactor === 'function' ? getWindowScaleFactor() : undefined;
        const mergedOptions = {
          ...(platformOptions || {}),
          ...(typeof screenToDipRect === 'function' ? { screenToDipRect } : {}),
          ...(Number.isFinite(windowScaleFactor) && windowScaleFactor > 0 ? { windowScaleFactor } : {}),
        };
        const buildOptions = Object.keys(mergedOptions).length > 0 ? mergedOptions : undefined;
        const payload = buildActiveWindowPayload(
          providerInfo,
          getWindowBounds(),
          getDisplays(),
          buildOptions,
        );
        const nextKey = activeWindowPayloadKey(payload);
        lastPayload = payload;
        if (shouldEmit(nextKey, payload)) {
          emit(payload, nextKey);
        }
        return payload;
      } catch {
        if (sampleGeneration !== generation) {
          return getLastPayload();
        }
        const payload = {
          ...unavailableActiveWindowInfo('provider-failed'),
          platform: null,
        };
        const nextKey = activeWindowPayloadKey(payload);
        lastPayload = payload;
        if (shouldEmit(nextKey, payload)) {
          emit(payload, nextKey);
        }
        return payload;
      } finally {
        settled = true;
        if (inFlightToken === sampleToken) {
          inFlightToken = null;
          inFlightSample = null;
        }
      }
    })();
    if (!settled && inFlightToken === sampleToken) {
      inFlightSample = run;
    }
    return run;
  }

  function start() {
    if (timer) return;
    void sampleOnce();
    timer = setIntervalImpl(() => {
      void sampleOnce();
    }, intervalMs);
  }

  function stop() {
    generation += 1;
    inFlightToken = null;
    inFlightSample = null;
    if (timer) {
      clearIntervalImpl(timer);
      timer = null;
    }
    if (typeof provider.dispose === 'function') {
      provider.dispose();
    } else if (typeof provider.stop === 'function') {
      provider.stop();
    }
  }

  function getLastPayload() {
    return lastPayload || {
      ...unavailableActiveWindowInfo('not-sampled'),
      platform: null,
    };
  }

  return {
    getLastPayload,
    sampleOnce,
    start,
    stop,
  };
}

module.exports = {
  activeWindowPayloadKey,
  buildActiveWindowPayload,
  createActiveWindowSampler,
};
