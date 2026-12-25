// Which friends' keys I have compared, kept in this browser only: friend address -> the key I verified.
const storageKey = (account) => `node-connect:verified:${account.toLowerCase()}`;

const readVerified = (account) => {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey(account)));
    return saved && typeof saved === "object" ? saved : {};
  } catch {
    return {}; // no storage, or not ours: nobody counts as verified
  }
};

// key: the key just compared, or null to drop the mark. Returns the new marks; throws when storage is off.
const saveVerified = (account, friend, key) => {
  const { [friend.toLowerCase()]: _dropped, ...marks } = readVerified(account);
  if (key) marks[friend.toLowerCase()] = key;
  localStorage.setItem(storageKey(account), JSON.stringify(marks));
  return marks;
};

// "verified", "changed" (the key is not the one I compared) or "none".
const trustOf = (marks, friend, key) => {
  const compared = marks[friend.toLowerCase()];
  if (!compared) return "none";
  return compared === key ? "verified" : "changed";
};

module.exports = { readVerified, saveVerified, trustOf };
