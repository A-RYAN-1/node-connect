import React, { useCallback, useContext, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/router";

import { ChatAppContext } from "../Context/ChatAppContext";
import { usePush } from "../lib/client/push";
import { NETWORK } from "../Context/config";
import { shrink } from "../lib/client/image";
import { formatListTime, shortAddress } from "../Utils/apiFeature";
import { Avatar, Bubbles, EmptyState, GroupDialog, Icon, SafetyDialog, Skeleton, Spinner } from "../Components/index";

const POLL_MS = 4000;
const MAX_CHARS = 1000;

const same = (a, b) => a.toLowerCase() === b.toLowerCase();

const Unread = ({ count }) =>
  count ? (
    <span className="unread" aria-label={`${count} unread`}>
      {count > 99 ? "99+" : count}
    </span>
  ) : null;

const Composer = ({ placeholder, onSend, onPicture }) => {
  const [text, setText] = useState("");
  const [picture, setPicture] = useState("");
  const [problem, setProblem] = useState("");
  const file = useRef(null);
  const attach = async (e) => {
    const chosen = e.target.files[0];
    // Cleared so the same file can be picked again.
    e.target.value = "";
    if (!chosen) return;
    setProblem("");
    try {
      setPicture(await shrink(chosen));
    } catch (error) {
      setProblem(error.message);
    }
  };
  const sendPicture = () => {
    onPicture(picture);
    setPicture("");
  };
  const submit = (e) => {
    e.preventDefault();
    const draft = text;
    if (!draft.trim()) return;
    setText("");
    onSend(draft);
  };
  return (
    <>
      {problem && (
        <p className="attach-problem" role="alert">
          {problem}
        </p>
      )}
      {picture && (
        <div className="attach-preview">
          <img src={picture} alt="Picture to send" />
          <p>Encrypted on this device before it leaves. Resized to fit 1280 px.</p>
          <div className="attach-actions">
            <button type="button" className="btn" onClick={() => setPicture("")}>
              Remove
            </button>
            <button type="button" className="btn btn-primary" onClick={sendPicture}>
              Send picture
            </button>
          </div>
        </div>
      )}
    <form className="composer" onSubmit={submit}>
      <input ref={file} type="file" accept="image/*" hidden onChange={attach} data-testid="picture-file" />
      <button type="button" className="btn attach" aria-label="Attach a picture" onClick={() => file.current.click()}>
        <Icon name="plus" size={20} />
      </button>
      <label className="visually-hidden" htmlFor="message">
        Message
      </label>
      <input
        id="message"
        className="input"
        value={text}
        maxLength={MAX_CHARS}
        placeholder={placeholder}
        autoComplete="off"
        onChange={(e) => setText(e.target.value)}
      />
      <button type="submit" className="btn btn-primary" disabled={!text.trim()}>
        Send
      </button>
    </form>
    </>
  );
};

// The open chat's disappearing-message timer. Everyone in the chat sees it;
// canChange is false for group members who are not the owner.
const TimerBar = ({ target, canChange }) => {
  const { chatSeconds, changeTimer } = useContext(ChatAppContext);
  if (!canChange && !chatSeconds) return null;
  return (
    <div className="timer-bar">
      <label htmlFor="chat-timer">Disappear after</label>
      <select
        id="chat-timer"
        className="input"
        value={chatSeconds}
        disabled={!canChange}
        onChange={(e) => changeTimer(target, Number(e.target.value))}
      >
        <option value={0}>Off</option>
        <option value={86400}>1 day</option>
        <option value={604800}>7 days</option>
      </select>
      {chatSeconds > 0 && <span>New messages are erased; who wrote and when is kept.</span>}
    </div>
  );
};

const Unlock = ({ what }) => {
  const { unlock, unlocking } = useContext(ChatAppContext);
  return (
    <div className="messages">
      <div className="empty">
        <h2>Unlock your messages</h2>
        <p>
          Messages are encrypted in your browser, so only {what} can read them. Sign two short texts in
          MetaMask to unlock them. It costs no gas.
        </p>
        <button type="button" className="btn btn-primary" onClick={unlock} disabled={unlocking}>
          {unlocking && <Spinner />}
          {unlocking ? "Check MetaMask" : "Unlock messages"}
        </button>
      </div>
    </div>
  );
};

const Conversation = ({ name, address }) => {
  const end = useRef(null);
  const {
    account,
    friendMsg,
    pendingMsg,
    readMessage,
    clearThread,
    sendMessage,
    retryMessage,
    dismissMessage,
    unlocked,
    theirRead,
    refreshReads,
    markRead,
    people,
    trustIn,
  } = useContext(ChatAppContext);
  const marked = useRef(0);
  const [comparing, setComparing] = useState(false);
  const closeSafety = useCallback(() => setComparing(false), []);
  const hasKey = unlocked && people.some((p) => same(p.address, address));
  const trust = hasKey ? trustIn(address) : "none";

  useEffect(() => {
    clearThread();
    marked.current = 0;
    if (!unlocked) return undefined;
    const refresh = () => {
      readMessage(address);
      refreshReads(address);
    };
    refresh();
    // New messages and read receipts arrive by polling while the conversation is on screen.
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") refresh();
    }, POLL_MS);
    return () => clearInterval(timer);
  }, [address, unlocked, readMessage, refreshReads, clearThread]);

  // Seeing the newest message tells the server its id, nothing else.
  const newestId = friendMsg.length ? friendMsg[friendMsg.length - 1].id : 0;
  useEffect(() => {
    if (!unlocked || newestId <= marked.current) return;
    marked.current = newestId;
    markRead({ with: address }, newestId);
  }, [newestId, unlocked, address, markRead]);

  const mine = pendingMsg.filter((m) => m.to === address);
  useEffect(() => {
    end.current?.scrollIntoView({ block: "end" });
  }, [friendMsg.length, mine.length]);

  return (
    <section className="chat-main" aria-label={`Chat with ${name}`}>
      <div className="chat-head">
        <Link href="/" className="back" aria-label="Back to friends">
          <Icon name="back" size={20} />
        </Link>
        <Avatar name={name} address={address} size={36} />
        <div className="friend-text">
          <div className="friend-name">{name}</div>
          <div className="friend-address" title={address}>
            {shortAddress(address)}
          </div>
        </div>
        {hasKey && (
          <button
            type="button"
            className={`btn btn-small head-action ${trust === "verified" ? "tag-good" : ""}`}
            aria-haspopup="dialog"
            aria-label={trust === "verified" ? "Verified, show the safety number" : "Verify the safety number"}
            onClick={() => setComparing(true)}
          >
            <Icon name="mine" size={18} />
            {trust === "verified" ? "Verified" : "Verify"}
          </button>
        )}
      </div>
      {comparing && hasKey && <SafetyDialog address={address} onClose={closeSafety} />}

      {!unlocked ? (
        <Unlock what={`you and ${name}`} />
      ) : (
        <>
          <TimerBar target={{ with: address }} canChange />
          <div className="messages">
            {friendMsg.length === 0 && mine.length === 0 && (
              <p className="side-empty">
                No messages yet. Say hello; only you and {name} can read what you write.
              </p>
            )}
            <Bubbles
              messages={friendMsg}
              pending={mine}
              account={account}
              seenUpTo={theirRead}
              retryMessage={retryMessage}
              dismissMessage={dismissMessage}
            />
            <div ref={end} />
          </div>
          {trust === "changed" ? (
            <div className="key-changed" role="alert">
              <p>
                {name}&apos;s key changed since you verified it. It can be a new account key, or someone in
                between. Compare the safety number before you write.
              </p>
              <button type="button" className="btn btn-small" onClick={() => setComparing(true)}>
                Compare
              </button>
            </div>
          ) : (
            <Composer
              key={address}
              placeholder={`Message ${name}`}
              onSend={(msg) => sendMessage({ msg, address })}
              onPicture={(picture) => sendMessage({ picture, address })}
            />
          )}
        </>
      )}
    </section>
  );
};

