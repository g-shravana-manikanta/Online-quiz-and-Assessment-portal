// Shared input validation helpers

const VALID_ROLES = ["admin", "instructor", "student"];
const VALID_DIFFICULTIES = ["easy", "medium", "hard"];
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const isNonEmptyString = (value, minLength = 1) => {
  return typeof value === "string" && value.trim().length >= minLength;
};

const isValidEmail = (value) => {
  return typeof value === "string" && EMAIL_PATTERN.test(value.trim());
};

const parsePositiveInt = (value, fallback = null) => {
  if (value === undefined || value === null || value === "") {
    return fallback;
  }
  const numberValue = Number(value);
  if (!Number.isInteger(numberValue) || numberValue < 1) {
    return null;
  }
  return numberValue;
};

const parseNumberInRange = (value, min, max) => {
  const numberValue = Number(value);
  if (!Number.isFinite(numberValue) || numberValue < min || numberValue > max) {
    return null;
  }
  return numberValue;
};

const cleanOptions = (rawOptions) => {
  if (!Array.isArray(rawOptions) || rawOptions.length < 2 || rawOptions.length > 6) {
    return { valid: false, message: "options must be an array of 2 to 6 choices." };
  }

  const options = [];
  const seen = new Set();

  for (const item of rawOptions) {
    if (typeof item !== "string" || item.trim() === "") {
      return { valid: false, message: "Each option must be a non-empty string." };
    }
    const trimmed = item.trim();
    if (seen.has(trimmed.toLowerCase())) {
      return { valid: false, message: "Options must be unique." };
    }
    seen.add(trimmed.toLowerCase());
    options.push(trimmed);
  }

  return { valid: true, value: options };
};

const cleanTags = (rawTags) => {
  if (rawTags === undefined || rawTags === null) {
    return { valid: true, value: [] };
  }

  let list = [];
  if (Array.isArray(rawTags)) {
    list = rawTags;
  } else if (typeof rawTags === "string") {
    list = rawTags
      .split(/[|,]/)
      .map((item) => item.trim())
      .filter(Boolean);
  } else {
    return { valid: false, message: "tags must be an array or comma/pipe separated string." };
  }

  const tags = [];
  const seen = new Set();
  for (const item of list) {
    if (typeof item !== "string") {
      return { valid: false, message: "Each tag must be a string." };
    }
    const normalized = item.trim().toLowerCase();
    if (normalized && !seen.has(normalized)) {
      seen.add(normalized);
      tags.push(normalized);
    }
  }

  return { valid: true, value: tags };
};

const safeJsonParse = (text, fallback) => {
  try {
    return JSON.parse(text);
  } catch (error) {
    return fallback;
  }
};

module.exports = {
  VALID_ROLES,
  VALID_DIFFICULTIES,
  isNonEmptyString,
  isValidEmail,
  parsePositiveInt,
  parseNumberInRange,
  cleanOptions,
  cleanTags,
  safeJsonParse,
};
