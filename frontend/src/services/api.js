// services/api.js
import axios from 'axios';

// Backend base URL: configured via environment variable with fallback
const API_BASE_URL = (import.meta.env.VITE_BACKEND_URL || 'http://127.0.0.1:5001').replace(/\/+$/, '');

// Create axios instance with default config
const api = axios.create({
  baseURL: API_BASE_URL,
  headers: {
    'Content-Type': 'application/json',
  },
  withCredentials: true,
  timeout: 60000, // Allow up to 60s for Render free-tier cold starts (~45s)
});

// NOTE: Code execution used to call the public emkc.org Piston API directly
// from the browser via a separate axios instance. That API now requires an
// authorization key and returns 401 without one (as of Feb 15, 2026), so
// execution is proxied through our own backend instead, which talks to a
// self-hosted Piston instance (see backend/src/routes/execute.js and
// docker-compose.yml's `piston` service). The `api` instance above is reused
// for this — no separate axios client needed.

// Request interceptor for debugging
api.interceptors.request.use(
  (config) => {
    // Check sessionStorage first, then localStorage (for "Remember Me")
    const token = sessionStorage.getItem('accessToken') || localStorage.getItem('accessToken');
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    
    // Log request details
    console.log(`🌐 [${config.method?.toUpperCase()}] ${config.baseURL}${config.url}`);
    
    return config;
  },
  (error) => {
    console.error('❌ Request interceptor error:', error);
    return Promise.reject(error);
  }
);

// Response interceptor with better error handling
api.interceptors.response.use(
  (response) => {
    console.log(`✅ [${response.status}] ${response.config.url}`);
    return response;
  },
  (error) => {
    const errorDetails = {
      url: error.config?.url,
      method: error.config?.method,
      status: error.response?.status,
      message: error.message,
      code: error.code,
      data: error.response?.data
    };
    
    console.error('❌ API Error:', errorDetails);
    
    // Handle specific error types
    if (error.code === 'ECONNABORTED') {
      console.error('⏰ Request timeout. Is the backend server running?');
      error.message = 'Request timeout. Please check if the backend server is running.';
    } 
    else if (error.code === 'ERR_NETWORK') {
      console.error('🔌 Network error. Backend might be down or not accessible.');
      error.message = `Cannot connect to server. Please make sure the backend is running at ${API_BASE_URL}`;
    }
    else if (error.response?.status === 404) {
      console.error('🔍 Endpoint not found. Check backend routes.');
      error.message = 'API endpoint not found. Please check server configuration.';
    }
    else if (error.response?.status === 500) {
      console.error('💥 Server error. Check backend logs.');
      error.message = error.response?.data?.message || 'Internal server error';
    }
    
    if (error.response?.status === 401) {
      console.log('🔒 Unauthorized, removing token');
      sessionStorage.removeItem('accessToken');
      sessionStorage.removeItem('user');
      localStorage.removeItem('accessToken');
      // Don't redirect if already on login page
      if (!window.location.pathname.includes('/login')) {
        setTimeout(() => {
          window.location.href = '/login';
        }, 1000);
      }
    }
    
    return Promise.reject(error);
  }
);

const IS_LOCAL_BACKEND = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(API_BASE_URL);
const WARM_CACHE_TTL_MS = 2 * 60 * 1000;

let activeWakeUpPromise = null;
let lastWakeUpSuccess = null;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Wake up the backend by calling /api/health and retrying through Render
 * free-tier cold starts (up to ~65s on remote deployments).
 * Deduplicates concurrent callers so navigating pages reuses the in-flight ping.
 */
export const wakeUpBackend = async ({
  force = false,
  maxWaitMs = IS_LOCAL_BACKEND ? 5000 : 65000,
  retryIntervalMs = 3000,
} = {}) => {
  if (!force && lastWakeUpSuccess && Date.now() - lastWakeUpSuccess.timestamp < WARM_CACHE_TTL_MS) {
    return lastWakeUpSuccess.result;
  }

  if (!force && activeWakeUpPromise) {
    return activeWakeUpPromise;
  }

  const runWakeUp = async () => {
    const healthEndpoint = `${API_BASE_URL}/api/health`;
    const deadline = Date.now() + maxWaitMs;
    let attempt = 0;

    console.log(`🔍 Waking up / checking backend at ${healthEndpoint}...`);

    while (true) {
      attempt += 1;
      const remainingMs = deadline - Date.now();
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), Math.max(remainingMs, 5000));

      try {
        console.log(`🔗 Backend health ping attempt #${attempt}: ${healthEndpoint}`);
        const response = await fetch(healthEndpoint, {
          method: 'GET',
          headers: { 'Content-Type': 'application/json' },
          mode: 'cors',
          signal: controller.signal,
        });
        clearTimeout(timeoutId);

        if (response.ok) {
          const data = await response.json();
          const result = { success: true, endpoint: healthEndpoint, data };
          lastWakeUpSuccess = { timestamp: Date.now(), result };
          console.log(`✅ Backend ready (${healthEndpoint}):`, data);
          return result;
        }

        console.warn(`⏳ Backend returned HTTP ${response.status} (attempt #${attempt})`);
      } catch (err) {
        clearTimeout(timeoutId);
        console.warn(`⏳ Backend ping attempt #${attempt} failed:`, err.message);
      }

      if (Date.now() + retryIntervalMs >= deadline) {
        break;
      }

      await sleep(retryIntervalMs);
    }

    lastWakeUpSuccess = null;
    return {
      success: false,
      message: `Cannot connect to backend server. Make sure it's running at ${API_BASE_URL}`,
    };
  };

  activeWakeUpPromise = runWakeUp().finally(() => {
    activeWakeUpPromise = null;
  });

  return activeWakeUpPromise;
};

