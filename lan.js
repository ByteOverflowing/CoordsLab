const os = require('os');
const { WebSocket, WebSocketServer } = require('ws');

const MAX_PAYLOAD = 1 << 20;
const CONNECT_TIMEOUT_MS = 5000;

/** Local-network transport: one hub (server) plus at most one outgoing connection. */
class Lan {
  constructor(emit) {
    this.emit = emit;
    this.server = null;
    this.port = null;
    this.sockets = new Map();
    this.nextId = 1;
    this.outgoing = null;
  }

  addresses() {
    const found = [];
    for (const list of Object.values(os.networkInterfaces())) {
      for (const info of list ?? []) {
        if (info.family === 'IPv4' && !info.internal) found.push(info.address);
      }
    }
    return found;
  }

  startHub(port) {
    if (this.server) {
      return Promise.resolve({ port: this.port, addresses: this.addresses() });
    }
    return new Promise((resolve, reject) => {
      const server = new WebSocketServer({ port, maxPayload: MAX_PAYLOAD });
      server.once('error', (error) => reject(error));
      server.once('listening', () => {
        this.server = server;
        this.port = port;
        resolve({ port, addresses: this.addresses() });
      });
      server.on('connection', (socket) => this.onConnection(socket));
    });
  }

  onConnection(socket) {
    const id = this.nextId;
    this.nextId += 1;
    this.sockets.set(id, socket);
    this.emit('lan:hub-event', { type: 'connect', id });
    socket.on('message', (data) => {
      try {
        this.emit('lan:hub-event', { type: 'message', id, msg: JSON.parse(data.toString()) });
      } catch {
        // Ignore malformed frames.
      }
    });
    socket.on('close', () => {
      this.sockets.delete(id);
      this.emit('lan:hub-event', { type: 'close', id });
    });
    socket.on('error', () => socket.terminate());
  }

  stopHub() {
    if (!this.server) return;
    for (const socket of this.sockets.values()) socket.terminate();
    this.sockets.clear();
    this.server.close();
    this.server = null;
    this.port = null;
  }

  hubSend(target, msg) {
    const data = JSON.stringify(msg);
    const ids = target === 'all' ? [...this.sockets.keys()] : Array.isArray(target) ? target : [target];
    for (const id of ids) {
      const socket = this.sockets.get(id);
      if (socket && socket.readyState === WebSocket.OPEN) socket.send(data);
    }
  }

  kick(id) {
    this.sockets.get(id)?.terminate();
  }

  connect(url) {
    this.disconnect();
    return new Promise((resolve, reject) => {
      const socket = new WebSocket(url, { maxPayload: MAX_PAYLOAD, handshakeTimeout: CONNECT_TIMEOUT_MS });
      let opened = false;
      socket.once('open', () => {
        opened = true;
        this.outgoing = socket;
        resolve();
      });
      socket.on('message', (data) => {
        try {
          this.emit('lan:client-event', { type: 'message', msg: JSON.parse(data.toString()) });
        } catch {
          // Ignore malformed frames.
        }
      });
      socket.on('close', () => {
        if (this.outgoing === socket) this.outgoing = null;
        if (opened) this.emit('lan:client-event', { type: 'close' });
      });
      socket.on('error', (error) => {
        if (!opened) reject(error);
      });
    });
  }

  clientSend(msg) {
    if (this.outgoing && this.outgoing.readyState === WebSocket.OPEN) {
      this.outgoing.send(JSON.stringify(msg));
    }
  }

  disconnect() {
    if (this.outgoing) {
      const socket = this.outgoing;
      this.outgoing = null;
      socket.close();
    }
  }

  shutdown() {
    this.disconnect();
    this.stopHub();
  }
}

module.exports = { Lan };