// The owner adds friends and removes members; removing starts a new room key.
const Members = ({ group, onClose }) => {
  const { friendLists, addMember, removeMember, busy, nameOf } = useContext(ChatAppContext);
  const [choice, setChoice] = useState("");
  const working = busy === "group";
  const addable = friendLists.filter((f) => !group.members.some((m) => same(m, f.address)));

  useEffect(() => {
    const onKey = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="scrim">
    <div className="panel dialog members" role="dialog" aria-modal="true" aria-labelledby="members-title">
      <h2 id="members-title">Members</h2>
      <ul className="member-list">
        {group.members.map((m) => (
          <li key={m} className="member">
            <Avatar name={nameOf(m)} address={m} size={28} />
            <span className="member-name">{nameOf(m)}</span>
            {same(m, group.owner) && <span className="tag">Owner</span>}
            {group.isOwner && !same(m, group.owner) && (
              <button
                type="button"
                className="btn btn-small"
                disabled={working}
                onClick={() => removeMember(group, m)}
                aria-label={`Remove ${nameOf(m)}`}
              >
                Remove
              </button>
            )}
          </li>
        ))}
      </ul>
      {group.isOwner && addable.length > 0 && (
        <form
          className="member-add"
          onSubmit={async (e) => {
            e.preventDefault();
            if (choice && (await addMember(group, choice))) setChoice("");
          }}
        >
          <label className="visually-hidden" htmlFor="add-member">
            Add a friend
          </label>
          <select id="add-member" className="input" value={choice} onChange={(e) => setChoice(e.target.value)}>
            <option value="">Add a friend</option>
            {addable.map((f) => (
              <option key={f.address} value={f.address}>
                {f.name}
              </option>
            ))}
          </select>
          <button type="submit" className="btn btn-small" disabled={!choice || working}>
            Add
          </button>
        </form>
      )}
      <p className="members-note">
        {group.isOwner
          ? "A new member reads messages from now on. Removing someone starts a new room key they never receive."
          : "Only the owner can add or remove people."}
      </p>
      <div className="dialog-actions">
        <button type="button" className="btn" onClick={onClose}>
          Done
        </button>
      </div>
    </div>
    </div>
  );
};

const GroupConversation = ({ id }) => {
  const end = useRef(null);
  const [showMembers, setShowMembers] = useState(false);
  const closeMembers = useCallback(() => setShowMembers(false), []);
  const {
    account,
    groups,
    groupMsg,
    pendingMsg,
    loadGroups,
    readGroupMessages,
    clearGroupThread,
    sendGroupMessage,
    retryMessage,
    dismissMessage,
    nameOf,
    unlocked,
    markRead,
  } = useContext(ChatAppContext);
  const group = groups.find((g) => g.id === id);
  const key = group ? `${group.id}:${group.version}` : "";
  const marked = useRef(0);

  useEffect(() => {
    marked.current = 0;
  }, [id]);

  const newestId = groupMsg.length ? groupMsg[groupMsg.length - 1].id : 0;
  useEffect(() => {
    if (!unlocked || !group || newestId <= marked.current) return;
    marked.current = newestId;
    markRead({ group: id }, newestId);
  }, [newestId, unlocked, group, id, markRead]);

  useEffect(() => {
    clearGroupThread();
    if (!unlocked) return undefined;
    // Reload the groups first so a new key version is known before decrypting.
    const refresh = async () => {
      await loadGroups();
      await readGroupMessages(id);
    };
    refresh();
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") refresh();
    }, POLL_MS);
    return () => clearInterval(timer);
  }, [id, unlocked, loadGroups, readGroupMessages, clearGroupThread]);

  const mine = pendingMsg.filter((m) => m.to === `group:${id}`);
  useEffect(() => {
    end.current?.scrollIntoView({ block: "end" });
  }, [groupMsg.length, mine.length]);

  const title = group ? group.name : "Group";

  return (
    <section className="chat-main" aria-label={`Group ${title}`}>
      <div className="chat-head">
        <Link href="/" className="back" aria-label="Back to chats">
          <Icon name="back" size={20} />
        </Link>
        <Avatar name={title} address={`group-${id}`} size={36} />
        <div className="friend-text">
          <div className="friend-name">{title}</div>
          <div className="friend-address">{group ? `${group.members.length} members` : ""}</div>
        </div>
        {group && (
          <button
            type="button"
            className="btn btn-small head-action"
            aria-haspopup="dialog"
            onClick={() => setShowMembers(true)}
          >
            Members
          </button>
        )}
      </div>

      {!unlocked ? (
        <Unlock what="the people in this group" />
      ) : !group ? (
        <div className="messages">
          <div className="empty">
            <h2>Group not available</h2>
            <p>You are not in this group, or it does not exist.</p>
          </div>
        </div>
      ) : (
        <>
          {showMembers && <Members group={group} onClose={closeMembers} />}
          <TimerBar target={{ group: id }} canChange={group.isOwner} />
          <div className="messages" key={key}>
            {groupMsg.length === 0 && mine.length === 0 && (
              <p className="side-empty">
                No messages yet. Everyone in the group shares one room key; the server cannot read it.
              </p>
            )}
            <Bubbles
              messages={groupMsg}
              pending={mine}
              account={account}
              labelFor={nameOf}
              retryMessage={retryMessage}
              dismissMessage={dismissMessage}
            />
            <div ref={end} />
          </div>
          <Composer
            key={id}
            placeholder={`Message ${title}`}
            onSend={(msg) => sendGroupMessage({ msg, groupId: id })}
            onPicture={(picture) => sendGroupMessage({ picture, groupId: id })}
          />
        </>
      )}
    </section>
  );
};

