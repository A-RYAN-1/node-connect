const { randomUUID } = require("crypto");
const { getIronSession } = require("iron-session");
const { SiweMessage, generateNonce } = require("siwe");
const { Interface, isAddress } = require("ethers");
const { RELAY_METHODS } = require("../relay");
const { abi: registryAbi } = require("../../Context/Registry.json");
const { timingSafeEqual } = require("crypto");
const { buildBatch, publish, entriesFor, judgeEpoch, MIN_MESSAGES } = require("./activity");
const { flaggedSenders, featuresBySender, explain } = require("./abuse");
const abuseModel = require("./abuseModel.json");
const { parseSubscription } = require("./push");
const { ApiError, badRequest, unauthorized, forbidden, tooMany } = require("./errors");

// Finished days the mining history looks back over.
const HISTORY_DAYS = 14;
const RELAYED = new Set(RELAY_METHODS.map((name) => new Interface(registryAbi).getFunction(name).selector));
// The longest a signed request may stay usable.
const RELAY_MAX_SECONDS = 600;
const REFUSALS = {
  AlreadyRegistered: "This wallet already has an account",
  NotRegistered: "Both wallets need an account first",
  InvalidName: "Choose a name of 1 to 32 characters",
  AlreadyFriends: "You are already friends",
  AlreadyRequested: "That request was already sent",
  NoRequest: "There is no request to answer",
  BlockedByRecipient: "That user is not accepting requests from you",
  BlockedByYou: "You have blocked that user",
  BadSignature: "The signature does not match this request; try again",
};
// Off, one day, seven days.
const TIMERS = [0, 86400, 604800];
const directChat = (a, b) => [a, b].sort().join("|");
const BASE64_TEXT = /^[A-Za-z0-9+/_-]+={0,2}$/;

function allowedDomains(config) {
  if (config.allowedDomains.length) return config.allowedDomains;
  return config.production ? [] : ["localhost:3000"];
}

