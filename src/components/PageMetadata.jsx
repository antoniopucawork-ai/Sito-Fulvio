import { useEffect } from "react";
import { useLocation } from "react-router-dom";
import { getPageUrl } from "../siteMetadata.js";

export default function PageMetadata() {
  const { pathname } = useLocation();

  useEffect(() => {
    const url = getPageUrl(pathname);
    const entries = [
      ["link[rel=canonical]", "link", "rel", "canonical", "href"],
      ["meta[property='og:url']", "meta", "property", "og:url", "content"],
    ];

    for (const [selector, tag, type, name, target] of entries) {
      const current = document.head.querySelector(selector);
      if (!url) {
        current?.remove();
        continue;
      }

      const element = current ?? document.createElement(tag);
      element.setAttribute(type, name);
      element.setAttribute(target, url);
      if (!current) document.head.append(element);
    }
  }, [pathname]);

  return null;
}
