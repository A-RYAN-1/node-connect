// Shared by the browser, which signs a relayed request, and the API, which sends it: both must use
// the same gas, because it is part of what the user signs.
const RELAY_GAS = 300000;
// The only calls the relayer pays for: joining and friend requests.
const RELAY_METHODS = ["register", "request", "accept", "decline"];

module.exports = { RELAY_GAS, RELAY_METHODS };
