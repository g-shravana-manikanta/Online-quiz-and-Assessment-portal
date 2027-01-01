const TOKEN_KEY = "quiz_portal_token";
const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || "").replace(/\/+$/, "");

const buildUrl = (path) => `${API_BASE_URL}${path}`;

export const getStoredToken = () => localStorage.getItem(TOKEN_KEY);
export const setStoredToken = (token) => {
  if (token) {
    localStorage.setItem(TOKEN_KEY, token);
  } else {
    localStorage.removeItem(TOKEN_KEY);
  }
};

export class ApiClientError extends Error {
  constructor(status, code, message, details) {
    super(message || "Request failed");
    this.status = status;
    this.code = code || "REQUEST_FAILED";
    this.details = details;
  }
}

export const apiRequest = async (path, options = {}) => {
  const { method = "GET", body, headers = {}, isCsv = false } = options;
  const token = getStoredToken();

  const requestHeaders = { ...headers };
  if (token) {
    requestHeaders.Authorization = `Bearer ${token}`;
  }

  let payload;
  if (body !== undefined) {
    if (isCsv) {
      requestHeaders["Content-Type"] = "text/csv";
      payload = body;
    } else {
      requestHeaders["Content-Type"] = "application/json";
      payload = JSON.stringify(body);
    }
  }

  const response = await fetch(buildUrl(path), {
    method,
    headers: requestHeaders,
    body: payload,
  });

  if (response.status === 204) {
    return null;
  }

  const contentType = response.headers.get("content-type") || "";
  const data = contentType.includes("application/json")
    ? await response.json()
    : await response.text();

  if (!response.ok) {
    const errObj = data && typeof data === "object" ? data.error : null;
    throw new ApiClientError(
      response.status,
      errObj?.code || "ERROR",
      errObj?.message || `Request failed with status ${response.status}`,
      errObj?.details
    );
  }

  return data;
};

export const downloadCsv = async (path, filename) => {
  const token = getStoredToken();
  const response = await fetch(buildUrl(path), {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });

  if (!response.ok) {
    let message = `Export failed (${response.status})`;
    try {
      const json = await response.json();
      if (json?.error?.message) {
        message = json.error.message;
      }
    } catch {
      // ignore non-JSON error bodies
    }
    throw new ApiClientError(response.status, "EXPORT_FAILED", message);
  }

  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
};

export const fetchHealth = async () => {
  const response = await fetch(buildUrl("/health"));
  if (!response.ok) {
    throw new Error("Backend offline");
  }
  return response.json();
};
