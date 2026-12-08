/**
 * ContextMenu — 用于宠物互动的自定义右键菜单。
 * 支持通过 deps 注入 t()、electronAPI、养成系统与 UI 展示回调（兼容旧位置参数构造）。
 */
const CONTEXT_MENU_DEPS_KEYS = [
  'nurtureSystem',
  'getNurtureSystem',
  'showBubble',
  'spawnEffect',
  'onStatusClick',
  'getMenuBoundsForPet',
  'getVisualScaleForPoint',
  't',
  'electronAPI',
];
const LEGACY_NURTURE_METHODS = ['feed', 'meditate', 'headPat', 'rest'];

class ContextMenu {
  constructor(nurtureSystemOrDeps = null, getVisualScaleForPoint = null, getMenuBoundsForPet = null) {
    const isDepsObject = arguments.length === 1
      && nurtureSystemOrDeps !== null
      && typeof nurtureSystemOrDeps === 'object'
      && !Array.isArray(nurtureSystemOrDeps)
      && !LEGACY_NURTURE_METHODS.some((k) => k in nurtureSystemOrDeps)
      && CONTEXT_MENU_DEPS_KEYS.some((k) => k in nurtureSystemOrDeps);

    const deps = isDepsObject
      ? nurtureSystemOrDeps
      : {
          nurtureSystem: nurtureSystemOrDeps,
          getVisualScaleForPoint,
          getMenuBoundsForPet,
        };

    this.nurtureSystem = deps.nurtureSystem ?? null;
    this.getNurtureSystem = typeof deps.getNurtureSystem === 'function' ? deps.getNurtureSystem : null;
    this.showBubble = typeof deps.showBubble === 'function' ? deps.showBubble : null;
    this.spawnEffect = typeof deps.spawnEffect === 'function' ? deps.spawnEffect : null;
    this.getVisualScaleForPoint = typeof deps.getVisualScaleForPoint === 'function' ? deps.getVisualScaleForPoint : null;
    this.getMenuBoundsForPet = typeof deps.getMenuBoundsForPet === 'function' ? deps.getMenuBoundsForPet : null;
    this.menuEl = document.getElementById('context-menu');
    this.headerEl = document.getElementById('menu-header');
    this.currentPet = null;
    this.onStatusClick = typeof deps.onStatusClick === 'function' ? deps.onStatusClick : null; // 状态按钮点击回调
    this.t = typeof deps.t === 'function' ? deps.t : null;
    this.electronAPI = deps.electronAPI ?? null;

    this.setupEvents();

    // 当鼠标悬停在菜单上时，保持禁用点击穿透
    this.menuEl.addEventListener('mouseenter', () => {
      if (this.isOpen()) {
        this._getElectronAPI()?.setIgnoreMouseEvents?.(false, { leaseMs: 10000 });
      }
    });
    this.menuEl.addEventListener('mousemove', () => {
      if (this.isOpen()) {
        this._getElectronAPI()?.setIgnoreMouseEvents?.(false, { leaseMs: 10000 });
      }
    });
  }

  _getElectronAPI() {
    return this.electronAPI ?? (typeof window !== 'undefined' ? window.electronAPI : null);
  }

  _getTranslator() {
    if (typeof this.t === 'function') return this.t;
    return typeof window !== 'undefined' && typeof window.t === 'function' ? window.t : null;
  }

  _resolveNurtureSystem(pet) {
    if (typeof this.getNurtureSystem === 'function') {
      return this.getNurtureSystem(pet);
    }
    return this.nurtureSystem;
  }

  static clampPosition(value, itemSize, boundsStart, boundsSize, margin) {
    const min = boundsStart + margin;
    const max = Math.max(min, boundsStart + boundsSize - itemSize - margin);
    return Math.min(Math.max(value, min), max);
  }

  static normalizeBounds(bounds, viewportWidth, viewportHeight) {
    const fallback = { x: 0, y: 0, width: viewportWidth, height: viewportHeight };
    if (!bounds) return fallback;

    const x = Number(bounds.x);
    const y = Number(bounds.y);
    const width = Number(bounds.width);
    const height = Number(bounds.height);

    if (![x, y, width, height].every(Number.isFinite) || width <= 0 || height <= 0) {
      return fallback;
    }

    return { x, y, width, height };
  }

