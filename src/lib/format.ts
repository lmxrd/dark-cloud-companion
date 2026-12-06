/** A number as the app writes it: rounded, with thousands separators ("12,345"). */
export const num = (n: number): string => Math.round(n).toLocaleString("en");
