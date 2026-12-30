export const APP_CONFIG = {
  name: 'Benue Connect',
  shortName: 'BenueConnect',
  tagline: 'Live social map, verified members, and 30-day encrypted chat.',
  adminUsername: 'simeonfitness',
  adminEmail: 'aondoaversimeon2@gmail.com',
  minAge: 18,
  maxAge: 120,
  messageRetentionDays: 30,
  /**
   * Default initial camera viewport over Benue State (Makurdi) ONLY when a user
   * has not yet shared GPS coordinates. Never saved or shown as a user's location.
   */
  defaultMapCamera: { lat: 7.7337, lng: 8.5214 },
  defaultMapZoom: 12,
  attributionId: 'gmp_mcp_codeassist_v1_aistudio',
  assets: {
    heroBg: '/src/assets/images/benue_hero_bg_1798588453694.jpg',
    appIcon: '/src/assets/images/app_icon_benue_1798588454274.jpg',
    adminAvatar: '/src/assets/images/avatar_simeon_1798588454731.jpg',
  },
  interestsCatalog: [
    'Fitness',
    'Music',
    'Tech',
    'Travel',
    'Food',
    'Photography',
    'Sports',
    'Entrepreneurship',
    'Outdoors',
    'Cinema',
    'Community',
    'Coffee',
  ],
} as const;

export function getInviteUrl(username?: string): string {
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  return username ? `${origin}/?invite=${encodeURIComponent(username)}` : origin;
}

export function getInviteShareText(username?: string): string {
  const url = getInviteUrl(username);
  return username
    ? `Join me on ${APP_CONFIG.name} (@${username}): ${url}`
    : `Join ${APP_CONFIG.name} — real-time local map and encrypted messaging: ${url}`;
}
