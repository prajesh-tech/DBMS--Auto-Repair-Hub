---
name: Fidelity Modern
colors:
  surface: '#fcf8f8'
  surface-dim: '#ddd9d9'
  surface-bright: '#fcf8f8'
  surface-container-lowest: '#ffffff'
  surface-container-low: '#f6f3f2'
  surface-container: '#f1edec'
  surface-container-high: '#ebe7e7'
  surface-container-highest: '#e5e2e1'
  on-surface: '#1c1b1b'
  on-surface-variant: '#444748'
  inverse-surface: '#313030'
  inverse-on-surface: '#f4f0ef'
  outline: '#747878'
  outline-variant: '#c4c7c8'
  surface-tint: '#5d5f5f'
  primary: '#5d5f5f'
  on-primary: '#ffffff'
  primary-container: '#ffffff'
  on-primary-container: '#5d5f5f'
  inverse-primary: '#c6c6c7'
  secondary: '#0050d7'
  on-secondary: '#ffffff'
  secondary-container: '#dbe1ff'
  on-secondary-container: '#003da9'
  tertiary: '#006e11'
  on-tertiary: '#ffffff'
  tertiary-container: '#d7f5d5'
  on-tertiary-container: '#00530a'
  warning: '#8a5000'
  on-warning: '#ffffff'
  warning-container: '#ffddb3'
  on-warning-container: '#4a2800'
  error: '#ba1a1a'
  on-error: '#ffffff'
  error-container: '#ffdad6'
  on-error-container: '#93000a'
  primary-fixed: '#e2e2e2'
  primary-fixed-dim: '#c6c6c7'
  on-primary-fixed: '#1a1c1c'
  on-primary-fixed-variant: '#454747'
  secondary-fixed: '#dbe1ff'
  secondary-fixed-dim: '#b4c5ff'
  on-secondary-fixed: '#00174c'
  on-secondary-fixed-variant: '#003da9'
  tertiary-fixed: '#74ff6c'
  tertiary-fixed-dim: '#00e630'
  on-tertiary-fixed: '#002202'
  on-tertiary-fixed-variant: '#00530a'
  background: '#fcf8f8'
  on-background: '#1c1b1b'
  surface-variant: '#e5e2e1'
glass:
  fill: 'rgba(255, 255, 255, 0.72)'
  fill-strong: 'rgba(255, 255, 255, 0.88)'
  border: 'rgba(255, 255, 255, 0.60)'
  blur: 16px
  blur-strong: 24px
  saturate: '140%'
  scrim: 'rgba(28, 27, 27, 0.40)'
  backdrop: 'radial-gradient(at 10% 10%, #dbe1ff 0, transparent 50%), radial-gradient(at 90% 80%, #d7f5d5 0, transparent 45%), #fcf8f8'
elevation:
  level-1: '0 2px 8px rgba(28, 27, 27, 0.08)'
  level-2: '0 8px 24px rgba(28, 27, 27, 0.12)'
  level-3: '0 16px 48px rgba(28, 27, 27, 0.20)'
layers:
  nav: 100
  dropdown: 200
  modal: 300
  toast: 400
typography:
  fontFamily: 'Inter, system-ui, -apple-system, "Segoe UI", sans-serif'
  headline-lg: { fontSize: 32px, fontWeight: 600, lineHeight: 40px }
  headline-md: { fontSize: 24px, fontWeight: 600, lineHeight: 32px }
  title: { fontSize: 18px, fontWeight: 600, lineHeight: 26px }
  body-lg: { fontSize: 16px, fontWeight: 400, lineHeight: 24px }
  body-md: { fontSize: 14px, fontWeight: 400, lineHeight: 20px }
  label: { fontSize: 14px, fontWeight: 500, lineHeight: 20px }
  caption: { fontSize: 12px, fontWeight: 400, lineHeight: 16px }
rounded:
  sm: 0.25rem
  DEFAULT: 0.5rem
  md: 0.75rem
  lg: 1rem
  xl: 1.5rem
  full: 9999px
spacing:
  space-xs: 0.25rem
  space-sm: 0.5rem
  space-md: 1rem
  space-lg: 1.5rem
  space-xl: 2rem
  gutter: '{space-md}'
  margin: '{space-lg}'
breakpoints:
  mobile: 360px
  tablet: 768px
  desktop: 1280px
