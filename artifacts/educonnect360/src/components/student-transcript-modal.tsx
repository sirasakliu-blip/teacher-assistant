import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { collection, getDocs, query, where } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";

interface TranscriptCourse {
  id: string;
  courseId: string;
  courseName: string;
  gradeLevel?: string;
  credits: number;
  academicYear: string;
  semester: string;
  totalScore: number;
  grade: string;
  status?: string;
}

const GRADE_POINT_MAP: Record<string, number> = {
  "4": 4.0,
  "3.5": 3.5,
  "3": 3.0,
  "2.5": 2.5,
  "2": 2.0,
  "1.5": 1.5,
  "1": 1.0,
  "0": 0.0,
};

export function StudentTranscriptModal({
  open,
  studentId,
  studentName,
  studentCode,
  onClose,
}: {
  open: boolean;
  studentId: string;
  studentName?: string;
  studentCode?: string;
  onClose: () => void;
}) {
  const [records, setRecords] = useState<TranscriptCourse[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedYear, setSelectedYear] = useState("2568");
  const [selectedSemester, setSelectedSemester] = useState("1");

  useEffect(() => {
    if (!open || !studentId) return;
    let cancelled = false;

    async function load() {
      setLoading(true);
      try {
        // Try Express PostgreSQL API first, then fallback/merge with Firestore student_grades
        let loaded: TranscriptCourse[] = [];
        try {
          const res = await fetch(`/api/students/${encodeURIComponent(studentId)}/transcript`);
          if (res.ok) {
            const data = await res.json();
            if (Array.isArray(data.terms)) {
              for (const t of data.terms) {
                for (const c of t.courses || []) {
                  loaded.push({
                    id: c.id,
                    courseId: c.courseId,
                    courseName: c.courseName || c.courseId,
                    gradeLevel: c.gradeLevel || "",
                    credits: Number(c.credits ?? 1),
                    academicYear: String(c.academicYear || t.academicYear),
                    semester: String(c.semester || t.semester),
                    totalScore: Number(c.totalScore ?? 0),
                    grade: String(c.grade ?? "0"),
                    status: c.status,
                  });
                }
              }
            }
          }
        } catch {
          // ignore if static deployment
        }

        if (loaded.length === 0 && db) {
          const snaps = await getDocs(
            query(collection(db, "student_grades"), where("studentId", "==", studentId)),
          );
          loaded = snaps.docs.map((d) => {
            const data = d.data();
            return {
              id: d.id,
              courseId: String(data.courseId || ""),
              courseName: String(data.courseName || data.courseId || "รายวิชา"),
              gradeLevel: String(data.gradeLevel || ""),
              credits: Number(data.credits ?? 1),
              academicYear: String(data.academicYear || "2568"),
              semester: String(data.semester || "1"),
              totalScore: Number(data.totalScore ?? 0),
              grade: String(data.grade ?? "0"),
              status: String(data.status || "published"),
            };
          });
        }

        if (!cancelled) {
          setRecords(loaded);
          if (loaded.length > 0) {
            setSelectedYear(loaded[0].academicYear);
            setSelectedSemester(loaded[0].semester);
          }
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    load();
    return () => {
      cancelled = true;
    };
  }, [open, studentId]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [open, onClose]);

  const availableYears = useMemo(() => {
    const years = Array.from(new Set(["2569", "2568", "2567", ...records.map((r) => r.academicYear)]));
    return years.sort((a, b) => b.localeCompare(a));
  }, [records]);

  const termCourses = useMemo(
    () =>
      records.filter(
        (r) => r.academicYear === selectedYear && r.semester === selectedSemester,
      ),
    [records, selectedYear, selectedSemester],
  );

  const { termGpa, termCredits, gpax, totalCredits } = useMemo(() => {
    let tCredits = 0;
    let tPoints = 0;
    for (const c of termCourses) {
      if (c.grade in GRADE_POINT_MAP) {
        tCredits += c.credits;
        tPoints += GRADE_POINT_MAP[c.grade] * c.credits;
      }
    }

    let allCredits = 0;
    let allPoints = 0;
    for (const c of records) {
      if (c.grade in GRADE_POINT_MAP) {
        allCredits += c.credits;
        allPoints += GRADE_POINT_MAP[c.grade] * c.credits;
      }
    }

    return {
      termGpa: tCredits > 0 ? (tPoints / tCredits).toFixed(2) : "0.00",
      termCredits: tCredits,
      gpax: allCredits > 0 ? (allPoints / allCredits).toFixed(2) : "0.00",
      totalCredits: allCredits,
    };
  }, [termCourses, records]);

  if (!open) return null;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="w-full max-w-3xl bg-card text-card-foreground border border-border rounded-2xl p-6 shadow-2xl space-y-5 max-h-[90vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between pb-3 border-b border-border">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-primary/10 text-primary flex items-center justify-center text-lg">
              <i className="fa-solid fa-graduation-cap" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-bold text-foreground">
                ใบรายงานผลการเรียน (Transcript)
              </h2>
              <p className="text-xs text-muted-foreground">
                {studentName || "นักเรียน"} {studentCode ? `(รหัส ${studentCode})` : ""}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="ปิดหน้าต่าง"
            className="w-8 h-8 rounded-lg hover:bg-muted text-muted-foreground flex items-center justify-center cursor-pointer"
          >
            <i className="fa-solid fa-xmark" />
          </button>
        </div>

        {/* Term Selectors & GPA Summary Cards */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <select
              value={selectedYear}
              onChange={(e) => setSelectedYear(e.target.value)}
              aria-label="ปีการศึกษา"
              className="h-9 px-3 rounded-lg border border-input bg-background text-xs font-semibold text-foreground"
            >
              {availableYears.map((yr) => (
                <option key={yr} value={yr}>
                  ปีการศึกษา {yr}
                </option>
              ))}
            </select>
            <select
              value={selectedSemester}
              onChange={(e) => setSelectedSemester(e.target.value)}
              aria-label="ภาคเรียน"
              className="h-9 px-3 rounded-lg border border-input bg-background text-xs font-semibold text-foreground"
            >
              <option value="1">ภาคเรียนที่ 1</option>
              <option value="2">ภาคเรียนที่ 2</option>
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Card className="rounded-xl border-border bg-muted/40">
            <CardContent className="p-4 flex items-center justify-between">
              <div>
                <p className="text-xs text-muted-foreground">เกรดเฉลี่ยประจำภาค (GPA)</p>
                <p className="text-2xl font-extrabold text-primary mt-0.5 font-mono">{termGpa}</p>
              </div>
              <Badge variant="secondary">{termCredits} หน่วยกิต</Badge>
            </CardContent>
          </Card>

          <Card className="rounded-xl border-border bg-muted/40">
            <CardContent className="p-4 flex items-center justify-between">
              <div>
                <p className="text-xs text-muted-foreground">เกรดเฉลี่ยสะสม (GPAX)</p>
                <p className="text-2xl font-extrabold text-emerald-600 dark:text-emerald-400 mt-0.5 font-mono">
                  {gpax}
                </p>
              </div>
              <Badge variant="secondary">สะสม {totalCredits} หน่วยกิต</Badge>
            </CardContent>
          </Card>
        </div>

        {/* Transcript Table */}
        {loading ? (
          <div className="py-12 text-center text-muted-foreground text-sm">
            <i className="fa-solid fa-circle-notch fa-spin text-primary mr-2" />
            กำลังโหลดผลการเรียน...
          </div>
        ) : termCourses.length === 0 ? (
          <div className="py-12 text-center text-muted-foreground text-sm rounded-xl border border-dashed border-border">
            ยังไม่มีข้อมูลผลการเรียนสำหรับปีการศึกษา {selectedYear} ภาคเรียนที่ {selectedSemester}
          </div>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-border">
            <table className="w-full text-left text-xs sm:text-sm">
              <thead className="bg-muted/70 text-xs font-semibold text-muted-foreground border-b border-border">
                <tr>
                  <th className="py-3 px-4">รหัสวิชา</th>
                  <th className="py-3 px-4">ชื่อวิชา</th>
                  <th className="py-3 px-4 text-center">หน่วยกิต</th>
                  <th className="py-3 px-4 text-center">คะแนนรวม</th>
                  <th className="py-3 px-4 text-center">เกรด</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border bg-card">
                {termCourses.map((c) => (
                  <tr key={c.id} className="hover:bg-muted/30 transition-colors">
                    <td className="py-3 px-4 font-mono text-xs text-muted-foreground">
                      {c.courseId.slice(0, 8)}
                    </td>
                    <td className="py-3 px-4 font-semibold text-foreground">
                      {c.courseName}
                      {c.gradeLevel ? (
                        <span className="ml-1.5 text-[11px] font-normal text-muted-foreground">
                          ({c.gradeLevel})
                        </span>
                      ) : null}
                    </td>
                    <td className="py-3 px-4 text-center font-mono">{c.credits.toFixed(1)}</td>
                    <td className="py-3 px-4 text-center font-mono font-semibold">
                      {c.totalScore.toFixed(1)}
                    </td>
                    <td className="py-3 px-4 text-center">
                      <span
                        className={`inline-flex items-center justify-center min-w-[2.25rem] px-2 py-0.5 rounded-md text-xs font-bold ${
                          c.grade === "ร" || c.grade === "มส" || c.grade === "0"
                            ? "bg-destructive/15 text-destructive"
                            : "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                        }`}
                      >
                        {c.grade}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}
