import crypto from "node:crypto";
import { Router, type IRouter, type Request } from "express";
import { eq } from "drizzle-orm";
import { db, assignmentsTable, coursesTable, submissionsTable } from "@workspace/db";
import { createFolder, uploadFile } from "../lib/googleDrive";

const router: IRouter = Router();

interface ParsedMultipartFile {
  fileName: string;
  mimeType: string;
  buffer: Buffer;
}

interface ParsedMultipartResult {
  fields: Record<string, string>;
  file: ParsedMultipartFile | null;
}

function readRawBodyBuffer(req: Request, maxBytes = 20 * 1024 * 1024): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let total = 0;
    let settled = false;

    req.on("data", (chunk: Buffer) => {
      if (settled) return;
      total += chunk.length;
      if (total > maxBytes) {
        settled = true;
        reject(new Error("Uploaded file exceeds maximum allowed size (20 MB)"));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      if (settled) return;
      settled = true;
      resolve(Buffer.concat(chunks));
    });
    req.on("error", (err) => {
      if (settled) return;
      settled = true;
      reject(err);
    });
  });
}

function parseMultipartInMemory(body: Buffer, contentType: string): ParsedMultipartResult {
  const boundaryMatch = contentType.match(/boundary=(?:"([^"]+)"|([^;\s]+))/i);
  if (!boundaryMatch) {
    throw new Error("Missing multipart boundary");
  }
  const boundary = `--${boundaryMatch[1] || boundaryMatch[2]}`;
  const boundaryBuf = Buffer.from(boundary, "utf8");
  const headerSep = Buffer.from("\r\n\r\n", "utf8");

  const fields: Record<string, string> = {};
  let file: ParsedMultipartFile | null = null;

  let pos = body.indexOf(boundaryBuf);
  while (pos !== -1) {
    const partStart = pos + boundaryBuf.length;
    if (body.subarray(partStart, partStart + 2).toString("utf8") === "--") {
      break;
    }
    const nextPos = body.indexOf(boundaryBuf, partStart);
    if (nextPos === -1) break;

    // Trim leading \r\n and trailing \r\n
    let part = body.subarray(partStart, nextPos);
    if (part.subarray(0, 2).toString("utf8") === "\r\n") {
      part = part.subarray(2);
    }
    if (part.subarray(part.length - 2).toString("utf8") === "\r\n") {
      part = part.subarray(0, part.length - 2);
    }

    const sepIdx = part.indexOf(headerSep);
    if (sepIdx !== -1) {
      const headersRaw = part.subarray(0, sepIdx).toString("utf8");
      const contentBuf = part.subarray(sepIdx + 4);
      const nameMatch = headersRaw.match(/name="([^"]+)"/i);
      const filenameMatch = headersRaw.match(/filename="([^"]*)"/i);
      const typeMatch = headersRaw.match(/content-type:\s*([^\r\n]+)/i);

      if (filenameMatch && filenameMatch[1] && !file) {
        file = {
          fileName: filenameMatch[1],
          mimeType: typeMatch ? typeMatch[1].trim() : "application/octet-stream",
          buffer: contentBuf,
        };
      } else if (nameMatch) {
        fields[nameMatch[1]] = contentBuf.toString("utf8");
      }
    }

    pos = nextPos;
  }

  return { fields, file };
}

router.post("/assignments", async (req, res) => {
  try {
    const role = String(req.headers["x-user-role"] || "").toLowerCase();
    if (role && role !== "admin" && role !== "teacher") {
      return res.status(403).json({ error: "Forbidden: Teacher or Admin role required" });
    }

    const { id, courseId, title, description, dueDate, maxScore } = req.body ?? {};
    const resolvedCourseId = String(courseId ?? "").trim();
    const resolvedTitle = String(title ?? "").trim();
    const headerSchoolId = String(req.headers["x-school-id"] || "").trim();

    if (!resolvedCourseId || !resolvedTitle) {
      return res.status(400).json({ error: "courseId and title are required" });
    }

    const parsedMaxScore =
      maxScore !== undefined && maxScore !== null ? Number(maxScore) : 100;
    if (!Number.isFinite(parsedMaxScore) || parsedMaxScore <= 0) {
      return res.status(400).json({ error: "maxScore must be a positive number" });
    }

    const [course] = await db
      .select({
        id: coursesTable.id,
        schoolId: coursesTable.schoolId,
        driveFolderId: coursesTable.driveFolderId,
      })
      .from(coursesTable)
      .where(eq(coursesTable.id, resolvedCourseId))
      .limit(1);

    if (!course) {
      return res.status(404).json({ error: "Parent course not found" });
    }

    if (headerSchoolId && course.schoolId !== headerSchoolId) {
      return res.status(403).json({ error: "Forbidden: Cross-school assignment creation denied" });
    }

    let driveFolderId: string | null = null;
    if (course.driveFolderId) {
      driveFolderId = await createFolder(course.schoolId, resolvedTitle, course.driveFolderId);
    }

    const assignmentId = String(id || crypto.randomUUID());
    const [created] = await db
      .insert(assignmentsTable)
      .values({
        id: assignmentId,
        courseId: resolvedCourseId,
        title: resolvedTitle,
        description: description ? String(description) : null,
        dueDate: dueDate ? String(dueDate) : null,
        maxScore: Math.round(parsedMaxScore),
        driveFolderId,
      })
      .returning();

    return res.status(201).json(created);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to create assignment";
    return res.status(500).json({ error: message });
  }
});