motion:
  fast: 150ms
  base: 250ms
  easing: 'cubic-bezier(0.2, 0, 0, 1)'
---
 
# Design System: Fidelity Modern
 
The tokens above are the only source of color and size values. Refer to them by name.
 
## Style
Light glassmorphism for a reliable business tool: frosted panels over a soft gradient. Readability comes before effect.
 
## Color roles
- `secondary` (blue): primary buttons, links, focus rings, selected items.
- `primary` (gray): neutral emphasis and icons.
- `tertiary` (green), `warning`, `error`: status only.
- `tertiary-fixed-dim` (bright green): decoration only, never text or a sole status signal.
 
## Glassmorphism
Apply `glass.backdrop` to the page, fixed behind all content.
 
| Surface | Fill | Blur | Radius | Shadow |
|---|---|---|---|---|
| Card | `fill` | `blur` | `lg` | `level-1` |
| Table or form panel | `fill-strong` | `blur` | `lg` | `level-1` |
| Navigation, sidebar | `fill-strong` | `blur` | none | `level-1` |
| Dropdown | `fill-strong` | `blur-strong` | `md` | `level-2` |
| Modal (over `scrim`) | `fill-strong` | `blur-strong` | `xl` | `level-3` |
| Toast | `fill-strong` | `blur` | `md` | `level-2` |
 
- Every glass surface has a 1px `glass.border` and uses `backdrop-filter: blur() saturate()`, plus the `-webkit-` prefix.
- On `fill`, use only `on-surface` or `on-surface-variant` text. Put links and status text on `fill-strong` or a solid container.
- Never nest blurred surfaces. Do not blur individual table rows or list items.
- Keep inputs solid (`surface-container-lowest`).
- Fallback: without `backdrop-filter` support, or with `prefers-reduced-transparency: reduce`, use solid `surface-container-lowest` with an `outline-variant` border.
 
## Typography
Page title: `headline-lg` (`headline-md` below 768px). Section: `headline-md`. Card or modal title: `title`. Body and tables: `body-md`. Long text: `body-lg`. Buttons and form labels: `label`. Help text: `caption`.
 
## Layout
| Width | Columns | Outer margin | Navigation |
|---|---|---|---|
| Below 768px | 4 | `space-md` | Drawer |
| 768–1279px | 8 | `margin` | Collapsed sidebar |
| 1280px and up | 12 | `margin` | Full sidebar |
 
Support widths from 360px. Use `gutter` between columns and a 1440px maximum content width. Wide tables scroll inside their panel.
 
## Components
- **Buttons:** 40px high (44px on touch), `DEFAULT` radius. Primary: `secondary` / `on-secondary`. Secondary: solid white, `outline` border. Destructive: `error` / `on-error`.
- **Inputs:** 40px high (44px on touch), `DEFAULT` radius, 1px `outline` border, visible label. Errors show an `error` border and a message.
- **Cards:** `space-lg` padding (`space-md` on mobile).
- **Tables:** caption, `label` headers, `outline-variant` dividers, 48px rows.
- **Modals:** maximum width 560px, `space-lg` padding, trap and restore focus.
- **Toasts:** icon plus message, `aria-live="polite"`.
- **Badges:** `full` radius, `caption` text, a container color with its matching `on-` color.
 
## Status colors
| Meaning | Container |
|---|---|
| Pending, low stock | `warning-container` |
| In progress | `secondary-container` |
| Completed, paid | `tertiary-container` |
| Cancelled, overdue, out of stock | `error-container` |
 
Always include a text label; color alone is not enough.
 
## States
- **Hover:** darken the fill by 8%. **Active:** 12%.
- **Focus:** 2px `secondary` outline, 2px offset, on `:focus-visible`.
- **Disabled:** 40% opacity, `disabled` attribute.
- **Loading:** skeleton or spinner. **Empty:** message and next action. **Error:** message and retry.
 
## Icons and motion
Material Symbols, 20px or 24px. Icon-only buttons need `aria-label`. Animate only opacity and transform using `motion` tokens; never animate blur. Respect `prefers-reduced-motion`.
 
## Theme
Light and dark themes. Dark is a token override under `:root[data-theme="dark"]` in `style.css`; never hardcode colors in components. The choice is saved in `localStorage` (`theme`), defaults to the OS preference, and is applied by `js/theme.js` before first paint.
 