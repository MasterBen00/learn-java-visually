# Learn Java Visually

Choose Stack & heap, HashMap, or Generational GC. Use **Next step**, **Back**, and **Reset** to walk through a curated Java snippet. The current line and changes to the runtime model are highlighted. Each lesson includes its JDK 21 reference and a description of what the model simplifies.

A first visit to the production build on HTTPS or localhost installs a same-origin service worker and caches the lessons, so they can be opened again offline once caching completes. The external JDK references require a connection. All step states are deterministic.

## Run and deploy

From this directory with Node 22.12+ (Node 24 recommended), run `npm ci` and `npm run dev`. Run `npm test` to verify the hash example and lesson structure. For offline testing, run `npm run build` and `npm run preview`, open the preview once, wait for the service worker to take control, then reload with the browser offline.

Run `npx wrangler login` to authenticate, then run `npm run deploy`. The [Workers Static Assets configuration](https://developers.cloudflare.com/workers/static-assets/) publishes only `dist/` under the configured Worker name. Change the name in `wrangler.jsonc` if it is already taken in your account. The service worker runs in the browser.
