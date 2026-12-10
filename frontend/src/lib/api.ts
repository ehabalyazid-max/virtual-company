"use client";

import { useAuth } from "@/stores/auth";

// Relative by default → Next server proxies /api/* to the FastAPI backend
// (works in the live preview and in production behind one origin).
// Set NEXT_PUBLIC_API_BASE to hit the backend directly (e.g. http://localhost:8000).
export const API_BASE = process.env.NEXT_PUBLIC_API_BASE ?? "";

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = useAuth.getState().token;
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(options.headers as Record<string, string>),
  };
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(`${API_BASE}${path}`, { ...options, headers });
  if (res.status === 401) {
    useAuth.getState().logout();
    if (typeof window !== "undefined") window.location.href = "/login";
    throw new ApiError(401, "Unauthorized");
  }
  const text = await res.text();
  let data: unknown = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = { detail: text };
  }
  if (!res.ok) {
    const detail =
      (data as { detail?: unknown })?.detail ?? res.statusText;
    const msg =
      typeof detail === "string"
        ? detail
        : JSON.stringify(detail);
    throw new ApiError(res.status, msg);
  }
  return data as T;
}

type Opts = { headers?: Record<string, string> };

export const api = {
  get: <T>(path: string, options?: Opts) => request<T>(path, options),
  post: <T>(path: string, body?: unknown, options?: Opts) =>
    request<T>(path, { ...options, method: "POST", body: JSON.stringify(body ?? {}) }),
  patch: <T>(path: string, body?: unknown, options?: Opts) =>
    request<T>(path, { ...options, method: "PATCH", body: JSON.stringify(body ?? {}) }),
  put: <T>(path: string, body?: unknown, options?: Opts) =>
    request<T>(path, { ...options, method: "PUT", body: JSON.stringify(body ?? {}) }),
  delete: <T>(path: string, options?: Opts) =>
    request<T>(path, { ...options, method: "DELETE" }),
};
