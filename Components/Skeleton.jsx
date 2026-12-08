import React from "react";

// Grey rows in the shape of the chat list while the account loads, instead of a blank page.
const Skeleton = ({ rows = 5 }) => (
  <div className="skeleton" role="status" aria-label="Loading">
    {Array.from({ length: rows }, (_, i) => (
      <div className="skeleton-row" key={i}>
        <span className="skeleton-dot" />
        <span className="skeleton-lines">
          <span className="skeleton-line" />
          <span className="skeleton-line skeleton-line-short" />
        </span>
      </div>
    ))}
  </div>
);

export default Skeleton;