// Test backend connection (reuses any in-flight app-mount wake-up ping unless forced)
export const testBackendConnection = async (options = {}) => {
  return wakeUpBackend(options);
};

// Auth API calls
export const authAPI = {
  // Test backend connection
  testConnection: testBackendConnection,
  
  // Google OAuth
  getGoogleAuthUrl: () => api.get('/api/auth/google/url'),
  
  // Google OAuth debug
  getGoogleDebug: () => api.get('/api/auth/google/debug'),
  
  // Google OAuth config debug
  getGoogleConfigDebug: () => api.get('/api/auth/google/debug-config'),
  
  // GitHub OAuth
  getGitHubAuthUrl: () => api.get('/api/auth/github/url'),
  
  // Login
  login: (email, password) => 
    api.post('/api/auth/login', { email, password }),
  
  // Register
  //services/api.js
  register: (username, email, password) => 
    api.post('/api/auth/register', { username, email, password }),
  
  // Get current user
  getCurrentUser: () => api.get('/api/auth/me'),
  
  // Logout
  logout: () => api.post('/api/auth/logout'),
  
  // Health check
  healthCheck: () => api.get('/api/health'),
  
  // Environment check
  envCheck: () => api.get('/api/env-check'),
  
  // Auth status
  getStatus: () => api.get('/api/auth/status'),
  
  // Simple test
  test: () => api.get('/api/test'),

  // Forgot password — send reset email
  forgotPassword: (email) =>
    api.post('/api/auth/forgot-password', { email }),

  // Reset password with token
  resetPassword: (token, password) =>
    api.post(`/api/auth/reset-password/${token}`, { password }),
};
// Individual export for register function
//services/api.js
export const register = async (userData) => {
  try {
    const response = await api.post('/api/auth/register', userData);
    return response.data;
  } catch (error) {
    console.error('❌ Registration API Error:', error);
    throw error;
  }
};

// Individual export for getGoogleAuthUrl function
export const getGoogleAuthUrl = async () => {
  try {
    const response = await api.get('/api/auth/google/url');
    return response.data;
  } catch (error) {
    console.error('❌ Google Auth URL API Error:', error);
    throw error;
  }
};

// Updated executeCode with better error handling.
// Version resolution now happens server-side (the backend matches against
// whatever is actually installed on the self-hosted Piston instance), so we
// just send the language and let it pick a sensible version.
export const executeCode = async (language, sourceCode, stdin = "") => {
  try {
    const response = await api.post("/api/execute", {
      language,
      sourceCode,
      stdin,
    });

    return response.data.result;
  } catch (error) {
    console.error("Execution error:", error);

    // Provide more helpful error messages
    if (error.response) {
      const status = error.response.status;
      const serverMessage = error.response.data?.message;

      if (status === 400) {
        throw new Error(serverMessage || `Language "${language}" or its version is not supported. Try a different language.`);
      } else if (status === 429) {
        throw new Error(serverMessage || "Too many execution requests. Please wait a moment before running code again.");
      } else if (status === 502) {
        throw new Error(serverMessage || "The code execution service is unavailable right now. Please try again shortly.");
      } else if (status === 500) {
        throw new Error("Server error. The execution engine might be down.");
      }
    } else if (error.code === 'ECONNABORTED') {
      throw new Error("Request timeout. The execution took too long.");
    }

    throw error;
  }
};

// Room session history API calls
export const sessionsAPI = {
  // Get all sessions for the authenticated user
  getUserSessions: (page = 1, limit = 20) =>
    api.get(`/api/sessions?page=${page}&limit=${limit}`),

  // Get a single session detail by its ID
  getSessionById: (id) => api.get(`/api/sessions/${id}`),
};

export default api;