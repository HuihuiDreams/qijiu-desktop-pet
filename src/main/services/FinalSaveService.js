/**
 * src/main/services/FinalSaveService.js
 * 退出前最终保存协议：向渲染进程请求最后一次状态保存，等待其 ack 或超时，
 * 再放行主窗口真正关闭，降低异常退出造成的数据丢失。
 */
const { ipcMain } = require('electron');

let finalSaveRequestId = 0;
const FINAL_SAVE_TIMEOUT_MS = 2500;

function requestRendererFinalSave(win) {
  if (!win || win.isDestroyed() || !win.webContents || win.webContents?.isDestroyed?.()) {
    return Promise.resolve(false);
  }

  const targetWebContents = win.webContents;

  return new Promise((resolve) => {
    const requestId = ++finalSaveRequestId;
    let settled = false;

    const cleanup = () => {
      clearTimeout(timeout);
      ipcMain.removeListener('save-before-quit-complete', handleComplete);
      win.removeListener?.('closed', handleAbort);
      targetWebContents.removeListener?.('render-process-gone', handleAbort);
    };

    const settle = (success) => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(Boolean(success));
    };

    const handleAbort = () => {
      settle(false);
    };

    const handleComplete = (event, completedRequestId, success) => {
      if (event.sender !== targetWebContents || completedRequestId !== requestId) return;
      settle(success);
    };

    const timeout = setTimeout(() => {
      console.warn('Timed out waiting for renderer final save.');
      settle(false);
    }, FINAL_SAVE_TIMEOUT_MS);

    ipcMain.on('save-before-quit-complete', handleComplete);
    win.once?.('closed', handleAbort);
    targetWebContents.once?.('render-process-gone', handleAbort);
    try {
      targetWebContents.send('save-before-quit', requestId);
    } catch {
      settle(false);
    }
  });
}

function installFinalSaveBeforeClose(win) {
  let allowClose = false;
  let finalSaveInProgress = false;

  win.on('close', (event) => {
    if (allowClose) return;

    event.preventDefault();
    if (finalSaveInProgress) return;

    finalSaveInProgress = true;
    requestRendererFinalSave(win).finally(() => {
      allowClose = true;
      finalSaveInProgress = false;
      if (!win.isDestroyed()) {
        win.close();
      }
    });
  });
}

module.exports = {
  requestRendererFinalSave,
  installFinalSaveBeforeClose,
};
