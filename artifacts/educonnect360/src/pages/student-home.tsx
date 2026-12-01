import { useEffect, useState, type FormEvent } from "react";
import { Link } from "wouter";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/hooks/use-toast";
import {
  getClassesForStudent,
  joinClassByCode,
  getLeaveRequestsForStudent,
} from "@/lib/firestore";
import { coverGradient } from "@/lib/covers";
import { useThemeToggle } from "@/components/teacher-nav";
import type { Class, LeaveRequest } from "@/types";
import { LeaveRequestModal } from "@/components/leave-request-modal";
import { LeaveDocumentModal } from "@/components/leave-document-modal";
import { ChangePasswordModal } from "@/components/change-password-modal";
import { StudentSchedulePanel } from "@/components/student-schedule-panel";
import { StudentTranscriptModal } from "@/components/student-transcript-modal";

export default function StudentHome() {
  const { profile, logout } = useAuth();
  const { toast } = useToast();
  const { isDark, toggleTheme } = useThemeToggle();
  const [classes, setClasses] = useState<Class[]>([]);
  const [loading, setLoading] = useState(true);
  const [showJoin, setShowJoin] = useState(false);
  const [code, setCode] = useState("");
  const [joining, setJoining] = useState(false);

  // Leave Requests state
  const [leaveRequests, setLeaveRequests] = useState<LeaveRequest[]>([]);
  const [showLeaveList, setShowLeaveList] = useState(false);
  const [showCreateLeave, setShowCreateLeave] = useState(false);
  const [viewingLeave, setViewingLeave] = useState<LeaveRequest | null>(null);
  const [showChangePassword, setShowChangePassword] = useState(false);
  const [showTranscript, setShowTranscript] = useState(false);

  async function loadLeaves() {
    if (!profile) return;
    try {
      const list = await getLeaveRequestsForStudent(profile.id);
      setLeaveRequests(list);
    } catch (err) {
      console.error("Failed to load leaves:", err);
    }
  }

  async function refresh() {
    if (!profile) return;
    setLoading(true);
    try {
      const list = await getClassesForStudent(profile.id);
      setClasses(list.sort((a, b) => b.createdAt.localeCompare(a.createdAt)));
      await loadLeaves();
    } catch (err) {
      toast({
        variant: "destructive",
        title: "โหลดข้อมูลห้องเรียนไม่สำเร็จ",
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile?.id]);

  async function handleJoin(e: FormEvent) {
    e.preventDefault();
    if (!profile) return;
    setJoining(true);
    try {
      await joinClassByCode(code, profile.id);
      toast({ title: "เข้าร่วมห้องเรียนสำเร็จ" });
      setCode("");
      setShowJoin(false);
      refresh();
    } catch (err) {
      toast({
        variant: "destructive",
        title: "เข้าร่วมห้องเรียนไม่สำเร็จ",
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setJoining(false);
    }
  }

  return (
    <div className="min-h-[100dvh] w-full bg-background overflow-x-clip font-sans">
      <header className="sticky top-0 z-40 w-full nav-frosted">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-3">
          <Link href="/student" className="flex items-center gap-2.5 shrink-0">
            <div className="w-9 h-9 rounded-lg bg-primary flex items-center justify-center text-primary-foreground shadow-xs">
              <i className="fa-solid fa-graduation-cap text-base" />
            </div>
            <span className="text-lg font-bold tracking-tight text-foreground">
              EduConnect<span className="text-primary">360</span>
            </span>
          </Link>

          <div className="flex items-center gap-2">
            <div className="hidden md:flex items-center gap-2 text-xs font-medium text-muted-foreground bg-muted/60 px-3 py-1.5 rounded-lg border border-border">
              <i className="fa-solid fa-user-graduate text-primary" />
              <span className="font-semibold text-foreground">{profile?.displayName}</span>
              {profile?.studentId && (
                <span className="px-1.5 py-0.5 rounded bg-primary/10 text-primary font-mono font-semibold">
                  {profile.studentId}
                </span>
              )}
              {profile?.gradeLevel && (
                <span className="px-1.5 py-0.5 rounded bg-secondary text-secondary-foreground font-semibold">
                  {profile.gradeLevel}
                </span>
              )}
            </div>

            <button
              type="button"
              onClick={toggleTheme}
              className="h-9 w-9 rounded-lg border border-border bg-card hover:bg-muted text-muted-foreground hover:text-foreground transition-colors duration-150 inline-flex items-center justify-center cursor-pointer"
              title={isDark ? "สลับเป็นโหมดสว่าง" : "สลับเป็นโหมดมืด"}
              aria-label={isDark ? "สลับเป็นโหมดสว่าง" : "สลับเป็นโหมดมืด"}
            >
              <i className={`fa-solid ${isDark ? "fa-sun" : "fa-moon"} text-xs`} />
            </button>

            <button
              type="button"
              onClick={() => setShowChangePassword(true)}
              className="h-9 px-3 rounded-lg border border-border bg-card hover:bg-muted text-xs font-semibold text-foreground transition-colors duration-150 inline-flex items-center gap-1.5 cursor-pointer"
              title="เปลี่ยนรหัสผ่าน"
            >
              <i className="fa-solid fa-key text-primary" />
              <span className="hidden sm:inline">รหัสผ่าน</span>
            </button>

            <button
              type="button"
              onClick={logout}
              className="h-9 px-3 rounded-lg border border-border bg-card hover:bg-muted text-xs font-semibold text-foreground transition-colors duration-150 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <i className="fa-solid fa-right-from-bracket text-muted-foreground" />
              <span className="hidden sm:inline">ออกจากระบบ</span>
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-6 border-b border-border">
          <div className="space-y-2">
            <div className="flex items-center gap-2 flex-wrap">
              {profile?.studentId && (
                <span className="text-xs px-2.5 py-1 rounded-md bg-primary/10 text-primary font-mono font-semibold border border-primary/20">
                  รหัสประจำตัว {profile.studentId}
                </span>
              )}
              {profile?.gradeLevel && (
                <span className="text-xs px-2.5 py-1 rounded-md bg-secondary text-secondary-foreground font-semibold border border-border inline-flex items-center gap-1.5">
                  <i className="fa-solid fa-door-open text-primary text-[11px]" />
                  <span>ชั้น {profile.gradeLevel}</span>
                </span>
              )}
              {profile?.schoolName && (
                <span className="text-xs px-2.5 py-1 rounded-md bg-muted text-muted-foreground font-medium border border-border">
                  {profile.schoolName}
                </span>
              )}
            </div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground">
              ห้องเรียนของฉัน
            </h1>
            <p className="text-sm text-muted-foreground">
              สวัสดี {profile?.displayName} &middot; ตรวจสอบตารางเรียน ส่งงาน และยื่นหนังสือลาเรียน
            </p>
          </div>

          <div className="flex items-center gap-2.5 flex-wrap">
            <button
              type="button"
              onClick={() => setShowTranscript(true)}
              className="h-10 px-4 rounded-lg border border-border bg-card hover:bg-muted text-foreground font-semibold text-xs sm:text-sm transition-colors duration-150 inline-flex items-center gap-2 cursor-pointer"
            >
              <i className="fa-solid fa-graduation-cap text-primary" />
              <span>ผลการเรียน (GPA)</span>
            </button>
            <button
              type="button"
              onClick={() => setShowLeaveList(true)}
              className="h-10 px-4 rounded-lg border border-border bg-card hover:bg-muted text-foreground font-semibold text-xs sm:text-sm transition-colors duration-150 inline-flex items-center gap-2 cursor-pointer"
            >
              <i className="fa-solid fa-file-signature text-primary" />
              <span>หนังสือใบลา</span>
              {leaveRequests.length > 0 && (
                <span className="px-1.5 py-0.5 rounded-md text-xs font-bold bg-primary/10 text-primary">
                  {leaveRequests.length}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => setShowJoin(true)}
              className="h-10 px-4 rounded-lg bg-primary hover:bg-primary/90 text-primary-foreground font-semibold text-xs sm:text-sm transition-colors duration-150 shadow-xs inline-flex items-center gap-2 cursor-pointer"
            >
              <i className="fa-solid fa-plus" />
              <span>เข้าร่วมด้วยรหัส</span>
            </button>
          </div>
        </div>

        {/* Student Daily Class Schedule Panel */}
        <StudentSchedulePanel
          gradeLevel={profile?.gradeLevel}
          studentClasses={classes}
        />

        <section aria-labelledby="student-classes-heading" className="space-y-4">
          <div className="flex items-center gap-2.5">
            <h2 id="student-classes-heading" className="text-lg font-bold text-foreground">
              รายวิชาที่ลงทะเบียนเรียน
            </h2>
            <span className="text-xs px-2 py-0.5 rounded-md bg-muted text-muted-foreground font-semibold border border-border">
              {classes.length} วิชา
            </span>
          </div>

          {loading ? (
            <div
              className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6"
              aria-busy="true"
              aria-label="กำลังโหลดรายวิชา"
            >
              {[0, 1, 2].map((skeletonId) => (
                <div
                  key={skeletonId}
                  className="rounded-xl border border-border bg-card overflow-hidden animate-pulse"
                >
                  <div className="h-20 bg-muted" />
                  <div className="p-5 space-y-2.5">
                    <div className="h-5 w-2/3 rounded bg-muted" />
                    <div className="h-3.5 w-1/3 rounded bg-muted" />
                    <div className="h-3.5 w-1/2 rounded bg-muted pt-2" />
                  </div>
                </div>
              ))}
            </div>
          ) : classes.length === 0 ? (
            <div className="rounded-xl border border-border bg-card p-12 text-center space-y-4">
              <div className="w-14 h-14 rounded-xl bg-primary/10 text-primary flex items-center justify-center text-2xl mx-auto">
                <i className="fa-solid fa-door-open" />
              </div>
              <div className="space-y-1 max-w-sm mx-auto">
                <h3 className="text-lg font-bold text-foreground">ยังไม่ได้เข้าร่วมห้องเรียน</h3>
                <p className="text-sm text-muted-foreground">
                  ขอรหัสห้องเรียน 6 หลักจากครูผู้สอนเพื่อเข้าร่วมรายวิชา
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowJoin(true)}
                className="h-10 px-5 rounded-lg bg-primary text-primary-foreground font-semibold text-sm hover:bg-primary/90 transition-colors duration-150 cursor-pointer"
              >
                เข้าร่วมห้องเรียนด้วยรหัส
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {classes.map((cls) => (
                <Link
                  key={cls.id}
                  href={`/student/classes/${cls.id}`}
                  className="group rounded-xl border border-border bg-card overflow-hidden shadow-2xs hover:border-primary/40 hover:shadow-md transition-all duration-150 ease-out flex flex-col"
                >
                  <div className={`h-20 w-full bg-gradient-to-br ${coverGradient(cls.cover)} relative px-4 py-3 flex items-start justify-between`}>
                    <span className="inline-flex items-center px-2.5 py-1 rounded-md bg-black/25 text-white text-xs font-semibold">
                      {cls.gradeLevel || "รายวิชา"}
                    </span>
                    <i className="fa-solid fa-book-open text-lg text-white/80" />
                  </div>
                  <div className="p-5 flex-1 flex flex-col justify-between gap-3">
                    <div>
                      <h3 className="text-base font-bold text-foreground group-hover:text-primary transition-colors duration-150 line-clamp-1">
                        {cls.name}
                      </h3>
                      <p className="text-xs text-muted-foreground mt-1 inline-flex items-center gap-1.5">
                        <i className="fa-solid fa-chalkboard-user text-primary/80" />
                        <span>ครูผู้สอน: {cls.teacherName}</span>
                      </p>
                    </div>
                    <div className="pt-3 border-t border-border flex items-center justify-end text-xs font-semibold text-primary">
                      <span className="inline-flex items-center gap-1 group-hover:translate-x-0.5 transition-transform duration-150">
                        เข้าสู่บทเรียน <i className="fa-solid fa-arrow-right text-[10px]" />
                      </span>
                    </div>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </section>
      </main>

      {showJoin && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="join-class-title"
        >
          <div className="rounded-xl p-6 w-full max-w-md bg-card text-card-foreground border border-border shadow-xl">
            <div className="flex items-center justify-between mb-5">
              <h2 id="join-class-title" className="text-lg font-bold text-foreground">
                เข้าร่วมห้องเรียน
              </h2>
              <button
                type="button"
                onClick={() => setShowJoin(false)}
                className="w-8 h-8 rounded-lg flex items-center justify-center text-muted-foreground hover:bg-muted transition-colors cursor-pointer"
                aria-label="ปิดหน้าต่าง"
              >
                <i className="fa-solid fa-xmark" />
              </button>
            </div>
            <form onSubmit={handleJoin} className="space-y-4">
              <div>
                <label htmlFor="join-class-code" className="block text-sm font-semibold text-foreground mb-2">
                  รหัสเข้าห้องเรียน 6 หลัก
                </label>
                <input
                  id="join-class-code"
                  required
                  maxLength={6}
                  value={code}
                  onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
                  placeholder="123456"
                  className="w-full h-12 px-4 rounded-lg bg-background border border-input text-foreground text-center text-2xl tracking-[0.4em] font-mono font-bold"
                />
              </div>
              <button
                type="submit"
                disabled={joining || code.length !== 6}
                className="w-full h-11 rounded-lg bg-primary text-primary-foreground font-semibold hover:bg-primary/90 transition-colors duration-150 disabled:opacity-50 flex items-center justify-center gap-2 cursor-pointer"
              >
                {joining ? <i className="fa-solid fa-circle-notch fa-spin" /> : "เข้าร่วมห้องเรียน"}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Modal ยื่นใบลา / รายการใบลาของนักเรียน */}
      {showLeaveList && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="student-leaves-title"
        >
          <div className="bg-card w-full max-w-2xl rounded-xl p-6 shadow-xl border border-border max-h-[90vh] flex flex-col">
            <div className="flex items-center justify-between pb-4 border-b border-border gap-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-lg bg-primary/10 text-primary flex items-center justify-center text-base">
                  <i className="fa-solid fa-file-signature" />
                </div>
                <div>
                  <h2 id="student-leaves-title" className="text-lg font-bold text-foreground">
                    หนังสือใบลาของฉัน
                  </h2>
                  <p className="text-xs text-muted-foreground">แบบฟอร์มใบลามาตรฐาน TH Sarabun PSK</p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowCreateLeave(true)}
                  className="h-9 px-3.5 rounded-lg bg-primary text-primary-foreground text-xs font-semibold hover:bg-primary/90 transition-colors duration-150 inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <i className="fa-solid fa-plus" /> ยื่นใบลาใหม่
                </button>
                <button
                  type="button"
                  onClick={() => setShowLeaveList(false)}
                  className="w-9 h-9 rounded-lg flex items-center justify-center text-muted-foreground hover:bg-muted transition-colors cursor-pointer"
                  aria-label="ปิดหน้าต่าง"
                >
                  <i className="fa-solid fa-xmark" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto py-4 space-y-3">
              {leaveRequests.length === 0 ? (
                <div className="py-14 text-center text-muted-foreground space-y-2">
                  <i className="fa-solid fa-folder-open text-3xl text-muted-foreground/50 block" />
                  <p className="font-semibold text-foreground text-sm">ยังไม่มีประวัติการยื่นใบลา</p>
                  <p className="text-xs">กดปุ่ม &ldquo;ยื่นใบลาใหม่&rdquo; ด้านบนเพื่อส่งหนังสือลาถึงครูที่ปรึกษา</p>
                </div>
              ) : (
                leaveRequests.map((leave) => {
                  const isSick = leave.type === "sick";
                  return (
                    <div
                      key={leave.id}
                      className="p-4 rounded-xl bg-background border border-border hover:border-primary/40 transition-colors duration-150 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 mb-1">
                          <span
                            className={`px-2 py-0.5 rounded text-[11px] font-bold ${
                              isSick
                                ? "bg-amber-500/15 text-amber-700 dark:text-amber-300"
                                : "bg-blue-500/15 text-blue-700 dark:text-blue-300"
                            }`}
                          >
                            {isSick ? "ลาป่วย" : "ลากิจ"}
                          </span>
                          <span className="text-xs text-muted-foreground">
                            {leave.startDate} ถึง {leave.endDate} ({leave.daysCount} วัน)
                          </span>
                        </div>
                        <p className="text-sm font-semibold text-foreground truncate">{leave.reason}</p>
                        <p className="text-xs text-muted-foreground mt-0.5">
                          เรียน ครูที่ปรึกษา: {leave.advisorName || "-"}
                        </p>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <span
                          className={`px-2.5 py-1 rounded-md text-xs font-semibold ${
                            leave.status === "approved"
                              ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                              : leave.status === "rejected"
                              ? "bg-destructive/15 text-destructive"
                              : "bg-amber-500/15 text-amber-700 dark:text-amber-300"
                          }`}
                        >
                          {leave.status === "approved"
                            ? "อนุมัติแล้ว"
                            : leave.status === "rejected"
                            ? "ไม่อนุมัติ"
                            : "รอการอนุมัติ"}
                        </span>
                        <button
                          type="button"
                          onClick={() => setViewingLeave(leave)}
                          className="h-8 px-3 rounded-lg bg-primary/10 text-primary text-xs font-semibold hover:bg-primary/20 transition-colors duration-150 inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <i className="fa-solid fa-print" /> ดู/พิมพ์ใบลา
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}

      {/* Modal สร้างใบลาใหม่ */}
      {showCreateLeave && profile && (
        <LeaveRequestModal
          user={profile}
          submittedByRole="student"
          onClose={() => setShowCreateLeave(false)}
          onCreated={(newLeave) => {
            setLeaveRequests((prev) => [newLeave, ...prev]);
            setShowCreateLeave(false);
            setViewingLeave(newLeave);
          }}
        />
      )}

      {/* Modal ดู/พิมพ์เอกสาร TH Sarabun PSK */}
      {viewingLeave && (
        <LeaveDocumentModal
          leave={viewingLeave}
          initialFormat="student"
          onClose={() => setViewingLeave(null)}
          canManage={false}
        />
      )}

      {/* Modal เปลี่ยนรหัสผ่านสำหรับนักเรียน */}
      <ChangePasswordModal
        open={showChangePassword}
        onClose={() => setShowChangePassword(false)}
      />

      {/* Modal ใบรายงานผลการเรียน (Transcript / GPA / GPAX) */}
      {profile && (
        <StudentTranscriptModal
          open={showTranscript}
          studentId={profile.id}
          studentName={profile.displayName || profile.fullName}
          studentCode={profile.studentId}
          onClose={() => setShowTranscript(false)}
        />
      )}
    </div>
  );
}
