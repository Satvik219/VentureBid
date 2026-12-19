// Axios browser requests ke liye cookie transport karta hai. Refresh token
// JavaScript ko nahi milta aur access token request ke waqt memory se aata hai.
import axios from 'axios';

const api = axios.create({
  baseURL: import.meta.env.VITE_API_BASE_URL || '/api/v1',
  withCredentials: true,
  timeout: 15_000,
});

const browserHeaders = { 'X-VentureBid-Request': '1' };

export function startupImageUrl(url) {
  if (!url?.startsWith('/api/v1/demo-assets/')) return url;
  return new URL(url, new URL(api.defaults.baseURL, window.location.origin)).href;
}

export async function sessionRequest(path, payload, accessToken) {
  const headers = { ...browserHeaders };
  if (accessToken) headers.Authorization = `Bearer ${accessToken}`;
  const { data } = await api.post(`/auth/${path}`, payload, { headers });
  return data;
}

export async function authorizedRequest(path, accessToken, options) {
  const { data } = await api.request({
    ...options,
    url: path,
    headers: {
      ...options?.headers,
      ...(accessToken && { Authorization: `Bearer ${accessToken}` }),
    },
  });
  return data;
}

export async function publicRequest(path, options) {
  const { data } = await api.request({ ...options, url: path });
  return data;
}

export function errorMessage(error, fallback) {
  return (
    error.response?.data?.error?.details?.[0]?.message ??
    error.response?.data?.error?.message ??
    fallback
  );
}
