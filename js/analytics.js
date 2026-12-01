// Loads Cloudflare Web Analytics (cookie free, no personal data) when a token is set.
import { CONFIG } from "./config.js";

if (CONFIG.CF_ANALYTICS_TOKEN) {
  const s = document.createElement("script");
  s.defer = true;
  s.src = "https://static.cloudflareinsights.com/beacon.min.js";
  s.setAttribute("data-cf-beacon", JSON.stringify({ token: CONFIG.CF_ANALYTICS_TOKEN }));
  document.head.appendChild(s);
}
