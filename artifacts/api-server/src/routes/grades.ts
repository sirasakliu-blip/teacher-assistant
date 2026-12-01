import crypto from "node:crypto";
import { Router, type IRouter, type Request, type Response, type NextFunction } from "express";
import { and, eq, inArray } from "drizzle-orm";
import {
  db,
  assignmentsTable,
  courseGradeConfigsTable,
  coursesTable,
  studentGradesTable,
  submissionsTable,
} from "@workspace/db";

const router: IRouter = Router();

type ThaiGrade = "4" | "3.5" | "3" | "2.5" | "2" | "1.5" | "1" | "0" | "ร" | "มส";

const NUMERIC_GRADE_VALUES: Record<string, number> = {
  "4": 4.0,
  "3.5": 3.5,
  "3": 3.0,
  "2.5": 2.5,
  "2": 2.0,
  "1.5": 1.5,
  "1": 1.0,
  "0": 0.0,
};

function mapScoreToThaiGrade(totalScore: number): ThaiGrade {
  const rounded = Math.round(totalScore);
  if (rounded >= 80) return "4";
  if (rounded >= 75) return "3.5";
  if (rounded >= 70) return "3";
  if (rounded >= 65) return "2.5";
  if (rounded >= 60) return "2";
  if (rounded >= 55) return "1.5";
  if (rounded >= 50) return "1";
  return "0";
}

function clampScore(value: number, max: number): number {
  if (!Number.isFinite(value) || value < 0) return 0;
  if (value > max) return max;
  return Math.round(value * 100) / 100;
}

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

