/** @type {import('tailwindcss').Config} */
import colors from 'tailwindcss/colors';

export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: [
          '"Plus Jakarta Sans"',
          'system-ui',
          '-apple-system',
          '"Noto Sans Devanagari"',
          '"Noto Sans Tamil"',
          'sans-serif',
        ],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      colors: {
        medsutra: {
          50: '#F0FDFA',
          100: '#CCFBF1',
          200: '#99F6E4',
          500: '#14B8A6',
          600: '#0D9488',
          700: '#0F766E',
          900: '#134E4A',
        },
        primary: colors.teal[600],
        draft: colors.amber[500],
        gap: colors.amber[500],
        safety: colors.red[600],
        stop: colors.red[600],
        verified: colors.green[600],
      },
      fontSize: {
        base: ['18px', { lineHeight: '1.5' }],
        sm: ['16px', { lineHeight: '1.45' }],
        xs: ['16px', { lineHeight: '1.4' }],
      },
      minHeight: {
        tap: '56px',
      },
      minWidth: {
        tap: '56px',
      },
    },
  },
  plugins: [],
};
