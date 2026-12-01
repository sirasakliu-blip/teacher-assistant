import { useEffect, useMemo, useState } from "react";
import { collection, getDocs, query, where } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { useAuth } from "@/contexts/AuthContext";
import type { Class } from "@/types";

interface HomeroomStudent {
  id: string;
  uid: string;
  studentId: string;
  fullName: string;
  gradeLevel: string;
}

interface StudentGradeDoc {
  id: string;
  studentId: string;
  studentCode?: string;
  courseId: string;
  courseCode?: string;
  courseName: string;
  grade: string;
  totalScore: number;
  credits: number;
  academicYear: string;
  semester: string;
}

const FAILING_GRADES = new Set(["0", "ร", "มส", "มผ", "มผ."]);

function isFailingGrade(grade: string): boolean {
  return FAILING_GRADES.has(grade.trim());
}

export function AdvisorGradesOverviewTab({
  cls,
  students,
}: {
  cls: Class;
  students: HomeroomStudent[];
}) {
  const { profile } = useAuth();
  const schoolId = profile?.schoolId || cls.schoolId || "";

  const [academicYear, setAcademicYear] = useState("2568");
  const [semester, setSemester] = useState("1");
  const [grades, setGrades] = useState<StudentGradeDoc[]>([]);
  const [loading, setLoading] = useState(false);
  const [onlyFlagged, setOnlyFlagged] = useState(false);

  useEffect(() => {
    if (!schoolId || !db) return;
    let cancelled = false;

    async function loadGrades() {
      setLoading(true);
      try {
        const snap = await getDocs(
          query(
            collection(db!, "student_grades"),
            where("schoolId", "==", schoolId),
            where("academicYear", "==", academicYear),
            where("semester", "==", semester),
          ),
        );
        if (cancelled) return;
        const stuIdSet = new Set(students.flatMap((s) => [s.id, s.uid, s.studentId]));
        const list = snap.docs
          .map((d) => {
            const data = d.data();
            return {
              id: d.id,
              studentId: String(data.studentId || ""),
              studentCode: data.studentCode ? String(data.studentCode) : undefined,
              courseId: String(data.courseId || ""),
              courseCode: data.courseCode ? String(data.courseCode) : undefined,
              courseName: String(data.courseName || "รายวิชา"),
              grade: String(data.grade || "-"),
              totalScore: Number(data.totalScore) || 0,
              credits: Number(data.credits) || 1,
              academicYear: String(data.academicYear || academicYear),
              semester: String(data.semester || semester),
            } as StudentGradeDoc;
          })
          .filter(
            (g) =>
              g.courseId !== cls.id &&
              (stuIdSet.has(g.studentId) || (g.studentCode && stuIdSet.has(g.studentCode))),
          );
        setGrades(list);
      } catch {
        if (!cancelled) setGrades([]);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    loadGrades();
    return () => {
      cancelled = true;
    };
  }, [schoolId, academicYear, semester, students, cls.id]);

  // Unique courses across all students in this homeroom
  const courses = useMemo(() => {
    const map = new Map<string, { courseId: string; courseName: string; courseCode?: string }>();
    for (const g of grades) {
      const key = g.courseId || g.courseName;
      if (!map.has(key)) {
        map.set(key, {
          courseId: key,
          courseName: g.courseName,
          courseCode: g.courseCode,
        });
      }
    }
    return Array.from(map.values()).sort((a, b) => a.courseName.localeCompare(b.courseName, "th"));
  }, [grades]);

  // Build per-student grade lookup + failing count
  const studentRows = useMemo(() => {
    return students.map((stu) => {
      const stuGrades = grades.filter(
        (g) =>
          g.studentId === stu.id ||
          g.studentId === stu.uid ||
          g.studentId === stu.studentId ||
          g.studentCode === stu.studentId,
      );
      const byCourse = new Map<string, StudentGradeDoc>();
      const failingList: StudentGradeDoc[] = [];
      for (const g of stuGrades) {
        byCourse.set(g.courseId || g.courseName, g);
        if (isFailingGrade(g.grade)) failingList.push(g);
      }
      return {
        student: stu,
        byCourse,
        failingList,
      };
    });
  }, [students, grades]);

  const totalFlaggedStudents = useMemo(
    () => studentRows.filter((r) => r.failingList.length > 0).length,
    [studentRows],
  );

  const visibleRows = onlyFlagged
    ? studentRows.filter((r) => r.failingList.length > 0)
    : studentRows;

  return (
    <div className="rounded-3xl border border-border bg-card p-6 shadow-xs space-y-5">
      {/* Header & Term Filters */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-border">
        <div>
          <h3 className="text-base sm:text-lg font-bold text-foreground flex items-center gap-2">
            <i className="fa-solid fa-graduation-cap text-primary" />
            ดูผลการเรียนรายวิชาของนักเรียนห้องที่ปรึกษา (อ่านอย่างเดียว)
          </h3>
          <p className="text-xs text-muted-foreground mt-1">
            ตรวจสอบเกรดทุกวิชาที่นักเรียนในห้อง {cls.gradeLevel || cls.name} เรียน และติดตามรายวิชาที่ติด 0 / ร / มส / มผ.
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <select
            value={academicYear}
            onChange={(e) => setAcademicYear(e.target.value)}
            aria-label="ปีการศึกษา"
            className="h-9 px-3 rounded-lg border border-input bg-background text-xs font-semibold text-foreground"
          >
            <option value="2569">ปีการศึกษา 2569</option>
            <option value="2568">ปีการศึกษา 2568</option>
            <option value="2567">ปีการศึกษา 2567</option>
          </select>
          <select
            value={semester}
            onChange={(e) => setSemester(e.target.value)}
            aria-label="ภาคเรียน"
            className="h-9 px-3 rounded-lg border border-input bg-background text-xs font-semibold text-foreground"
          >
            <option value="1">ภาคเรียนที่ 1</option>
            <option value="2">ภาคเรียนที่ 2</option>
          </select>
        </div>
      </div>

      {/* Filter Pill for Failing Grades */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs">
          <span className="px-3 py-1 rounded-full bg-muted font-semibold text-foreground">
            รายวิชาที่มีเกรดแล้ว: {courses.length} วิชา
          </span>
          <span
            className={`px-3 py-1 rounded-full font-bold ${
              totalFlaggedStudents > 0
                ? "bg-rose-100 text-rose-800 border border-rose-200"
                : "bg-emerald-50 text-emerald-800 border border-emerald-200"
            }`}
          >
            ติด 0 / ร / มส / มผ.: {totalFlaggedStudents} คน
          </span>
        </div>

        <button
          type="button"
          onClick={() => setOnlyFlagged((prev) => !prev)}
          className={`h-8 px-3 rounded-lg text-xs font-bold border transition cursor-pointer ${
            onlyFlagged
              ? "bg-rose-600 text-white border-rose-600"
              : "bg-background hover:bg-muted text-foreground border-border"
          }`}
        >
          {onlyFlagged ? "แสดงนักเรียนทั้งหมด" : "ดูเฉพาะคนที่ติด 0 / ร / มส / มผ."}
        </button>
      </div>

      {loading ? (
        <div className="py-10 text-center text-xs text-muted-foreground">
          <i className="fa-solid fa-circle-notch fa-spin mr-1.5" /> กำลังโหลดผลการเรียน...
        </div>
      ) : courses.length === 0 ? (
        <div className="py-10 text-center text-xs text-muted-foreground border border-dashed border-border rounded-2xl">
          ยังไม่มีครูผู้สอนบันทึกเกรดของนักเรียนห้องนี้ในภาคเรียน {academicYear}/{semester}
        </div>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-border">
          <table className="w-full text-left text-xs">
            <thead className="bg-muted/60 border-b border-border text-muted-foreground">
              <tr>
                <th className="py-2.5 px-3 font-bold">#</th>
                <th className="py-2.5 px-3 font-bold whitespace-nowrap">เลขประจำตัว / ชื่อ-นามสกุล</th>
                <th className="py-2.5 px-3 text-center font-bold whitespace-nowrap">สถานะ</th>
                {courses.map((c) => (
                  <th key={c.courseId} className="py-2.5 px-2.5 text-center font-bold whitespace-nowrap">
                    <div className="truncate max-w-[110px]" title={c.courseName}>
                      {c.courseName}
                    </div>
                    {c.courseCode && (
                      <div className="text-[10px] font-mono font-normal text-muted-foreground">
                        {c.courseCode}
                      </div>
                    )}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {visibleRows.map(({ student, byCourse, failingList }, idx) => (
                <tr key={student.id} className="hover:bg-muted/20">
                  <td className="py-2.5 px-3 font-mono text-muted-foreground">{idx + 1}</td>
                  <td className="py-2.5 px-3 whitespace-nowrap">
                    <div className="font-semibold text-foreground">{student.fullName}</div>
                    <div className="text-[11px] font-mono text-muted-foreground">
                      รหัส {student.studentId}
                    </div>
                  </td>
                  <td className="py-2.5 px-3 text-center whitespace-nowrap">
                    {failingList.length > 0 ? (
                      <span className="inline-block px-2 py-0.5 rounded-full bg-rose-600 text-white font-bold text-[11px]">
                        ติด {failingList.length} วิชา
                      </span>
                    ) : (
                      <span className="inline-block px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-bold text-[11px]">
                        ผ่านครบ
                      </span>
                    )}
                  </td>
                  {courses.map((c) => {
                    const rec = byCourse.get(c.courseId);
                    if (!rec) {
                      return (
                        <td key={c.courseId} className="py-2.5 px-2.5 text-center text-muted-foreground">
                          -
                        </td>
                      );
                    }
                    const failed = isFailingGrade(rec.grade);
                    return (
                      <td key={c.courseId} className="py-2.5 px-2.5 text-center">
                        <span
                          className={`inline-block min-w-[2.2rem] px-2 py-0.5 rounded-md font-bold border ${
                            failed
                              ? "bg-rose-600 text-white border-rose-700"
                              : "bg-emerald-50 text-emerald-800 border-emerald-200"
                          }`}
                        >
                          {rec.grade}
                        </span>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
