import { theme, type ThemeConfig } from "antd";

export const lobbyTheme: ThemeConfig = {
  inherit: false,
  algorithm: theme.defaultAlgorithm,
  token: {
    colorPrimary: "#315f64",
    colorText: "#1e2b30",
    colorBorder: "#a5b4ae",
    borderRadius: 2,
    fontFamily: "system-ui, sans-serif",
  },
};
