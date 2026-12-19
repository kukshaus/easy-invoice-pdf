"use client";

import {
  MAX_TIMESHEET_FILE_BYTES,
  type TimesheetRecord,
  type TimesheetRecordInput,
} from "@/app/schema/timesheet-record";
import type { LedgerRow } from "@/lib/invoice-ledger";
import { likelyMonthFor, monthName } from "@/lib/timesheet-log";
import { readTimesheet } from "@/lib/timesheet-pdf-read";
import { cn } from "@/lib/utils";
import { FileUp } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";

/**
 * The text of a PDF, read in the browser with the same pdf.js the invoice
 * preview uses. Empty for a scan, or when the reader cannot be loaded.
 */
async function textOf(file: File) {
  try {
    const { pdfjs } = await import("react-pdf");

    pdfjs.GlobalWorkerOptions.workerSrc = `//unpkg.com/pdfjs-dist@${pdfjs.version}/build/pdf.worker.min.mjs`;

    const pdf = await pdfjs.getDocument({
      data: new Uint8Array(await file.arrayBuffer()),
    }).promise;
    const pages: string[] = [];

    for (let number = 1; number <= Math.min(pdf.numPages, 20); number += 1) {
      const content = await (await pdf.getPage(number)).getTextContent();

      pages.push(
        content.items
          .map((item) =>
            "str" in item ? `${item.str}${item.hasEOL ? "\n" : " "}` : "",
          )
          .join(""),
      );
    }

    return pages.join("\n");
  } catch (error) {
    console.error("Could not read the PDF text:", error);

    return "";
  }
}

function isPdf(file: File) {
  return file.type === "application/pdf" || /\.pdf$/i.test(file.name);
}

/**
 * Drop one or more timesheet PDFs anywhere on the page and each is logged as
 * sent today: month, hours and client come from the PDF, and the file is kept
 * with the entry.
 */
