import { createTheme } from "@mantine/core";

export const theme = createTheme({
  fontFamily: "'Inter Variable', Arial, sans-serif",
  fontFamilyMonospace: "var(--mono)",
  headings: { fontFamily: "var(--display)" },
  defaultRadius: 6,
  colors: {
    amber: [
      "#fff9e8",
      "#fff2cd",
      "#ffe198",
      "#ffd270",
      "#fbc356",
      "#f9bd4e",
      "#f5b844",
      "#e7a02a",
      "#cc8419",
      "#a56612",
    ],
    dark: [
      "#f4f2e9",
      "#deded7",
      "#b5b6ad",
      "#92958b",
      "#51534c",
      "#393b35",
      "#292b26",
      "#20221f",
      "#191b18",
      "#121311",
    ],
  },
  primaryColor: "amber",
  primaryShade: 6,
  autoContrast: true,
});
