const assert = require('node:assert/strict');
const test = require('node:test');

const { extractBlockBody } = require('./helpers/appSource');

const clickBody = extractBlockBody("pet.element.addEventListener('click', (e) => {");
const runPetClick = new Function(
  'deps',
  'pet',
  'e',
  `const { screensaverSystem, breakReminderPresenter, dialogBubble, ambientDialogueSystem } = deps;\n${clickBody}`,
);

function createClickDeps({ screensaverActive = false, reminderActive = false, activeBubblePetIds = [] } = {}) {
  const calls = [];
  return {
    calls,
    deps: {
      screensaverSystem: {
        isActive: () => screensaverActive,
      },
      breakReminderPresenter: {
        isActive: () => reminderActive,
        dismiss: () => calls.push('dismiss'),
      },
      dialogBubble: {
        activeBubbles: new Set(activeBubblePetIds),
        showIdleChatter: (pet) => calls.push(['chatter', pet.id]),
      },
      ambientDialogueSystem: {
        showNightDream: (pet) => calls.push(['dream', pet.id]),
      },
    },
  };
}

function createPet(state, timePhase = 'day') {
  return { id: 'yueqi', state, timePhase, stateTimer: 15000 };
}

const clickEvent = { stopPropagation() {} };

test('tapping a meditating, sleeping or eating pet shows a bubble and keeps the action running', () => {
  for (const state of ['meditating', 'sleeping', 'eating']) {
    const { deps, calls } = createClickDeps();
    const pet = createPet(state);

    runPetClick(deps, pet, clickEvent);

    assert.deepEqual(calls, [['chatter', 'yueqi']], `${state} pet should answer a tap`);
    assert.equal(pet.state, state);
    assert.equal(pet.stateTimer, 15000);
  }
});

test('tapping at night shows a dream line whatever the pet is doing', () => {
  for (const state of ['idle', 'walking', 'sleeping']) {
    const { deps, calls } = createClickDeps();
    runPetClick(deps, createPet(state, 'night'), clickEvent);
    assert.deepEqual(calls, [['dream', 'yueqi']], state);
  }
});

test('tapping does not add a bubble during an interaction, a pat, or over an existing bubble', () => {
  for (const state of ['interacting', 'patted']) {
    const { deps, calls } = createClickDeps();
    runPetClick(deps, createPet(state), clickEvent);
    assert.deepEqual(calls, [], state);
  }

  const { deps, calls } = createClickDeps({ activeBubblePetIds: ['yueqi'] });
  runPetClick(deps, createPet('idle'), clickEvent);
  assert.deepEqual(calls, []);
});

test('tapping during a break reminder only dismisses the reminder', () => {
  const { deps, calls } = createClickDeps({ reminderActive: true });
  runPetClick(deps, createPet('idle'), clickEvent);
  assert.deepEqual(calls, ['dismiss']);
});

test('tapping while screensaver is active does not show chatter or dream bubbles', () => {
  const { deps, calls } = createClickDeps({ screensaverActive: true });
  runPetClick(deps, createPet('idle', 'day'), clickEvent);
  runPetClick(deps, createPet('idle', 'night'), clickEvent);
  assert.deepEqual(calls, []);
});
