import https from 'node:https';

export class FaultAgent extends https.Agent {
  offline = false;
  controllers = new Set();
  tracked = new Set();
  track(socket) {
    this.tracked.add(socket);
    socket.once('close', () => this.tracked.delete(socket));
    return socket;
  }
  createConnection(options, callback) {
    if (this.offline) { queueMicrotask(() => callback(new Error('G0_INJECTED_OUTAGE'))); return; }
    return this.track(super.createConnection(options, callback));
  }
  async fetch(input, options = {}) {
    if (this.offline) throw new Error('G0_INJECTED_OUTAGE');
    const controller = new AbortController();
    const signal = options.signal ? AbortSignal.any([options.signal,controller.signal]) : controller.signal;
    this.controllers.add(controller);
    try { return await fetch(input, {...options,signal}); }
    finally { this.controllers.delete(controller); }
  }
  setOffline(value) {
    this.offline = value;
    if (value) {
      for (const controller of this.controllers) controller.abort();
      // Upgraded WebSockets leave the Agent pool; keep our own registry as well.
      for (const socket of this.tracked) socket.destroy();
      this.destroy();
    }
  }
}
