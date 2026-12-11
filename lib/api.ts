import type { Gateway, GatewayChanges, NewGateway, User } from './types';

export const API_URL = process.env.NEXT_PUBLIC_API_URL;

// Every call returns one of these, so pages never need try/catch
export type ApiResult<T> =
  | { ok: true; data: T }
  | { ok: false; status: number; message: string };

async function request<T>(path: string, method = 'GET', body?: unknown): Promise<ApiResult<T>> {
  try {
    const res = await fetch(`${API_URL}${path}`, {
      method,
      credentials: 'include', // send and receive the session cookie
      headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return { ok: false, status: res.status, message: data.message ?? `Request failed (${res.status})` };
    }
    return { ok: true, data: data as T };
  } catch {
    return { ok: false, status: 0, message: "Can't reach the server. Is the backend running?" };
  }
}

export const api = {
  // auth
  register: (body: { fullName: string; email: string; password: string }) =>
    request<{ message: string }>('/auth/register', 'POST', body),
  login: (body: { email: string; password: string }) =>
    request<{ user: User }>('/auth/login', 'POST', body),
  logout: () => request<{ message: string }>('/auth/logout', 'POST'),
  me: () => request<{ user: User }>('/auth/me'),

  // admin: payment gateways
  listGateways: () => request<{ gateways: Gateway[] }>('/admin/gateways'),
  createGateway: (body: NewGateway) => request<{ gateway: Gateway }>('/admin/gateways', 'POST', body),
  updateGateway: (id: number, changes: GatewayChanges) =>
    request<{ gateway: Gateway }>(`/admin/gateways/${id}`, 'PATCH', changes),
};