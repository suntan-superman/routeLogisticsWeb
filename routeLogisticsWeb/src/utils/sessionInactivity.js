export const INACTIVITY_TIMEOUT_MS = 3 * 60 * 60 * 1000;
export const INACTIVITY_WARNING_MS = 30 * 60 * 1000;
export const INACTIVITY_REMINDER_MS = 5 * 60 * 1000;

// The first reminder is 30 minutes before expiry; later reminders are five minutes apart.
export function inactivityState(lastActivity, now) {
  const elapsed = Math.max(0, now - lastActivity);
  const remaining = Math.max(0, INACTIVITY_TIMEOUT_MS - elapsed);
  return {
    expired: elapsed >= INACTIVITY_TIMEOUT_MS,
    reminder: elapsed < INACTIVITY_TIMEOUT_MS - INACTIVITY_WARNING_MS
      ? -1
      : Math.floor((elapsed - (INACTIVITY_TIMEOUT_MS - INACTIVITY_WARNING_MS)) / INACTIVITY_REMINDER_MS),
    minutesLeft: Math.ceil(remaining / 60000),
  };
}
