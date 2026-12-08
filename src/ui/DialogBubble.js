/**
 * DialogBubble — 显示在宠物头上方的对话气泡。
 */
const PERSONAL_BUBBLE_OVERLAP_GAP = 8;

class DialogBubble {
  constructor(deps = {}) {
    this.getDialogues = typeof deps.getDialogues === 'function' ? deps.getDialogues : null;
    this.activeBubbleTimers = new Map(); // petId -> scheduled fade/remove timers
    this.activeBubbles = new Map(); // petId -> bubble element 气泡元素映射
  }

  _getDialogues() {
    if (typeof this.getDialogues === 'function') {
      return this.getDialogues();
    }
    if (typeof I18nHelpers !== 'undefined' && typeof I18nHelpers.getDialogues === 'function') {
      return I18nHelpers.getDialogues();
    }
    if (typeof DIALOGUES !== 'undefined' && DIALOGUES) return DIALOGUES;
    if (typeof window !== 'undefined' && window.DIALOGUES) return window.DIALOGUES;
    return null;
  }

  /**
   * 在宠物上方显示一个对话气泡。
   * @param {Pet} pet - 要显示气泡的宠物对象
   * @param {string} text - 要显示的文本
   * @param {number} duration - 显示时长 (毫秒), 默认 3000
   * @param {number} offsetX - X轴偏移量 (像素)，用于覆盖层互动修正位置
   */
  show(pet, text, duration = 3000, offsetX = 0) {
    // 移除该宠物现有的对话气泡
    this.remove(pet.id);

    if (!pet.element) return;

    const bubble = document.createElement('div');
    bubble.className = 'dialog-bubble';
    bubble.textContent = text;
    
    if (offsetX !== 0) {
      bubble.style.left = `calc(50% + ${offsetX}px)`;
    }
    
    pet.element.appendChild(bubble);

    if (DialogBubble.shouldFlipDownwards(pet, bubble)) {
      bubble.classList.add('dialog-bubble--flipped');
    }

    this.activeBubbles.set(pet.id, bubble);
    this.avoidPersonalBubbleOverlap(pet.id, bubble);

    // 在移除前开始淡出动画
    const fadeDelay = Math.max(0, duration - 500);

    const fadeTimer = setTimeout(() => {
      if (this.activeBubbles.get(pet.id) === bubble) {
        bubble.classList.add('dialog-bubble--fade-out');

        // 使用 getAnimations() 协调退出动效，支持 Promise.allSettled 等待动画完成
        if (typeof bubble.getAnimations === 'function') {
          try {
            const animations = bubble.getAnimations();
            if (animations && animations.length > 0) {
              Promise.allSettled(animations.map((a) => Promise.resolve(a.finished))).then(() => {
                if (this.activeBubbles.get(pet.id) === bubble) {
                  this.remove(pet.id);
                }
              });
            }
          } catch (_) {}
        }
      }
    }, fadeDelay);

    // 显示时间结束后移除气泡（作为 Node fake-DOM 或动画挂起时的兜底定时器）
    const removeTimer = setTimeout(() => {
      if (this.activeBubbles.get(pet.id) === bubble) {
        this.remove(pet.id);
      }
    }, duration);

    this.activeBubbleTimers.set(pet.id, { fadeTimer, removeTimer });
  }

  /**
   * 移除特定宠物的对话气泡。
   */
  remove(petId) {
    const timers = this.activeBubbleTimers.get(petId);
    if (timers) {
      clearTimeout(timers.fadeTimer);
      clearTimeout(timers.removeTimer);
      this.activeBubbleTimers.delete(petId);
    }

    const bubble = this.activeBubbles.get(petId);
    if (bubble) {
      if (typeof bubble.getAnimations === 'function') {
        try {
          bubble.getAnimations().forEach((a) => a.cancel?.());
        } catch (_) {}
      }
      bubble.remove();
      this.activeBubbles.delete(petId);
    }
  }

  removeForPets(pets) {
    pets.forEach((pet) => this.remove(pet.id));
  }

