// Faults affect only this connector's own sockets/fetches, never the OS network.
import https from "node:https";
export class FaultAgent extends https.Agent {
  offline = false;
  tracked = new Set();
  controllers = new Set();
  createConnection(options, callback) {
    if (this.offline) {
      queueMicrotask(() => callback(Error("INJECTED_OUTAGE")));
      return;
    }
    const socket = super.createConnection(options, callback);
    this.tracked.add(socket);
    socket.once("close", () => this.tracked.delete(socket));
    return socket;
  }
  async fetch(input, options = {}) {
    if (this.offline) throw Error("INJECTED_OUTAGE");
    const controller = new AbortController();
    this.controllers.add(controller);
    try {
      return await fetch(input, {
        ...options,
        signal: options.signal
          ? AbortSignal.any([options.signal, controller.signal])
          : controller.signal,
      });
    } finally {
      this.controllers.delete(controller);
    }
  }
  setOffline(value) {
    this.offline = value;
    if (value) {
      for (const c of this.controllers) c.abort();
      for (const s of this.tracked) s.destroy();
      this.destroy();
    }
  }
}
