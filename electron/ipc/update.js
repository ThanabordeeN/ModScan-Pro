const { app, BrowserWindow } = require('electron');
const { autoUpdater } = require('electron-updater');
const logger = require('../logger');

// Enable automatic download and install-on-quit when updates are available
autoUpdater.autoDownload = true;
autoUpdater.autoInstallOnAppQuit = true;
autoUpdater.logger = logger;

let activeDownloadVersion = null;
let emittedDownloading = false;

/**
 * Register Update IPC handlers
 * @param {import('electron').IpcMain} ipcMain
 */
function registerUpdateHandlers(ipcMain) {
  const sendToWindows = (channel, data) => {
    const windows = BrowserWindow.getAllWindows();
    windows.forEach((win) => {
      if (!win.isDestroyed()) {
        win.webContents.send(channel, data);
      }
    });
  };

  // Check for updates manually
  ipcMain.handle('update:check', async () => {
    if (!app.isPackaged) {
      sendToWindows('update:status', {
        status: 'not-available',
        version: app.getVersion(),
      });
      return { success: true, devMode: true };
    }

    try {
      emittedDownloading = false;
      const result = await autoUpdater.checkForUpdates();
      return { success: true, result };
    } catch (error) {
      logger.error('Failed to check for updates:', error);
      sendToWindows('update:status', {
        status: 'error',
        error: error.message || 'Update check failed',
      });
      return { success: false, error: error.message };
    }
  });

  // Start or resume downloading the update explicitly
  ipcMain.handle('update:download', async () => {
    try {
      emittedDownloading = true;
      sendToWindows('update:status', {
        status: 'downloading',
        version: activeDownloadVersion || undefined,
      });
      await autoUpdater.downloadUpdate();
      return { success: true };
    } catch (error) {
      logger.error('Failed to download update:', error);
      return { success: false, error: error.message };
    }
  });

  // Quit and install the downloaded update immediately (and relaunch)
  ipcMain.handle('update:install', () => {
    try {
      autoUpdater.quitAndInstall(false, true);
      return { success: true };
    } catch (error) {
      logger.error('Failed to install update:', error);
      return { success: false, error: error.message };
    }
  });

  autoUpdater.on('checking-for-update', () => {
    sendToWindows('update:status', { status: 'checking' });
  });

  autoUpdater.on('update-available', (info) => {
    activeDownloadVersion = info.version || null;
    emittedDownloading = false;
    sendToWindows('update:status', {
      status: autoUpdater.autoDownload ? 'downloading' : 'available',
      version: info.version,
      releaseNotes: info.releaseNotes,
    });
  });

  autoUpdater.on('update-not-available', (info) => {
    activeDownloadVersion = null;
    emittedDownloading = false;
    sendToWindows('update:status', {
      status: 'not-available',
      version: info?.version || app.getVersion(),
    });
  });

  autoUpdater.on('error', (err) => {
    emittedDownloading = false;
    sendToWindows('update:status', {
      status: 'error',
      version: activeDownloadVersion || undefined,
      error: err.message,
    });
  });

  autoUpdater.on('download-progress', (progressObj) => {
    if (!emittedDownloading) {
      emittedDownloading = true;
      sendToWindows('update:status', {
        status: 'downloading',
        version: activeDownloadVersion || undefined,
      });
    }
    sendToWindows('update:progress', {
      percent: Math.floor(progressObj.percent),
      bytesPerSecond: progressObj.bytesPerSecond,
      transferred: progressObj.transferred,
      total: progressObj.total,
    });
  });

  autoUpdater.on('update-downloaded', (info) => {
    emittedDownloading = false;
    activeDownloadVersion = info.version || activeDownloadVersion;
    sendToWindows('update:status', {
      status: 'ready',
      version: info.version,
    });
  });
}

module.exports = { registerUpdateHandlers };
