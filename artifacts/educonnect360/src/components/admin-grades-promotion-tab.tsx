import { useEffect, useMemo, useState } from "react";
import { collection, doc, getDoc, getDocs, query, serverTimestamp, setDoc, updateDoc, where } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/hooks/use-toast";
import type { Class, User } from "@/types";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";

const GRADUATING_BASE_GRADES = new Set(["ป.6", "ม.3", "ม.6", "ปวช.3", "ปวส.2"]);

const GRADE_ORDER = [
  "อ.2", "อ.3",
  "ป.1", "ป.2", "ป.3", "ป.4", "ป.5", "ป.6",
  "ม.1", "ม.2", "ม.3", "ม.4", "ม.5", "ม.6",
  "ปวช.1", "ปวช.2", "ปวช.3",
  "ปวส.1", "ปวส.2",
];

function getBaseGrade(raw: string): string {
  return raw.trim().split("/")[0] || "ไม่ระบุ";
}

function getNextGradeLevel(gradeLevel: string): { next: string | null; graduated: boolean } {
  const trimmed = gradeLevel.trim();
  const [base, room] = trimmed.split("/");
  const suffix = room ? `/${room}` : "";
  const nextMap: Record<string, string> = {
    "อ.2": "อ.3",
    "ป.1": "ป.2", "ป.2": "ป.3", "ป.3": "ป.4", "ป.4": "ป.5", "ป.5": "ป.6",
    "ม.1": "ม.2", "ม.2": "ม.3", "ม.4": "ม.5", "ม.5": "ม.6",
    "ปวช.1": "ปวช.2", "ปวช.2": "ปวช.3",
    "ปวส.1": "ปวส.2",
  };
  if (GRADUATING_BASE_GRADES.has(base)) {
    return { next: null, graduated: true };
  }
  const nextBase = nextMap[base];
  return nextBase ? { next: `${nextBase}${suffix}`, graduated: false } : { next: null, graduated: false };
}

interface FlaggedStudent {
  studentId: string;
  studentCode: string;
  studentName: string;
  gradeLevel: string;
  isGraduatingGrade: boolean;
  earliestGrade: string;
  issues: string[];
}

