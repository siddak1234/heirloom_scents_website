import { z } from "zod";

const siteSchema = z.object({
  name: z.string(),
  tagline: z.string(),
  description: z.string(),
  url: z.url(),
  locality: z.string(),
  region: z.string(),
  serviceArea: z.string(),
  instagram: z.string(),
  copyrightYear: z.number().int(),
  /** The dark strip above the nav on every page. */
  announcement: z.object({ notice: z.string(), cta: z.string() }),
});

/*
 * There is deliberately no public contact address. The artboards showed
 * `hello@heirloomscents.com` under a note reading "Email & phone stubs, to
 * confirm"; that mailbox does not exist, so it is not displayed anywhere.
 * Instagram and the booking form are the two contact routes that work. The
 * calendar invite comes from Calendly, so the site needs no mailbox of its own.
 *
 * `announcement.notice` and `copyrightYear` are the two values on the site
 * tied to a calendar: the notice names the booking year, and every footer
 * prints the © year. Both live here so each is changed in one place, not
 * hunted for in markup.
 */
export const SITE = siteSchema.parse({
  name: "Heirloom Scents",
  tagline: "Memory, bottled.",
  description: "A luxury fragrance bar for weddings, celebrations & everything worth remembering.",
  url: "https://heirloomscents.com",
  locality: "Dallas",
  region: "Texas",
  serviceArea: "Dallas–Fort Worth",
  instagram: "@heirloomscents",
  copyrightYear: 2026,
  announcement: {
    notice: "Now booking dates for 2027",
    cta: "Book Now",
  },
});

/** The profile `SITE.instagram` names. Every Instagram link on the site uses this one. */
export const INSTAGRAM_URL = `https://www.instagram.com/${SITE.instagram.replace("@", "")}`;
