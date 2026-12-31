const DAY = 86_400_000;

export const toDays = (iso: string): number => Date.parse(iso) / DAY;
export const addDays = (iso: string, n: number): string => new Date(Date.parse(iso) + n * DAY).toISOString().slice(0, 10);
/** Days from a to b. */
export const daysBetween = (a: string, b: string): number => toDays(b) - toDays(a);
export const addYears = (iso: string, n: number): string => `${Number(iso.slice(0, 4)) + n}${iso.slice(4)}`;