  static resolvePosition({
    pet,
    clickX,
    clickY,
    menuWidth,
    menuHeight,
    viewportWidth,
    viewportHeight,
    bounds = null,
    visualScale = 1,
    margin = 10,
    gap = 4,
  }) {
    const scale = Number.isFinite(visualScale) && visualScale > 0 ? visualScale : 1;
    const menuBounds = ContextMenu.normalizeBounds(bounds, viewportWidth, viewportHeight);
    const petX = Number.isFinite(pet?.x) ? pet.x : clickX;
    const petY = Number.isFinite(pet?.y) ? pet.y : clickY;
    const petSize = Number.isFinite(pet?.size) ? pet.size * scale : 0;
    const opensAbove = clickY + menuHeight + margin > menuBounds.y + menuBounds.height;

    let posX = clickX;
    let posY = clickY;

    if (opensAbove) {
      posX = petX + petSize + gap;
      posY = petY - menuHeight - gap;
    }

    return {
      x: ContextMenu.clampPosition(posX, menuWidth, menuBounds.x, menuBounds.width, margin),
      y: ContextMenu.clampPosition(posY, menuHeight, menuBounds.y, menuBounds.height, margin),
      opensAbove,
    };
  }

  isOpen() {
    if (!this.menuEl) return false;
    return !this.menuEl.classList.contains('hidden');
  }

  measureMenuSize(visualScale) {
    const scale = Number.isFinite(visualScale) && visualScale > 0 ? visualScale : 1;
    const fallbackWidth = 170 * scale;
    const fallbackHeight = 220 * scale;
    if (
      Number.isFinite(this.menuEl?.offsetWidth)
      && this.menuEl.offsetWidth > 0
      && Number.isFinite(this.menuEl?.offsetHeight)
      && this.menuEl.offsetHeight > 0
    ) {
      return {
        width: this.menuEl.offsetWidth * scale,
        height: this.menuEl.offsetHeight * scale,
      };
    }
    if (!this.menuEl || typeof this.menuEl.getBoundingClientRect !== 'function') {
      return { width: fallbackWidth, height: fallbackHeight };
    }
    const rect = this.menuEl.getBoundingClientRect();
    return {
      width: rect && rect.width > 0 ? rect.width : fallbackWidth,
      height: rect && rect.height > 0 ? rect.height : fallbackHeight,
    };
  }