  avoidPersonalBubbleOverlap(petId, bubble) {
    if (!bubble || typeof bubble.getBoundingClientRect !== 'function') return;

    let rect = DialogBubble.getPlacementRect(bubble);
    const scaleY = rect.scaleY || 1;
    let isFlipped = typeof bubble.classList?.contains === 'function'
      ? bubble.classList.contains('dialog-bubble--flipped')
      : false;
    let stackOffset = 0;

    if (!isFlipped) {
      for (const [otherPetId, otherBubble] of this.activeBubbles.entries()) {
        if (otherPetId === petId || !otherBubble || typeof otherBubble.getBoundingClientRect !== 'function') {
          continue;
        }
        const otherRect = DialogBubble.getPlacementRect(otherBubble);
        if (!DialogBubble.rectsOverlap(rect, otherRect)) continue;

        const lift = rect.bottom - otherRect.top + PERSONAL_BUBBLE_OVERLAP_GAP;
        if (lift <= 0) continue;

        if (rect.top - lift < 8) {
          bubble.classList?.add?.('dialog-bubble--flipped');
          isFlipped = true;
          stackOffset = 0;
          rect = DialogBubble.getPlacementRect(bubble);
          break;
        }

        stackOffset += lift;
        rect = {
          left: rect.left,
          right: rect.right,
          top: rect.top - lift,
          bottom: rect.bottom - lift,
        };
      }
    }

    if (isFlipped) {
      for (const [otherPetId, otherBubble] of this.activeBubbles.entries()) {
        if (otherPetId === petId || !otherBubble || typeof otherBubble.getBoundingClientRect !== 'function') {
          continue;
        }
        const otherRect = DialogBubble.getPlacementRect(otherBubble);
        if (!DialogBubble.rectsOverlap(rect, otherRect)) continue;

        // 当气泡朝下翻转时，沿下方继续堆叠以避开重叠
        const drop = otherRect.bottom - rect.top + PERSONAL_BUBBLE_OVERLAP_GAP;
        if (drop <= 0) continue;

        stackOffset += drop;
        rect = {
          left: rect.left,
          right: rect.right,
          top: rect.top + drop,
          bottom: rect.bottom + drop,
        };
      }
    }

    if (stackOffset > 0) {
      if (typeof bubble.style?.setProperty === 'function') {
        bubble.style.setProperty('--bubble-stack-offset', `${Math.ceil(stackOffset / scaleY)}px`);
      } else if (bubble.style) {
        bubble.style['--bubble-stack-offset'] = `${Math.ceil(stackOffset / scaleY)}px`;
      }
    }
  }

  static getPlacementRect(bubble) {
    const parent = bubble.offsetParent;
    if (typeof parent?.getBoundingClientRect === 'function'
      && parent.offsetWidth > 0 && parent.offsetHeight > 0
      && bubble.offsetWidth > 0 && bubble.offsetHeight > 0) {
      const parentRect = parent.getBoundingClientRect();
      const scaleX = parentRect.width / parent.offsetWidth;
      const scaleY = parentRect.height / parent.offsetHeight;
      if (scaleX > 0 && scaleY > 0) {
        // Use the final centered layout, excluding entry/exit transforms on the bubble.
        const left = parentRect.left + (bubble.offsetLeft - bubble.offsetWidth / 2) * scaleX;
        const top = parentRect.top + bubble.offsetTop * scaleY;
        const width = bubble.offsetWidth * scaleX;
        const height = bubble.offsetHeight * scaleY;
        return { left, right: left + width, top, bottom: top + height, width, height, scaleY };
      }
    }
    return bubble.getBoundingClientRect();
  }

  static shouldFlipDownwards(pet, bubble, minTopGap = 8) {
    if (bubble && typeof bubble.getBoundingClientRect === 'function') {
      const rect = DialogBubble.getPlacementRect(bubble);
      if (rect && Number.isFinite(rect.top) && (rect.height > 0 || rect.width > 0)) {
        return rect.top < minTopGap;
      }
    }
    if (pet && typeof pet.element?.getBoundingClientRect === 'function') {
      const petRect = pet.element.getBoundingClientRect();
      if (petRect && Number.isFinite(petRect.top) && petRect.height > 0) {
        return petRect.top < 65;
      }
    }
    if (Number.isFinite(pet?.y)) {
      return pet.y < 65;
    }
    return false;
  }

