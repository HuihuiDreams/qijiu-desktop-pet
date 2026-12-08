const DEFAULT_POMODORO_STATE = {
  status: 'idle',
  durationMinutes: 25,
  remainingMs: 0,
  progress: 0,
  isAlwaysOnTop: true,
  lastPomodoroMinutes: 25,
  assets: {
    yueqi: 'pet-asset://skin/default/left_cultivate.webp',
    shenjiu: 'pet-asset://skin/default/right_cultivate.webp',
    cultivate: 'pet-asset://skin/default/cultivate.webp',
    kiss: 'pet-asset://skin/default/kiss.webp',
  },
};

const stateEls = {
  setup: document.getElementById('pomodoro-setup'),
  running: document.getElementById('pomodoro-running'),
  completed: document.getElementById('pomodoro-completed'),
};

const pinBtn = document.getElementById('pomodoro-pin');
const closeBtn = document.getElementById('pomodoro-close');
const decreaseBtn = document.getElementById('pomodoro-decrease');
const increaseBtn = document.getElementById('pomodoro-increase');
const minutesInput = document.getElementById('pomodoro-minutes');
const startBtn = document.getElementById('pomodoro-start');
const stopBtn = document.getElementById('pomodoro-stop');
const finishBtn = document.getElementById('pomodoro-finish');
const timerEl = document.getElementById('pomodoro-timer');
const progressEl = document.querySelector('.pomodoro-progress');
const progressFillEl = document.getElementById('pomodoro-progress-fill');

let currentState = { ...DEFAULT_POMODORO_STATE };
let hasCompletedCeremonyPlayed = false;
let minutesInputEdited = false; // 空闲态下用户改过时长后，状态推送不再回填输入框

// Antique brass shop door bell strikes (A.Z. Fell & Co. Soho Bookshop chime)
// Two sequential bell strikes ("Ding-ling~") with inharmonic brass partials
function playAntiqueShopBellChime() {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    // 先登记关闭，即使后续 resume / 节点创建失败也能释放 AudioContext
    setTimeout(() => {
      try {
        ctx.close();
      } catch (_) {}
    }, 3800);

    const strike = () => {
      if (ctx.state === 'closed') return;
      if (typeof ctx.createGain !== 'function' || typeof ctx.createOscillator !== 'function') {
        return;
      }

      // 预留 40ms CoreAudio 唤醒缓冲，避免刚 resume 后 currentTime=0 起音被硬件截断
      const now = (Number.isFinite(ctx.currentTime) ? ctx.currentTime : 0) + 0.04;
      const masterGain = ctx.createGain();
      masterGain.gain.setValueAtTime(0.36, now);
      masterGain.connect(ctx.destination);

      const strikes = [
        {
          offset: 0.0,
          baseFreq: 2093, // C7
          strikeGain: 0.55,
          partials: [
            { mult: 1.0, gain: 0.60, decay: 1.8 },
            { mult: 1.002, gain: 0.35, decay: 1.6 }, // Acoustic beating / brass shimmer
            { mult: 1.503, gain: 0.26, decay: 1.1 }, // Quint overtone
            { mult: 2.00, gain: 0.16, decay: 0.7 },  // Octave ring
            { mult: 3.16, gain: 0.09, decay: 0.32 }, // Metallic attack sparkle
          ],
        },
        {
          offset: 0.11, // Bounced strike as door moves
          baseFreq: 2637, // E7 (welcoming major third)
          strikeGain: 0.65,
          partials: [
            { mult: 1.0, gain: 0.65, decay: 2.2 },
            { mult: 1.0025, gain: 0.38, decay: 2.0 }, // Brass ring shimmer
            { mult: 1.498, gain: 0.28, decay: 1.3 }, // Crisp overtone
            { mult: 2.00, gain: 0.18, decay: 0.8 },  // Octave ring
            { mult: 3.22, gain: 0.11, decay: 0.38 }, // High metallic sparkle
          ],
        },
      ];

      strikes.forEach(({ offset, baseFreq, strikeGain, partials }) => {
        const strikeTime = now + offset;
        partials.forEach(({ mult, gain, decay }) => {
          const osc = ctx.createOscillator();
          const gainNode = ctx.createGain();

          osc.type = 'sine';
          osc.frequency.setValueAtTime(baseFreq * mult, strikeTime);

          gainNode.gain.setValueAtTime(0.0001, strikeTime);
          gainNode.gain.exponentialRampToValueAtTime(gain * strikeGain, strikeTime + 0.004);
          gainNode.gain.exponentialRampToValueAtTime(0.0001, strikeTime + decay);

          osc.connect(gainNode);
          gainNode.connect(masterGain);

          osc.start(strikeTime);
          osc.stop(strikeTime + decay);
        });
      });
    };

    if (ctx.state === 'suspended' && typeof ctx.resume === 'function') {
      // 必须等 resume 完成后再排程，否则起音会落在尚未运行的时钟上
      Promise.resolve(ctx.resume()).then(strike).catch((err) => {
        console.warn('[Pomodoro] Chime audio resume failed:', err);
      });
    } else {
      strike();
    }
  } catch (err) {
    console.warn('[Pomodoro] Chime playback skipped:', err);
  }
}

