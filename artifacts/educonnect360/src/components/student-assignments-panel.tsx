import { useEffect, useRef, useState } from "react";
import { useToast } from "@/hooks/use-toast";
import {
  deriveSubmissionStatus,
  getAssignmentsForClass,
  getSubmissionForStudent,
  submitAssignment,
} from "@/lib/firestore";
import { formatFileSize, uploadClassroomFile } from "@/lib/file-upload";
import { ClassroomAttachmentList } from "@/components/classroom-attachments";
import type { Assignment, AttachmentFile, Submission } from "@/types";

const BLOCKED_VIDEO_EXT_RE = /\.(mp4|mov|avi|mkv|webm|wmv|flv)$/i;
const ALLOWED_DOC_EXT_RE = /\.(pdf|doc|docx|xls|xlsx|ppt|pptx|jpg|jpeg|png|zip)$/i;
const ALLOWED_ACCEPT_ATTR = ".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.jpg,.jpeg,.png,.zip";
const MAX_SUBMISSION_FILE_BYTES = 15 * 1024 * 1024;

const STATUS_META: Record<string, { label: string; className: string; icon: string }> = {
  submitted: { label: "ส่งแล้ว", className: "bg-emerald-500/10 text-emerald-600", icon: "fa-circle-check" },
  late: { label: "ส่งช้า", className: "bg-amber-500/10 text-amber-600", icon: "fa-triangle-exclamation" },
  missing: { label: "ยังไม่ส่ง", className: "bg-red-500/10 text-red-600", icon: "fa-circle-xmark" },
  pending: { label: "รอส่ง", className: "bg-muted text-muted-foreground", icon: "fa-hourglass-half" },
};

