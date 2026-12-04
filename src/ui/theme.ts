import { theme, type ThemeConfig } from "antd";

export const themeConfig: ThemeConfig = {
  inherit: false,
  algorithm: theme.defaultAlgorithm,
  token: {
    colorPrimary: "#315f64",
    colorBgElevated: "#f6f8f2",
    colorBgMask: "rgba(13, 26, 30, 0.52)",
    colorText: "#1e2b30",
    colorBorder: "#a5b4ae",
    borderRadius: 2,
    fontFamily: "system-ui, sans-serif",
  },
  components: {
    Button: {
      primaryColor: "#192b30",
      colorTextLightSolid: "#192b30",
      dangerColor: "#fff",
      colorPrimary: "#e1eb51",
      colorPrimaryHover: "#edf578",
      colorPrimaryActive: "#ced840",
      defaultHoverColor: "#245055",
      defaultHoverBorderColor: "#315f64",
      defaultHoverBg: "#edf2e9",
      defaultActiveColor: "#192b30",
      defaultActiveBorderColor: "#253e42",
      defaultActiveBg: "#dde6dc",
      primaryShadow: "none",
    },
    Alert: {
      colorErrorBg: "#faeee9",
      colorErrorBorder: "#bf897a",
      colorError: "#954631",
    },
    Layout: { bodyBg: "transparent" },
  },
};
