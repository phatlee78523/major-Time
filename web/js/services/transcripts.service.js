import { http, upload } from '../core/http.js';
import { PAGE_SIZE } from '../core/config.js';

export const transcriptsService = {
  list({ q, status, userId, limit = PAGE_SIZE, offset = 0 } = {}, options = {}) {
    return http.get('/api/transcripts', {
      ...options,
      query: { q, status, user_id: userId, limit, offset },
    });
  },

  get(id, options) {
    return http.get(`/api/transcripts/${id}`, options);
  },

  update(id, payload) {
    return http.patch(`/api/transcripts/${id}`, payload);
  },

  remove(id) {
    return http.del(`/api/transcripts/${id}`);
  },

  audioUrl(id) {
    return `/api/transcripts/${id}/audio`;
  },

  engineStatus(options) {
    return http.get('/api/transcribe/status', options);
  },

  /** Tra ve {promise, abort} de nut "Huy" dung duoc. */
  upload(file, { language, onProgress } = {}) {
    const form = new FormData();
    form.append('file', file);
    if (language) form.append('language', language);
    return upload('/api/transcribe', form, { onProgress });
  },
};
