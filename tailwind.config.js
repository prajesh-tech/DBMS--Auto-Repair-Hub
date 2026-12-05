/** @type {import('tailwindcss').Config} */
const colorTokens = [
  'surface',
  'surface-dim',
  'surface-bright',
  'surface-container-lowest',
  'surface-container-low',
  'surface-container',
  'surface-container-high',
  'surface-container-highest',
  'on-surface',
  'on-surface-variant',
  'inverse-surface',
  'inverse-on-surface',
  'outline',
  'outline-variant',
  'surface-tint',
  'primary',
  'on-primary',
  'primary-container',
  'on-primary-container',
  'inverse-primary',
  'secondary',
  'on-secondary',
  'secondary-container',
  'on-secondary-container',
  'tertiary',
  'on-tertiary',
  'tertiary-container',
  'on-tertiary-container',
  'warning',
  'on-warning',
  'warning-container',
  'on-warning-container',
  'error',
  'on-error',
  'error-container',
  'on-error-container',
  'primary-fixed',
  'primary-fixed-dim',
  'on-primary-fixed',
  'on-primary-fixed-variant',
  'secondary-fixed',
  'secondary-fixed-dim',
  'on-secondary-fixed',
  'on-secondary-fixed-variant',
  'tertiary-fixed',
  'tertiary-fixed-dim',
  'on-tertiary-fixed',
  'on-tertiary-fixed-variant',
  'background',
  'on-background',
  'surface-variant'
];

module.exports = {
  content: ['./public/**/*.html', './public/js/**/*.js'],
  theme: {
    extend: {
      colors: Object.fromEntries(
        colorTokens.map((key) => [key, `rgb(var(--rgb-${key}) / <alpha-value>)`])
      ),
      borderRadius: {
        sm: 'var(--radius-sm)',
        DEFAULT: 'var(--radius-default)',
        md: 'var(--radius-md)',
        lg: 'var(--radius-lg)',
        xl: 'var(--radius-xl)',
        full: 'var(--radius-full)'
      },
      spacing: {
        'space-xs': 'var(--space-xs)',
        'space-sm': 'var(--space-sm)',
        'space-md': 'var(--space-md)',
        'space-lg': 'var(--space-lg)',
        'space-xl': 'var(--space-xl)',
        gutter: 'var(--gutter)',
        'gutter-mobile': 'var(--gutter)',
        margin: 'var(--margin)'
      },
      boxShadow: {
        'level-1': 'var(--elevation-1)',
        'level-2': 'var(--elevation-2)',
        'level-3': 'var(--elevation-3)'
      },
      zIndex: {
        nav: 'var(--layer-nav)',
        dropdown: 'var(--layer-dropdown)',
        modal: 'var(--layer-modal)',
        toast: 'var(--layer-toast)'
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', '"Segoe UI"', 'sans-serif'],
        'headline-lg': ['Inter', 'system-ui', '-apple-system', '"Segoe UI"', 'sans-serif'],
        'headline-md': ['Inter', 'system-ui', '-apple-system', '"Segoe UI"', 'sans-serif'],
        title: ['Inter', 'system-ui', '-apple-system', '"Segoe UI"', 'sans-serif'],
        'body-lg': ['Inter', 'system-ui', '-apple-system', '"Segoe UI"', 'sans-serif'],
        'body-md': ['Inter', 'system-ui', '-apple-system', '"Segoe UI"', 'sans-serif'],
        label: ['Inter', 'system-ui', '-apple-system', '"Segoe UI"', 'sans-serif'],
        caption: ['Inter', 'system-ui', '-apple-system', '"Segoe UI"', 'sans-serif']
      },
      fontSize: {
        'headline-lg': ['32px', { lineHeight: '40px', fontWeight: '600' }],
        'headline-md': ['24px', { lineHeight: '32px', fontWeight: '600' }],
        title: ['18px', { lineHeight: '26px', fontWeight: '600' }],
        'body-lg': ['16px', { lineHeight: '24px', fontWeight: '400' }],
        'body-md': ['14px', { lineHeight: '20px', fontWeight: '400' }],
        label: ['14px', { lineHeight: '20px', fontWeight: '500' }],
        caption: ['12px', { lineHeight: '16px', fontWeight: '400' }]
      },
      screens: {
        mobile: '360px',
        tablet: '768px',
        desktop: '1280px'
      },
      transitionDuration: {
        fast: 'var(--motion-fast)',
        base: 'var(--motion-base)'
      },
      transitionTimingFunction: {
        standard: 'var(--motion-easing)'
      }
    }
  }
};
