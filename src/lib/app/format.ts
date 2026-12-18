/** A number as the app writes it: rounded, with thousands separators ("12,345"). */
export const num = (n: number): string => Math.round(n).toLocaleString("en");

/** Seconds as the game shows a time, minutes and seconds: 155 → "2:35". */
export const clock = (s: number): string =>
  `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
