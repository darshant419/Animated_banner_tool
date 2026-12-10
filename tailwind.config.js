/** @type {import('tailwindcss').Config} */

// Theme colours are CSS variables (RGB channels) set in src/index.css for
// dark (default) and `html[data-theme='light']`, so `bg-ui-850/90` etc. work.
const themed = (name) => `rgb(var(--${name}) / <alpha-value>)`;
const scale = (prefix, shades) => Object.fromEntries(shades.map((s) => [s, themed(`${prefix}-${s}`)]));

export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        // App neutrals: 950 = deepest background … 50 = strongest text (in dark mode).
        ui: scale('ui', [50, 75, 100, 150, 200, 250, 300, 350, 400, 450, 500, 550, 600, 650, 700, 750, 800, 850, 900, 925, 950]),
        // Tailwind's gray, flipped in light mode so text-gray-* stays readable.
        gray: scale('gray', [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950]),
        // Hover / selection tint: white on dark, black on light.
        overlay: themed('overlay'),
        // The area around the artboard in the editor.
        workspace: themed('workspace'),
      },
    },
  },
  plugins: [],
}
