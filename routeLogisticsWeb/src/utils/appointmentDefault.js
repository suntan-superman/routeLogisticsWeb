const days = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const minutes = value => /^\d{2}:\d{2}$/.test(value || '') ? Number(value.slice(0, 2)) * 60 + Number(value.slice(3)) : null;
const clock = value => `${String(Math.floor(value / 60)).padStart(2, '0')}:${String(value % 60).padStart(2, '0')}`;
const nextDay = date => { const d = new Date(`${date}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + 1); return d.toISOString().slice(0, 10); };

export function appointmentDefault(company, now = new Date(), durationHours = 1) {
  let parts;
  try { parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: company?.timeZone || 'America/Los_Angeles', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(now)).map(part => [part.type, part.value])); }
  catch { parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(now)).map(part => [part.type, part.value])); }
  let date = `${parts.year}-${parts.month}-${parts.day}`;
  const firstHour = Number(parts.hour) + 1;
  const hours = company?.businessHours;
  for (let offset = 0; offset < 31; offset++) {
    const weekday = days[new Date(`${date}T12:00:00Z`).getUTCDay()];
    const rule = hours?.[weekday];
    if (!hours?.closedDates?.includes(date) && rule?.closed !== true) {
      const open = minutes(rule?.open), close = minutes(rule?.close);
      const start = offset === 0 ? firstHour * 60 : open ?? 9 * 60;
      const candidate = Math.max(start, open ?? (offset === 0 ? 0 : 9 * 60));
      if (candidate < 24 * 60 && (close === null || candidate + Math.ceil(durationHours * 60) <= close)) return { date, time: clock(candidate) };
    }
    date = nextDay(date);
  }
  // An all-closed configuration has no eligible slot. Keep the suggestion in
  // the future and let authoritative scheduling explain the closure.
  return { date: nextDay(`${parts.year}-${parts.month}-${parts.day}`), time: '09:00' };
}
