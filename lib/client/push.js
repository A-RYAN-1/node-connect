// Notifications for this browser: whether they are on for this wallet, and the switch.
import { useCallback, useEffect, useState } from "react";

import { dropPush, pushKey, savePush } from "../../Utils/chatApi";

const OWNER_KEY = "nc-push";
const HIDDEN_KEY = "nc-push-banner-closed";

const keyBytes = (base64url) => {
  const base64 = base64url.replace(/-/g, "+").replace(/_/g, "/");
  return Uint8Array.from(atob(base64 + "=".repeat((4 - (base64.length % 4)) % 4)), (c) => c.charCodeAt(0));
};

const supported = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

const manager = async () => {
  await navigator.serviceWorker.register("/sw.js");
  return (await navigator.serviceWorker.ready).pushManager;
};

async function turnOn(account) {
  if ((await Notification.requestPermission()) !== "granted") return "blocked";
  const push = await manager();
  const publicKey = await pushKey();
  // An older subscription may be tied to another key, so start clean.
  await (await push.getSubscription())?.unsubscribe();
  const subscription = await push.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(publicKey) });
  await savePush(subscription.toJSON());
  localStorage.setItem(OWNER_KEY, account);
  return "on";
}

async function turnOff() {
  const subscription = await (await manager()).getSubscription();
  localStorage.removeItem(OWNER_KEY);
  if (!subscription) return;
  await dropPush(subscription.endpoint);
  await subscription.unsubscribe();
}

// state: "unavailable" (show nothing), "off", "on" or "blocked". ready means signed in to the API.
export function usePush(account, ready) {
  const [state, setState] = useState("unavailable");
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState("");
  const [closed, setClosed] = useState(true);

  useEffect(() => {
    let live = true;
    (async () => {
      if (!ready || !supported()) return;
      setClosed(localStorage.getItem(HIDDEN_KEY) === "1");
      if (Notification.permission === "denied") return live && setState("blocked");
      const subscription = await (await manager()).getSubscription();
      if (subscription && localStorage.getItem(OWNER_KEY) === account) return live && setState("on");
      await pushKey(); // fails where the server has no keys, and the option stays hidden
      if (live) setState("off");
    })().catch(() => {});
    return () => {
      live = false;
    };
  }, [account, ready]);

  const toggle = useCallback(async () => {
    setBusy(true);
    setFailed("");
    try {
      if (state === "on") {
        await turnOff();
        setState("off");
      } else setState(await turnOn(account));
    } catch {
      setFailed("Notifications could not be changed. Try again.");
    } finally {
      setBusy(false);
    }
  }, [state, account]);

  const close = useCallback(() => {
    localStorage.setItem(HIDDEN_KEY, "1");
    setClosed(true);
  }, []);

  return { state, busy, failed, toggle, banner: state === "off" && !closed, close };
}
