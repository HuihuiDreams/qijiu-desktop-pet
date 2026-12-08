/**
 * InteractionSystem — 交互系统。检测两只宠物靠近时触发 CP 互动。
 */
class InteractionSystem {
  static resolveVisualScale(pet, getVisualScaleForPet = null) {
    const raw = typeof getVisualScaleForPet === 'function' ? Number(getVisualScaleForPet(pet)) : 1;
    return Number.isFinite(raw) && raw > 0 ? raw : 1;
  }

  static getMinimumInteractionXDistance(petA, petB, getVisualScaleForPet = null) {
    const sizeA = Number(petA?.size);
    const sizeB = Number(petB?.size);
    const configuredSize = typeof CONFIG !== 'undefined' ? Number(CONFIG.PET_SIZE) : 96;
    const fallbackSize = Number.isFinite(configuredSize) && configuredSize > 0 ? configuredSize : 96;
    const effectiveA = (Number.isFinite(sizeA) && sizeA > 0 ? sizeA : fallbackSize)
      * InteractionSystem.resolveVisualScale(petA, getVisualScaleForPet);
    const effectiveB = (Number.isFinite(sizeB) && sizeB > 0 ? sizeB : fallbackSize)
      * InteractionSystem.resolveVisualScale(petB, getVisualScaleForPet);
    return Math.max(effectiveA, effectiveB);
  }