router.post("/assignments/:assignmentId/submissions", async (req, res) => {
  try {
    const role = String(req.headers["x-user-role"] || "").toLowerCase();
    if (role && role !== "student" && role !== "teacher" && role !== "admin") {
      return res.status(403).json({ error: "Forbidden: Student, Teacher, or Admin role required" });
    }
    const { assignmentId } = req.params;
    const contentType = String(req.headers["content-type"] || "");

    let studentId = "";
    let content: string | null = null;
    let fileBuffer: Buffer | null = null;
    let fileName = "";
    let mimeType = "application/octet-stream";

    if (contentType.toLowerCase().startsWith("multipart/form-data")) {
      const rawBody = await readRawBodyBuffer(req);
      const parsed = parseMultipartInMemory(rawBody, contentType);
      studentId = String(parsed.fields.studentId || "").trim();
      content = parsed.fields.content ? String(parsed.fields.content) : null;
      if (parsed.file && parsed.file.buffer.length > 0) {
        fileBuffer = parsed.file.buffer;
        fileName = parsed.file.fileName;
        mimeType = parsed.file.mimeType;
      }
    } else {
      const body = req.body ?? {};
      studentId = String(body.studentId ?? "").trim();
      content = body.content ? String(body.content) : null;
      if (body.fileBase64 && body.fileName) {
        const cleanBase64 = String(body.fileBase64).replace(/^data:[^;]+;base64,/, "");
        fileBuffer = Buffer.from(cleanBase64, "base64");
        fileName = String(body.fileName);
        mimeType = String(body.mimeType || "application/octet-stream");
      }
    }

    if (!studentId) {
      return res.status(400).json({ error: "studentId is required" });
    }

    const [row] = await db
      .select({
        assignmentId: assignmentsTable.id,
        assignmentDriveFolderId: assignmentsTable.driveFolderId,
        courseDriveFolderId: coursesTable.driveFolderId,
        schoolId: coursesTable.schoolId,
      })
      .from(assignmentsTable)
      .innerJoin(coursesTable, eq(assignmentsTable.courseId, coursesTable.id))
      .where(eq(assignmentsTable.id, assignmentId))
      .limit(1);

    if (!row) {
      return res.status(404).json({ error: "Assignment not found" });
    }

    const headerSchoolId = String(req.headers["x-school-id"] || "").trim();
    if (headerSchoolId && row.schoolId !== headerSchoolId) {
      return res.status(403).json({ error: "Forbidden: Cross-school submission denied" });
    }

    let driveFileId: string | null = null;
    let driveFileUrl: string | null = null;

    if (fileBuffer && fileName) {
      const targetFolderId = row.assignmentDriveFolderId || row.courseDriveFolderId || undefined;
      if (!targetFolderId) {
        return res.status(400).json({
          error: "Google Drive folder is not configured for this assignment",
        });
      }
      const uploaded = await uploadFile(
        row.schoolId,
        fileBuffer,
        fileName,
        mimeType,
        targetFolderId,
      );
      driveFileId = uploaded.fileId;
      driveFileUrl = uploaded.webViewLink;
    }

    const submissionId = crypto.randomUUID();
    const [created] = await db
      .insert(submissionsTable)
      .values({
        id: submissionId,
        assignmentId,
        studentId,
        content,
        driveFileId,
        driveFileUrl,
      })
      .returning();

    return res.status(201).json(created);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to submit assignment";
    return res.status(500).json({ error: message });
  }
});

export default router;
