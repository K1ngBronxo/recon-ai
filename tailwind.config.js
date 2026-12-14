/** @type {import('tailwindcss').Config} */
export default {
  darkMode: "class",
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        ink: {
          950: "var(--bg)",
          900: "var(--bg-raised)",
          850: "var(--bg-raised)",
          800: "var(--surface-3)",
          750: "var(--surface-4)",
          700: "var(--surface-4)",
          600: "var(--line-4)",
        },
        surface: {
          50: "var(--surface-1)",
          100: "var(--surface-1)",
          200: "var(--surface-2)",
          300: "var(--surface-3)",
          400: "var(--surface-4)",
          500: "var(--surface-5)",
        },
        line: {
          100: "var(--line-1)",
          200: "var(--line-2)",
          300: "var(--line-3)",
          500: "var(--line-5)",
        },
        accent: {
          DEFAULT: "var(--accent)",
          hi: "var(--accent-strong)",
          soft: "var(--accent-soft)",
          ink: "var(--accent-ink)",
        },
        heading: "var(--text)",
        muted: "var(--text-muted)",
        faint: "var(--text-faint)",
        gold: {
          200: "#dbe2ff",
          300: "#b7c4ff",
          400: "#8aa0ff",
          500: "#3d63e6",
          600: "#1f49d8",
          700: "#15359f",
        },
      },
      fontFamily: {
        sans: [
          "Bricolage Grotesque",
          "system-ui",
          "-apple-system",
          "Segoe UI",
          "Roboto",
          "sans-serif",
        ],
        mono: [
          "JetBrains Mono",
          "ui-monospace",
          "SFMono-Regular",
          "Menlo",
          "Consolas",
          "monospace",
        ],
      },
      boxShadow: {
        gold: "0 0 24px rgba(212, 175, 55, 0.25)",
        card: "var(--shadow-card)",
      },
      keyframes: {
        fadeUp: {
          "0%": { opacity: "0", transform: "translateY(10px)" },
          "100%": { opacity: "1", transform: "translateY(0)" },
        },
        pulseGold: {
          "0%, 100%": { boxShadow: "0 0 0 0 rgba(212,175,55,0.35)" },
          "50%": { boxShadow: "0 0 0 8px rgba(212,175,55,0)" },
        },
        shimmer: {
          "0%": { backgroundPosition: "-400px 0" },
          "100%": { backgroundPosition: "400px 0" },
        },
        spinSlow: {
          "0%": { transform: "rotate(0deg)" },
          "100%": { transform: "rotate(360deg)" },
        },
        // Sweeps a short bar across the track. Used where the work has started
        // but its size is not known yet — contacting GitHub, for instance.
        indeterminate: {
          "0%": { transform: "translateX(-100%)" },
          "100%": { transform: "translateX(320%)" },
        },
      },
      animation: {
        fadeUp: "fadeUp 0.35s ease-out both",
        pulseGold: "pulseGold 2s ease-in-out infinite",
        shimmer: "shimmer 1.6s linear infinite",
        spinSlow: "spinSlow 8s linear infinite",
        indeterminate: "indeterminate 1.15s ease-in-out infinite",
      },
    },
  },
  plugins: [],
};