export function TimesheetDropzone({
  records,
  invoices,
  clients,
  today,
  onLogged,
}: {
  records: TimesheetRecord[];
  invoices: LedgerRow[];
  clients: string[];
  today: string;
  onLogged: (record: TimesheetRecord) => void;
}) {
  const [isDragging, setIsDragging] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  // The window listeners must see the latest props without being re-attached
  const latest = useRef({ records, invoices, clients, today, onLogged });

  latest.current = { records, invoices, clients, today, onLogged };

  const logOne = async (file: File, linked: Set<string>) => {
    const { invoices, clients, today, onLogged } = latest.current;

    if (!isPdf(file)) {
      toast.error(`${file.name} is not a PDF`);

      return;
    }

    if (file.size > MAX_TIMESHEET_FILE_BYTES) {
      toast.error(`${file.name} is larger than 3 MB`);

      return;
    }

    const reading = readTimesheet({
      text: await textOf(file),
      fileName: file.name,
      knownClients: clients,
    });
    const month = reading.month ?? likelyMonthFor(today);
    const client =
      reading.client ?? (clients.length === 1 ? clients[0] : "Unknown client");

    // Linked only when exactly one free invoice fits the client and the month
    const fitting = invoices.filter(
      (row) =>
        row.buyer.toLowerCase() === client.toLowerCase() &&
        likelyMonthFor(row.issued) === month &&
        !linked.has(row.number),
    );
    const record: TimesheetRecordInput = {
      month,
      client,
      hours: reading.hours ?? 0,
      sentOn: today,
      channel: "email",
      invoiceNumber: fitting.length === 1 ? fitting[0].number : undefined,
    };

    const body = new FormData();

    body.set("file", file);
    body.set("record", JSON.stringify(record));

    const response = await fetch("/api/timesheet-files", {
      method: "POST",
      body,
    });
    const result = (await response.json().catch(() => null)) as {
      record?: TimesheetRecord;
      error?: string;
    } | null;

    if (!response.ok || !result?.record) {
      toast.error(`${file.name}: ${result?.error ?? "could not be stored"}`);

      return;
    }

    if (result.record.invoiceNumber) {
      linked.add(result.record.invoiceNumber);
    }

    onLogged(result.record);

    const unread = [
      reading.month ? null : "month",
      reading.hours === null ? "hours" : null,
      reading.client ? null : "client",
    ].filter(Boolean);

    if (unread.length > 0) {
      toast.warning(
        `${file.name} logged, but the ${unread.join(" and ")} could not be read from it. Edit the entry.`,
        { duration: 10_000 },
      );
    } else {
      toast.success(
        `${monthName(month)} · ${client} · ${record.hours} hours logged`,
      );
    }
  };

  const logAll = async (files: File[]) => {
    if (files.length === 0 || busy) {
      return;
    }

    const linked = new Set(
      latest.current.records
        .map((record) => record.invoiceNumber)
        .filter((number): number is string => Boolean(number)),
    );

    try {
      for (const [index, file] of files.entries()) {
        setBusy(`Logging ${index + 1} of ${files.length}...`);

        try {
          await logOne(file, linked);
        } catch (error) {
          console.error("Could not log the timesheet:", error);
          toast.error(`${file.name} could not be stored`);
        }
      }
    } finally {
      setBusy(null);
    }
  };

  const logAllRef = useRef(logAll);

  logAllRef.current = logAll;

  useEffect(() => {
    const hasFiles = (event: DragEvent) =>
      Boolean(event.dataTransfer?.types.includes("Files"));
    let depth = 0;

    const onEnter = (event: DragEvent) => {
      if (hasFiles(event)) {
        depth += 1;
        setIsDragging(true);
      }
    };
    const onLeave = (event: DragEvent) => {
      if (hasFiles(event)) {
        depth = Math.max(0, depth - 1);
        setIsDragging(depth > 0);
      }
    };
    const onOver = (event: DragEvent) => {
      // Without this the browser opens the PDF instead of handing it over
      if (hasFiles(event)) {
        event.preventDefault();
      }
    };
    const onDrop = (event: DragEvent) => {
      if (!hasFiles(event)) {
        return;
      }

      event.preventDefault();
      depth = 0;
      setIsDragging(false);
      void logAllRef.current([...(event.dataTransfer?.files ?? [])]);
    };

    window.addEventListener("dragenter", onEnter);
    window.addEventListener("dragleave", onLeave);
    window.addEventListener("dragover", onOver);
    window.addEventListener("drop", onDrop);

    return () => {
      window.removeEventListener("dragenter", onEnter);
      window.removeEventListener("dragleave", onLeave);
      window.removeEventListener("dragover", onOver);
      window.removeEventListener("drop", onDrop);
    };
  }, []);

  return (
    <>
      <button
        type="button"
        data-dropzone
        disabled={Boolean(busy)}
        onClick={() => input.current?.click()}
        className={cn(
          "focus-ring mt-5 flex w-full flex-col items-center gap-1.5 rounded-[18px] border-2 border-dashed px-5 py-7 text-center transition-colors",
          isDragging
            ? "border-brand bg-brand-50"
            : "border-line-strong bg-white hover:border-brand hover:bg-surface",
        )}
      >
        <span className="grid h-11 w-11 place-items-center rounded-[13px] bg-brand-50 text-brand-600">
          <FileUp className="h-5 w-5" aria-hidden="true" />
        </span>
        <span className="text-[15px] font-semibold text-ink">
          {busy ??
            (isDragging
              ? "Drop to log it as sent"
              : "Drop a timesheet PDF here to log it as sent")}
        </span>
        <span className="text-pretty text-[12.5px] text-ink-soft">
          Month, hours and client are read from the PDF, the date is today, and
          the file is kept with the entry. Or click to choose files.
        </span>
      </button>
      <input
        ref={input}
        type="file"
        accept="application/pdf,.pdf"
        multiple
        hidden
        onChange={(event) => {
          const files = [...(event.target.files ?? [])];

          event.target.value = "";
          void logAll(files);
        }}
      />

      {isDragging ? (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 z-[60] border-4 border-dashed border-brand bg-brand/10"
        />
      ) : null}
    </>
  );
}