  static rectsOverlap(a, b) {
    return a.left < b.right
      && a.right > b.left
      && a.top < b.bottom
      && a.bottom > b.top;
  }

  /**
   * 显示宠物的随机闲聊文本。
   */
  showIdleChatter(pet) {
    const dialogues = this._getDialogues();
    let pool = dialogues?.idle?.[pet.id];
    
    // 有 30% 的概率尝试使用天气相关台词
    if (pet.weatherKind && pet.weatherKind !== 'unknown' && Math.random() < 0.3) {
      const weatherKey = `weather_${pet.weatherKind}`;
      if (dialogues?.[weatherKey]?.[pet.id]) {
        pool = dialogues[weatherKey][pet.id];
      }
    }

    if (!pool || pool.length === 0) return;
    const text = pool[Math.floor(Math.random() * pool.length)];
    this.show(pet, text, 4000);
  }

  /**
   * 显示状态过低的警告对话气泡。
   */
  showStatWarning(pet) {
    const dialogues = this._getDialogues();
    let pool = null;
    if (pet.isHungry()) pool = dialogues?.hungry?.[pet.id];
    else if (pet.isLowQi()) pool = dialogues?.lowQi?.[pet.id];
    else if (pet.isLowMood()) pool = dialogues?.lowMood?.[pet.id];

    if (pool && pool.length > 0) {
      const text = pool[Math.floor(Math.random() * pool.length)];
      this.show(pet, text, 4000);
    }
  }

  /**
   * 显示两只宠物互动时的双人对话。
   */
  showInteraction(petA, petB, interactionKey) {
    const dialogues = this._getDialogues();
    const dialoguesA = dialogues?.[interactionKey]?.yueqi;
    const dialoguesB = dialogues?.[interactionKey]?.shenjiu;

    // 确定哪个是岳七，哪个是沈九
    const yueqi = petA.id === 'yueqi' ? petA : petB;
    const shenjiu = petA.id === 'shenjiu' ? petA : petB;

    let offsetA = 0;
    let offsetB = 0;
    
    // 如果是全局覆盖层互动，由于原本宠物的 div 并没有移动，只是图片居中了
    // 我们需要通过 offsetX 把气泡向中心聚拢，使其对准覆盖层里的人物头部
    if (['kiss', 'hug', 'cultivate'].includes(interactionKey)) {
        const leftPet = petA.x < petB.x ? petA : petB;
        const rightPet = petA.x < petB.x ? petB : petA;
        
        const size = leftPet.size || 96;
        const cx = (leftPet.x + rightPet.x) / 2 + size / 2;
        
        // 假设图片是220px宽，中心点是cx，两个人分别在 cx - 45 和 cx + 45 左右
        const targetLeft = cx - 45;
        const targetRight = cx + 45;
        
        const currentCenterLeft = leftPet.x + size / 2;
        const currentCenterRight = rightPet.x + size / 2;
        
        const shiftLeft = targetLeft - currentCenterLeft;
        const shiftRight = targetRight - currentCenterRight;
        
        if (yueqi === leftPet) {
            offsetA = shiftLeft;
            offsetB = shiftRight;
        } else {
            offsetB = shiftLeft;
            offsetA = shiftRight;
        }
    }

    if (dialoguesA && dialoguesA.length > 0) {
      const text = dialoguesA[Math.floor(Math.random() * dialoguesA.length)];
      this.show(yueqi, text, CONFIG.INTERACTION_DURATION - 500, offsetA);
    }

    // 同时显示沈九的回应
    if (dialoguesB && dialoguesB.length > 0) {
      const text = dialoguesB[Math.floor(Math.random() * dialoguesB.length)];
      this.show(shenjiu, text, CONFIG.INTERACTION_DURATION - 500, offsetB);
    }
  }
}

if (typeof module !== 'undefined') {
  module.exports = { DialogBubble };
}
