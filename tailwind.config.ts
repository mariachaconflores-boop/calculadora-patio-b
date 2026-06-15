import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./components/**/*.{js,ts,jsx,tsx,mdx}",
    "./app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        meli: {
          yellow: "#FFE600",
          blue: "#3483FA",
          dark: "#1A1A2E",
          gray: "#EBEBEB",
        },
      },
    },
  },
  plugins: [],
};
export default config;
