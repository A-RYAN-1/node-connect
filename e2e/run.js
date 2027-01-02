// Browser test of the chat UI on a local chain: two mock wallets create accounts,
// become friends and exchange an encrypted message through the real pages and API; then a
// third wallet joins a group, reads it, is removed and can read nothing sent after.
// Run with `npm run test:e2e` (needs Chrome or `npx playwright-core install chromium`).
const { spawn, spawnSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
const { chromium } = require("playwright-core");
const { AbiCoder, Contract, JsonRpcProvider, Wallet, hexlify, keccak256, randomBytes } = require("ethers");

const root = path.join(__dirname, "..");
const PORT = 3100;
const RPC = "http://127.0.0.1:8545";
const SHOTS = process.env.E2E_SHOTS || "";
// Hardhat's well-known development accounts #2, #3 and #4 (public test keys, no value).
const KEYS = {
  alice: "0x5de4111afa1a4b94908f83103eb1f1706367c2e68ca870fc3fb9a804cdab365a",
  bob: "0x7c852118294e51e653712a81e05800f419141751be58f605c371e15141b007a6",
  carol: "0x47e179ec197488593b187f80a00eb0da91f1b9d0b13f8733639f19c30a34926a",
};

const children = [];
const run = (cmd, args, env = {}) => {
  const child = spawn(cmd, args, {
    cwd: root,
    env: { ...process.env, ...env },
    shell: process.platform === "win32",
    stdio: ["ignore", "pipe", "pipe"],
  });
  child.output = "";
  for (const stream of [child.stdout, child.stderr]) stream.on("data", (d) => (child.output += d));
  children.push(child);
  return child;
};
const stop = () => {
  for (const c of children) {
    if (process.platform === "win32") spawnSync("taskkill", ["/pid", String(c.pid), "/t", "/f"]);
    else c.kill();
  }
};

const until = async (what, check, ms = 90000) => {
  const end = Date.now() + ms;
  for (;;) {
    try {
      if (await check()) return;
    } catch {
      // not ready yet
    }
    if (Date.now() > end) throw new Error(`Timed out waiting for ${what}`);
    await new Promise((r) => setTimeout(r, 500));
  }
};

// window.ethereum in the page forwards to this Node side, which signs with a real key.
const installWallet = async (context, key) => {
  const provider = new JsonRpcProvider(RPC, undefined, { staticNetwork: true });
  const wallet = new Wallet(key, provider);
  await context.exposeBinding("__wallet", async (_src, method, params) => {
    switch (method) {
      case "eth_accounts":
      case "eth_requestAccounts":
        return [wallet.address];
      case "wallet_switchEthereumChain":
        return null;
      case "personal_sign":
        // MetaMask accepts hex or plain text; hex is decoded, anything else signed as text.
        return wallet.signMessage(/^0x([0-9a-f]{2})+$/i.test(params[0]) ? Buffer.from(params[0].slice(2), "hex") : params[0]);
      case "eth_signTypedData_v4": {
        const { domain, types, message } = JSON.parse(params[1]);
        delete types.EIP712Domain;
        return wallet.signTypedData(domain, types, message);
      }
      case "eth_sendTransaction": {
        const { from, ...tx } = params[0];
        const sent = await wallet.sendTransaction(tx);
        return sent.hash;
      }
      default:
        return provider.send(method, params);
    }
  });
  await context.addInitScript(() => {
    window.ethereum = {
      isMetaMask: true,
      request: ({ method, params }) => window.__wallet(method, params || []),
      on() {},
      removeListener() {},
    };
  });
  return wallet.address;
};

const shot = (page, name) => (SHOTS ? page.screenshot({ path: path.join(SHOTS, `${name}.png`), animations: "disabled" }) : null);

async function main() {
  const base = `http://localhost:${PORT}`;
  run("npx", ["hardhat", "node"]);
  await until("the local chain", async () => {
    const res = await fetch(RPC, { method: "POST", headers: { "content-type": "application/json" }, body: '{"jsonrpc":"2.0","id":1,"method":"eth_blockNumber","params":[]}' });
    return res.ok;
  });
  const deploy = run("npx", ["hardhat", "run", "scripts/deploy.js", "--network", "localhost"]);
  await new Promise((resolve, reject) =>
    deploy.on("exit", (code) => (code === 0 ? resolve() : reject(new Error(deploy.output))))
  );
  const d = JSON.parse(fs.readFileSync(path.join(root, "deployments", "localhost.json"), "utf8"));

  const siteEnv = {
    NEXT_PUBLIC_NETWORK: "localhost",
    NEXT_PUBLIC_REGISTRY_ADDRESS: d.registry,
    NEXT_PUBLIC_TOKEN_ADDRESS: d.token,
    NEXT_PUBLIC_FORWARDER_ADDRESS: d.forwarder,
    FORWARDER_ADDRESS: d.forwarder,
    // Hardhat development account #1 (public test key), the local relayer.
    RELAYER_PRIVATE_KEY: "0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d",
    NEXT_PUBLIC_MINING_ADDRESS: d.mining,
    NEXT_PUBLIC_REGISTRY_START_BLOCK: "0",
    DATABASE_URL: "memory",
    // Throwaway web push keys, so the app offers notifications. Nothing is ever sent.
    ...((keys) => ({ VAPID_PUBLIC_KEY: keys.publicKey, VAPID_PRIVATE_KEY: keys.privateKey }))(require("web-push").generateVAPIDKeys()),
    SESSION_SECRET: "e2e-session-secret-e2e-session-secret",
    SIWE_CHAIN_ID: String(d.chainId),
    SIWE_ALLOWED_DOMAINS: `localhost:${PORT}`,
    HOODI_RPC_URL: RPC,
    REGISTRY_ADDRESS: d.registry,
    ANCHOR_ADDRESS: d.chatAnchor,
    ANCHOR_GENESIS: String(d.anchorGenesis),
  };
  // A production build and server: same pages, no on-demand compiling during the test.
  const build = run("npx", ["next", "build"], siteEnv);
  await new Promise((resolve, reject) =>
    build.on("exit", (code) => (code === 0 ? resolve() : reject(new Error(build.output))))
  );
  run("npx", ["next", "start", "-p", String(PORT)], siteEnv);
  await until("the site", async () => (await fetch(`${base}/api/health`)).ok);

  const browser = await chromium.launch({ channel: process.env.E2E_CHANNEL || "chrome" });
  try {
    const open = async (key) => {
      const context = await browser.newContext({ viewport: { width: Number(process.env.E2E_WIDTH) || 1280, height: Number(process.env.E2E_HEIGHT) || 800 } });
      await context.grantPermissions(["notifications"], { origin: base });
      const address = await installWallet(context, key);
      const page = await context.newPage();
      page.setDefaultTimeout(60000);
      await page.goto(base, { waitUntil: "domcontentloaded" });
      return { page, address };
    };
    // A visitor with no wallet reads the sample chat; the page never calls the API.
    const visitor = await browser.newPage({ viewport: { width: Number(process.env.E2E_WIDTH) || 1280, height: Number(process.env.E2E_HEIGHT) || 800 } });
    const calls = [];
    visitor.on("request", (r) => r.url().includes("/api/") && calls.push(r.url()));
    await visitor.goto(base, { waitUntil: "domcontentloaded" });
    await visitor.getByRole("link", { name: "Try a sample chat" }).click();
    await shot(visitor, "00a-sample-list");
    await visitor.getByRole("link", { name: /Weekend trip/ }).click();
    await visitor.locator(".bubble-author").first().waitFor();
    assert.equal(await visitor.getByLabel("Message", { exact: true }).isDisabled(), true);
    await shot(visitor, "00b-sample-group");
    assert.deepEqual(calls, []);
    await visitor.close();

    const alice = await open(KEYS.alice);
    const bob = await open(KEYS.bob);

    // Each wallet connects and creates its account with signatures only; the relayer pays.
    for (const [who, name] of [[alice, "Alice"], [bob, "Bob"]]) {
      const { page } = who;
      await page.getByRole("button", { name: "Create account" }).first().click();
      await page.getByLabel("Name").fill(name);
      await page.getByRole("dialog").getByRole("button", { name: "Create account" }).click();
      await page.getByRole("heading", { name: "Chats", exact: true }).waitFor();
    }
    await shot(alice.page, "01-friends-empty");

    // Joining cost the user no gas: the wallet sent no transaction at all.
    assert.equal(await new JsonRpcProvider(RPC, undefined, { staticNetwork: true }).getTransactionCount(alice.address), 0);

    // Alice asks Bob; Bob accepts.
    await alice.page.goto(`${base}/alluser`, { waitUntil: "domcontentloaded" });
    await alice.page.getByRole("button", { name: "Add", exact: true }).click();
    await alice.page.getByText("Requested").waitFor();
    await shot(alice.page, "02-request-sent");

    await bob.page.goto(`${base}/alluser`, { waitUntil: "domcontentloaded" });
    await bob.page.getByRole("button", { name: "Accept" }).click();
    await bob.page.locator("a:visible", { hasText: /^Chat$/ }).first().click();
    // On a phone the list and the thread are separate screens: the thread may already be open.
    // Wait for whichever appears first, so the check does not race the navigation.
    const aliceLink = bob.page.getByRole("link", { name: /Alice/ });
    await aliceLink.or(bob.page.getByRole("button", { name: "Unlock messages" })).first().waitFor();
    if (await aliceLink.isVisible()) {
      await aliceLink.click();
    }

    // Bob unlocks and sends; Alice unlocks and reads the decrypted text.
    await bob.page.getByRole("button", { name: "Unlock messages" }).click();
    await bob.page.getByLabel("Message").fill("hello from Bob");
    await bob.page.getByRole("button", { name: "Send" }).click();
    await bob.page.locator(".bubble.mine", { hasText: "hello from Bob" }).waitFor();
    await bob.page.locator(".bubble.pending").waitFor({ state: "detached" });
    await shot(bob.page, "03-bob-sent");

    await alice.page.goto(base, { waitUntil: "domcontentloaded" });
    await alice.page.getByRole("link", { name: /Bob/ }).click();
    await alice.page.getByRole("button", { name: "Unlock messages" }).click();
    await alice.page.locator(".bubble", { hasText: "hello from Bob" }).waitFor();
    assert.equal(await alice.page.locator(".bubble.unreadable").count(), 0);
    await shot(alice.page, "04-alice-reads");
    // Reading is reported as a mark, so Bob's page shows his message as seen.
    await bob.page.locator(".bubble.mine", { hasText: "hello from Bob" }).getByText("Seen").waitFor();

    // Both compare the safety number: the same 60 digits. Alice marks Bob as verified.
    const numberOn = async (page) => {
      await page.getByRole("button", { name: "Verify the safety number" }).click();
      const digits = (await page.locator(".safety-number").innerText()).replace(/\D/g, "");
      assert.match(digits, /^\d{60}$/);
      return digits;
    };
    assert.equal(await numberOn(alice.page), await numberOn(bob.page));
    await shot(alice.page, "04c-safety-number");
    await bob.page.getByRole("button", { name: "Close" }).click();
    await alice.page.getByRole("button", { name: "Numbers match" }).click();
    const verifiedMark = alice.page.getByRole("button", { name: "Verified, show the safety number" });
    await verifiedMark.waitFor();
    await shot(alice.page, "04d-verified");

    // Alice goes back to the list (her session cookie stays), Bob writes again: one unread badge.
    await alice.page.goto(base, { waitUntil: "domcontentloaded" });
    await bob.page.getByLabel("Message").fill("second from Bob");
    await bob.page.getByRole("button", { name: "Send" }).click();
    await bob.page.locator(".bubble.pending").waitFor({ state: "detached" });
    const bobUnread = alice.page.getByRole("link", { name: /Bob/ }).locator(".unread");
    await bobUnread.waitFor();
    assert.equal(await bobUnread.innerText(), "1");
    await shot(alice.page, "04a-unread-badge");
    // Opening the chat clears the badge and marks Bob's second message seen.
    await alice.page.getByRole("link", { name: /Bob/ }).click();
    await alice.page.getByRole("button", { name: "Unlock messages" }).click();
    await alice.page.locator(".bubble", { hasText: "second from Bob" }).waitFor();
    await bobUnread.waitFor({ state: "detached" });
    await verifiedMark.waitFor(); // the mark outlives a page load
    await bob.page.locator(".bubble.mine", { hasText: "second from Bob" }).getByText("Seen").waitFor();
    assert.equal(await bob.page.getByText("Seen").count(), 1);
    await shot(bob.page, "04b-seen");

    // A picture: shrunk and encrypted in Bob's page, decrypted in Alice's.
    const picture = await bob.page.evaluate(() => {
      const canvas = Object.assign(document.createElement("canvas"), { width: 1600, height: 1200 });
      const pen = canvas.getContext("2d");
      for (const [i, colour] of ["#0f766e", "#e0f2f0", "#14171c"].entries()) {
        pen.fillStyle = colour;
        pen.fillRect(i * 533, 0, 534, 1200);
      }
      return canvas.toDataURL("image/png").split(",")[1];
    });
    await bob.page.getByTestId("picture-file").setInputFiles({ name: "venue.png", mimeType: "image/png", buffer: Buffer.from(picture, "base64") });
    await bob.page.getByRole("button", { name: "Send picture" }).waitFor();
    await shot(bob.page, "04e-picture-preview");
    await bob.page.getByRole("button", { name: "Send picture" }).click();
    await bob.page.locator(".bubble.pending").waitFor({ state: "detached" });
    const received = alice.page.locator(".bubble .picture img");
    await received.waitFor();
    assert.equal(await received.evaluate((img) => img.decode().then(() => img.naturalWidth)), 1280);
    await shot(alice.page, "04f-picture");
    await alice.page.getByRole("button", { name: "Open picture" }).click();
    await shot(alice.page, "04g-picture-open");
    await alice.page.getByRole("button", { name: "Close" }).click();

    // Group chat: Carol joins the network, becomes Alice's friend, and Alice starts a room.
    const carol = await open(KEYS.carol);
    await carol.page.getByRole("button", { name: "Create account" }).first().click();
    await carol.page.getByLabel("Name").fill("Carol");
    await carol.page.getByRole("dialog").getByRole("button", { name: "Create account" }).click();
    await carol.page.getByRole("heading", { name: "Chats", exact: true }).waitFor();

    await alice.page.goto(`${base}/alluser`, { waitUntil: "domcontentloaded" });
    await alice.page.getByRole("button", { name: "Add", exact: true }).click();
    await alice.page.getByText("Requested").waitFor();
    await carol.page.goto(`${base}/alluser`, { waitUntil: "domcontentloaded" });
    await carol.page.getByRole("button", { name: "Accept" }).click();
    await carol.page.locator("a:visible", { hasText: /^Chat$/ }).first().click();

    const unlockGroups = async (who) => {
      await who.page.goto(base, { waitUntil: "domcontentloaded" });
      await who.page.getByRole("complementary", { name: "Chats" }).getByRole("button", { name: "Unlock" }).click();
      await who.page.getByRole("complementary", { name: "Chats" }).getByRole("button", { name: "Unlock" }).waitFor({ state: "detached" });
      // Once unlocked, the list offers notifications.
      await who.page.getByText("Get message alerts.").waitFor();
      await shot(who.page, "05a-notify-offer");
    };
    await unlockGroups(alice);
    await alice.page.getByRole("button", { name: "New group" }).click();
    await alice.page.getByLabel("Group name").fill("Weekend trip");
    await alice.page.getByRole("checkbox", { name: "Bob" }).check();
    await alice.page.getByRole("checkbox", { name: "Carol" }).check();
    await shot(alice.page, "05-new-group");
    await alice.page.getByRole("button", { name: "Create group" }).click();
    await alice.page.getByRole("region", { name: "Group Weekend trip" }).waitFor();
    await alice.page.getByLabel("Message").fill("plan: saturday 9am");
    await alice.page.getByRole("button", { name: "Send" }).click();
    await alice.page.locator(".bubble.mine", { hasText: "plan: saturday 9am" }).waitFor();
    await alice.page.locator(".bubble.pending").waitFor({ state: "detached" });

    // Bob and Carol find the room by name, unlock it and read the same text, with the author shown.
    for (const who of [bob, carol]) {
      await unlockGroups(who);
      await who.page.getByRole("link", { name: /Weekend trip/ }).locator(".unread").waitFor();
      await who.page.getByRole("link", { name: /Weekend trip/ }).click();
      await who.page.getByRole("link", { name: /Weekend trip/ }).locator(".unread").waitFor({ state: "detached" });
      const bubble = who.page.locator(".bubble", { hasText: "plan: saturday 9am" });
      await bubble.waitFor();
      assert.equal(await bubble.locator(".bubble-author").innerText(), "Alice");
      assert.equal(await who.page.locator(".bubble.unreadable").count(), 0);
    }
    await bob.page.getByLabel("Message").fill("count me in");
    await bob.page.getByRole("button", { name: "Send" }).click();
    await alice.page.locator(".bubble", { hasText: "count me in" }).waitFor();
    await carol.page.locator(".bubble", { hasText: "count me in" }).waitFor();
    await shot(alice.page, "06-group-chat");

    // The owner turns on disappearing messages; a member sees it and cannot change it.
    await alice.page.getByLabel("Disappear after").selectOption("86400");
    await alice.page.getByText("who wrote and when is kept").waitFor();
    await bob.page.getByText("who wrote and when is kept").waitFor();
    assert.equal(await bob.page.getByLabel("Disappear after").inputValue(), "86400");
    assert.equal(await bob.page.getByLabel("Disappear after").isDisabled(), true);
    await shot(alice.page, "06a-disappearing");

    // Alice removes Carol and sends again: Bob reads it, Carol loses the room and never sees it.
    await alice.page.getByRole("button", { name: "Members" }).click();
    await shot(alice.page, "07-group-members");
    await alice.page.getByRole("button", { name: "Remove Carol" }).click();
    await alice.page.getByRole("button", { name: "Remove Carol" }).waitFor({ state: "detached" });
    await alice.page.getByRole("button", { name: "Done" }).click();
    await alice.page.getByLabel("Message").fill("carol is out");
    await alice.page.getByRole("button", { name: "Send" }).click();
    await bob.page.locator(".bubble", { hasText: "carol is out" }).waitFor();
    await carol.page.getByText("Group not available").waitFor();
    assert.equal(await carol.page.getByText("carol is out").count(), 0);
    assert.equal(await carol.page.getByRole("link", { name: /Weekend trip/ }).count(), 0);

    // Bob's key changes on chain: Alice is warned and cannot write until she drops the mark or compares again.
    const { abi } = require("../Context/Registry.json");
    const asBob = new Contract(d.registry, abi, new Wallet(KEYS.bob, new JsonRpcProvider(RPC, undefined, { staticNetwork: true })));
    await (await asBob.updateProfile("Bob", hexlify(randomBytes(32)))).wait();
    await alice.page.goto(base, { waitUntil: "domcontentloaded" });
    await alice.page.locator("a.friend", { has: alice.page.getByText("Bob", { exact: true }) }).click();
    await alice.page.getByRole("button", { name: "Unlock messages" }).click();
    await alice.page.getByText("key changed since you verified it").waitFor();
    assert.equal(await alice.page.getByLabel("Message", { exact: true }).count(), 0);
    await shot(alice.page, "07a-key-changed");
    await alice.page.getByRole("button", { name: "Compare" }).click();
    await alice.page.getByRole("button", { name: "Remove mark" }).click();
    await alice.page.getByLabel("Message", { exact: true }).waitFor();

    // Mine page with every kind of day. The API tests cover how a day is judged, so its answers are
    // fixed here; the claimed day is real contract state (`claimed` is storage slot 1 of Mining).
    const slot = (type, key, base) => keccak256(AbiCoder.defaultAbiCoder().encode([type, "uint256"], [key, base]));
    await new JsonRpcProvider(RPC, undefined, { staticNetwork: true }).send("hardhat_setStorageAt", [
      d.mining,
      slot("address", alice.address, slot("uint256", 38, 1)),
      `0x${"1".padStart(64, "0")}`,
    ]);
    const day = (epoch, status, messages, extra) => ({
      epoch,
      startsAt: new Date(Date.UTC(2026, 10, 1 + epoch)).toISOString(),
      status,
      messages,
      ...extra,
    });
    await alice.page.route("**/api/mining/proof", (route) =>
      route.fulfill({ json: { epoch: 40, root: `0x${"1".repeat(64)}`, anchored: true, entries: [{ friend: bob.address, messageCount: 12, proof: [] }] } })
    );
    await alice.page.route("**/api/mining/history", (route) =>
      route.fulfill({
        json: {
          lookbackDays: 14,
          minMessages: 5,
          days: [
            day(40, "eligible", 12, { anchored: true }),
            day(39, "flagged", 9, { reason: { peakPerMinute: 9, answeredPercent: 100, friends: 1, accountAgeDays: 0 } }),
            day(38, "eligible", 7, { anchored: true }),
            day(37, "eligible", 6, { anchored: true }),
            day(36, "unanswered", 8),
            day(35, "short", 1),
          ],
        },
      })
    );
    await alice.page.goto(`${base}/mine`, { waitUntil: "domcontentloaded" });
    const signIn = alice.page.getByRole("button", { name: "Sign in", exact: true });
    const days = alice.page.getByRole("region", { name: "Your days" });
    await signIn.or(days).first().waitFor();
    if (await signIn.isVisible()) await signIn.click();
    await days.getByRole("listitem").first().waitFor();
    assert.deepEqual(await days.locator(".tag").allInnerTexts(), ["Ready", "Skipped", "Claimed", "Missed", "No reply", "Too few"]);
    assert.match(await days.getByRole("listitem").nth(1).innerText(), /up to 9 messages in one minute, 1 friend written to/);
    assert.match(await days.getByRole("listitem").nth(2).innerText(), /\+50 TOK/);
    assert.match(await days.getByRole("listitem").nth(5).innerText(), /1 message to one friend\. A day needs 5\./);
    await alice.page.getByRole("button", { name: "Mine and claim" }).waitFor();
    await shot(alice.page, "08-mine");

    // The messages API refuses a caller with no session.
    const anon = await fetch(`${base}/api/messages?with=${bob.address}`);
    assert.equal(anon.status, 401);
    assert.equal((await fetch(`${base}/api/groups`)).status, 401);
    console.log("e2e passed: account, friendship, encrypted message, unread badge and seen receipt, safety number and changed key, group chat with a removed member, mining days");
  } finally {
    await browser.close();
  }
}

main()
  .then(() => {
    stop();
    process.exit(0);
  })
  .catch((error) => {
    console.error(error);
    for (const c of children) console.error(c.output.split("\n").slice(-15).join("\n"));
    stop();
    process.exit(1);
  });
