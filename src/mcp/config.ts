import { readFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { z } from "zod";

/**
 * Everything personal (who is billed, where files go, the access key) lives in
 * a JSON file outside this repository, because the repository is public.
 *
 * Default location: ~/.config/easy-invoice-mcp/config.json
 * Override with EASY_INVOICE_MCP_CONFIG.
 */
const configSchema = z.object({
  /**
   * Base URL of the deployed invoice app, e.g. https://invoice.example.com,
   * and the access key shown on its /invoices page. Only the invoice tools
   * need them; a timesheet can be made without.
   */
  appUrl: z.string().url().optional(),
  accessKey: z
    .string()
    .regex(/^inv_[0-9a-f]{32}$/, "Expected inv_<32 hex>")
    .optional(),

  invoice: z.object({
    outputDir: z.string().min(1),
    /** Tokens: {LANG} {NUMBER} {YYYY} {MM} */
    fileName: z.string().default("invoice-{LANG}-{NUMBER}.pdf"),
    /** Tokens: {YYYY} {MM}, taken from the date of issue */
    numberFormat: z.string().default("1/{MM}-{YYYY}"),
    /** Only invoices whose buyer name contains this are used as template */
    buyerContains: z.string().optional(),
  }),

  timesheet: z.object({
    outputDir: z.string().min(1),
    /** Tokens: {YYYY} {YY} {MM} {MMM} {MMMM}, taken from the sheet's month */
    fileName: z.string().default("Timesheet - {MMM}{YY}.pdf"),
    companyLines: z.array(z.string()).default([]),
    logoPath: z.string().optional(),
    title: z.string().default("TIMESHEET"),
    subtitle: z.string().default(""),
    contractor: z.string().min(1),
    contractorSignatureLabel: z.string().default("Contractor signature:"),
    companySignatureLabel: z.string().default("Approved for the Company:"),
    /** Optional image placed above the contractor signature line */
    signaturePath: z.string().optional(),
    weekdayLanguage: z.enum(["de", "en"]).default("de"),
    decimalSeparator: z.enum([",", "."]).default(","),
  }),
});

export type McpConfig = z.infer<typeof configSchema>;

export function configPath() {
  return (
    process.env.EASY_INVOICE_MCP_CONFIG ??
    path.join(os.homedir(), ".config", "easy-invoice-mcp", "config.json")
  );
}

const expandHome = (value: string) =>
  value.startsWith("~/") ? path.join(os.homedir(), value.slice(2)) : value;

export async function loadConfig(): Promise<McpConfig> {
  const file = configPath();
  let raw: string;

  try {
    raw = await readFile(file, "utf8");
  } catch {
    throw new Error(
      `No config found at ${file}. Create it or point EASY_INVOICE_MCP_CONFIG at one.`,
    );
  }

  let json: Record<string, unknown>;

  try {
    json = JSON.parse(raw) as Record<string, unknown>;
  } catch {
    throw new Error(`${file} is not valid JSON.`);
  }

  // The two secrets-ish values can also come from the environment
  const parsed = configSchema.safeParse({
    ...json,
    appUrl: process.env.EASY_INVOICE_APP_URL ?? json.appUrl,
    accessKey: process.env.EASY_INVOICE_ACCESS_KEY ?? json.accessKey,
  });

  if (!parsed.success) {
    const problems = parsed.error.issues
      .map((issue) => `${issue.path.join(".") || "(root)"}: ${issue.message}`)
      .join("; ");

    throw new Error(`Config ${file} is incomplete: ${problems}`);
  }

  const config = parsed.data;

  return {
    ...config,
    appUrl: config.appUrl?.replace(/\/+$/, ""),
    invoice: {
      ...config.invoice,
      outputDir: expandHome(config.invoice.outputDir),
    },
    timesheet: {
      ...config.timesheet,
      outputDir: expandHome(config.timesheet.outputDir),
      logoPath: config.timesheet.logoPath
        ? expandHome(config.timesheet.logoPath)
        : undefined,
      signaturePath: config.timesheet.signaturePath
        ? expandHome(config.timesheet.signaturePath)
        : undefined,
    },
  };
}

/** The invoice tools need the app; this names what is missing if not set */
export function requireApp(config: McpConfig) {
  if (!config.appUrl || !config.accessKey) {
    throw new Error(
      `Set ${[!config.appUrl && "appUrl", !config.accessKey && "accessKey"].filter(Boolean).join(" and ")} in ${configPath()} to use the invoice tools. The access key is shown on the app's /invoices page.`,
    );
  }

  return { appUrl: config.appUrl, accessKey: config.accessKey };
}

/**
 * Builds a file name from a pattern and keeps the result inside `dir`: values
 * such as an invoice number contain "/" and must not become a path.
 */
export function resolveOutputFile(
  dir: string,
  pattern: string,
  tokens: Record<string, string>,
) {
  const name = pattern.replace(/\{(\w+)\}/g, (whole, token: string) =>
    token in tokens
      ? tokens[token].replace(/[^\p{L}\p{N}._ -]+/gu, "-")
      : whole,
  );

  const target = path.resolve(dir, name);

  if (path.dirname(target) !== path.resolve(dir)) {
    throw new Error(`File name "${name}" would leave ${dir}.`);
  }

  return target;
}
