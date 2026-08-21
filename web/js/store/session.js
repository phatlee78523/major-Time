// Nguon su that duy nhat ve "ai dang dang nhap". View doc tu day chu khong
// tu goi /api/auth/me moi luc.

import { bus, EVENTS } from '../core/events.js';
import { tokens } from '../core/storage.js';
import { authService } from '../services/auth.service.js';

let user = null;

export const session = {
  get user() {
    return user;
  },
  get isAuthenticated() {
    return Boolean(user);
  },
  get isAdmin() {
    return user?.role === 'admin';
  },

  set(next) {
    user = next;
    bus.emit(EVENTS.sessionChanged, user);
  },

  /** Nap lai user tu token dang co. Tra ve false neu token khong dung nua. */
  async restore() {
    if (!tokens.isSet) {
      this.set(null);
      return false;
    }
    try {
      this.set(await authService.me());
      return true;
    } catch {
      tokens.clear();
      this.set(null);
      return false;
    }
  },

  async login(email, password) {
    tokens.set(await authService.login(email, password));
    this.set(await authService.me());
    return user;
  },

  logout() {
    tokens.clear();
    this.set(null);
  },
};

// Token het han giua chung -> don dep ngay, khong doi view tu phat hien.
bus.on(EVENTS.sessionExpired, () => {
  if (user) session.set(null);
});
