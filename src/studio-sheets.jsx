import React, { useState } from "react";
import { ExternalLink, FileSpreadsheet, RefreshCw } from "lucide-react";
import { Button } from "./ui-shared.jsx";

const copiedAt = (iso, timezone) =>
  new Intl.DateTimeFormat("en-GB", {
    timeZone: timezone,
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(new Date(iso));

export function GoogleSheetsCopy({ sheets, timezone, action }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function copyNow() {
    setBusy(true);
    setError("");
    await action("/google/sheets/copy", {}, "POST", "Google Sheet updated", setError);
    setBusy(false);
  }
  return (
    <section className="panel padded calendar-sync sheets-copy" aria-labelledby="sheets-copy-title">
      <div className="calendar-sync-head">
        <div>
          <h2 id="sheets-copy-title">Google Sheets copy</h2>
          <p>Every night at 02:00 WIB, Studio copies bookings, invoices, payments and expenses into one Google Sheet in your Drive. The sheet is read-only: make changes in Studio, because the next copy replaces any edits.</p>
        </div>
      </div>
      {!sheets.available ? (
        <p className="calendar-sync-actions">Off. Google isn’t set up for this studio yet, so nothing is copied.</p>
      ) : sheets.needsReconnect ? (
        <p className="calendar-sync-actions">Off. Google was connected before the Sheets copy existed. Disconnect Google above, then connect again to allow the copy.</p>
      ) : !sheets.connected ? (
        <p className="calendar-sync-actions">Off. Connect Google above to start the nightly copy.</p>
      ) : (
        <>
          <dl className="sheets-copy-status">
            <div>
              <dt>Last copy</dt>
              <dd>{sheets.lastCopiedAt ? copiedAt(sheets.lastCopiedAt, timezone) : "Not copied yet"}</dd>
            </div>
          </dl>
          {sheets.lastError && (
            <p className="sheets-copy-error" role="alert">The last copy didn’t finish: {sheets.lastError}</p>
          )}
          <div className="calendar-sync-actions">
            {sheets.spreadsheetUrl ? (
              <a className="button secondary" href={sheets.spreadsheetUrl} target="_blank" rel="noreferrer">
                <FileSpreadsheet size={16} aria-hidden="true" /> Open Google Sheet <ExternalLink size={14} aria-hidden="true" />
              </a>
            ) : <p>The sheet is created on the first copy.</p>}
            <Button type="button" secondary onClick={copyNow} disabled={busy}>
              <RefreshCw size={16} aria-hidden="true" /> {busy ? "Copying…" : "Copy now"}
            </Button>
          </div>
          {error && <p className="sheets-copy-error" role="alert">{error}</p>}
        </>
      )}
    </section>
  );
}
