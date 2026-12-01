const assert = require('node:assert/strict');
const test = require('node:test');

const { CONFIG } = require('../src/data/config');

global.CONFIG = CONFIG;

const { NurtureSystem } = require('../src/systems/NurtureSystem');
const { InteractionSystem } = require('../src/systems/InteractionSystem');

function createPet() {
  return {
    x: 0,
    y: 0,
    size: 96,
    direction: 'right',
    isDragging: false,
    stats: {
      affection: 0,
      hunger: 80,
      qi: 100,
      mood: 70,
    },
    state: 'idle',
    stateTimer: 0,
    idleTimer: 0,
    modifyStat(key, delta) {
      this.stats[key] = Math.max(0, Math.min(100, this.stats[key] + delta));
    },
    setState(newState) {
      this.state = newState;
    },
    isBusy() {
      return this.state !== 'idle';
    },
  };
}

test('offline decay makes qi and mood visibly fall over one hour', () => {
  const pet = createPet();
  pet.stats.affection = 10; // set starting affection to verify decay
  const nurtureSystem = new NurtureSystem();

  nurtureSystem.applyOfflineDecay(pet, 60 * 60 * 1000);

  assert.equal(pet.stats.hunger, 56);
  assert.equal(pet.stats.qi, 76);
  assert.equal(pet.stats.mood, 46);
  // 1 hour = 0.5 points decay. Handle floating point precision.
  assert.equal(Math.round(pet.stats.affection * 10) / 10, 9.5); 
});

test('applyOfflineDecay gracefully handles invalid offlineMs without corrupting decayAccumulator', () => {
  const pet = createPet();
  const nurtureSystem = new NurtureSystem();
  nurtureSystem.decayAccumulator = 1000;

  nurtureSystem.applyOfflineDecay(pet, 'bad');
  assert.equal(nurtureSystem.decayAccumulator, 1000);

  nurtureSystem.applyOfflineDecay(pet, NaN);
  assert.equal(nurtureSystem.decayAccumulator, 1000);

  nurtureSystem.applyOfflineDecay(pet, -500);
  assert.equal(nurtureSystem.decayAccumulator, 1000);

  // Normal decay still works afterwards
  nurtureSystem.update(pet, CONFIG.DECAY_INTERVAL);
  assert.ok(pet.stats.hunger < 80);
});

test('applyOfflineDecay with capped 7 days offline finishes quickly and clamps stats at 0', () => {
  const pet = createPet();
  const nurtureSystem = new NurtureSystem();
  const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

  const start = Date.now();
  nurtureSystem.applyOfflineDecay(pet, SEVEN_DAYS_MS);
  const duration = Date.now() - start;

  assert.ok(duration < 100, `Decay took too long: ${duration}ms`);
  assert.equal(pet.stats.hunger, 0);
  assert.equal(pet.stats.qi, 0);
  assert.equal(pet.stats.mood, 0);
  assert.equal(pet.stats.affection, 0);
});

test('solo meditation restores one qi per second', () => {
  const pet = createPet();
  const nurtureSystem = new NurtureSystem();

  pet.stats.qi = 50;
  pet.state = 'meditating';
  pet.stateTimer = CONFIG.MEDITATE_DURATION;
  nurtureSystem.update(pet, 10 * 1000);

  assert.equal(pet.stats.qi, 60);
});

test('meditation qi recovery is capped to remaining stateTimer on stalled final frame', () => {
  const pet = createPet();
  const nurtureSystem = new NurtureSystem();

  pet.stats.qi = 50;
  pet.state = 'meditating';
  pet.stateTimer = 500;
  nurtureSystem.update(pet, 5000);

  assert.equal(pet.stats.qi, 50 + CONFIG.MEDITATE_QI_RATE * 0.5);
  assert.equal(pet.state, 'idle');
  assert.equal(pet.stateTimer, 0);
});

test('rest restores mood and a small amount of qi at a hunger cost', () => {
  const pet = createPet();
  const nurtureSystem = new NurtureSystem();

  pet.stats.qi = 50;
  pet.stats.mood = 40;
  const rested = nurtureSystem.rest(pet);

  assert.equal(rested, true);
  assert.equal(pet.stats.qi, 60);
  assert.equal(pet.stats.mood, 55);
  assert.equal(pet.stats.hunger, 70);
  assert.equal(pet.state, 'sleeping');
  assert.equal(pet.stateTimer, CONFIG.REST_DURATION);
});

