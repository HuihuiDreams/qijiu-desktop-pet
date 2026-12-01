'use strict';

const { test, expect } = require('@playwright/test');
const { launchApp, closeApp } = require('./helpers/electron');

test.describe('pomodoro window trilingual layout', () => {
  let electronApp;
  let userDataDir;
  let appWindow;

  test.beforeEach(async () => {
    ({ electronApp, userDataDir } = await launchApp());
    appWindow = await electronApp.firstWindow({ timeout: 20000 });
    await appWindow.waitForLoadState('domcontentloaded', { timeout: 20000 });
    await appWindow.waitForTimeout(500);
  });

  test.afterEach(async () => {
    await closeApp(electronApp, userDataDir);
    electronApp = null;
    userDataDir = null;
    appWindow = null;
  });

  for (const locale of ['zh', 'en', 'ja']) {
    test(`setup, running, and completed states fit without overflow (${locale})`, async () => {
      await appWindow.evaluate(async (nextLocale) => {
        await window.electronAPI.setLocale(nextLocale);
      }, locale);

      const [pomodoroWindow] = await Promise.all([
        electronApp.waitForEvent('window', { timeout: 15000 }),
        appWindow.evaluate(() => window.electronAPI.openPomodoroWindow()),
      ]);
      await pomodoroWindow.waitForLoadState('load', { timeout: 15000 });
      await expect(pomodoroWindow.locator('html')).toHaveAttribute('data-locale', locale);
      await pomodoroWindow.waitForTimeout(150);

      const measureState = async (stateSelector, ctaSelector) => pomodoroWindow.evaluate(({ stateSel, ctaSel }) => {
        const doc = document.documentElement;
        const panel = document.getElementById('pomodoro-panel');
        const stateEl = document.querySelector(stateSel);
        const ctaRect = document.querySelector(ctaSel).getBoundingClientRect();
        return {
          docOverflowX: doc.scrollWidth > doc.clientWidth,
          docOverflowY: doc.scrollHeight > doc.clientHeight,
          panelOverflowX: panel.scrollWidth > panel.clientWidth,
          panelOverflowY: panel.scrollHeight > panel.clientHeight,
          stateOverflowX: stateEl.scrollWidth > stateEl.clientWidth,
          stateOverflowY: stateEl.scrollHeight > stateEl.clientHeight,
          docScrollH: doc.scrollHeight,
          docClientH: doc.clientHeight,
          stateScrollH: stateEl.scrollHeight,
          stateClientH: stateEl.clientHeight,
          ctaInViewport: (
            ctaRect.top >= 0
            && ctaRect.left >= 0
            && ctaRect.bottom <= window.innerHeight
            && ctaRect.right <= window.innerWidth
          ),
        };
      }, { stateSel: stateSelector, ctaSel: ctaSelector });

      // 1. Setup state
      await expect(pomodoroWindow.locator('#pomodoro-setup')).not.toHaveClass(/pomodoro-state--hidden/);
      expect(await measureState('#pomodoro-setup', '#pomodoro-start'), `${locale} setup`).toMatchObject({
        docOverflowX: false,
        docOverflowY: false,
        panelOverflowX: false,
        panelOverflowY: false,
        stateOverflowX: false,
        stateOverflowY: false,
        ctaInViewport: true,
      });

      // 2. Running state
      await pomodoroWindow.locator('#pomodoro-start').click();
      await expect(pomodoroWindow.locator('#pomodoro-running')).not.toHaveClass(/pomodoro-state--hidden/);
      expect(await measureState('#pomodoro-running', '#pomodoro-stop'), `${locale} running`).toMatchObject({
        docOverflowX: false,
        docOverflowY: false,
        panelOverflowX: false,
        panelOverflowY: false,
        stateOverflowX: false,
        stateOverflowY: false,
        ctaInViewport: true,
      });

      // 3. Completed state
      await electronApp.evaluate(() => {
        const PomodoroService = process.mainModule.require('./src/main/services/PomodoroService');
        const system = PomodoroService.getPomodoroSystem();
        if (system.session) {
          system.session.endAt = Date.now() - 1000;
        }
        PomodoroService.sendPomodoroState();
      });
      await expect(pomodoroWindow.locator('#pomodoro-completed')).not.toHaveClass(/pomodoro-state--hidden/);
      expect(await measureState('#pomodoro-completed', '#pomodoro-finish'), `${locale} completed`).toMatchObject({
        docOverflowX: false,
        docOverflowY: false,
        panelOverflowX: false,
        panelOverflowY: false,
        stateOverflowX: false,
        stateOverflowY: false,
        ctaInViewport: true,
      });

      const closedPromise = pomodoroWindow.waitForEvent('close', { timeout: 10000 });
      await pomodoroWindow.locator('#pomodoro-finish').click();
      await closedPromise;
    });
  }
});
