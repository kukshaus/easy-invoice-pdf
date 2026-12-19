/**
 * Works out what a dropped timesheet PDF is about from its text and its file
 * name: the month worked, the total hours and the client. Pure, so it can be
 * tested; the text itself is extracted in the browser.
 */

export interface TimesheetReading {
  /** YYYY-MM, or null when neither the text nor the name gives a month. */
  month: string | null;
  /** Total hours, or null when no total is printed. */
  hours: number | null;
  client: string | null;
}

const MONTH_PREFIXES: [string, number][] = [
  ["jan", 1],
  ["feb", 2],
  ["mar", 3],
  ["mär", 3],
  ["apr", 4],
  ["may", 5],
  ["mai", 5],
  ["jun", 6],
  ["jul", 7],
  ["aug", 8],
  ["sep", 9],
  ["oct", 10],
  ["okt", 10],
  ["nov", 11],
  ["dec", 12],
  ["dez", 12],
];

function monthId(year: number, month: number) {
  return `${year}-${String(month).padStart(2, "0")}`;
}

/** The month most of the dd.mm.yyyy dates in the text fall in. */
function monthFromDates(text: string) {
  const counts = new Map<string, number>();

  for (const match of text.matchAll(/\b(\d{2})\.(\d{2})\.(20\d{2})\b/g)) {
    const month = Number(match[2]);

    if (month >= 1 && month <= 12 && Number(match[1]) <= 31) {
      const id = monthId(Number(match[3]), month);

      counts.set(id, (counts.get(id) ?? 0) + 1);
    }
  }

  let best: string | null = null;

  for (const [id, count] of counts) {
    const bestCount = best ? (counts.get(best) ?? 0) : 0;

    // A tie goes to the earlier month: a period that runs into the next month
    if (count > bestCount || (count === bestCount && best && id < best)) {
      best = id;
    }
  }

  return best;
}

/** "Nov26", "August_2026", "Okt 2026" in a file name. */
function monthFromName(name: string) {
  const match =
    /(jan|feb|mar|mär|apr|may|mai|jun|jul|aug|sep|oct|okt|nov|dec|dez)[a-zä]*[\s._-]*(20\d{2}|\d{2})(?!\d)/i.exec(
      name,
    );

  if (!match) {
    return null;
  }

  const prefix = match[1].toLowerCase();
  const month = MONTH_PREFIXES.find(([key]) => key === prefix)?.[1];
  const year = Number(match[2]);

  return month ? monthId(year < 100 ? 2000 + year : year, month) : null;
}

/** The figure after the last "Total" ("Total29,42", "Total 9.4"). */
function totalHours(text: string) {
  const matches = [
    ...text.matchAll(
      /(?:Total|Summe|Gesamt)[a-z]*\s*:?\s*(\d{1,4}(?:[.,]\d{1,2})?)(?![\d.])/gi,
    ),
  ];
  const last = matches[matches.length - 1];

  if (!last) {
    return null;
  }

  const hours = Number(last[1].replace(",", "."));

  return Number.isFinite(hours) && hours <= 1000 ? hours : null;
}

function clientFrom(text: string, fileName: string, knownClients: string[]) {
  const haystack = `${text}\n${fileName}`.toLowerCase();

  // A client the user already invoices wins, longest name first
  const known = [...knownClients]
    .filter((client) => client.trim().length >= 3)
    .sort((a, b) => b.length - a.length);

  for (const client of known) {
    if (haystack.includes(client.trim().toLowerCase())) {
      return client;
    }
  }

  // Otherwise by the first word of a known name ("Gogoprint" in the file name)
  for (const client of known) {
    const firstWord = client.trim().split(/\s+/)[0].toLowerCase();

    if (firstWord.length >= 4 && haystack.includes(firstWord)) {
      return client;
    }
  }

  const firstLine = text
    .split("\n")
    .map((line) => line.trim())
    .find((line) => /\p{L}{2}/u.test(line));

  return firstLine ? firstLine.slice(0, 120) : null;
}

export function readTimesheet({
  text,
  fileName,
  knownClients,
}: {
  text: string;
  fileName: string;
  knownClients: string[];
}): TimesheetReading {
  return {
    month: monthFromDates(text) ?? monthFromName(fileName),
    hours: totalHours(text),
    client: clientFrom(text, fileName, knownClients),
  };
}

/** A file name safe to show and to send back in a download header. */
export function cleanFileName(name: string) {
  const cleaned = name
    .replace(/[\\/]/g, "_")
    .replace(/[\u0000-\u001f\u007f"]/g, "")
    .trim()
    .slice(0, 200);

  return cleaned || "timesheet.pdf";
}
