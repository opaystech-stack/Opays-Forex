import type { Config } from 'tailwindcss';

const config: Config = {
  content: [
    './app/**/*.{js,ts,jsx,tsx,mdx}',
    './components/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  theme: {
    extend: {
      colors: {
        opb: {
          primary: '#0f2a36',
          'primary-600': '#16404f',
          accent: '#2a9d8f',
          bg: '#f7f7f5',
          surface: '#ffffff',
          text: '#1a1a1a',
          muted: '#6b7280',
          danger: '#c0392b',
          success: '#2e7d32',
        },
      },
      fontFamily: {
        sans: ['system-ui', '-apple-system', 'Segoe UI', 'Roboto', 'sans-serif'],
      },
    },
  },
  plugins: [],
};
export default config;