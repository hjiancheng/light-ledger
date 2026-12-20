import type { Config } from 'tailwindcss';

const config: Config = {
  content: ['./src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        paper: '#FFFFFF',
        subtle: '#F7F6F3',
        ink: '#1C1B18',
        muted: '#6E6A63',
        line: '#E8E6E1',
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
        soft: '0 1px 2px rgba(28,27,24,0.03), 0 6px 18px rgba(28,27,24,0.03)',
      },
    },
  },
  plugins: [],
};

export default config;
