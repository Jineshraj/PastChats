export type DateOrder = "DMY" | "MDY" | "YMD";
export type DateChoice = "auto" | DateOrder;
export type TranscriptNotes = { continued: number; systemDates: boolean };
export const dateWarning = "Some messages are out of order.";

export interface Message {
  sequence: number;
  line: number;
  type: "text" | "system" | "unknown";
  sender: string | null;
  text: string;
  originalTimestamp: string;
  // Wall-clock components encoded as UTC for timezone-independent sorting and display.
  timestamp: number | null;
  prefix: string;
  ending: string;
  startsDay: boolean;
}

export interface Preview {
  count: number;
  participants: string[];
  start: number | null;
  end: number | null;
  order: DateOrder;
  needsChoice: boolean;
  warnings: string[];
  unknown: number;
  system: number;
  samples: Pick<Message, "originalTimestamp" | "timestamp" | "text" | "sender">[];
}

// Keep the original header untouched. Strip directional controls only in the parsing copy.
const marks = /[\u200e\u200f\u061c\u202a-\u202e\u2066-\u2069]/g;
const android = /^(.{6,64}?)\s+[-–—][ \t]?/u;
const ios = /^\[([^\]]{6,64})\][ \t]?/u;
const dateTime = /^(\d{1,4})[./-](\d{1,2})[./-](\d{1,2}|\d{4})[,\u060c]?\s+(\d{1,2})[:.](\d{2})(?:[:.](\d{2}))?\s*([ap]\.?\s*m\.?)?$/i;
const resemblesHeader = /^\[?\s*\d{1,4}[./-]\d{1,2}[./-]\d{1,4}(?:[,\u060c]|\s|\])/;
const authorship = /^([^:\r\n]{1,256}):(?:[ \t]|$)/u;

function decimalDigits(value: string) {
  return value.replace(/[٠-٩۰-۹०-९൦-൯]/g, digit => {
    const n = digit.charCodeAt(0);
    return String(n - (n >= 0xd66 ? 0xd66 : n >= 0x966 ? 0x966 : n >= 0x6f0 ? 0x6f0 : 0x660));
  });
}

function parseTime(raw: string, order: DateOrder): number | null {
  const match = dateTime.exec(decimalDigits(raw.replace(marks, "").trim()));
  if (!match) return null;
  const [, a, b, c, h, m, s, period] = match;
  if (order === "YMD" ? a.length !== 4 || c.length > 2 : a.length > 2 || c.length < 2) return null;
  const year = order === "YMD" ? +a : +c + (c.length === 2 ? 2000 : 0);
  const month = order === "MDY" ? +a : +b;
  const day = order === "YMD" ? +c : order === "DMY" ? +a : +b;
  if (year < 1000 || +h > 23 || +m > 59 || +(s || 0) > 59 || (period && (+h < 1 || +h > 12))) return null;
  const hour = period ? +h % 12 + (/^p/i.test(period) ? 12 : 0) : +h;
  const time = Date.UTC(year, month - 1, day, hour, +m, +(s || 0));
  const d = new Date(time);
  return d.getUTCFullYear() === year && d.getUTCMonth() === month - 1 && d.getUTCDate() === day ? time : null;
}

function header(line: string) {
  const start = line.match(/^[\s\u200e\u200f\u061c\u202a-\u202e\u2066-\u2069]*/u)![0].length;
  const body = line.slice(start);
  if (!resemblesHeader.test(decimalDigits(body.slice(0, 64).replace(marks, "")))) return;
  const match = ios.exec(body) || android.exec(body);
  if (!match || !dateTime.test(decimalDigits(match[1].replace(marks, "").trim()))) return null;
  const offset = start + match[0].length;
  const author = authorship.exec(line.slice(offset));
  const sender = author?.[1].replace(marks, "").trim() || null;
  const prefix = line.slice(0, offset + (sender ? author![0].length : 0));
  return { sender, prefix, originalTimestamp: match[1], text: line.slice(prefix.length) };
}

