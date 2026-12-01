import crypto from "node:crypto";
import { Router, type IRouter, type Request } from "express";
import { desc, eq } from "drizzle-orm";
import {
  db,
  assignmentsTable,
  courseGradeConfigsTable,
  coursesTable,
  schoolsTable,
  submissionsTable,
} from "@workspace/db";
import {
  createFolder,
  formatCourseFolderName,
  formatStudentSubmissionFileName,
  isMissingFolderError,
  uploadFile,
} from "../lib/googleDrive";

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
      const filenameStarMatch = headersRaw.match(/filename\*\s*=\s*(?:UTF-8''|utf-8'')([^;\r\n]+)/i);
      const filenameMatch = headersRaw.match(/filename="([^"]*)"/i);
      const typeMatch = headersRaw.match(/content-type:\s*([^\r\n]+)/i);

      let decodedFilename = "";
      if (filenameStarMatch?.[1]) {
        try {
          decodedFilename = decodeURIComponent(filenameStarMatch[1].trim());
        } catch {
          decodedFilename = filenameStarMatch[1].trim();
        }
      } else if (filenameMatch?.[1]) {
        decodedFilename = filenameMatch[1];
      }

      if (decodedFilename && !file) {
        file = {
          fileName: decodedFilename,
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

async function resolveCourseAcademicPeriod(
  courseId: string,
  requestedYear?: string | number | null,
  requestedSemester?: string | number | null,
): Promise<{ academicYear?: string | number; semester?: string | number }> {
  const yearStr =
    requestedYear !== undefined && requestedYear !== null ? String(requestedYear).trim() : "";
  const semStr =
    requestedSemester !== undefined && requestedSemester !== null
      ? String(requestedSemester).trim()
      : "";

  if (yearStr && semStr) {
    return { academicYear: yearStr, semester: semStr };
  }

  const [latestConfig] = await db
    .select({
      academicYear: courseGradeConfigsTable.academicYear,
      semester: courseGradeConfigsTable.semester,
    })
    .from(courseGradeConfigsTable)
    .where(eq(courseGradeConfigsTable.courseId, courseId))
    .orderBy(desc(courseGradeConfigsTable.updatedAt))
    .limit(1);

  return {
    academicYear: yearStr || latestConfig?.academicYear || undefined,
    semester: semStr || latestConfig?.semester || undefined,
  };
}

router.post("/assignments", async (req, res) => {
  try {
    const role = String(req.headers["x-user-role"] || "").toLowerCase();
    if (role !== "admin" && role !== "teacher" && role !== "dev") {
      return res.status(403).json({ error: "Forbidden: Teacher or Admin role required" });
    }

    const {
      id,
      courseId,
      courseCode,
      title,
      description,
      dueDate,
      maxScore,
      academicYear,
      semester,
      schoolId,
    } = req.body ?? {};
    const resolvedCourseId = String(courseId ?? "").trim();
    const resolvedCourseCode = String(courseCode ?? "").trim();
    const resolvedTitle = String(title ?? "").trim();
    const headerSchoolId = String(req.headers["x-school-id"] || "").trim();
    const bodySchoolId = String(schoolId ?? "").trim();
    const callerSchoolId = headerSchoolId || bodySchoolId;

    if (headerSchoolId && bodySchoolId && headerSchoolId !== bodySchoolId) {
      return res.status(403).json({ error: "Forbidden: Cross-school assignment creation denied" });
    }
    if (!callerSchoolId) {
      return res.status(400).json({ error: "x-school-id header or schoolId is required" });
    }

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
        name: coursesTable.name,
        schoolId: coursesTable.schoolId,
        driveFolderId: coursesTable.driveFolderId,
        schoolRootFolderId: schoolsTable.driveRootFolderId,
      })
      .from(coursesTable)
      .leftJoin(schoolsTable, eq(coursesTable.schoolId, schoolsTable.id))
      .where(eq(coursesTable.id, resolvedCourseId))
      .limit(1);

    if (!course) {
      return res.status(404).json({ error: "Parent course not found" });
    }

    if (course.schoolId !== callerSchoolId) {
      return res.status(403).json({ error: "Forbidden: Cross-school assignment creation denied" });
    }

    let driveFolderId: string | null = null;
    if (course.schoolRootFolderId) {
      const period = await resolveCourseAcademicPeriod(course.id, academicYear, semester);
      const courseFolderName = formatCourseFolderName(course.name, {
        courseCode: resolvedCourseCode || undefined,
        academicYear: period.academicYear,
        semester: period.semester,
      });

      let parentCourseFolderId = course.driveFolderId;
      if (!parentCourseFolderId) {
        parentCourseFolderId = await createFolder(
          course.schoolId,
          courseFolderName,
          course.schoolRootFolderId,
        );
        await db
          .update(coursesTable)
          .set({ driveFolderId: parentCourseFolderId, updatedAt: new Date() })
          .where(eq(coursesTable.id, course.id));
      }
      try {
        driveFolderId = await createFolder(course.schoolId, resolvedTitle, parentCourseFolderId);
      } catch (err) {
        if (isMissingFolderError(err)) {
          // Stale course folder ID after Drive reset: re-create [YYYY-S] course folder under current school rootFolderId
          parentCourseFolderId = await createFolder(
            course.schoolId,
            courseFolderName,
            course.schoolRootFolderId,
          );
          await db
            .update(coursesTable)
            .set({ driveFolderId: parentCourseFolderId, updatedAt: new Date() })
            .where(eq(coursesTable.id, course.id));
          driveFolderId = await createFolder(course.schoolId, resolvedTitle, parentCourseFolderId);
        } else {
          throw err;
        }
      }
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

const MAX_SUBMISSION_FILE_BYTES = 15 * 1024 * 1024; // 15 MB
const BLOCKED_VIDEO_EXT_RE = /\.(mp4|mov|avi|mkv|webm|wmv|flv)$/i;
const ALLOWED_SUBMISSION_EXT_RE = /\.(pdf|doc|docx|xls|xlsx|ppt|pptx|jpg|jpeg|png|zip)$/i;

function isValidHttpUrl(value: string): boolean {
  try {
    const u = new URL(value);
    return u.protocol === "http:" || u.protocol === "https:";
  } catch {
    return false;
  }
}

router.post("/assignments/:assignmentId/submissions", async (req, res) => {
  try {
    const role = String(req.headers["x-user-role"] || "").toLowerCase();
    if (role !== "student" && role !== "teacher" && role !== "admin" && role !== "dev") {
      return res.status(403).json({ error: "Forbidden: Student, Teacher, or Admin role required" });
    }
    const assignmentId = String(req.params.assignmentId || "").trim();
    const contentType = String(req.headers["content-type"] || "");

    let studentId = "";
    let payloadSchoolId = "";
    let studentCode: string | null = null;
    let studentFirstName: string | null = null;
    let studentLastName: string | null = null;
    let requestedAcademicYear: string | null = null;
    let requestedSemester: string | null = null;
    let requestedCourseCode: string | null = null;
    let content: string | null = null;
    let externalLink: string | null = null;
    let requestedType: string = "";
    let fileBuffer: Buffer | null = null;
    let fileName = "";
    let mimeType = "application/octet-stream";

    if (contentType.toLowerCase().startsWith("multipart/form-data")) {
      let rawBody: Buffer;
      try {
        rawBody = await readRawBodyBuffer(req, MAX_SUBMISSION_FILE_BYTES + 1024 * 1024);
      } catch (sizeErr) {
        const msg = sizeErr instanceof Error ? sizeErr.message : "";
        if (/exceeds maximum/i.test(msg)) {
          return res.status(400).json({ error: "ขนาดไฟล์เกินกำหนด (สูงสุดไม่เกิน 15 MB)" });
        }
        throw sizeErr;
      }
      const parsed = parseMultipartInMemory(rawBody, contentType);
      studentId = String(parsed.fields.studentId || "").trim();
      payloadSchoolId = String(parsed.fields.schoolId || "").trim();
      studentCode = parsed.fields.studentCode ? String(parsed.fields.studentCode).trim() : null;
      studentFirstName = parsed.fields.studentFirstName
        ? String(parsed.fields.studentFirstName).trim()
        : null;
      studentLastName = parsed.fields.studentLastName
        ? String(parsed.fields.studentLastName).trim()
        : null;
      if (!studentFirstName && !studentLastName && parsed.fields.studentName) {
        const parts = String(parsed.fields.studentName).trim().split(/\s+/);
        studentFirstName = parts[0] || null;
        studentLastName = parts.slice(1).join(" ") || null;
      }
      requestedAcademicYear = parsed.fields.academicYear
        ? String(parsed.fields.academicYear).trim()
        : null;
      requestedSemester = parsed.fields.semester ? String(parsed.fields.semester).trim() : null;
      requestedCourseCode = parsed.fields.courseCode
        ? String(parsed.fields.courseCode).trim()
        : null;
      content = parsed.fields.content ? String(parsed.fields.content) : null;
      externalLink = parsed.fields.externalLink ? String(parsed.fields.externalLink).trim() : null;
      requestedType = String(parsed.fields.submissionType || "").trim().toLowerCase();
      if (parsed.file && parsed.file.buffer.length > 0) {
        fileBuffer = parsed.file.buffer;
        fileName = parsed.file.fileName;
        mimeType = parsed.file.mimeType;
      }
    } else {
      const body = req.body ?? {};
      studentId = String(body.studentId ?? "").trim();
      payloadSchoolId = String(body.schoolId ?? "").trim();
      studentCode = body.studentCode ? String(body.studentCode).trim() : null;
      studentFirstName = body.studentFirstName ? String(body.studentFirstName).trim() : null;
      studentLastName = body.studentLastName ? String(body.studentLastName).trim() : null;
      if (!studentFirstName && !studentLastName && body.studentName) {
        const parts = String(body.studentName).trim().split(/\s+/);
        studentFirstName = parts[0] || null;
        studentLastName = parts.slice(1).join(" ") || null;
      }
      requestedAcademicYear = body.academicYear ? String(body.academicYear).trim() : null;
      requestedSemester = body.semester ? String(body.semester).trim() : null;
      requestedCourseCode = body.courseCode ? String(body.courseCode).trim() : null;
      content = body.content ? String(body.content) : null;
      externalLink = body.externalLink ? String(body.externalLink).trim() : null;
      requestedType = String(body.submissionType ?? "").trim().toLowerCase();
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

    const headerSchoolId = String(req.headers["x-school-id"] || "").trim();
    if (headerSchoolId && payloadSchoolId && headerSchoolId !== payloadSchoolId) {
      return res.status(403).json({ error: "Forbidden: Cross-school submission denied" });
    }
    const callerSchoolId = headerSchoolId || payloadSchoolId;
    if (!callerSchoolId) {
      return res.status(400).json({ error: "x-school-id header or schoolId is required" });
    }

    // Validate file upload constraints (strictly block video files & enforce 15 MB limit)
    if (fileBuffer && fileName) {
      if (mimeType.toLowerCase().startsWith("video/") || BLOCKED_VIDEO_EXT_RE.test(fileName)) {
        return res.status(400).json({
          error: "ระบบไม่อนุญาตให้อัปโหลดไฟล์วิดีโอโดยตรง กรุณาส่งเป็นลิงก์วิดีโอ (URL) แทน",
        });
      }
      if (!ALLOWED_SUBMISSION_EXT_RE.test(fileName)) {
        return res.status(400).json({
          error: "รองรับเฉพาะไฟล์เอกสารและรูปภาพ (.pdf, .doc, .docx, .xls, .xlsx, .ppt, .pptx, .jpg, .jpeg, .png, .zip) เท่านั้น",
        });
      }
      if (fileBuffer.length > MAX_SUBMISSION_FILE_BYTES) {
        return res.status(400).json({
          error: "ขนาดไฟล์เกินกำหนด (สูงสุดไม่เกิน 15 MB)",
        });
      }
    }

    if (externalLink && !isValidHttpUrl(externalLink)) {
      return res.status(400).json({
        error: "กรุณาระบุลิงก์ URL ที่ถูกต้อง (ขึ้นต้นด้วย http:// หรือ https://)",
      });
    }

    const isLinkSubmission =
      requestedType === "link" || (!fileBuffer && Boolean(externalLink));

    if (isLinkSubmission && !externalLink) {
      return res.status(400).json({
        error: "กรุณาระบุลิงก์งานหรือคลิปวิดีโอ (URL) ก่อนส่งงาน",
      });
    }
    if (!isLinkSubmission && !fileBuffer && !content) {
      return res.status(400).json({
        error: "กรุณาแนบไฟล์เอกสาร รูปภาพ หรือระบุรายละเอียดงานก่อนส่งงาน",
      });
    }

    const [row] = await db
      .select({
        assignmentId: assignmentsTable.id,
        assignmentTitle: assignmentsTable.title,
        assignmentDriveFolderId: assignmentsTable.driveFolderId,
        courseId: coursesTable.id,
        courseName: coursesTable.name,
        courseDriveFolderId: coursesTable.driveFolderId,
        schoolId: coursesTable.schoolId,
        schoolRootFolderId: schoolsTable.driveRootFolderId,
      })
      .from(assignmentsTable)
      .innerJoin(coursesTable, eq(assignmentsTable.courseId, coursesTable.id))
      .leftJoin(schoolsTable, eq(coursesTable.schoolId, schoolsTable.id))
      .where(eq(assignmentsTable.id, assignmentId))
      .limit(1);

    if (!row) {
      return res.status(404).json({ error: "Assignment not found" });
    }

    if (row.schoolId !== callerSchoolId) {
      return res.status(403).json({ error: "Forbidden: Cross-school submission denied" });
    }

    let driveFileId: string | null = null;
    let driveFileUrl: string | null = null;
    let fileUrl: string | null = null;

    if (!isLinkSubmission && fileBuffer && fileName) {
      const period = await resolveCourseAcademicPeriod(
        row.courseId,
        requestedAcademicYear,
        requestedSemester,
      );
      const courseFolderName = formatCourseFolderName(row.courseName, {
        courseCode: requestedCourseCode || undefined,
        academicYear: period.academicYear,
        semester: period.semester,
      });
      const driveUploadFileName = formatStudentSubmissionFileName(fileName, {
        academicYear: period.academicYear,
        semester: period.semester,
        studentCode,
        studentId,
        studentFirstName,
        studentLastName,
      });

      const rebuildAssignmentFolder = async (rootFolderId: string): Promise<string> => {
        const recreatedCourseFolder = await createFolder(
          row.schoolId,
          courseFolderName,
          rootFolderId,
        );
        await db
          .update(coursesTable)
          .set({ driveFolderId: recreatedCourseFolder, updatedAt: new Date() })
          .where(eq(coursesTable.id, row.courseId));
        const recreatedAssignmentFolder = await createFolder(
          row.schoolId,
          row.assignmentTitle,
          recreatedCourseFolder,
        );
        await db
          .update(assignmentsTable)
          .set({ driveFolderId: recreatedAssignmentFolder, updatedAt: new Date() })
          .where(eq(assignmentsTable.id, row.assignmentId));
        return recreatedAssignmentFolder;
      };

      let targetFolderId = row.assignmentDriveFolderId || undefined;
      if (!targetFolderId && row.schoolRootFolderId) {
        if (row.courseDriveFolderId) {
          try {
            targetFolderId = await createFolder(
              row.schoolId,
              row.assignmentTitle,
              row.courseDriveFolderId,
            );
            await db
              .update(assignmentsTable)
              .set({ driveFolderId: targetFolderId, updatedAt: new Date() })
              .where(eq(assignmentsTable.id, row.assignmentId));
          } catch (err) {
            if (isMissingFolderError(err)) {
              targetFolderId = await rebuildAssignmentFolder(row.schoolRootFolderId);
            } else {
              throw err;
            }
          }
        } else {
          targetFolderId = await rebuildAssignmentFolder(row.schoolRootFolderId);
        }
      }
      if (!targetFolderId) {
        return res.status(400).json({
          error: "Google Drive folder is not configured for this assignment",
        });
      }

      let uploaded: { fileId: string; webViewLink: string };
      try {
        uploaded = await uploadFile(
          row.schoolId,
          fileBuffer,
          driveUploadFileName,
          mimeType,
          targetFolderId,
        );
      } catch (err) {
        if (isMissingFolderError(err) && row.schoolRootFolderId) {
          // Stale folder ID: rebuild [YYYY-S] course + assignment folder under current school rootFolderId and retry upload
          const recreatedAssignmentFolder = await rebuildAssignmentFolder(row.schoolRootFolderId);
          uploaded = await uploadFile(
            row.schoolId,
            fileBuffer,
            driveUploadFileName,
            mimeType,
            recreatedAssignmentFolder,
          );
        } else {
          throw err;
        }
      }
      driveFileId = uploaded.fileId;
      driveFileUrl = uploaded.webViewLink;
      fileUrl = uploaded.webViewLink;
    }

    const submissionType: "file" | "link" = isLinkSubmission ? "link" : "file";
    const submissionId = crypto.randomUUID();
    const [created] = await db
      .insert(submissionsTable)
      .values({
        id: submissionId,
        assignmentId,
        studentId,
        submissionType,
        content,
        fileUrl,
        externalLink: isLinkSubmission ? externalLink : null,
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
