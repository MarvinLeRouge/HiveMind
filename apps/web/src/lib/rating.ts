/** Difficulty and terrain ratings a puzzle can hold: 1 to 5 by steps of 0.5. */
export const RATINGS: readonly number[] = Array.from(
  { length: 9 },
  (_, i) => 1 + i / 2,
);

/** Formats a rating with one decimal in the given locale, e.g. `2.5` or `2,5`. */
export function formatRating(rating: number, locale: string): string {
  return new Intl.NumberFormat(locale, { minimumFractionDigits: 1 }).format(
    rating,
  );
}
