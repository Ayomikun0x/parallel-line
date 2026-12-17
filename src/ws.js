'use strict';
/** Minimal RFC6455 WebSocket server (zero dependencies).
 *  Supports text frames, ping/pong, close, fragmentation assembly.
 *  Enough for Twilio Conversation Relay; swap for `ws` package if preferred. */
const crypto = require('crypto');

function acceptKey(key) {
  return crypto.createHash('sha1').update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
}
function encodeFrame(text) {
  const payload = Buffer.from(text);
  const len = payload.length;
  let header;
  if (len < 126) { header = Buffer.from([0x81, len]); }
  else if (len < 65536) { header = Buffer.alloc(4); header[0] = 0x81; header[1] = 126; header.writeUInt16BE(len, 2); }
  else { header = Buffer.alloc(10); header[0] = 0x81; header[1] = 127; header.writeBigUInt64BE(BigInt(len), 2); }
  return Buffer.concat([header, payload]);
}

function handleUpgrade(req, socket, onMessage, onClose) {
  const key = req.headers['sec-websocket-key'];
  if (!key) { socket.destroy(); return null; }
  socket.write(
    'HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n' +
    `Sec-WebSocket-Accept: ${acceptKey(key)}\r\n\r\n`);
  let buf = Buffer.alloc(0); let fragments = [];
  const api = {
    send: text => { try { socket.write(encodeFrame(text)); } catch {} },
    close: () => { try { socket.end(Buffer.from([0x88, 0])); } catch {} },
  };
  socket.on('data', chunk => {
    buf = Buffer.concat([buf, chunk]);
    while (buf.length >= 2) {
      const fin = (buf[0] & 0x80) !== 0, opcode = buf[0] & 0x0f;
      const masked = (buf[1] & 0x80) !== 0;
      let len = buf[1] & 0x7f, offset = 2;
      if (len === 126) { if (buf.length < 4) return; len = buf.readUInt16BE(2); offset = 4; }
      else if (len === 127) { if (buf.length < 10) return; len = Number(buf.readBigUInt64BE(2)); offset = 10; }
      const maskLen = masked ? 4 : 0;
      if (buf.length < offset + maskLen + len) return;
      let payload = buf.subarray(offset + maskLen, offset + maskLen + len);
      if (masked) {
        const mask = buf.subarray(offset, offset + 4);
        payload = Buffer.from(payload.map((b, i) => b ^ mask[i % 4]));
      }
      buf = buf.subarray(offset + maskLen + len);
      if (opcode === 0x8) { api.close(); onClose && onClose(); return; }
      if (opcode === 0x9) { try { socket.write(Buffer.from([0x8a, 0])); } catch {} continue; }
      if (opcode === 0x1 || opcode === 0x0) {
        fragments.push(payload);
        if (fin) { const msg = Buffer.concat(fragments).toString('utf8'); fragments = []; onMessage(msg, api); }
      }
    }
  });
  socket.on('close', () => onClose && onClose());
  socket.on('error', () => {});
  return api;
}
module.exports = { handleUpgrade };
