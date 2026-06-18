/** OpaysBiz — tokens de design (TypeScript), miroir de tokens.css. */
export const tokens = {
  color: {
    primary: '#0f2a36',
    primary600: '#16404f',
    accent: '#2a9d8f',
    bg: '#f7f7f5',
    surface: '#ffffff',
    text: '#1a1a1a',
    muted: '#6b7280',
    danger: '#c0392b',
    success: '#2e7d32',
  },
  radius: 12,
  space: 16,
  touch: 48,
} as const;

export type Tokens = typeof tokens;
