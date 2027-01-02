function createMemoryStore(now = () => Date.now()) {
  const nonces = new Map();
  const relays = [];
  const messages = [];
  let nextId = 1;
  const groups = new Map();
  const groupKeys = [];
  const groupMessages = [];
  let nextGroupId = 1;
  let nextGroupMessageId = 1;
  const marks = new Map();
  const timers = new Map();
  const pushes = new Map();
  let images = [];
  let nextImageId = 1;
  const alive = (m) => !m.expiresAt || Date.parse(m.expiresAt) > now();
  const expiry = (ttl) => (ttl ? new Date(now() + ttl * 1000).toISOString() : null);
  const advance = (reader, chat, upTo) => {
    const next = Math.max(marks.get(`${reader}|${chat}`) ?? 0, upTo);
    marks.set(`${reader}|${chat}`, next);
    return next;
  };

  return {
    async createNonce(nonce, ttlSeconds) {
      nonces.set(nonce, now() + ttlSeconds * 1000);
    },
    async consumeNonce(nonce) {
      const expires = nonces.get(nonce);
      nonces.delete(nonce);
      return expires !== undefined && expires > now();
    },
    async insertMessage({ sender, recipient, ciphertext, epoch, ttl }) {
      const row = {
        id: nextId++,
        sender,
        recipient,
        ciphertext,
        epoch,
        createdAt: new Date(now()).toISOString(),
        expiresAt: expiry(ttl),
      };
      messages.push(row);
      return row;
    },
    async addRelay(sender) {
      relays.push({ sender, at: now() });
    },
    async countRelays(sender, seconds) {
      const since = now() - seconds * 1000;
      return relays.filter((r) => (sender === null || r.sender === sender) && r.at >= since).length;
    },
    async countRecentFrom(sender, seconds) {
      const since = now() - seconds * 1000;
      return messages.filter(
        (m) => m.sender === sender && Date.parse(m.createdAt) >= since
      ).length;
    },
    async listThread(a, b, limit, beforeId) {
      return messages
        .filter(alive)
        .filter(
          (m) =>
            ((m.sender === a && m.recipient === b) ||
              (m.sender === b && m.recipient === a)) &&
            (beforeId === null || m.id < beforeId)
        )
        .sort((x, y) => y.id - x.id)
        .slice(0, limit);
    },
    async epochPairCounts(epoch) {
      const counts = new Map();
      for (const m of messages) {
        if (m.epoch !== epoch) continue;
        const key = `${m.sender}>${m.recipient}`;
        counts.set(key, (counts.get(key) || 0) + 1);
      }
      return [...counts].map(([key, count]) => {
        const [sender, recipient] = key.split(">");
        return { sender, recipient, count };
      });
    },
    // Epochs in the range in which the sender wrote at least one direct message, newest first.
    async activeEpochs(sender, from, to) {
      const epochs = messages.filter((m) => m.sender === sender && m.epoch >= from && m.epoch <= to).map((m) => m.epoch);
      return [...new Set(epochs)].sort((a, b) => b - a);
    },
    // Metadata only, for the abuse score: sender, recipient, time and the sender's first message ever.
    async epochMessages(epoch) {
      const first = new Map();
      for (const m of messages) first.set(m.sender, Math.min(first.get(m.sender) ?? Infinity, Date.parse(m.createdAt) / 1000));
      return messages
        .filter((m) => m.epoch === epoch)
        .map((m) => ({ sender: m.sender, recipient: m.recipient, ts: Date.parse(m.createdAt) / 1000, firstTs: first.get(m.sender) }));
    },
    // Group chats: members are the people holding a wrapped key at the current version.
    async createGroup({ owner, keys }) {
      const id = nextGroupId++;
      groups.set(id, { id, owner, version: 1 });
      for (const k of keys) groupKeys.push({ groupId: id, version: 1, member: k.member, wrapped: k.wrapped });
      return id;
    },
    async getGroup(id) {
      const g = groups.get(id);
      if (!g) return null;
      const members = groupKeys.filter((k) => k.groupId === id && k.version === g.version).map((k) => k.member);
      return { id, owner: g.owner, version: g.version, members };
    },
    async groupsFor(member) {
      const out = [];
      for (const g of groups.values()) {
        const current = groupKeys.filter((k) => k.groupId === g.id && k.version === g.version);
        if (!current.some((k) => k.member === member)) continue;
        const keys = groupKeys
          .filter((k) => k.groupId === g.id && k.member === member)
          .map((k) => ({ version: k.version, wrapped: k.wrapped }))
          .sort((a, b) => a.version - b.version);
        out.push({ id: g.id, owner: g.owner, version: g.version, members: current.map((k) => k.member), keys });
      }
      return out;
    },
    async addGroupMember(id, version, member, wrapped) {
      const g = groups.get(id);
      if (!g || g.version !== version) return false;
      if (groupKeys.some((k) => k.groupId === id && k.version === version && k.member === member)) return false;
      groupKeys.push({ groupId: id, version, member, wrapped });
      return true;
    },
    // Moves the group to a new key version held only by the listed members.
    async rekeyGroup(id, oldVersion, keys) {
      const g = groups.get(id);
      if (!g || g.version !== oldVersion) return false;
      g.version = oldVersion + 1;
      for (const k of keys) groupKeys.push({ groupId: id, version: g.version, member: k.member, wrapped: k.wrapped });
      return true;
    },
    async insertGroupMessage({ groupId, sender, version, ciphertext, ttl }) {
      const g = groups.get(groupId);
      const holds = groupKeys.some((k) => k.groupId === groupId && k.version === version && k.member === sender);
      if (!g || g.version !== version || !holds) return null;
      const row = { id: nextGroupMessageId++, groupId, sender, version, ciphertext, createdAt: new Date(now()).toISOString(), expiresAt: expiry(ttl) };
      groupMessages.push(row);
      return row;
    },
    async countRecentGroupFrom(sender, seconds) {
      const since = now() - seconds * 1000;
      return groupMessages.filter((m) => m.sender === sender && Date.parse(m.createdAt) >= since).length;
    },
    // Only messages under a key version the member holds.
    async listGroupMessages(groupId, member, limit, beforeId) {
      const versions = new Set(groupKeys.filter((k) => k.groupId === groupId && k.member === member).map((k) => k.version));
      return groupMessages
        .filter((m) => alive(m) && m.groupId === groupId && versions.has(m.version) && (beforeId === null || m.id < beforeId))
        .sort((x, y) => y.id - x.id)
        .slice(0, limit);
    },
    // Read marks. A mark only moves forward, and only to a message the reader can see.
    async markDirectRead(reader, peer, upTo) {
      const seen = messages.some(
        (m) => m.id === upTo && ((m.sender === reader && m.recipient === peer) || (m.sender === peer && m.recipient === reader))
      );
      return seen ? advance(reader, peer, upTo) : null;
    },
    async markGroupRead(reader, groupId, upTo) {
      const message = groupMessages.find((m) => m.id === upTo && m.groupId === groupId);
      const holds = message && groupKeys.some((k) => k.groupId === groupId && k.version === message.version && k.member === reader);
      return holds ? advance(reader, `group:${groupId}`, upTo) : null;
    },
    async readMark(reader, chat) {
      return marks.get(`${reader}|${chat}`) ?? 0;
    },
    // Messages from others after the reader's mark, per chat. Group messages count only under key versions the reader holds, and only in groups they are still in.
    async unreadCounts(reader) {
      const direct = {};
      for (const m of messages) {
        if (alive(m) && m.recipient === reader && m.id > (marks.get(`${reader}|${m.sender}`) ?? 0)) direct[m.sender] = (direct[m.sender] ?? 0) + 1;
      }
      const inGroups = {};
      for (const m of groupMessages) {
        const holds = groupKeys.some((k) => k.groupId === m.groupId && k.version === m.version && k.member === reader);
        const current = groupKeys.some((k) => k.groupId === m.groupId && k.version === groups.get(m.groupId).version && k.member === reader);
        if (alive(m) && holds && current && m.sender !== reader && m.id > (marks.get(`${reader}|group:${m.groupId}`) ?? 0)) {
          inGroups[m.groupId] = (inGroups[m.groupId] ?? 0) + 1;
        }
      }
      return { direct, groups: inGroups };
    },
    // The newest message of every chat the member can see, for the chat list. Ciphertext only.
    async latestMessages(member) {
      const direct = {};
      for (const m of messages) {
        if (!alive(m) || (m.sender !== member && m.recipient !== member)) continue;
        const peer = m.sender === member ? m.recipient : m.sender;
        if (!direct[peer] || m.id > direct[peer].id) direct[peer] = m;
      }
      const inGroups = {};
      for (const m of groupMessages) {
        const mine = groupKeys.filter((k) => k.groupId === m.groupId && k.member === member);
        const current = mine.some((k) => k.version === groups.get(m.groupId)?.version);
        if (!alive(m) || !current || !mine.some((k) => k.version === m.version)) continue;
        if (!inGroups[m.groupId] || m.id > inGroups[m.groupId].id) inGroups[m.groupId] = m;
      }
      return { direct, groups: inGroups };
    },
    async getTimer(chat) {
      return timers.get(chat) ?? 0;
    },
    async setTimer(chat, seconds) {
      timers.set(chat, seconds);
    },
    async purgeExpired() {
      for (const m of [...messages, ...groupMessages]) if (!alive(m)) m.ciphertext = "";
      images = images.filter(alive);
    },
    async insertImage({ sender, chat, version, ciphertext, ttl }) {
      const row = { id: nextImageId++, sender, chat, version, ciphertext, createdAt: now(), expiresAt: expiry(ttl) };
      images.push(row);
      return row.id;
    },
    async getImage(id) {
      const row = images.find((i) => i.id === id && alive(i));
      return row ? { chat: row.chat, version: row.version, ciphertext: row.ciphertext } : null;
    },
    async countRecentImages(sender, seconds) {
      const since = now() - seconds * 1000;
      return images.filter((i) => i.sender === sender && i.createdAt >= since).length;
    },
    async imageChars() {
      return images.reduce((sum, i) => sum + i.ciphertext.length, 0);
    },
    async holdsGroupKey(groupId, version, member) {
      return groupKeys.some((k) => k.groupId === groupId && k.version === version && k.member === member);
    },
    async savePushSubscription({ owner, endpoint, p256dh, auth }) {
      pushes.delete(endpoint);
      pushes.set(endpoint, { owner, endpoint, p256dh, auth });
      const mine = [...pushes.values()].filter((s) => s.owner === owner);
      for (const old of mine.slice(0, -5)) pushes.delete(old.endpoint);
    },
    async deletePushSubscription(endpoint, owner) {
      if (owner === undefined || pushes.get(endpoint)?.owner === owner) pushes.delete(endpoint);
    },
    async pushSubscriptionsFor(owners) {
      return [...pushes.values()].filter((s) => owners.includes(s.owner));
    },
    async ping() {
      return true;
    },
  };
}

module.exports = { createMemoryStore };
