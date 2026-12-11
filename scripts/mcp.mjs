#!/usr/bin/env node
/**
 * Starts the Easy Invoice MCP server over stdio.
 *
 *   node scripts/mcp.mjs
 *
 * The server reuses the app's schema and PDF templates directly from src/.
 * jiti loads the TypeScript and maps the three things that differ outside
 * Next.js: the "@/..." import alias, the browser build of react-pdf that the
 * templates import (Node needs the Node build), and Sentry.
 */
import { createJiti } from "jiti";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const jiti = createJiti(import.meta.url, {
  alias: {
    "@react-pdf/renderer/lib/react-pdf.browser": "@react-pdf/renderer",
    "@sentry/nextjs": path.join(root, "src/mcp/stubs/sentry.ts"),
    "@": path.join(root, "src"),
  },
  jsx: { runtime: "automatic" },
});

// stdout carries the protocol, so anything an imported module logs must go to
// stderr instead
// eslint-disable-next-line no-console
console.log = console.error;

await jiti.import(path.join(root, "src/mcp/server.ts"));