const Chat = () => {
  const { account, userName, ready, friendLists, people, connectWallet, connecting, groups, unlocked, unlock, unlocking, loadGroups, unread, previewOf, refreshReads } =
    useContext(ChatAppContext);
  const [creating, setCreating] = useState(false);
  const push = usePush(account, unlocked);
  const incoming = people.filter((p) => p.relation === "incoming").length;
  const { query } = useRouter();
  const address = query.address || "";
  // The registered name wins over the one in the link, which anyone can write.
  const name = (address && people.find((p) => same(p.address, address))?.name) || query.name || "";
  const groupId = Number(query.group) || 0;

  // Being added to a group, or removed from one, shows up without a reload.
  useEffect(() => {
    if (!unlocked) return undefined;
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") loadGroups();
    }, POLL_MS * 2);
    return () => clearInterval(timer);
  }, [unlocked, loadGroups]);

  // Unread counts need no unlock: the server counts ids and never reads a message.
  useEffect(() => {
    if (!account) return undefined;
    refreshReads();
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") refreshReads();
    }, POLL_MS * 2);
    return () => clearInterval(timer);
  }, [account, refreshReads]);

  if (!ready) {
    return (
      <div className="page">
        <div className="panel">
          <Skeleton />
        </div>
      </div>
    );
  }

  if (!account) {
    return (
      <div className="page">
        <EmptyState
          icon="wallet"
          title="Chat that pays you back"
          text={`Connect your wallet to message friends on the ${NETWORK.chainName} network. Messages are end-to-end encrypted.`}
        >
          <button
            type="button"
            className="btn btn-primary"
            onClick={connectWallet}
            disabled={connecting}
          >
            {connecting && <Spinner />}
            {connecting ? "Check MetaMask" : "Connect wallet"}
          </button>
          <Link href="/demo" className="btn">
            Try a sample chat
          </Link>
        </EmptyState>
      </div>
    );
  }

  if (!userName) {
    return (
      <div className="page">
        <EmptyState
          icon="people"
          title="One step left"
          text="Create an account to pick the name your friends will see. Use the Create account button at the top right."
        />
      </div>
    );
  }

  const open = Boolean(address || groupId);

  // Friends and groups in one list, the newest conversation first.
  const chats = [
    ...friendLists.map((f) => ({
      key: f.address,
      name: f.name,
      avatar: f.address,
      current: address.toLowerCase() === f.address.toLowerCase(),
      href: { pathname: "/", query: { name: f.name, address: f.address } },
      unread: unread.direct[f.address.toLowerCase()],
      empty: shortAddress(f.address),
      ...previewOf({ address: f.address }),
    })),
    ...groups.map((g) => ({
      key: `group-${g.id}`,
      name: g.name,
      avatar: `group-${g.id}`,
      current: groupId === g.id,
      href: { pathname: "/", query: { group: g.id } },
      unread: unread.groups[g.id],
      empty: `${g.members.length} members`,
      ...previewOf({ group: g }),
    })),
  ].sort((a, b) => b.time - a.time || a.name.localeCompare(b.name));

  return (
    <div className="page">
      <div className={`panel chat ${open ? "has-chat" : ""}`}>
        <aside className="chat-side" aria-label="Chats">
          <div className="side-head">
            <h1 className="side-title">Chats</h1>
            {(push.state === "on" || (push.state === "off" && !push.banner)) && (
              <button
                type="button"
                className="btn btn-small push-toggle"
                onClick={push.toggle}
                disabled={push.busy}
                aria-pressed={push.state === "on"}
                aria-label="Notifications"
                title={push.state === "on" ? "Notifications are on" : "Notifications are off"}
              >
                <Icon name={push.state === "on" ? "bell" : "bellOff"} size={18} />
              </button>
            )}
            {unlocked && friendLists.length > 0 && (
              <button type="button" className="btn btn-small new-group" onClick={() => setCreating(true)}>
                <Icon name="people" size={18} />
                New group
              </button>
            )}
          </div>
          {!unlocked && friendLists.length > 0 && (
            <div className="unlock-banner">
              <Icon name="lock" size={18} />
              <p>Unlock to see previews and groups.</p>
              <button type="button" className="btn btn-small" onClick={unlock} disabled={unlocking}>
                {unlocking && <Spinner />}
                {unlocking ? "Check MetaMask" : "Unlock"}
              </button>
            </div>
          )}
          {push.banner && (
            <div className="unlock-banner">
              <Icon name="bell" size={18} />
              <p>Get message alerts.</p>
              <button type="button" className="btn btn-small" onClick={push.toggle} disabled={push.busy}>
                {push.busy && <Spinner />}
                Turn on
              </button>
              <button type="button" className="btn btn-small push-close" onClick={push.close} aria-label="Hide this">
                <Icon name="close" size={16} />
              </button>
            </div>
          )}
          {push.failed && (
            <p className="members-note" role="alert">
              {push.failed}
            </p>
          )}
          {incoming > 0 && (
            <Link href="/alluser" className="request-banner">
              {incoming} friend {incoming === 1 ? "request is" : "requests are"} waiting
            </Link>
          )}
          {chats.length === 0 ? (
            <div className="empty">
              <span className="empty-icon">
                <Icon name="chat" size={28} />
              </span>
              <h2>No chats yet</h2>
              <p>A friendship starts with a request and needs the other person to accept.</p>
              <Link href="/alluser" className="btn btn-primary">
                Find people
              </Link>
            </div>
          ) : (
            <ul className="friend-list">
              {chats.map((c) => (
                <li key={c.key}>
                  <Link className="friend" aria-current={c.current} href={c.href}>
                    <Avatar name={c.name} address={c.avatar} />
                    <span className="friend-text">
                      <span className="friend-name">{c.name}</span>
                      <span className={c.text ? "friend-preview" : "friend-address"}>{c.text || c.empty}</span>
                    </span>
                    <span className="friend-end">
                      <span className="friend-time">{formatListTime(c.time)}</span>
                      <Unread count={c.unread} />
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </aside>

        {groupId ? (
          <GroupConversation key={`g${groupId}`} id={groupId} />
        ) : address ? (
          <Conversation key={address} name={name} address={address} />
        ) : (
          <div className="chat-main">
            <div className="empty">
              <h2>Pick a chat</h2>
              <p>Choose a friend or a group on the left to open the conversation.</p>
            </div>
          </div>
        )}
      </div>
      {creating && <GroupDialog onClose={() => setCreating(false)} />}
    </div>
  );
};

export default Chat;
