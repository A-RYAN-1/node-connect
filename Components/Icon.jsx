import React from "react";

// Stroke icons on a 24 px grid, drawn with currentColor so they follow the text colour.
const PATHS = {
  back: "M15 5l-7 7 7 7",
  chat: "M4 5h16v11H9l-5 4V5z",
  people: "M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2.5 20c0-3.3 2.9-5.5 6.5-5.5s6.5 2.2 6.5 5.5M16 4.5a3.2 3.2 0 0 1 0 6M18 14.7c2 .6 3.5 2.2 3.5 5.3",
  mine: "M12 3 4 7v5c0 4.4 3.2 7.6 8 9 4.8-1.4 8-4.6 8-9V7l-8-4zM9 12l2.2 2.2L15.5 10",
  board: "M8 4h8v6a4 4 0 0 1-8 0V4zM8 6H4v1.5A3.5 3.5 0 0 0 8 11M16 6h4v1.5A3.5 3.5 0 0 1 16 11M12 14v4M8.5 20h7",
  lock: "M6 11h12v9H6v-9zM8.5 11V8a3.5 3.5 0 0 1 7 0v3",
  wallet: "M4 7h14a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H4V7zM4 7V6a2 2 0 0 1 2-2h10M15.5 14h2",
  bell: "M6 16V10a6 6 0 0 1 12 0v6l2 2H4l2-2zM10 21h4",
  bellOff: "M6 16V10a6 6 0 0 1 12 0v6l2 2H4l2-2zM10 21h4M4 4l16 16",
  close: "M6 6l12 12M18 6 6 18",
  plus: "M12 5v14M5 12h14",
  search: "M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20 20l-4-4",
};

const Icon = ({ name, size = 22 }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.8"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    focusable="false"
  >
    <path d={PATHS[name]} />
  </svg>
);

export default Icon;
