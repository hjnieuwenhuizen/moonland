// Retire the old offline shell without touching local tour data.
self.addEventListener("install", (event) => event.waitUntil(self.skipWaiting()));

self.addEventListener("activate", (event) => {
    event.waitUntil(retireLegacyCache());
});

async function retireLegacyCache() {
    const keys = await caches.keys();
    for (const key of keys) {
        if (key.startsWith("sw-precache-v3-sw-precache-webpack-plugin-")) {
            await caches.delete(key);
        }
    }
    await self.clients.claim();
    await self.registration.unregister();
}
