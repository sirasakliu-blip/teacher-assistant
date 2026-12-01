import crypto from "node:crypto";
import { Router, type IRouter } from "express";
import { eq } from "drizzle-orm";
import { db, coursesTable, schoolsTable } from "@workspace/db";
import { createFolder, formatCourseFolderName, trashFolder } from "../lib/googleDrive";

const router: IRouter = Router();

router.post("/courses", async (req, res) => {
  try {
    const role = String(req.headers["x-user-role"] || "").toLowerCase();
    if (role !== "admin" && role !== "teacher" && role !== "dev") {
      return res.status(403).json({ error: "Forbidden: Teacher or Admin role required" });
    }

    const {
      id,
      schoolId,
      courseCode,
      courseName,
      name,
      gradeLevel,
      teacherId,
      credits,
      academicYear,
      semester,
    } = req.body ?? {};
    const resolvedName = String(courseName ?? name ?? "").trim();
    const resolvedCode = String(courseCode ?? "").trim();
    const headerSchoolId = String(req.headers["x-school-id"] || "").trim();
    const bodySchoolId = String(schoolId ?? "").trim();
    const resolvedSchoolId = headerSchoolId || bodySchoolId;

    if (headerSchoolId && bodySchoolId && headerSchoolId !== bodySchoolId) {
      return res.status(403).json({ error: "Forbidden: Cross-school course creation denied" });
    }

    if (!resolvedSchoolId || !resolvedName) {
      return res.status(400).json({ error: "schoolId and courseName are required" });
    }

    const parsedCredits = credits !== undefined && credits !== null ? Number(credits) : 1.0;
    if (!Number.isFinite(parsedCredits) || parsedCredits <= 0) {
      return res.status(400).json({ error: "credits must be a positive number" });
    }

    const [school] = await db
      .select({
        id: schoolsTable.id,
        driveRootFolderId: schoolsTable.driveRootFolderId,
      })
      .from(schoolsTable)
      .where(eq(schoolsTable.id, resolvedSchoolId))
      .limit(1);

    if (!school) {
      return res.status(404).json({ error: "School not found" });
    }

    let driveFolderId: string | null = null;
    if (school?.driveRootFolderId) {
      const folderName = formatCourseFolderName(resolvedName, {
        courseCode: resolvedCode || undefined,
        academicYear: academicYear ? String(academicYear) : undefined,
        semester: semester ? String(semester) : undefined,
      });
      driveFolderId = await createFolder(resolvedSchoolId, folderName, school.driveRootFolderId);
    }

    const courseId = String(id || crypto.randomUUID());
    const [created] = await db
      .insert(coursesTable)
      .values({
        id: courseId,
        schoolId: resolvedSchoolId,
        name: resolvedName,
        gradeLevel: gradeLevel ? String(gradeLevel) : null,
        credits: parsedCredits,
        teacherId: teacherId ? String(teacherId) : null,
        driveFolderId,
      })
      .returning();

    return res.status(201).json(created);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to create course";
    return res.status(500).json({ error: message });
  }
});

router.delete("/courses/:courseId", async (req, res) => {
  try {
    const role = String(req.headers["x-user-role"] || "").toLowerCase();
    if (role !== "admin" && role !== "teacher" && role !== "dev") {
      return res.status(403).json({ error: "Forbidden: Teacher or Admin role required" });
    }

    const courseId = String(req.params.courseId || "").trim();
    const headerSchoolId = String(req.headers["x-school-id"] || "").trim();
    if (!headerSchoolId) {
      return res.status(400).json({ error: "x-school-id header is required" });
    }

    const [course] = await db
      .select({
        id: coursesTable.id,
        schoolId: coursesTable.schoolId,
        driveFolderId: coursesTable.driveFolderId,
      })
      .from(coursesTable)
      .where(eq(coursesTable.id, courseId))
      .limit(1);

    if (!course) {
      return res.status(404).json({ error: "Course not found" });
    }

    if (course.schoolId !== headerSchoolId) {
      return res.status(403).json({ error: "Forbidden: Cross-school course deletion denied" });
    }

    if (course.driveFolderId) {
      await trashFolder(course.schoolId, course.driveFolderId);
    }

    await db.delete(coursesTable).where(eq(coursesTable.id, courseId));

    return res.status(200).json({ deleted: true, id: courseId });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to delete course";
    return res.status(500).json({ error: message });
  }
});

export default router;
