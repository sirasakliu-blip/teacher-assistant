import { Router, type IRouter, type Request, type Response, type NextFunction } from "express";
import { eq } from "drizzle-orm";
import { db, schoolsTable } from "@workspace/db";
import {
  createFolder,
  decryptDriveCredentials,
  encryptDriveCredentials,
  getDriveClient,
  uploadFile,
} from "../lib/googleDrive";

const router: IRouter = Router();

interface AdminAuthRequest extends Request {
  user?: {
    role?: string;
    schoolId?: string;
  };
}

function requireSchoolAdmin(req: AdminAuthRequest, res: Response, next: NextFunction) {
  const role = String(req.user?.role || req.headers["x-user-role"] || "").toLowerCase();
  if (role !== "admin") {
    return res.status(403).json({ error: "Forbidden: School Admin role required" });
  }
  return next();
}

function resolveSchoolId(req: AdminAuthRequest): string {
  return String(
    req.user?.schoolId ||
      req.headers["x-school-id"] ||
      req.body?.schoolId ||
      req.query?.schoolId ||
      "",
  ).trim();
}

router.get("/school/drive-settings", requireSchoolAdmin, async (req: AdminAuthRequest, res) => {
  try {
    const schoolId = resolveSchoolId(req);
    if (!schoolId) {
      return res.status(400).json({ error: "schoolId is required" });
    }

    const [school] = await db
      .select({
        driveCredentials: schoolsTable.driveCredentials,
        driveRootFolderId: schoolsTable.driveRootFolderId,
      })
      .from(schoolsTable)
      .where(eq(schoolsTable.id, schoolId))
      .limit(1);

    if (!school || !school.driveCredentials) {
      return res.status(200).json({
        connected: false,
        clientEmail: null,
        rootFolderId: school?.driveRootFolderId || null,
      });
    }

    let clientEmail: string | null = null;
    try {
      const parsed = decryptDriveCredentials(school.driveCredentials);
      clientEmail = parsed.client_email || null;
    } catch {
      clientEmail = null;
    }

    return res.status(200).json({
      connected: Boolean(clientEmail),
      clientEmail,
      rootFolderId: school.driveRootFolderId || null,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to load Google Drive settings";
    return res.status(500).json({ error: message });
  }
});

router.post("/school/drive-settings", requireSchoolAdmin, async (req: AdminAuthRequest, res) => {
  try {
    const schoolId = resolveSchoolId(req);
    const schoolName = String(req.body?.schoolName || "School").trim();
    const rootFolderId = String(req.body?.rootFolderId || "").trim();
    const rawServiceAccount = req.body?.serviceAccountJson;

    if (!schoolId) {
      return res.status(400).json({ error: "schoolId is required" });
    }
    if (!rootFolderId) {
      return res.status(400).json({ error: "rootFolderId is required" });
    }

    let parsedJson: Record<string, unknown>;
    let jsonString: string;
    try {
      if (typeof rawServiceAccount === "string") {
        jsonString = rawServiceAccount.trim();
        parsedJson = JSON.parse(jsonString) as Record<string, unknown>;
      } else if (rawServiceAccount && typeof rawServiceAccount === "object") {
        parsedJson = rawServiceAccount as Record<string, unknown>;
        jsonString = JSON.stringify(parsedJson);
      } else {
        return res.status(400).json({ error: "serviceAccountJson is required" });
      }
    } catch {
      return res.status(400).json({ error: "Invalid Service Account JSON format" });
    }

    const clientEmail = typeof parsedJson.client_email === "string" ? parsedJson.client_email.trim() : "";
    const privateKey = typeof parsedJson.private_key === "string" ? parsedJson.private_key.trim() : "";

    if (!clientEmail || !privateKey) {
      return res.status(400).json({
        error: "Service Account JSON must include both client_email and private_key",
      });
    }

    const encrypted = encryptDriveCredentials(jsonString);

    const [existing] = await db
      .select({ id: schoolsTable.id })
      .from(schoolsTable)
      .where(eq(schoolsTable.id, schoolId))
      .limit(1);

    if (existing) {
      await db
        .update(schoolsTable)
        .set({
          driveCredentials: encrypted,
          driveRootFolderId: rootFolderId,
          updatedAt: new Date(),
        })
        .where(eq(schoolsTable.id, schoolId));
    } else {
      await db.insert(schoolsTable).values({
        id: schoolId,
        name: schoolName,
        driveCredentials: encrypted,
        driveRootFolderId: rootFolderId,
      });
    }

    return res.status(200).json({
      success: true,
      connected: true,
      clientEmail,
      rootFolderId,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to save Google Drive settings";
    return res.status(500).json({ error: message });
  }
});

router.post("/school/drive-test", requireSchoolAdmin, async (req: AdminAuthRequest, res) => {
  try {
    const schoolId = resolveSchoolId(req);
    if (!schoolId) {
      return res.status(400).json({ success: false, error: "schoolId is required" });
    }

    const [school] = await db
      .select({
        driveRootFolderId: schoolsTable.driveRootFolderId,
        driveCredentials: schoolsTable.driveCredentials,
      })
      .from(schoolsTable)
      .where(eq(schoolsTable.id, schoolId))
      .limit(1);

    if (!school?.driveCredentials) {
      return res.status(400).json({
        success: false,
        error: "Google Drive credentials are not saved for this school",
      });
    }

    const targetFolderId = String(req.body?.rootFolderId || school.driveRootFolderId || "").trim();
    if (!targetFolderId) {
      return res.status(400).json({
        success: false,
        error: "Root Folder ID is not configured",
      });
    }

    const drive = await getDriveClient(schoolId);
    const response = await drive.files.get({
      fileId: targetFolderId,
      fields: "id, name, mimeType",
      supportsAllDrives: true,
    });

    if (response.data.mimeType !== "application/vnd.google-apps.folder") {
      return res.status(400).json({
        success: false,
        error: "The provided Root Folder ID does not point to a Google Drive folder",
      });
    }

    return res.status(200).json({
      success: true,
      folderName: response.data.name || targetFolderId,
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to verify access to Google Drive folder";
    return res.status(400).json({ success: false, error: message });
  }
});

async function findOrCreateFolder(
  drive: Awaited<ReturnType<typeof getDriveClient>>,
  schoolId: string,
  folderName: string,
  parentId: string,
): Promise<string> {
  try {
    const escapedName = folderName.replace(/'/g, "\\'");
    const existing = await drive.files.list({
      q: `name = '${escapedName}' and '${parentId}' in parents and mimeType = 'application/vnd.google-apps.folder' and trashed = false`,
      fields: "files(id, name)",
      supportsAllDrives: true,
      includeItemsFromAllDrives: true,
    });
    if (existing.data.files && existing.data.files[0]?.id) {
      return existing.data.files[0].id;
    }
    return await createFolder(schoolId, folderName, parentId);
  } catch {
    return parentId;
  }
}

/**
 * POST /api/school/drive-backup
 * Uploads a lightweight UTF-8 .csv or .txt backup file into
 * Backups/<subFolder> inside the school's Google Drive root folder.
 */
router.post("/school/drive-backup", requireSchoolAdmin, async (req: AdminAuthRequest, res) => {
  try {
    const schoolId = resolveSchoolId(req);
    const rawFileName = String(req.body?.fileName || "").trim();
    const rawSubFolder = String(req.body?.subFolder || "")
      .replace(/[\\/'"]/g, "")
      .replace(/\.\./g, "")
      .trim();
    const format = req.body?.format === "txt" ? "txt" : "csv";
    const content = typeof req.body?.content === "string" ? req.body.content : "";

    if (!schoolId) {
      return res.status(400).json({ error: "schoolId is required" });
    }
    if (!content) {
      return res.status(400).json({ error: "Backup content is required" });
    }

    const [school] = await db
      .select({
        driveCredentials: schoolsTable.driveCredentials,
        driveRootFolderId: schoolsTable.driveRootFolderId,
      })
      .from(schoolsTable)
      .where(eq(schoolsTable.id, schoolId))
      .limit(1);

    if (!school || !school.driveCredentials || !school.driveRootFolderId) {
      return res.status(400).json({
        success: false,
        error: "Google Drive is not configured for this school",
      });
    }

    const drive = await getDriveClient(schoolId);
    const backupRootId = await findOrCreateFolder(drive, schoolId, "Backups", school.driveRootFolderId);
    const targetFolderId = rawSubFolder
      ? await findOrCreateFolder(drive, schoolId, rawSubFolder, backupRootId)
      : backupRootId;

    const safeFileName = rawFileName || `backup_${Date.now()}.${format}`;
    const mimeType = format === "txt" ? "text/plain; charset=utf-8" : "text/csv; charset=utf-8";
    const buffer = Buffer.from(content, "utf8");

    const uploaded = await uploadFile(schoolId, buffer, safeFileName, mimeType, targetFolderId);
    return res.status(200).json({
      success: true,
      fileId: uploaded.fileId,
      fileName: safeFileName,
      subFolder: rawSubFolder || null,
      webViewLink: uploaded.webViewLink,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to upload backup to Google Drive";
    return res.status(500).json({ success: false, error: message });
  }
});

export default router;
