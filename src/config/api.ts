/**
 * Central API configuration for MedSutra Mobile & Web.
 * When running inside a mobile WebView (Capacitor), relative URLs like '/api/llm'
 * resolve to the device's local origin. VITE_API_BASE_URL provides the remote
 * server URL (e.g. https://<app>.vercel.app).
 */
export const API_BASE_URL: string =
  (import.meta.env.VITE_API_BASE_URL as string | undefined)?.replace(/\/$/, '') ?? '';

export const APP_SECRET_KEY: string =
  (import.meta.env.VITE_APP_KEY as string | undefined) ?? 'medsutra-mobile-v1';

export function getApiUrl(endpoint: string): string {
  const cleanEndpoint = endpoint.startsWith('/') ? endpoint : `/${endpoint}`;
  return `${API_BASE_URL}${cleanEndpoint}`;
}
