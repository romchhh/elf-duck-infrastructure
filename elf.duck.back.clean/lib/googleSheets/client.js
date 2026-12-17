import { google } from "googleapis";
import {
  isGoogleSheetsEnabled,
  resolveServiceAccountPath,
} from "./config.js";

let sheetsClient = null;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isRateLimitError(err) {
  const status = Number(err?.status || err?.code || err?.response?.status || 0);
  if (status === 429) return true;
  const msg = String(err?.message || err?.cause?.message || "").toLowerCase();
  return (
    msg.includes("quota exceeded") ||
    msg.includes("rate limit") ||
    msg.includes("resource_exhausted") ||
    msg.includes("ratelimitexceeded")
  );
}

/** Retry Sheets API calls on 429 / quota (default 60 read/min). */
export async function withSheetsRetry(fn, { tries = 8, baseDelayMs = 2500 } = {}) {
  let lastErr;
  for (let attempt = 1; attempt <= tries; attempt += 1) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      if (!isRateLimitError(err) || attempt >= tries) throw err;
      const delay = baseDelayMs * attempt + Math.floor(Math.random() * 500);
      console.warn(
        `[googleSheets] rate limit (attempt ${attempt}/${tries}), wait ${delay}ms`
      );
      await sleep(delay);
    }
  }
  throw lastErr;
}

export function getSheetsApi() {
  if (!isGoogleSheetsEnabled()) {
    return null;
  }

  if (!sheetsClient) {
    const auth = new google.auth.GoogleAuth({
      keyFile: resolveServiceAccountPath(),
      scopes: ["https://www.googleapis.com/auth/spreadsheets"],
    });

    sheetsClient = google.sheets({ version: "v4", auth });
  }

  return sheetsClient;
}

export function escapeSheetTitle(title) {
  return `'${String(title || "").replace(/'/g, "''")}'`;
}

export async function readSheetValues(spreadsheetId, rangeA1) {
  const sheets = getSheetsApi();
  if (!sheets) return null;

  const res = await withSheetsRetry(() =>
    sheets.spreadsheets.values.get({
      spreadsheetId,
      range: rangeA1,
      majorDimension: "ROWS",
    })
  );

  return res.data.values || [];
}

export async function readSheetFormulas(spreadsheetId, rangeA1) {
  const sheets = getSheetsApi();
  if (!sheets) return null;

  const res = await withSheetsRetry(() =>
    sheets.spreadsheets.values.get({
      spreadsheetId,
      range: rangeA1,
      majorDimension: "ROWS",
      valueRenderOption: "FORMULA",
    })
  );

  return res.data.values || [];
}

export async function batchUpdateValues(spreadsheetId, data) {
  const sheets = getSheetsApi();
  if (!sheets) return null;
  const list = Array.isArray(data) ? data.filter(Boolean) : [];
  if (!list.length) return null;

  const chunkSize = 80;
  let last = null;
  for (let i = 0; i < list.length; i += chunkSize) {
    const chunk = list.slice(i, i + chunkSize);
    last = await withSheetsRetry(() =>
      sheets.spreadsheets.values.batchUpdate({
        spreadsheetId,
        requestBody: {
          valueInputOption: "USER_ENTERED",
          data: chunk,
        },
      })
    );
    if (i + chunkSize < list.length) {
      await sleep(1100);
    }
  }
  return last;
}

export async function clearSheetValues(spreadsheetId, rangeA1) {
  const sheets = getSheetsApi();
  if (!sheets) return null;

  return withSheetsRetry(() =>
    sheets.spreadsheets.values.clear({
      spreadsheetId,
      range: rangeA1,
    })
  );
}

export async function batchClearValues(spreadsheetId, ranges) {
  const sheets = getSheetsApi();
  const list = (ranges || []).filter(Boolean);
  if (!sheets || !list.length) return null;

  const chunkSize = 80;
  for (let i = 0; i < list.length; i += chunkSize) {
    await withSheetsRetry(() =>
      sheets.spreadsheets.values.batchClear({
        spreadsheetId,
        requestBody: { ranges: list.slice(i, i + chunkSize) },
      })
    );
    if (i + chunkSize < list.length) {
      await sleep(1100);
    }
  }

  return { cleared: list.length };
}

export async function getSpreadsheetMeta(spreadsheetId, fields) {
  const sheets = getSheetsApi();
  if (!sheets) return null;

  const res = await withSheetsRetry(() =>
    sheets.spreadsheets.get({ spreadsheetId, fields })
  );
  return res.data;
}

export async function batchUpdateSpreadsheet(spreadsheetId, requests) {
  const sheets = getSheetsApi();
  if (!sheets) return null;

  return withSheetsRetry(() =>
    sheets.spreadsheets.batchUpdate({
      spreadsheetId,
      requestBody: { requests },
    })
  );
}

export async function appendSheetRow(spreadsheetId, sheetTitle, values) {
  const sheets = getSheetsApi();
  if (!sheets) return null;

  return withSheetsRetry(() =>
    sheets.spreadsheets.values.append({
      spreadsheetId,
      range: `${escapeSheetTitle(sheetTitle)}!A:A`,
      valueInputOption: "USER_ENTERED",
      insertDataOption: "INSERT_ROWS",
      requestBody: {
        values: [values],
      },
    })
  );
}
