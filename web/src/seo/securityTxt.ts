/**
 * `/.well-known/security.txt` (RFC 9116): where to report a vulnerability. The build writes
 * it once a contact address is configured (`VITE_LEGAL_EMAIL`).
 */

/** How long a build's file holds: the RFC wants it refreshed at least once a year. */
const VALID_DAYS = 300;

export function securityTxt(siteUrl: string, email: string, builtAt: Date): string {
  const expires = new Date(builtAt.getTime() + VALID_DAYS * 24 * 60 * 60 * 1000);
  return [
    `Contact: mailto:${email}`,
    `Expires: ${expires.toISOString()}`,
    "Preferred-Languages: fr, en",
    `Canonical: ${siteUrl}/.well-known/security.txt`,
    "",
  ].join("\n");
}
