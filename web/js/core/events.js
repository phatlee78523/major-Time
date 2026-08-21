// Bus su kien toi gian. Cac tang duoi bao tin len ma khong can biet ai nghe.

const listeners = new Map();

export const bus = {
  on(event, handler) {
    if (!listeners.has(event)) listeners.set(event, new Set());
    listeners.get(event).add(handler);
    return () => this.off(event, handler);
  },

  off(event, handler) {
    listeners.get(event)?.delete(handler);
  },

  emit(event, payload) {
    for (const handler of listeners.get(event) ?? []) {
      try {
        handler(payload);
      } catch (err) {
        // Mot listener hong khong duoc keo theo nhung listener con lai.
        console.error(`[bus] loi trong listener "${event}"`, err);
      }
    }
  },
};

export const EVENTS = {
  sessionExpired: 'session:expired',
  sessionChanged: 'session:changed',
  toast: 'ui:toast',
};
