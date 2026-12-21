/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        // Brand navy, taken from the logo's hands (#1800AA) and pulled toward blue so it reads
        // as ink, not violet. Structure, headings on bands, links. Text on white: 600+ (600 = 9.6:1).
        primary: {
          50: '#f1f3fb',
          100: '#e2e6f6',
          200: '#c5cced',
          300: '#99a4dc',
          400: '#6874c4',
          500: '#4250ab',
          600: '#2e3b93',
          700: '#242e7a',
          800: '#1d2563',
          900: '#171d4e',
          950: '#0e1232',
        },
        // The logo's leaf (#25C44C). The giving colour: Donate buttons, progress, "funded".
        // As TEXT only at 700+ (700 on white = 5.4:1); 500/600 are for fills and icons.
        accent: {
          50: '#effcf2',
          100: '#d8f7e0',
          200: '#b0eec2',
          300: '#7ddf98',
          400: '#45cf6c',
          500: '#25c44c',
          600: '#1a9e3c',
          700: '#157a30',
          800: '#14612a',
          900: '#114f24',
        },
        // Warm paper neutral for alternating sections, so pages are not blue-on-white.
        sand: {
          50: '#fbfaf6',
          100: '#f6f2e9',
          200: '#ece5d6',
          300: '#ddd2bb',
        },
      },
      fontFamily: {
        // Neither Inter nor Source Serif has Arabic glyphs, so the browser falls through to
        // IBM Plex Sans Arabic for Arabic text only (loaded on the /ar site by main.tsx).
        sans: ['Inter', '"IBM Plex Sans Arabic"', 'system-ui', 'sans-serif'],
        heading: ['"Source Serif 4"', '"IBM Plex Sans Arabic"', 'Georgia', 'serif'],
      },
      animation: {
        // `both` keeps the first frame during an animation-delay (no flash before a staggered fade).
        'fade-in': 'fadeIn 0.6s ease-out both',
        'slide-up': 'slideUp 0.6s ease-out',
        'enter': 'enter 0.7s cubic-bezier(0.22, 1, 0.36, 1) both',
      },
      keyframes: {
        fadeIn: {
          '0%': { opacity: '0', transform: 'translateY(10px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
        slideUp: {
          '0%': { transform: 'translateY(100%)' },
          '100%': { transform: 'translateY(0)' },
        },
        enter: {
          '0%': { opacity: '0', transform: 'translateY(16px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
      },
    },
  },
  plugins: [],
}
