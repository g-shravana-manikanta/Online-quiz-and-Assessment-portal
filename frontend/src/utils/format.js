export const formatDateTime = (value) => {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
};

export const formatDuration = (minutes) => {
  if (minutes === null || minutes === undefined) return "—";
  const num = Number(minutes);
  if (num < 1) {
    return `${Math.round(num * 60)} sec`;
  }
  return num === 1 ? "1 min" : `${num} min`;
};

export const formatCountdown = (msRemaining) => {
  const totalSec = Math.max(0, Math.ceil(msRemaining / 1000));
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  const pad = (n) => String(n).padStart(2, "0");
  return hrs > 0 ? `${pad(hrs)}:${pad(mins)}:${pad(secs)}` : `${pad(mins)}:${pad(secs)}`;
};

export const formatAttemptsLimit = (maxAttempts) => {
  if (maxAttempts === null || maxAttempts === undefined) return "Unlimited";
  return maxAttempts === 1 ? "1 attempt" : `${maxAttempts} attempts`;
};
