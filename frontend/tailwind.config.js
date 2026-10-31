import daisyui from 'daisyui';

export default {
  content: ['./index.html', './src/**/*.{vue,js}'],
  theme: {
    extend: {
      fontFamily: { sans: ['system-ui', '-apple-system', 'Segoe UI', 'Roboto', 'sans-serif'] },
    },
  },
  plugins: [daisyui],
  daisyui: {
    logs: false,
    darkTheme: 'rumbo-oscuro',
    themes: [
      {
        rumbo: {
          primary: '#111111',
          'primary-content': '#ffffff',
          secondary: '#2563eb',
          'secondary-content': '#ffffff',
          accent: '#06c167',
          'accent-content': '#04130a',
          neutral: '#1f2937',
          'neutral-content': '#f9fafb',
          'base-100': '#ffffff',
          'base-200': '#f3f4f6',
          'base-300': '#e5e7eb',
          'base-content': '#111827',
          info: '#2563eb',
          success: '#06c167',
          warning: '#f59e0b',
          error: '#e11d48',
          '--rounded-box': '1rem',
          '--rounded-btn': '0.75rem',
        },
      },
      {
        'rumbo-oscuro': {
          primary: '#ffffff',
          'primary-content': '#111111',
          secondary: '#60a5fa',
          'secondary-content': '#0b1220',
          accent: '#06c167',
          'accent-content': '#04130a',
          neutral: '#262d38',
          'neutral-content': '#e6edf3',
          'base-100': '#161b22',
          'base-200': '#0d1117',
          'base-300': '#262d38',
          'base-content': '#e6edf3',
          info: '#60a5fa',
          success: '#3ddc84',
          warning: '#fbbf24',
          error: '#fb7185',
          '--rounded-box': '1rem',
          '--rounded-btn': '0.75rem',
        },
      },
    ],
  },
};