function formatDueDate(dueDate: string): string {
  return new Date(dueDate + "T00:00:00").toLocaleDateString("th-TH", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

export function StudentAssignmentsPanel({
  classId,
  studentId,
  studentName,
}: {
  classId: string;
  studentId: string;
  studentName: string;
}) {
  const { toast } = useToast();
  const [assignments, setAssignments] = useState<Assignment[] | null>(null);
  const [submissions, setSubmissions] = useState<Record<string, Submission | null>>({});
  const [activeAssignment, setActiveAssignment] = useState<Assignment | null>(null);

  async function refresh() {
    try {
      const list = await getAssignmentsForClass(classId);
      setAssignments(list);
      const entries = await Promise.all(
        list.map(async (a) => [a.id, await getSubmissionForStudent(a.id, studentId)] as const),
      );
      setSubmissions(Object.fromEntries(entries));
    } catch (err) {
      toast({
        variant: "destructive",
        title: "โหลดรายการการบ้านไม่สำเร็จ",
        description: err instanceof Error ? err.message : undefined,
      });
    }
  }

  useEffect(() => {
    refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [classId, studentId]);

  if (assignments === null) {
    return (
      <div className="flex items-center justify-center py-10 text-muted-foreground gap-2">
        <i className="fa-solid fa-circle-notch fa-spin text-primary" /> กำลังโหลดการบ้าน...
      </div>
    );
  }

  if (assignments.length === 0) {
    return (
      <div className="glass-panel rounded-3xl p-10 text-center w-full">
        <i className="fa-solid fa-file-pen text-3xl text-primary/40 mb-3" />
        <p className="text-muted-foreground">ยังไม่มีการบ้านในห้องเรียนนี้</p>
      </div>
    );
  }

  return (
    <div className="w-full space-y-3">
      {assignments.map((a) => {
        const submission = submissions[a.id] ?? null;
        const status = deriveSubmissionStatus(a, submission ?? undefined);
        const meta = STATUS_META[status];
        return (
          <div key={a.id} className="glass-panel rounded-2xl p-5 text-left">
            <div className="flex items-start justify-between gap-3 mb-2">
              <div className="min-w-0 flex-1">
                <p className="font-bold text-foreground truncate">{a.title}</p>
                <p className="text-sm text-muted-foreground line-clamp-2">{a.description}</p>
                <ClassroomAttachmentList attachments={a.attachments} compact />
              </div>
              <span className={`shrink-0 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold ${meta.className}`}>
                <i className={`fa-solid ${meta.icon}`} /> {meta.label}
              </span>
            </div>
            <div className="flex items-center justify-between mt-3">
              <div>
                <p className="text-xs text-muted-foreground">
                  กำหนดส่ง {formatDueDate(a.dueDate)} &middot; คะแนนเต็ม {a.maxScore}
                  {submission?.score != null && (
                    <span className="text-primary font-bold"> &middot; ได้ {submission.score}/{a.maxScore}</span>
                  )}
                </p>
                {submission?.feedback && (
                  <p className="text-[11px] text-amber-700 dark:text-amber-300 mt-1">
                    ความเห็นจากครู: {submission.feedback}
                  </p>
                )}
              </div>
              <button
                onClick={() => setActiveAssignment(a)}
                className="px-4 py-2 rounded-lg bg-primary/10 text-primary text-sm font-semibold hover:bg-primary/20 transition-all"
              >
                {submission ? "ดู/ส่งใหม่" : "ส่งงาน"}
              </button>
            </div>
          </div>
        );
      })}

      {activeAssignment && (
        <SubmitAssignmentModal
          assignment={activeAssignment}
          studentId={studentId}
          studentName={studentName}
          existing={submissions[activeAssignment.id] ?? null}
          onClose={() => setActiveAssignment(null)}
          onSubmitted={() => {
            setActiveAssignment(null);
            refresh();
          }}
        />
      )}
    </div>
  );
}

function SubmitAssignmentModal({
  assignment,
  studentId,
  studentName,
  existing,
  onClose,
  onSubmitted,
}: {
  assignment: Assignment;
  studentId: string;
  studentName: string;
  existing: Submission | null;
  onClose: () => void;
  onSubmitted: () => void;
}) {
  const { toast } = useToast();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const existingLink =
    existing?.externalLink ||
    existing?.attachments?.find((a) => a.kind === "link")?.url ||
    "";
  const [submitTab, setSubmitTab] = useState<"file" | "link">(
    existing?.submissionType === "link" || Boolean(existingLink) ? "link" : "file",
  );
  const [content, setContent] = useState(existing?.content ?? "");
  const [attachments, setAttachments] = useState<AttachmentFile[]>(
    (existing?.attachments ?? []).filter((a) => a.kind !== "link"),
  );
  const [externalLink, setExternalLink] = useState(existingLink);
  const [uploadingFile, setUploadingFile] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [videoAlertMsg, setVideoAlertMsg] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function handleFileSelect(fileList: FileList | null) {
    if (!fileList || fileList.length === 0) return;
    setVideoAlertMsg("");
    const current = [...attachments];

    for (const file of Array.from(fileList)) {
      if (file.type.toLowerCase().startsWith("video/") || BLOCKED_VIDEO_EXT_RE.test(file.name)) {
        const msg =
          "ระบบไม่อนุญาตให้อัปโหลดไฟล์วิดีโอโดยตรง กรุณาสลับไปที่แท็บ 'แนบลิงก์งาน / คลิปวิดีโอ' เพื่อส่งเป็นลิงก์ URL แทนครับ";
        setVideoAlertMsg(msg);
        toast({
          variant: "destructive",
          title: "ไม่สามารถอัปโหลดไฟล์วิดีโอโดยตรงได้",
          description: msg,
        });
        continue;
      }

      if (!ALLOWED_DOC_EXT_RE.test(file.name)) {
        toast({
          variant: "destructive",
          title: `ไฟล์ "${file.name}" ไม่รองรับ`,
          description:
            "รองรับเฉพาะไฟล์ .pdf, .doc, .docx, .xls, .xlsx, .ppt, .pptx, .jpg, .jpeg, .png และ .zip เท่านั้น",
        });
        continue;
      }

      if (file.size > MAX_SUBMISSION_FILE_BYTES) {
        toast({
          variant: "destructive",
          title: `ไฟล์ "${file.name}" มีขนาดเกิน 15 MB`,
          description: "กรุณาลดขนาดไฟล์ให้ไม่เกิน 15 MB หรือแนบเป็นลิงก์แทนครับ",
        });
        continue;
      }

      setUploadingFile(true);
      setUploadProgress(10);
      try {
        const uploaded = await uploadClassroomFile(
          file,
          `submissions/${assignment.id}/${studentId}`,
          (pct) => setUploadProgress(pct),
        );
        current.push(uploaded);
        setAttachments([...current]);
      } catch (err) {
        toast({
          variant: "destructive",
          title: `อัปโหลดไฟล์ "${file.name}" ไม่สำเร็จ`,
          description: err instanceof Error ? err.message : undefined,
        });
      } finally {
        setUploadingFile(false);
        setUploadProgress(0);
      }
    }

    if (fileInputRef.current) fileInputRef.current.value = "";
  }

  async function handleSubmit() {
    if (submitTab === "link") {
      const trimmedLink = externalLink.trim();
      if (!trimmedLink) {
        toast({ variant: "destructive", title: "กรุณาวางลิงก์งานหรือคลิปวิดีโอก่อนส่ง" });
        return;
      }
      const normalized = /^https?:\/\//i.test(trimmedLink) ? trimmedLink : `https://${trimmedLink}`;
      try {
        const u = new URL(normalized);
        if (u.protocol !== "http:" && u.protocol !== "https:") {
          throw new Error("Invalid protocol");
        }
      } catch {
        toast({
          variant: "destructive",
          title: "รูปแบบลิงก์ URL ไม่ถูกต้อง",
          description: "กรุณาวางลิงก์ที่ขึ้นต้นด้วย https:// หรือ http://",
        });
        return;
      }

      setSubmitting(true);
      try {
        await submitAssignment({
          assignmentId: assignment.id,
          classId: assignment.classId,
          studentId,
          studentName,
          dueDate: assignment.dueDate,
          submissionType: "link",
          content: content.trim() || null,
          fileName: null,
          externalLink: normalized,
          attachments: [
            {
              id: `link_${Date.now()}`,
              name: "ลิงก์งาน / คลิปวิดีโอ",
              url: normalized,
              kind: "link",
            },
          ],
        });
        toast({ title: "ส่งลิงก์งานสำเร็จ" });
        onSubmitted();
      } catch (err) {
        toast({
          variant: "destructive",
          title: "ส่งงานไม่สำเร็จ",
          description: err instanceof Error ? err.message : undefined,
        });
      } finally {
        setSubmitting(false);
      }
      return;
    }

    const fileOnlyAttachments = attachments.filter((a) => a.kind !== "link");
    if (!content.trim() && fileOnlyAttachments.length === 0) {
      toast({ variant: "destructive", title: "กรุณาพิมพ์คำตอบหรือแนบไฟล์งานก่อนส่ง" });
      return;
    }
    setSubmitting(true);
    try {
      await submitAssignment({
        assignmentId: assignment.id,
        classId: assignment.classId,
        studentId,
        studentName,
        dueDate: assignment.dueDate,
        submissionType: "file",
        content: content.trim() || null,
        fileName: fileOnlyAttachments[0]?.name ?? null,
        externalLink: null,
        attachments: fileOnlyAttachments,
      });
      toast({ title: "ส่งงานสำเร็จ" });
      onSubmitted();
    } catch (err) {
      toast({
        variant: "destructive",
        title: "ส่งงานไม่สำเร็จ",
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-black/70 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="rounded-2xl p-6 sm:p-7 w-full max-w-lg bg-card text-card-foreground border border-border shadow-2xl relative z-10 text-left max-h-[92vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-xl font-bold text-foreground">{assignment.title}</h2>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full flex items-center justify-center text-muted-foreground hover:bg-muted transition-colors cursor-pointer"
          >
            <i className="fa-solid fa-xmark" />
          </button>
        </div>

        {existing?.feedback && (
          <div className="mb-4 p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-800 dark:text-amber-300 space-y-1">
            <p className="font-bold flex items-center gap-1.5">
              <i className="fa-solid fa-comment-dots" /> ความเห็น / Feedback จากครูผู้สอน
            </p>
            <p className="whitespace-pre-line">{existing.feedback}</p>
          </div>
        )}
        <p className="text-sm text-muted-foreground mb-3 whitespace-pre-line">{assignment.description}</p>

        {assignment.attachments && assignment.attachments.length > 0 && (
          <div className="mb-4 p-3 rounded-xl bg-muted/50 border border-border">
            <p className="text-xs font-semibold text-foreground mb-1.5 flex items-center gap-1.5">
              <i className="fa-solid fa-folder-open text-primary" />
              เอกสารประกอบจากครูผู้สอน
            </p>
            <ClassroomAttachmentList attachments={assignment.attachments} />
          </div>
        )}

        <label className="block text-sm font-semibold text-foreground mb-2">พิมพ์คำตอบ / ข้อความส่งครู</label>
        <textarea
          value={content}
          onChange={(e) => setContent(e.target.value)}
          rows={3}
          placeholder="พิมพ์คำตอบหรือหมายเหตุเพิ่มเติมที่นี่..."
          className="w-full px-4 py-3 rounded-xl bg-background/60 border border-border focus:outline-none focus:ring-2 focus:ring-ring text-foreground resize-none mb-4 text-sm"
        />

        {/* 2-Tab Submission Type Switcher */}
        <div className="mb-5 space-y-3">
          <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-muted border border-border">
            <button
              type="button"
              onClick={() => {
                setSubmitTab("file");
                setVideoAlertMsg("");
              }}
              className={`py-2 px-3 rounded-lg text-xs font-bold transition cursor-pointer flex items-center justify-center gap-1.5 ${
                submitTab === "file"
                  ? "bg-card text-primary shadow-xs border border-border"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <i className="fa-solid fa-file-arrow-up" />
              <span>อัปโหลดไฟล์เอกสาร / รูปภาพ</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setSubmitTab("link");
                setVideoAlertMsg("");
              }}
              className={`py-2 px-3 rounded-lg text-xs font-bold transition cursor-pointer flex items-center justify-center gap-1.5 ${
                submitTab === "link"
                  ? "bg-card text-primary shadow-xs border border-border"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <i className="fa-solid fa-link" />
              <span>แนบลิงก์งาน / คลิปวิดีโอ</span>
            </button>
          </div>

          {submitTab === "file" ? (
            <div className="space-y-3">
              {videoAlertMsg && (
                <div className="p-3 rounded-xl bg-destructive/10 border border-destructive/30 text-xs text-destructive space-y-2">
                  <p className="font-semibold">{videoAlertMsg}</p>
                  <button
                    type="button"
                    onClick={() => {
                      setSubmitTab("link");
                      setVideoAlertMsg("");
                    }}
                    className="px-3 py-1 rounded-lg bg-destructive text-destructive-foreground text-[11px] font-bold cursor-pointer"
                  >
                    เปลี่ยนไปแท็บ แนบลิงก์งาน / คลิปวิดีโอ
                  </button>
                </div>
              )}

              <div className="rounded-xl border-2 border-dashed border-border bg-muted/30 p-4 text-center space-y-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  multiple
                  accept={ALLOWED_ACCEPT_ATTR}
                  disabled={submitting || uploadingFile}
                  onChange={(e) => handleFileSelect(e.target.files)}
                  className="hidden"
                />
                <button
                  type="button"
                  disabled={submitting || uploadingFile}
                  onClick={() => fileInputRef.current?.click()}
                  className="px-4 py-2 rounded-lg bg-primary/10 hover:bg-primary/20 text-primary text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <i className={`fa-solid ${uploadingFile ? "fa-circle-notch fa-spin" : "fa-cloud-arrow-up"}`} />
                  {uploadingFile ? `กำลังอัปโหลด (${uploadProgress}%)...` : "เลือกไฟล์เอกสาร / รูปภาพ"}
                </button>
                <p className="text-[11px] text-muted-foreground">
                  รองรับ PDF, Word, Excel, PowerPoint, รูปภาพ (JPG/PNG) และ ZIP ขนาดไม่เกิน 15 MB (ไม่อนุญาตไฟล์วิดีโอ)
                </p>
              </div>

              {attachments.filter((a) => a.kind !== "link").length > 0 && (
                <div className="space-y-1.5">
                  {attachments
                    .filter((a) => a.kind !== "link")
                    .map((att) => (
                      <div
                        key={att.id}
                        className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-muted/50 border border-border text-xs"
                      >
                        <div className="min-w-0 truncate">
                          <span className="font-semibold text-foreground">{att.name}</span>
                          {att.size ? (
                            <span className="ml-1.5 text-[10px] text-muted-foreground">
                              ({formatFileSize(att.size)})
                            </span>
                          ) : null}
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            setAttachments((prev) => prev.filter((item) => item.id !== att.id))
                          }
                          className="text-destructive hover:underline text-[11px] font-semibold shrink-0 cursor-pointer"
                        >
                          ลบ
                        </button>
                      </div>
                    ))}
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-2 rounded-xl border border-border bg-muted/30 p-4">
              <label className="block text-xs font-bold text-foreground">
                ลิงก์งาน / คลิปวิดีโอ (URL)
              </label>
              <input
                type="url"
                value={externalLink}
                onChange={(e) => setExternalLink(e.target.value)}
                placeholder="https://www.youtube.com/watch?v=... หรือ https://drive.google.com/..."
                disabled={submitting}
                className="w-full h-10 px-3 rounded-lg border border-input bg-background text-xs font-mono text-foreground focus:outline-none focus:ring-2 focus:ring-primary"
              />
              <p className="text-[11px] text-muted-foreground leading-relaxed">
                วางลิงก์วิดีโอจาก YouTube, Google Drive ส่วนตัว หรือ Canva โดยตั้งค่าเปิดสิทธิ์การเข้าถึงให้ครูดูได้
              </p>
            </div>
          )}
        </div>

        <button
          onClick={handleSubmit}
          disabled={submitting || uploadingFile}
          className="w-full py-3.5 rounded-xl bg-primary text-primary-foreground font-semibold hover:bg-primary/90 transition-all shadow-lg shadow-primary/25 disabled:opacity-60 flex items-center justify-center gap-2"
        >
          {submitting || uploadingFile ? <i className="fa-solid fa-circle-notch fa-spin" /> : "ส่งงาน"}
        </button>
      </div>
    </div>
  );
}
