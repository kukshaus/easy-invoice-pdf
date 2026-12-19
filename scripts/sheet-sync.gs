/**
 * Google Apps Script: sends the working-hours sheet to the invoice app every
 * hour. Make it a standalone project on script.google.com, not a script inside
 * the sheet: everyone who can edit the sheet could read the access key there.
 *
 * Fill in the three values and run `setup` once.
 */
const SHEET_ID = "";
const APP_URL = "";
const ACCESS_KEY = "";

function setup() {
  sync();
  ScriptApp.getProjectTriggers().forEach((trigger) =>
    ScriptApp.deleteTrigger(trigger),
  );
  ScriptApp.newTrigger("sync").timeBased().everyHours(1).create();
}

function sync() {
  // Month tabs only: Dec26, Jan27, Sept27
  const rows = SpreadsheetApp.openById(SHEET_ID)
    .getSheets()
    .filter((tab) => /^\p{L}{3,4}\d{2}$/u.test(tab.getName()))
    .flatMap((tab) => tab.getDataRange().getDisplayValues())
    .map((row) =>
      row
        .slice(0, 5)
        .map((cell) => cell.replace(/\s+/g, " "))
        .join("\t"),
    );

  const response = UrlFetchApp.fetch(`${APP_URL}/api/work-hours`, {
    method: "post",
    contentType: "application/json",
    headers: { Authorization: `Bearer ${ACCESS_KEY}` },
    payload: JSON.stringify({ sheet: rows.join("\n") }),
    muteHttpExceptions: true,
  });

  console.log(response.getContentText());

  // A failed run makes Google send a mail
  if (response.getResponseCode() !== 200) {
    throw new Error(`Sync failed: ${response.getContentText()}`);
  }
}
