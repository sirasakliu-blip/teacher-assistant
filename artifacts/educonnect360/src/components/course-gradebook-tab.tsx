import { useEffect, useMemo, useState } from "react";
import { useToast } from "@/hooks/use-toast";
import {
  getAssignmentsForClass,
  getSubmissionsForAssignment,
} from "@/lib/firestore";
import { doc, getDoc, getDocs, collection, query, where, setDoc, serverTimestamp } from "firebase/firestore";
import { db } from "@/lib/firebase";
import type { Class } from "@/types";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";

interface StudentRow {
  id: string;
  uid: string;
  studentId: string;
  fullName: string;
  gradeLevel: string;
}

interface GradeEntry {
  studentId: string;
  formativeScore: number;
  midtermScore: number;
  finalScore: number;
  gradeOverride: "" | "ร" | "มส";
  status: "draft" | "published" | "locked";
}

function computeThaiGrade(totalScore: number): string {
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

function clamp(val: number, max: number): number {
  if (!Number.isFinite(val) || val < 0) return 0;
  if (val > max) return max;
  return Math.round(val * 100) / 100;
}

export function CourseGradebookTab({
  cls,
  students,
}: {
  cls: Class;
  students: StudentRow[];
}) {
  const { toast } = useToast();

  const [academicYear, setAcademicYear] = useState("2568");
  const [semester, setSemester] = useState("1");
  const [formativeWeight, setFormativeWeight] = useState(70);
  const [midtermWeight, setMidtermWeight] = useState(15);
  const [finalWeight, setFinalWeight] = useState(15);
  const [isLocked, setIsLocked] = useState(false);

  const [entries, setEntries] = useState<Record<string, GradeEntry>>({});
  const [loading, setLoading] = useState(true);
  const [calculating, setCalculating] = useState(false);
  const [saving, setSaving] = useState(false);

  const weightSum = Number(formativeWeight) + Number(midtermWeight) + Number(finalWeight);
  const isWeightValid =
    formativeWeight >= 0 &&
    midtermWeight >= 0 &&
    finalWeight >= 0 &&
    Math.abs(weightSum - 100) < 0.01;

  // Load saved config & student grades for selected academicYear & semester
  useEffect(() => {
    let cancelled = false;

    async function load() {
      setLoading(true);
      try {
        // Initialize blank entries for all students
        const initial: Record<string, GradeEntry> = {};
        for (const s of students) {
          initial[s.id] = {
            studentId: s.id,
            formativeScore: 0,
            midtermScore: 0,
            finalScore: 0,
            gradeOverride: "",
            status: "draft",
          };
        }

        if (db) {
          const cfgId = `${cls.id}__${academicYear}__${semester}`;
          const cfgSnap = await getDoc(doc(db, "course_grade_configs", cfgId)).catch(() => null);
          if (cfgSnap?.exists() && !cancelled) {
            const cfg = cfgSnap.data();
            setFormativeWeight(Number(cfg.formativeWeight ?? 70));
            setMidtermWeight(Number(cfg.midtermWeight ?? 15));
            setFinalWeight(Number(cfg.finalWeight ?? 15));
            setIsLocked(Boolean(cfg.isLocked));
          } else if (!cancelled) {
            setFormativeWeight(70);
            setMidtermWeight(15);
            setFinalWeight(15);
            setIsLocked(false);
          }

          // Check school-level lock
          if (cls.schoolId) {
            const lockId = `${cls.schoolId}__${academicYear}__${semester}`;
            const lockSnap = await getDoc(doc(db, "school_grade_locks", lockId)).catch(() => null);
            if (lockSnap?.exists() && lockSnap.data()?.isLocked && !cancelled) {
              setIsLocked(true);
            }
          }

          const gradeSnaps = await getDocs(
            query(
              collection(db, "student_grades"),
              where("courseId", "==", cls.id),
              where("academicYear", "==", academicYear),
              where("semester", "==", semester),
            ),
          ).catch(() => null);

          if (gradeSnaps && !cancelled) {
            gradeSnaps.docs.forEach((d) => {
              const g = d.data();
              const sid = String(g.studentId || "");
              if (sid) {
                initial[sid] = {
                  studentId: sid,
                  formativeScore: Number(g.formativeScore ?? 0),
                  midtermScore: Number(g.midtermScore ?? 0),
                  finalScore: Number(g.finalScore ?? 0),
                  gradeOverride:
                    g.grade === "ร" || g.grade === "มส" ? (g.grade as "ร" | "มส") : "",
                  status: (g.status as GradeEntry["status"]) || "draft",
                };
              }
            });
          }
        }

        if (!cancelled) {
          setEntries(initial);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    load();
    return () => {
      cancelled = true;
    };
  }, [cls.id, cls.schoolId, academicYear, semester, students]);

  function updateEntry(studentId: string, patch: Partial<GradeEntry>) {
    if (isLocked) return;
    setEntries((prev) => {
      const current = prev[studentId] || {
        studentId,
        formativeScore: 0,
        midtermScore: 0,
        finalScore: 0,
        gradeOverride: "" as const,
        status: "draft" as const,
      };
      return {
        ...prev,
        [studentId]: { ...current, ...patch },
      };
    });
  }

  async function handleAutoCalculateFormative() {
    if (isLocked) return;
    if (!isWeightValid) {
      toast({
        variant: "destructive",
        title: "สัดส่วนคะแนนรวมต้องเท่ากับ 100%",
        description: `ผลรวมปัจจุบันคือ ${weightSum}% กรุณาปรับสัดส่วนก่อนคำนวณ`,
      });
      return;
    }

    setCalculating(true);
    try {
      const assignments = await getAssignmentsForClass(cls.id);
      if (assignments.length === 0) {
        toast({
          variant: "destructive",
          title: "ยังไม่มีรายการงานในวิชานี้",
          description: "กรุณาสร้างการบ้าน/แบบทดสอบก่อนใช้การคำนวณอัตโนมัติ",
        });
        return;
      }

      const totalPossible = assignments.reduce((sum, a) => sum + (Number(a.maxScore) || 0), 0);
      if (totalPossible <= 0) {
        toast({
          variant: "destructive",
          title: "คะแนนเต็มรวมของงานเป็น 0",
        });
        return;
      }

      const earnedByStudent: Record<string, number> = {};
      await Promise.all(
        assignments.map(async (a) => {
          const subs = await getSubmissionsForAssignment(a.id);
          for (const sub of subs) {
            if (sub.score !== null && sub.score !== undefined) {
              earnedByStudent[sub.studentId] =
                (earnedByStudent[sub.studentId] || 0) + Number(sub.score);
            }
          }
        }),
      );

      setEntries((prev) => {
        const next = { ...prev };
        for (const s of students) {
          const earned = earnedByStudent[s.id] ?? earnedByStudent[s.studentId] ?? 0;
          const scaled = clamp((earned / totalPossible) * formativeWeight, formativeWeight);
          const current = next[s.id] || {
            studentId: s.id,
            formativeScore: 0,
            midtermScore: 0,
            finalScore: 0,
            gradeOverride: "" as const,
            status: "draft" as const,
          };
          next[s.id] = { ...current, formativeScore: scaled };
        }
        return next;
      });

      toast({
        title: "คำนวณคะแนนเก็บจากงานที่ส่งอัตโนมัติสำเร็จ",
        description: `คำนวณจาก ${assignments.length} ชิ้นงาน ตามสัดส่วน ${formativeWeight}% เรียบร้อยแล้ว`,
      });
    } catch (err) {
      toast({
        variant: "destructive",
        title: "คำนวณคะแนนอัตโนมัติไม่สำเร็จ",
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setCalculating(false);
    }
  }

  async function handleSaveAllGrades() {
    if (isLocked) {
      toast({
        variant: "destructive",
        title: "ไม่สามารถแก้ไขได้",
        description: "ผู้ดูแลระบบได้ล็อกผลการเรียนของภาคเรียนนี้แล้ว",
      });
      return;
    }
    if (!isWeightValid) {
      toast({
        variant: "destructive",
        title: "สัดส่วนคะแนนรวมต้องเท่ากับ 100%",
        description: `ผลรวมปัจจุบันคือ ${weightSum}% กรุณาแก้ไขให้รวมเป็น 100%`,
      });
      return;
    }

    setSaving(true);
    try {
      // 1. Persist to Firestore directly
      if (db) {
        const cfgId = `${cls.id}__${academicYear}__${semester}`;
        await setDoc(
          doc(db, "course_grade_configs", cfgId),
          {
            courseId: cls.id,
            schoolId: cls.schoolId || null,
            academicYear,
            semester,
            formativeWeight,
            midtermWeight,
            finalWeight,
            isLocked: false,
            updatedAt: serverTimestamp(),
          },
          { merge: true },
        );

        await Promise.all(
          students.map((s) => {
            const entry = entries[s.id] || {
              studentId: s.id,
              formativeScore: 0,
              midtermScore: 0,
              finalScore: 0,
              gradeOverride: "",
              status: "published",
            };
            const fScore = clamp(entry.formativeScore, formativeWeight);
            const mScore = clamp(entry.midtermScore, midtermWeight);
            const fiScore = clamp(entry.finalScore, finalWeight);
            const total = clamp(fScore + mScore + fiScore, 100);
            const finalGrade = entry.gradeOverride || computeThaiGrade(total);

            const docId = `${s.id}__${cls.id}__${academicYear}__${semester}`;
            return setDoc(
              doc(db!, "student_grades", docId),
              {
                studentId: s.id,
                studentCode: s.studentId,
                studentName: s.fullName,
                courseId: cls.id,
                courseName: cls.name,
                gradeLevel: cls.gradeLevel || "",
                credits: 1.0,
                schoolId: cls.schoolId || null,
                academicYear,
                semester,
                formativeScore: fScore,
                midtermScore: mScore,
                finalScore: fiScore,
                totalScore: total,
                grade: finalGrade,
                status: "published",
                updatedAt: serverTimestamp(),
              },
              { merge: true },
            );
          }),
        );
      }

      // 2. Also sync to Express PostgreSQL API when available
      await Promise.all(
        students.map((s) => {
          const entry = entries[s.id];
          if (!entry) return Promise.resolve();
          return fetch(`/api/courses/${encodeURIComponent(cls.id)}/grades/calculate`, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "x-user-role": "teacher",
              "x-school-id": cls.schoolId || "",
            },
            body: JSON.stringify({
              studentId: s.id,
              academicYear,
              semester,
              formativeWeight,
              midtermWeight,
              finalWeight,
              formativeScore: entry.formativeScore,
              midtermScore: entry.midtermScore,
              finalScore: entry.finalScore,
              gradeOverride: entry.gradeOverride || undefined,
              status: "published",
            }),
          }).catch(() => null);
        }),
      );

      toast({
        title: "บันทึกผลการเรียนสำเร็จ",
        description: `บันทึกเกรดนักเรียน ${students.length} คน (ปีการศึกษา ${academicYear}/${semester}) เรียบร้อยแล้ว`,
      });
    } catch (err) {
      toast({
        variant: "destructive",
        title: "บันทึกผลการเรียนไม่สำเร็จ",
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setSaving(false);
    }
  }

  const gradeSummary = useMemo(() => {
    let sumTotal = 0;
    let count = 0;
    for (const s of students) {
      const e = entries[s.id];
      if (!e) continue;
      sumTotal += clamp(e.formativeScore + e.midtermScore + e.finalScore, 100);
      count++;
    }
    return {
      avgScore: count > 0 ? (sumTotal / count).toFixed(1) : "0.0",
    };
  }, [students, entries]);

  return (
    <div className="space-y-6">
      {/* Header & Term Selector */}
      <Card className="rounded-2xl border-border bg-card shadow-sm">
        <CardHeader className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div>
            <CardTitle className="text-base sm:text-lg font-bold flex items-center gap-2">
              <i className="fa-solid fa-award text-primary" />
              ระบบตัดเกรดและบันทึกผลการเรียน (เกณฑ์ 8 เกรด)
            </CardTitle>
            <CardDescription className="text-xs mt-1">
              ตั้งค่าสัดส่วนคะแนนเก็บ / กลางภาค / ปลายภาค (รวม 100%) และคำนวณเกรดอัตโนมัติ (4, 3.5, 3, 2.5, 2, 1.5, 1, 0)
            </CardDescription>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {isLocked && (
              <Badge variant="destructive" className="gap-1.5">
                <i className="fa-solid fa-lock" />
                ถูกล็อกโดยแอดมินแล้ว
              </Badge>
            )}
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

        {/* Weight Configuration Bar */}
        <CardContent className="space-y-4">
          <div className="p-4 rounded-xl bg-muted/50 border border-border flex flex-col lg:flex-row lg:items-end justify-between gap-4">
            <div className="grid grid-cols-3 gap-3 flex-1 max-w-xl">
              <div className="space-y-1">
                <label className="text-xs font-semibold text-foreground block">
                  คะแนนเก็บ (%)
                </label>
                <Input
                  type="number"
                  min={0}
                  max={100}
                  disabled={isLocked}
                  value={formativeWeight}
                  onChange={(e) => setFormativeWeight(clamp(Number(e.target.value) || 0, 100))}
                  className="h-9 text-center font-mono font-bold"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-semibold text-foreground block">
                  กลางภาค (%)
                </label>
                <Input
                  type="number"
                  min={0}
                  max={100}
                  disabled={isLocked}
                  value={midtermWeight}
                  onChange={(e) => setMidtermWeight(clamp(Number(e.target.value) || 0, 100))}
                  className="h-9 text-center font-mono font-bold"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-semibold text-foreground block">
                  ปลายภาค (%)
                </label>
                <Input
                  type="number"
                  min={0}
                  max={100}
                  disabled={isLocked}
                  value={finalWeight}
                  onChange={(e) => setFinalWeight(clamp(Number(e.target.value) || 0, 100))}
                  className="h-9 text-center font-mono font-bold"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`px-3 py-1.5 rounded-lg text-xs font-bold border ${
                  isWeightValid
                    ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/30"
                    : "bg-destructive/10 text-destructive border-destructive/30"
                }`}
              >
                รวม: {weightSum}% {isWeightValid ? "(ถูกต้อง)" : "(ต้องเท่ากับ 100%)"}
              </span>

              <Button
                type="button"
                variant="outline"
                disabled={isLocked || calculating || !isWeightValid}
                onClick={handleAutoCalculateFormative}
              >
                <i className={`fa-solid ${calculating ? "fa-circle-notch fa-spin" : "fa-wand-magic-sparkles"} mr-1.5`} />
                คำนวณจากงานที่ส่งอัตโนมัติ
              </Button>

              <Button
                type="button"
                disabled={isLocked || saving || !isWeightValid || students.length === 0}
                onClick={handleSaveAllGrades}
              >
                <i className={`fa-solid ${saving ? "fa-circle-notch fa-spin" : "fa-floppy-disk"} mr-1.5`} />
                บันทึกผลการเรียน
              </Button>
            </div>
          </div>

          {/* Gradebook Table */}
          {loading ? (
            <div className="py-12 text-center text-muted-foreground text-sm">
              <i className="fa-solid fa-circle-notch fa-spin text-primary mr-2" />
              กำลังโหลดข้อมูลผลการเรียน...
            </div>
          ) : students.length === 0 ? (
            <div className="py-12 text-center text-muted-foreground text-sm">
              ยังไม่มีนักเรียนในรายวิชานี้
            </div>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-border">
              <table className="w-full text-left text-xs sm:text-sm">
                <thead className="bg-muted/70 text-xs font-semibold text-muted-foreground border-b border-border">
                  <tr>
                    <th className="py-3 px-3 w-10 text-center">#</th>
                    <th className="py-3 px-3">เลขประจำตัว / ชื่อ-นามสกุล</th>
                    <th className="py-3 px-2 text-center w-28">คะแนนเก็บ ({formativeWeight})</th>
                    <th className="py-3 px-2 text-center w-28">กลางภาค ({midtermWeight})</th>
                    <th className="py-3 px-2 text-center w-28">ปลายภาค ({finalWeight})</th>
                    <th className="py-3 px-3 text-center w-24">คะแนนรวม</th>
                    <th className="py-3 px-3 text-center w-20">เกรด</th>
                    <th className="py-3 px-3 text-center w-32">สถานะพิเศษ (ร / มส)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border bg-card">
                  {students.map((s, idx) => {
                    const entry = entries[s.id] || {
                      studentId: s.id,
                      formativeScore: 0,
                      midtermScore: 0,
                      finalScore: 0,
                      gradeOverride: "",
                      status: "draft",
                    };
                    const total = clamp(
                      entry.formativeScore + entry.midtermScore + entry.finalScore,
                      100,
                    );
                    const computedGrade = entry.gradeOverride || computeThaiGrade(total);

                    return (
                      <tr key={s.id} className="hover:bg-muted/30 transition-colors">
                        <td className="py-2.5 px-3 text-center text-xs text-muted-foreground font-mono">
                          {idx + 1}
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="font-semibold text-foreground">{s.fullName}</div>
                          <div className="text-[11px] text-muted-foreground font-mono">
                            รหัส: {s.studentId || "-"}
                          </div>
                        </td>
                        <td className="py-2.5 px-2">
                          <Input
                            type="number"
                            step="0.5"
                            min={0}
                            max={formativeWeight}
                            disabled={isLocked}
                            value={entry.formativeScore}
                            onChange={(e) =>
                              updateEntry(s.id, {
                                formativeScore: clamp(Number(e.target.value) || 0, formativeWeight),
                              })
                            }
                            className="h-8 text-center font-mono text-xs"
                          />
                        </td>
                        <td className="py-2.5 px-2">
                          <Input
                            type="number"
                            step="0.5"
                            min={0}
                            max={midtermWeight}
                            disabled={isLocked}
                            value={entry.midtermScore}
                            onChange={(e) =>
                              updateEntry(s.id, {
                                midtermScore: clamp(Number(e.target.value) || 0, midtermWeight),
                              })
                            }
                            className="h-8 text-center font-mono text-xs"
                          />
                        </td>
                        <td className="py-2.5 px-2">
                          <Input
                            type="number"
                            step="0.5"
                            min={0}
                            max={finalWeight}
                            disabled={isLocked}
                            value={entry.finalScore}
                            onChange={(e) =>
                              updateEntry(s.id, {
                                finalScore: clamp(Number(e.target.value) || 0, finalWeight),
                              })
                            }
                            className="h-8 text-center font-mono text-xs"
                          />
                        </td>
                        <td className="py-2.5 px-3 text-center font-mono font-bold text-foreground">
                          {total.toFixed(1)}
                        </td>
                        <td className="py-2.5 px-3 text-center">
                          <span
                            className={`inline-flex items-center justify-center min-w-[2.25rem] px-2 py-0.5 rounded-md text-xs font-bold ${
                              computedGrade === "ร" || computedGrade === "มส" || computedGrade === "0"
                                ? "bg-destructive/15 text-destructive"
                                : Number(computedGrade) >= 3
                                ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                                : "bg-primary/15 text-primary"
                            }`}
                          >
                            {computedGrade}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-center">
                          <select
                            disabled={isLocked}
                            value={entry.gradeOverride}
                            onChange={(e) =>
                              updateEntry(s.id, {
                                gradeOverride: e.target.value as "" | "ร" | "มส",
                              })
                            }
                            className="h-8 px-2 rounded-md border border-input bg-background text-xs font-medium text-foreground disabled:opacity-50"
                          >
                            <option value="">ปกติ (ตามคะแนน)</option>
                            <option value="ร">ร (รอการตัดสิน)</option>
                            <option value="มส">มส (ไม่มีสิทธิ์สอบ)</option>
                          </select>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          <div className="flex items-center justify-between text-xs text-muted-foreground pt-1">
            <span>จำนวนนักเรียนทั้งหมด {students.length} คน</span>
            <span>คะแนนเฉลี่ยของห้อง: {gradeSummary.avgScore} คะแนน</span>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
