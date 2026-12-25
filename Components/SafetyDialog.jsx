import React, { useContext, useEffect, useRef } from "react";

import { ChatAppContext } from "../Context/ChatAppContext";
import { shortAddress } from "../Utils/apiFeature";

const SafetyDialog = ({ address, onClose }) => {
  const { nameOf, trustIn, safetyNumberWith, setVerifiedFriend } = useContext(ChatAppContext);
  const name = nameOf(address);
  const trust = trustIn(address);
  const close = useRef(null);

  useEffect(() => {
    close.current?.focus();
    const onKey = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const mark = (on) => {
    setVerifiedFriend(address, on);
    onClose();
  };

  return (
    <div className="scrim">
      <div className="panel dialog" role="dialog" aria-modal="true" aria-labelledby="safety-title">
        <h2 id="safety-title">Safety number with {name}</h2>
        <p>
          {trust === "changed" && "The key is not the one you verified. "}
          Compare it with {name} in person or on a call, not in this chat. The same number on both screens
          means nobody is between you.
        </p>
        <p className="safety-number">
          {safetyNumberWith(address).split(" ").map((group, i) => (
            <React.Fragment key={i}>
              <span>{group}</span>{" "}
            </React.Fragment>
          ))}
        </p>
        <p className="members-note">
          {name} is {shortAddress(address)}. The mark is kept in this browser only.
        </p>
        <div className="dialog-actions">
          {trust !== "none" && (
            <button type="button" className="btn" onClick={() => mark(false)}>
              Remove mark
            </button>
          )}
          <button type="button" className="btn" ref={close} onClick={onClose}>
            Close
          </button>
          {trust !== "verified" && (
            <button type="button" className="btn btn-primary" onClick={() => mark(true)}>
              Numbers match
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

export default SafetyDialog;
