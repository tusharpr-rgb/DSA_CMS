import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./src/**/*.{js,ts,jsx,tsx,mdx}"],
  theme: {
    extend: {
      colors: {
        msi: {
          red: "#E21521",
          navy: "#0F172A",
          ink: "#334155",
          muted: "#64748B",
          line: "#E2E8F0",
          canvas: "#F1F5F9",
        },
      },
      boxShadow: {
        card: "0 1px 2px rgb(16 24 40 / 0.04), 0 3px 10px rgb(16 24 40 / 0.03)",
      },
    },
  },
  plugins: [],
};

export default config;
