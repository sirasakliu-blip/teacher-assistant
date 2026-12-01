/**
 * Google Drive integration via Google Apps Script Web App (`APPS_SCRIPT_DRIVE_URL`).
 * Schools only provide a shared Drive Folder URL (Editor access) — no Service Account JSON needed.
 */

export function extractDriveFolderId(input: string): string | null {
  const trimmed = String(input || "").trim();
  if (!trimmed) return null;

  // Match /folders/<ID>
  const folderMatch = trimmed.match(/\/folders\/([a-zA-Z0-9_-]+)/);
  if (folderMatch?.[1]) return folderMatch[1];

  // Match ?id=<ID> or &id=<ID>
  const queryMatch = trimmed.match(/[?&]id=([a-zA-Z0-9_-]+)/);
  if (queryMatch?.[1]) return queryMatch[1];

  // Raw Drive Folder ID (typically 20+ alphanumeric/-/_ chars, no slashes or spaces)
  if (/^[a-zA-Z0-9_-]{10,}$/.test(trimmed)) {
    return trimmed;
  }

  return null;
}

interface AppsScriptResponse {
  ok?: boolean;
  success?: boolean;
  error?: string;
  folderId?: string;
  folderName?: string;
  fileId?: string;
  fileUrl?: string;
  webViewLink?: string;
}

async function callAppsScriptDrive(payload: Record<string, unknown>): Promise<AppsScriptResponse> {
  const scriptUrl = (process.env.APPS_SCRIPT_DRIVE_URL || "").trim();
  const secret = (process.env.APPS_SCRIPT_DRIVE_SECRET || "").trim();

  if (!scriptUrl) {
    throw new Error("APPS_SCRIPT_DRIVE_URL environment variable is not configured");
  }
  if (!secret) {
    throw new Error("APPS_SCRIPT_DRIVE_SECRET environment variable is not configured");
  }

  let res: Response;
  try {
    res = await fetch(scriptUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        token: secret,
        ...payload,
      }),
      signal: AbortSignal.timeout(30_000),
    });
  } catch (err) {
    if (err instanceof Error && (err.name === "TimeoutError" || err.name === "AbortError")) {
      throw new Error("การเชื่อมต่อ Google Apps Script หมดเวลา กรุณาลองใหม่อีกครั้ง");
    }
    throw err;
  }

  const rawText = await res.text().catch(() => "");
  let data: AppsScriptResponse = {};
  try {
    data = rawText ? (JSON.parse(rawText) as AppsScriptResponse) : {};
  } catch {
    throw new Error(
      `ไม่สามารถเชื่อมต่อ Google Apps Script ได้ (HTTP ${res.status}) กรุณาตรวจสอบ APPS_SCRIPT_DRIVE_URL และการ Deploy แบบ Anyone`,
    );
  }

  if (!res.ok || data.ok === false || data.success === false) {
    const rawErr = data.error || `Google Apps Script request failed (HTTP ${res.status})`;
    if (/permission|access|denied|unauthorized|forbidden|editor|สิทธิ์/i.test(rawErr)) {
      throw new Error(
        "ไม่สามารถเข้าถึงโฟลเดอร์ Google Drive ได้ กรุณาตรวจสอบว่าได้ตั้งค่าแชร์โฟลเดอร์เป็น 'ทุกคนที่มีลิงก์ -> ผู้แก้ไข (Editor)' แล้ว",
      );
    }
    throw new Error(rawErr);
  }

  return data;
}

export async function testFolderAccess(
  rootFolderId: string,
): Promise<{ folderName: string }> {
  const data = await callAppsScriptDrive({
    action: "test",
    rootFolderId,
  });
  return {
    folderName: data.folderName || rootFolderId,
  };
}

export async function createFolder(
  _schoolId: string,
  name: string,
  parentFolderId?: string,
): Promise<string> {
  const data = await callAppsScriptDrive({
    action: "createFolder",
    parentFolderId: parentFolderId || "",
    folderName: name,
  });

  const folderId = data.folderId;
  if (!folderId) {
    throw new Error("Apps Script did not return a folderId");
  }
  return folderId;
}

