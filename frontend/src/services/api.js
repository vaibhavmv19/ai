const API_BASE = import.meta.env.VITE_API_BASE || "";

export class ApiError extends Error {
  constructor(message, status = 0, detail = null) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.detail = detail;
  }
}

async function request(path, options = {}) {
  const { headers, ...rest } = options;
  const response = await fetch(`${API_BASE}${path}`, {
    ...rest,
    headers: {
      "Content-Type": "application/json",
      ...(headers || {}),
    },
  });
  if (response.status === 204) return null;
  const text = await response.text();
  let payload = null;
  try {
    payload = text ? JSON.parse(text) : null;
  } catch {
    payload = text;
  }
  if (!response.ok) {
    const detail = payload?.detail ?? payload;
    const message =
      typeof detail === "string"
        ? detail
        : detail?.message || `Request failed with ${response.status}`;
    throw new ApiError(message, response.status, detail);
  }
  return payload;
}

function uuid() {
  if (typeof crypto !== "undefined" && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function storageGet(key) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function storageSet(key, value) {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* storage is optional */
  }
}

function storageRemove(key) {
  try {
    localStorage.removeItem(key);
  } catch {
    /* storage is optional */
  }
}

const SESSION_KEY = "behavioral-ai:last-session";
const CLIENT_TOKEN_KEY = "behavioral-ai:client-token";
const tokenKey = (sessionId) => `behavioral-ai:session-token:${sessionId}`;
const joinKey = (code) => `behavioral-ai:join:${String(code).toUpperCase()}`;

export function clientToken() {
  const existing = storageGet(CLIENT_TOKEN_KEY);
  if (existing) return existing;
  const next = uuid();
  storageSet(CLIENT_TOKEN_KEY, next);
  return next;
}

export function participantToken(sessionId) {
  return sessionId ? storageGet(tokenKey(sessionId)) : null;
}

function participantHeaders(sessionId) {
  const token = participantToken(sessionId);
  return token ? { "X-Participant-Token": token } : {};
}

export function rememberParticipant(sessionId, token, experimentCode) {
  if (sessionId) {
    storageSet(SESSION_KEY, sessionId);
    if (token) storageSet(tokenKey(sessionId), token);
  }
  if (experimentCode) {
    storageSet(
      joinKey(experimentCode),
      JSON.stringify({ sessionId, token: token || null, code: experimentCode })
    );
  }
}

export function forgetParticipant(sessionId) {
  if (sessionId) storageRemove(tokenKey(sessionId));
  const last = storageGet(SESSION_KEY);
  if (!sessionId || last === sessionId) storageRemove(SESSION_KEY);
}

export function joinMemory(code) {
  if (!code) return null;
  try {
    return JSON.parse(storageGet(joinKey(code)) || "null");
  } catch {
    return null;
  }
}

export function rememberJoin(code, sessionId, token) {
  if (!code) return;
  storageSet(
    joinKey(code),
    JSON.stringify({ sessionId, token, code })
  );
}

export const api = {
  health: () => request("/api/health"),

  startSession: (consent = true) =>
    request("/api/session/start", {
      method: "POST",
      body: JSON.stringify({ consent }),
    }),

  getSession: (sessionId) =>
    request(`/api/session/${encodeURIComponent(sessionId)}`, {
      headers: participantHeaders(sessionId),
    }),

  startParticipant: (sessionId, consent = true) =>
    request(`/api/session/${encodeURIComponent(sessionId)}/start`, {
      method: "POST",
      headers: participantHeaders(sessionId),
      body: JSON.stringify({ consent }),
    }),

  sendEvent: async (sessionId, videoId, eventType, payload = {}) => {
    const body = {
      session_id: sessionId,
      video_id: videoId,
      event_type: eventType,
      client_event_id: uuid(),
      payload,
    };
    const options = {
      method: "POST",
      headers: participantHeaders(sessionId),
      body: JSON.stringify(body),
    };
    try {
      return await request("/api/events", options);
    } catch (error) {
      // Retry once only when the failure is likely transient. The same client
      // event id makes the retry idempotent on the backend.
      if (error instanceof ApiError && error.status >= 400) throw error;
      return request("/api/events", options);
    }
  },

  completeSession: (sessionId, reason = "user_finished") =>
    request(`/api/session/${encodeURIComponent(sessionId)}/complete`, {
      method: "POST",
      headers: participantHeaders(sessionId),
      body: JSON.stringify({ reason }),
    }),

  getPredictions: (sessionId) =>
    request(`/api/session/${encodeURIComponent(sessionId)}/predictions`, {
      headers: participantHeaders(sessionId),
    }),

  submitVerification: (sessionId, choices) =>
    request(`/api/session/${encodeURIComponent(sessionId)}/verify`, {
      method: "POST",
      headers: participantHeaders(sessionId),
      body: JSON.stringify({ choices }),
    }),

  getAnalytics: (sessionId) =>
    request(`/api/session/${encodeURIComponent(sessionId)}/analytics`, {
      headers: participantHeaders(sessionId),
    }),

  deleteSession: (sessionId) =>
    request(`/api/session/${encodeURIComponent(sessionId)}`, {
      method: "DELETE",
      headers: participantHeaders(sessionId),
    }),

  getJoinInfo: (code) =>
    request(`/api/join/${encodeURIComponent(code)}`),

  joinExperiment: (code, token = clientToken()) =>
    request(`/api/join/${encodeURIComponent(code)}`, {
      method: "POST",
      body: JSON.stringify({ client_token: token }),
    }),

  getAdminExperiments: () => request("/api/admin/experiments"),

  createAdminExperiment: (title = null) =>
    request("/api/admin/experiments", {
      method: "POST",
      body: JSON.stringify(title ? { title } : {}),
    }),

  createParticipantInvite: (experimentId) =>
    request(
      `/api/admin/experiments/${encodeURIComponent(experimentId)}/invite`,
      { method: "POST" }
    ),

  getAdminExperiment: (experimentId) =>
    request(
      `/api/admin/experiments/${encodeURIComponent(experimentId)}`
    ),

  startAdminExperiment: (experimentId) =>
    request(
      `/api/admin/experiments/${encodeURIComponent(experimentId)}/start`,
      { method: "POST" }
    ),

  pauseAdminExperiment: (experimentId) =>
    request(
      `/api/admin/experiments/${encodeURIComponent(experimentId)}/pause`,
      { method: "POST" }
    ),

  closeAdminExperiment: (experimentId) =>
    request(
      `/api/admin/experiments/${encodeURIComponent(experimentId)}/close`,
      { method: "POST" }
    ),

  resetAdminExperiment: (experimentId) =>
    request(
      `/api/admin/experiments/${encodeURIComponent(experimentId)}/reset`,
      { method: "POST", body: JSON.stringify({ confirm: true }) }
    ),

  getAdminExperimentResults: (experimentId) =>
    request(
      `/api/admin/experiments/${encodeURIComponent(experimentId)}/results`
    ),

  getAdminParticipantResult: (participantId) =>
    request(
      `/api/admin/participants/${encodeURIComponent(participantId)}/result`
    ),

  adminExportUrl: (experimentId) =>
    `${API_BASE}/api/admin/experiments/${encodeURIComponent(experimentId)}/export.csv`,

  getAdminSessions: () => request("/api/admin/sessions"),

  getAdminLive: (sessionId) =>
    request(`/api/admin/live/${encodeURIComponent(sessionId)}`),
};

export function rememberSession(sessionId) {
  if (sessionId) storageSet(SESSION_KEY, sessionId);
}

export function forgetSession() {
  storageRemove(SESSION_KEY);
}

export function lastSessionId() {
  return storageGet(SESSION_KEY);
}
