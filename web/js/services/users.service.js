import { http } from '../core/http.js';
import { PAGE_SIZE } from '../core/config.js';

export const usersService = {
  list({ q, role, isActive, limit = PAGE_SIZE, offset = 0 } = {}, options = {}) {
    return http.get('/api/users', {
      ...options,
      query: { q, role, is_active: isActive, limit, offset },
    });
  },

  get(id, options) {
    return http.get(`/api/users/${id}`, options);
  },

  create(payload) {
    return http.post('/api/users', payload);
  },

  update(id, payload) {
    return http.patch(`/api/users/${id}`, payload);
  },

  resetPassword(id, newPassword) {
    return http.post(`/api/users/${id}/reset-password`, undefined, {
      query: { new_password: newPassword },
    });
  },

  remove(id) {
    return http.del(`/api/users/${id}`);
  },
};
