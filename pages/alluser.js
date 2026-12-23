import React, { useContext, useState } from "react";

import { ChatAppContext } from "../Context/ChatAppContext";
import { shortAddress } from "../Utils/apiFeature";
import { Avatar, EmptyState, Spinner } from "../Components/index";

const actionsFor = (person, { busy, requestFriend, acceptFriend, declineFriend }) => {
  const working = busy === `friend:${person.address}`;
  const spinner = working && <Spinner />;
  if (person.relation === "incoming") {
    return (
      <span className="actions">
        <button
          type="button"
          className="btn btn-small btn-primary"
          disabled={Boolean(busy)}
          onClick={() => acceptFriend(person.address, person.name)}
        >
          {spinner}Accept
        </button>
        <button
          type="button"
          className="btn btn-small"
          disabled={Boolean(busy)}
          onClick={() => declineFriend(person.address)}
        >
          Decline
        </button>
      </span>
    );
  }
  if (person.relation === "outgoing") {
    return <span className="chip">Requested</span>;
  }
  return (
    <button
      type="button"
      className="btn btn-small"
      disabled={Boolean(busy)}
      onClick={() => requestFriend(person.address)}
    >
      {spinner}
      {working ? "Adding" : "Add"}
    </button>
  );
};

const AllUser = () => {
  const chat = useContext(ChatAppContext);
  const { account, userName, ready, people } = chat;
  const [query, setQuery] = useState("");

  if (!ready) return <div className="page" />;

  const others = people.filter((p) => p.relation !== "friend");
  // Requests that wait for you come first.
  const rank = { incoming: 0, none: 1, outgoing: 2 };
  others.sort((a, b) => rank[a.relation] - rank[b.relation]);
  const wanted = query.trim().toLowerCase();
  const shown = others.filter((p) => `${p.name} ${p.address}`.toLowerCase().includes(wanted));

  return (
    <div className="page">
      <div className="page-head">
        <h1>Find people</h1>
        <p>
          Everyone registered on the contract who is not your friend yet. You
          can message someone once they accept your request.
        </p>
      </div>

      {!account || !userName ? (
        <EmptyState
          icon="wallet"
          title="Sign in first"
          text="Connect your wallet and create an account to add friends."
        />
      ) : others.length === 0 ? (
        <EmptyState
          icon="people"
          title="No one left to add"
          text="Everyone who has joined is already your friend. Ask someone to create an account."
        />
      ) : (
        <div className="panel people">
          <div className="people-search">
            <label className="visually-hidden" htmlFor="find">
              Search by name or address
            </label>
            <input
              id="find"
              type="search"
              className="input"
              value={query}
              placeholder="Search by name or address"
              autoComplete="off"
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
          {shown.length === 0 && <p className="side-empty">No one matches that search.</p>}
        <ul className="people-list">
          {shown.map((u) => (
            <li key={u.address} className="person">
              <Avatar name={u.name} address={u.address} />
              <div className="friend-text">
                <div className="friend-name">{u.name}</div>
                <div className="friend-address" title={u.address}>
                  {shortAddress(u.address)}
                  {u.relation === "incoming" && " wants to be your friend"}
                </div>
              </div>
              {actionsFor(u, chat)}
            </li>
          ))}
        </ul>
        </div>
      )}
    </div>
  );
};

export default AllUser;
