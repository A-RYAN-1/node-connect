const { test } = require("node:test");
const assert = require("node:assert/strict");
const { Interface, id } = require("ethers");
const { abi } = require("../Context/Registry.json");
const { startServer, client, signIn, newWallet } = require("./harness");

const registry = new Interface(abi);
const signature = `0x${"a".repeat(130)}`;
const call = (method, args) => registry.encodeFunctionData(method, args);
const body = (data, over = {}) => ({ data, deadline: Math.floor(Date.now() / 1000) + 300, signature, ...over });

async function setup(chain = {}, config = {}) {
  const sent = [];
  const server = await startServer({
    config,
    chain: {
      canRelay: () => true,
      refusalOf: async () => "",
      relay: async (request) => (sent.push(request), id("tx")),
      ...chain,
    },
  });
  const alice = client(server.base);
  const wallet = newWallet();
  await signIn(alice, wallet);
  return { server, alice, wallet, sent };
}

test("relays a signed join for the signed-in wallet only", async (t) => {
  const { server, alice, wallet, sent } = await setup();
  t.after(server.close);
  const data = call("register", ["alice", id("key")]);
  const res = await alice.call("POST", "/api/relay", { ...body(data), from: newWallet().address });
  assert.equal(res.status, 201);
  assert.equal(res.json.hash, id("tx"));
  assert.equal(sent[0].from, wallet.address.toLowerCase());
  assert.equal((await client(server.base).call("POST", "/api/relay", body(data))).status, 401);
});

test("pays for nothing but the four listed calls, with a near deadline", async (t) => {
  const { server, alice, sent } = await setup();
  t.after(server.close);
  const data = call("request", [newWallet().address]);
  for (const bad of [
    body(call("blockUser", [newWallet().address])),
    body("0x1234"),
    body(data, { deadline: Math.floor(Date.now() / 1000) + 3600 }),
    body(data, { deadline: 1 }),
    body(data, { signature: "0x12" }),
  ]) {
    assert.equal((await alice.call("POST", "/api/relay", bad)).status, 400);
  }
  assert.equal(sent.length, 0);
});

test("says why the chain would refuse, and sends nothing", async (t) => {
  const { server, alice, sent } = await setup({ refusalOf: async () => "AlreadyRequested" });
  t.after(server.close);
  const res = await alice.call("POST", "/api/relay", body(call("request", [newWallet().address])));
  assert.equal(res.status, 400);
  assert.match(res.json.error.message, /already sent/);
  assert.equal(sent.length, 0);
});

test("stops at the daily cap for one wallet and for everyone", async (t) => {
  const { server, alice, sent } = await setup({}, { relaysPerDay: 2, relaysPerDayTotal: 3 });
  t.after(server.close);
  const data = body(call("request", [newWallet().address]));
  assert.equal((await alice.call("POST", "/api/relay", data)).status, 201);
  assert.equal((await alice.call("POST", "/api/relay", data)).status, 201);
  assert.equal((await alice.call("POST", "/api/relay", data)).status, 429);
  const bob = client(server.base);
  await signIn(bob, newWallet());
  assert.equal((await bob.call("POST", "/api/relay", data)).status, 429);
  assert.equal(sent.length, 2);
});

test("is off without a relayer key", async (t) => {
  const { server, alice } = await setup({ canRelay: () => false });
  t.after(server.close);
  assert.equal((await alice.call("POST", "/api/relay", body(call("decline", [newWallet().address])))).status, 503);
});
