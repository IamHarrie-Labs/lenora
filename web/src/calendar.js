// A calendar file for a loan's deadline. It is made in the browser, so the
// reminder works even when Lenora is closed and nobody else learns about it.
const stamp = (ms) => new Date(ms).toISOString().replace(/[-:]|\.\d{3}/g, '')
const escape = (text) => text.replace(/[\\;,]/g, '\\$&').replaceAll('\n', '\\n')

const HOUR = 3_600_000
/** Remind people a day ahead, or halfway there when the loan is shorter than two days. */
export const remindBefore = (left) => Math.min(24 * HOUR, Math.floor(left / 2))

export function deadlineFile({ id, ends, amount, now = Date.now(), link }) {
  const minutes = Math.max(1, Math.floor(remindBefore(ends - now) / 60_000))
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Lenora//Loan deadline//EN',
    'BEGIN:VEVENT',
    `UID:${id}@lenora`,
    `DTSTAMP:${stamp(now)}`,
    `DTSTART:${stamp(ends)}`,
    `DTEND:${stamp(ends)}`,
    `SUMMARY:${escape(`Lenora loan of ${amount} is due`)}`,
    `DESCRIPTION:${escape(`Repay ${amount} before this time and your shares unlock.\n${link}`)}`,
    `URL:${link}`,
    'BEGIN:VALARM',
    'ACTION:DISPLAY',
    `DESCRIPTION:${escape(`Repay your Lenora loan of ${amount}`)}`,
    `TRIGGER:-PT${minutes}M`,
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
    '',
  ].join('\r\n')
}

export const deadlineLink = (loan) =>
  `data:text/calendar;charset=utf-8,${encodeURIComponent(deadlineFile(loan))}`
