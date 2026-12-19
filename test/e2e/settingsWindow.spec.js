'use strict';

const { test, expect } = require('@playwright/test');
const { launchApp, closeApp } = require('./helpers/electron');

test.describe('unified settings window', () => {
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

  test('opens via QA hook, navigates 3 tabs without scroll overflow, and closes on Escape', async () => {
    const [settingsWindow] = await Promise.all([
      electronApp.waitForEvent('window', { timeout: 15000 }),
      electronApp.evaluate(async ({ app }) => {
        app.openSettingsForQA('appearance');
      }),
    ]);
    await settingsWindow.waitForLoadState('load', { timeout: 15000 });
    await settingsWindow.waitForTimeout(250);

    // Focused settings window stays alwaysOnTop (pop-up-menu) past the 180ms pulse so external apps
    // do not cover it while mainWindow remains above it (screen-saver)
    const focusedTopState = await electronApp.evaluate(() => {
      const wm = process.mainModule.require('./src/main/windows/WindowManager');
      return {
        focused: Boolean(wm.settingsWindow?.isFocused?.()),
        alwaysOnTop: Boolean(wm.settingsWindow?.isAlwaysOnTop?.()),
        mainAlwaysOnTop: Boolean(wm.mainWindow?.isAlwaysOnTop?.()),
      };
    });
    expect(focusedTopState.mainAlwaysOnTop).toBe(true);
    expect(focusedTopState.alwaysOnTop).toBe(focusedTopState.focused);

    // Tab 1 active & zero vertical overflow
    await expect(settingsWindow.locator('#tab-appearance')).toHaveAttribute('aria-selected', 'true');
    const tab1Overflow = await settingsWindow.evaluate(() => {
      const panel = document.getElementById('panel-appearance');
      return panel.scrollHeight > panel.clientHeight;
    });
    expect(tab1Overflow).toBe(false);

    // Computed styles on Appearance controls must reflect Good Omens claret/gold rather than Qijiu jade-green
    const appearanceStyles = await settingsWindow.evaluate(() => {
      const skinBtn = getComputedStyle(document.getElementById('settings-open-skin-button'));
      const switchTrack = getComputedStyle(document.querySelector('#window-awareness-switch .settings-switch-track'));
      return {
        skinBtnBg: skinBtn.backgroundImage,
        skinBtnBorder: skinBtn.borderColor,
        switchBg: switchTrack.backgroundImage,
        switchBorder: switchTrack.borderColor,
      };
    });
    for (const value of [
      appearanceStyles.skinBtnBg,
      appearanceStyles.skinBtnBorder,
      appearanceStyles.switchBg,
      appearanceStyles.switchBorder,
    ]) {
      expect(value).not.toContain('110, 198, 160');
      expect(value).not.toContain('61, 139, 107');
    }

    // The scale readout must actually render with the bundled Cinzel face in every locale.
    // A computed font-family check would still pass if the font failed to load and fell back.
    const cdp = await settingsWindow.context().newCDPSession(settingsWindow);
    await cdp.send('DOM.enable');
    await cdp.send('CSS.enable');
    const scaleReadoutFonts = async () => {
      await settingsWindow.evaluate(() => document.fonts.ready);
      const { root } = await cdp.send('DOM.getDocument');
      const { nodeId } = await cdp.send('DOM.querySelector', { nodeId: root.nodeId, selector: '#scale-current-value' });
      const { fonts } = await cdp.send('CSS.getPlatformFontsForNode', { nodeId });
      return fonts.map((font) => font.familyName);
    };
    expect(await scaleReadoutFonts()).toEqual(['Cinzel']);

    // Keyboard ArrowRight -> Companion tab & zero overflow
    await settingsWindow.locator('#tab-appearance').focus();
    await settingsWindow.keyboard.press('ArrowRight');
    await expect(settingsWindow.locator('#tab-companion')).toHaveAttribute('aria-selected', 'true');
    const tab2Overflow = await settingsWindow.evaluate(() => {
      const panel = document.getElementById('panel-companion');
      return panel.scrollHeight > panel.clientHeight;
    });
    expect(tab2Overflow).toBe(false);

    // Keyboard End -> System tab & zero overflow
    await settingsWindow.keyboard.press('End');
    await expect(settingsWindow.locator('#tab-system')).toHaveAttribute('aria-selected', 'true');
    const tab3Overflow = await settingsWindow.evaluate(() => {
      const panel = document.getElementById('panel-system');
      return panel.scrollHeight > panel.clientHeight;
    });
    expect(tab3Overflow).toBe(false);

    // Verify zero vertical overflow across en and ja locales on every tab as well
    for (const locale of ['en', 'ja']) {
      await settingsWindow.locator('#tab-system').click();
      await settingsWindow.locator(`#locale-buttons button[data-locale="${locale}"]`).click();
      await expect.poll(
        () => settingsWindow.evaluate(() => document.documentElement.dataset.locale || document.documentElement.lang),
        { message: `locale should switch to ${locale}` },
      ).toBe(locale);

      for (const [tabId, panelId] of [
        ['tab-appearance', 'panel-appearance'],
        ['tab-companion', 'panel-companion'],
        ['tab-system', 'panel-system'],
      ]) {
        await settingsWindow.locator(`#${tabId}`).click();
        await expect(settingsWindow.locator(`#${tabId}`)).toHaveAttribute('aria-selected', 'true');
        const hasOverflow = await settingsWindow.evaluate(
          (id) => {
            const panel = document.getElementById(id);
            return panel.scrollHeight > panel.clientHeight;
          },
          panelId,
        );
        expect(hasOverflow, `${locale} ${panelId} should not overflow vertically`).toBe(false);
      }
      await settingsWindow.locator('#tab-appearance').click();
      expect(await scaleReadoutFonts(), `${locale} scale readout should render in Cinzel`).toEqual(['Cinzel']);
    }
    await cdp.detach();

    // Escape keydown closes the settings window cleanly
    const closedPromise = settingsWindow.waitForEvent('close', { timeout: 10000 });
    await settingsWindow.keyboard.down('Escape');
    await closedPromise;
    expect(settingsWindow.isClosed()).toBe(true);
  });

  test('opening skin selector from settings restores focus to the trigger button on close', async () => {
    const [settingsWindow] = await Promise.all([
      electronApp.waitForEvent('window', { timeout: 15000 }),
      electronApp.evaluate(async ({ app }) => {
        app.openSettingsForQA('appearance');
      }),
    ]);
    await settingsWindow.waitForLoadState('load', { timeout: 15000 });
    await settingsWindow.waitForTimeout(250);

    const [selectorWindow] = await Promise.all([
      electronApp.waitForEvent('window', { timeout: 15000 }),
      settingsWindow.locator('#settings-open-skin-button').click(),
    ]);
    await selectorWindow.waitForLoadState('load', { timeout: 15000 });
    await selectorWindow.waitForTimeout(250);

    const closedPromise = selectorWindow.waitForEvent('close', { timeout: 10000 });
    await selectorWindow.locator('#skin-selector-cancel').click();
    await closedPromise;
    expect(selectorWindow.isClosed()).toBe(true);

    await expect.poll(
      () => settingsWindow.evaluate(() => document.activeElement?.id || null),
      { message: 'closing skin selector launched from settings should restore focus to #settings-open-skin-button' },
    ).toBe('settings-open-skin-button');
  });

  test('scale fill ends at the real UA thumb center away from the midpoint', async () => {
    const [settingsWindow] = await Promise.all([
      electronApp.waitForEvent('window', { timeout: 15000 }),
      electronApp.evaluate(async ({ app }) => {
        app.openSettingsForQA('appearance');
      }),
    ]);
    await settingsWindow.waitForLoadState('load', { timeout: 15000 });
    await expect(settingsWindow.locator('#settings-current-skin-name')).not.toHaveText('');
    await settingsWindow.evaluate(async () => {
      await Promise.allSettled(document.getAnimations({ subtree: true }).map((a) => a.finished));
    });

    const alignment = await settingsWindow.evaluate(() => {
      const slider = document.getElementById('scale-slider');
      slider.value = '130';
      slider.dispatchEvent(new Event('input', { bubbles: true }));

      const style = getComputedStyle(slider);
      const fillValue = slider.style.getPropertyValue('--scale-fill');
      const host = document.createElement('div');
      host.style.cssText = `position: fixed; left: -10000px; top: 0; width: ${slider.clientWidth}px; margin: 0; padding: 0; border: 0; box-sizing: content-box; visibility: hidden;`;
      const fill = document.createElement('div');
      fill.style.cssText = 'width: var(--scale-fill); height: 1px; box-sizing: content-box;';
      fill.style.setProperty('--scale-fill', fillValue);
      host.appendChild(fill);
      document.body.appendChild(host);
      const fillWidth = fill.getBoundingClientRect().width;
      host.remove();

      const rect = slider.getBoundingClientRect();
      const borderLeft = Number.parseFloat(style.borderLeftWidth) || 0;

      // Arm the probe: fine step so Blink does not snap, and swallow the click's input/change
      // so the commit IPC snapshot cannot reset step/value before we read the raw hit value.
      window.__scaleFillHit = null;
      slider.step = '0.1';
      slider.value = '100';
      slider.addEventListener('input', (e) => {
        window.__scaleFillHit = { value: Number(e.target.value), step: e.target.step };
        e.stopImmediatePropagation();
      }, { capture: true, once: true });
      slider.addEventListener('change', (e) => {
        e.stopImmediatePropagation();
      }, { capture: true, once: true });

      return {
        backgroundOrigin: style.backgroundOrigin,
        fillValue,
        paintedFillClientX: rect.left + borderLeft + fillWidth,
        centerY: rect.top + rect.height / 2,
      };
    });
    expect(alignment.fillValue).toBe('calc(80% - 5.4px)');
    expect(alignment.backgroundOrigin).toContain('padding-box');

    // Hit-test the painted fill edge through Blink's real range track/thumb layout.
    await settingsWindow.mouse.click(alignment.paintedFillClientX, alignment.centerY);
    const hit = await settingsWindow.evaluate(() => window.__scaleFillHit);
    expect(hit).not.toBeNull();
    expect(hit.step).toBe('0.1');
    expect(Math.abs(hit.value - 130), `hit=${hit.value}`).toBeLessThanOrEqual(0.5);

    const closedPromise = settingsWindow.waitForEvent('close', { timeout: 10000 });
    await settingsWindow.locator('#settings-close').click();
    await closedPromise;
  });

  for (const locale of ['zh', 'en', 'ja']) {
    test(`all 3 tabs fit without horizontal or vertical scroll overflow (${locale})`, async () => {
      await appWindow.evaluate(async (nextLocale) => {
        await window.electronAPI.setLocale(nextLocale);
      }, locale);

      const [settingsWindow] = await Promise.all([
        electronApp.waitForEvent('window', { timeout: 15000 }),
        electronApp.evaluate(async ({ app }) => {
          app.openSettingsForQA('appearance');
        }),
      ]);
      await settingsWindow.waitForLoadState('load', { timeout: 15000 });
      await expect(settingsWindow.locator('html')).toHaveAttribute('data-locale', locale);
      await settingsWindow.waitForTimeout(200);

      for (const tabId of ['appearance', 'companion', 'system']) {
        await settingsWindow.locator(`#tab-${tabId}`).click();
        await expect(settingsWindow.locator(`#tab-${tabId}`)).toHaveAttribute('aria-selected', 'true');
        const metrics = await settingsWindow.evaluate((activeTabId) => {
          const doc = document.documentElement;
          const panel = document.getElementById(`panel-${activeTabId}`);
          return {
            docOverflowX: doc.scrollWidth > doc.clientWidth,
            docOverflowY: doc.scrollHeight > doc.clientHeight,
            panelOverflowX: panel.scrollWidth > panel.clientWidth,
            panelOverflowY: panel.scrollHeight > panel.clientHeight,
            scrollWidth: panel.scrollWidth,
            clientWidth: panel.clientWidth,
            scrollHeight: panel.scrollHeight,
            clientHeight: panel.clientHeight,
          };
        }, tabId);
        expect(metrics, `${locale} ${tabId}`).toMatchObject({
          docOverflowX: false,
          docOverflowY: false,
          panelOverflowX: false,
          panelOverflowY: false,
        });
      }

      const closedPromise = settingsWindow.waitForEvent('close', { timeout: 10000 });
      await settingsWindow.locator('#settings-close').click();
      await closedPromise;
    });
  }
});