test('nurture update waits for the decay interval before changing stats', () => {
  const pet = createPet();
  const nurtureSystem = new NurtureSystem();

  nurtureSystem.update(pet, CONFIG.DECAY_INTERVAL - 1);

  assert.equal(pet.stats.hunger, 80);
  assert.equal(pet.stats.qi, 100);
  assert.equal(pet.stats.mood, 70);
  assert.equal(pet.stats.affection, 0);
});

test('nurture update applies decay and extra mood penalties at low hunger and qi', () => {
  const pet = createPet();
  const nurtureSystem = new NurtureSystem();
  pet.stats.hunger = 29;
  pet.stats.qi = 19;

  nurtureSystem.update(pet, CONFIG.DECAY_INTERVAL);

  assert.equal(pet.stats.hunger, 27);
  assert.equal(pet.stats.qi, 17);
  assert.equal(pet.stats.mood, 66);
});

test('nurture update returns timed actions to idle when their timer expires', () => {
  const pet = createPet();
  const nurtureSystem = new NurtureSystem();
  pet.state = 'eating';
  pet.stateTimer = 500;

  nurtureSystem.update(pet, 600);

  assert.equal(pet.state, 'idle');
  assert.equal(pet.stateTimer, 0);
  assert.equal(pet.idleTimer, 2000);
});

test('feed, head pat, and meditate reject busy pets', () => {
  const pet = createPet();
  const nurtureSystem = new NurtureSystem();
  pet.state = 'sleeping';

  assert.equal(nurtureSystem.feed(pet), false);
  assert.equal(nurtureSystem.headPat(pet), false);
  assert.equal(nurtureSystem.meditate(pet), false);
  assert.equal(pet.state, 'sleeping');
});

test('feed and head pat apply their configured rewards and action states', () => {
  const nurtureSystem = new NurtureSystem();
  const fedPet = createPet();
  fedPet.stats.hunger = 50;
  fedPet.stats.mood = 50;

  assert.equal(nurtureSystem.feed(fedPet), true);
  assert.equal(fedPet.stats.hunger, 75);
  assert.equal(fedPet.stats.mood, 55);
  assert.equal(fedPet.state, 'eating');
  assert.equal(fedPet.stateTimer, 3000);

  const pattedPet = createPet();
  pattedPet.stats.affection = 10;
  pattedPet.stats.mood = 50;

  assert.equal(nurtureSystem.headPat(pattedPet), true);
  assert.equal(pattedPet.stats.affection, 13);
  assert.equal(pattedPet.stats.mood, 55);
  assert.equal(pattedPet.state, 'patted');
  assert.equal(pattedPet.stateTimer, 3000);
});

test('meditate starts a timed qi recovery state', () => {
  const pet = createPet();
  const nurtureSystem = new NurtureSystem();

  assert.equal(nurtureSystem.meditate(pet), true);
  assert.equal(pet.state, 'meditating');
  assert.equal(pet.stateTimer, CONFIG.MEDITATE_DURATION);
});

test('rest rejects pets that are too hungry', () => {
  const pet = createPet();
  const nurtureSystem = new NurtureSystem();
  pet.stats.hunger = CONFIG.REST_HUNGER_COST + 4;

  assert.equal(nurtureSystem.rest(pet), false);
  assert.equal(pet.state, 'idle');
  assert.equal(pet.stats.hunger, CONFIG.REST_HUNGER_COST + 4);
});

test('automatic interactions can happen once per minute', () => {
  assert.equal(CONFIG.INTERACTION_COOLDOWN, 60 * 1000);
});

test('cultivating together consumes miracle energy to grant higher affection and mood', () => {
  assert.equal(CONFIG.CULTIVATE_QI_COST, 10);
  assert.equal(CONFIG.INTERACTIONS.cultivate.qiA, -10);
  assert.equal(CONFIG.INTERACTIONS.cultivate.qiB, -10);
  assert.equal(CONFIG.INTERACTIONS.cultivate.moodA, 12);
  assert.equal(CONFIG.INTERACTIONS.cultivate.moodB, 12);
  assert.equal(CONFIG.INTERACTIONS.cultivate.affection, 6);
  assert.equal(CONFIG.INTERACTIONS.cultivate.hungerA, 0);
  assert.equal(CONFIG.INTERACTIONS.cultivate.hungerB, 0);
});

