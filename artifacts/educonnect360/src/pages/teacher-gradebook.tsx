import { useEffect, useState, useRef } from "react";
import { Link, useParams } from "wouter";
import { useToast } from "@/hooks/use-toast";
import {
  getAssignmentById,
  getClassById,
  getSubmissionsForAssignment,
  getUsersByIds,
  deriveSubmissionStatus,
  recordOrUpdateStudentScore,
  bulkRecordScores,
} from "@/lib/firestore";
import { parseExcelOrCsv, exportToExcel } from "@/lib/excel-helper";
import { TeacherNav } from "@/components/teacher-nav";
import { ClassroomAttachmentList } from "@/components/classroom-attachments";
import type { Assignment, Class, Submission, User } from "@/types";

const STATUS_META: Record<string, { label: string; className: string; icon: string }> = {
  submitted: { label: "ส่งแล้ว", className: "bg-emerald-500/10 text-emerald-600", icon: "fa-circle-check" },
  late: { label: "ส่งช้า", className: "bg-amber-500/10 text-amber-600", icon: "fa-triangle-exclamation" },
  missing: { label: "ยังไม่ส่ง", className: "bg-red-500/10 text-red-600", icon: "fa-circle-xmark" },
  pending: { label: "รอกำหนดส่ง", className: "bg-muted text-muted-foreground", icon: "fa-hourglass-half" },
};

