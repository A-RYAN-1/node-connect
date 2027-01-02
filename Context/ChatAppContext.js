import React, { useState, useEffect, useCallback, useRef } from "react";
import { useRouter } from "next/router";

import {
  checkIfWalletConnected,
  connectWallet as requestWallet,
  hasWallet,
  queryAllLogs,
  readRegistry,
  readToken,
  signWithWallet,
  signForRelay,
  waitForRelay,
  errorMessage,
} from "../Utils/apiFeature";
import {
  getSession,
  signIn,
  sendCiphertext,
  listThread,
  setChatTimer,
  listGroups,
  createGroupRoom,
  addGroupMember,
  removeGroupMember,
  sendGroupCiphertext,
  listGroupThread,
  relayCall,
  getReads,
  markReadUpTo,
  uploadImage,
  fetchImage,
} from "../Utils/chatApi";
import {
  KEY_MESSAGE,
  keyPairFromSignature,
  encrypt,
  decrypt,
  toHex,
  newRoomKey,
  wrapRoomKey,
  unwrapRoomKey,
  encryptRoom,
  decryptRoom,
  safetyNumber,
} from "../lib/client/crypto";
import { readVerified, saveVerified, trustOf } from "../lib/client/verified";
import { imageIdOf, imageText, isPicture } from "../lib/client/image";

export const ChatAppContext = React.createContext();

const sameAddress = (a, b) => a.toLowerCase() === b.toLowerCase();
const UNREADABLE = "This message could not be decrypted.";

// A decrypted message is text, or the id of a picture in the same chat.
const content = (text, chat) => {
  if (text === null) return { text: UNREADABLE, readable: false };
  const id = imageIdOf(text);
  return id ? { text: "", image: { id, ...chat }, readable: true } : { text, readable: true };
};

