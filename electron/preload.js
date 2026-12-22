const { contextBridge, ipcRenderer } = require('electron');

// Extract windowId from command line arguments
const windowIdArg = process.argv.find(arg => arg.startsWith('--window-id='));
const windowId = windowIdArg ? windowIdArg.split('=')[1] : 'default';

// Expose protected methods that allow the renderer process to use
// the ipcRenderer without exposing the entire object
contextBridge.exposeInMainWorld('electronAPI', {
  // Window ID for this renderer
  windowId,

  // Window management
  window: {
    openNew: (projectFilePath) => ipcRenderer.invoke('window:new', projectFilePath),
    setTitle: (title) => ipcRenderer.invoke('window:set-title', title),
  },

  // Serial port operations
  serial: {
    listPorts: () => ipcRenderer.invoke('serial:list-ports'),
  },

  // Modbus operations
  modbus: {
    scan: (config) => ipcRenderer.invoke('modbus:scan', { ...config, _windowId: windowId }),
    scanCancel: () => ipcRenderer.invoke('modbus:scan-cancel', windowId),
    onScanProgress: (callback) => ipcRenderer.on(`modbus:scan-progress:${windowId}`, (_event, value) => callback(value)),
    removeScanProgress: () => ipcRenderer.removeAllListeners(`modbus:scan-progress:${windowId}`),
    onScanFound: (callback) => ipcRenderer.on(`modbus:scan-found:${windowId}`, (_event, device) => callback(device)),
    removeScanFound: () => ipcRenderer.removeAllListeners(`modbus:scan-found:${windowId}`),
    read: (config) => ipcRenderer.invoke('modbus:read', config),
    write: (config) => ipcRenderer.invoke('modbus:write', config),
    readBatch: (config) => ipcRenderer.invoke('modbus:read-batch', config),
    changeAddress: (config) => ipcRenderer.invoke('modbus:change-address', config),
    dashboardStart: (config) => ipcRenderer.invoke('modbus:dashboard-start', windowId, config),
    dashboardStop: () => ipcRenderer.invoke('modbus:dashboard-stop', windowId),
    dashboardUpdate: (config) => ipcRenderer.invoke('modbus:dashboard-update', windowId, config),
    dashboardStatus: () => ipcRenderer.invoke('modbus:dashboard-status', windowId),
  },

  // Tunnel operations
  tunnel: {
    control: (data) => ipcRenderer.invoke('tunnel:control', data),
    status: () => ipcRenderer.invoke('tunnel:status'),
    login: (data) => ipcRenderer.invoke('tunnel:login', data),
  },

  // Logger operations
  logger: {
    start: () => ipcRenderer.invoke('logger:start'),
    log: (entries) => ipcRenderer.invoke('logger:log', entries),
    stop: () => ipcRenderer.invoke('logger:stop'),
  },

  // Project operations
  project: {
    save: (data) => ipcRenderer.invoke('project:save', data),
    load: () => ipcRenderer.invoke('project:load'),
    loadPath: (filePath) => ipcRenderer.invoke('project:load-path', filePath),
    recent: () => ipcRenderer.invoke('project:recent'),
  },

  // Update operations
  update: {
    check: () => ipcRenderer.invoke('update:check'),
    download: () => ipcRenderer.invoke('update:download'),
    install: () => ipcRenderer.invoke('update:install'),
    onStatus: (callback) => ipcRenderer.on('update:status', (_event, value) => callback(value)),
    onProgress: (callback) => ipcRenderer.on('update:progress', (_event, value) => callback(value)),
    removeListeners: () => {
      ipcRenderer.removeAllListeners('update:status');
      ipcRenderer.removeAllListeners('update:progress');
    },
  },

  // Diagnostic operations
  diagnostic: {
    getErrors: (limit) => ipcRenderer.invoke('diagnostic:get-errors', limit),
    getActions: (limit) => ipcRenderer.invoke('diagnostic:get-actions', limit),
    getFrames: (limit) => ipcRenderer.invoke('diagnostic:get-frames', limit),
    getInfo: () => ipcRenderer.invoke('diagnostic:get-info'),
    clearErrors: () => ipcRenderer.invoke('diagnostic:clear-errors'),
    clearActions: () => ipcRenderer.invoke('diagnostic:clear-actions'),
    clearFrames: () => ipcRenderer.invoke('diagnostic:clear-frames'),
    exportBundle: (options) => ipcRenderer.invoke('diagnostic:export-bundle', options),
    submitFeedback: (feedback) => ipcRenderer.invoke('diagnostic:submit-feedback', feedback),
  },

  // Automation & live UI control bridge
  automation: {
    onCommand: (callback) => {
      const listener = (_event, command) => callback(command);
      ipcRenderer.on('automation:command', listener);
      return () => ipcRenderer.removeListener('automation:command', listener);
    },
    removeCommandListeners: () => ipcRenderer.removeAllListeners('automation:command'),
    sendCommandResult: (message) => ipcRenderer.send('automation:command-result', message),
    syncState: (state) => ipcRenderer.send('automation:sync-state', state),
    emitEvent: (eventName, data) => ipcRenderer.send('automation:emit-event', { eventName, data }),
    saveOutput: (filePath, content, encoding = 'utf8') =>
      ipcRenderer.invoke('automation:save-output', { filePath, content, encoding }),
    getAuthConfig: () => ipcRenderer.invoke('automation:get-auth-config'),
    generateApiKey: () => ipcRenderer.invoke('automation:generate-api-key'),
    clearApiKey: () => ipcRenderer.invoke('automation:clear-api-key'),
  },

  // Utility
  isElectron: true,
});
