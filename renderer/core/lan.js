/** Renderer-side wrapper over the LAN transport exposed by the preload script. */
export class Lan {
  constructor() {
    this.listeners = new Map();
    this.hubClients = new Map();
    this.hubAddress = null;
    window.api.onLanHubEvent((event) => this.onHubEvent(event));
    window.api.onLanClientEvent((event) => {
      if (event.type === 'message') this.emit('client-message', event.msg);
      else this.emit('client-closed');
    });
  }

  on(name, handler) {
    const list = this.listeners.get(name) ?? [];
    list.push(handler);
    this.listeners.set(name, list);
  }

  emit(name, ...args) {
    for (const handler of this.listeners.get(name) ?? []) handler(...args);
  }

  onHubEvent(event) {
    if (event.type === 'connect') {
      this.hubClients.set(event.id, { role: null, name: '?' });
    } else if (event.type === 'close') {
      const info = this.hubClients.get(event.id);
      this.hubClients.delete(event.id);
      this.emit('hub-left', event.id, info);
    } else if (event.type === 'message') {
      const msg = event.msg;
      if (!msg || typeof msg.t !== 'string') return;
      const info = this.hubClients.get(event.id);
      if (!info) return;
      if (msg.t === 'hello') {
        info.role = msg.role === 'player' ? 'player' : 'spectator';
        info.name = String(msg.name ?? 'Invitado').slice(0, 30);
        this.emit('hub-client', event.id, info);
      } else if (info.role) {
        this.emit('hub-message', event.id, msg, info);
      }
    }
  }

  get hubRunning() {
    return this.hubAddress !== null;
  }

  async startHub(port = 8765) {
    const result = await window.api.lanHubStart(port);
    if (result.ok) this.hubAddress = { port: result.port, addresses: result.addresses };
    return result;
  }

  stopHub() {
    window.api.lanHubStop();
    this.hubAddress = null;
    this.hubClients.clear();
  }

  hubSend(target, msg) {
    window.api.lanHubSend(target, msg);
  }

  /** Sends to every hub client with the given role ('player' | 'spectator'), or all when omitted. */
  hubBroadcast(msg, role = null) {
    const ids = [...this.hubClients.entries()]
      .filter(([, info]) => info.role && (role === null || info.role === role))
      .map(([id]) => id);
    if (ids.length > 0) window.api.lanHubSend(ids, msg);
  }

  clientsWithRole(role) {
    return [...this.hubClients.entries()].filter(([, info]) => info.role === role);
  }

  kick(id) {
    window.api.lanHubKick(id);
  }

  async connect(host, port, hello) {
    const result = await window.api.lanConnect(`ws://${host}:${port}`);
    if (result.ok) window.api.lanClientSend({ t: 'hello', ...hello });
    return result;
  }

  clientSend(msg) {
    window.api.lanClientSend(msg);
  }

  disconnect() {
    window.api.lanDisconnect();
  }

  formatAddress() {
    if (!this.hubAddress) return '';
    const { addresses, port } = this.hubAddress;
    return (addresses.length > 0 ? addresses : ['127.0.0.1']).map((a) => `${a}:${port}`).join('  ·  ');
  }
}
