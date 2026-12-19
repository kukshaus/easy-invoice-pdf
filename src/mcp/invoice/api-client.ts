import { type InvoiceData } from "@/app/schema";
import {
  savedInvoicesSchema,
  type SavedInvoice,
} from "@/app/schema/saved-invoice";
import type { WorkEntry } from "@/app/schema/work-hours";
import { requireApp, type McpConfig } from "../config";

/** Talks to the invoice app's API with the access key */

const ENDPOINT = "/api/saved-invoices";
const HOURS_ENDPOINT = "/api/work-hours";

async function call(
  config: McpConfig,
  init: { method: "GET" | "POST"; body?: unknown },
  endpoint = ENDPOINT,
): Promise<unknown> {
  const { appUrl, accessKey } = requireApp(config);
  const url = `${appUrl}${endpoint}`;
  let response: Response;

  try {
    response = await fetch(url, {
      method: init.method,
      headers: {
        Authorization: `Bearer ${accessKey}`,
        ...(init.body ? { "Content-Type": "application/json" } : {}),
      },
      body: init.body ? JSON.stringify(init.body) : undefined,
      signal: AbortSignal.timeout(30_000),
    });
  } catch (error) {
    throw new Error(
      `Could not reach the invoice app at ${appUrl}: ${error instanceof Error ? error.message : String(error)}`,
    );
  }

  if (response.status === 404) {
    throw new Error(
      `${url} does not exist. The app at ${appUrl} is running a version without this API: deploy the current main branch.`,
    );
  }

  const text = await response.text();
  let payload: unknown;

  try {
    payload = JSON.parse(text);
  } catch {
    throw new Error(
      `${url} answered ${response.status} with something that is not JSON. Check appUrl in the config.`,
    );
  }

  if (!response.ok) {
    const { error, issues } = payload as {
      error?: string;
      issues?: { path: string; message: string }[];
    };

    const detail = issues?.length
      ? ` (${issues.map((issue) => `${issue.path}: ${issue.message}`).join("; ")})`
      : "";

    throw new Error(
      response.status === 401
        ? "The invoice app rejected the access key. Check accessKey in the config."
        : `Invoice app error ${response.status}: ${error ?? "unknown"}${detail}`,
    );
  }

  return payload;
}

export async function fetchSavedInvoices(
  config: McpConfig,
): Promise<SavedInvoice[]> {
  const payload = (await call(config, { method: "GET" })) as {
    invoices?: unknown;
  };

  return savedInvoicesSchema.parse(payload.invoices);
}

export async function saveInvoice(
  config: McpConfig,
  invoice: InvoiceData,
): Promise<{ id: string; version: number; created: boolean }> {
  return (await call(config, {
    method: "POST",
    body: { invoice },
  })) as { id: string; version: number; created: boolean };
}

export async function syncHours(
  config: McpConfig,
  entries: WorkEntry[],
): Promise<{ stored: number; total: number }> {
  return (await call(
    config,
    { method: "POST", body: { entries } },
    HOURS_ENDPOINT,
  )) as { stored: number; total: number };
}
