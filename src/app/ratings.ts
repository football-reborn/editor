// The rating to half-star conversion the rating fields and lists share: 0–13 is 0.5, then +0.5 every 19 from 14, so 242–255 is 7.

/** The half-star value of a 0–255 rating. */
export function starsOfRating(rating: number): number {
  const r = Math.max(0, Math.min(255, Math.round(rating)))
  if (r <= 13) return 0.5
  return Math.min(7, 0.5 + 0.5 * (Math.floor((r - 14) / 19) + 1))
}

/** A rating clamped to 0–255. */
export const clampRating = (n: number): number => Math.max(0, Math.min(255, Math.round(n)))
