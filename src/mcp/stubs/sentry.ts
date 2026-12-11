/**
 * Stands in for @sentry/nextjs when app modules are loaded by the MCP server,
 * which runs outside Next.js and has no Sentry setup.
 */
export function captureException(error: unknown) {
  console.error(error);
}
