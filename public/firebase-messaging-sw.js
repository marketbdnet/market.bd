/* eslint-disable no-undef */
// MarketBD.Net Firebase Cloud Messaging Background Service Worker
// Handles background & closed-tab Web Push notifications and deep-link navigation.

try {
  importScripts('https://www.gstatic.com/firebasejs/10.14.1/firebase-app-compat.js');
  importScripts('https://www.gstatic.com/firebasejs/10.14.1/firebase-messaging-compat.js');
} catch (_err) {
  // Offline or CDN blocked: standard push & notificationclick listeners below remain active
}

function buildTargetOpenUrl(rawRoute) {
  var route = String(rawRoute || '#/home').trim();
  if (!route) route = '#/home';
  if (route.startsWith('http://') || route.startsWith('https://')) {
    return route;
  }
  var cleanRoute = route.startsWith('#') ? route : '#' + (route.startsWith('/') ? route : '/' + route);
  return self.location.origin + '/?notif_url=' + encodeURIComponent(cleanRoute);
}

if (typeof firebase !== 'undefined' && firebase.apps && firebase.messaging) {
  try {
    if (!firebase.apps.length) {
      firebase.initializeApp({
        apiKey: 'AIzaSyABj8fEtvGXPjwHlpTmNMlPkd6_TQ0WgTw',
        projectId: 'marketbdnet',
        appId: '1:1021638538195:web:3f5390251b7b97fb61b526',
        messagingSenderId: '1021638538195'
      });
    }
    var messaging = firebase.messaging();
    messaging.onBackgroundMessage(function (payload) {
      var data = (payload && payload.data) || {};
      var notif = (payload && payload.notification) || {};
      var title = notif.title || data.title || 'MarketBD.Net';
      var body = notif.body || data.body || 'আপনার অ্যাকাউন্টে নতুন নোটিফিকেশন এসেছে।';
      var route = data.route || data.url || (payload && payload.fcmOptions && payload.fcmOptions.link) || '#/home';
      var tag = data.dedupKey || data.notificationId || 'marketbd_fcm';

      return self.registration.showNotification(title, {
        body: body,
        icon: notif.icon || '/favicon-192x192.png',
        badge: '/favicon-96x96.png',
        tag: tag,
        vibrate: [200, 100, 200],
        data: {
          url: route,
          route: route,
          category: data.category || 'admin_announcement',
          notificationId: data.notificationId || ''
        },
        actions: [{ action: 'open', title: 'দেখুন' }]
      });
    });
  } catch (_initErr) {
    // Graceful fallback to raw push listener
  }
}

self.addEventListener('notificationclick', function (event) {
  event.notification.close();
  var notifData = (event.notification && event.notification.data) || {};
  var rawRoute = notifData.route || notifData.url || '#/home';
  var openUrl = buildTargetOpenUrl(rawRoute);

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (clientList) {
      for (var i = 0; i < clientList.length; i++) {
        var client = clientList[i];
        if (client && 'focus' in client) {
          try {
            client.postMessage({
              type: 'MARKETBD_NAVIGATE',
              url: rawRoute,
              notificationId: notifData.notificationId || ''
            });
          } catch (_e) {}
          return client.focus();
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(openUrl);
      }
    })
  );
});
