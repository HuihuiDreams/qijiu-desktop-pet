const { test, expect } = require('@playwright/test');
const { launchApp, closeApp } = require('./helpers/electron');

test('Japanese locale applies the bundled display and body fonts', async () => {
  let electronApp;
  let userDataDir;

  try {
    ({ electronApp, userDataDir } = await launchApp());
    const window = await electronApp.firstWindow();
    await window.waitForLoadState('domcontentloaded');

    const localeUpdate = await window.evaluate(async () => {
      let unsubscribe = () => {};
      const localeChanged = new Promise((resolve) => {
        unsubscribe = window.electronAPI.onLocaleChange((locale) => {
          if (locale === 'ja') resolve(locale);
        });
      });
      const result = await window.electronAPI.setLocale('ja');
      if (!result?.success) {
        unsubscribe();
        return { result, changedLocale: null };
      }
      const changedLocale = await localeChanged;
      unsubscribe();
      return { result, changedLocale };
    });

    expect(localeUpdate.result).toEqual({ success: true, locale: 'ja' });
    expect(localeUpdate.changedLocale).toBe('ja');
    await expect.poll(
      () => window.evaluate(() => document.documentElement.lang),
      { message: 'locale-changed should update the document language' },
    ).toBe('ja');

    const fonts = await window.evaluate(() => {
      const rootStyle = getComputedStyle(document.documentElement);
      return {
        display: rootStyle.getPropertyValue('--font-display'),
        body: getComputedStyle(document.body).fontFamily,
      };
    });

    expect(fonts.display).toContain('Yuji Syuku');
    expect(fonts.body).toContain('Shippori Mincho');
  } finally {
    await closeApp(electronApp, userDataDir);
  }
});

test('English locale applies bundled Charm display and Cormorant Garamond numeric fonts', async () => {
  let electronApp;
  let userDataDir;

  try {
    ({ electronApp, userDataDir } = await launchApp());
    const window = await electronApp.firstWindow();
    await window.waitForLoadState('domcontentloaded');

    const localeUpdate = await window.evaluate(async () => {
      let unsubscribe = () => {};
      const localeChanged = new Promise((resolve) => {
        unsubscribe = window.electronAPI.onLocaleChange((locale) => {
          if (locale === 'en') resolve(locale);
        });
      });
      const result = await window.electronAPI.setLocale('en');
      if (!result?.success) {
        unsubscribe();
        return { result, changedLocale: null };
      }
      const changedLocale = await localeChanged;
      unsubscribe();
      return { result, changedLocale };
    });

    expect(localeUpdate.result).toEqual({ success: true, locale: 'en' });
    expect(localeUpdate.changedLocale).toBe('en');
    await expect.poll(
      () => window.evaluate(() => document.documentElement.lang),
      { message: 'locale-changed should update the document language' },
    ).toBe('en');

    const fonts = await window.evaluate(async () => {
      const [charmFaces, cormorantFaces] = await Promise.all([
        document.fonts.load("400 16px 'Charm'"),
        document.fonts.load("600 16px 'Cormorant Garamond'"),
      ]);
      const rootStyle = getComputedStyle(document.documentElement);
      return {
        display: rootStyle.getPropertyValue('--font-display'),
        numeric: rootStyle.getPropertyValue('--font-numeric'),
        charmLoadedCount: charmFaces.filter((face) => face.status === 'loaded').length,
        cormorantLoadedCount: cormorantFaces.filter((face) => face.status === 'loaded').length,
      };
    });

    expect(fonts.display).toContain('Charm');
    expect(fonts.numeric).toContain('Cormorant Garamond');
    expect(fonts.charmLoadedCount).toBeGreaterThan(0);
    expect(fonts.cormorantLoadedCount).toBeGreaterThan(0);
  } finally {
    await closeApp(electronApp, userDataDir);
  }
});
