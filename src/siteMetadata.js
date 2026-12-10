const siteOrigin = "https://www.studiomartello.eu";

export const indexablePaths = [
  "/",
  "/servizi",
  "/sicurezza-sul-lavoro",
  "/formazione",
  "/servizi-per-privati",
  "/contatti",
  "/chi-sono",
];

export function getPageUrl(pathname) {
  const path = pathname.replace(/\/+$/, "") || "/";
  return indexablePaths.includes(path) ? new URL(path, siteOrigin).href : null;
}
