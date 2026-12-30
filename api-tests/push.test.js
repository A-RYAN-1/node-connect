const test = require("node:test");
const assert = require("node:assert/strict");
const { startServer, client, signIn, newWallet } = require("./harness");

async function signedIn(server) {
  const wallet = newWallet();
  const c = client(server.base);
  await signIn(c, wallet);
  return { c, address: wallet.address.toLowerCase() };
}

const keys = { p256dh: "B".repeat(87), auth: "a".repeat(22) };
const device = (name) => ({ endpoint: `https://fcm.googleapis.com/fcm/send/${name}`, keys });

async function start(t) {
  const sent = [];
  const push = {
    publicKey: "public-key",
    fail: null,
    async send(subscription) {
      if (push.fail) throw Object.assign(new Error("push service"), { statusCode: push.fail });
      sent.push(subscription.endpoint.split("/").pop());
    },
  };
  const server = await startServer({ push });
  t.after(server.close);
  const [a, b, c] = [await signedIn(server), await signedIn(server), await signedIn(server)];
  return { server, push, sent, a, b, c };
}
const say = (from, to) => from.c.call("POST", "/api/messages", { recipient: to.address, ciphertext: "aGVsbG8=" });

test("a new message notifies the recipient's devices only", async (t) => {
  const { server, sent, a, b, c } = await start(t);
  assert.equal((await b.c.call("GET", "/api/push")).json.publicKey, "public-key");
  assert.equal((await b.c.call("POST", "/api/push", device("bob"))).status, 201);
  await a.c.call("POST", "/api/push", device("alice"));
  await c.c.call("POST", "/api/push", device("carol"));
  assert.equal((await say(a, b)).status, 201);
  assert.deepEqual(sent, ["bob"]);
});

test("a group message notifies every member but the sender", async (t) => {
  const { server, sent, a, b, c } = await start(t);
  for (const [who, name] of [[a, "alice"], [b, "bob"], [c, "carol"]]) await who.c.call("POST", "/api/push", device(name));
  const room = (await a.c.call("POST", "/api/groups", { keys: [a, b, c].map((p) => ({ member: p.address, wrapped: "a2V5" })) })).json.group;
  await a.c.call("POST", "/api/groups/messages", { group: room.id, version: 1, ciphertext: "aGVsbG8=" });
  assert.deepEqual(sent.sort(), ["bob", "carol"]);
});

test("a failing push does not fail the send, and a gone subscription is dropped", async (t) => {
  const { server, push, sent, a, b } = await start(t);
  await b.c.call("POST", "/api/push", device("bob"));
  push.fail = 500;
  assert.equal((await say(a, b)).status, 201);
  push.fail = 410;
  assert.equal((await say(a, b)).status, 201);
  push.fail = null;
  await say(a, b);
  assert.deepEqual(sent, []);
});

test("turning it off stops it, and nobody can turn off another person's", async (t) => {
  const { server, sent, a, b } = await start(t);
  await b.c.call("POST", "/api/push", device("bob"));
  await a.c.call("DELETE", "/api/push", { endpoint: device("bob").endpoint });
  await say(a, b);
  await b.c.call("DELETE", "/api/push", { endpoint: device("bob").endpoint });
  await say(a, b);
  assert.deepEqual(sent, ["bob"]);
});

test("only known push services are accepted, and only with keys configured", async (t) => {
  const { server, a } = await start(t);
  for (const bad of [{ endpoint: "https://example.com/x", keys }, { endpoint: "http://fcm.googleapis.com/x", keys }, { endpoint: device("x").endpoint }]) {
    assert.equal((await a.c.call("POST", "/api/push", bad)).status, 400);
  }
  const off = await startServer();
  t.after(off.close);
  assert.equal((await (await signedIn(off)).c.call("GET", "/api/push")).status, 503);
});