export async function uploadFile(
  _schoolId: string,
  buffer: Buffer,
  fileName: string,
  mimeType: string,
  folderId?: string,
): Promise<{ fileId: string; webViewLink: string }> {
  const base64Data = buffer.toString("base64");
  const data = await callAppsScriptDrive({
    action: "uploadFile",
    folderId: folderId || "",
    fileName,
    mimeType,
    base64Data,
  });

  const fileId = data.fileId;
  if (!fileId) {
    throw new Error("Apps Script did not return a fileId");
  }

  const webViewLink =
    data.fileUrl || data.webViewLink || `https://drive.google.com/file/d/${fileId}/view`;

  return { fileId, webViewLink };
}

export function isMissingFolderError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err || "");
  return /404|not found|no item with the given id|inaccessible|trashed|permission|access|denied/i.test(
    msg,
  );
}

export function formatAcademicPrefix(
  academicYear?: string | number | null,
  semester?: string | number | null,
): string {
  const rawYearStr =
    academicYear !== undefined && academicYear !== null ? String(academicYear).trim() : "";
  const parsedYear = rawYearStr !== "" ? Number(rawYearStr) : new Date().getFullYear();
  const numericYear =
    Number.isFinite(parsedYear) && parsedYear > 0
      ? Math.trunc(parsedYear)
      : new Date().getFullYear();
  const beYear = numericYear < 2500 ? numericYear + 543 : numericYear;

  const rawSem =
    semester !== undefined && semester !== null ? String(semester).trim() : "";
  const resolvedSemester = rawSem || "1";

  return `[${beYear}-${resolvedSemester}]`;
}

export function formatCourseFolderName(
  courseName: string,
  options?: {
    courseCode?: string | null;
    academicYear?: string | number | null;
    semester?: string | number | null;
  },
): string {
  const prefix = formatAcademicPrefix(options?.academicYear, options?.semester);
  const code = String(options?.courseCode || "").trim();
  const cleanName = String(courseName || "").trim();
  return `${prefix} ${code ? `${code} ` : ""}${cleanName}`;
}

export function sanitizeDriveFileName(fileName: string): string {
  const base =
    String(fileName || "file")
      .split(/[\\/]/)
      .pop() || "file";
  const cleaned = base
    .replace(/[\u0000-\u001f<>:"|?*]/g, "")
    .replace(/\s+/g, "_")
    .replace(/_+/g, "_")
    .replace(/^[._]+/, "")
    .trim();
  return cleaned || "file";
}

export function formatStudentSubmissionFileName(
  originalFileName: string,
  options: {
    academicYear?: string | number | null;
    semester?: string | number | null;
    studentCode?: string | null;
    studentId: string;
    studentFirstName?: string | null;
    studentLastName?: string | null;
  },
): string {
  const prefix = formatAcademicPrefix(options.academicYear, options.semester);
  const safeFileName = sanitizeDriveFileName(originalFileName);
  const studentIdentifier = sanitizeDriveFileName(
    String(options.studentCode || options.studentId || "unknown").trim(),
  );
  const first = String(options.studentFirstName || "")
    .trim()
    .replace(/[\u0000-\u001f<>:"|?*\\/]+/g, "")
    .replace(/\s+/g, "-");
  const last = String(options.studentLastName || "")
    .trim()
    .replace(/[\u0000-\u001f<>:"|?*\\/]+/g, "")
    .replace(/\s+/g, "-");
  const studentNamePart = [first, last].filter(Boolean).join("-");

  if (studentNamePart) {
    return `${prefix}_${studentIdentifier}_${studentNamePart}_${safeFileName}`;
  }
  return `${prefix}_${studentIdentifier}_${safeFileName}`;
}

export async function trashFolder(_schoolId: string, itemId: string): Promise<void> {
  try {
    await callAppsScriptDrive({
      action: "trash",
      itemId,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "";
    if (/404|not found/i.test(msg)) return;
    throw err;
  }
}