test('cultivating together deducts qi and boosts affection and mood without changing satiety', () => {
  const yueqi = createPet();
  const shenjiu = createPet();
  const interactionSystem = new InteractionSystem();
  yueqi.stats = { affection: 20, hunger: 50, qi: 30, mood: 30 };
  shenjiu.stats = { affection: 20, hunger: 50, qi: 30, mood: 30 };

  interactionSystem.applyInteraction(yueqi, shenjiu, CONFIG.INTERACTIONS.cultivate);

  assert.equal(yueqi.stats.hunger, 50);
  assert.equal(shenjiu.stats.hunger, 50);
  assert.equal(yueqi.stats.qi, 20);
  assert.equal(shenjiu.stats.qi, 20);
  assert.equal(yueqi.stats.affection, 26);
  assert.equal(shenjiu.stats.affection, 26);
  assert.equal(yueqi.stats.mood, 42);
  assert.equal(shenjiu.stats.mood, 42);
});

test('cultivate does not trigger when either pet has less than the miracle energy cost', () => {
  const yueqi = createPet();
  const shenjiu = createPet();
  shenjiu.x = 10;
  yueqi.stats = { affection: 50, hunger: 80, qi: 9, mood: 70 };
  shenjiu.stats = { affection: 50, hunger: 80, qi: 50, mood: 70 };
  const interactionSystem = new InteractionSystem();
  interactionSystem.pickInteraction = () => ({ key: 'cultivate', ...CONFIG.INTERACTIONS.cultivate });

  assert.equal(interactionSystem.canApplyInteraction(yueqi, { key: 'cultivate', ...CONFIG.INTERACTIONS.cultivate }, shenjiu), false);
  let interaction = interactionSystem.update(yueqi, shenjiu, 16);
  assert.equal(interaction, null);
  assert.equal(yueqi.stats.qi, 9);
  assert.equal(shenjiu.stats.qi, 50);

  // Also blocked when Pet B has insufficient qi
  yueqi.stats.qi = 50;
  shenjiu.stats.qi = 9;
  assert.equal(interactionSystem.canApplyInteraction(yueqi, { key: 'cultivate', ...CONFIG.INTERACTIONS.cultivate }, shenjiu), false);
  interaction = interactionSystem.update(yueqi, shenjiu, 16);
  assert.equal(interaction, null);
  assert.equal(yueqi.stats.qi, 50);
  assert.equal(shenjiu.stats.qi, 9);
});

test('share food uses the updated symmetric mood values', () => {
  const yueqi = createPet();
  const shenjiu = createPet();
  const interactionSystem = new InteractionSystem();

  interactionSystem.applyInteraction(yueqi, shenjiu, CONFIG.INTERACTIONS.shareFood);

  assert.equal(yueqi.stats.hunger, 75);
  assert.equal(shenjiu.stats.hunger, 90);
  assert.equal(yueqi.stats.mood, 73);
  assert.equal(shenjiu.stats.mood, 73);
});

test('share food does not trigger when Yue Qi has less than the food cost', () => {
  const yueqi = createPet();
  const shenjiu = createPet();
  shenjiu.x = 10;
  yueqi.stats.hunger = 4;
  shenjiu.stats.hunger = 50;
  const interactionSystem = new InteractionSystem();
  interactionSystem.pickInteraction = () => ({ key: 'shareFood', ...CONFIG.INTERACTIONS.shareFood });

  const interaction = interactionSystem.update(yueqi, shenjiu, 16);

  assert.equal(interaction, null);
  assert.equal(yueqi.stats.hunger, 4);
  assert.equal(shenjiu.stats.hunger, 50);
  assert.equal(yueqi.state, 'idle');
  assert.equal(shenjiu.state, 'idle');
});

test('share food switches to throwup presentation only when Shen Jiu would exceed full hunger', () => {
  const yueqi = createPet();
  const shenjiu = createPet();
  shenjiu.x = 10;
  const interactionSystem = new InteractionSystem();
  interactionSystem.pickInteraction = () => ({ key: 'shareFood', ...CONFIG.INTERACTIONS.shareFood });

  shenjiu.stats.hunger = 90;
  let interaction = interactionSystem.update(yueqi, shenjiu, 16);

  assert.equal(interaction.key, 'shareFood');
  assert.equal(interaction.overlayKey, 'shareFood');
  assert.equal(interaction.dialogue, null);
  assert.equal(shenjiu.stats.hunger, 100);

  interactionSystem.isInteracting = false;
  interactionSystem.cooldownTimer = 0;
  yueqi.state = 'idle';
  shenjiu.state = 'idle';
  shenjiu.stats.hunger = 91;

  interaction = interactionSystem.update(yueqi, shenjiu, 16);

  assert.equal(interaction.key, 'shareFood');
  assert.equal(interaction.overlayKey, 'throwup');
  assert.deepEqual(interaction.dialogue, {
    yueqi: '天使你怎么了？',
    shenjiu: '（解开扣子微喘）……克劳利，你要撑死我吗？！',
  });
  assert.equal(shenjiu.stats.hunger, 100);
});
