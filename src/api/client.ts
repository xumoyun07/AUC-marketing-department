import axios from 'axios';

// Base API configuration. Use relative URLs since frontend and backend run on the same dynamic origin.
export const api = axios.create({
  baseURL: '/api/v1',
  withCredentials: true
});

let currentAccessToken: string | null = null;
let logoutCallback: (() => void) | null = null;
let updateTokenCallback: ((token: string) => void) | null = null;

export const setAccessToken = (token: string | null) => {
  currentAccessToken = token;
};

export const registerAuthCallbacks = (onLogout: () => void, onUpdateToken: (token: string) => void) => {
  logoutCallback = onLogout;
  updateTokenCallback = onUpdateToken;
};

// 1. Request interceptor: Auto-attaches bearer token
api.interceptors.request.use((config) => {
  if (currentAccessToken) {
    config.headers.Authorization = `Bearer ${currentAccessToken}`;
  }
  return config;
}, (error) => {
  return Promise.reject(error);
});

// 2. Response interceptor: Handles silent refresh on 401, or logs out
let isRefreshing = false;
let failedQueue: any[] = [];

const processQueue = (error: any, token: string | null = null) => {
  failedQueue.forEach(prom => {
    if (token) {
      prom.resolve(token);
    } else {
      prom.reject(error);
    }
  });
  failedQueue = [];
};

api.interceptors.response.use((response) => {
  return response;
}, async (error) => {
  const originalRequest = error.config;

  // Check if error is 401 and request hasn't been retried yet
  if (error.response?.status === 401 && !originalRequest._retry) {
    // If it's already attempting to login/refresh, do not infinite-loop
    if (originalRequest.url === '/auth/login' || originalRequest.url === '/auth/refresh') {
      return Promise.reject(error);
    }

    if (isRefreshing) {
      return new Promise((resolve, reject) => {
        failedQueue.push({ resolve, reject });
      }).then(token => {
        originalRequest.headers.Authorization = 'Bearer ' + token;
        originalRequest._retry = true;
        return api(originalRequest);
      }).catch(err => {
        return Promise.reject(err);
      });
    }

    originalRequest._retry = true;
    isRefreshing = true;

    try {
      // Attempt silent JWT refresh
      const { data } = await axios.post('/api/v1/auth/refresh', {}, { withCredentials: true });
      const newAccessToken = data.data.accessToken;

      // Update token globally
      setAccessToken(newAccessToken);
      if (updateTokenCallback) {
        updateTokenCallback(newAccessToken);
      }

      processQueue(null, newAccessToken);
      isRefreshing = false;

      // Retry original request with new token
      originalRequest.headers.Authorization = 'Bearer ' + newAccessToken;
      return api(originalRequest);
    } catch (refreshError) {
      processQueue(refreshError, null);
      isRefreshing = false;

      // If refresh also fails, trigger global logout
      if (logoutCallback) {
        logoutCallback();
      }
      return Promise.reject(refreshError);
    }
  }

  return Promise.reject(error);
});
