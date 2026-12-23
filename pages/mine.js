import React, { useContext, useEffect, useState } from "react";

import { ChatAppContext } from "../Context/ChatAppContext";
import { EmptyState, MiningDays, Skeleton, Spinner } from "../Components/index";
import { loadClaims, loadEpochState, loadHistory, solveWork, sendClaim } from "../Utils/mining";

const tokens = (wei) => String(Number(wei / 10n ** 18n));

const Mine = () => {
  const { account, ready, unlocked, unlocking, unlock, userName, tokenBalance, refreshAccount } = useContext(ChatAppContext);
  const [claims, setClaims] = useState(null);
  const [state, setState] = useState(null);
  const [history, setHistory] = useState(null);
  const [historyError, setHistoryError] = useState("");
  const [step, setStep] = useState("");
  const [attempts, setAttempts] = useState(0);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    if (!unlocked || !account) return;
    let cancelled = false;
    (async () => {
      try {
        const found = await loadClaims();
        const epochState = await loadEpochState(found.epoch, account);
        if (!cancelled) {
          setClaims(found);
          setState(epochState);
        }
      } catch (err) {
        if (!cancelled) setError(err.message);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [unlocked, account, message]);

  // Separate from the claim above, so a failure here never hides a claim that is ready.
  useEffect(() => {
    if (!unlocked || !account) return;
    let cancelled = false;
    loadHistory(account)
      .then((found) => {
        if (cancelled) return;
        setHistory(found);
        setHistoryError("");
      })
      .catch((err) => {
        if (!cancelled) setHistoryError(err.message);
      });
    return () => {
      cancelled = true;
    };
  }, [unlocked, account, message]);

  const best =
    claims && claims.entries.length > 0
      ? claims.entries.reduce((a, b) => (b.messageCount > a.messageCount ? b : a))
      : null;

  const run = async () => {
    setError("");
    setMessage("");
    try {
      setStep("work");
      setAttempts(0);
      const nonce = await solveWork(claims.root, account, state.target, setAttempts);
      setStep("claim");
      await sendClaim(claims.epoch, best, nonce);
      setMessage(`Claimed ${tokens(state.reward)} TOK.`);
      // The claim is done whatever happens here; a failed refresh only leaves the old balance.
      refreshAccount().catch(() => {});
    } catch (err) {
      setError(err?.shortMessage || err?.message || "The claim failed");
    } finally {
      setStep("");
    }
  };

  if (!ready) return <div className="page" />;

  let body = null;
  if (!account) {
    body = (
      <EmptyState
        icon="wallet"
        title="Connect your wallet"
        text="Mining pays tokens for conversations, so the site needs to know who you are."
      />
    );
  } else if (!unlocked) {
    body = (
      <EmptyState
        icon="lock"
        title="Sign in to see your claims"
        text="One signature proves the address is yours. Nothing is sent to the chain."
      >
        <button type="button" className="btn btn-primary" onClick={unlock} disabled={unlocking}>
          {unlocking && <Spinner />}Sign in
        </button>
      </EmptyState>
    );
  } else if (!claims || !state) {
    if (!error) {
      body = <Skeleton rows={2} />;
    }
  } else {
    const latestDay = history?.days.find((d) => d.epoch === claims.epoch);
    let status;
    if (state.claimed) status = "You already claimed this day.";
    else if (latestDay?.status === "flagged") status = "The spam check left yesterday out. The reason is in the list below.";
    else if (!best) status = "No claim yet. Send at least 5 messages to a friend who writes back during one day and it appears the next day.";
    else if (!claims.anchored) status = "Your activity counts, but the day has not been posted to the chain yet. That happens once a day, shortly after midnight UTC.";
    else if (state.full) status = "All claims for this day are taken.";
    else status = `Ready: ${best.messageCount} messages counted with a friend.`;
    const canClaim = best && claims.anchored && !state.claimed && !state.full;
    let label = "Mine and claim";
    if (step === "work") label = `Mining, ${attempts.toLocaleString()} tries`;
    if (step === "claim") label = "Confirm in your wallet";
    body = (
      <div className="panel mine-panel">
        <dl className="mine-facts">
          <div className="mine-balance">
            <dt>Your balance</dt>
            <dd>{tokenBalance} TOK</dd>
          </div>
          <div>
            <dt>Yesterday&apos;s reward</dt>
            <dd>{tokens(state.reward)} TOK</dd>
          </div>
          <div>
            <dt>Claimed by</dt>
            <dd>{String(state.claims)} {state.claims === 1n ? "person" : "people"}</dd>
          </div>
        </dl>
        <p role="status">{status}</p>
        {canClaim && (
          <button type="button" className="btn btn-primary" disabled={Boolean(step)} onClick={run}>
            {step && <Spinner />}
            {label}
          </button>
        )}
        {message && (
          <p className="mine-done" role="status">
            {message}
          </p>
        )}
      </div>
    );
  }

  return (
    <div className="page">
      <div className="page-head">
        <h1>Mine</h1>
        <p>
          {userName ? `${userName}, each` : "Each"} day you earn tokens for real conversations: at least 5 messages to a
          friend who wrote back. Your browser solves a small puzzle, then you confirm one transaction.
        </p>
      </div>
      {body}
      {error && (
        <p className="mine-error" role="alert">
          {error}
        </p>
      )}
      {account && unlocked && !historyError && <MiningDays history={history} latest={claims?.epoch} />}
      {historyError && (
        <p className="mine-error" role="alert">
          Your days could not be loaded: {historyError}
        </p>
      )}
    </div>
  );
};

export default Mine;
