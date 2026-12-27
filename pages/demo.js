import React, { useSyncExternalStore } from "react";
import Link from "next/link";
import { useRouter } from "next/router";

import { formatListTime } from "../Utils/apiFeature";
import { Avatar, Bubbles, Icon, Skeleton } from "../Components/index";

// A read-only chat on made-up data, for a visitor without a wallet. It calls no
// API and no contract; the addresses only pick avatar colours.
const YOU = "0x1000000000000000000000000000000000000001";
const ASHA = "0x2000000000000000000000000000000000000002";
const RAVI = "0x3000000000000000000000000000000000000003";
const NAMES = { [ASHA]: "Asha", [RAVI]: "Ravi" };

// Messages as [sender, minutes ago, text].
const CHATS = [
  {
    id: "asha",
    name: "Asha",
    avatar: ASHA,
    note: "End-to-end encrypted",
    messages: [
      [ASHA, 1500, "Did you get the key check working?"],
      [YOU, 1495, "Yes. Compare the 60 digits with me when we meet."],
      [ASHA, 9, "Matched on my side. Marking you as verified."],
      [YOU, 7, "Good. The server only ever sees scrambled text."],
    ],
  },
  {
    id: "trip",
    name: "Weekend trip",
    avatar: "group-sample",
    note: "3 members",
    group: true,
    messages: [
      [ASHA, 190, "Plan: Saturday, 9 am at the station."],
      [RAVI, 185, "Count me in."],
      [YOU, 180, "I will book the tickets."],
    ],
  },
  {
    id: "ravi",
    name: "Ravi",
    avatar: RAVI,
    note: "Messages disappear after 1 day",
    messages: [
      [RAVI, 320, "Trying the disappearing timer."],
      [YOU, 310, "Set to 1 day. This chat cleans itself."],
    ],
  },
];

// The visit time, to the minute so it holds still between renders.
const minuteNow = () => Math.floor(Date.now() / 60000) * 60;
const never = () => () => {};

const Demo = () => {
  const { query } = useRouter();
  // Times are relative to the visit, so they are read after mount, not at build time.
  const now = useSyncExternalStore(never, minuteNow, () => 0);

  if (!now) {
    return (
      <div className="page">
        <div className="panel">
          <Skeleton />
        </div>
      </div>
    );
  }

  const chats = CHATS.map((c) => ({
    ...c,
    messages: c.messages.map(([sender, ago, text], id) => ({
      id: id + 1,
      sender,
      text,
      timestamp: now - ago * 60,
      readable: true,
    })),
  }));
  const chat = chats.find((c) => c.id === query.c);

  return (
    <div className="page">
      <div className={`panel chat ${chat ? "has-chat" : ""}`}>
        <aside className="chat-side" aria-label="Chats">
          <div className="side-head">
            <h1 className="side-title">Sample chats</h1>
          </div>
          <div className="unlock-banner">
            <Icon name="lock" size={18} />
            <p>
              Made-up data. Nothing is sent or signed.{" "}
              <Link href="/" className="link">
                Use your wallet
              </Link>
            </p>
          </div>
          <ul className="friend-list">
            {chats.map((c) => {
              const last = c.messages[c.messages.length - 1];
              return (
                <li key={c.id}>
                  <Link className="friend" aria-current={c === chat} href={{ pathname: "/demo", query: { c: c.id } }}>
                    <Avatar name={c.name} address={c.avatar} />
                    <span className="friend-text">
                      <span className="friend-name">{c.name}</span>
                      <span className="friend-preview">{last.text}</span>
                    </span>
                    <span className="friend-end">
                      <span className="friend-time">{formatListTime(last.timestamp)}</span>
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </aside>

        {chat ? (
          <section className="chat-main" aria-label={`Sample chat ${chat.name}`}>
            <div className="chat-head">
              <Link href="/demo" className="back" aria-label="Back to sample chats">
                <Icon name="back" size={20} />
              </Link>
              <Avatar name={chat.name} address={chat.avatar} size={36} />
              <div className="friend-text">
                <div className="friend-name">{chat.name}</div>
                <div className="friend-address">Sample: {chat.note}</div>
              </div>
            </div>
            <div className="messages">
              <Bubbles messages={chat.messages} account={YOU} labelFor={chat.group ? (a) => NAMES[a] : undefined} />
            </div>
            <div className="composer">
              <label className="visually-hidden" htmlFor="message">
                Message
              </label>
              <input id="message" className="input" disabled placeholder="Sample chat: read only" />
              <Link href="/" className="btn btn-primary">
                Chat for real
              </Link>
            </div>
          </section>
        ) : (
          <div className="chat-main">
            <div className="empty">
              <h2>Pick a sample chat</h2>
              <p>This is what a conversation looks like before you connect a wallet.</p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default Demo;
