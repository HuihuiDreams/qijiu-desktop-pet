'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const electronPath = require('electron');
const { _electron: electron } = require('@playwright/test');

const projectRoot = path.resolve(__dirname, '../../..');

/**
 * Launch the Electron app with an isolated userData directory.
 * Returns { electronApp, userDataDir }.
 * Always call closeApp() in an afterEach/finally to clean up.
 */
async function launchApp() {
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'desktop-pet-e2e-'));

  const launchEnv = {
    ...process.env,
    DESKTOP_PET_USER_DATA_DIR: userDataDir,
    ELECTRON_ENABLE_LOGGING: '0',
  };
  // Prevent Electron from running as Node when launched by Playwright
  delete launchEnv.ELECTRON_RUN_AS_NODE;

  const executablePath = electronPath;

  const electronApp = await electron.launch({
    executablePath,
    args: [
      `--user-data-dir=${userDataDir}`,
      '--disable-gpu',
      '--disable-dev-shm-usage',
      '--no-sandbox',
      '.',
    ],
    cwd: projectRoot,
    env: launchEnv,
    timeout: 30000,
  });

  return { electronApp, userDataDir };
}

/**
 * Close the Electron app and remove the temporary userData directory.
 */
async function closeApp(electronApp, userDataDir) {
  if (electronApp) {
    let testInfo = null;
    try {
      testInfo = require('@playwright/test').test.info();
    } catch {
      testInfo = null;
    }

    if (testInfo && testInfo.status !== testInfo.expectedStatus) {
      try {
        const windows = electronApp.windows();
        for (let index = 0; index < windows.length; index += 1) {
          const win = windows[index];
          try {
            if (win.isClosed()) continue;
            const screenshotPath = testInfo.outputPath(`failure-window-${index}.png`);
            await win.screenshot({ path: screenshotPath, timeout: 5000 });
            await testInfo.attach(`failure-window-${index}`, {
              path: screenshotPath,
              contentType: 'image/png',
            });
          } catch {
            // Ignore per-window capture failures so app shutdown and cleanup always run
          }
        }
      } catch {
        // Ignore window enumeration errors if the app already exited
      }
    }

    try {
      // Gracefully quit to avoid macOS "unexpected exit" crash reporter dialogs
      await electronApp.evaluate(({ app }) => {
        app.quit();
      });
    } catch (e) {
      // Ignore errors if already closed
    }
    await electronApp.close().catch(() => {});
  }
  if (userDataDir) {
    fs.rmSync(userDataDir, { recursive: true, force: true });
  }
}



module.exports = { launchApp, closeApp };
