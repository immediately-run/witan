// Dates and counts as shown. Names and bodies are untrusted; React escapes them as text children.
export const timeOf = (ts: number): string => new Date(ts).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
export const isoOf = (ts: number): string => new Date(ts).toISOString();
