// Web push for new messages. The payload is empty on purpose: no sender, chat or content leaves in it.
const webpush = require("web-push");

// The server posts to whatever address a browser hands over, so only the real push services are taken.
const PUSH_HOSTS =
  /^(fcm\.googleapis\.com|([a-z0-9-]+\.)*push\.services\.mozilla\.com|([a-z0-9-]+\.)*notify\.windows\.com|([a-z0-9-]+\.)*push\.apple\.com)$/;
const BASE64URL = /^[A-Za-z0-9_-]{10,200}$/;

// The subscription as it is stored, or null when it is not one a browser would give.
function parseSubscription({ endpoint, keys } = {}) {
  let url;
  try {
    url = new URL(endpoint);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || !PUSH_HOSTS.test(url.hostname) || endpoint.length > 1000) return null;
  if (!BASE64URL.test(keys?.p256dh || "") || !BASE64URL.test(keys?.auth || "")) return null;
  return { endpoint, p256dh: keys.p256dh, auth: keys.auth };
}

// null without VAPID keys: the route then answers 503 and the app hides the option.
function createSender({ vapidPublicKey, vapidPrivateKey, vapidSubject }) {
  if (!vapidPublicKey || !vapidPrivateKey) return null;
  const options = {
    vapidDetails: { subject: vapidSubject, publicKey: vapidPublicKey, privateKey: vapidPrivateKey },
    TTL: 86400,
    urgency: "high",
    timeout: 3000,
  };
  return {
    publicKey: vapidPublicKey,
    send: ({ endpoint, p256dh, auth }) => webpush.sendNotification({ endpoint, keys: { p256dh, auth } }, null, options),
  };
}

module.exports = { parseSubscription, createSender };
