import React from "react";

const COLOR_MAP = {
  // roles
  admin: "badge-indigo",
  instructor: "badge-amber",
  student: "badge-slate",
  // difficulties
  easy: "badge-green",
  medium: "badge-amber",
  hard: "badge-red",
  // quiz statuses
  published: "badge-green",
  draft: "badge-slate",
  unpublished: "badge-amber",
  // attempt statuses
  in_progress: "badge-indigo",
  submitted: "badge-green",
  timed_out: "badge-red",
  // pass/fail
  pass: "badge-green",
  fail: "badge-red",
  active: "badge-green",
  inactive: "badge-red",
};

const LABEL_MAP = {
  in_progress: "In Progress",
  timed_out: "Timed Out",
};

const Badge = ({ value, label }) => {
  const key = String(value || "").toLowerCase();
  const className = COLOR_MAP[key] || "badge-slate";
  const text = label || LABEL_MAP[key] || value || "-";
  return <span className={`badge ${className}`}>{text}</span>;
};

export default Badge;
