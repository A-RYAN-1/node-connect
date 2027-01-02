import React from "react";

import Picture from "./Picture";
import { formatClock, formatDayLabel } from "../Utils/apiFeature";

const same = (a, b) => a.toLowerCase() === b.toLowerCase();

// Decrypted messages followed by the ones still sending or failed. In a group
// each message from someone else shows who wrote it.
const Bubbles = ({ messages, pending = [], account, labelFor, retryMessage, dismissMessage, seenUpTo = 0 }) => {
  // "Seen" goes under the newest of my messages the other person has read.
  const seenId = Math.max(0, ...messages.filter((m) => same(m.sender, account) && m.id <= seenUpTo).map((m) => m.id));
  return (
    <>
      {messages.map((m, i) => {
        const label = formatDayLabel(m.timestamp);
        const newDay = i === 0 || label !== formatDayLabel(messages[i - 1].timestamp);
        return (
          <React.Fragment key={m.id}>
            {newDay && <div className="day-sep"><span>{label}</span></div>}
            <div className={`bubble ${same(m.sender, account) ? "mine" : ""} ${m.readable ? "" : "unreadable"}`}>
              {labelFor && !same(m.sender, account) && <div className="bubble-author">{labelFor(m.sender)}</div>}
              {m.image ? <Picture image={m.image} /> : m.text}
              <div className="bubble-meta">
                {formatClock(m.timestamp)}
                {m.id === seenId && " \u00b7 Seen"}
              </div>
            </div>
          </React.Fragment>
        );
      })}
      {pending.map((m) => (
        <div key={m.id} className={`bubble mine pending ${m.state}`}>
          {m.picture ? <Picture url={m.picture} /> : m.text}
          {m.state === "sending" ? (
            <div className="bubble-meta">Sending</div>
          ) : (
            <div className="bubble-meta">
              Not sent: {m.reason}{" "}
              <button type="button" className="link" onClick={() => retryMessage(m.id)}>
                Retry
              </button>{" "}
              <button type="button" className="link" onClick={() => dismissMessage(m.id)}>
                Discard
              </button>
            </div>
          )}
        </div>
      ))}
    </>
  );
};

export default Bubbles;