router.post("/courses/:courseId/grades/calculate", async (req: AdminAuthRequest, res) => {
  try {
    const role = String(req.user?.role || req.headers["x-user-role"] || "").toLowerCase();
    if (role !== "admin" && role !== "teacher" && role !== "dev") {
      return res.status(403).json({ error: "Forbidden: Teacher or Admin role required" });
    }

    const courseId = String(req.params.courseId || "").trim();
    const body = req.body ?? {};
    const studentId = String(body.studentId ?? "").trim();
    const academicYear = String(body.academicYear ?? "").trim();
    const semester = String(body.semester ?? "").trim();
    const headerSchoolId = String(req.user?.schoolId || req.headers["x-school-id"] || "").trim();
    const bodySchoolId = String(body.schoolId ?? "").trim();

    if (headerSchoolId && bodySchoolId && headerSchoolId !== bodySchoolId) {
      return res.status(403).json({ error: "Forbidden: Cross-school grade access denied" });
    }
    const callerSchoolId = headerSchoolId || bodySchoolId;
    if (!callerSchoolId) {
      return res.status(400).json({ error: "x-school-id header or schoolId is required" });
    }

    if (!studentId || !academicYear || !semester) {
      return res.status(400).json({
        error: "studentId, academicYear, and semester are required",
      });
    }

    const [course] = await db
      .select({ id: coursesTable.id, schoolId: coursesTable.schoolId })
      .from(coursesTable)
      .where(eq(coursesTable.id, courseId))
      .limit(1);

    if (!course) {
      return res.status(404).json({ error: "Course not found" });
    }

    if (course.schoolId !== callerSchoolId) {
      return res.status(403).json({ error: "Forbidden: Cross-school grade access denied" });
    }

    // Load or initialize course grade config
    let [config] = await db
      .select()
      .from(courseGradeConfigsTable)
      .where(
        and(
          eq(courseGradeConfigsTable.courseId, courseId),
          eq(courseGradeConfigsTable.academicYear, academicYear),
          eq(courseGradeConfigsTable.semester, semester),
        ),
      )
      .limit(1);

    if (!config) {
      const fW = Number(body.formativeWeight ?? 70);
      const mW = Number(body.midtermWeight ?? 15);
      const fnW = Number(body.finalWeight ?? 15);
      if (
        !Number.isFinite(fW) ||
        !Number.isFinite(mW) ||
        !Number.isFinite(fnW) ||
        fW < 0 ||
        mW < 0 ||
        fnW < 0 ||
        Math.round((fW + mW + fnW) * 100) / 100 !== 100
      ) {
        return res.status(400).json({
          error: "formativeWeight, midtermWeight, and finalWeight must sum to 100",
        });
      }
      const [inserted] = await db
        .insert(courseGradeConfigsTable)
        .values({
          id: crypto.randomUUID(),
          courseId,
          academicYear,
          semester,
          formativeWeight: fW,
          midtermWeight: mW,
          finalWeight: fnW,
          isLocked: false,
        })
        .returning();
      config = inserted;
    }

    if (config.isLocked) {
      return res.status(423).json({
        error: `Grades are locked for academicYear ${academicYear} semester ${semester}`,
      });
    }

    const [existingGrade] = await db
      .select()
      .from(studentGradesTable)
      .where(
        and(
          eq(studentGradesTable.studentId, studentId),
          eq(studentGradesTable.courseId, courseId),
          eq(studentGradesTable.academicYear, academicYear),
          eq(studentGradesTable.semester, semester),
        ),
      )
      .limit(1);

    if (existingGrade?.status === "locked") {
      return res.status(423).json({ error: "This student grade record is locked" });
    }

    // Compute formativeScore from course assignments unless manually overridden
    let formativeScore: number;
    if (body.formativeScore !== undefined && body.formativeScore !== null) {
      formativeScore = clampScore(Number(body.formativeScore), config.formativeWeight);
    } else {
      const assignments = await db
        .select({ id: assignmentsTable.id, maxScore: assignmentsTable.maxScore })
        .from(assignmentsTable)
        .where(eq(assignmentsTable.courseId, courseId));

      if (assignments.length === 0) {
        formativeScore = existingGrade ? existingGrade.formativeScore : 0;
      } else {
        const assignmentIds = assignments.map((a) => a.id);
        const submissions = await db
          .select({
            assignmentId: submissionsTable.assignmentId,
            score: submissionsTable.score,
          })
          .from(submissionsTable)
          .where(
            and(
              eq(submissionsTable.studentId, studentId),
              inArray(submissionsTable.assignmentId, assignmentIds),
            ),
          );

        const scoreByAssignment = new Map<string, number>();
        for (const sub of submissions) {
          if (sub.score !== null && sub.score !== undefined) {
            const prev = scoreByAssignment.get(sub.assignmentId);
            scoreByAssignment.set(
              sub.assignmentId,
              prev === undefined ? sub.score : Math.max(prev, sub.score),
            );
          }
        }

        let earned = 0;
        let possible = 0;
        for (const a of assignments) {
          possible += a.maxScore || 0;
          earned += scoreByAssignment.get(a.id) ?? 0;
        }

        const ratio = possible > 0 ? earned / possible : 0;
        formativeScore = clampScore(ratio * config.formativeWeight, config.formativeWeight);
      }
    }

    const midtermScore =
      body.midtermScore !== undefined && body.midtermScore !== null
        ? clampScore(Number(body.midtermScore), config.midtermWeight)
        : (existingGrade?.midtermScore ?? 0);

    const finalScore =
      body.finalScore !== undefined && body.finalScore !== null
        ? clampScore(Number(body.finalScore), config.finalWeight)
        : (existingGrade?.finalScore ?? 0);

    const totalScore = clampScore(formativeScore + midtermScore + finalScore, 100);

    const overrideGrade = body.gradeOverride ? String(body.gradeOverride).trim() : "";
    const grade: ThaiGrade =
      overrideGrade === "ร" || overrideGrade === "มส"
        ? overrideGrade
        : mapScoreToThaiGrade(totalScore);

    const status =
      body.status === "published" || body.status === "draft" ? body.status : existingGrade?.status || "draft";

    let saved;
    if (existingGrade) {
      const [updated] = await db
        .update(studentGradesTable)
        .set({
          formativeScore,
          midtermScore,
          finalScore,
          totalScore,
          grade,
          status,
          updatedAt: new Date(),
        })
        .where(eq(studentGradesTable.id, existingGrade.id))
        .returning();
      saved = updated;
    } else {
      const [inserted] = await db
        .insert(studentGradesTable)
        .values({
          id: crypto.randomUUID(),
          studentId,
          courseId,
          academicYear,
          semester,
          formativeScore,
          midtermScore,
          finalScore,
          totalScore,
          grade,
          status,
        })
        .returning();
      saved = inserted;
    }

    return res.status(200).json(saved);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to calculate student grade";
    return res.status(500).json({ error: message });
  }
});

