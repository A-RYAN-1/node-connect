const test = require("node:test");
const assert = require("node:assert/strict");
const { hexlify, randomBytes } = require("ethers");
const { safetyNumber } = require("../lib/client/crypto");
const { readVerified, saveVerified, trustOf } = require("../lib/client/verified");

const person = () => ({ address: hexlify(randomBytes(20)), key: hexlify(randomBytes(32)) });

const useStorage = (t, storage) => {
  globalThis.localStorage = storage;
  t.after(() => delete globalThis.localStorage);
};
const memory = (items = new Map()) => ({
  getItem: (k) => items.get(k) ?? null,
  setItem: (k, v) => items.set(k, v),
});

test("both sides see the same 60 digits, however the address is written", () => {
  const [alice, bob] = [person(), person()];
  const seen = safetyNumber(alice, bob);
  assert.match(seen, /^(\d{5} ){11}\d{5}$/);
  assert.equal(safetyNumber(bob, alice), seen);
  assert.equal(safetyNumber({ ...alice, address: alice.address.toUpperCase().replace("0X", "0x") }, bob), seen);
});

test("another key or another address changes the number", () => {
  const [alice, bob] = [person(), person()];
  const seen = safetyNumber(alice, bob);
  assert.notEqual(safetyNumber(alice, { ...bob, key: person().key }), seen);
  assert.notEqual(safetyNumber(alice, { ...bob, address: person().address }), seen);
});

test("the number is fixed, so two versions of the site agree", () => {
  const one = { address: `0x${"11".repeat(20)}`, key: `0x${"22".repeat(32)}` };
  const other = { address: `0x${"33".repeat(20)}`, key: `0x${"44".repeat(32)}` };
  assert.equal(safetyNumber(one, other), "13608 68256 67948 03084 56064 36626 62852 47526 38414 05215 39799 99175");
});

test("a verified key that changes is a warning until it is compared again or dropped", (t) => {
  useStorage(t, memory());
  const [me, bob] = [person(), person()];
  const newKey = person().key;
  assert.equal(trustOf(readVerified(me.address), bob.address, bob.key), "none");
  saveVerified(me.address, bob.address, bob.key);
  assert.equal(trustOf(readVerified(me.address), bob.address.toUpperCase(), bob.key), "verified");
  assert.equal(trustOf(readVerified(me.address), bob.address, newKey), "changed");
  assert.equal(trustOf(readVerified(me.address), bob.address, undefined), "changed");
  assert.equal(trustOf(saveVerified(me.address, bob.address, newKey), bob.address, newKey), "verified");
  assert.equal(trustOf(saveVerified(me.address, bob.address, null), bob.address, newKey), "none");
});

test("marks belong to one account, and one friend's mark leaves the others alone", (t) => {
  useStorage(t, memory());
  const [me, other, bob, carol] = [person(), person(), person(), person()];
  saveVerified(me.address, bob.address, bob.key);
  saveVerified(me.address, carol.address, carol.key);
  saveVerified(me.address, bob.address, null);
  assert.equal(trustOf(readVerified(me.address), carol.address, carol.key), "verified");
  assert.deepEqual(readVerified(other.address), {});
});

test("without usable storage nobody is verified, and saving fails loudly", (t) => {
  useStorage(t, { getItem: () => "not json", setItem: () => { throw new Error("blocked"); } });
  assert.deepEqual(readVerified(person().address), {});
  assert.throws(() => saveVerified(person().address, person().address, person().key), /blocked/);
});
