const { JsonRpcProvider, Contract, Interface, Wallet } = require("ethers");
const { RELAY_GAS } = require("../relay");
const { abi: registryAbi } = require("../../Context/Registry.json");

const FORWARDER_ABI = [
  "function verify((address from, address to, uint256 value, uint256 gas, uint48 deadline, bytes data, bytes signature) request) view returns (bool)",
  "function execute((address from, address to, uint256 value, uint256 gas, uint48 deadline, bytes data, bytes signature) request) payable",
];

const ANCHOR_ABI = [
  "function rootOf(uint256 epoch) view returns (bytes32)",
  "function anchor(uint256 epoch, bytes32 root, string batchUri)",
];
const REGISTRY_ABI = ["function areFriends(address a, address b) view returns (bool)"];

// Reads friendships from the Registry contract. Only a positive answer is
// cached: a friendship can end at any time, but a stale yes lasts at most
// friendCacheSeconds, while a stale no would block a new friend.
function createChain(config, now = Date.now) {
  const registry = new Contract(
    config.registryAddress,
    REGISTRY_ABI,
    new JsonRpcProvider(config.rpcUrl, undefined, { staticNetwork: true })
  );
  const provider = new JsonRpcProvider(config.rpcUrl, undefined, { staticNetwork: true });
  const anchorRead = new Contract(config.anchorAddress, ANCHOR_ABI, provider);
  const confirmed = new Map();
  const forwarder = config.forwarderAddress && new Contract(config.forwarderAddress, FORWARDER_ABI, provider);
  const registryErrors = new Interface(registryAbi);
  const forwardRequest = ({ from, data, deadline, signature }) => ({
    from, to: config.registryAddress, value: 0, gas: RELAY_GAS, deadline, data, signature,
  });

  return {
    async rootOf(epoch) {
      return anchorRead.rootOf(epoch);
    },
    // Posts a root as the relayer and waits for it to be mined.
    async anchor(epoch, root, batchUri) {
      if (!config.relayerKey) throw new Error("RELAYER_PRIVATE_KEY is not set");
      const relayer = anchorRead.connect(new Wallet(config.relayerKey, provider));
      const tx = await relayer.anchor(epoch, root, batchUri);
      await tx.wait();
      return tx.hash;
    },
    canRelay() {
      return Boolean(forwarder && config.relayerKey);
    },
    // Why the Registry would refuse this call ("AlreadyRequested"), "BadSignature", or "" when it would go through.
    async refusalOf(request) {
      try {
        await provider.call({ from: request.from, to: config.registryAddress, data: request.data });
      } catch (error) {
        if (error.code !== "CALL_EXCEPTION") throw error;
        return registryErrors.parseError(error.data || "0x")?.name || "Refused";
      }
      return (await forwarder.verify(forwardRequest(request))) ? "" : "BadSignature";
    },
    // Sends the signed call with the relayer paying, and returns without waiting for it to be mined.
    // ponytail: two relays in the same moment can collide on the relayer's nonce and one is asked to
    // retry; queue them if that ever shows up.
    async relay(request) {
      const paid = forwarder.connect(new Wallet(config.relayerKey, provider));
      const tx = await paid.execute(forwardRequest(request));
      return tx.hash;
    },
    async areFriends(a, b) {
      const key = [a, b].sort().join(":");
      const until = confirmed.get(key);
      if (until && until > now()) return true;
      const friends = await registry.areFriends(a, b);
      if (friends) confirmed.set(key, now() + config.friendCacheSeconds * 1000);
      else confirmed.delete(key);
      return friends;
    },
  };
}

module.exports = { createChain };
