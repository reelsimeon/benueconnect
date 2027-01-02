export const APP_CONFIG = {
  name: 'Benue Connect',
  shortName: 'BenueConnect',
  publicDomain: 'benueconnect.online',
  publicUrl: 'https://benueconnect.online',
  tagline: 'Connect with real young adults across Benue right now.',
  adminUsername: 'simeonfitness',
  adminTelegramUrl: 'https://t.me/simeonfitness',
  minAge: 18,
  maxAge: 120,
  messageRetentionDays: 30,
  defaultMapCamera: { lat: 7.7337, lng: 8.5214 },
  defaultMapZoom: 12,
  attributionId: 'gmp_mcp_codeassist_v1_aistudio',
  assets: {
    logo: '/assets/aistudio/IMG_4092_c3caa479.png',
    heroBg: '/src/assets/images/benue_hero_bg_1798588453694.jpg',
    appIcon: '/assets/aistudio/IMG_4092_c3caa479.png',
  },
  townsCatalog: [
    'Makurdi',
    'Gboko',
    'Otukpo',
    'Katsina-Ala',
    'High Level',
    'Wadata',
    'Vandeikya',
    'Wurukum',
  ],
  vibesCatalog: [
    'Just Chilling',
    'Coffee & Talks',
    'Gym Partner',
    'Night Out',
    'Music & Vibes',
    'Foodie Run',
    'Study Buddy',
    'Weekend Hangout',
  ],
  interestsCatalog: [
    'Fitness',
    'Music',
    'Nightlife',
    'Travel',
    'Foodie',
    'Movies',
    'Sports',
    'Photography',
    'Coffee',
    'Fashion',
    'Late-Night Talks',
    'Outdoors',
  ],
} as const;

export function getInviteUrl(username?: string): string {
  const origin =
    typeof window !== 'undefined' && window.location.origin
      ? window.location.origin
      : APP_CONFIG.publicUrl;
  return username ? `${origin}/?invite=${encodeURIComponent(username)}` : origin;
}

export function getInviteShareText(username?: string): string {
  const url = getInviteUrl(username);
  return username
    ? `Join me on ${APP_CONFIG.name} (@${username}): ${url}`
    : `Join me on ${APP_CONFIG.name} and meet real people across Benue: ${url}`;
}