router.get("/students/:studentId/transcript", async (req: AdminAuthRequest, res) => {
  try {
    const studentId = String(req.params.studentId || "").trim();
    const authSchoolId = String(req.user?.schoolId || req.headers["x-school-id"] || "").trim();
    const querySchoolId = String(req.query?.schoolId || "").trim();

    if (authSchoolId && querySchoolId && authSchoolId !== querySchoolId) {
      return res.status(403).json({ error: "Forbidden: Cross-school transcript access denied" });
    }
    const schoolId = authSchoolId || querySchoolId;
    if (!schoolId) {
      return res.status(400).json({ error: "schoolId is required" });
    }

    const rows = await db
      .select({
        id: studentGradesTable.id,
        courseId: studentGradesTable.courseId,
        courseName: coursesTable.name,
        gradeLevel: coursesTable.gradeLevel,
        credits: coursesTable.credits,
        academicYear: studentGradesTable.academicYear,
        semester: studentGradesTable.semester,
        formativeScore: studentGradesTable.formativeScore,
        midtermScore: studentGradesTable.midtermScore,
        finalScore: studentGradesTable.finalScore,
        totalScore: studentGradesTable.totalScore,
        grade: studentGradesTable.grade,
        status: studentGradesTable.status,
      })
      .from(studentGradesTable)
      .innerJoin(coursesTable, eq(studentGradesTable.courseId, coursesTable.id))
      .where(
        and(
          eq(studentGradesTable.studentId, studentId),
          eq(coursesTable.schoolId, schoolId),
        ),
      );

    const termMap = new Map<
      string,
      {
        academicYear: string;
        semester: string;
        courses: typeof rows;
        termCredits: number;
        termWeightedPoints: number;
      }
    >();

    let totalCumulativeCredits = 0;
    let totalCumulativePoints = 0;

    for (const row of rows) {
      const key = `${row.academicYear}__${row.semester}`;
      if (!termMap.has(key)) {
        termMap.set(key, {
          academicYear: row.academicYear,
          semester: row.semester,
          courses: [],
          termCredits: 0,
          termWeightedPoints: 0,
        });
      }
      const term = termMap.get(key)!;
      term.courses.push(row);

      if (row.grade in NUMERIC_GRADE_VALUES) {
        const gp = NUMERIC_GRADE_VALUES[row.grade];
        const cr = Number(row.credits) || 0;
        term.termCredits += cr;
        term.termWeightedPoints += gp * cr;
        totalCumulativeCredits += cr;
        totalCumulativePoints += gp * cr;
      }
    }

    const terms = Array.from(termMap.values())
      .sort((a, b) => {
        const y = a.academicYear.localeCompare(b.academicYear);
        return y !== 0 ? y : a.semester.localeCompare(b.semester);
      })
      .map((t) => ({
        academicYear: t.academicYear,
        semester: t.semester,
        gpa:
          t.termCredits > 0
            ? Math.round((t.termWeightedPoints / t.termCredits) * 100) / 100
            : 0,
        totalCredits: t.termCredits,
        courses: t.courses,
      }));

    const gpax =
      totalCumulativeCredits > 0
        ? Math.round((totalCumulativePoints / totalCumulativeCredits) * 100) / 100
        : 0;

    return res.status(200).json({
      studentId,
      gpax,
      totalCredits: totalCumulativeCredits,
      terms,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to load student transcript";
    return res.status(500).json({ error: message });
  }
});

router.post("/school/grades/lock", requireSchoolAdmin, async (req: AdminAuthRequest, res) => {
  try {
    const authSchoolId = String(req.user?.schoolId || req.headers["x-school-id"] || "").trim();
    const bodySchoolId = String(req.body?.schoolId || "").trim();
    if (authSchoolId && bodySchoolId && authSchoolId !== bodySchoolId) {
      return res.status(403).json({ error: "Forbidden: Cross-school grade lock denied" });
    }
    const schoolId = authSchoolId || bodySchoolId;
    const academicYear = String(req.body?.academicYear ?? "").trim();
    const semester = String(req.body?.semester ?? "").trim();
    const isLocked = Boolean(req.body?.isLocked ?? true);

    if (!schoolId || !academicYear || !semester) {
      return res.status(400).json({
        error: "schoolId, academicYear, and semester are required",
      });
    }

    const schoolCourses = await db
      .select({ id: coursesTable.id })
      .from(coursesTable)
      .where(eq(coursesTable.schoolId, schoolId));

    const courseIds = schoolCourses.map((c) => c.id);
    if (courseIds.length === 0) {
      return res.status(200).json({
        success: true,
        academicYear,
        semester,
        isLocked,
        updatedCourses: 0,
      });
    }

    await db.transaction(async (tx) => {
      for (const cId of courseIds) {
        const [existing] = await tx
          .select({ id: courseGradeConfigsTable.id })
          .from(courseGradeConfigsTable)
          .where(
            and(
              eq(courseGradeConfigsTable.courseId, cId),
              eq(courseGradeConfigsTable.academicYear, academicYear),
              eq(courseGradeConfigsTable.semester, semester),
            ),
          )
          .limit(1);

        if (existing) {
          await tx
            .update(courseGradeConfigsTable)
            .set({ isLocked, updatedAt: new Date() })
            .where(eq(courseGradeConfigsTable.id, existing.id));
        } else {
          await tx.insert(courseGradeConfigsTable).values({
            id: crypto.randomUUID(),
            courseId: cId,
            academicYear,
            semester,
            formativeWeight: 70,
            midtermWeight: 15,
            finalWeight: 15,
            isLocked,
          });
        }
      }

      await tx
        .update(studentGradesTable)
        .set({
          status: isLocked ? "locked" : "published",
          updatedAt: new Date(),
        })
        .where(
          and(
            inArray(studentGradesTable.courseId, courseIds),
            eq(studentGradesTable.academicYear, academicYear),
            eq(studentGradesTable.semester, semester),
          ),
        );
    });

    return res.status(200).json({
      success: true,
      academicYear,
      semester,
      isLocked,
      updatedCourses: courseIds.length,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to update grade lock status";
    return res.status(500).json({ error: message });
  }
});

const PROMOTE_NEXT_GRADE: Record<string, string> = {
  "อ.2": "อ.3",
  "ป.1": "ป.2",
  "ป.2": "ป.3",
  "ป.3": "ป.4",
  "ป.4": "ป.5",
  "ป.5": "ป.6",
  "ป.6": "graduated_p6",
  "ม.1": "ม.2",
  "ม.2": "ม.3",
  "ม.3": "graduated_m3",
  "ม.4": "ม.5",
  "ม.5": "ม.6",
  "ม.6": "graduated",
  "ปวช.1": "ปวช.2",
  "ปวช.2": "ปวช.3",
  "ปวช.3": "graduated_vc3",
  "ปวส.1": "ปวส.2",
  "ปวส.2": "graduated_hd2",
};

const GRADUATING_BASE_GRADES = new Set(["ป.6", "ม.3", "ม.6", "ปวช.3", "ปวส.2"]);

router.post("/school/promote-students", requireSchoolAdmin, async (req: AdminAuthRequest, res) => {
  try {
    const authSchoolId = String(req.user?.schoolId || req.headers["x-school-id"] || "").trim();
    const bodySchoolId = String(req.body?.schoolId || "").trim();
    if (authSchoolId && bodySchoolId && authSchoolId !== bodySchoolId) {
      return res.status(403).json({ error: "Forbidden: Cross-school promotion denied" });
    }
    const schoolId = authSchoolId || bodySchoolId;
    const academicYear = String(req.body?.academicYear ?? "").trim();
    const excludeStudentIds = new Set<string>(
      Array.isArray(req.body?.excludeStudentIds)
        ? req.body.excludeStudentIds.map((id: unknown) => String(id))
        : [],
    );
    const inputStudents: Array<{ studentId: string; gradeLevel: string }> = Array.isArray(
      req.body?.students,
    )
      ? req.body.students
      : [];

    if (!schoolId || !academicYear) {
      return res.status(400).json({ error: "schoolId and academicYear are required" });
    }

    const result = await db.transaction(async (tx) => {
      const schoolCourses = await tx
        .select({ id: coursesTable.id })
        .from(coursesTable)
        .where(eq(coursesTable.schoolId, schoolId));

      const courseIds = schoolCourses.map((c) => c.id);
      const failingStudentIds = new Set<string>();

      if (courseIds.length > 0) {
        const gradeRows = await tx
          .select({
            studentId: studentGradesTable.studentId,
            grade: studentGradesTable.grade,
          })
          .from(studentGradesTable)
          .where(
            and(
              inArray(studentGradesTable.courseId, courseIds),
              eq(studentGradesTable.academicYear, academicYear),
            ),
          );

        for (const r of gradeRows) {
          if (r.grade === "0" || r.grade === "ร" || r.grade === "มส") {
            failingStudentIds.add(r.studentId);
          }
        }
      }

      const promotions = inputStudents.map((stu) => {
        const raw = String(stu.gradeLevel || "").trim();
        const [base, room] = raw.split("/");
        const isHeld =
          excludeStudentIds.has(stu.studentId) ||
          (GRADUATING_BASE_GRADES.has(base) && failingStudentIds.has(stu.studentId));
        if (isHeld) {
          const isGradGrade = GRADUATING_BASE_GRADES.has(base);
          return {
            studentId: stu.studentId,
            fromGrade: raw,
            toGrade: isGradGrade ? `ตกค้าง (เดิม ${raw})` : raw,
            status: isGradGrade ? "incomplete_curriculum" : "held",
          };
        }
        const nextBase = PROMOTE_NEXT_GRADE[base];
        const nextGrade = !nextBase
          ? raw
          : nextBase.startsWith("graduated")
            ? nextBase
            : room
              ? `${nextBase}/${room}`
              : nextBase;
        return {
          studentId: stu.studentId,
          fromGrade: raw,
          toGrade: nextGrade,
          status: nextBase?.startsWith("graduated") ? nextBase : "promoted",
        };
      });

      return {
        promotedCount: promotions.filter((p) => p.status === "promoted").length,
        graduatedCount: promotions.filter((p) => p.status.startsWith("graduated")).length,
        incompleteCount: promotions.filter((p) => p.status === "incomplete_curriculum").length,
        heldCount: promotions.filter(
          (p) => p.status === "held" || p.status === "incomplete_curriculum",
        ).length,
        failingStudentIds: Array.from(failingStudentIds),
        promotions,
      };
    });

    return res.status(200).json({
      success: true,
      schoolId,
      academicYear,
      ...result,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to promote students";
    return res.status(500).json({ error: message });
  }
});

export default router;
