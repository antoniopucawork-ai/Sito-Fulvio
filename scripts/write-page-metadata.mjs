import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { getPageUrl, indexablePaths } from "../src/siteMetadata.js";

const output = new URL("../dist/", import.meta.url);
const template = await readFile(new URL("index.html", output), "utf8");
const redirects = await readFile(new URL("_redirects", output), "utf8");
const pages = new URL("page-html/", output);

if (!template.includes("</head>") || !redirects.includes("/*")) {
  throw new Error("Il template HTML o il fallback SPA del build non è disponibile.");
}

await mkdir(pages, { recursive: true });

const pageRedirects = [];
for (const path of indexablePaths) {
  const url = getPageUrl(path);
  const html = template.replace(
    "</head>",
    `  <link rel="canonical" href="${url}">\n    <meta property="og:url" content="${url}">\n  </head>`,
  );

  if (path === "/") {
    await writeFile(new URL("index.html", output), html);
    continue;
  }

  const file = join("page-html", `${path.slice(1)}.html`);
  await writeFile(new URL(file, output), html);
  pageRedirects.push(`${path}    /${file}    200`);
}

const fallback = redirects.replace("/index.html", "/spa.html");
await writeFile(new URL("spa.html", output), template);
await writeFile(
  new URL("_redirects", output),
  `${pageRedirects.join("\n")}\n${fallback}`,
);
