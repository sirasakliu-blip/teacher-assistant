/**
 * Lightweight CSV / TXT backup utility for Google Drive.
 * Always called before destructive reset actions so data is preserved in tiny .csv/.txt files
 * (friendly to 15GB Google Drive quota) with automatic local download fallback if Drive isn't connected.
 */

function escapeCsvCell(value: string | number | null | undefined): string {
  const str = value === null || value === undefined ? "" : String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildCsvBackup(
  headers: string[],
  rows: Array<Array<string | number | null | undefined>>,
): string {
  const lines = [
    headers.map(escapeCsvCell).join(","),
    ...rows.map((r) => r.map(escapeCsvCell).join(",")),
  ];
  // UTF-8 BOM ensures Thai text renders properly in Excel & Google Sheets
  return `\uFEFF${lines.join("\r\n")}\r\n`;
}

function getBackupTimestamp(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}_${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
}

function downloadTextFallback(fileName: string, content: string, format: "csv" | "txt") {
  if (typeof window === "undefined") return;
  const mime = format === "txt" ? "text/plain;charset=utf-8;" : "text/csv;charset=utf-8;";
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export interface DriveBackupResult {
  backedUpToDrive: boolean;
  downloadedLocally: boolean;
  fileName: string;
  webViewLink?: string;
}

export async function backupBeforeResetToDrive(params: {
  schoolId?: string;
  role?: string;
  subFolder?: string;
  filePrefix: string;
  content: string;
  format?: "csv" | "txt";
}): Promise<DriveBackupResult> {
  const format = params.format || "csv";
  const fileName = `${params.filePrefix}_${getBackupTimestamp()}.${format}`;

  if (params.schoolId) {
    try {
      const res = await fetch("/api/school/drive-backup", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-user-role": params.role || "admin",
          "x-school-id": params.schoolId,
        },
        body: JSON.stringify({
          schoolId: params.schoolId,
          subFolder: params.subFolder || "",
          fileName,
          format,
          content: params.content,
        }),
      });
      if (res.ok) {
        const data = await res.json().catch(() => ({}));
        if (data?.success) {
          return {
            backedUpToDrive: true,
            downloadedLocally: false,
            fileName: data.fileName || fileName,
            webViewLink: data.webViewLink,
          };
        }
      }
    } catch {
      // Fallback to local download below
    }
  }

  // Safety fallback if Google Drive isn't connected yet
  downloadTextFallback(fileName, params.content, format);
  return {
    backedUpToDrive: false,
    downloadedLocally: true,
    fileName,
  };
}