export default function TeacherGradebook() {
  const { classId, assignmentId } = useParams<{ classId: string; assignmentId: string }>();
  const { toast } = useToast();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [cls, setCls] = useState<Class | null>(null);
  const [assignment, setAssignment] = useState<Assignment | null>(null);
  const [students, setStudents] = useState<User[]>([]);
  const [submissions, setSubmissions] = useState<Submission[]>([]);
  const [loading, setLoading] = useState(true);
  const [scoreDrafts, setScoreDrafts] = useState<Record<string, string>>({});
  const [feedbackDrafts, setFeedbackDrafts] = useState<Record<string, string>>({});
  const [savingStudentId, setSavingStudentId] = useState<string | null>(null);
  const [editingStudentId, setEditingStudentId] = useState<string | null>(null);
  const [uploadingExcel, setUploadingExcel] = useState(false);

  // Review & manual score entry modal state
  const [reviewingStudent, setReviewingStudent] = useState<User | null>(null);
  const [reviewScoreInput, setReviewScoreInput] = useState<string>("");
  const [reviewScoreError, setReviewScoreError] = useState<string>("");
  const [reviewFeedback, setReviewFeedback] = useState<string>("");
  const [savingReview, setSavingReview] = useState(false);

  async function load() {
    setLoading(true);
    try {
      const [foundClass, foundAssignment] = await Promise.all([
        getClassById(classId),
        getAssignmentById(assignmentId),
      ]);
      setCls(foundClass);
      setAssignment(foundAssignment);
      if (foundClass) {
        const [rosterUsers, subs] = await Promise.all([
          getUsersByIds(foundClass.studentIds),
          getSubmissionsForAssignment(assignmentId),
        ]);
        setStudents(rosterUsers);
        setSubmissions(subs);
      }
    } catch (err) {
      toast({
        variant: "destructive",
        title: "โหลดสมุดคะแนนไม่สำเร็จ",
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [classId, assignmentId]);

  function openReviewModal(student: User, submission?: Submission) {
    const initialScore =
      submission?.score !== null && submission?.score !== undefined
        ? String(submission.score)
        : "";
    setReviewScoreInput(initialScore);
    setReviewScoreError("");
    setReviewFeedback(submission?.feedback || "");
    setReviewingStudent(student);
  }

  async function handleSaveReview() {
    if (!reviewingStudent || !assignment) return;
    const maxScore = assignment.maxScore;
    const parsed = Number(reviewScoreInput);
    if (reviewScoreInput.trim() === "" || Number.isNaN(parsed) || parsed < 0 || parsed > maxScore) {
      setReviewScoreError(`กรุณากรอกคะแนนระหว่าง 0 ถึง ${maxScore}`);
      toast({
        variant: "destructive",
        title: "คะแนนไม่ถูกต้อง",
        description: `คะแนนต้องอยู่ระหว่าง 0 ถึง ${maxScore} คะแนน`,
      });
      return;
    }

    setSavingReview(true);
    try {
      await recordOrUpdateStudentScore(
        assignmentId,
        reviewingStudent.id,
        parsed,
        reviewFeedback,
      );
      toast({
        title: "บันทึกคะแนนหลังตรวจงานสำเร็จ",
        description: `${reviewingStudent.displayName || reviewingStudent.fullName}: ${parsed}/${maxScore} คะแนน`,
      });
      setReviewingStudent(null);
      await load();
    } catch (err) {
      toast({
        variant: "destructive",
        title: "บันทึกคะแนนไม่สำเร็จ",
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setSavingReview(false);
    }
  }

  async function handleSaveScore(studentId: string, maxScore: number) {
    const raw = scoreDrafts[studentId];
    const score = Number(raw);
    if (raw === undefined || raw === "" || Number.isNaN(score) || score < 0 || score > maxScore) {
      toast({
        variant: "destructive",
        title: "คะแนนไม่ถูกต้อง",
        description: `กรุณากรอกคะแนนระหว่าง 0 ถึง ${maxScore}`,
      });
      return;
    }

    setSavingStudentId(studentId);
    try {
      const inlineFeedback = feedbackDrafts[studentId];
      await recordOrUpdateStudentScore(assignmentId, studentId, score, inlineFeedback);
      toast({ title: "บันทึกคะแนนและความเห็นสำเร็จ" });
      setEditingStudentId(null);
      await load();
    } catch (err) {
      toast({
        variant: "destructive",
        title: "บันทึกคะแนนไม่สำเร็จ",
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setSavingStudentId(null);
    }
  }

  // Export template with students for teachers to grade in Excel
  async function handleDownloadExcelTemplate() {
    if (!students || students.length === 0) {
      toast({
        variant: "destructive",
        title: "ไม่มีรายชื่อนักเรียน",
        description: "ยังไม่มีนักเรียนในห้องเรียนนี้",
      });
      return;
    }

    const submissionByStudent = new Map(submissions.map((s) => [s.studentId, s]));
    const data = students.map((s, idx) => {
      const sub = submissionByStudent.get(s.id);
      return {
        "ลำดับ": idx + 1,
        "รหัสนักเรียน": s.studentId || s.id,
        "ชื่อ-นามสกุล": s.displayName || s.fullName || "",
        "ระดับชั้น/ห้อง": s.gradeLevel || cls?.gradeLevel || "",
        [`คะแนน (เต็ม ${assignment?.maxScore || 100})`]: sub?.score !== null && sub?.score !== undefined ? sub.score : "",
      };
    });

    try {
      await exportToExcel(
        data,
        `คะแนน_${assignment?.title || "การบ้าน"}_${cls?.name || "ห้องเรียน"}`,
        "คะแนนเก็บ",
      );
      toast({
        title: "ดาวน์โหลดแม่แบบ Excel สำเร็จ",
        description: "คุณสามารถกรอกคะแนนแล้วอัปโหลดกลับเข้าสู่ระบบได้ทันที",
      });
    } catch (err) {
      toast({
        variant: "destructive",
        title: "ดาวน์โหลดไม่สำเร็จ",
        description: err instanceof Error ? err.message : "กรุณาลองใหม่อีกครั้ง",
      });
    }
  }

  // Handle uploading Excel file with scores
  async function handleExcelUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploadingExcel(true);
    try {
      const rows = await parseExcelOrCsv(file);
      if (!rows || rows.length === 0) {
        throw new Error("ไม่พบข้อมูลในไฟล์ที่อัปโหลด");
      }

      // Map rows to student scores
      const idToStudent = new Map<string, User>();
      students.forEach((s) => {
        if (s.studentId) idToStudent.set(s.studentId.trim(), s);
        if (s.id) idToStudent.set(s.id.trim(), s);
        const name = (s.displayName || s.fullName || "").trim();
        if (name) idToStudent.set(name, s);
      });

      const gradesToSave: Array<{ studentId: string; score: number }> = [];

      for (const row of rows) {
        // Find student ID or Name column
        const rawId = (row["รหัสนักเรียน"] || row["studentId"] || row["ID"] || row["รหัส"] || "").toString().trim();
        const rawName = (row["ชื่อ-นามสกุล"] || row["ชื่อ"] || row["fullName"] || row["name"] || "").toString().trim();

        const student = (rawId && idToStudent.get(rawId)) || (rawName && idToStudent.get(rawName));
        if (!student) continue;

        // Find score column
        let rawScore = "";
        for (const key of Object.keys(row)) {
          if (key.includes("คะแนน") || key.toLowerCase().includes("score") || key.toLowerCase().includes("point")) {
            rawScore = row[key];
            break;
          }
        }

        if (rawScore !== "" && rawScore !== undefined && rawScore !== null) {
          const numScore = Number(rawScore);
          if (!Number.isNaN(numScore) && numScore >= 0 && numScore <= (assignment?.maxScore || 100)) {
            gradesToSave.push({
              studentId: student.id,
              score: numScore,
            });
          }
        }
      }

      if (gradesToSave.length === 0) {
        throw new Error("ไม่พบคะแนนที่ตรงกับรายชื่อนักเรียนในห้องนี้ กรุณาตรวจสอบหัวตาราง (รหัสนักเรียน / คะแนน)");
      }

      const result = await bulkRecordScores(assignmentId, gradesToSave);
      toast({
        title: "นำเข้าคะแนนสำเร็จ!",
        description: `อัปเดตคะแนนให้นักเรียนแล้ว ${result.successCount} คน`,
      });

      await load();
    } catch (err) {
      toast({
        variant: "destructive",
        title: "อัปโหลดคะแนนไม่สำเร็จ",
        description: err instanceof Error ? err.message : "กรุณาตรวจสอบรูปแบบไฟล์ Excel",
      });
    } finally {
      setUploadingExcel(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
    }
  }

  if (loading) {
    return (
      <div className="min-h-[100dvh] w-full bg-background flex items-center justify-center">
        <div className="flex items-center gap-3 text-muted-foreground">
          <i className="fa-solid fa-circle-notch fa-spin text-primary text-xl" /> กำลังโหลด...
        </div>
      </div>
    );
  }

  if (!cls || !assignment) {
    return (
      <div className="min-h-[100dvh] w-full bg-background flex flex-col items-center justify-center gap-4">
        <p className="text-muted-foreground">ไม่พบข้อมูลการบ้านนี้</p>
        <Link href="/teacher" className="text-primary font-semibold hover:underline">
          กลับหน้าห้องเรียน
        </Link>
      </div>
    );
  }

  const submissionByStudent = new Map(submissions.map((s) => [s.studentId, s]));
  const gradedCount = submissions.filter((s) => s.score !== null && s.score !== undefined).length;
  const submittedCount = submissions.length;

  return (
    <div className="min-h-[100dvh] w-full bg-background overflow-x-clip font-sans pb-16">
      <TeacherNav />

      <main className="relative z-10 max-w-4xl mx-auto px-4 sm:px-6 md:px-10 py-8">
        <Link
          href={`/teacher/classes/${cls.id}`}
          className="inline-flex items-center gap-2 text-sm font-semibold text-muted-foreground hover:text-primary transition-colors mb-6"
        >
          <i className="fa-solid fa-arrow-left" /> {cls.name}
        </Link>

        {/* Assignment Header Card */}
        <div className="glass-panel rounded-3xl p-6 sm:p-8 mb-6">
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 mb-4">
            <div>
              <div className="flex items-center gap-2 mb-1">
                <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-primary/10 text-primary">
                  {cls.name} ({cls.gradeLevel})
                </span>
                <span className="text-xs text-muted-foreground">
                  ตรวจแล้ว {gradedCount}/{students.length} คน
                </span>
              </div>
              <h1 className="text-2xl font-extrabold text-foreground">{assignment.title}</h1>
              {assignment.description && (
                <p className="text-sm text-muted-foreground mt-1 whitespace-pre-line">{assignment.description}</p>
              )}
              <ClassroomAttachmentList attachments={assignment.attachments} />
            </div>

            {/* Excel Actions for Teachers */}
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                onClick={handleDownloadExcelTemplate}
                className="px-3.5 py-2 rounded-xl bg-card border border-border hover:bg-muted text-foreground text-xs font-semibold transition flex items-center gap-1.5 shadow-xs cursor-pointer"
                title="ดาวน์โหลดแม่แบบ Excel ที่มีรายชื่อนักเรียนในห้องนี้พร้อมกรอกคะแนน"
              >
                <i className="fa-solid fa-file-excel text-emerald-600" />
                <span>ดาวน์โหลด Excel</span>
              </button>

              <label className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition flex items-center gap-1.5 shadow-xs cursor-pointer">
                {uploadingExcel ? (
                  <i className="fa-solid fa-circle-notch fa-spin" />
                ) : (
                  <i className="fa-solid fa-file-import" />
                )}
                <span>{uploadingExcel ? "กำลังนำเข้า..." : "อัปโหลดคะแนน Excel"}</span>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".xlsx, .xls, .csv"
                  className="hidden"
                  onChange={handleExcelUpload}
                  disabled={uploadingExcel}
                />
              </label>
            </div>
          </div>

          <div className="flex flex-wrap gap-4 text-xs sm:text-sm pt-4 border-t border-border/40">
            <span className="flex items-center gap-1.5 text-muted-foreground">
              <i className="fa-solid fa-calendar text-primary/70" /> กำหนดส่ง{" "}
              {assignment.dueDate && !Number.isNaN(new Date(assignment.dueDate + "T00:00:00").getTime())
                ? new Date(assignment.dueDate + "T00:00:00").toLocaleDateString("th-TH", {
                    day: "numeric",
                    month: "long",
                    year: "numeric",
                  })
                : "-"}
            </span>
            <span className="flex items-center gap-1.5 text-muted-foreground">
              <i className="fa-solid fa-star text-amber-500" /> คะแนนเต็ม {assignment.maxScore} คะแนน
            </span>
            <span className="flex items-center gap-1.5 text-muted-foreground">
              <i className="fa-solid fa-users text-primary/70" /> ส่งแล้วในระบบ {submittedCount}/{students.length} คน
            </span>
          </div>
        </div>

        {/* Gradebook Table */}
        <div className="glass-panel rounded-3xl overflow-hidden shadow-sm">
          <div className="grid grid-cols-[1.5fr_1fr_1.5fr] sm:grid-cols-[2fr_1fr_1fr_1.5fr] gap-3 px-6 py-3.5 text-xs font-bold text-muted-foreground uppercase tracking-wide border-b border-border/60 bg-muted/30">
            <span>นักเรียน</span>
            <span className="hidden sm:block">สถานะการส่ง</span>
            <span>หลักฐานงาน</span>
            <span className="text-right sm:text-left">บันทึกคะแนน</span>
          </div>

          <ul className="divide-y divide-border/60">
            {students.length === 0 ? (
              <li className="p-8 text-center text-muted-foreground text-sm">
                ยังไม่มีนักเรียนในห้องเรียนนี้
              </li>
            ) : (
              students.map((student) => {
                const submission = submissionByStudent.get(student.id);
                const status = deriveSubmissionStatus(assignment, submission);
                const meta = STATUS_META[status];
                const currentScore = submission?.score;
                const isEditing = editingStudentId === student.id;

                return (
                  <li
                    key={student.id}
                    className="grid grid-cols-[1.5fr_1fr_1.5fr] sm:grid-cols-[2fr_1fr_1fr_1.5fr] gap-3 px-6 py-4 items-center hover:bg-muted/20 transition-colors"
                  >
                    <div>
                      <span className="font-semibold text-foreground text-sm block truncate">
                        {student.displayName || student.fullName}
                      </span>
                      {student.studentId && (
                        <span className="text-[11px] text-muted-foreground font-mono">
                          รหัส: {student.studentId}
                        </span>
                      )}
                    </div>

                    <span
                      className={`hidden sm:inline-flex w-fit items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold ${meta.className}`}
                    >
                      <i className={`fa-solid ${meta.icon}`} /> {meta.label}
                    </span>

                    <div className="text-xs text-muted-foreground space-y-1 min-w-0">
                      {(() => {
                        const linkUrl =
                          submission?.externalLink ||
                          submission?.attachments?.find((a) => a.kind === "link")?.url ||
                          null;
                        return linkUrl ? (
                          <a
                            href={linkUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-blue-500/10 hover:bg-blue-500/20 text-blue-700 dark:text-blue-300 border border-blue-500/30 font-semibold text-[11px] transition"
                          >
                            <i className="fa-solid fa-up-right-from-square text-[10px]" />
                            <span>เปิดดูลิงก์งาน / คลิปวิดีโอ</span>
                          </a>
                        ) : null;
                      })()}
                      {submission?.attachments && submission.attachments.filter((a) => a.kind !== "link").length > 0 ? (
                        <ClassroomAttachmentList
                          attachments={submission.attachments.filter((a) => a.kind !== "link")}
                          compact
                        />
                      ) : submission?.fileName ? (
                        <span className="inline-flex items-center gap-1.5 text-primary truncate max-w-[10rem]">
                          <i className="fa-solid fa-paperclip" /> {submission.fileName}
                        </span>
                      ) : null}
                      {submission?.content ? (
                        <p className="italic text-[11px] line-clamp-2 text-foreground/80" title={submission.content}>
                          &ldquo;{submission.content}&rdquo;
                        </p>
                      ) : !submission?.externalLink &&
                        !(submission?.attachments && submission.attachments.length > 0) &&
                        !submission?.fileName ? (
                        <span className="text-muted-foreground/75 italic">ยังไม่ได้ส่งในระบบ (ให้คะแนนได้เลย)</span>
                      ) : null}
                      {submission?.feedback && (
                        <p className="text-[11px] text-amber-700 dark:text-amber-300 font-medium line-clamp-2" title={submission.feedback}>
                          <i className="fa-solid fa-comment-dots mr-1" />
                          ความเห็นครู: {submission.feedback}
                        </p>
                      )}
                    </div>

                    {/* Direct Score Entry & Review Modal Trigger */}
                    <div className="flex items-center justify-end sm:justify-start gap-2 flex-wrap">
                      <button
                        type="button"
                        onClick={() => openReviewModal(student, submission)}
                        className="px-2.5 py-1.5 rounded-lg border border-primary/30 bg-primary/10 hover:bg-primary/20 text-primary text-xs font-semibold transition inline-flex items-center gap-1 cursor-pointer"
                        title="ตรวจงานหรือให้คะแนนได้ทันที แม้เด็กไม่ได้ส่งไฟล์ในเว็บ"
                      >
                        <i className="fa-solid fa-clipboard-check text-[11px]" />
                        <span>ตรวจ / ให้คะแนน</span>
                      </button>

                      {currentScore !== null && currentScore !== undefined && !isEditing ? (
                        <div className="flex items-center gap-1.5">
                          <span className="font-bold text-primary text-sm px-2.5 py-1 rounded-lg bg-primary/10">
                            {currentScore} / {assignment.maxScore}
                          </span>
                          <button
                            onClick={() => {
                              setScoreDrafts((prev) => ({ ...prev, [student.id]: String(currentScore) }));
                              setFeedbackDrafts((prev) => ({ ...prev, [student.id]: submission?.feedback || "" }));
                              setEditingStudentId(student.id);
                            }}
                            className="text-xs text-muted-foreground hover:text-primary transition-colors p-1 cursor-pointer"
                            title="แก้ไขคะแนนและความเห็นด่วน"
                          >
                            <i className="fa-solid fa-pen-to-square" />
                          </button>
                        </div>
                      ) : (
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <input
                            type="number"
                            min={0}
                            max={assignment.maxScore}
                            step="any"
                            placeholder={`0-${assignment.maxScore}`}
                            value={scoreDrafts[student.id] ?? (currentScore !== null && currentScore !== undefined ? String(currentScore) : "")}
                            onChange={(e) => {
                              const raw = e.target.value;
                              if (raw === "") {
                                setScoreDrafts((prev) => ({ ...prev, [student.id]: "" }));
                                return;
                              }
                              const num = Number(raw);
                              if (Number.isNaN(num)) return;
                              if (num < 0) {
                                setScoreDrafts((prev) => ({ ...prev, [student.id]: "0" }));
                                return;
                              }
                              if (num > assignment.maxScore) {
                                toast({
                                  variant: "destructive",
                                  title: "เกินคะแนนเต็ม",
                                  description: `คะแนนต้องไม่เกิน ${assignment.maxScore} คะแนน`,
                                });
                                setScoreDrafts((prev) => ({
                                  ...prev,
                                  [student.id]: String(assignment.maxScore),
                                }));
                                return;
                              }
                              setScoreDrafts((prev) => ({ ...prev, [student.id]: raw }));
                            }}
                            className="w-20 px-2.5 py-1.5 rounded-lg bg-background/80 border border-border text-sm font-semibold text-foreground focus:outline-none focus:ring-2 focus:ring-primary/80"
                          />
                          <input
                            type="text"
                            placeholder="ความเห็นถึงนักเรียน (ไม่บังคับ)"
                            value={feedbackDrafts[student.id] ?? (submission?.feedback || "")}
                            onChange={(e) =>
                              setFeedbackDrafts((prev) => ({ ...prev, [student.id]: e.target.value }))
                            }
                            className="w-36 px-2.5 py-1.5 rounded-lg bg-background/80 border border-border text-xs text-foreground focus:outline-none focus:ring-2 focus:ring-primary/80"
                          />
                          <button
                            onClick={() => handleSaveScore(student.id, assignment.maxScore)}
                            disabled={savingStudentId === student.id}
                            className="px-3 py-1.5 rounded-lg bg-primary text-primary-foreground text-xs font-semibold hover:bg-primary/90 transition-all disabled:opacity-60 cursor-pointer shadow-xs"
                          >
                            {savingStudentId === student.id ? (
                              <i className="fa-solid fa-circle-notch fa-spin text-xs" />
                            ) : (
                              "บันทึก"
                            )}
                          </button>
                          {isEditing && (
                            <button
                              onClick={() => setEditingStudentId(null)}
                              className="px-2 py-1.5 rounded-lg text-muted-foreground hover:bg-muted text-xs transition-colors cursor-pointer"
                            >
                              ยกเลิก
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  </li>
                );
              })
            )}
          </ul>
        </div>
      </main>

      {/* Modal: Review Submission & Manual Score Entry */}
      {reviewingStudent && (() => {
        const sub = submissionByStudent.get(reviewingStudent.id);
        const maxScore = assignment.maxScore;

        return (
          <div
            role="dialog"
            aria-modal="true"
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65 backdrop-blur-xs"
            onClick={() => !savingReview && setReviewingStudent(null)}
          >
            <div
              className="w-full max-w-lg bg-card text-card-foreground border border-border rounded-2xl p-6 shadow-2xl space-y-5 max-h-[92vh] overflow-y-auto"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between pb-3 border-b border-border">
                <div>
                  <h2 className="text-base sm:text-lg font-bold text-foreground">
                    ตรวจงานและให้คะแนน: {reviewingStudent.displayName || reviewingStudent.fullName}
                  </h2>
                  <p className="text-xs text-muted-foreground">
                    {assignment.title} &middot; คะแนนเต็ม {maxScore} คะแนน
                  </p>
                </div>
                <button
                  type="button"
                  disabled={savingReview}
                  onClick={() => setReviewingStudent(null)}
                  className="w-8 h-8 rounded-lg hover:bg-muted text-muted-foreground flex items-center justify-center cursor-pointer"
                >
                  <i className="fa-solid fa-xmark" />
                </button>
              </div>

              {/* Student's Submitted Work */}
              <div className="p-3.5 rounded-xl bg-muted/50 border border-border space-y-2">
                <p className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                  <i className="fa-solid fa-file-lines text-primary" />
                  งานที่นักเรียนส่ง
                </p>
                {(() => {
                  const modalLinkUrl =
                    sub?.externalLink ||
                    sub?.attachments?.find((a) => a.kind === "link")?.url ||
                    null;
                  return modalLinkUrl ? (
                    <a
                      href={modalLinkUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold transition shadow-xs"
                    >
                      <i className="fa-solid fa-up-right-from-square" />
                      <span>เปิดดูลิงก์งาน / คลิปวิดีโอ</span>
                    </a>
                  ) : null;
                })()}
                {sub?.attachments && sub.attachments.filter((a) => a.kind !== "link").length > 0 && (
                  <ClassroomAttachmentList
                    attachments={sub.attachments.filter((a) => a.kind !== "link")}
                  />
                )}
                {sub?.content ? (
                  <p className="text-xs text-foreground whitespace-pre-line bg-background p-2.5 rounded-lg border border-border">
                    {sub.content}
                  </p>
                ) : !sub?.externalLink &&
                  !(sub?.attachments && sub.attachments.length > 0) &&
                  !sub?.fileName ? (
                  <p className="text-xs text-muted-foreground italic">
                    นักเรียนยังไม่ได้ส่งไฟล์ในระบบ (กรณีส่งงานกับครูโดยตรงหรือไม่มีโทรศัพท์ ครูสามารถพิมพ์ให้คะแนนด้านล่างได้ทันที)
                  </p>
                ) : null}
              </div>

              {/* Manual Score Input (clamped 0..maxScore) */}
              <div className="space-y-2">
                <label className="text-xs font-bold text-foreground block">
                  พิมพ์คะแนนที่ได้ (0 – {maxScore} คะแนน)
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    min={0}
                    max={maxScore}
                    step="any"
                    autoFocus
                    placeholder={`กรอกคะแนน 0 - ${maxScore}`}
                    value={reviewScoreInput}
                    onChange={(e) => {
                      const raw = e.target.value;
                      if (raw === "") {
                        setReviewScoreInput("");
                        setReviewScoreError("");
                        return;
                      }
                      const num = Number(raw);
                      if (Number.isNaN(num)) return;
                      if (num < 0) {
                        setReviewScoreInput("0");
                        setReviewScoreError("คะแนนต้องไม่น้อยกว่า 0");
                        return;
                      }
                      if (num > maxScore) {
                        setReviewScoreInput(String(maxScore));
                        setReviewScoreError(`ไม่สามารถให้คะแนนเกินคะแนนเต็ม ${maxScore} คะแนนได้`);
                        return;
                      }
                      setReviewScoreError("");
                      setReviewScoreInput(raw);
                    }}
                    className="w-36 h-10 px-3 rounded-lg border border-input bg-background text-center font-mono font-bold text-base text-primary focus:outline-none focus:ring-2 focus:ring-primary"
                  />
                  <span className="text-sm font-semibold text-muted-foreground">/ {maxScore} คะแนน</span>
                </div>
                {reviewScoreError && (
                  <p className="text-xs font-medium text-destructive">
                    <i className="fa-solid fa-circle-exclamation mr-1" />
                    {reviewScoreError}
                  </p>
                )}
              </div>

              {/* Optional Feedback */}
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-foreground block">
                  ความเห็น / เหตุผลการหักคะแนน (ไม่บังคับ)
                </label>
                <textarea
                  rows={2}
                  value={reviewFeedback}
                  onChange={(e) => setReviewFeedback(e.target.value)}
                  placeholder="เช่น ทำไม่ตรงโจทย์ข้อ 2, ขาดแสดงวิธีทำ, ยอดเยี่ยมมาก"
                  className="w-full px-3 py-2 rounded-lg border border-input bg-background text-xs text-foreground placeholder:text-muted-foreground"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-border">
                <button
                  type="button"
                  disabled={savingReview}
                  onClick={() => setReviewingStudent(null)}
                  className="h-9 px-4 rounded-lg border border-border bg-card hover:bg-muted text-xs font-semibold text-foreground cursor-pointer"
                >
                  ยกเลิก
                </button>
                <button
                  type="button"
                  disabled={savingReview}
                  onClick={handleSaveReview}
                  className="h-9 px-5 rounded-lg bg-primary hover:bg-primary/90 text-primary-foreground text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  {savingReview ? (
                    <>
                      <i className="fa-solid fa-circle-notch fa-spin" /> กำลังบันทึก...
                    </>
                  ) : (
                    <>
                      <i className="fa-solid fa-check" /> บันทึกคะแนน ({reviewScoreInput || 0}/{maxScore})
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