  constructor(getVisualScaleForPetOrDeps = null) {
    const isDepsObject = getVisualScaleForPetOrDeps !== null
      && typeof getVisualScaleForPetOrDeps === 'object'
      && !Array.isArray(getVisualScaleForPetOrDeps);
    const deps = isDepsObject
      ? getVisualScaleForPetOrDeps
      : { getVisualScaleForPet: getVisualScaleForPetOrDeps };

    this.getVisualScaleForPet = typeof deps.getVisualScaleForPet === 'function'
      ? deps.getVisualScaleForPet
      : null;
    this.getDialogues = typeof deps.getDialogues === 'function' ? deps.getDialogues : null;
    this.cooldownTimer = 0; // 冷却计时器
    this.isInteracting = false; // 是否正在互动
    this.interactionTimer = 0; // 当前互动的剩余时间
    this.currentInteraction = null; // 当前正在进行的互动对象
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
   * 清除内部互动状态与计时器，实现无侧效应的安全重置。
   * 不依赖或修改外部全局 isPaused 状态。
   */
  cancel() {
    this.isInteracting = false;
    this.interactionTimer = 0;
    this.currentInteraction = null;
    this.cooldownTimer = 0;
  }
  /**
   * 外部事件（跨屏迁移、重置位置）打断互动时调用。与 cancel() 不同，这里保留冷却：
   * 正在互动时补满一个完整冷却，否则保留剩余冷却，避免两只宠物仍然靠近时
   * 下一帧立刻重新触发互动并再次结算属性。
   */
  interrupt() {
    const cooldown = this.isInteracting ? Number(CONFIG.INTERACTION_COOLDOWN) : this.cooldownTimer;
    this.cancel();
    if (Number.isFinite(cooldown) && cooldown > 0) {
      this.cooldownTimer = cooldown;
    }
  }

  /**
   * 计算两只宠物之间的距离 (中心点到中心点)。
   */
  getDistance(petA, petB) {
    const scaleA = InteractionSystem.resolveVisualScale(petA, this.getVisualScaleForPet);
    const scaleB = InteractionSystem.resolveVisualScale(petB, this.getVisualScaleForPet);
    const ax = petA.x + (petA.size * scaleA) / 2;
    const ay = petA.y + (petA.size * scaleA) / 2;
    const bx = petB.x + (petB.size * scaleB) / 2;
    const by = petB.y + (petB.size * scaleB) / 2;
    return Math.hypot(ax - bx, ay - by);
  }

  /**
   * 基于当前的好感度等级，根据权重随机挑选一个可用的互动动作。
   */
  canApplyInteraction(petA, interaction) {
    if (interaction.key === 'shareFood') {
      const foodCost = Math.abs(interaction.hungerA);
      return petA.stats.hunger >= foodCost;
    }

    return true;
  }

  pickInteraction(affection, petA = null) {
    const interactions = CONFIG.INTERACTIONS;
    const eligible = [];
    let totalWeight = 0;

    for (const [key, data] of Object.entries(interactions)) {
      const interaction = { key, ...data };
      if (
        affection >= data.minAffection &&
        (!petA || this.canApplyInteraction(petA, interaction))
      ) {
        eligible.push(interaction);
        totalWeight += interaction.weight;
      }
    }

    if (eligible.length === 0) return null;

    let roll = Math.random() * totalWeight;
    for (const item of eligible) {
      roll -= item.weight;
      if (roll <= 0) return item;
    }

    return eligible[eligible.length - 1]; // 兜底返回最后一个
  }

  /**
   * 将互动带来的属性变化效果应用到两只宠物身上。
   */
  applyInteraction(petA, petB, interaction) {
    petA.modifyStat('mood', interaction.moodA);
    petB.modifyStat('mood', interaction.moodB);
    petA.modifyStat('hunger', interaction.hungerA);
    petB.modifyStat('hunger', interaction.hungerB);
    petA.modifyStat('qi', interaction.qiA);
    petB.modifyStat('qi', interaction.qiB);

    // 好感度是两人共享共同增加的
    petA.modifyStat('affection', interaction.affection);
    petB.modifyStat('affection', interaction.affection);
  }

  getPresentation(petA, petB, interaction) {
    if (interaction.key === 'shareFood' && petB.stats.hunger + interaction.hungerB > 100) {
      // 从对话池 throwup 随机取台词（支持多语言），兜底用中文硬编码
      const pool = this._getDialogues()?.throwup || null;
      const pick = (arr) => (Array.isArray(arr) && arr.length > 0)
        ? arr[Math.floor(Math.random() * arr.length)]
        : null;
      return {
        overlayKey: 'throwup',
        dialogue: {
          yueqi:   pool ? pick(pool.yueqi)   : '小九你怎么了？',
          shenjiu: pool ? pick(pool.shenjiu) : '呕~~你要撑死我吗？！',
        },
      };
    }

    return {
      overlayKey: interaction.key,
      dialogue: null,
    };
  }

  /**
   * 主更新循环。如果本帧触发了互动，则返回互动信息。
   * @returns {{ key: string, interaction: object } | null}
   */
  update(petA, petB, deltaMs) {
    // 更新冷却时间
    if (this.cooldownTimer > 0) {
      this.cooldownTimer -= deltaMs;
    }

    // 处理正在进行中的互动
    if (this.isInteracting) {
      this.interactionTimer -= deltaMs;
      if (this.interactionTimer <= 0) {
        // 互动结束
        this.isInteracting = false;
        this.currentInteraction = null;
        petA.setState('idle');
        petB.setState('idle');
        // 互动结束时，可以选恢复到默认朝向，或者是保持看向对方。因为会进行新一轮行走，保持看向对方比较自然。
        petA.idleTimer = 2000;
        petB.idleTimer = 2000;

        // 开始计算冷却时间
        this.cooldownTimer = CONFIG.INTERACTION_COOLDOWN;
      }
      return null;
    }

    // 如果任何一个宠物正在忙、正在被拖拽，或是互动在冷却中，则不进行检查
    if (petA.isBusy() || petB.isBusy()) return null;
    if (petA.isDragging || petB.isDragging) return null;
    if (this.cooldownTimer > 0) return null;

    const scaleA = InteractionSystem.resolveVisualScale(petA, this.getVisualScaleForPet);
    const scaleB = InteractionSystem.resolveVisualScale(petB, this.getVisualScaleForPet);
    const avgScale = (scaleA + scaleB) / 2;
    const interactionDistance = CONFIG.INTERACTION_DISTANCE * avgScale;

    // 距离检测
    const distance = this.getDistance(petA, petB);
    if (distance < interactionDistance) {
      // 深夜时段：降低主动互动触发的概率 (50% 概率跳过并进入冷却退避)
      if (petA.timePhase === 'night' && Math.random() < 0.5) {
        const baseCooldown = Number(CONFIG.INTERACTION_COOLDOWN);
        const nightSkipCooldown = Number.isFinite(baseCooldown) && baseCooldown > 0
          ? baseCooldown * 0.5
          : 15000;
        this.cooldownTimer = Math.max(this.cooldownTimer, nightSkipCooldown);
        return null;
      }

      // 使用两人的平均好感度来挑选互动动作
      const avgAffection = (petA.stats.affection + petB.stats.affection) / 2;
      const interaction = this.pickInteraction(avgAffection, petA);

      if (interaction && this.canApplyInteraction(petA, interaction)) {
        // 触发互动
        this.isInteracting = true;
        this.interactionTimer = CONFIG.INTERACTION_DURATION;
        this.currentInteraction = interaction;

        petA.setState('interacting');
        petB.setState('interacting');

        // 防止身体交叠 (Anti-Overlap)
        // 互动时，如果两人在 X 轴上贴得太近，稍微拉开一定距离，避免重叠
        const minXDist = InteractionSystem.getMinimumInteractionXDistance(petA, petB, this.getVisualScaleForPet);
        const currentXDist = Math.abs(petA.x - petB.x);
        if (currentXDist < minXDist) {
          const shift = (minXDist - currentXDist) / 2;
          if (petA.x < petB.x) {
            petA.x -= shift;
            petB.x += shift;
          } else {
            petA.x += shift;
            petB.x -= shift;
          }
        }

        // 让双方互相面对面打招呼
        if (petA.x < petB.x) {
          petA.direction = 'right';
          petB.direction = 'left';
        } else {
          petA.direction = 'left';
          petB.direction = 'right';
        }

        // 应用属性增减效果
        const presentation = this.getPresentation(petA, petB, interaction);

        this.applyInteraction(petA, petB, interaction);

        return { key: interaction.key, interaction, ...presentation };
      }
    }

    return null;
  }
}

if (typeof module !== 'undefined') {
  module.exports = { InteractionSystem };
}