function triggerCompletionCeremony() {
  const ceremonyEl = document.getElementById('pomodoro-stamp-ceremony');
  if (ceremonyEl) {
    ceremonyEl.classList.remove('pomodoro-stamp-ceremony--active');
    void ceremonyEl.offsetWidth; // Force CSS reflow to re-trigger animations
    ceremonyEl.classList.add('pomodoro-stamp-ceremony--active');
  }
  // Synchronize antique shop bell chime with the door opening / feather drift ceremony (~120ms)
  setTimeout(() => {
    playAntiqueShopBellChime();
  }, 120);
}




function unwrapResult(result) {
  if (result?.success === true) return result.data;
  return result || null;
}

function isIpcFailure(result) {
  return result?.success === false;
}


function formatTime(ms) {
  const totalSeconds = Math.max(0, Math.ceil(Number(ms) / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const two = value => String(value).padStart(2, '0');
  return hours > 0
    ? `${hours}:${two(minutes)}:${two(seconds)}`
    : `${two(minutes)}:${two(seconds)}`;
}

let currentViewStatus = null;

function showState(status) {
  const normalizedStatus = status === 'running' || status === 'completed' ? status : 'setup';
  if (currentViewStatus !== normalizedStatus) {
    currentViewStatus = normalizedStatus;
    hideTooltip();
  }
  Object.entries(stateEls).forEach(([key, el]) => {
    el.classList.toggle('pomodoro-state--hidden', key !== normalizedStatus);
  });
}

function setPetImage(id, src) {
  const img = document.getElementById(id);
  if (!img) return;
  img.src = src;
}

function renderPets(assets = DEFAULT_POMODORO_STATE.assets) {
  const yueqiSrc = assets.yueqi || DEFAULT_POMODORO_STATE.assets.yueqi;
  const shenjiuSrc = assets.shenjiu || DEFAULT_POMODORO_STATE.assets.shenjiu;
  const cultivateSrc = assets.cultivate || DEFAULT_POMODORO_STATE.assets.cultivate;
  const kissSrc = assets.kiss || DEFAULT_POMODORO_STATE.assets.kiss;

  setPetImage('pomodoro-setup-yueqi', yueqiSrc);
  setPetImage('pomodoro-setup-shenjiu', shenjiuSrc);
  setPetImage('pomodoro-running-cultivate', cultivateSrc);
  setPetImage('pomodoro-complete-kiss', kissSrc);
}

function renderPinState(isAlwaysOnTop) {
  pinBtn.setAttribute('aria-pressed', String(isAlwaysOnTop));
  const pinTitle = isAlwaysOnTop ? t('pomodoroUnpin') : t('pomodoroPin');
  pinBtn.dataset.tooltip = pinTitle;
  pinBtn.setAttribute('aria-label', pinTitle);
  pinBtn.removeAttribute('title');
  pinBtn.classList.toggle('pomodoro-icon-button--muted', !isAlwaysOnTop);
  // Refresh visible tooltip if pin button is currently active
  if (activeTooltipTarget === pinBtn && tooltipEl) {
    tooltipEl.textContent = pinTitle;
  }
}

function renderState(nextState) {
  currentState = {
    ...DEFAULT_POMODORO_STATE,
    ...currentState,
    ...nextState,
    assets: {
      ...DEFAULT_POMODORO_STATE.assets,
      ...(nextState?.assets || currentState.assets || {}),
    },
  };

  const defaultMinutes = currentState.lastPomodoroMinutes || currentState.durationMinutes || 25;
  // 换肤、置顶等任何状态推送都会走到这里；用户已改过但尚未开始的时长不能被覆盖。
  if (currentState.status !== 'idle') {
    minutesInputEdited = false;
  } else if (!minutesInputEdited) {
    minutesInput.value = String(defaultMinutes);
  }

  timerEl.textContent = formatTime(
    currentState.status === 'running' || currentState.status === 'completed'
      ? currentState.remainingMs
      : defaultMinutes * 60 * 1000,
  );
  const progressPercent = Math.round(Math.max(0, Math.min(1, Number(currentState.progress) || 0)) * 100);
  progressEl.setAttribute('aria-valuenow', String(progressPercent));
  progressFillEl.style.width = `${progressPercent}%`;

  renderPets(currentState.assets);
  renderPinState(Boolean(currentState.isAlwaysOnTop));
  showState(currentState.status);

  if (currentState.status === 'running' || currentState.status === 'idle') {
    hasCompletedCeremonyPlayed = false;
  } else if (currentState.status === 'completed' && !hasCompletedCeremonyPlayed) {
    hasCompletedCeremonyPlayed = true;
    triggerCompletionCeremony();
  }
}

function getInputMinutes() {
  const raw = String(minutesInput.value ?? '').trim();
  if (!raw) return Number.NaN;
  const minutes = Math.floor(Number(raw));
  return Number.isFinite(minutes) ? Math.min(240, Math.max(1, minutes)) : minutes;
}

function changeMinutes(delta) {
  const current = Number.isFinite(getInputMinutes()) ? getInputMinutes() : 25;
  const next = Math.min(240, Math.max(1, current + delta));
  minutesInput.value = String(next);
  minutesInputEdited = true;
}

async function refreshState() {
  try {
    const result = await window.electronAPI?.getPomodoroState?.();
    if (!result || isIpcFailure(result)) return;
    renderState(unwrapResult(result));
  } catch (err) {
    console.error('Failed to refresh pomodoro state:', err);
  }
}

minutesInput.addEventListener('input', () => {
  minutesInputEdited = true;
});
decreaseBtn.addEventListener('click', () => changeMinutes(-5));
increaseBtn.addEventListener('click', () => changeMinutes(5));

startBtn.addEventListener('click', async () => {
  try {
    const result = await window.electronAPI?.startPomodoro?.(getInputMinutes());
    if (!result || isIpcFailure(result)) return;
    renderState(unwrapResult(result));
  } catch (err) {
    console.error('Failed to start pomodoro:', err);
  }
});

stopBtn.addEventListener('click', async () => {
  try {
    const result = await window.electronAPI?.stopPomodoro?.();
    if (!result || isIpcFailure(result)) return;
    renderState(unwrapResult(result));
  } catch (err) {
    console.error('Failed to stop pomodoro:', err);
  }
});

finishBtn.addEventListener('click', () => {
  window.electronAPI.closePomodoroWindow();
});

closeBtn.addEventListener('click', () => {
  window.electronAPI.closePomodoroWindow();
});

pinBtn.addEventListener('click', async () => {
  const nextIsAlwaysOnTop = !currentState.isAlwaysOnTop;
  renderState({ isAlwaysOnTop: nextIsAlwaysOnTop });
  pinBtn.disabled = true;

  try {
    const result = await window.electronAPI.setPomodoroAlwaysOnTop(nextIsAlwaysOnTop);
    if (isIpcFailure(result)) {
      renderState({ isAlwaysOnTop: !nextIsAlwaysOnTop });
      return;
    }
    renderState(unwrapResult(result));
  } catch (error) {
    console.error('Failed to toggle pomodoro pin state:', error);
    renderState({ isAlwaysOnTop: !nextIsAlwaysOnTop });
  } finally {
    pinBtn.disabled = false;
  }
});

window.electronAPI?.onPomodoroState?.((state) => {
  renderState(state);
});


// Custom Tooltip Logic (CSS Anchor Positioning + Popover Top Layer)
const tooltipEl = document.getElementById('pomodoro-tooltip');
let activeTooltipTarget = null;
let hideTooltipTimeout = null;
let tooltipVersion = 0;

function isPopoverOpen(el) {
  if (!el) return false;
  try {
    return el.matches ? el.matches(':popover-open') : false;
  } catch (_) {
    return false;
  }
}

function showTooltip(target) {
  if (!tooltipEl || !target) return;
  if (hideTooltipTimeout) {
    clearTimeout(hideTooltipTimeout);
    hideTooltipTimeout = null;
  }

  const tooltipText = target.dataset.tooltip || target.getAttribute('data-tooltip') || target.getAttribute('aria-label');
  if (!tooltipText) return;

  tooltipVersion++;
  if (activeTooltipTarget && activeTooltipTarget !== target) {
    activeTooltipTarget.style.anchorName = '';
  }
  activeTooltipTarget = target;
  target.style.anchorName = '--pomodoro-tooltip-anchor';
  tooltipEl.textContent = tooltipText;

  if (typeof tooltipEl.showPopover === 'function') {
    try {
      if (!isPopoverOpen(tooltipEl)) {
        tooltipEl.showPopover();
      }
    } catch (_) {}
  }
}

function hideTooltip(target) {
  if (!tooltipEl) return;
  if (target && target !== activeTooltipTarget) return;
  if (hideTooltipTimeout) {
    clearTimeout(hideTooltipTimeout);
    hideTooltipTimeout = null;
  }

  const closingTarget = activeTooltipTarget;
  const closingVersion = ++tooltipVersion;

  if (typeof tooltipEl.hidePopover === 'function') {
    try {
      if (isPopoverOpen(tooltipEl)) {
        tooltipEl.hidePopover();
      }
    } catch (_) {}
  }

  const clearAnchor = () => {
    if (closingVersion !== tooltipVersion) return;
    if (closingTarget) closingTarget.style.anchorName = '';
    activeTooltipTarget = null;
  };
  // The popover remains in the top layer during its exit transition.
  // Keep its anchor until then, and ignore completions from an earlier show/hide.
  if (typeof tooltipEl.getAnimations === 'function') {
    try {
      const animations = tooltipEl.getAnimations();
      if (animations?.length) {
        Promise.allSettled(animations.map((animation) => animation.finished)).then(clearAnchor);
        return;
      }
    } catch (_) {}
  }
  clearAnchor();
}

function scheduleHideTooltip(target, delay = 100) {
  if (hideTooltipTimeout) {
    clearTimeout(hideTooltipTimeout);
  }
  hideTooltipTimeout = setTimeout(() => {
    hideTooltip(target);
  }, delay);
}

// Attach hover and keyboard listeners to elements with tooltips
function initTooltipEvents() {
  const targets = document.querySelectorAll('.pomodoro-icon-button, .pomodoro-step-button');
  targets.forEach((target) => {
    target.addEventListener('mouseenter', () => {
      showTooltip(target);
    });
    target.addEventListener('mouseleave', () => {
      scheduleHideTooltip(target, 100);
    });
    target.addEventListener('focusin', () => {
      showTooltip(target);
    });
    target.addEventListener('focusout', () => {
      hideTooltip(target);
    });
  });

  if (tooltipEl) {
    tooltipEl.addEventListener('mouseenter', () => {
      if (hideTooltipTimeout) {
        clearTimeout(hideTooltipTimeout);
        hideTooltipTimeout = null;
      }
    });
    tooltipEl.addEventListener('mouseleave', () => {
      scheduleHideTooltip(activeTooltipTarget, 100);
    });
  }

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      hideTooltip();
    }
  });
}

initTooltipEvents();
WindowI18n.init(refreshState);

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    showTooltip,
    hideTooltip,
    initTooltipEvents,
    renderPinState,
    isPopoverOpen,
    playAntiqueShopBellChime,
  };
}

