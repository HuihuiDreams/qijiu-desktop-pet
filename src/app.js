/**
 * app.js — 好兆头 (克劳利 & 亚茨拉斐尔) 桌面宠物的主游戏循环。
 * 初始化所有系统，并通过 requestAnimationFrame 运行游戏主循环。
 */

(async function main() {
  let weatherAwarenessSystem = null;
  let latestWeatherPayload = null;

  // The main process can publish the initial weather result immediately after
  // did-finish-load, before asynchronous renderer startup work has completed.
  window.electronAPI.onWeatherUpdate?.((payload) => {
    latestWeatherPayload = payload;
    weatherAwarenessSystem?.setWeatherPayload(payload);
  });

  // 缓冲启动期到达的显隐推送，避免初始 getPetVisibilityState() 旧快照倒覆写实时状态。
  let latestPetVisibilityEvent = null;
  let applyPetVisibilityEvent = null;
  window.electronAPI.onTogglePetVisibility((visible, state) => {
    latestPetVisibilityEvent = { visible, state };
    applyPetVisibilityEvent?.(visible, state);
  });

  // 同理，主进程在 did-finish-load 时就会发送首个 screen-info，preload 不缓冲事件。
  // 先在这里缓存最新值，等 StageGeometry 与 MovementSystem 就绪后再回放，
  // 否则首个事件丢失后要等显示器配置变化才会拿到 walkAreas 与任务栏平台。
  let latestScreenInfo = null;
  let applyScreenInfo = null;
  window.electronAPI.onScreenInfo((info) => {
    latestScreenInfo = info;
    applyScreenInfo?.(info);
  });

  // === 初始化 i18n （必须在其他系统之前）===
  const locale = await window.electronAPI.getLocale();
  window.__currentLocale = locale;

  // 设置平台类以便在 CSS 中进行平台特定的样式调整
  const platform = window.electronAPI.platform || 'win32';
  document.body.classList.add(`platform-${platform}`);

  // 稳定的语言与文案访问器（内部实时读取 window.__currentLocale / I18N，
  // 语言切换后引用不变，避免各模块持有的回调快照过期；translateUi 固定为单参包装，
  // 防止调用方的 fallback 误传给 I18nHelpers.translateUi 的第二参数 locale）
  const translateUi = (key) => I18nHelpers.translateUi(key);
  const getI18nUi = () => I18nHelpers.getI18nUi();
  const getDialogues = () => I18nHelpers.getDialogues();
  window.t = translateUi;

  // 同步 window.I18N_UI / window.DIALOGUES 只读兼容别名（供 debug.js 等消费）并刷新静态 DOM
  const updateI18nRefs = () => {
    window.I18N_UI = getI18nUi();
    if (typeof initDialogues === 'function') {
      initDialogues(window.__currentLocale);
    }
    I18nHelpers.applyI18n();
  };
  
  updateI18nRefs();

  window.electronAPI.onLocaleChange?.((newLocale) => {
    window.__currentLocale = newLocale;
    updateI18nRefs();
  });

  // 等待主进程的屏幕信息
  let pets = [];
  let yueqi = null;
  let shenjiu = null;
  const stageGeometry = new StageGeometry({
    getMovementSystem: () => movementSystem,
    getPets: () => pets,
    initialWidth: window.innerWidth,
    initialHeight: window.innerHeight,
  });
  const keepPetReachable = (pet) => stageGeometry.keepPetReachable(pet);
  const getVisualScaleForPoint = (x, y) => stageGeometry.getVisualScaleForPoint(x, y);
  const getVisualScaleForPet = (pet) => stageGeometry.getVisualScaleForPet(pet);
  const getWeatherEffectScale = () => stageGeometry.getWeatherEffectScale();
  const getMenuBoundsForPet = (pet) => stageGeometry.getMenuBoundsForPet(pet);

  // === 初始化系统 ===
  let breakReminderPresenter = null;
  let screensaverSystem = null;
  // clearInteractionOverlay 会被屏保 onStart / 拖拽守卫读取，必须先于相关闭包与系统订阅声明
  let interactionOverlayActive = false; // 记录是否当前正在显示互动覆盖层
  const stage = document.getElementById('pet-stage');
  const renderer = new PetRenderer({
    stage,
    keepPetReachable,
    getVisualScaleForPet,
    canStartDrag: () => !(
      screensaverSystem?.isActive?.()
      || breakReminderPresenter?.isActive?.()
      || interactionSystem?.isInteracting
      || interactionOverlayActive
    ),
    electronAPI: window.electronAPI,
  });
  const spriteView = new SpriteView();
  const movementSystem = new MovementSystem(stageGeometry.width, stageGeometry.height);
  const windowAwarenessSystem = new WindowAwarenessSystem(window.electronAPI, {
    enabled: CONFIG.WINDOW_AWARENESS_ENABLED !== false,
    ttlMs: CONFIG.WINDOW_AWARENESS_PLATFORM_TTL_MS,
  });
  weatherAwarenessSystem = new WeatherAwarenessSystem(CONFIG);
  if (latestWeatherPayload) {
    weatherAwarenessSystem.setWeatherPayload(latestWeatherPayload);
  }
  const nurtureSystemA = new NurtureSystem();
  const nurtureSystemB = new NurtureSystem();
  const interactionSystem = new InteractionSystem({ getVisualScaleForPet, getDialogues });
  const timeSystem = new TimeSystem({ electronAPI: window.electronAPI });
  const skinManager = new SkinManager();
  let isUserPaused = false;
  let isVisible = true;
  let isPaused = false;
  let rafId = null;
  let isLoopStarted = false;
  let lastTime = performance.now();

  function scheduleGameLoop() {
    if (isLoopStarted && rafId === null && isVisible) {
      rafId = requestAnimationFrame(gameLoop);
    }
  }

  const updateEffectivePause = () => {
    isPaused = !isVisible || isUserPaused;
  };

  window.__DEBUG_VISIBILITY = {
    visible: true,
    reason: 'visible',
    sources: { manual: false, meeting: false, pomodoro: false },
  };

  const setDebugVisibility = (visible, state = null) => {
    window.__DEBUG_VISIBILITY = state || {
      visible: Boolean(visible),
      reason: visible ? 'visible' : 'unknown',
      sources: { manual: false, meeting: false, pomodoro: false },
    };
  };

  window.electronAPI.getPetVisibilityState()
    .then((state) => {
      if (latestPetVisibilityEvent) return;
      setDebugVisibility(state?.visible, state);
      if (state && typeof state.isPaused === 'boolean') {
        isUserPaused = state.isPaused;
      }
      if (state && typeof state.visible === 'boolean') {
        const nextVisible = Boolean(state.visible);
        if (isVisible !== nextVisible) {
          isVisible = nextVisible;
          stage.style.display = isVisible ? '' : 'none';
          if (!isVisible) {
            if (rafId !== null) {
              cancelAnimationFrame(rafId);
              rafId = null;
            }
          } else {
            lastTime = performance.now();
            if (yueqi && shenjiu) {
              renderer.update(yueqi);
              renderer.update(shenjiu);
              spriteView.update(yueqi, 0);
              spriteView.update(shenjiu, 0);
            }
            scheduleGameLoop();
          }
        } else {
          isVisible = nextVisible;
          stage.style.display = isVisible ? '' : 'none';
        }
      }
      updateEffectivePause();
    })
    .catch(() => {});

  // 系统就绪后接管 screen-info 更新，并回放启动期间已到达的最新值
  applyScreenInfo = (info) => stageGeometry.applyScreenInfo(info);
  if (latestScreenInfo) applyScreenInfo(latestScreenInfo);
  windowAwarenessSystem.start();

  // macOS: 窗口迁移到新显示器后，调整所有宠物坐标
  window.electronAPI.onWindowMigrated?.((data) => {
    const { offset } = data;
    if (screensaverSystem?.isActive?.()) {
      screensaverSystem.cancel('window-migrated');
    }
    // 迁移后提醒的居中布局已失效，与重置位置一样直接收起。
    if (breakReminderPresenter?.isActive()) {
      breakReminderPresenter.dismiss();
    }
    clearInteractionOverlay();
    interactionSystem.interrupt();
    dialogBubble?.removeForPets?.(pets);
    pets.forEach((pet) => {
      pet.x += offset.x;
      pet.y += offset.y;
      pet.targetX += offset.x;
      pet.targetY += offset.y;
      pet.stateTimer = 0;
      pet.setState('idle');
      pet.idleTimer = 1000 + Math.random() * 2000;
    });
    // keepPetReachable 会在后续的 screen-info 事件中触发
  });

  let _lastActivePlatform = null;
  let _lastTaskbarPlatforms = null;
  let _cachedSurfacePlatforms = [];

  const getSurfacePlatforms = (now) => {
    if (!windowAwarenessSystem.isSurfaceAwarenessEnabled()) return [];
    const activePlatform = windowAwarenessSystem.getCurrentPlatform(now);
    const taskbarPlatforms = stageGeometry.screenInfo.taskbarPlatforms;
    if (activePlatform === _lastActivePlatform && taskbarPlatforms === _lastTaskbarPlatforms) {
      return _cachedSurfacePlatforms;
    }
    _lastActivePlatform = activePlatform;
    _lastTaskbarPlatforms = taskbarPlatforms;
    _cachedSurfacePlatforms = activePlatform
      ? [activePlatform, ...taskbarPlatforms]
      : taskbarPlatforms;
    return _cachedSurfacePlatforms;
  };

  // === 创建宠物 ===
  yueqi = new Pet(CONFIG.PET_A);
  shenjiu = new Pet(CONFIG.PET_B);
  pets = [yueqi, shenjiu];

  // 初始化时将它们分开一定距离
  yueqi.x = stageGeometry.width * 0.3;
  yueqi.y = stageGeometry.height * 0.5;
  shenjiu.x = stageGeometry.width * 0.7;
  shenjiu.y = stageGeometry.height * 0.5;

  // 设置初始的发呆计时器
  yueqi.idleTimer = movementSystem.randomIdleDuration();
  shenjiu.idleTimer = movementSystem.randomIdleDuration();

  // === 初始化 UI ===
  const statusBar = new StatusBar({ electronAPI: window.electronAPI });
  const dialogBubble = new DialogBubble({ getDialogues });
  const contextMenu = new ContextMenu({
    getNurtureSystem: (pet) => (pet?.id === 'yueqi' ? nurtureSystemA : nurtureSystemB),
    showBubble: (pet, text) => dialogBubble.show(pet, text),
    spawnEffect: (pet, _emoji, tone) => renderer.spawnQiAura(pet, tone),
    onStatusClick: () => statusBar.toggle(yueqi, shenjiu),
    getVisualScaleForPoint,
    getMenuBoundsForPet,
    t: translateUi,
    electronAPI: window.electronAPI,
  });
  const weatherParticleLayer = new WeatherParticleLayer(document.body, CONFIG);

  const skinTargets = {
    petA: yueqi,
    petB: shenjiu,
    spriteView,
    renderer,
  };

  const offlineReturnSystem = new OfflineReturnSystem({
    getPets: () => pets,
    nurtureSystemA,
    nurtureSystemB,
    timeSystem,
    skinManager,
    dialogBubble,
    getI18nUi,
    CONFIG,
    isScreensaverActive: () => screensaverSystem.isActive(),
  });

  // 清除当前互动覆盖层：皮肤切换与久坐提醒触发前都需要先清掉正在显示的覆盖层。
  // 定义为具名函数声明（整体提升），供下方多处按引用共享。
  function clearInteractionOverlay() {
    if (interactionOverlayActive) {
      interactionOverlayActive = false;
      renderer.hideOverlay(yueqi, shenjiu);
    }
  }

  const skinSwitchController = new SkinSwitchController({
    skinManager,
    skinTargets,
    electronAPI: window.electronAPI,
    saveCurrentState: () => offlineReturnSystem.saveCurrentState(),
    clearInteractionOverlay,
  });

  // === 环境闲聊 / 深夜梦话 / 久坐提醒展示 ===
  // 延迟出现的环境气泡（如 2.5s 后的联动梦话）在显示前再确认一次舞台仍可展示。
  function canShowAmbientBubble() {
    return isVisible && !isPaused && !screensaverSystem?.isActive?.() && !breakReminderPresenter?.isActive?.();
  }
  const ambientDialogueSystem = new AmbientDialogueSystem({
    getPets: () => pets,
    dialogBubble,
    t: translateUi,
    getDialogues,
    canShowAmbientBubble,
  });

  breakReminderPresenter = new BreakReminderPresenter({
    getPets: () => pets,
    dialogBubble,
    renderer,
    spriteView,
    stageGeometry,
    getIsPaused: () => isPaused,
    clearInteractionOverlay,
    interactionSystem,
    electronAPI: window.electronAPI,
    CONFIG,
    getDialogues,
  });

  const screensaverParticleLayer = new ScreensaverParticleLayer(document.body);
  screensaverSystem = new ScreensaverSystem({
    electronAPI: window.electronAPI,
    stageGeometry,
    renderer,
    spriteView,
    getPets: () => pets,
    interactionSystem,
    dialogBubble,
    clearInteractionOverlay,
    skinManager,
    particleLayer: screensaverParticleLayer,
    getDialogues,
    // 屏保结束的事件钩子：屏保结束时事件驱动 flush 回归气泡，不依赖游戏循环。
    onScreensaverEnd: () => offlineReturnSystem.flushPendingReturnBubble(),
  });
  screensaverSystem.init();

  // === 创建 DOM 元素 ===
  renderer.createPetElement(yueqi);
  renderer.createPetElement(shenjiu);
  await Promise.all([spriteView.attach(yueqi), spriteView.attach(shenjiu)]);

  // === 右键菜单处理 ===
  [yueqi, shenjiu].forEach(pet => {
    pet.element.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      e.stopPropagation();
      contextMenu.show(pet, e.clientX, e.clientY);
    });

    // 左键点击 = 随机对话 / 久坐提醒点击消失
    pet.element.addEventListener('click', (e) => {
      e.stopPropagation();
      if (screensaverSystem?.isActive?.()) return;
      if (breakReminderPresenter.isActive()) {
        breakReminderPresenter.dismiss();
        return;
      }
      // 轻点不会打断打坐、休息或进食（ADR-004），但仍回一句话；双人互动和被摸头时已有各自的气泡。
      const hasOwnBubble = pet.state === 'interacting' || pet.state === 'patted';
      if (!hasOwnBubble && !dialogBubble.activeBubbles.has(pet.id)) {
        if (pet.timePhase === 'night') {
          ambientDialogueSystem.showNightDream(pet);
        } else {
          dialogBubble.showIdleChatter(pet);
        }
      }
    });
  });

  // === IPC 监听器 (监听来自主进程的消息) ===
  window.electronAPI.onToggleStatusPanel(() => {
    statusBar.toggle(yueqi, shenjiu);
  });

  window.electronAPI.onTogglePause((paused) => {
    isUserPaused = Boolean(paused);
    updateEffectivePause();
  });

  window.electronAPI.onResetPositions(() => {
    if (screensaverSystem?.isActive?.()) {
      screensaverSystem.cancel('reset');
    }
    if (breakReminderPresenter.isActive()) {
      breakReminderPresenter.dismiss();
    }
    clearInteractionOverlay();
    interactionSystem.interrupt();
    dialogBubble.removeForPets(pets);
    const yueqiPosition = stageGeometry.getResetPosition(0.3);
    const shenjiuPosition = stageGeometry.getResetPosition(0.7);
    yueqi.x = yueqiPosition.x;
    yueqi.y = yueqiPosition.y;
    shenjiu.x = shenjiuPosition.x;
    shenjiu.y = shenjiuPosition.y;
    yueqi.targetX = yueqi.x;
    yueqi.targetY = yueqi.y;
    shenjiu.targetX = shenjiu.x;
    shenjiu.targetY = shenjiu.y;
    pets.forEach(keepPetReachable);
    yueqi.stateTimer = 0;
    shenjiu.stateTimer = 0;
    yueqi.setState('idle');
    shenjiu.setState('idle');
    yueqi.idleTimer = 2000;
    shenjiu.idleTimer = 2000;
  });

  // 隐藏/显示桌宠（来自系统托盘菜单）
  applyPetVisibilityEvent = (visible, state) => {
    setDebugVisibility(visible, state);
    const petStage = document.getElementById('pet-stage');
    petStage.style.display = visible ? '' : 'none';
    isVisible = Boolean(visible);
    if (state && typeof state.isPaused === 'boolean') {
      isUserPaused = state.isPaused;
    }
    updateEffectivePause();
    if (!visible) {
      weatherParticleLayer.clear();
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
    } else {
      lastTime = performance.now();
      if (yueqi && shenjiu) {
        renderer.update(yueqi);
        renderer.update(shenjiu);
        spriteView.update(yueqi, 0);
        spriteView.update(shenjiu, 0);
      }
      scheduleGameLoop();
    }
  };
  if (latestPetVisibilityEvent) {
    applyPetVisibilityEvent(latestPetVisibilityEvent.visible, latestPetVisibilityEvent.state);
  }

  window.electronAPI.onSwitchSkin((skinId, options) => {
    skinSwitchController.applySkinById(skinId, options);
  });

  const applyPetScale = (scale) => {
    if (Number.isFinite(scale) && scale > 0) {
      pets.forEach((pet) => pet.applyScale(scale, getVisualScaleForPet(pet)));
      pets.forEach(keepPetReachable);
      if (interactionOverlayActive) renderer.updateOverlay(yueqi, shenjiu);
      if (typeof weatherParticleLayer !== 'undefined' && weatherParticleLayer?.layer) {
        const normalizedPets = weatherParticleLayer.normalizePets(pets);
        const scaleRatio = typeof getWeatherEffectScale === 'function'
          ? getWeatherEffectScale()
          : weatherParticleLayer.scaleRatio;
        weatherParticleLayer.positionGroups(normalizedPets, scaleRatio, {
          interactionOverlayActive,
          isInteracting: typeof interactionSystem !== 'undefined' && Boolean(interactionSystem?.isInteracting),
        });
      }
    }
  };

  window.electronAPI.onPetScaleChanged?.((scale) => {
    applyPetScale(scale);
  });

  // === 久坐提醒处理 ===
  // 实际展示/消失逻辑已下沉到 BreakReminderPresenter（见上方实例化），此处只保留 IPC 订阅。
  window.electronAPI.onBreakReminder((payload) => breakReminderPresenter.handleTriggered(payload));


  // === 离线回归结算 / 系统睡眠唤醒 / 存档持久化 ===
  // 实际逻辑已下沉到 OfflineReturnSystem（见上方实例化），此处保留 IPC 订阅委托。
  window.electronAPI.onSystemSuspend?.(() => offlineReturnSystem.handleSystemSuspend());
  window.electronAPI.onSystemResume?.((data) => {
    lastTime = performance.now();
    offlineReturnSystem.handleSystemResume(data);
  });

  // === 加载保存的状态 ===
  if (typeof window.electronAPI?.getPetScale === 'function') {
    try {
      const initialScale = await window.electronAPI.getPetScale();
      applyPetScale(initialScale);
    } catch (err) {
      console.error('Failed to load initial pet scale:', err);
    }
  }

  await skinSwitchController.refreshAvailableSkins();
  const savedState = await timeSystem.load();
  offlineReturnSystem.applyLoadedState(savedState);
  if (savedState) {
    pets.forEach(keepPetReachable);
  }
  await skinSwitchController.applySkinById(savedState?.skinId || 'default', { persist: false });

  let migrationCooldown = 0; // macOS: 跨屏迁移冷却时间
  let renderedBodyWeather = null;
  let renderedBodyTimePhase = null;

  const syncBodyWeatherDataset = (weatherKind, timePhase) => {
    if (renderedBodyWeather !== weatherKind) {
      document.body.dataset.weather = weatherKind;
      renderedBodyWeather = weatherKind;
    }
    if (renderedBodyTimePhase !== timePhase) {
      document.body.dataset.timePhase = timePhase;
      renderedBodyTimePhase = timePhase;
    }
  };

  // === 游戏主循环 ===
  lastTime = performance.now();
  let statusUpdateTimer = 0;

  function gameLoop(currentTime) {
    rafId = null;
    if (!isVisible) {
      return;
    }

    let deltaMs = currentTime - lastTime;
    lastTime = currentTime;

    // 无条件钳制：防止系统睡眠唤醒后 spriteView/statusUpdateTimer 消费到超大 deltaMs
    if (deltaMs > 60000) {
      if (!isPaused && !breakReminderPresenter.isActive()) {
        offlineReturnSystem.handleOfflineReturn(deltaMs);
      }
      deltaMs = 16;
    } else if (deltaMs <= 0 || Number.isNaN(deltaMs)) {
      deltaMs = 16;
    }
    const motionDeltaMs = Math.min(deltaMs, 100);

    try {
      const isScreensaverActive = screensaverSystem.isActive();

      if (!isPaused && !breakReminderPresenter.isActive()) {

        // Shared updates: Nurture stat decay
        nurtureSystemA.update(yueqi, deltaMs);
        nurtureSystemB.update(shenjiu, deltaMs);

        // Shared updates: Time & Auto-save
        if (timeSystem.update(deltaMs)) {
          offlineReturnSystem.saveCurrentState().catch((error) => {
            console.error('Auto save failed:', error);
          });
        }

        if (isScreensaverActive) {
          // === SCREENSAVER MODE GATE ===
          weatherParticleLayer.clear();
          screensaverSystem.update(motionDeltaMs);
        } else {
          // === NORMAL MODE GATE ===
          weatherAwarenessSystem.updateLocalTimePhase(Date.now());
          const weatherState = weatherAwarenessSystem.getCurrentState();
          yueqi.timePhase = weatherState.timePhase;
          shenjiu.timePhase = weatherState.timePhase;
          yueqi.weatherKind = weatherState.weatherKind;
          shenjiu.weatherKind = weatherState.weatherKind;

          syncBodyWeatherDataset(weatherState.weatherKind, weatherState.timePhase);

          movementSystem.setSurfacePlatforms(getSurfacePlatforms(Date.now()));
          movementSystem.update(yueqi, motionDeltaMs);
          movementSystem.update(shenjiu, motionDeltaMs);

          if (migrationCooldown > 0) migrationCooldown -= deltaMs;
          if (window.electronAPI.requestWindowMigration && stageGeometry.screenInfo.adjacentDisplays && migrationCooldown <= 0) {
            for (const pet of pets) {
              const migrationDirection = MovementSystem.getEdgeMigrationDirection(
                pet,
                stageGeometry.width,
                stageGeometry.height,
                stageGeometry.screenInfo.adjacentDisplays,
              );
              if (migrationDirection) {
                window.electronAPI.requestWindowMigration(migrationDirection);
                migrationCooldown = 2000;
                break;
              }
            }
          }

          const interaction = interactionSystem.update(yueqi, shenjiu, deltaMs);
          if (interaction) {
            movementSystem.clampPetToWalkAreas(yueqi);
            movementSystem.clampPetToWalkAreas(shenjiu);
            movementSystem.separatePetsWithinWalkAreas(
              yueqi,
              shenjiu,
              InteractionSystem.getMinimumInteractionXDistance(yueqi, shenjiu, getVisualScaleForPet),
            );
            if (yueqi.x < shenjiu.x) {
              yueqi.direction = 'right';
              shenjiu.direction = 'left';
            } else {
              yueqi.direction = 'left';
              shenjiu.direction = 'right';
            }

            const overlayKey = interaction.overlayKey || interaction.key;
            const isOverlay = ['kiss', 'hug', 'cultivate', 'shareFood', 'throwup'].includes(overlayKey);
            dialogBubble.removeForPets([yueqi, shenjiu]);

            if (isOverlay) {
              interactionOverlayActive = true;
              const overlayPos = renderer.showOverlay(yueqi, shenjiu, overlayKey);
              renderer.spawnOverlayQiAura(overlayPos, overlayKey, getVisualScaleForPoint);

              const pool = getDialogues()?.[interaction.key];
              const shenjuText = interaction.dialogue?.shenjiu || (pool?.shenjiu?.length
                ? pool.shenjiu[Math.floor(Math.random() * pool.shenjiu.length)]
                : null);
              const yueqiText = interaction.dialogue?.yueqi || (pool?.yueqi?.length
                ? pool.yueqi[Math.floor(Math.random() * pool.yueqi.length)]
                : null);
              renderer.showOverlayBubbles(shenjuText, yueqiText, overlayPos, CONFIG.INTERACTION_DURATION - 500);
            } else {
              dialogBubble.showInteraction(yueqi, shenjiu, interaction.key);
              renderer.spawnQiAura(yueqi, interaction.key);
              renderer.spawnQiAura(shenjiu, interaction.key);
            }
          }

          if (interactionOverlayActive && !interactionSystem.isInteracting) {
            interactionOverlayActive = false;
            renderer.hideOverlay(yueqi, shenjiu);
          }

          weatherParticleLayer.sync(weatherState, {
            visible: true,
            scaleRatio: getWeatherEffectScale(),
            pets,
            interactionOverlayActive,
            isInteracting: interactionSystem.isInteracting,
          });

          pets.forEach((pet) => {
            if (pet.state === 'idle' && pet.queuedAction) {
              const action = pet.queuedAction;
              pet.queuedAction = null;
              contextMenu.handleAction(action, pet);
            }
          });

          ambientDialogueSystem.update(deltaMs);
        }
      } else {
        weatherParticleLayer.clear();
      }

      // 更新渲染 (始终执行，即使暂停也一样，以保持视觉正确)
      renderer.update(yueqi);
      renderer.update(shenjiu);
      spriteView.update(yueqi, motionDeltaMs);
      spriteView.update(shenjiu, motionDeltaMs);

      // 每秒更新一次状态面板
      statusUpdateTimer += deltaMs;
      if (statusUpdateTimer > 1000) {
        statusUpdateTimer = 0;
        statusBar.update(yueqi, shenjiu);
      }
    } catch (err) {
      console.error('游戏循环发生错误:', err);
    }

    scheduleGameLoop();
  }

  // 启动循环
  isLoopStarted = true;
  scheduleGameLoop();

  // 关闭时保存
  window.electronAPI.onSaveBeforeQuit(() => offlineReturnSystem.saveCurrentState());

  // 暴露给 window 以供 debug.js 使用
  window.__DEBUG_PETS = { yueqi, shenjiu };
  window.__DEBUG_SCREENSAVER = screensaverSystem;
  window.__DEBUG_SCREEN = () => ({
    ...stageGeometry.screenInfo,
    innerWidth: window.innerWidth,
    innerHeight: window.innerHeight,
    devicePixelRatio: window.devicePixelRatio,
    movementWalkAreas: movementSystem.getWalkAreas(),
    windowAwareness: windowAwarenessSystem.getDebugInfo(),
  });
  window.__DEBUG_DIALOG = dialogBubble;
  window.__DEBUG_RENDERER = renderer;
  window.__DEBUG_SPRITE_VIEW = spriteView;
  window.__DEBUG_SKIN_MANAGER = skinManager;
  window.__DEBUG_MOVEMENT = movementSystem;
  window.__DEBUG_WINDOW_AWARENESS = windowAwarenessSystem;
  window.__DEBUG_WEATHER = {
    set(payload = {}) {
      const now = Date.now();
      weatherAwarenessSystem.setWeatherPayload({
        active: true,
        source: 'debug-console',
        stale: false,
        sampledAt: now,
        expiresAt: now + 10 * 60 * 1000,
        ...payload,
      });
      const state = weatherAwarenessSystem.getCurrentState();
      syncBodyWeatherDataset(state.weatherKind, state.timePhase);
      yueqi.timePhase = state.timePhase;
      shenjiu.timePhase = state.timePhase;
      yueqi.weatherKind = state.weatherKind;
      shenjiu.weatherKind = state.weatherKind;
      weatherParticleLayer.sync(state, {
        visible: !isPaused && !screensaverSystem.isActive() && !breakReminderPresenter.isActive(),
        scaleRatio: getWeatherEffectScale(),
        pets,
        interactionOverlayActive,
        isInteracting: interactionSystem.isInteracting,
      });
      return state;
    },
    force(weatherKind = 'unknown', options = {}) {
      return this.set({
        weatherKind,
        intensity: options.intensity || (weatherKind === 'unknown' ? 'none' : 'normal'),
        windIntensity: options.windIntensity,
        windSpeed: options.windSpeed,
        windGusts: options.windGusts,
        timePhase: options.timePhase || 'day',
        isDay: options.isDay !== false,
      });
    },
    clear() {
      weatherAwarenessSystem.setWeatherPayload({ active: false });
      const state = weatherAwarenessSystem.getCurrentState();
      syncBodyWeatherDataset(state.weatherKind, state.timePhase);
      yueqi.weatherKind = state.weatherKind;
      shenjiu.weatherKind = state.weatherKind;
      weatherParticleLayer.clear();
      return state;
    },
    getState() {
      return weatherAwarenessSystem.getCurrentState();
    },
  };
  window.__DEBUG_BREAK_REMINDER = {
    isActive: () => breakReminderPresenter.isActive(),
    trigger: () => {
      breakReminderPresenter.handleTriggered({ triggeredAt: Date.now(), intervalMinutes: 60 });
    },
  };

  console.log('🐍🪽 好兆头 (克劳利 & 亚茨拉斐尔) 桌面宠物已启动！');
})();
