const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { startServer, client, signIn, newWallet } = require("./harness");

const DAY = 86400;
let env;
let clock = Date.now();
const start = clock;
const wallets = [];
const who = async () => {
  const wallet = newWallet();
  wallets.push(wallet);
  const c = client(env.base);
  await signIn(c, wallet);
  return { c, address: wallet.address.toLowerCase() };
};
const cipher = (text) => Buffer.from(text).toString("base64");

before(async () => {
  env = await startServer({ now: () => clock });
});

after(async () => {
  if (env.useNeon) {
    for (const w of wallets) await env.store.deleteMessagesInvolving(w.address.toLowerCase());
  }
  await env.close();
});

const say = (from, to, text) =>
  from.c.call("POST", "/api/messages", { recipient: to.address, ciphertext: cipher(text) });
const thread = async (me, other) => (await me.c.call("GET", `/api/messages?with=${other.address}`)).json;

// Time is faked for the in-memory store only; Postgres uses its own clock.
test("a timer hides and erases new messages for both sides, not the ones sent before", { skip: process.env.STORE === "neon" }, async () => {
  const [a, b] = [await who(), await who()];
  await say(a, b, "kept");
  assert.equal((await a.c.call("POST", "/api/timers", { with: b.address, seconds: 60 })).status, 400);
  assert.equal((await a.c.call("POST", "/api/timers", { with: b.address, seconds: DAY })).status, 200);
  await say(a, b, "goes");
  assert.equal((await thread(b, a)).timer, DAY);
  assert.equal((await thread(b, a)).messages.length, 2);

  clock += (DAY + 1) * 1000;
  // Sessions last longer than the jump, so the same cookies still work.
  const after = await thread(b, a);
  assert.deepEqual(after.messages.map((m) => m.ciphertext), [cipher("kept")]);
  assert.deepEqual((await b.c.call("GET", "/api/reads")).json.unread.direct, { [a.address]: 1 });
  const epoch = Math.floor((start / 1000 - env.config.anchorGenesis) / env.config.epochSeconds);
  const counted = (await env.store.epochPairCounts(epoch)).find((r) => r.sender === a.address);
  assert.equal(counted.count, 2, "mining still counts an expired message");
});

test("only the owner sets a group's timer", async () => {
  const [owner, member] = [await who(), await who()];
  const keys = [owner, member].map((p) => ({ member: p.address, wrapped: cipher(`key-${p.address}`) }));
  const group = (await owner.c.call("POST", "/api/groups", { keys })).json.group.id;
  assert.equal((await member.c.call("POST", "/api/timers", { group, seconds: DAY })).status, 403);
  assert.equal((await owner.c.call("POST", "/api/timers", { group, seconds: DAY })).status, 200);
  const seen = (await member.c.call("GET", `/api/groups/messages?group=${group}`)).json;
  assert.equal(seen.timer, DAY);
});