export function AdminGradesPromotionTab({
  schoolUsers,
  schoolClasses,
}: {
  schoolUsers: User[];
  schoolClasses: Class[];
}) {
  const { profile } = useAuth();
  const { toast } = useToast();

  const schoolId = profile?.schoolId || "";

  // Card 1: Grade lock state
  const [academicYear, setAcademicYear] = useState("2568");
  const [semester, setSemester] = useState("1");
  const [isLocked, setIsLocked] = useState(false);
  const [submittedCourseCount, setSubmittedCourseCount] = useState(0);
  const [loadingSummary, setLoadingSummary] = useState(false);
  const [lockConfirmAction, setLockConfirmAction] = useState<boolean | null>(null);
  const [updatingLock, setUpdatingLock] = useState(false);

  // Card 2: Promotion state
  const [flaggedStudents, setFlaggedStudents] = useState<FlaggedStudent[]>([]);
  const [allStudentIssuesMap, setAllStudentIssuesMap] = useState<
    Record<string, { earliestGrade: string; issues: string[] }>
  >({});
  const [excludeStudentIds, setExcludeStudentIds] = useState<string[]>([]);
  const [showPromoteConfirm, setShowPromoteConfirm] = useState(false);
  const [promoting, setPromoting] = useState(false);

  const allStudents = useMemo(
    () => schoolUsers.filter((u) => u.role === "student"),
    [schoolUsers],
  );

  const incompleteGraduates = useMemo(
    () =>
      allStudents.filter((u) => {
        const anyU = u as unknown as Record<string, unknown>;
        return (
          anyU.graduationStatus === "ไม่จบหลักสูตรตามเกณฑ์" ||
          (u.gradeLevel || "").startsWith("ตกค้าง")
        );
      }),
    [allStudents],
  );

  const students = useMemo(
    () =>
      allStudents.filter((u) => {
        const anyU = u as unknown as Record<string, unknown>;
        return (
          anyU.graduationStatus !== "ไม่จบหลักสูตรตามเกณฑ์" &&
          anyU.graduationStatus !== "จบการศึกษา" &&
          !(u.gradeLevel || "").startsWith("ตกค้าง") &&
          u.gradeLevel !== "จบการศึกษา"
        );
      }),
    [allStudents],
  );

  // Count students per grade across all Thai school levels
  const gradeCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const stu of students) {
      const base = getBaseGrade(stu.gradeLevel || "");
      counts.set(base, (counts.get(base) || 0) + 1);
    }
    return Array.from(counts.entries())
      .filter(([, count]) => count > 0)
      .sort(([a], [b]) => {
        const ia = GRADE_ORDER.indexOf(a);
        const ib = GRADE_ORDER.indexOf(b);
        if (ia !== -1 && ib !== -1) return ia - ib;
        if (ia !== -1) return -1;
        if (ib !== -1) return 1;
        return a.localeCompare(b, "th");
      });
  }, [students]);

  useEffect(() => {
    if (!schoolId || !db) return;
    let cancelled = false;

    async function loadSummary() {
      setLoadingSummary(true);
      try {
        const lockId = `${schoolId}__${academicYear}__${semester}`;
        const lockSnap = await getDoc(doc(db!, "school_grade_locks", lockId)).catch(() => null);
        if (!cancelled) {
          setIsLocked(Boolean(lockSnap?.exists() && lockSnap.data()?.isLocked));
        }

        // Load all student_grades for this school so we can track cumulative 0 / ร / มส since earlier grades (e.g. ม.4)
        const allSchoolGradesSnap = await getDocs(
          query(collection(db!, "student_grades"), where("schoolId", "==", schoolId)),
        ).catch(() => null);

        if (allSchoolGradesSnap && !cancelled) {
          const courseSet = new Set<string>();
          const flagMap = new Map<string, FlaggedStudent>();
          const cumulativeMap = new Map<
            string,
            { earliestOrder: number; earliestGrade: string; issues: string[] }
          >();
          const studentLookup = new Map(allStudents.map((s) => [s.uid || s.id, s]));

          allSchoolGradesSnap.docs.forEach((d) => {
            const data = d.data();
            const rowYear = String(data.academicYear || "");
            const rowSem = String(data.semester || "");
            const isCurrentTerm = rowYear === academicYear && rowSem === semester;

            if (isCurrentTerm && data.courseId) {
              courseSet.add(String(data.courseId));
            }

            const gradeVal = String(data.grade || "").trim();
            if (gradeVal === "0" || gradeVal === "ร" || gradeVal === "มส" || gradeVal === "มผ.") {
              const sid = String(data.studentId || "");
              if (!sid) return;

              const stuDoc = studentLookup.get(sid);
              const rowGradeLevel = String(data.gradeLevel || stuDoc?.gradeLevel || "-").trim();
              const rowBase = getBaseGrade(rowGradeLevel);
              const orderIdx = GRADE_ORDER.indexOf(rowBase);
              const effectiveOrder = orderIdx === -1 ? 999 : orderIdx;
              const termTag = rowYear && rowSem ? ` · ${rowYear}/${rowSem}` : "";
              const issueLabel = `${data.courseName || "รายวิชา"}: ${gradeVal} (${rowBase}${termTag})`;

              // Cumulative map across ALL years & grades
              const cum = cumulativeMap.get(sid) || {
                earliestOrder: effectiveOrder,
                earliestGrade: rowBase,
                issues: [],
              };
              if (effectiveOrder < cum.earliestOrder) {
                cum.earliestOrder = effectiveOrder;
                cum.earliestGrade = rowBase;
              }
              cum.issues.push(issueLabel);
              cumulativeMap.set(sid, cum);

              // Active student flag list (current student roster)
              if (stuDoc) {
                const currentGradeLevel = String(stuDoc.gradeLevel || rowGradeLevel);
                const isGraduatingGrade = GRADUATING_BASE_GRADES.has(getBaseGrade(currentGradeLevel));
                const existing = flagMap.get(sid) || {
                  studentId: sid,
                  studentCode: String(data.studentCode || stuDoc.studentId || ""),
                  studentName: String(data.studentName || stuDoc.fullName || stuDoc.displayName || "นักเรียน"),
                  gradeLevel: currentGradeLevel,
                  isGraduatingGrade,
                  earliestGrade: cum.earliestGrade,
                  issues: [],
                };
                existing.earliestGrade = cum.earliestGrade;
                existing.issues = cum.issues;
                flagMap.set(sid, existing);
              }
            }
          });

          const cumRecord: Record<string, { earliestGrade: string; issues: string[] }> = {};
          cumulativeMap.forEach((val, key) => {
            cumRecord[key] = { earliestGrade: val.earliestGrade, issues: val.issues };
          });

          const flaggedList = Array.from(flagMap.values());
          setSubmittedCourseCount(courseSet.size);
          setAllStudentIssuesMap(cumRecord);
          setFlaggedStudents(flaggedList);
          // Move graduating-grade students with any cumulative 0 / ร / มส into incomplete-curriculum group
          setExcludeStudentIds(
            flaggedList.filter((f) => f.isGraduatingGrade).map((f) => f.studentId),
          );
        }
      } finally {
        if (!cancelled) setLoadingSummary(false);
      }
    }

    loadSummary();
    return () => {
      cancelled = true;
    };
  }, [schoolId, academicYear, semester]);

  async function handleConfirmLock(targetLocked: boolean) {
    if (!schoolId) return;
    setUpdatingLock(true);
    try {
      if (db) {
        const lockId = `${schoolId}__${academicYear}__${semester}`;
        await setDoc(
          doc(db, "school_grade_locks", lockId),
          {
            schoolId,
            academicYear,
            semester,
            isLocked: targetLocked,
            updatedAt: serverTimestamp(),
          },
          { merge: true },
        );
      }

      const res = await fetch("/api/school/grades/lock", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-user-role": profile?.role || "admin",
          "x-school-id": schoolId,
        },
        body: JSON.stringify({
          schoolId,
          academicYear,
          semester,
          isLocked: targetLocked,
        }),
      }).catch(() => null);

      if (res && !res.ok && res.status !== 404 && res.status !== 405) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || "ไม่สามารถอัปเดตสถานะล็อกเกรดได้");
      }

      setIsLocked(targetLocked);
      setLockConfirmAction(null);
      toast({
        title: targetLocked
          ? `ล็อกเกรดปีการศึกษา ${academicYear}/${semester} สำเร็จ`
          : `ปลดล็อกการแก้ไขเกรด ${academicYear}/${semester} สำเร็จ`,
        description: targetLocked
          ? "ครูผู้สอนจะไม่สามารถแก้ไขผลการเรียนในภาคเรียนนี้ได้ชั่วคราว"
          : "ครูผู้สอนสามารถแก้ไขและส่งผลการเรียนเพิ่มเติมได้แล้ว",
      });
    } catch (err) {
      toast({
        variant: "destructive",
        title: "ดำเนินการไม่สำเร็จ",
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setUpdatingLock(false);
    }
  }

  function toggleExcludeStudent(studentId: string) {
    setExcludeStudentIds((prev) =>
      prev.includes(studentId) ? prev.filter((id) => id !== studentId) : [...prev, studentId],
    );
  }

  async function handlePromoteStudents() {
    if (!schoolId) return;
    setPromoting(true);
    try {
      const flaggedMap = new Map(flaggedStudents.map((f) => [f.studentId, f]));

      if (db) {
        await Promise.all(
          students.map(async (stu) => {
            const isExcluded = excludeStudentIds.includes(stu.uid);
            const flagged = flaggedMap.get(stu.uid);
            const { next, graduated } = getNextGradeLevel(stu.gradeLevel || "");

            if (isExcluded) {
              const prevRoom = (stu.gradeLevel || "").replace(/^ตกค้าง\s*\(เดิม\s*|\)$/g, "") || "-";
              await updateDoc(doc(db!, "users", stu.uid), {
                gradeLevel: `ตกค้าง (เดิม ${prevRoom})`,
                originalGradeLevel: prevRoom,
                graduationStatus: "ไม่จบหลักสูตรตามเกณฑ์",
                pendingGradeIssues: flagged?.issues || [],
                incompleteAcademicYear: academicYear,
                updatedAt: serverTimestamp(),
              }).catch(() => null);
              return;
            }

            if (graduated) {
              await updateDoc(doc(db!, "users", stu.uid), {
                gradeLevel: "จบการศึกษา",
                originalGradeLevel: stu.gradeLevel || "",
                graduationStatus: "จบการศึกษา",
                pendingGradeIssues: [],
                updatedAt: serverTimestamp(),
              }).catch(() => null);
              return;
            }

            if (next) {
              await updateDoc(doc(db!, "users", stu.uid), {
                gradeLevel: next,
                graduationStatus: flagged ? "เลื่อนชั้น (ติดแก้ 0/ร/มส)" : "เลื่อนชั้นปกติ",
                pendingGradeIssues: flagged?.issues || [],
                updatedAt: serverTimestamp(),
              }).catch(() => null);
            }
          }),
        );
      }

      const res = await fetch("/api/school/promote-students", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-user-role": profile?.role || "admin",
          "x-school-id": schoolId,
        },
        body: JSON.stringify({
          schoolId,
          academicYear,
          excludeStudentIds,
          students: students.map((s) => ({
            studentId: s.uid || s.id,
            gradeLevel: s.gradeLevel || "",
          })),
        }),
      }).catch(() => null);

      if (res && !res.ok && res.status !== 404) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || "ไม่สามารถดำเนินการเลื่อนชั้นปีการศึกษาได้");
      }

      setShowPromoteConfirm(false);
      toast({
        title: "ดำเนินการเลื่อนชั้นและตรวจสอบการจบช่วงชั้นสำเร็จ",
        description: `อัปเดตสถานะนักเรียน ${students.length} คนเรียบร้อยแล้ว (ย้ายไปกลุ่มตกค้าง/ไม่จบหลักสูตร ${excludeStudentIds.length} คน ไม่ปนกับรุ่นถัดไป)`,
      });
    } catch (err) {
      toast({
        variant: "destructive",
        title: "เลื่อนชั้นไม่สำเร็จ",
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setPromoting(false);
    }
  }

  const totalCourses = schoolClasses.length;
  const pendingCourses = Math.max(0, totalCourses - submittedCourseCount);

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Card 1: จัดการผลการเรียนและล็อกเกรด */}
      <Card className="rounded-2xl border-border bg-card shadow-sm">
        <CardHeader className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div>
            <CardTitle className="text-base font-bold flex items-center gap-2">
              <i className="fa-solid fa-lock text-primary" />
              จัดการผลการเรียนและล็อกเกรด
            </CardTitle>
            <CardDescription className="text-xs mt-1">
              ตรวจสอบสถานะการส่งเกรดของรายวิชา และล็อก/ปลดล็อกผลการเรียนประจำภาคเรียน
            </CardDescription>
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
        </CardHeader>

        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="p-4 rounded-xl bg-muted/50 border border-border">
              <p className="text-xs text-muted-foreground">สถานะการส่งเกรด</p>
              <p className="text-lg font-bold text-foreground mt-1">
                {loadingSummary ? "..." : `${submittedCourseCount} / ${totalCourses} รายวิชา`}
              </p>
              <p className="text-[11px] text-muted-foreground mt-0.5">
                รอดำเนินการ {pendingCourses} รายวิชา
              </p>
            </div>

            <div className="p-4 rounded-xl bg-muted/50 border border-border">
              <p className="text-xs text-muted-foreground">สถานะการแก้ไขเกรด</p>
              <div className="mt-1.5">
                {isLocked ? (
                  <Badge variant="destructive" className="gap-1.5">
                    <i className="fa-solid fa-lock" /> ล็อกเกรดทั้งภาคเรียนแล้ว
                  </Badge>
                ) : (
                  <Badge
                    variant="secondary"
                    className="bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30 gap-1.5"
                  >
                    <i className="fa-solid fa-lock-open" /> เปิดให้ครูแก้ไขเกรดได้
                  </Badge>
                )}
              </div>
            </div>

            <div className="p-4 rounded-xl bg-muted/50 border border-border">
              <p className="text-xs text-muted-foreground">นักเรียนที่ติด 0 / ร / มส</p>
              <p className="text-lg font-bold text-destructive mt-1">
                {flaggedStudents.length} คน
              </p>
              <p className="text-[11px] text-muted-foreground mt-0.5">
                ในภาคเรียน {academicYear}/{semester}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              disabled={!isLocked || updatingLock}
              onClick={() => setLockConfirmAction(false)}
            >
              <i className="fa-solid fa-lock-open mr-1.5" />
              ปลดล็อกการแก้ไขเกรด
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={isLocked || updatingLock}
              onClick={() => setLockConfirmAction(true)}
            >
              <i className="fa-solid fa-lock mr-1.5" />
              ล็อกเกรดทั้งภาคเรียน
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Card 2: เลื่อนชั้นปีการศึกษาและตรวจสอบการจบช่วงชั้น */}
      <Card className="rounded-2xl border-border bg-card shadow-sm">
        <CardHeader>
          <CardTitle className="text-base font-bold flex items-center gap-2">
            <i className="fa-solid fa-angles-up text-primary" />
            เลื่อนชั้นปีการศึกษาและตรวจสอบการจบช่วงชั้น
          </CardTitle>
          <CardDescription className="text-xs mt-1">
            ไม่มีระบบซ้ำชั้นสำหรับชั้นปกติ (เลื่อนชั้นพร้อมแสดงวิชาที่ติดค้าง) ส่วนชั้นจบช่วงชั้น (ป.6, ม.3, ม.6, ปวช.3, ปวส.2) หากติด 0 / ร / มส จะยังไม่จบการศึกษาและค้างในระบบจนกว่าจะแก้ผ่าน
          </CardDescription>
        </CardHeader>

        <CardContent className="space-y-5">
          {/* Student Counts per Grade */}
          <div className="space-y-2">
            <p className="text-xs font-semibold text-foreground">
              สรุปจำนวนนักเรียนปัจจุบันในโรงเรียน (ทั้งหมด {students.length} คน)
            </p>
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-2.5">
              {gradeCounts.map(([grade, count]) => (
                <div
                  key={grade}
                  className="p-3 rounded-xl bg-muted/50 border border-border text-center"
                >
                  <div className="text-xs font-bold text-primary">{grade}</div>
                  <div className="text-lg font-extrabold text-foreground mt-0.5 font-mono">
                    {count}
                  </div>
                  <div className="text-[11px] text-muted-foreground">คน</div>
                </div>
              ))}
            </div>
          </div>

          {/* Flagged Students & Graduation Hold Checklist */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <p className="text-xs font-semibold text-foreground">
                นักเรียนที่ติดเกรด &ldquo;0&rdquo;, &ldquo;ร&rdquo;, หรือ &ldquo;มส&rdquo; (แสดงรายวิชาที่ติดค้างเพื่อให้แอดมินและครูที่ปรึกษาติดตาม)
              </p>
              {excludeStudentIds.length > 0 && (
                <Badge variant="destructive">
                  ยังไม่จบการศึกษา / ค้างในระบบ {excludeStudentIds.length} คน
                </Badge>
              )}
            </div>

            {flaggedStudents.length === 0 ? (
              <div className="p-4 rounded-xl border border-dashed border-border text-center text-xs text-muted-foreground">
                ไม่พบนักเรียนที่ติด &ldquo;0&rdquo;, &ldquo;ร&rdquo;, หรือ &ldquo;มส&rdquo; ในภาคเรียนนี้
              </div>
            ) : (
              <div className="max-h-64 overflow-y-auto rounded-xl border border-border divide-y divide-border">
                {flaggedStudents.map((fs) => {
                  const checked = excludeStudentIds.includes(fs.studentId);
                  return (
                    <label
                      key={fs.studentId}
                      className="flex items-start justify-between gap-3 p-3 hover:bg-muted/40 cursor-pointer text-xs"
                    >
                      <div className="flex items-start gap-2.5 min-w-0">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleExcludeStudent(fs.studentId)}
                          className="w-4 h-4 mt-0.5 accent-primary cursor-pointer shrink-0"
                        />
                        <div className="min-w-0">
                          <span className="font-semibold text-foreground">
                            {fs.studentName}
                          </span>
                          <span className="ml-2 font-mono text-muted-foreground">
                            ({fs.studentCode || fs.studentId}) · ชั้น {fs.gradeLevel}
                          </span>
                          <p className="text-[11px] font-semibold text-destructive mt-0.5">
                            รวมติด {fs.issues.length} วิชา · ติดตั้งแต่ชั้น {fs.earliestGrade}
                          </p>
                          <p className="text-[11px] text-destructive/90 mt-0.5 break-words">
                            รายวิชา: {fs.issues.join(" · ")}
                          </p>
                        </div>
                      </div>
                      <Badge
                        variant={checked ? "destructive" : "secondary"}
                        className="shrink-0"
                      >
                        {checked
                          ? fs.isGraduatingGrade
                            ? "ย้ายไปกลุ่มตกค้าง / ไม่จบหลักสูตร"
                            : "ค้างในระบบ (ไม่เลื่อน)"
                          : "เลื่อนชั้นปกติ (ติดแก้ 0/ร/มส)"}
                      </Badge>
                    </label>
                  );
                })}
              </div>
            )}
          </div>

          <div className="flex items-center justify-end pt-2 border-t border-border">
            <Button
              type="button"
              disabled={students.length === 0 || promoting}
              onClick={() => setShowPromoteConfirm(true)}
            >
              <i className="fa-solid fa-angles-up mr-1.5" />
              เลื่อนชั้นปีการศึกษา / จบช่วงชั้น
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Card 3: นักเรียนตกค้าง / ผู้เรียนที่ไม่จบหลักสูตรตามเกณฑ์ (แยกออกจากรุ่นถัดไป) */}
      <Card className="rounded-2xl border-rose-200 dark:border-rose-900/50 bg-card shadow-sm">
        <CardHeader>
          <CardTitle className="text-base font-bold flex items-center gap-2 text-rose-700 dark:text-rose-400">
            <i className="fa-solid fa-user-clock" />
            นักเรียนตกค้าง / ผู้เรียนที่ไม่จบหลักสูตรตามเกณฑ์ ({incompleteGraduates.length} คน)
          </CardTitle>
          <CardDescription className="text-xs mt-1">
            รายชื่อนักเรียนชั้นจบช่วงชั้น (ป.6, ม.3, ม.6, ปวช.3, ปวส.2) ที่ยังไม่ผ่านเกณฑ์จบหลักสูตร แยกไว้ต่างหากเพื่อไม่ให้ปนกับนักเรียนรุ่นถัดไปของครูที่ปรึกษา
          </CardDescription>
        </CardHeader>
        <CardContent>
          {incompleteGraduates.length === 0 ? (
            <div className="p-4 rounded-xl border border-dashed border-border text-center text-xs text-muted-foreground">
              ยังไม่มีรายชื่อนักเรียนตกค้าง / ไม่จบหลักสูตรตามเกณฑ์
            </div>
          ) : (
            <div className="divide-y divide-border rounded-xl border border-border overflow-hidden">
              {incompleteGraduates.map((stu) => {
                const anyStu = stu as unknown as Record<string, unknown>;
                const origRoom = String(anyStu.originalGradeLevel || stu.gradeLevel || "-");
                const cumData = allStudentIssuesMap[stu.uid || stu.id];
                const issues =
                  cumData && cumData.issues.length > 0
                    ? cumData.issues
                    : Array.isArray(anyStu.pendingGradeIssues)
                      ? (anyStu.pendingGradeIssues as string[])
                      : [];
                const earliest = cumData?.earliestGrade || String(anyStu.earliestFailingGrade || getBaseGrade(origRoom));
                return (
                  <div
                    key={stu.uid || stu.id}
                    className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs bg-rose-50/40 dark:bg-rose-950/10"
                  >
                    <div className="min-w-0">
                      <p className="font-bold text-foreground">
                        {stu.fullName || stu.displayName}
                        <span className="ml-2 font-mono font-normal text-muted-foreground">
                          ({stu.studentId || stu.uid}) · เดิมชั้น {origRoom}
                        </span>
                      </p>
                      <p className="text-[11px] font-semibold text-destructive mt-0.5">
                        รวมติด {issues.length} วิชา · ติดตั้งแต่ชั้น {earliest}
                      </p>
                      {issues.length > 0 && (
                        <p className="text-[11px] text-destructive/90 mt-0.5 break-words">
                          รายวิชาที่ติด: {issues.join(" · ")}
                        </p>
                      )}
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="shrink-0 text-xs"
                      onClick={async () => {
                        if (!db) return;
                        await updateDoc(doc(db, "users", stu.uid || stu.id), {
                          gradeLevel: "จบการศึกษา",
                          graduationStatus: "จบการศึกษา",
                          pendingGradeIssues: [],
                          updatedAt: serverTimestamp(),
                        });
                        toast({
                          title: "อนุมัติจบหลักสูตรเรียบร้อย",
                          description: `${stu.fullName || stu.displayName} ผ่านเกณฑ์จบการศึกษาแล้ว`,
                        });
                      }}
                    >
                      <i className="fa-solid fa-check mr-1 text-emerald-600" />
                      อนุมัติจบหลักสูตร
                    </Button>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Lock / Unlock Confirmation Modal */}
      {lockConfirmAction !== null && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65 backdrop-blur-xs"
          onClick={() => !updatingLock && setLockConfirmAction(null)}
        >
          <div
            className="w-full max-w-sm bg-card text-card-foreground border border-border rounded-2xl p-6 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-base font-bold text-foreground">
              {lockConfirmAction
                ? `ยืนยันล็อกเกรดปีการศึกษา ${academicYear}/${semester}?`
                : `ยืนยันปลดล็อกการแก้ไขเกรด ${academicYear}/${semester}?`}
            </h3>
            <p className="text-xs text-muted-foreground leading-relaxed">
              {lockConfirmAction
                ? "เมื่อล็อกแล้ว ครูผู้สอนทุกรายวิชาจะไม่สามารถแก้ไขคะแนนหรือเกรดในภาคเรียนนี้ได้"
                : "เมื่อปลดล็อกแล้ว ครูผู้สอนจะสามารถแก้ไขคะแนนและบันทึกเกรดใหม่ได้"}
            </p>
            <div className="flex items-center justify-end gap-2 pt-2 border-t border-border">
              <Button
                type="button"
                variant="outline"
                disabled={updatingLock}
                onClick={() => setLockConfirmAction(null)}
              >
                ยกเลิก
              </Button>
              <Button
                type="button"
                variant={lockConfirmAction ? "destructive" : "default"}
                disabled={updatingLock}
                onClick={() => handleConfirmLock(lockConfirmAction)}
              >
                {updatingLock ? "กำลังดำเนินการ..." : "ยืนยัน"}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Promote Confirmation Warning Modal */}
      {showPromoteConfirm && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65 backdrop-blur-xs"
          onClick={() => !promoting && setShowPromoteConfirm(false)}
        >
          <div
            className="w-full max-w-md bg-card text-card-foreground border border-border rounded-2xl p-6 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-amber-500/15 text-amber-600 flex items-center justify-center text-lg">
                <i className="fa-solid fa-triangle-exclamation" />
              </div>
              <div>
                <h3 className="text-base font-bold text-foreground">
                  คำเตือน: ยืนยันการเลื่อนชั้นปีการศึกษา
                </h3>
                <p className="text-xs text-muted-foreground">
                  การดำเนินการนี้จะเลื่อนชั้นนักเรียนทั้งหมดในโรงเรียนทันที
                </p>
              </div>
            </div>
            <p className="text-xs text-muted-foreground leading-relaxed">
              ระบบจะเลื่อนชั้น/ยืนยันจบการศึกษาให้นักเรียน {students.length - excludeStudentIds.length} คน
              {excludeStudentIds.length > 0
                ? ` และคงสถานะ "ยังไม่ผ่านการเรียน / ยังไม่จบการศึกษา" ไว้ในระบบ ${excludeStudentIds.length} คน จนกว่าจะแก้ 0/ร/มส ครบถ้วน`
                : ""}
            </p>
            <div className="flex items-center justify-end gap-2 pt-2 border-t border-border">
              <Button
                type="button"
                variant="outline"
                disabled={promoting}
                onClick={() => setShowPromoteConfirm(false)}
              >
                ยกเลิก
              </Button>
              <Button
                type="button"
                disabled={promoting}
                onClick={handlePromoteStudents}
              >
                {promoting ? "กำลังเลื่อนชั้น..." : "ยืนยันเลื่อนชั้นปีการศึกษา"}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
