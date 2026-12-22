const { dialog } = require('electron');
const fs = require('fs');

let logStream = null;
let currentFilePath = null;

function escapeCsvCell(value) {
  const str = String(value ?? '');
  if (str.includes(',') || str.includes('"') || str.includes('\n') || str.includes('\r')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

const LoggerService = {
  start: async () => {
    // If already logging, stop first
    if (logStream) {
      logStream.end();
      logStream = null;
    }

    const { canceled, filePath } = await dialog.showSaveDialog({
      title: 'Save Log File',
      defaultPath: `ModScan_Log_${new Date().getFullYear()}-${(new Date().getMonth()+1).toString().padStart(2, '0')}-${new Date().getDate().toString().padStart(2, '0')}_${new Date().getHours().toString().padStart(2, '0')}-${new Date().getMinutes().toString().padStart(2, '0')}.csv`,
      filters: [
        { name: 'CSV Files', extensions: ['csv'] }
      ]
    });

    if (canceled || !filePath) {
      return { success: false, cancelled: true };
    }

    try {
      logStream = fs.createWriteStream(filePath, { flags: 'w' });
      currentFilePath = filePath;
      
      // Write Header
      const header = 'Timestamp,ReadableDate,ReadableTime,CardName,SlaveID,FunctionCode,Address,RegisterAlias,DecodeFormat,RawValue,DecodedValue,ScaledValue,Unit,DisplayValue\n';
      logStream.write(header);

      return { success: true, filePath };
    } catch (error) {
      return { success: false, error: error.message };
    }
  },

  log: async (entries) => {
    if (!logStream) return { success: false, error: 'No active log session' };

    try {
      // entries is an array of LogEntry objects
      let chunk = '';
      for (const entry of entries) {
        const date = new Date(entry.timestamp);
        const dateStr = Number.isNaN(date.getTime()) ? '' : date.toLocaleDateString();
        const timeStr = Number.isNaN(date.getTime()) ? '' : date.toLocaleTimeString();

        chunk += [
          entry.timestamp,
          dateStr,
          timeStr,
          entry.cardName || '',
          entry.slaveId,
          entry.fc,
          entry.address,
          entry.registerAlias || '',
          entry.decodeFormat || 'raw',
          entry.value,
          entry.decodedValue ?? '',
          entry.scaledValue ?? '',
          entry.unit || '',
          entry.displayValue ?? '',
        ]
          .map(escapeCsvCell)
          .join(',') + '\n';
      }

      logStream.write(chunk);
      return { success: true };
    } catch (error) {
      return { success: false, error: error.message };
    }
  },

  stop: async () => {
    if (logStream) {
      return new Promise((resolve) => {
        logStream.end(() => {
          logStream = null;
          const savedPath = currentFilePath;
          currentFilePath = null;
          resolve({ success: true, filePath: savedPath });
        });
      });
    }
    return { success: true, filePath: null }; // Already stopped
  }
};

function registerLoggerHandlers(ipcMain) {
  ipcMain.handle('logger:start', async () => {
    return LoggerService.start();
  });

  ipcMain.handle('logger:log', async (event, entries) => {
    return LoggerService.log(entries);
  });

  ipcMain.handle('logger:stop', async () => {
    return LoggerService.stop();
  });
}

module.exports = { registerLoggerHandlers, LoggerService };
