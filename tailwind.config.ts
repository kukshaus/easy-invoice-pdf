import type { Config } from "tailwindcss";

const config: Config = {
  darkMode: ["class"],
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
    "./content/**/*.{md,mdx}",
  ],
  theme: {
    extend: {
      fontFamily: {
        sans: [
          "var(--font-body)",
          "var(--font-inter)",
          "Inter",
          "Arial",
          "Helvetica",
          "sans-serif",
        ],
      },
      colors: {
        background: "var(--background)",
        foreground: "var(--foreground)",
        // Cool light canvas, white cards, a dark indigo rail and one
        // periwinkle accent. Amber means "needs attention", green "settled".
        ink: {
          DEFAULT: "#141726",
          muted: "#3A3F55",
          soft: "#6B7086",
          faint: "#A0A5B8",
        },
        brand: {
          DEFAULT: "#5B6CF2",
          50: "#EEF0FF",
          100: "#DDE2FE",
          200: "#C9D0FC",
          300: "#AAB4F9",
          600: "#4553DE",
          700: "#3643BF",
        },
        canvas: "#F3F4F8",
        surface: {
          DEFAULT: "#F7F8FB",
          strong: "#EEF0F6",
        },
        line: {
          DEFAULT: "#E6E8EF",
          soft: "#EEF0F5",
          strong: "#D3D7E3",
        },
        rail: {
          DEFAULT: "#171A27",
          2: "#222536",
          3: "#2D3145",
          text: "#8C91A8",
        },
        ok: { DEFAULT: "#17905D", tint: "#E6F6EE" },
        warn: {
          DEFAULT: "#B8720F",
          bright: "#EF9D34",
          tint: "#FEF4E3",
          line: "#F5D9A6",
        },
        bad: { DEFAULT: "#D2463E", tint: "#FDECEB" },
        teal: { DEFAULT: "#2BB3A3", tint: "#E4F6F3" },
      },
      boxShadow: {
        card: "0 1px 2px rgb(20 23 38 / 0.03)",
        lift: "0 1px 2px rgb(20 23 38 / 0.04), 0 14px 28px -16px rgb(31 40 90 / 0.22)",
        pop: "0 24px 48px -20px rgb(20 23 38 / 0.35)",
      },
      borderRadius: {
        lg: "var(--radius)",
        md: "calc(var(--radius) - 2px)",
        sm: "calc(var(--radius) - 4px)",
      },
      keyframes: {
        "accordion-down": {
          from: {
            height: "0",
          },
          to: {
            height: "var(--radix-accordion-content-height)",
          },
        },
        "accordion-up": {
          from: {
            height: "var(--radix-accordion-content-height)",
          },
          to: {
            height: "0",
          },
        },
        heartbeat: {
          "0%": { transform: "scale(1)" },
          "25%": { transform: "scale(1.4)" },
          "50%": { transform: "scale(1)" },
          "75%": { transform: "scale(1.4)" },
          "100%": { transform: "scale(1)" },
        },
      },
      animation: {
        "accordion-down": "accordion-down 0.2s ease-out",
        "accordion-up": "accordion-up 0.2s ease-out",
        heartbeat: "heartbeat 3s ease-in-out infinite 25s", // 3s = duration of animation, infinite = repeat forever, 25s = delay before starting animation
      },
    },
  },
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  plugins: [require("tailwindcss-animate"), require("@tailwindcss/typography")],
};
export default config;