export const ChatAppProvider = ({ children }) => {
  const [account, setAccount] = useState("");
  const [userName, setUserName] = useState("");
  const [ready, setReady] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [unlocking, setUnlocking] = useState(false);
  const [unlocked, setUnlocked] = useState(false);
  const [busy, setBusy] = useState("");
  const [people, setPeople] = useState([]);
  const [friendMsg, setFriendMsg] = useState([]);
  const [pendingMsg, setPendingMsg] = useState([]);
  const [groups, setGroups] = useState([]);
  const [groupMsg, setGroupMsg] = useState([]);
  const [unread, setUnread] = useState({ direct: {}, groups: {} });
  const [theirRead, setTheirRead] = useState(0);
  const [chatSeconds, setChatSeconds] = useState(0);
  const [latest, setLatest] = useState({ direct: {}, groups: {} });
  const [leaderboard, setLeaderboard] = useState([]);
  const [tokenBalance, setTokenBalance] = useState(0);
  const [verified, setVerified] = useState({});
  const [error, setError] = useState("");
  const connectingRef = useRef(false);
  const keysRef = useRef(null);
  const peopleRef = useRef([]);
  const sessionRef = useRef(false);
  const groupsRef = useRef([]);

  const router = useRouter();

  const loadAccount = useCallback(async (address) => {
    setVerified(readVerified(address));
    const registry = readRegistry();
    const [registered, updated] = await Promise.all([
      queryAllLogs(registry, registry.filters.Registered()),
      queryAllLogs(registry, registry.filters.ProfileUpdated()),
    ]);
    // The newest event of a user holds the current name and key.
    const events = [...registered, ...updated].sort(
      (a, b) => a.blockNumber - b.blockNumber || a.index - b.index
    );
    const profiles = new Map();
    for (const e of events) {
      profiles.set(e.args.user.toLowerCase(), {
        address: e.args.user,
        name: e.args.name,
        key: e.args.encryptionKey,
      });
    }

    const me = profiles.get(address.toLowerCase());
    setUserName(me ? me.name : "");

    const others = [...profiles.values()].filter((p) => !sameAddress(p.address, address));
    const withRelation = await Promise.all(
      others.map(async (p) => {
        if (!me) return { ...p, relation: "none" };
        const [friends, outgoing, incoming] = await Promise.all([
          registry.areFriends(address, p.address),
          registry.hasRequested(address, p.address),
          registry.hasRequested(p.address, address),
        ]);
        let relation = "none";
        if (friends) relation = "friend";
        else if (incoming) relation = "incoming";
        else if (outgoing) relation = "outgoing";
        return { ...p, relation };
      })
    );
    peopleRef.current = withRelation;
    setPeople(withRelation);

    const token = readToken();
    const everyone = [...profiles.values()];
    const balances = await Promise.all(everyone.map((p) => token.balanceOf(p.address)));
    const ranked = everyone
      .map((p, i) => ({ ...p, tokens: Number(balances[i] / 10n ** 18n) }))
      .sort((a, b) => b.tokens - a.tokens);
    setLeaderboard(ranked);
    const mine = ranked.find((p) => sameAddress(p.address, address));
    setTokenBalance(mine ? mine.tokens : 0);
  }, []);

  // Load the already-connected account (no MetaMask prompt) on page load
  useEffect(() => {
    checkIfWalletConnected()
      .then(async (address) => {
        if (!address) return;
        sessionRef.current = sameAddress((await getSession()) || "0x0", address);
        setAccount(address);
        await loadAccount(address);
      })
      .catch((err) => setError(errorMessage(err)))
      .finally(() => setReady(true));

    if (!hasWallet()) return undefined;
    // Reload the data when the user switches account in MetaMask
    const onAccountsChanged = () => window.location.reload();
    window.ethereum.on?.("accountsChanged", onAccountsChanged);
    return () =>
      window.ethereum.removeListener?.("accountsChanged", onAccountsChanged);
  }, [loadAccount]);

  // One MetaMask prompt at a time: a second request while the first is
  // open is rejected by MetaMask (error -32002).
  const connectWallet = async () => {
    if (connectingRef.current) return;
    connectingRef.current = true;
    setConnecting(true);
    try {
      const address = await requestWallet();
      if (!address) return;
      sessionRef.current = sameAddress((await getSession()) || "0x0", address);
      setAccount(address);
      await loadAccount(address);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      connectingRef.current = false;
      setConnecting(false);
    }
  };

  // The chat key comes from one signature of a fixed text, so the same wallet
  // always rebuilds the same keys and nothing is stored.
  const ensureKeys = async () => {
    if (keysRef.current) return keysRef.current;
    const signature = await signWithWallet(KEY_MESSAGE, account);
    keysRef.current = keyPairFromSignature(signature);
    return keysRef.current;
  };

  const ensureSession = async () => {
    if (sessionRef.current) return;
    await signIn(account, (message) => signWithWallet(message, account));
    sessionRef.current = true;
  };

  // Signs in to the API and builds the chat key: two signatures at most, no
  // gas. Returns true when messages can be sent and read.
  const unlock = async () => {
    if (unlocked) return true;
    setUnlocking(true);
    try {
      const keys = await ensureKeys();
      const registered = await readRegistry().profileOf(account);
      if (registered.registeredAt !== 0n && registered.encryptionKey !== toHex(keys.publicKey)) {
        keysRef.current = null;
        setError(
          "This wallet produced a different chat key than the one registered for this account, so its messages cannot be opened."
        );
        return false;
      }
      await ensureSession();
      setUnlocked(true);
      await Promise.all([loadGroups(), refreshReads()]);
      return true;
    } catch (err) {
      keysRef.current = null;
      setError(errorMessage(err));
      return false;
    } finally {
      setUnlocking(false);
    }
  };

  // Public key of anyone with a profile, me included.
  const keyOf = (address) =>
    sameAddress(address, account)
      ? toHex(keysRef.current.publicKey)
      : peopleRef.current.find((p) => sameAddress(p.address, address))?.key;

  const trustIn = (address) => trustOf(verified, address, keyOf(address));

  const safetyNumberWith = (address) =>
    safetyNumber({ address: account, key: keyOf(account) }, { address, key: keyOf(address) });

  // Marks the friend's current key as compared, or drops the mark.
  const setVerifiedFriend = (address, on) => {
    try {
      setVerified(saveVerified(account, address, on ? keyOf(address) : null));
    } catch {
      setError("This browser does not allow the site to store anything, so the mark cannot be saved.");
    }
  };

  // Read from storage, not state: a retry or another tab must see the newest mark.
  const refuseChangedKey = (address) => {
    if (trustOf(readVerified(account), address, keyOf(address)) === "changed")
      throw new Error(`${nameOf(address)}'s key changed since you verified it. Open that chat and compare the safety number.`);
  };

  const nameOf = (address) =>
    sameAddress(address, account)
      ? userName || "You"
      : peopleRef.current.find((p) => sameAddress(p.address, address))?.name || "Unknown";

  // The chat list line for one chat: the time is metadata, the text is
  // decrypted here and stays empty until messages are unlocked.
  const previewOf = ({ address, group }) => {
    const row = group ? latest.groups[group.id] : latest.direct[address.toLowerCase()];
    if (!row) return { time: 0, text: "" };
    const mine = sameAddress(row.sender, account);
    let text = null;
    if (unlocked && keysRef.current) {
      if (group) {
        const roomKey = group.roomKeys.get(row.version);
        text = roomKey ? decryptRoom(row.ciphertext, roomKey) : null;
      } else {
        const key = peopleRef.current.find((p) => sameAddress(p.address, address))?.key;
        text = key ? decrypt(row.ciphertext, keysRef.current.secretKey, key) : null;
      }
    }
    const author = mine ? "You: " : group ? `${nameOf(row.sender)}: ` : "";
    return {
      time: Math.floor(new Date(row.createdAt).getTime() / 1000),
      text: text === null ? "Encrypted message" : `${author}${imageIdOf(text) ? "Picture" : text}`,
    };
  };

  // Groups from the API: each wrapped key is opened with my secret key and the
  // owner's public key. The newest key version also carries the group name.
  const loadGroups = useCallback(async () => {
    if (!keysRef.current || !sessionRef.current) return;
    try {
      const rows = await listGroups();
      const opened = rows.map((g) => {
        const ownerKey = sameAddress(g.owner, account)
          ? toHex(keysRef.current.publicKey)
          : peopleRef.current.find((p) => sameAddress(p.address, g.owner))?.key;
        const roomKeys = new Map();
        let name = "";
        for (const k of g.keys) {
          const unwrapped = ownerKey
            ? unwrapRoomKey(k.wrapped, keysRef.current.secretKey, ownerKey)
            : null;
          if (unwrapped) {
            roomKeys.set(k.version, unwrapped.roomKey);
            name = unwrapped.name;
          }
        }
        return {
          id: g.id,
          owner: g.owner,
          version: g.version,
          members: g.members,
          roomKeys,
          name: name || "Group",
          readable: roomKeys.has(g.version),
          isOwner: sameAddress(g.owner, account),
        };
      });
      groupsRef.current = opened;
      setGroups(opened);
    } catch (err) {
      if (err.status === 401) lostSession();
      setError(errorMessage(err));
    }
  }, [account]);

  // A Registry call that costs the user nothing: they sign it, the relayer sends it. Returns true
  // when it went through, so the caller can keep its input when it did not.
  const runRelayed = async (label, method, args, after) => {
    setBusy(label);
    try {
      await ensureSession();
      const { hash } = await relayCall(await signForRelay(account, method, args));
      await waitForRelay(hash);
      await after();
      return true;
    } catch (err) {
      if (err.status === 401) lostSession();
      setError(errorMessage(err));
      return false;
    } finally {
      setBusy("");
    }
  };

  const lostSession = () => {
    sessionRef.current = false;
    setUnlocked(false);
  };

  const toBubble = (row) => {
    const other = sameAddress(row.sender, account) ? row.recipient : row.sender;
    const key = peopleRef.current.find((p) => sameAddress(p.address, other))?.key;
    const text = key ? decrypt(row.ciphertext, keysRef.current.secretKey, key) : null;
    return {
      id: row.id,
      sender: row.sender,
      ...content(text, { peer: other }),
      timestamp: Math.floor(new Date(row.createdAt).getTime() / 1000),
    };
  };

  // Newest-first rows from the API become an oldest-first, decrypted thread.
  const readMessage = useCallback(
    async (address) => {
      if (!keysRef.current || !sessionRef.current) return;
      try {
        const { messages: rows, timer } = await listThread(address);
        setChatSeconds(timer);
        setFriendMsg(rows.map(toBubble).reverse());
      } catch (err) {
        if (err.status === 401) lostSession();
        setError(errorMessage(err));
      }
    },
    // toBubble reads refs and the account only
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [account]
  );

  const clearThread = useCallback(() => {
    setFriendMsg([]);
    setChatSeconds(0);
    setTheirRead(0);
  }, []);

  // Unread counts for every chat, and with a peer also how far that friend has read.
  // Only ids and counts travel; the server never sees what was read.
  const refreshReads = useCallback(async (peer) => {
    if (!sessionRef.current) return;
    try {
      const reads = await getReads(peer);
      setUnread(reads.unread);
      if (reads.latest) setLatest(reads.latest);
      if (peer) setTheirRead(reads.theirLastRead ?? 0);
    } catch (err) {
      if (err.status === 401) lostSession();
    }
  }, []);

  const markRead = useCallback(
    async (target, upTo) => {
      if (!sessionRef.current) return;
      try {
        await markReadUpTo(target, upTo);
        await refreshReads(target.with);
      } catch (err) {
        if (err.status === 401) lostSession();
      }
    },
    [refreshReads]
  );

  const readGroupMessages = useCallback(
    async (id) => {
      if (!keysRef.current || !sessionRef.current) return;
      try {
        const { messages: rows, timer } = await listGroupThread(id);
        setChatSeconds(timer);
        const group = groupsRef.current.find((g) => g.id === id);
        setGroupMsg(
          rows
            .map((row) => {
              const roomKey = group?.roomKeys.get(row.version);
              const text = roomKey ? decryptRoom(row.ciphertext, roomKey) : null;
              return {
                id: row.id,
                sender: row.sender,
                ...content(text, { group: id }),
                timestamp: Math.floor(new Date(row.createdAt).getTime() / 1000),
              };
            })
            .reverse()
        );
      } catch (err) {
        if (err.status === 401) lostSession();
        if (err.status !== 404) setError(errorMessage(err));
      }
    },
    []
  );

  const clearGroupThread = useCallback(() => {
    setGroupMsg([]);
    setChatSeconds(0);
  }, []);

  const changeTimer = async (target, seconds) => {
    try {
      setChatSeconds((await setChatTimer(target, seconds)).timer);
    } catch (err) {
      if (err.status === 401) lostSession();
      setError(errorMessage(err));
    }
  };

  // Wraps one room key for each address; everyone needs a registered chat key.
  const wrapFor = (addresses, roomKey, name) =>
    addresses.map((member) => {
      const key = keyOf(member);
      if (!key) throw new Error(`${nameOf(member)} has no chat key yet.`);
      refuseChangedKey(member);
      return { member: member.toLowerCase(), wrapped: wrapRoomKey({ roomKey, name }, keysRef.current.secretKey, key) };
    });

  const guarded = async (label, work) => {
    setBusy(label);
    try {
      await work();
      await loadGroups();
      return true;
    } catch (err) {
      if (err.status === 401) lostSession();
      setError(errorMessage(err));
      return false;
    } finally {
      setBusy("");
    }
  };

  const createGroup = ({ name, members }) =>
    guarded("group", async () => {
      const title = name.trim();
      if (!title || members.length === 0) throw new Error("Give the group a name and pick at least one friend.");
      const keys = wrapFor([account, ...members], newRoomKey(), title);
      const made = await createGroupRoom(keys);
      router.push({ pathname: "/", query: { group: made.id } });
    });

  const addMember = (group, address) =>
    guarded("group", async () => {
      const roomKey = group.roomKeys.get(group.version);
      const [entry] = wrapFor([address], roomKey, group.name);
      await addGroupMember(group.id, entry.member, entry.wrapped);
    });

  // A new room key goes to everyone who stays; the removed member never gets it.
  const removeMember = (group, address) =>
    guarded("group", async () => {
      const stay = group.members.filter((m) => !sameAddress(m, address));
      await removeGroupMember(group.id, address.toLowerCase(), wrapFor(stay, newRoomKey(), group.name));
    });

  const createAccount = async ({ name }) => {
    if (!name?.trim() || !account) {
      setError("Choose a name first.");
      return false;
    }
    setBusy("account");
    let keys;
    try {
      keys = await ensureKeys();
    } catch (err) {
      setError(errorMessage(err));
      setBusy("");
      return false;
    }
    return runRelayed("account", "register", [name.trim(), toHex(keys.publicKey)], () => loadAccount(account));
  };

  const requestFriend = (address) =>
    runRelayed(`friend:${address}`, "request", [address], () => loadAccount(account));

  const acceptFriend = (address, name) =>
    runRelayed(`friend:${address}`, "accept", [address], async () => {
      await loadAccount(account);
      router.push({ pathname: "/", query: { name, address } });
    });

  const declineFriend = (address) =>
    runRelayed(`friend:${address}`, "decline", [address], () => loadAccount(account));

  // The message shows at once as sending. If the API refuses it, it stays in
  // the thread as failed with a retry; nothing is lost.
  const deliver = async (pending) => {
    setPendingMsg((list) =>
      list.map((m) => (m.id === pending.id ? { ...m, state: "sending" } : m))
    );
    try {
      if (pending.group) {
        const group = groupsRef.current.find((g) => g.id === pending.group);
        const roomKey = group?.roomKeys.get(group.version);
        if (!roomKey) throw new Error("This group's key is not available on this device.");
        let text = pending.text;
        if (pending.picture) {
          const target = { group: group.id, version: group.version };
          text = imageText(await uploadImage(target, encryptRoom(pending.picture, roomKey)));
        }
        await sendGroupCiphertext(group.id, group.version, encryptRoom(text, roomKey));
        setPendingMsg((list) => list.filter((m) => m.id !== pending.id));
        await readGroupMessages(group.id);
        return true;
      }
      refuseChangedKey(pending.to);
      const recipient = peopleRef.current.find((p) => sameAddress(p.address, pending.to));
      const seal = (value) => encrypt(value, keysRef.current.secretKey, recipient.key);
      let text = pending.text;
      if (pending.picture) text = imageText(await uploadImage({ recipient: pending.to }, seal(pending.picture)));
      await sendCiphertext(pending.to, seal(text));
      setPendingMsg((list) => list.filter((m) => m.id !== pending.id));
      await readMessage(pending.to);
      return true;
    } catch (err) {
      if (err.status === 401) lostSession();
      // The owner removed someone: reload the groups so a retry uses the new key.
      if (err.status === 409) await loadGroups();
      setPendingMsg((list) =>
        list.map((m) =>
          m.id === pending.id ? { ...m, state: "failed", reason: errorMessage(err) } : m
        )
      );
      return false;
    }
  };

  const sendMessage = async ({ msg, picture, address }) => {
    const text = picture ? "" : msg?.trim();
    if ((!text && !picture) || !address) return false;
    const pending = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      to: address,
      sender: account,
      text,
      picture,
      state: "sending",
    };
    setPendingMsg((list) => [...list, pending]);
    return deliver(pending);
  };

  const sendGroupMessage = async ({ msg, picture, groupId }) => {
    const text = picture ? "" : msg?.trim();
    if ((!text && !picture) || !groupId) return false;
    const pending = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      to: `group:${groupId}`,
      group: groupId,
      sender: account,
      text,
      picture,
      state: "sending",
    };
    setPendingMsg((list) => [...list, pending]);
    return deliver(pending);
  };

  const retryMessage = (id) => {
    const pending = pendingMsg.find((m) => m.id === id);
    if (pending) deliver(pending);
  };

  const dismissMessage = (id) =>
    setPendingMsg((list) => list.filter((m) => m.id !== id));

  // The picture behind a message, decrypted with that chat's key; null when it is gone.
  const loadPicture = useCallback(async ({ id, peer, group }) => {
    try {
      const row = await fetchImage(id);
      let url = null;
      if (group) {
        const roomKey = groupsRef.current.find((g) => g.id === group)?.roomKeys.get(row.version);
        if (roomKey) url = decryptRoom(row.ciphertext, roomKey);
      } else {
        const key = peopleRef.current.find((p) => sameAddress(p.address, peer))?.key;
        if (key) url = decrypt(row.ciphertext, keysRef.current.secretKey, key);
      }
      return isPicture(url) ? url : null;
    } catch {
      return null;
    }
  }, []);

  const friendLists = people.filter((p) => p.relation === "friend");

  return (
    <ChatAppContext.Provider
      value={{
        readMessage,
        clearThread,
        unread,
        previewOf,
        theirRead,
        chatSeconds,
        changeTimer,
        refreshReads,
        markRead,
        groups,
        groupMsg,
        loadGroups,
        readGroupMessages,
        clearGroupThread,
        createGroup,
        addMember,
        removeMember,
        sendGroupMessage,
        loadPicture,
        nameOf,
        trustIn,
        safetyNumberWith,
        setVerifiedFriend,
        createAccount,
        requestFriend,
        acceptFriend,
        declineFriend,
        sendMessage,
        retryMessage,
        dismissMessage,
        unlock,
        connectWallet,
        refreshAccount: () => loadAccount(account),
        account,
        userName,
        ready,
        connecting,
        unlocking,
        unlocked,
        busy,
        friendLists,
        friendMsg,
        pendingMsg,
        people,
        error,
        clearError: () => setError(""),
        leaderboard,
        tokenBalance,
      }}
    >
      {children}
    </ChatAppContext.Provider>
  );
};
