// Tang service: doi API sang ham co ten. View khong bao gio biet duong dan URL.

import { http } from '../core/http.js';

export const authService = {
  /** Backend nhan form OAuth2 chuan, khong phai JSON. */
  login(email, password) {
    const form = new URLSearchParams({ username: email, password });
    return http.form('/api/auth/login', form, { auth: false });
  },

  register(payload) {
    return http.post('/api/auth/register', payload, { auth: false });
  },

  me(options) {
    return http.get('/api/auth/me', options);
  },

  updateProfile(payload) {
    return http.patch('/api/auth/me', payload);
  },

  changePassword(currentPassword, newPassword) {
    return http.post('/api/auth/change-password', {
      current_password: currentPassword,
      new_password: newPassword,
    });
  },
};
