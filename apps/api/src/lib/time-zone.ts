/** Official IANA time zone list, from the JavaScript runtime (no extra dependency). */
const SUPPORTED_TIME_ZONES = new Set(Intl.supportedValuesOf('timeZone'));

export function isValidTimeZone(value: string): boolean {
  return SUPPORTED_TIME_ZONES.has(value) || value === 'UTC';
}

/** UTC offset in minutes at a given instant (daylight saving time included). */
export function utcOffsetMinutes(timeZone: string, at: Date): number {
  const label = new Intl.DateTimeFormat('en-US', { timeZone, timeZoneName: 'longOffset' })
    .formatToParts(at)
    .find((part) => part.type === 'timeZoneName')?.value;
  const match = /GMT([+-])(\d{2}):(\d{2})/.exec(label ?? '');
  if (!match) return 0; // "GMT" alone means UTC+0
  const minutes = Number(match[2]) * 60 + Number(match[3]);
  return match[1] === '-' ? -minutes : minutes;
}

/** Hour of the day (0-23) in the given time zone, regardless of the server's own time zone. */
export function localHour(timeZone: string, at: Date): number {
  const hour = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hour: '2-digit',
    hourCycle: 'h23',
  }).format(at);
  return Number(hour) % 24;
}
