import { Router, type IRouter, type Request, type Response, type NextFunction } from "express";
import { eq, inArray } from "drizzle-orm";
import { db, assignmentsTable, coursesTable, schoolsTable } from "@workspace/db";
import {
  createFolder,
  extractDriveFolderId,
  testFolderAccess,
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
  if (role !== "admin" && role !== "dev") {
    return res.status(403).json({ error: "Forbidden: School Admin role required" });
  }
  return next();
}

function resolveSchoolId(req: AdminAuthRequest): { schoolId: string; crossSchool: boolean } {
  const authSchoolId = String(req.user?.schoolId || req.headers["x-school-id"] || "").trim();
  const payloadSchoolId = String(req.body?.schoolId || req.query?.schoolId || "").trim();
  if (authSchoolId && payloadSchoolId && authSchoolId !== payloadSchoolId) {
    return { schoolId: "", crossSchool: true };
  }
  return { schoolId: authSchoolId || payloadSchoolId, crossSchool: false };
}

router.get("/school/drive-settings", requireSchoolAdmin, async (req: AdminAuthRequest, res) => {
  try {
    const { schoolId, crossSchool } = resolveSchoolId(req);
    if (crossSchool) {
      return res.status(403).json({ error: "Forbidden: Cross-school Drive access denied" });
    }
    if (!schoolId) {
      return res.status(400).json({ error: "schoolId is required" });
    }

    const [school] = await db
      .select({
        driveFolderUrl: schoolsTable.driveFolderUrl,
        driveRootFolderId: schoolsTable.driveRootFolderId,
      })
      .from(schoolsTable)
      .where(eq(schoolsTable.id, schoolId))
      .limit(1);

    const rootFolderId = school?.driveRootFolderId || null;
    const driveFolderUrl =
      school?.driveFolderUrl ||
      (rootFolderId ? `https://drive.google.com/drive/folders/${rootFolderId}` : null);

    return res.status(200).json({
      connected: Boolean(rootFolderId),
      driveFolderUrl,
      rootFolderId,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to load Google Drive settings";
    return res.status(500).json({ error: message });
  }
});

router.post("/school/drive-settings", requireSchoolAdmin, async (req: AdminAuthRequest, res) => {
  try {
    const { schoolId, crossSchool } = resolveSchoolId(req);
    if (crossSchool) {
      return res.status(403).json({ error: "Forbidden: Cross-school Drive access denied" });
    }
    const schoolName = String(req.body?.schoolName || "School").trim();
    const rawUrlOrId = String(req.body?.driveFolderUrl || req.body?.rootFolderId || "").trim();

    if (!schoolId) {
      return res.status(400).json({ error: "schoolId is required" });
    }

    const rootFolderId = extractDriveFolderId(rawUrlOrId);
    if (!rootFolderId) {
      return res.status(400).json({
        error: "ลิงก์โฟลเดอร์ Google Drive ไม่ถูกต้อง กรุณาวางลิงก์โฟลเดอร์ที่แชร์ไว้",
      });
    }

    const driveFolderUrl = rawUrlOrId.startsWith("http")
      ? rawUrlOrId
      : `https://drive.google.com/drive/folders/${rootFolderId}`;

    const [existing] = await db
      .select({
        id: schoolsTable.id,
        driveRootFolderId: schoolsTable.driveRootFolderId,
      })
      .from(schoolsTable)
      .where(eq(schoolsTable.id, schoolId))
      .limit(1);

    const rootChanged = Boolean(existing && existing.driveRootFolderId !== rootFolderId);

    await db.transaction(async (tx) => {
      if (existing) {
        await tx
          .update(schoolsTable)
          .set({
            driveFolderUrl,
            driveRootFolderId: rootFolderId,
            updatedAt: new Date(),
          })
          .where(eq(schoolsTable.id, schoolId));
      } else {
        await tx.insert(schoolsTable).values({
          id: schoolId,
          name: schoolName,
          driveFolderUrl,
          driveRootFolderId: rootFolderId,
        });
      }

      // Clear stale Drive folder IDs on courses & assignments when the school changes/resets its Drive folder
      if (rootChanged) {
        const schoolCourses = await tx
          .select({ id: coursesTable.id })
          .from(coursesTable)
          .where(eq(coursesTable.schoolId, schoolId));
        const courseIds = schoolCourses.map((c) => c.id);
        if (courseIds.length > 0) {
          await tx
            .update(coursesTable)
            .set({ driveFolderId: null, updatedAt: new Date() })
            .where(inArray(coursesTable.id, courseIds));
          await tx
            .update(assignmentsTable)
            .set({ driveFolderId: null, updatedAt: new Date() })
            .where(inArray(assignmentsTable.courseId, courseIds));
        }
      }
    });

    return res.status(200).json({
      success: true,
      connected: true,
      driveFolderUrl,
      rootFolderId,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to save Google Drive settings";
    return res.status(500).json({ error: message });
  }
});

router.post("/school/drive-test", requireSchoolAdmin, async (req: AdminAuthRequest, res) => {
  try {
    const { schoolId, crossSchool } = resolveSchoolId(req);
    if (crossSchool) {
      return res.status(403).json({ success: false, error: "Forbidden: Cross-school Drive access denied" });
    }
    if (!schoolId) {
      return res.status(400).json({ success: false, error: "schoolId is required" });
    }

    const rawInput = String(req.body?.driveFolderUrl || req.body?.rootFolderId || "").trim();
    let targetFolderId = rawInput ? extractDriveFolderId(rawInput) : null;

    if (!targetFolderId) {
      const [school] = await db
        .select({
          driveRootFolderId: schoolsTable.driveRootFolderId,
        })
        .from(schoolsTable)
        .where(eq(schoolsTable.id, schoolId))
        .limit(1);
      targetFolderId = school?.driveRootFolderId || null;
    }

    if (!targetFolderId) {
      return res.status(400).json({
        success: false,
        error: "กรุณาระบุลิงก์โฟลเดอร์ Google Drive ของโรงเรียนก่อนทดสอบการเชื่อมต่อ",
      });
    }

    const result = await testFolderAccess(targetFolderId);
    return res.status(200).json({
      success: true,
      rootFolderId: targetFolderId,
      folderName: result.folderName,
    });
  } catch (err) {
    const message =
      err instanceof Error
        ? err.message
        : "ไม่สามารถเข้าถึงโฟลเดอร์ Google Drive ได้ กรุณาตรวจสอบสิทธิ์ผู้แก้ไข (Editor)";
    return res.status(400).json({ success: false, error: message });
  }
});

/**
 * POST /api/school/drive-backup
 * Uploads a lightweight UTF-8 .csv or .txt backup file into Backups/<subFolder>
 * inside the school's shared Google Drive folder via Google Apps Script.
 */
router.post("/school/drive-backup", requireSchoolAdmin, async (req: AdminAuthRequest, res) => {
  try {
    const { schoolId, crossSchool } = resolveSchoolId(req);
    if (crossSchool) {
      return res.status(403).json({ success: false, error: "Forbidden: Cross-school Drive backup denied" });
    }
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
        driveRootFolderId: schoolsTable.driveRootFolderId,
      })
      .from(schoolsTable)
      .where(eq(schoolsTable.id, schoolId))
      .limit(1);

    if (!school?.driveRootFolderId) {
      return res.status(400).json({
        success: false,
        error: "Google Drive is not configured for this school",
      });
    }

    const backupRootId = await createFolder(schoolId, "Backups", school.driveRootFolderId);
    const targetFolderId = rawSubFolder
      ? await createFolder(schoolId, rawSubFolder, backupRootId)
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
