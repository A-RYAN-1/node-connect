import React from "react";

import EmptyState from "./EmptyState";
import Skeleton from "./Skeleton";

const count = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;

const dayName = (iso) =>
  new Date(iso).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });

// Chip, its tone and one plain sentence for a day. `latest` is the only day still open for a claim.
const describe = (day, latest, minMessages) => {
  const sent = `${count(day.messages, "message")} to one friend`;
  if (day.status === "flagged") {
    const { peakPerMinute, answeredPercent, friends, accountAgeDays } = day.reason;
    return {
      chip: "Skipped",
      tone: "bad",
      text:
        `The spam check left this day out. It counted up to ${count(peakPerMinute, "message")} in one minute, ` +
        `${count(friends, "friend")} written to, ${answeredPercent}% of messages to people who wrote back, and ` +
        `${accountAgeDays >= 30 ? "30 days or more" : count(accountAgeDays, "day")} since your first message. ` +
        "Fast bursts count against you; more friends, replies and time count for you. Your messages were still delivered.",
    };
  }
  if (day.status === "unanswered") return { chip: "No reply", text: `${sent}, but they did not write back that day.` };
  if (day.status === "short") return { chip: "Too few", text: `${sent}. A day needs ${minMessages}.` };
  if (day.claimed) return { chip: "Claimed", tone: "good", text: sent };
  if (!day.anchored) return { chip: "Not posted", text: `${sent}. The day has not been posted to the chain.` };
  if (day.epoch === latest) return { chip: "Ready", tone: "good", text: `${sent}. Claim it above before midnight UTC.` };
  return { chip: "Missed", text: `${sent}. A day can only be claimed on the day after it.` };
};

const MiningDays = ({ history, latest }) => (
  <section className="mine-days" aria-labelledby="mine-days-title">
    <h2 id="mine-days-title">Your days</h2>
    {!history && <Skeleton rows={3} />}
    {history && history.days.length === 0 && (
      <EmptyState
        icon="chat"
        title="No days yet"
        text={`Days on which you message a friend show up here once they end, for ${history.lookbackDays} days.`}
      />
    )}
    {history && history.days.length > 0 && (
      <>
        <ul className="panel day-list">
          {history.days.map((day) => {
            const { chip, tone, text } = describe(day, latest, history.minMessages);
            return (
              <li className="day-row" key={day.epoch}>
                <div className="day-text">
                  <h3>{dayName(day.startsAt)}</h3>
                  <p>{text}</p>
                </div>
                <div className="day-end">
                  <span className={`tag ${tone ? `tag-${tone}` : "tag-plain"}`}>{chip}</span>
                  {day.claimed && <span className="day-reward">+{String(day.reward / 10n ** 18n)} TOK</span>}
                </div>
              </li>
            );
          })}
        </ul>
        <p className="mine-note">
          The last {history.lookbackDays} finished days, by UTC date. Days without a message from you are left out.
        </p>
      </>
    )}
  </section>
);

export default MiningDays;
