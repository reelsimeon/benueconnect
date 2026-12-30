import { APP_CONFIG } from '../config/appConfig';

const EARTH_RADIUS_METERS = 6371000;

function toRad(degrees: number): number {
  return (degrees * Math.PI) / 180;
}

/** Accurate real-world distance calculation in meters (runs silently in app logic). */
export function haversineDistanceMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return EARTH_RADIUS_METERS * c;
}

export function formatDistance(meters: number | null | undefined): string {
  if (meters === null || meters === undefined || Number.isNaN(meters)) {
    return 'Nearby';
  }
  if (meters < 50) return '< 50m away';
  if (meters < 1000) return `${Math.round(meters)}m away`;
  if (meters < 10000) return `${(meters / 1000).toFixed(1)} km away`;
  return `${Math.round(meters / 1000)} km away`;
}

export function formatDistanceCompact(meters: number | null | undefined): string {
  if (meters === null || meters === undefined || Number.isNaN(meters)) {
    return 'Location hidden';
  }
  if (meters < 50) return '< 50m';
  if (meters < 1000) return `${Math.round(meters)}m`;
  if (meters < 10000) return `${(meters / 1000).toFixed(1)} km`;
  return `${Math.round(meters / 1000)} km`;
}

export function formatRelativeTime(ts?: number | null): string {
  if (!ts) return 'Just now';
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 30) return `${diffDay}d ago`;
  return new Date(ts).toLocaleDateString();
}

export function formatDaysRemaining(expiresAt?: number | null): string {
  if (!expiresAt) return `${APP_CONFIG.messageRetentionDays}d left`;
  const diffMs = expiresAt - Date.now();
  if (diffMs <= 0) return 'Expiring';
  const days = Math.ceil(diffMs / (24 * 60 * 60 * 1000));
  return `${Math.min(APP_CONFIG.messageRetentionDays, days)}d left`;
}

export function sanitizeUsername(input: string): string {
  return input
    .trim()
    .replace(/^@+/, '')
    .replace(/[^a-zA-Z0-9_]/g, '')
    .slice(0, 24);
}

export function validateUsername(
  raw: string,
  isAdminUser: boolean
): { valid: boolean; error?: string; clean: string } {
  const clean = sanitizeUsername(raw);
  if (clean.length < 3) {
    return { valid: false, error: 'Username must be at least 3 characters.', clean };
  }
  if (!/^[a-zA-Z0-9_]{3,24}$/.test(clean)) {
    return { valid: false, error: 'Use only letters, numbers, and underscores.', clean };
  }
  if (clean.toLowerCase() === APP_CONFIG.adminUsername && !isAdminUser) {
    return { valid: false, error: 'This username is reserved.', clean };
  }
  return { valid: true, clean };
}

export function validateAge(raw: string | number): { valid: boolean; value: number; error?: string } {
  const parsed = typeof raw === 'number' ? raw : Number.parseInt(String(raw).trim(), 10);
  if (!Number.isInteger(parsed)) {
    return { valid: false, value: 0, error: 'Enter a valid age.' };
  }
  if (parsed < APP_CONFIG.minAge) {
    return { valid: false, value: parsed, error: `You must be ${APP_CONFIG.minAge} or older to use ${APP_CONFIG.name}.` };
  }
  if (parsed > APP_CONFIG.maxAge) {
    return { valid: false, value: parsed, error: 'Enter a valid age.' };
  }
  return { valid: true, value: parsed };
}

export function isValidImageUrl(url?: string): boolean {
  if (!url) return false;
  if (
    url.startsWith('/api/uploads/') ||
    url.startsWith('/assets/aistudio/') ||
    url.startsWith('/src/assets/')
  ) {
    return true;
  }
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function getInitials(name: string): string {
  return (
    name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() || '')
      .join('') || 'BC'
  );
}
