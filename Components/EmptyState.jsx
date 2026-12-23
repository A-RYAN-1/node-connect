import React from "react";
import Icon from "./Icon";

const EmptyState = ({ icon, title, text, children }) => (
  <div className="panel empty">
    {icon && (
      <span className="empty-icon">
        <Icon name={icon} size={28} />
      </span>
    )}
    <h2>{title}</h2>
    <p>{text}</p>
    {children}
  </div>
);

export default EmptyState;
