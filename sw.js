// Service Worker for My Web Maze - Offline Support
const CACHE_NAME = 'maze-gen-v1.4.0';

// Resources to cache immediately. Paths are relative to this file, because the
// app may be served from a subfolder, as on GitHub Pages.
const STATIC_ASSETS = [
  './',
  'index.html',
  'classic.html',
  'css/maze.css',
  'css/organic.css',
  'js/maze-core.js',
  'js/maze-ui.js',
  'js/maze-difficulty-scorer.js',
  'js/maze-enhanced.js',
  'js/maze-optimizer.js',
  'js/maze-hard-mode.js',
  'js/maze-path-manager.js',
  'js/ui-manager.js',
  'js/event-manager.js',
  'js/pwa-manager.js',
  'js/main.js',
  'js/maze-score.js',
  'js/run-tracker.js',
  'js/mode-switch.js',
  'js/organic-maze.js',
  'js/hedge-flora.js',
  'js/woodcut.js',
  'js/twine.js',
  'js/hedge-renderer.js',
  'js/bee.js',
  'js/organic-ui.js',
  'lib/rough.js',
  'lib/jspdf.umd.min.js',
  'assets/favicon.ico',
  'assets/fonts/NanumPenScript-Regular.ttf',
  'assets/fonts/OFL.txt',
  'assets/fonts/myalchemy-roman.woff2',
  'assets/fonts/myalchemy-italic.woff2',
  'assets/fonts/OFL-Myalchemy-Roman.txt',
  'assets/images/app-icon/icon-192.png',
  'assets/images/app-icon/icon-512.png',
  'assets/images/app-icon/icon-maskable-512.png',
  'assets/images/app-icon/apple-touch-icon.png',
  'assets/images/mode-classic.svg',
  'assets/images/mode-hedge.svg',
  'assets/images/bee.svg',
  'assets/images/icons/classic.svg',
  'assets/images/icons/hedge.svg',
  'assets/images/icons/easy.svg',
  'assets/images/icons/medium.svg',
  'assets/images/icons/hard.svg',
  'assets/images/icons/time.svg',
  'assets/images/icons/solution.svg',
  'assets/images/icons/svg.svg',
  'assets/images/icons/png.svg',
  'assets/images/icons/new.svg',
  'assets/images/icons/number.svg',
  'assets/images/icons/restart.svg',
  'assets/images/paper.webp',
  'assets/images/corner.svg',
  'manifest.json'
];

// Install event - cache static assets
self.addEventListener('install', (event) => {
  console.log('Service Worker: Installing...');
  
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => {
        console.log('Service Worker: Caching assets');
        return cache.addAll(STATIC_ASSETS);
      })
      .then(() => {
        console.log('Service Worker: Assets cached successfully');
        return self.skipWaiting();
      })
      .catch((error) => {
        console.error('Service Worker: Failed to cache assets', error);
      })
  );
});

// Activate event - clean up old caches
self.addEventListener('activate', (event) => {
  console.log('Service Worker: Activating...');
  
  event.waitUntil(
    caches.keys()
      .then((cacheNames) => {
        return Promise.all(
          cacheNames.map((cacheName) => {
            // Delete old caches that don't match current version
            if (cacheName !== CACHE_NAME && cacheName.startsWith('maze-gen-')) {
              console.log('Service Worker: Deleting old cache', cacheName);
              return caches.delete(cacheName);
            }
          })
        );
      })
      .then(() => {
        console.log('Service Worker: Activated successfully');
        return self.clients.claim();
      })
  );
});

// Fetch event - serve from cache, fallback to network
self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  
  // Skip non-GET requests
  if (request.method !== 'GET') {
    return;
  }
  
  // Skip chrome-extension and other non-http requests
  if (!url.protocol.startsWith('http')) {
    return;
  }
  
  event.respondWith(
    caches.match(request)
      .then((cachedResponse) => {
        // Return cached version if available
        if (cachedResponse) {
          console.log('Service Worker: Serving from cache', request.url);
          return cachedResponse;
        }
        
        // Otherwise, fetch from network
        console.log('Service Worker: Fetching from network', request.url);
        return fetch(request)
          .then((response) => {
            // Don't cache non-successful responses
            if (!response || response.status !== 200 || response.type !== 'basic') {
              return response;
            }
            
            // Clone the response for caching
            const responseToCache = response.clone();
            
            // Cache the response
            caches.open(CACHE_NAME)
              .then((cache) => {
                cache.put(request, responseToCache);
                console.log('Service Worker: Cached new resource', request.url);
              });
            
            return response;
          })
          .catch((error) => {
            console.error('Service Worker: Network fetch failed', request.url, error);
            
            // For navigation requests, return the cached index.html
            if (request.mode === 'navigate') {
              return caches.match('index.html');
            }
            
            // For other requests, you might want to return a custom offline page
            throw error;
          });
      })
  );
});

// Handle background sync (if supported)
self.addEventListener('sync', (event) => {
  console.log('Service Worker: Background sync', event.tag);
  
  if (event.tag === 'background-sync') {
    event.waitUntil(
      // Handle any background sync tasks here
      Promise.resolve()
    );
  }
});

// Handle push notifications (if needed in the future)
self.addEventListener('push', (event) => {
  console.log('Service Worker: Push notification received');
  
  const options = {
    body: event.data ? event.data.text() : 'New maze available!',
    icon: 'assets/images/app-icon/icon-192.png',
    badge: 'assets/images/app-icon/icon-192.png',
    vibrate: [100, 50, 100],
    data: {
      dateOfArrival: Date.now(),
      primaryKey: 1
    }
  };
  
  event.waitUntil(
    self.registration.showNotification('My Web Maze', options)
  );
});

// Handle notification clicks
self.addEventListener('notificationclick', (event) => {
  console.log('Service Worker: Notification clicked');
  
  event.notification.close();
  
  event.waitUntil(
    clients.openWindow('./')
  );
});

// Handle messages from the main thread
self.addEventListener('message', (event) => {
  console.log('Service Worker: Message received', event.data);
  
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
  
  if (event.data && event.data.type === 'GET_VERSION') {
    event.ports[0].postMessage({ version: CACHE_NAME });
  }
});