// Accept CR, LF and CRLF, including a CRLF or UTF-8 character split across file slices.
async function readLines(file: Blob, consume: (text: string, ending: string) => void, progress: (n: number) => void) {
  const decoder = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });
  let tail = "";
  const step = 512 * 1024;
  for (let offset = 0; offset < file.size; offset += step) {
    const chunk = await file.slice(offset, offset + step).arrayBuffer();
    const last = offset + step >= file.size;
    const input = tail + decoder.decode(chunk, { stream: !last });
    if (input.includes("\0")) throw new TypeError("Binary or unsupported text encoding");
    let start = 0;
    const breaks = /\r\n|\r|\n/g;
    for (let m; (m = breaks.exec(input));) {
      if (!last && m[0] === "\r" && breaks.lastIndex === input.length) break;
      consume(input.slice(start, m.index), m[0]);
      start = breaks.lastIndex;
    }
    tail = input.slice(start);
    progress(Math.min(100, Math.floor((offset + step) * 100 / file.size)));
  }
  if (tail) consume(tail, "");
}

export async function parseWhatsApp(file: Blob, choice: DateChoice = "auto", progress = (_n: number) => {}, maxMessages = Infinity) {
  const messages: Message[] = [];
  let line = 0, continued = 0;
  const votes = { DMY: 0, MDY: 0, YMD: 0 };
  await readLines(file, (text, ending) => {
    line++;
    const h = header(text);
    const previous = messages.at(-1);
    if (h === undefined && previous) {
      previous.text += previous.ending + text;
      previous.ending = ending;
      continued++;
      return;
    }
    if (h) {
      for (const order of ["DMY", "MDY", "YMD"] as const) {
        if (parseTime(h.originalTimestamp, order) !== null) votes[order]++;
      }
    }
    if (messages.length >= maxMessages) throw new RangeError("Too many messages");
    messages.push({
      sequence: messages.length, line, ending, timestamp: null, startsDay: false,
      type: !h ? "unknown" : h.sender ? "text" : "system",
      ...h || { sender: null, prefix: "", originalTimestamp: "", text },
    });
  }, progress);

  const candidates = (Object.keys(votes) as DateOrder[]).sort((a,b) => votes[b] - votes[a]);
  const order = choice === "auto" ? candidates[0] : choice;
  const participants = new Set<string>();
  const issues: number[] = [];
  let start: number | null = null, end: number | null = null, previous: number | null = null;
  let system = 0, reversed = false, participantReversal = false;
  let previousParticipant: number | null = null;
  for (const entry of messages) {
    const time = parseTime(entry.originalTimestamp, order);
    if (time === null) {
      issues.push(entry.line);
      entry.type = "unknown";
      entry.text = entry.prefix + entry.text;
      entry.sender = null;
      entry.prefix = "";
      continue;
    }
    if (entry.sender) {
      participants.add(entry.sender);
      // A historical group notice can sit between two otherwise ordered messages.
      if (previousParticipant !== null && time < previousParticipant) participantReversal = true;
      previousParticipant = time;
    } else system++;
    entry.timestamp = time;
    entry.startsDay = previous === null || Math.floor(previous / 86400000) !== Math.floor(time / 86400000);
    if (previous !== null && time < previous) reversed = true;
    previous = time;
    start = start === null ? time : Math.min(start, time);
    end = end === null ? time : Math.max(end, time);
  }

  const warnings: string[] = [];
  const needsChoice = choice === "auto" && votes[order] > 0 && votes[order] === votes[candidates[1]];
  if (needsChoice) warnings.push("Dates are ambiguous. The range is provisional.");
  if (start === null) warnings.push("No valid timestamps for this format. Check the date order or choose a WhatsApp text export.");
  if (issues.length) warnings.push(issues.length + (issues.length === 1 ? " unrecognized entry kept verbatim from line " : " unrecognized entries kept verbatim from lines ") + issues.slice(0, 6).join(", ") + (issues.length > 6 ? "…" : "."));
  const systemDates = reversed && !participantReversal && previousParticipant !== null;
  if (reversed && !systemDates) warnings.push(dateWarning);
  const preview: Preview = {
    count: messages.length, unknown: issues.length, system, participants: [...participants],
    start, end, order, needsChoice, warnings,
    samples: messages.slice(0, 3).map(({ text, sender, originalTimestamp, timestamp }) =>
      ({ text: text.length > 160 ? text.slice(0,160) + "…" : text, sender, originalTimestamp, timestamp })),
  };
  return { messages, preview, notes: { continued, systemDates } };
}

export const displayDate = new Intl.DateTimeFormat("en-GB", {
  timeZone: "UTC", day: "numeric", month: "short", year: "numeric",
});
