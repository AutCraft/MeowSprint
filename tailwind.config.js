/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  darkMode: ['class', '[data-theme="dark"]'],
  theme: {
    extend: {
      colors: {
        primary: 'rgb(var(--color-primary) / <alpha-value>)',
        'on-primary': 'rgb(var(--color-on-primary) / <alpha-value>)',
        ink: 'rgb(var(--color-ink) / <alpha-value>)',
        body: 'rgb(var(--color-body) / <alpha-value>)',
        mute: 'rgb(var(--color-mute) / <alpha-value>)',
        hairline: 'rgb(var(--color-hairline) / <alpha-value>)',
        'hairline-strong': 'rgb(var(--color-hairline-strong) / <alpha-value>)',
        canvas: 'rgb(var(--color-canvas) / <alpha-value>)',
        'canvas-soft': 'rgb(var(--color-canvas-soft) / <alpha-value>)',
        'canvas-soft-2': 'rgb(var(--color-canvas-soft-2) / <alpha-value>)',
        link: 'rgb(var(--color-link) / <alpha-value>)',
        'link-deep': 'rgb(var(--color-link-deep) / <alpha-value>)',
        'link-bg-soft': 'rgb(var(--color-link-bg-soft) / <alpha-value>)',
        success: 'rgb(var(--color-success) / <alpha-value>)',
        'success-soft': 'rgb(var(--color-success-soft) / <alpha-value>)',
        'success-deep': 'rgb(var(--color-success-deep) / <alpha-value>)',
        error: 'rgb(var(--color-error) / <alpha-value>)',
        'error-soft': 'rgb(var(--color-error-soft) / <alpha-value>)',
        'error-deep': 'rgb(var(--color-error-deep) / <alpha-value>)',
        warning: 'rgb(var(--color-warning) / <alpha-value>)',
        'warning-soft': 'rgb(var(--color-warning-soft) / <alpha-value>)',
        'warning-deep': 'rgb(var(--color-warning-deep) / <alpha-value>)',
        violet: 'rgb(var(--color-violet) / <alpha-value>)',
        'violet-soft': 'rgb(var(--color-violet-soft) / <alpha-value>)',
        'violet-deep': 'rgb(var(--color-violet-deep) / <alpha-value>)',
        cyan: 'rgb(var(--color-cyan) / <alpha-value>)',
        'cyan-soft': 'rgb(var(--color-cyan-soft) / <alpha-value>)',
        'cyan-deep': 'rgb(var(--color-cyan-deep) / <alpha-value>)',
        'highlight-pink': 'rgb(var(--color-highlight-pink) / <alpha-value>)',
        'highlight-magenta': 'rgb(var(--color-highlight-magenta) / <alpha-value>)',
      },
      fontFamily: {
        sans: ['Geist', 'Inter', 'system-ui', '-apple-system', 'sans-serif'],
        mono: [
          'Geist Mono',
          'JetBrains Mono',
          'ui-monospace',
          'SFMono-Regular',
          'Menlo',
          'Monaco',
          'monospace',
        ],
      },
      borderRadius: {
        none: '0px',
        xs: '4px',
        sm: '6px',
        md: '8px',
        lg: '12px',
        xl: '16px',
        'pill-sm': '64px',
        pill: '100px',
        full: '9999px',
      },
      boxShadow: {
        'level-1': 'inset 0 0 0 1px var(--shadow-border)',
        'level-2':
          '0px 1px 1px var(--shadow-drop-1), 0px 2px 2px var(--shadow-drop-2), inset 0 0 0 1px var(--shadow-border)',
        'level-3':
          '0px 2px 2px var(--shadow-drop-2), 0px 8px 8px -8px var(--shadow-drop-2), inset 0 0 0 1px var(--shadow-border)',
        'level-4':
          '0px 2px 2px var(--shadow-drop-2), 0px 8px 16px -4px var(--shadow-drop-2), inset 0 0 0 1px var(--shadow-border)',
        'level-5':
          '0px 1px 1px var(--shadow-drop-1), 0px 8px 16px -4px var(--shadow-drop-2), 0px 24px 32px -8px var(--shadow-drop-3), inset 0 0 0 1px var(--shadow-border)',
      },
      maxWidth: {
        page: '1400px',
      },
    },
  },
  plugins: [],
};
