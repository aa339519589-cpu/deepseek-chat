import type { Config } from 'tailwindcss';

const config: Config = {
  content: [
    './pages/**/*.{js,ts,jsx,tsx,mdx}',
    './components/**/*.{js,ts,jsx,tsx,mdx}',
    './app/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  theme: {
    extend: {
      colors: {
        paper: {
          50: '#faf8f4',
          100: '#f5f0e8',
          200: '#ede4d3',
          300: '#e0d2b4',
          400: '#d4be93',
          500: '#c8a96f',
          600: '#b89251',
          700: '#9a7943',
          800: '#80633c',
          900: '#6b5235',
        },
        ink: {
          50: '#f5f5f0',
          100: '#e0dfd8',
          200: '#c2c0b5',
          300: '#a09e8f',
          400: '#7d7b6b',
          500: '#5d5b4f',
          600: '#424138',
          700: '#33322b',
          800: '#24231e',
          900: '#1a1915',
        },
      },
      fontFamily: {
        sans: ['-apple-system', 'BlinkMacSystemFont', '"Segoe UI"', 'Roboto', '"Noto Sans SC"', '"PingFang SC"', '"Microsoft YaHei"', 'sans-serif'],
        mono: ['"SF Mono"', '"Fira Code"', '"Cascadia Code"', 'Menlo', 'Monaco', 'Consolas', 'monospace'],
      },
    },
  },
  plugins: [],
};

export default config;
