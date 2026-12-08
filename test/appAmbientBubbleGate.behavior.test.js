const assert = require('node:assert/strict');
const test = require('node:test');

const { extractBlockBody } = require('./helpers/appSource');

const gateBody = extractBlockBody('function canShowAmbientBubble() {');
const canShowAmbientBubble = new Function(
  'scope',
  `const { isVisible, isPaused, screensaverSystem, breakReminderPresenter } = scope;\n${gateBody}`,
);

function scope(overrides = {}) {
  return {
    isVisible: true,
    isPaused: false,
    screensaverSystem: { isActive: () => false },
    breakReminderPresenter: { isActive: () => false },
    ...overrides,
  };
}

test('ambient bubbles are allowed on a visible, running stage', () => {
  assert.equal(canShowAmbientBubble(scope()), true);
});

test('ambient bubbles are blocked while hidden, paused, in the screensaver, or during a break reminder', () => {
  assert.equal(canShowAmbientBubble(scope({ isVisible: false })), false);
  assert.equal(canShowAmbientBubble(scope({ isPaused: true })), false);
  assert.equal(canShowAmbientBubble(scope({ screensaverSystem: { isActive: () => true } })), false);
  assert.equal(canShowAmbientBubble(scope({ breakReminderPresenter: { isActive: () => true } })), false);
});

test('ambient bubbles are allowed before the screensaver and break reminder systems exist', () => {
  assert.equal(canShowAmbientBubble(scope({ screensaverSystem: null, breakReminderPresenter: null })), true);
});

test('AmbientDialogueSystem receives this gate', () => {
  const optionsBody = extractBlockBody('const ambientDialogueSystem = new AmbientDialogueSystem({');
  const buildOptions = new Function(
    'scope',
    `const { pets, dialogBubble, translateUi, getDialogues, canShowAmbientBubble } = scope;\nreturn ({${optionsBody}});`,
  );
  const gate = () => true;
  const translateUi = (key) => key;
  const getDialogues = () => ({});
  const options = buildOptions({ pets: [], dialogBubble: {}, translateUi, getDialogues, canShowAmbientBubble: gate });
  assert.equal(options.t, translateUi);
  assert.equal(options.getDialogues, getDialogues);
  assert.equal(options.canShowAmbientBubble, gate);
});
