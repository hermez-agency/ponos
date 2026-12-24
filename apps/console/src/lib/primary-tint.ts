/* What is filled with the primary by hand — a chosen option, a count — rather
 * than drawn by `Button` or `Badge`: it wears their dark tint all the same, or a
 * solid orange pill beside a tinted button would read as the louder of the two.
 * Apart from `ui/`, which is the registry's. */
export const PRIMARY_FILL =
  "bg-primary text-primary-foreground dark:bg-primary/45 dark:text-[color-mix(in_oklab,var(--primary)_25%,white)]"

/* The full line round it, for what has no border of its own to colour. */
export const PRIMARY_EDGE = "dark:inset-ring dark:inset-ring-primary"

/* For a fill that is pressed: it stays itself under the pointer. */
export const PRIMARY_HOVER =
  "hover:bg-primary hover:text-primary-foreground dark:hover:bg-primary/55 dark:hover:text-[color-mix(in_oklab,var(--primary)_25%,white)]"
