const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { startServer, client, signIn, newWallet } = require("./harness");

const DAY = 86400;
let env;
let clock = Date.now();
const wallets = [];
const who = async () => {
  const wallet = newWallet();
  wallets.push(wallet);
  const c = client(env.base);
  await signIn(c, wallet);
  return { c, address: wallet.address.toLowerCase() };
};
const cipher = (text) => Buffer.from(text).toString("base64");
const upload = (from, body) => from.c.call("POST", "/api/images", { ciphertext: cipher("picture"), ...body });
const fetchImage = (me, id) => me.c.call("GET", `/api/images?id=${id}`);

before(async () => {
  env = await startServer({ now: () => clock, friendsOnly: true, config: { imagesPerDay: 3 } });
});

after(async () => {
  if (env.useNeon) {
    for (const w of wallets) await env.store.deleteMessagesInvolving(w.address.toLowerCase());
  }
  await env.close();
});

test("only the two friends can read a picture; others cannot tell it exists", async () => {
  const [a, b, c] = [await who(), await who(), await who()];
  assert.equal((await upload(a, { recipient: b.address })).status, 403);
  env.befriend(a.address, b.address);
  const sent = await upload(a, { recipient: b.address });
  assert.equal(sent.status, 201);
  assert.equal((await fetchImage(b, sent.json.id)).json.ciphertext, cipher("picture"));
  assert.equal((await fetchImage(a, sent.json.id)).status, 200);
  assert.equal((await fetchImage(c, sent.json.id)).status, 404);
  assert.equal((await fetchImage(c, 999999)).status, 404);
  assert.equal((await client(env.base).call("GET", `/api/images?id=${sent.json.id}`)).status, 401);
});

test("size and daily caps", async () => {
  const [a, b] = [await who(), await who()];
  env.befriend(a.address, b.address);
  const big = "A".repeat(env.config.maxImageChars + 4);
  assert.equal((await upload(a, { recipient: b.address, ciphertext: big })).status, 413);
  assert.equal((await upload(a, { recipient: b.address, ciphertext: "not base64!" })).status, 400);
  for (let i = 0; i < 3; i += 1) assert.equal((await upload(a, { recipient: b.address })).status, 201);
  assert.equal((await upload(a, { recipient: b.address })).status, 429);
});

test("a removed group member cannot read pictures, old or new", async () => {
  const [owner, member, gone] = [await who(), await who(), await who()];
  env.befriend(owner.address, member.address);
  env.befriend(owner.address, gone.address);
  const keys = [owner, member, gone].map((p) => ({ member: p.address, wrapped: cipher(`k-${p.address}`) }));
  const group = (await owner.c.call("POST", "/api/groups", { keys })).json.group.id;
  const first = (await upload(member, { group, version: 1 })).json.id;
  assert.equal((await fetchImage(gone, first)).status, 200);
  await owner.c.call("DELETE", "/api/groups/members", { group, member: gone.address, keys: keys.slice(0, 2) });
  assert.equal((await upload(member, { group, version: 1 })).status, 409);
  const second = (await upload(member, { group, version: 2 })).json.id;
  assert.equal((await fetchImage(gone, first)).status, 404);
  assert.equal((await fetchImage(gone, second)).status, 404);
  assert.equal((await fetchImage(owner, second)).status, 200);
});

// Time is faked for the in-memory store only; Postgres uses its own clock.
test("a picture disappears with the chat's timer", { skip: process.env.STORE === "neon" }, async () => {
  const [a, b] = [await who(), await who()];
  env.befriend(a.address, b.address);
  await a.c.call("POST", "/api/timers", { with: b.address, seconds: DAY });
  const id = (await upload(a, { recipient: b.address })).json.id;
  clock += (DAY + 1) * 1000;
  assert.equal((await fetchImage(b, id)).status, 404);
});
