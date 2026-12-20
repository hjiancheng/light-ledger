import type { Config } from 'tailwindcss';

const config: Config = {
  content: ['./src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        paper: '#F7F5F0',
        ink: '#1C1B18',
        muted: '#6E6A63',
        line: '#E8E3DA',
        brand: {
          DEFAULT: '#0F766E',
          dark: '#0B5F59',
          soft: '#E6F2F0',
        },
        coral: '#E8663D',
        amber: '#D97706',
        danger: '#C2413B',
        ok: '#15803D',
      },
      borderRadius: {
        card: '16px',
        pill: '999px',
      },
      boxShadow: {
        soft: '0 1px 2px rgba(28,27,24,0.04), 0 8px 24px rgba(28,27,24,0.04)',
      },
    },
  },
  plugins: [],
};

export default config;
