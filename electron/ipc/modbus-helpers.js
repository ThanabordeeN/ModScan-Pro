/**
 * Shared Modbus utility functions used by modbus.js and dashboard-poller.js
 */

async function connectClient(client, config) {
  if (config.type === 'tcp') {
    if (!config.tcpIp || !config.tcpPort) {
      throw new Error('TCP IP and Port are required');
    }
    await client.connectTCP(config.tcpIp, { port: config.tcpPort, family: 4 });
  } else {
    if (!config.port) {
      throw new Error('Serial Port is required');
    }
    await client.connectRTUBuffered(config.port, {
      baudRate: config.baudRate || 9600,
      dataBits: config.dataBits || 8,
      stopBits: config.stopBits || 1,
      parity: config.parity || 'none',
    });
  }
}

function getErrorMessage(error) {
  const msg = error.message || '';
  if (msg.includes('Timed out')) {
    return 'Connection Timed Out. Check if device is powered on and parameters (Baud Rate, ID) are correct.';
  }
  if (msg.includes('Port Not Open')) {
    return 'Port Not Open. Please check if the Serial Port is available and not used by another program.';
  }
  if (msg.includes('ECONNREFUSED')) {
    return 'Connection Refused. Check if the Modbus TCP Server ip/port is correct and reachable.';
  }
  if (msg.includes('EHOSTUNREACH')) {
    return 'Host Unreachable. Check if the device IP address is correct and on the same network subnet.';
  }
  if (msg.includes('CRC error')) {
    return 'CRC Error. Communication noise or incorrect Baud Rate/Parity settings.';
  }
  return msg || 'Unknown Error';
}

/**
 * Extract Modbus exception metadata from an error thrown by modbus-serial.
 * modbus-serial throws errors with a `modbusCode` property for exception responses.
 *
 * @param {Error} error
 * @param {number} [_originalFunctionCode]
 * @returns {{ isException: boolean, exceptionCode?: number, exceptionName?: string }}
 */
function extractExceptionInfo(error, _originalFunctionCode) {
  if (!error) return { isException: false };

  // modbus-serial structured: error.modbusCode contains the exception code
  if (typeof error.modbusCode === 'number') {
    const code = error.modbusCode;
    const names = {
      1: 'Illegal Function',
      2: 'Illegal Data Address',
      3: 'Illegal Data Value',
      4: 'Slave Device Failure',
      5: 'Acknowledge',
      6: 'Slave Device Busy',
      8: 'Memory Parity Error',
      10: 'Gateway Path Unavailable',
      11: 'Gateway Target Device Failed to Respond',
    };
    return {
      isException: true,
      exceptionCode: code,
      exceptionName: names[code] || `Unknown Exception 0x${code.toString(16).toUpperCase()}`,
    };
  }

  // Parse from message string: "Modbus exception X"
  const msg = error.message || '';
  const match = msg.match(/Modbus exception (\d+)/i);
  if (match) {
    const code = parseInt(match[1], 10);
    return {
      isException: true,
      exceptionCode: code,
      exceptionName: `Exception 0x${code.toString(16).toUpperCase()}`,
    };
  }

  return { isException: false };
}

function bufferToHex(buf) {
  if (!buf) return '';
  if (typeof buf === 'string') return buf;
  const arr = buf instanceof Uint8Array ? buf : Array.isArray(buf) ? buf : null;
  if (!arr) return '';
  return Array.from(arr, (b) => Number(b).toString(16).padStart(2, '0').toUpperCase()).join(' ');
}

function concatUint8Arrays(chunks) {
  if (!Array.isArray(chunks) || chunks.length === 0) return new Uint8Array(0);
  let total = 0;
  for (const c of chunks) total += c?.length || 0;
  const out = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    if (c && c.length) {
      out.set(c, offset);
      offset += c.length;
    }
  }
  return out;
}

function isTransportError(error) {
  if (!error) return false;
  if (typeof error.modbusCode === 'number') return false;
  const msg = String(error.message || '').toLowerCase();
  if (/modbus exception \d+/i.test(msg)) return false;
  return (
    msg.includes('port not open') ||
    msg.includes('econnrefused') ||
    msg.includes('econnreset') ||
    msg.includes('epipe') ||
    msg.includes('ehostunreach') ||
    msg.includes('etimedout') ||
    msg.includes('closed') ||
    msg.includes('disconnected')
  );
}

function diagnoseFrameFailure({ ok, error, txHex, rxHex, isException, exceptionCode }) {
  if (ok) return 'Healthy transaction';
  if (isException) {
    if (exceptionCode === 1) return 'Device replied Exception 01 (Illegal Function) — bus wiring OK; check FC03 vs FC04';
    if (exceptionCode === 2) return 'Device replied Exception 02 (Illegal Data Address) — bus wiring OK; check 0-based vs 40001 offset or read quantity';
    if (exceptionCode === 3) return 'Device replied Exception 03 (Illegal Data Value) — write value or register count rejected';
    return `Device replied Modbus Exception ${exceptionCode} — communication OK, verify request parameters`;
  }
  const msg = String(error || '').toLowerCase();
  if (msg.includes('crc')) {
    return 'CRC mismatch with RX noise — check 120Ω termination, RS-485 A/B shield, or baud/parity';
  }
  if (!rxHex || rxHex.length === 0) {
    if (txHex) {
      return 'TX sent with 0 RX bytes — check RS-485 A/B polarity, Slave ID, Baud/Parity, or device power';
    }
    return 'Timeout before frame transmission — check port availability or TCP IP/port';
  }
  return 'Partial RX bytes received before timeout — check inter-frame turnaround delay or noisy RS-485 bus';
}

module.exports = {
  connectClient,
  getErrorMessage,
  extractExceptionInfo,
  bufferToHex,
  concatUint8Arrays,
  isTransportError,
  diagnoseFrameFailure,
};