function createApi({ config, store, chain, push = null, now = Date.now, log = console.log }) {
  const sessionOptions = {
    password: config.sessionSecret,
    cookieName: "nc_session",
    ttl: config.sessionTtlSeconds,
    cookieOptions: {
      httpOnly: true,
      secure: config.production,
      sameSite: "lax",
      path: "/",
    },
  };

  const epochNow = () =>
    Math.max(0, Math.floor((now() / 1000 - config.anchorGenesis) / config.epochSeconds));

  // The scheduled job sends "Authorization: Bearer <CRON_SECRET>".
  function requireCron(req) {
    const given = Buffer.from(String(req.headers.authorization || ""));
    const wanted = Buffer.from(`Bearer ${config.cronSecret}`);
    if (!config.cronSecret || given.length !== wanted.length || !timingSafeEqual(given, wanted)) {
      throw unauthorized("Missing or wrong cron secret");
    }
  }

  // A finished epoch number from the query; defaults to the one just ended.
  function finishedEpoch(query) {
    const current = epochNow();
    const epoch = query.epoch === undefined ? current - 1 : Number(query.epoch);
    if (!Number.isInteger(epoch) || epoch < 0) throw badRequest("epoch must be a whole number");
    if (epoch >= current) throw badRequest(`Epoch ${epoch} has not finished (current is ${current})`);
    return epoch;
  }

  const startOf = (epoch) => config.anchorGenesis + epoch * config.epochSeconds;
  const isPosted = (root) => /[1-9a-f]/i.test(String(root).slice(2));

  async function batchOf(epoch) {
    const epochEnd = startOf(epoch + 1);
    const flagged = flaggedSenders(await store.epochMessages(epoch), epochEnd, abuseModel);
    return buildBatch(await store.epochPairCounts(epoch), MIN_MESSAGES, flagged);
  }

  function wrap(methods) {
    const allow = Object.keys(methods).join(", ");
    return async (req, res) => {
      const requestId = randomUUID();
      const started = now();
      res.setHeader("x-request-id", requestId);
      res.setHeader("cache-control", "no-store");
      let status = 500;
      try {
        const spec = methods[req.method];
        if (!spec) {
          res.setHeader("allow", allow);
          throw new ApiError(405, "method_not_allowed", `Use ${allow}`);
        }
        if (req.method === "POST") {
          const type = String(req.headers["content-type"] || "");
          if (!type.startsWith("application/json")) {
            throw new ApiError(415, "unsupported_media_type", "Send application/json");
          }
        }
        if (spec.cron) requireCron(req);
        const session = await getIronSession(req, res, sessionOptions);
        if (spec.auth && !session.address) throw unauthorized();
        const out = await spec.run({
          session,
          body: req.body && typeof req.body === "object" ? req.body : {},
          query: req.query || {},
        });
        status = out.status || 200;
        res.status(status).json(out.body);
      } catch (err) {
        if (err instanceof ApiError) {
          status = err.status;
          res.status(status).json({ error: { code: err.code, message: err.message } });
        } else {
          log(JSON.stringify({ level: "error", requestId, message: String(err && err.message) }));
          status = 500;
          res.status(500).json({ error: { code: "internal", message: "Something went wrong" } });
        }
      } finally {
        log(
          JSON.stringify({
            level: "info",
            requestId,
            method: req.method,
            path: String(req.url || "").split("?")[0],
            status,
            ms: now() - started,
          })
        );
      }
    };
  }

  // Tells every device of these people that something arrived. A failure never fails the send.
  async function notify(recipients) {
    if (!push || recipients.length === 0) return;
    try {
      const devices = await store.pushSubscriptionsFor(recipients);
      await Promise.all(
        devices.map(async (device) => {
          try {
            await push.send(device);
          } catch (err) {
            // Gone for good: the browser dropped this subscription.
            if (err.statusCode === 404 || err.statusCode === 410) await store.deletePushSubscription(device.endpoint);
            else log(JSON.stringify({ level: "warn", message: "push failed", status: err.statusCode }));
          }
        })
      );
    } catch (err) {
      log(JSON.stringify({ level: "warn", message: String(err && err.message) }));
    }
  }

  const pushOn = () => {
    if (!push) throw new ApiError(503, "push_off", "Notifications are not available here");
  };

  // One subscription per browser; turning it on with another wallet moves it to that wallet.
  const pushRoute = wrap({
    GET: {
      auth: true,
      run: async () => {
        pushOn();
        return { body: { publicKey: push.publicKey } };
      },
    },
    POST: {
      auth: true,
      run: async ({ body, session }) => {
        pushOn();
        const subscription = parseSubscription(body);
        if (!subscription) throw badRequest("Not a push subscription this server accepts");
        await store.savePushSubscription({ owner: session.address, ...subscription });
        return { status: 201, body: { ok: true } };
      },
    },
    DELETE: {
      auth: true,
      run: async ({ body, session }) => {
        if (typeof body.endpoint !== "string") throw badRequest("endpoint is required");
        await store.deletePushSubscription(body.endpoint, session.address);
        return { body: { ok: true } };
      },
    },
  });

  const nonce = wrap({
    GET: {
      run: async () => {
        const value = generateNonce();
        await store.createNonce(value, config.nonceTtlSeconds);
        return { body: { nonce: value } };
      },
    },
  });

  const verify = wrap({
    POST: {
      run: async ({ body, session }) => {
        const { message, signature } = body;
        if (typeof message !== "string" || typeof signature !== "string") {
          throw badRequest("message and signature are required");
        }
        let siwe;
        try {
          siwe = new SiweMessage(message);
        } catch {
          throw badRequest("The sign-in message is not valid EIP-4361");
        }
        if (!allowedDomains(config).includes(siwe.domain)) {
          throw badRequest("The sign-in message is for a different site");
        }
        if (siwe.chainId !== config.chainId) {
          throw badRequest(`The sign-in message must use chain ${config.chainId}`);
        }
        if (!(await store.consumeNonce(siwe.nonce))) {
          throw badRequest("The nonce is unknown, used or expired; request a new one");
        }
        try {
          await siwe.verify({ signature, domain: siwe.domain, nonce: siwe.nonce });
        } catch {
          throw unauthorized("The signature does not match the address");
        }
        session.address = siwe.address.toLowerCase();
        await session.save();
        return { body: { address: session.address } };
      },
    },
  });

  const sessionRoute = wrap({
    GET: { auth: true, run: async ({ session }) => ({ body: { address: session.address } }) },
  });

  const logout = wrap({
    POST: {
      run: async ({ session }) => {
        session.destroy();
        return { body: { ok: true } };
      },
    },
  });

  const messages = wrap({
    POST: {
      auth: true,
      run: async ({ body, session }) => {
        const { recipient, ciphertext } = body;
        if (typeof recipient !== "string" || !isAddress(recipient)) {
          throw badRequest("recipient must be an Ethereum address");
        }
        const to = recipient.toLowerCase();
        if (to === session.address) throw badRequest("You cannot message yourself");
        if (
          typeof ciphertext !== "string" ||
          ciphertext.length === 0 ||
          ciphertext.length > config.maxCiphertextChars ||
          !BASE64_TEXT.test(ciphertext)
        ) {
          throw badRequest(
            `ciphertext must be base64 text of 1 to ${config.maxCiphertextChars} characters`
          );
        }
        let friends;
        try {
          friends = await chain.areFriends(session.address, to);
        } catch {
          throw new ApiError(503, "chain_unavailable", "Could not check the friendship on the chain; try again");
        }
        if (!friends) throw forbidden("You can only message accepted friends");
        await checkRate(session.address);
        const elapsed = Math.floor((now() / 1000 - config.anchorGenesis) / config.epochSeconds);
        const row = await store.insertMessage({
          sender: session.address,
          recipient: to,
          ciphertext,
          epoch: Math.max(0, elapsed),
          ttl: await store.getTimer(directChat(session.address, to)),
        });
        await notify([to]);
        return { status: 201, body: { message: row } };
      },
    },
    GET: {
      auth: true,
      run: async ({ query, session }) => {
        const other = query.with;
        if (typeof other !== "string" || !isAddress(other)) {
          throw badRequest("with must be an Ethereum address");
        }
        const limit = query.limit === undefined ? 50 : Number(query.limit);
        if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
          throw badRequest("limit must be an integer from 1 to 100");
        }
        let before = null;
        if (query.before !== undefined) {
          before = Number(query.before);
          if (!Number.isInteger(before) || before < 1) {
            throw badRequest("before must be a positive message id");
          }
        }
        await store.purgeExpired();
        const rows = await store.listThread(session.address, other.toLowerCase(), limit, before);
        const timer = await store.getTimer(directChat(session.address, other.toLowerCase()));
        return { body: { messages: rows, timer } };
      },
    },
  });

  // Group chats. The owner makes the room key in the browser and wraps it for
  // each member with their public key; the server stores the wrapped copies
  // and ciphertext and never sees a key or a name.
  function wrappedText(value, what) {
    if (
      typeof value !== "string" ||
      value.length === 0 ||
      value.length > config.maxWrappedChars ||
      !BASE64_TEXT.test(value)
    ) {
      throw badRequest(`${what} must be base64 text of 1 to ${config.maxWrappedChars} characters`);
    }
    return value;
  }

  function keyList(list, what) {
    if (!Array.isArray(list)) throw badRequest(`${what} must be a list of { member, wrapped }`);
    const seen = new Set();
    return list.map((entry) => {
      if (!entry || typeof entry.member !== "string" || !isAddress(entry.member)) {
        throw badRequest("Every member must be an Ethereum address");
      }
      const member = entry.member.toLowerCase();
      if (seen.has(member)) throw badRequest("A member is listed twice");
      seen.add(member);
      return { member, wrapped: wrappedText(entry.wrapped, "wrapped") };
    });
  }

  function groupId(value) {
    const id = Number(value);
    if (!Number.isInteger(id) || id < 1) throw badRequest("group must be a positive whole number");
    return id;
  }

  async function friendOf(owner, member) {
    let friends;
    try {
      friends = await chain.areFriends(owner, member);
    } catch {
      throw new ApiError(503, "chain_unavailable", "Could not check the friendship on the chain; try again");
    }
    if (!friends) throw forbidden(`${member} is not your accepted friend`);
  }

  async function ownedGroup(id, session) {
    const group = await store.getGroup(id);
    if (!group || !group.members.includes(session.address)) throw new ApiError(404, "not_found", "No such group");
    if (group.owner !== session.address) throw forbidden("Only the owner can change the members");
    return group;
  }

  async function checkRate(sender) {
    const recent =
      (await store.countRecentFrom(sender, 60)) + (await store.countRecentGroupFrom(sender, 60));
    if (recent >= config.messagesPerMinute) {
      throw tooMany(`At most ${config.messagesPerMinute} messages per minute`);
    }
  }

  const groups = wrap({
    POST: {
      auth: true,
      run: async ({ body, session }) => {
        const keys = keyList(body.keys, "keys");
        if (keys.length < 2 || keys.length > config.maxGroupMembers) {
          throw badRequest(`A group has 2 to ${config.maxGroupMembers} members, the owner included`);
        }
        if (!keys.some((k) => k.member === session.address)) {
          throw badRequest("The owner must hold a key too");
        }
        for (const k of keys) if (k.member !== session.address) await friendOf(session.address, k.member);
        const id = await store.createGroup({ owner: session.address, keys });
        return { status: 201, body: { group: { id, owner: session.address, version: 1, members: keys.map((k) => k.member) } } };
      },
    },
    GET: {
      auth: true,
      run: async ({ session }) => ({ body: { groups: await store.groupsFor(session.address) } }),
    },
  });

  const groupMembers = wrap({
    POST: {
      auth: true,
      run: async ({ body, session }) => {
        const group = await ownedGroup(groupId(body.group), session);
        const [entry] = keyList([{ member: body.member, wrapped: body.wrapped }], "member");
        if (group.members.includes(entry.member)) throw badRequest("Already a member");
        if (group.members.length >= config.maxGroupMembers) {
          throw badRequest(`A group has at most ${config.maxGroupMembers} members`);
        }
        await friendOf(session.address, entry.member);
        const added = await store.addGroupMember(group.id, group.version, entry.member, entry.wrapped);
        if (!added) throw new ApiError(409, "stale_key", "The group changed; reload it and try again");
        return { status: 201, body: { group: { id: group.id, version: group.version, members: [...group.members, entry.member] } } };
      },
    },
    // Removing a member moves the group to a new key version. The request carries a
    // fresh wrapped copy for every remaining member, so the removed one cannot read
    // anything sent from now on.
    DELETE: {
      auth: true,
      run: async ({ body, session }) => {
        const group = await ownedGroup(groupId(body.group), session);
        if (typeof body.member !== "string" || !isAddress(body.member)) {
          throw badRequest("member must be an Ethereum address");
        }
        const removed = body.member.toLowerCase();
        if (removed === group.owner) throw badRequest("The owner cannot be removed");
        if (!group.members.includes(removed)) throw badRequest("Not a member");
        const keys = keyList(body.keys, "keys");
        const remaining = group.members.filter((m) => m !== removed).sort();
        if (JSON.stringify(keys.map((k) => k.member).sort()) !== JSON.stringify(remaining)) {
          throw badRequest("keys must hold exactly one wrapped key for each remaining member");
        }
        const done = await store.rekeyGroup(group.id, group.version, keys);
        if (!done) throw new ApiError(409, "stale_key", "The group changed; reload it and try again");
        return { body: { group: { id: group.id, version: group.version + 1, members: remaining } } };
      },
    },
  });

  const groupMessages = wrap({
    POST: {
      auth: true,
      run: async ({ body, session }) => {
        const id = groupId(body.group);
        const group = await store.getGroup(id);
        if (!group || !group.members.includes(session.address)) throw new ApiError(404, "not_found", "No such group");
        if (
          typeof body.ciphertext !== "string" ||
          body.ciphertext.length === 0 ||
          body.ciphertext.length > config.maxCiphertextChars ||
          !BASE64_TEXT.test(body.ciphertext)
        ) {
          throw badRequest(`ciphertext must be base64 text of 1 to ${config.maxCiphertextChars} characters`);
        }
        if (!Number.isInteger(body.version) || body.version !== group.version) {
          throw new ApiError(409, "stale_key", `The group is on key version ${group.version}; reload it`);
        }
        await checkRate(session.address);
        const row = await store.insertGroupMessage({
          groupId: id,
          sender: session.address,
          version: body.version,
          ciphertext: body.ciphertext,
          ttl: await store.getTimer(`group:${id}`),
        });
        if (!row) throw new ApiError(409, "stale_key", "The group changed; reload it and try again");
        await notify(group.members.filter((member) => member !== session.address));
        return { status: 201, body: { message: row } };
      },
    },
    GET: {
      auth: true,
      run: async ({ query, session }) => {
        const id = groupId(query.group);
        const group = await store.getGroup(id);
        if (!group || !group.members.includes(session.address)) throw new ApiError(404, "not_found", "No such group");
        const limit = query.limit === undefined ? 50 : Number(query.limit);
        if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
          throw badRequest("limit must be an integer from 1 to 100");
        }
        let before = null;
        if (query.before !== undefined) {
          before = Number(query.before);
          if (!Number.isInteger(before) || before < 1) {
            throw badRequest("before must be a positive message id");
          }
        }
        await store.purgeExpired();
        const rows = await store.listGroupMessages(id, session.address, limit, before);
        return { body: { messages: rows, timer: await store.getTimer(`group:${id}`) } };
      },
    },
  });

  // Pictures. The browser encrypts them with the chat's key, so this stores and
  // returns ciphertext only, to the people who can read that chat.
  const images = wrap({
    POST: {
      auth: true,
      run: async ({ body, session }) => {
        const { ciphertext } = body;
        if (typeof ciphertext !== "string" || ciphertext.length === 0) {
          throw badRequest("ciphertext must be base64 text");
        }
        if (ciphertext.length > config.maxImageChars) {
          throw new ApiError(413, "too_large", "That picture is too large");
        }
        if (!BASE64_TEXT.test(ciphertext)) throw badRequest("ciphertext must be base64 text");
        let chat;
        let version = null;
        if (body.group !== undefined) {
          const id = groupId(body.group);
          const group = await store.getGroup(id);
          if (!group || !group.members.includes(session.address)) throw new ApiError(404, "not_found", "No such group");
          if (body.version !== group.version) {
            throw new ApiError(409, "stale_key", `The group is on key version ${group.version}; reload it`);
          }
          chat = `group:${id}`;
          version = group.version;
        } else {
          if (typeof body.recipient !== "string" || !isAddress(body.recipient)) {
            throw badRequest("Send recipient (an Ethereum address) or group");
          }
          const to = body.recipient.toLowerCase();
          if (to === session.address) throw badRequest("You cannot message yourself");
          await friendOf(session.address, to);
          chat = directChat(session.address, to);
        }
        await checkRate(session.address);
        await store.purgeExpired();
        if ((await store.countRecentImages(session.address, 86400)) >= config.imagesPerDay) {
          throw tooMany(`At most ${config.imagesPerDay} pictures a day`);
        }
        if ((await store.imageChars()) + ciphertext.length > config.maxImageStoreChars) {
          throw new ApiError(507, "storage_full", "Picture storage is full; text messages still work");
        }
        const id = await store.insertImage({
          sender: session.address,
          chat,
          version,
          ciphertext,
          ttl: await store.getTimer(chat),
        });
        return { status: 201, body: { id } };
      },
    },
    GET: {
      auth: true,
      run: async ({ query, session }) => {
        const id = Number(query.id);
        if (!Number.isInteger(id) || id < 1) throw badRequest("id must be a positive whole number");
        const image = await store.getImage(id);
        let allowed = false;
        if (image && image.chat.startsWith("group:")) {
          const group = await store.getGroup(Number(image.chat.slice(6)));
          allowed =
            !!group &&
            group.members.includes(session.address) &&
            (await store.holdsGroupKey(group.id, image.version, session.address));
        } else if (image) {
          allowed = image.chat.split("|").includes(session.address);
        }
        // The same answer for "no such picture" and "not yours", so ids tell nothing.
        if (!allowed) throw new ApiError(404, "not_found", "No such picture");
        return { body: { ciphertext: image.ciphertext, version: image.version } };
      },
    },
  });

  // How long new messages in a chat live. Either friend sets it for a direct chat,
  // the owner for a group. Messages already sent keep the time they were given.
  const timers = wrap({
    POST: {
      auth: true,
      run: async ({ body, session }) => {
        const { seconds } = body;
        if (!TIMERS.includes(seconds)) throw badRequest(`seconds must be one of ${TIMERS.join(", ")}`);
        let chat;
        if (body.group !== undefined) {
          chat = `group:${(await ownedGroup(groupId(body.group), session)).id}`;
        } else {
          if (typeof body.with !== "string" || !isAddress(body.with)) {
            throw badRequest("Send with (an Ethereum address) or group");
          }
          const other = body.with.toLowerCase();
          if (other === session.address) throw badRequest("You cannot message yourself");
          await friendOf(session.address, other);
          chat = directChat(session.address, other);
        }
        await store.setTimer(chat, seconds, session.address);
        return { body: { timer: seconds } };
      },
    },
  });

  // Read marks: the id of the last message you have seen in a chat. Metadata only.
  const reads = wrap({
    POST: {
      auth: true,
      run: async ({ body, session }) => {
        const upTo = Number(body.upTo);
        if (!Number.isInteger(upTo) || upTo < 1) throw badRequest("upTo must be a positive message id");
        let lastRead;
        if (body.group !== undefined) {
          lastRead = await store.markGroupRead(session.address, groupId(body.group), upTo);
        } else {
          if (typeof body.with !== "string" || !isAddress(body.with)) {
            throw badRequest("Send with (an Ethereum address) or group");
          }
          lastRead = await store.markDirectRead(session.address, body.with.toLowerCase(), upTo);
        }
        if (lastRead === null) throw new ApiError(404, "not_found", "No such message in that chat");
        return { body: { lastRead } };
      },
    },
    // Your unread counts and newest message per chat; with ?with=<address> the counts and how far that friend has read.
    GET: {
      auth: true,
      run: async ({ query, session }) => {
        const body = { unread: await store.unreadCounts(session.address) };
        if (query.with !== undefined) {
          if (typeof query.with !== "string" || !isAddress(query.with)) throw badRequest("with must be an Ethereum address");
          body.theirLastRead = await store.readMark(query.with.toLowerCase(), session.address);
        } else {
          // The chat list only: a receipt answer carries no content.
          body.latest = await store.latestMessages(session.address);
        }
        return { body };
      },
    },
  });

  // Pays the gas of a Registry call the signed-in user has signed (joining and friend requests).
  const relay = wrap({
    POST: {
      auth: true,
      run: async ({ body, session }) => {
        const { data, deadline, signature } = body;
        if (typeof data !== "string" || data.length > 600 || !/^0x([0-9a-f]{2})+$/.test(data) || !RELAYED.has(data.slice(0, 10))) {
          throw badRequest("data must be a call to register, request, accept or decline");
        }
        const seconds = Math.floor(now() / 1000);
        if (!Number.isInteger(deadline) || deadline <= seconds || deadline > seconds + RELAY_MAX_SECONDS) {
          throw badRequest("deadline must be within the next ten minutes");
        }
        if (typeof signature !== "string" || !/^0x[0-9a-fA-F]{130}$/.test(signature)) {
          throw badRequest("signature must be 65 bytes of hex");
        }
        if (!chain.canRelay()) throw new ApiError(503, "relay_off", "Free joining is not available right now");
        const request = { from: session.address, data, deadline, signature };
        const unreachable = new ApiError(503, "chain_unavailable", "The chain did not take the request; try again");
        let refusal;
        try {
          refusal = await chain.refusalOf(request);
        } catch {
          throw unreachable;
        }
        if (refusal) throw badRequest(REFUSALS[refusal] || "The chain would refuse this request");
        // Recorded before it is counted, so parallel requests cannot all slip under the cap.
        await store.addRelay(session.address);
        if ((await store.countRelays(session.address, 86400)) > config.relaysPerDay) {
          throw tooMany(`At most ${config.relaysPerDay} free actions a day for one wallet`);
        }
        if ((await store.countRelays(null, 86400)) > config.relaysPerDayTotal) {
          throw tooMany("The free actions for today are used up; try again tomorrow");
        }
        try {
          return { status: 201, body: { hash: await chain.relay(request) } };
        } catch {
          throw unreachable;
        }
      },
    },
  });

  const health = wrap({
    GET: {
      run: async () => {
        try {
          await store.ping();
        } catch {
          throw new ApiError(503, "unavailable", "Database is not reachable");
        }
        return { body: { status: "ok" } };
      },
    },
  });

  // Public: the leaves behind an epoch's root, so anyone can recompute it.
  const miningBatch = wrap({
    GET: {
      run: async ({ query }) => {
        const epoch = finishedEpoch(query);
        const batch = await batchOf(epoch);
        if (!batch) throw new ApiError(404, "no_activity", `Epoch ${epoch} has no qualifying activity`);
        return { body: publish(epoch, batch) };
      },
    },
  });

  // The signed-in user's claims for an epoch, with Merkle proofs.
  const miningProof = wrap({
    GET: {
      auth: true,
      run: async ({ query, session }) => {
        const epoch = finishedEpoch(query);
        const batch = await batchOf(epoch);
        let anchored = false;
        try {
          const root = await chain.rootOf(epoch);
          anchored = isPosted(root);
        } catch {
          throw new ApiError(503, "chain_unavailable", "Could not read the anchor; try again");
        }
        return {
          body: {
            epoch,
            root: batch ? batch.tree.root : null,
            anchored,
            entries: batch ? entriesFor(batch, session.address) : [],
          },
        };
      },
    },
  });

  // The signed-in user's own recent days and what each was worth. Counts and dates only:
  // no friend, root or proof, and nothing about anyone else.
  const miningHistory = wrap({
    GET: {
      auth: true,
      run: async ({ session }) => {
        const last = epochNow() - 1;
        const user = session.address;
        const epochs = last < 0 ? [] : await store.activeEpochs(user, Math.max(0, last - HISTORY_DAYS + 1), last);
        const days = await Promise.all(
          epochs.map(async (epoch) => {
            const [rows, sent] = await Promise.all([store.epochPairCounts(epoch), store.epochMessages(epoch)]);
            const flagged = flaggedSenders(sent, startOf(epoch + 1), abuseModel);
            const day = {
              epoch,
              startsAt: new Date(startOf(epoch) * 1000).toISOString(),
              ...judgeEpoch(rows, user, flagged),
            };
            if (day.status === "flagged") {
              day.reason = explain(featuresBySender(sent, startOf(epoch + 1)).get(user));
            }
            if (day.status === "eligible") {
              try {
                day.anchored = isPosted(await chain.rootOf(epoch));
              } catch {
                throw new ApiError(503, "chain_unavailable", "Could not read the anchor; try again");
              }
            }
            return day;
          })
        );
        return { body: { lookbackDays: HISTORY_DAYS, minMessages: MIN_MESSAGES, days } };
      },
    },
  });

  // Scheduled daily: posts the root of the epoch that just ended.
  const miningAnchor = wrap({
    GET: {
      cron: true,
      run: async ({ query }) => {
        // The daily run also erases expired messages in chats nobody opened.
        await store.purgeExpired();
        const epoch = finishedEpoch(query);
        const batch = await batchOf(epoch);
        if (!batch) return { body: { epoch, status: "no_activity" } };
        let existing;
        try {
          existing = await chain.rootOf(epoch);
        } catch {
          throw new ApiError(503, "chain_unavailable", "Could not read the anchor; try again");
        }
        if (isPosted(existing)) {
          return { body: { epoch, status: "already_anchored" } };
        }
        const uri = `${config.batchBaseUrl}/api/mining/batch?epoch=${epoch}`;
        const tx = await chain.anchor(epoch, batch.tree.root, uri);
        return { body: { epoch, status: "anchored", root: batch.tree.root, tx } };
      },
    },
  });

  return { images, push: pushRoute, relay, groups, groupMembers, groupMessages, reads, timers, nonce, verify, miningBatch, miningProof, miningHistory, miningAnchor, session: sessionRoute, logout, messages, health };
}

module.exports = { createApi };
