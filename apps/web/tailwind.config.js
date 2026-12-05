/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      // Atkinson Hyperlegible was drawn for readers with low vision; bundled, so it works offline
      fontFamily: {
        sans: ['"Atkinson Hyperlegible Next Variable"', 'system-ui', 'sans-serif'],
      },
      colors: {
        // Greys with a little warmth, like daylight on paper. Replaces Tailwind's cool grey everywhere.
        gray: {
          50: '#f6f5f2',
          100: '#efeeea',
          200: '#e4e2dd',
          300: '#cfccc6',
          400: '#8f8a82',
          500: '#6b665e',
          600: '#524d46',
          700: '#403c36',
          800: '#2a2723',
          900: '#1c1a17',
        },
        // Pharmacy green, the one accent: the action to take now, the selection, a taken dose.
        // White text on 600 is 5.4:1.
        primary: {
          50: '#eef7f2',
          100: '#d7efe2',
          200: '#b0dec5',
          300: '#7cc6a1',
          400: '#3fa776',
          500: '#1a8a5a',
          600: '#0e7a4d',
          700: '#0b6640',
          800: '#0a5134',
          900: '#083f29',
        },
        success: {
          50: '#eef7f2',
          500: '#1a8a5a',
          600: '#0e7a4d',
          700: '#0e7a4d',
          800: '#0b6640',
        },
        warning: {
          50: '#fffbeb',
          500: '#f59e0b',
          600: '#d97706',
          700: '#b45309',
          800: '#92400e',
        },
        danger: {
          50: '#fef2f2',
          500: '#ef4444',
          600: '#dc2626',
          700: '#b91c1c',
          800: '#991b1b',
        },
      },
      fontSize: {
        'xl-elderly': '1.375rem', // 22px
        '2xl-elderly': '1.625rem', // 26px
        '3xl-elderly': '1.875rem', // 30px
      },
      transitionTimingFunction: {
        DEFAULT: 'cubic-bezier(0.22, 1, 0.36, 1)',
      },
      spacing: {
        'touch': '3rem', // 48px minimum touch target
        'touch-lg': '3.75rem', // 60px for larger buttons
      },
    },
  },
  plugins: [],
}