  setupEvents() {
    const isItemDisabled = (item) => {
      if (!item) return false;
      const ariaDisabled = typeof item.getAttribute === 'function' ? item.getAttribute('aria-disabled') : null;
      return ariaDisabled === 'true' || Boolean(item.classList?.contains?.('disabled'));
    };

    const triggerAction = (item, e) => {
      if (isItemDisabled(item)) {
        if (typeof e?.preventDefault === 'function') e.preventDefault();
        if (typeof e?.stopPropagation === 'function') e.stopPropagation();
        return;
      }
      const action = item.dataset?.action;
      if (action) {
        this.handleAction(action);
        this.hide();
      }
    };

    // 点击菜单项（使用 pointerdown 提升数位笔和触摸的响应速度，避免微小抖动丢失事件）
    this.menuEl.querySelectorAll('.menu-item').forEach(item => {
      item.addEventListener('pointerdown', (e) => {
        const currentItem = e.currentTarget || item;
        if (isItemDisabled(currentItem)) {
          if (typeof e.preventDefault === 'function') e.preventDefault();
          if (typeof e.stopPropagation === 'function') e.stopPropagation();
          return;
        }
        if (e.button === 0 || e.pointerType === 'pen' || e.pointerType === 'touch') {
          triggerAction(currentItem, e);
        }
      });

      // 原生 <button> 元素支持键盘 Enter/Space 或辅助技术触发 click
      item.addEventListener('click', (e) => {
        const currentItem = e.currentTarget || item;
        if (isItemDisabled(currentItem)) {
          if (typeof e.preventDefault === 'function') e.preventDefault();
          if (typeof e.stopPropagation === 'function') e.stopPropagation();
          return;
        }
        if (this.currentPet) {
          triggerAction(currentItem, e);
        }
      });
    });

    // 点击其他地方时关闭菜单（支持 pointerdown 与 mousedown）
    const handleOutsideDismiss = (e) => {
      if (this.isOpen() && !this.menuEl.contains(e.target)) {
        this.hide();
      }
    };
    document.addEventListener('pointerdown', handleOutsideDismiss);
    document.addEventListener('mousedown', handleOutsideDismiss);

    // 键盘 Escape 键关闭菜单
    if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
      window.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && this.isOpen()) {
          if (typeof e.preventDefault === 'function') e.preventDefault();
          this.hide();
        }
      });
    }
  }

  /**
   * 在指定位置显示特定宠物的右键菜单。
   */
  show(pet, x, y) {
    document.body?.classList?.add('weather-interaction-muted');
    if (this.currentPet?.id) {
      this.menuEl.classList.remove(`context-menu--${this.currentPet.id}`);
    }
    this.currentPet = pet;
    this.menuEl.dataset.petId = pet.id;
    this.menuEl.classList.remove('context-menu--yueqi', 'context-menu--shenjiu');
    this.menuEl.classList.add(`context-menu--${pet.id}`);

    const translate = this._getTranslator();
    const nameKey = 'name' + pet.id.charAt(0).toUpperCase() + pet.id.slice(1);
    const nicknameKey = 'nickname' + pet.id.charAt(0).toUpperCase() + pet.id.slice(1);
    const name = translate && translate(nameKey) !== nameKey ? translate(nameKey) : pet.name;
    const nickname = translate && translate(nicknameKey) !== nicknameKey ? translate(nicknameKey) : pet.nickname;
    const displayName = name && nickname ? `${name}（${nickname}）` : nickname || name || '';

    this.headerEl.textContent = '';

    if (pet.image) {
      const icon = document.createElement('img');
      icon.className = 'status-pet-icon';
      icon.alt = '';
      icon.src = pet.image;
      this.headerEl.appendChild(icon);
    } else {
      const icon = document.createElement('span');
      icon.textContent = pet.emoji || '';
      this.headerEl.appendChild(icon);
    }

    const textSpan = document.createElement('span');
    textSpan.className = 'menu-header-text';
    textSpan.textContent = ` ${displayName}`;
    this.headerEl.appendChild(textSpan);

    const calligraphyEl = document.createElement('span');
    calligraphyEl.className = 'menu-header-calligraphy';
    if (typeof calligraphyEl.setAttribute === 'function') {
      calligraphyEl.setAttribute('aria-hidden', 'true');
    }
    this.headerEl.appendChild(calligraphyEl);

    // 动态更新抚摸/关怀动作的菜单文本（语言敏感）
    const petActionEl = this.menuEl.querySelector('.menu-item[data-action="pet"]');
    if (petActionEl) {
      const key = pet.id === 'shenjiu' ? 'petShenjiu' : 'petYueqi';
      petActionEl.textContent = translate ? translate(key) : (pet.id === 'shenjiu' ? '🤚 七哥关怀' : '🤚 小九撒娇');
    }

    // 刷新其他带 data-i18n 属性的菜单项
    this.menuEl.querySelectorAll('[data-i18n]').forEach(el => {
      if (translate) el.textContent = translate(el.dataset.i18n);
    });

    // 更新禁用状态与 ARIA 状态
    this.menuEl.querySelectorAll('.menu-item').forEach(item => {
      item.classList.remove('disabled');
      if (typeof item.removeAttribute === 'function') {
        item.removeAttribute('aria-disabled');
      }
    });

    if (pet.isBusy()) {
      // 宠物忙碌时禁用除了查看状态外的所有动作
      this.menuEl.querySelectorAll('.menu-item[data-action]').forEach(item => {
        if (item.dataset.action !== 'status') {
          item.classList.add('disabled');
          if (typeof item.setAttribute === 'function') {
            item.setAttribute('aria-disabled', 'true');
          }
        }
      });
    }

    // 调整菜单位置 (确保它不会超出屏幕边界)
    const visualScale = this.getVisualScaleForPoint ? this.getVisualScaleForPoint(x, y) : 1;
    this.menuEl.style.setProperty('--display-scale', visualScale);

    // 显式调用 showPopover() 并同步移除 hidden 类
    try {
      this.menuEl.showPopover?.();
    } catch (_) {}
    this.menuEl.classList.remove('hidden');

    const { width: menuWidth, height: menuHeight } = this.measureMenuSize(visualScale);
    const position = ContextMenu.resolvePosition({
      pet,
      clickX: x,
      clickY: y,
      menuWidth,
      menuHeight,
      viewportWidth: window.innerWidth,
      viewportHeight: window.innerHeight,
      bounds: this.getMenuBoundsForPet ? this.getMenuBoundsForPet(pet) : null,
      visualScale,
    });
    const posX = position.x;
    const posY = position.y;

    this.menuEl.style.transformOrigin = 'top left';
    this.menuEl.style.left = `${posX}px`;
    this.menuEl.style.top = `${posY}px`;

    // 确保窗口进入交互模式（保持租期）
    this._getElectronAPI()?.setIgnoreMouseEvents?.(false, { leaseMs: 10000 });
  }

  hide() {
    try {
      this.menuEl.hidePopover?.();
    } catch (_) {}
    this.menuEl.classList.add('hidden');
    if (this.currentPet?.id) {
      this.menuEl.classList.remove(`context-menu--${this.currentPet.id}`);
    }
    this.menuEl.classList.remove('context-menu--yueqi', 'context-menu--shenjiu');
    delete this.menuEl.dataset.petId;
    this.currentPet = null;

    // ESC 等方式关闭菜单时指针可能仍停在宠物上，此时不会再触发宠物的 mouseenter；
    // 若直接恢复穿透，下一次点击会落到宠物下方的应用。保持可交互（不带 leaseMs，
    // 同时取消菜单的 10 秒租约），交给宠物的 mouseleave 恢复穿透。
    if (document.querySelector?.('.pet:hover')) {
      this._getElectronAPI()?.setIgnoreMouseEvents?.(false);
      return;
    }
    document.body?.classList?.remove('weather-interaction-muted');
    this._getElectronAPI()?.setIgnoreMouseEvents?.(true, { forward: true });
  }

  handleAction(action, targetPet = null) {
    const pet = targetPet || this.currentPet;
    if (!pet) return;

    // 如果目标宠物正在进行自发互动，则将动作暂存进队列，避免被直接丢弃
    if (pet.state === 'interacting') {
      pet.queuedAction = action;
      return;
    }

    const translate = this._getTranslator();
    const t = (key, fallback) => (translate ? translate(key) : fallback);
    const nurtureSystem = this._resolveNurtureSystem(pet);

    switch (action) {
      case 'feed':
        if (nurtureSystem?.feed?.(pet)) {
          const feedBubble = pet.id === 'yueqi'
            ? t('bubbleFeedYueqi', '（享用中…）')
            : t('bubbleFeedShenjiu', '…还行吧。');
          this.showBubble?.(pet, feedBubble);
          this.spawnEffect?.(pet, '🍎', 'feed');
        }
        break;
      case 'meditate':
        if (nurtureSystem?.meditate?.(pet)) {
          const meditateBubble = pet.id === 'yueqi'
            ? t('bubbleMeditateYueqi', '入定…')
            : t('bubbleMeditateShenjiu', '（闭目凝神）');
          this.showBubble?.(pet, meditateBubble);
          this.spawnEffect?.(pet, '✨', 'meditate');
        }
        break;
      case 'pet':
        if (nurtureSystem?.headPat?.(pet)) {
          const patBubble = pet.id === 'yueqi'
            ? t('bubblePetYueqi', '（宠溺地笑）')
            : t('bubblePetShenjiu', '…谁要你管。');
          this.showBubble?.(pet, patBubble);
          this.spawnEffect?.(pet, '💕', 'pet');
        }
        break;
      case 'rest':
        if (!nurtureSystem) break;
        if (nurtureSystem.rest?.(pet)) {
          const restBubble = pet.id === 'yueqi'
            ? t('bubbleRestYueqi', '稍作休整。')
            : t('bubbleRestShenjiu', '（假寐）');
          this.showBubble?.(pet, restBubble);
          this.spawnEffect?.(pet, '💤', 'rest');
        } else {
          this.showBubble?.(pet, t('bubbleRestTooHungry', '太饿了，无法休息…'));
        }
        break;
      case 'status':
        if (this.onStatusClick) this.onStatusClick();
        break;
    }
  }
}

if (typeof module !== 'undefined') {
  module.exports = { ContextMenu };
}
