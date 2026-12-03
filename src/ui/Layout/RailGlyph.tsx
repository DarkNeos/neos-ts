const paths = {
  "/": "M4 5h7l5 5-4 4-8-8zm17 0h7v1l-8 8-4-4zm7 22h-7l-5-5 4-4 8 8zM11 27H4v-1l8-8 4 4zm1-11 4-4 4 4-4 4z",
  "/match":
    "M2 3h7l14 15-5 4L4 8zm21 0h7l-2 6-7 7-4-4zM6 21l5-5 4 4-5 5 1 1-3 3-5-5 2-3zm17-3 6 6-5 5-3-3 1-1-4-4z",
  "/build": "M8 3h20v21h-5V8H8zM3 11h17v18H3zm4 4v10h9V15zm2 5 3-3 2 2-3 3z",
};
export const RailGlyph = ({ route }: { route: keyof typeof paths }) => (
  <svg
    viewBox="0 0 32 32"
    fill="currentColor"
    aria-hidden="true"
    focusable="false"
  >
    <path d={paths[route]} fillRule="evenodd" />
  </svg>
);
