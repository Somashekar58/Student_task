/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,jsx}"],
  theme: {
    extend: {
      fontFamily: {
        sans: ["Inter", "ui-sans-serif", "system-ui", "sans-serif"],
      },
      colors: {
        ink: "#17212f",
        muted: "#778393",
        brand: "#5b67e8",
      },
      boxShadow: {
        card: "0 8px 30px rgba(27, 38, 59, .055)",
      },
    },
  },
  plugins: [],
};
