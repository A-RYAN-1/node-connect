const hoodi = require("../../deployments/hoodi.json");

const DAY_SECONDS = 86400;

function readConfig(env = process.env) {
  return {
    sessionSecret: env.SESSION_SECRET || "",
    databaseUrl: env.DATABASE_URL || "",
    chainId: Number(env.SIWE_CHAIN_ID || hoodi.chainId),
    allowedDomains: (env.SIWE_ALLOWED_DOMAINS || "")
      .split(",")
      .map((d) => d.trim())
      .filter(Boolean),
    anchorGenesis: Number(env.ANCHOR_GENESIS || hoodi.anchorGenesis),
    epochSeconds: DAY_SECONDS,
    nonceTtlSeconds: 300,
    sessionTtlSeconds: 7 * DAY_SECONDS,
    rpcUrl: env.HOODI_RPC_URL || "https://ethereum-hoodi-rpc.publicnode.com",
    registryAddress: env.REGISTRY_ADDRESS || hoodi.registry,
    anchorAddress: env.ANCHOR_ADDRESS || hoodi.chatAnchor,
    relayerKey: env.RELAYER_PRIVATE_KEY || "",
    forwarderAddress: env.FORWARDER_ADDRESS || hoodi.forwarder,
    // Caps on what the relayer pays for, so one visitor or a script cannot drain its test ETH.
    relaysPerDay: Number(env.RELAYS_PER_DAY || 10),
    relaysPerDayTotal: Number(env.RELAYS_PER_DAY_TOTAL || 200),
    cronSecret: env.CRON_SECRET || "",
    batchBaseUrl: env.BATCH_BASE_URL || "",
    friendCacheSeconds: 60,
    messagesPerMinute: Number(env.MESSAGES_PER_MINUTE || 30),
    maxCiphertextChars: 4096,
    maxWrappedChars: 2048,
    maxGroupMembers: 20,
    // A 200 KB JPEG as a data URL, encrypted and in base64, is under 370,000 characters.
    maxImageChars: 370000,
    imagesPerDay: Number(env.IMAGES_PER_DAY || 20),
    // All stored pictures together, so the free database cannot be filled.
    maxImageStoreChars: Number(env.MAX_IMAGE_STORE_CHARS || 150000000),
    // Web push keys (npx web-push generate-vapid-keys). Without them notifications are off.
    vapidPublicKey: env.VAPID_PUBLIC_KEY || "",
    vapidPrivateKey: env.VAPID_PRIVATE_KEY || "",
    vapidSubject: env.VAPID_SUBJECT || env.BATCH_BASE_URL || "https://github.com/A-RYAN-1/node-connect",
    production: env.NODE_ENV === "production",
  };
}

function requireSecrets(config) {
  if (config.sessionSecret.length < 32) {
    throw new Error("SESSION_SECRET must be set to at least 32 characters");
  }
  if (config.production && config.allowedDomains.length === 0) {
    throw new Error("SIWE_ALLOWED_DOMAINS must list the site host in production");
  }
}

module.exports = { readConfig, requireSecrets };
