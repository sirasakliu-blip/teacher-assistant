import { useEffect, useState } from "react";
import { Link } from "wouter";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/hooks/use-toast";
import { getClassesForTeacher, deleteClass, createClass } from "@/lib/firestore";
import { coverGradient } from "@/lib/covers";
import { TeacherNav } from "@/components/teacher-nav";
import { CreateStudentDialog } from "@/components/create-student-dialog";
import { CreateClassModal } from "@/components/create-class-modal";
import { TeacherProfileModal } from "@/components/teacher-profile-modal";
import { StudentSchedulePanel } from "@/components/student-schedule-panel";
import { CreateAnnouncementModal } from "@/components/create-announcement-modal";
import type { Class } from "@/types";

export default function TeacherHome() {
  const { profile } = useAuth();
  const { toast } = useToast();
  const [classes, setClasses] = useState<Class[]>([]);
  const [loading, setLoading] = useState(true);
  const [showAddStudent, setShowAddStudent] = useState(false);
  const [showCreateClass, setShowCreateClass] = useState(false);
  const [showContactModal, setShowContactModal] = useState(false);
  const [showAnnouncementModal, setShowAnnouncementModal] = useState(false);
  const [scheduleViewTab, setScheduleViewTab] = useState<"teaching" | "advisor">("teaching");
  const [classToDelete, setClassToDelete] = useState<Class | null>(null);
  const [deletingClass, setDeletingClass] = useState(false);
  const [viewAllClasses, setViewAllClasses] = useState(false);

  const advisorRoom = profile?.advisorRoom || profile?.gradeLevel || "ม.2/1";

  async function handleConfirmDeleteClass() {
    if (!classToDelete) return;
    setDeletingClass(true);
    try {
      await deleteClass(classToDelete.id);
      toast({
        title: "ลบห้องเรียนสำเร็จ",
        description: `ลบห้องเรียน "${classToDelete.name}" ออกจากระบบเรียบร้อยแล้ว`,
      });
      setClassToDelete(null);
      await refresh();
    } catch (err) {
      toast({
        variant: "destructive",
        title: "ลบห้องเรียนไม่สำเร็จ",
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setDeletingClass(false);
    }
  }

  async function refresh() {
    if (!profile) return;
    setLoading(true);
    try {
      const list = await getClassesForTeacher(profile.id, advisorRoom, viewAllClasses, profile.schoolId);
      setClasses(list.sort((a, b) => b.createdAt.localeCompare(a.createdAt)));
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
  }, [profile?.id, viewAllClasses]);

  return (
    <div className="min-h-[100dvh] w-full bg-background overflow-x-clip font-sans">
      <TeacherNav />

      <main className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
        {/* Page Header & Primary/Secondary Action Bar */}
        <header className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-6 border-b border-border">
          <div className="space-y-2">
            <div className="flex items-center gap-2 flex-wrap">
              {profile?.schoolName && (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium bg-primary/10 text-primary border border-primary/20">
                  <i className="fa-solid fa-school text-[11px]" />
                  <span>{profile.schoolName}</span>
                  {(profile.subDistrict || profile.district || profile.province) && (
                    <span className="text-muted-foreground font-normal">
                      ({[
                        profile.subDistrict ? `ต.${profile.subDistrict}` : "",
                        profile.district ? `อ.${profile.district}` : "",
                        profile.province ? `จ.${profile.province}` : "",
                      ].filter(Boolean).join(" ")})
                    </span>
                  )}
                </span>
              )}
              {advisorRoom && (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium bg-secondary text-secondary-foreground border border-border">
                  <i className="fa-solid fa-chalkboard-user text-primary text-[11px]" />
                  <span>ครูที่ปรึกษา {advisorRoom}</span>
                </span>
              )}
            </div>

            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground">
              ห้องเรียนของฉัน
            </h1>
            <p className="text-sm text-muted-foreground max-w-[65ch]">
              จัดการรายวิชา เช็คชื่อเข้าเรียน มอบหมายงาน และติดตามหนังสือใบลาของนักเรียนในความดูแล
            </p>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={() => setShowCreateClass(true)}
              className="h-10 px-4 rounded-lg bg-primary hover:bg-primary/90 text-primary-foreground font-semibold text-xs sm:text-sm transition-colors duration-150 inline-flex items-center gap-2 shadow-xs cursor-pointer"
            >
              <i className="fa-solid fa-plus" />
              <span>สร้างห้องเรียนใหม่</span>
            </button>

            <button
              type="button"
              onClick={() => setShowAddStudent(true)}
              className="h-10 px-3.5 rounded-lg border border-border bg-card hover:bg-muted text-foreground font-medium text-xs sm:text-sm transition-colors duration-150 inline-flex items-center gap-2 cursor-pointer"
            >
              <i className="fa-solid fa-user-plus text-primary" />
              <span>เพิ่มบัญชีนักเรียน</span>
            </button>

            <button
              type="button"
              onClick={() => setShowAnnouncementModal(true)}
              className="h-10 px-3.5 rounded-lg border border-border bg-card hover:bg-muted text-foreground font-medium text-xs sm:text-sm transition-colors duration-150 inline-flex items-center gap-2 cursor-pointer"
            >
              <i className="fa-solid fa-bullhorn text-destructive" />
              <span>ประกาศถึงผู้ปกครอง</span>
            </button>

            <button
              type="button"
              onClick={refresh}
              className="h-10 w-10 rounded-lg border border-border bg-card hover:bg-muted text-muted-foreground hover:text-foreground transition-colors duration-150 inline-flex items-center justify-center cursor-pointer"
              title="รีเฟรชข้อมูลห้องเรียน"
              aria-label="รีเฟรชข้อมูลห้องเรียน"
            >
              <i className={`fa-solid fa-arrows-rotate text-xs ${loading ? "fa-spin text-primary" : ""}`} />
            </button>
          </div>
        </header>

        {/* Timetable Section */}
        <section aria-label="ตารางสอนและตารางเรียน" className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div
              role="tablist"
              aria-label="สลับมุมมองตารางสอน"
              className="inline-flex items-center gap-1 p-1 bg-muted rounded-lg border border-border w-fit max-w-full overflow-x-auto"
            >
              <button
                type="button"
                role="tab"
                aria-selected={scheduleViewTab === "teaching"}
                onClick={() => setScheduleViewTab("teaching")}
                className={`h-9 px-3.5 rounded-md text-xs font-semibold transition-colors duration-150 inline-flex items-center gap-2 whitespace-nowrap cursor-pointer ${
                  scheduleViewTab === "teaching"
                    ? "bg-card text-foreground shadow-2xs border border-border"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                <i className="fa-solid fa-chalkboard-user text-primary" />
                <span>ตารางสอนของฉัน</span>
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={scheduleViewTab === "advisor"}
                onClick={() => setScheduleViewTab("advisor")}
                className={`h-9 px-3.5 rounded-md text-xs font-semibold transition-colors duration-150 inline-flex items-center gap-2 whitespace-nowrap cursor-pointer ${
                  scheduleViewTab === "advisor"
                    ? "bg-card text-foreground shadow-2xs border border-border"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                <i className="fa-solid fa-graduation-cap text-primary" />
                <span>ตารางเรียนห้องที่ปรึกษา ({advisorRoom})</span>
              </button>
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                onClick={() => setShowAnnouncementModal(true)}
                className="h-9 px-3 rounded-lg border border-border bg-card hover:bg-muted text-xs font-medium text-foreground transition-colors duration-150 inline-flex items-center gap-1.5 cursor-pointer"
              >
                <i className="fa-solid fa-bullhorn text-destructive text-[11px]" />
                <span>ประกาศห้อง {advisorRoom}</span>
              </button>

              <button
                type="button"
                onClick={() => setShowContactModal(true)}
                className="h-9 px-3 rounded-lg border border-border bg-card hover:bg-muted text-xs font-medium text-foreground transition-colors duration-150 inline-flex items-center gap-1.5 cursor-pointer"
              >
                <i className="fa-solid fa-pen-to-square text-primary text-[11px]" />
                <span>แก้ไขห้องที่ปรึกษา / ข้อมูลติดต่อ</span>
              </button>
            </div>
          </div>

          {scheduleViewTab === "teaching" ? (
            <StudentSchedulePanel
              teacherId={profile?.id || profile?.uid}
              teacherName={profile?.displayName || profile?.fullName}
              studentClasses={classes}
              isTeacherTeachingSchedule={true}
            />
          ) : (
            <StudentSchedulePanel
              gradeLevel={advisorRoom}
              studentClasses={classes}
            />
          )}
        </section>

        {/* Classes Grid Section */}
        <section aria-labelledby="teacher-classes-heading" className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <h2 id="teacher-classes-heading" className="text-lg font-bold text-foreground">
                {viewAllClasses ? "ห้องเรียนทั้งหมดในโรงเรียน" : "ห้องเรียนที่รับผิดชอบ"}
              </h2>
              <span className="px-2 py-0.5 rounded-md bg-muted text-muted-foreground text-xs font-semibold border border-border">
                {classes.length} ห้อง
              </span>
            </div>

            <div className="flex items-center gap-3 flex-wrap">
              {profile?.role === "admin" && (
                <div
                  role="tablist"
                  aria-label="ขอบเขตการแสดงห้องเรียน"
                  className="inline-flex items-center bg-muted p-1 rounded-lg border border-border text-xs"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={!viewAllClasses}
                    onClick={() => setViewAllClasses(false)}
                    className={`px-3 py-1.5 rounded-md font-semibold transition-colors duration-150 cursor-pointer ${
                      !viewAllClasses
                        ? "bg-card text-foreground shadow-2xs"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    เฉพาะห้องของฉัน
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={viewAllClasses}
                    onClick={() => setViewAllClasses(true)}
                    className={`px-3 py-1.5 rounded-md font-semibold transition-colors duration-150 cursor-pointer ${
                      viewAllClasses
                        ? "bg-primary text-primary-foreground shadow-2xs"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    ทุกห้องในโรงเรียน
                  </button>
                </div>
              )}
            </div>
          </div>

          {loading ? (
            <div
              className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6"
              aria-busy="true"
              aria-label="กำลังโหลดรายการห้องเรียน"
            >
              {[0, 1, 2].map((skeletonId) => (
                <div
                  key={skeletonId}
                  className="rounded-xl border border-border bg-card overflow-hidden animate-pulse"
                >
                  <div className="h-20 bg-muted" />
                  <div className="p-5 space-y-3">
                    <div className="h-3.5 w-20 rounded bg-muted" />
                    <div className="h-5 w-3/4 rounded bg-muted" />
                    <div className="pt-4 border-t border-border flex items-center justify-between">
                      <div className="h-3.5 w-16 rounded bg-muted" />
                      <div className="h-3.5 w-24 rounded bg-muted" />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          ) : classes.length === 0 ? (
            <div className="rounded-xl border border-border bg-card p-10 sm:p-14 text-center space-y-4">
              <div className="w-14 h-14 rounded-xl bg-primary/10 text-primary flex items-center justify-center text-2xl mx-auto">
                <i className="fa-solid fa-chalkboard" />
              </div>
              <div className="space-y-1.5 max-w-md mx-auto">
                <h3 className="text-lg font-bold text-foreground">ยังไม่มีห้องเรียนในระบบ</h3>
                <p className="text-sm text-muted-foreground leading-relaxed">
                  สร้างห้องเรียนรายวิชาใหม่ หรือสร้างห้องเรียนประจำชั้นที่ปรึกษา ({advisorRoom}) อัตโนมัติได้ทันที
                </p>
              </div>
              <div className="flex items-center justify-center gap-2.5 flex-wrap pt-2">
                <button
                  type="button"
                  onClick={() => setShowCreateClass(true)}
                  className="h-10 px-5 rounded-lg bg-primary hover:bg-primary/90 text-primary-foreground font-semibold text-sm transition-colors duration-150 inline-flex items-center gap-2 shadow-xs cursor-pointer"
                >
                  <i className="fa-solid fa-plus" />
                  <span>สร้างห้องเรียนใหม่</span>
                </button>

                {advisorRoom && (
                  <button
                    type="button"
                    onClick={async () => {
                      const teacherId = profile?.id || profile?.uid;
                      const teacherName = profile?.displayName || profile?.fullName || "คุณครู";
                      if (!teacherId) return;
                      setLoading(true);
                      try {
                        await createClass({
                          name: `ห้องเรียนประจำชั้น ${advisorRoom}`,
                          gradeLevel: advisorRoom,
                          cover: "emerald",
                          teacherId,
                          teacherName,
                          schoolId: profile?.schoolId,
                          schoolName: profile?.schoolName,
                        });
                        toast({
                          title: "สร้างห้องเรียนสำเร็จ",
                          description: `สร้างห้องเรียนประจำชั้น ${advisorRoom} เรียบร้อยแล้ว`,
                        });
                        await refresh();
                      } catch (err) {
                        toast({
                          variant: "destructive",
                          title: "สร้างห้องเรียนไม่สำเร็จ",
                          description: err instanceof Error ? err.message : undefined,
                        });
                      } finally {
                        setLoading(false);
                      }
                    }}
                    className="h-10 px-4 rounded-lg border border-primary/30 bg-primary/10 hover:bg-primary/15 text-primary font-semibold text-sm transition-colors duration-150 inline-flex items-center gap-2 cursor-pointer"
                  >
                    <i className="fa-solid fa-bolt" />
                    <span>สร้างห้องที่ปรึกษา {advisorRoom} ทันที</span>
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {classes.map((cls) => (
                <Link
                  key={cls.id}
                  href={`/teacher/classes/${cls.id}`}
                  className="group rounded-xl border border-border bg-card overflow-hidden shadow-2xs hover:border-primary/40 hover:shadow-md transition-all duration-150 ease-out flex flex-col"
                >
                  <div className={`h-20 w-full bg-gradient-to-br ${coverGradient(cls.cover)} relative px-4 py-3 flex items-start justify-between`}>
                    <span className="inline-flex items-center px-2.5 py-1 rounded-md bg-black/25 text-white text-xs font-semibold">
                      {cls.gradeLevel || "ห้องเรียนรวม"}
                    </span>
                    <span
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-black/30 text-white text-xs font-mono font-medium"
                      title="รหัสเข้าร่วมห้องเรียน"
                    >
                      <i className="fa-solid fa-hashtag text-[10px] opacity-75" />
                      {cls.joinCode}
                    </span>
                  </div>

                  <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                    <div>
                      <h3 className="text-base font-bold text-foreground group-hover:text-primary transition-colors duration-150 line-clamp-1">
                        {cls.name}
                      </h3>
                      <p className="text-xs text-muted-foreground mt-1">
                        ผู้สอน: {cls.teacherName || profile?.displayName || "-"}
                      </p>
                    </div>

                    <div className="flex items-center justify-between text-xs text-muted-foreground pt-3.5 border-t border-border">
                      <span className="inline-flex items-center gap-1.5 font-medium">
                        <i className="fa-solid fa-users text-muted-foreground" />
                        <span>นักเรียน {cls.studentIds?.length || 0} คน</span>
                      </span>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            setClassToDelete(cls);
                          }}
                          className="w-8 h-8 rounded-lg text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors duration-150 inline-flex items-center justify-center cursor-pointer"
                          title={`ลบห้องเรียน ${cls.name}`}
                          aria-label={`ลบห้องเรียน ${cls.name}`}
                        >
                          <i className="fa-solid fa-trash-can text-xs" />
                        </button>
                        <span className="font-semibold text-primary inline-flex items-center gap-1 group-hover:translate-x-0.5 transition-transform duration-150">
                          <span>เปิดห้องเรียน</span>
                          <i className="fa-solid fa-arrow-right text-[10px]" />
                        </span>
                      </div>
                    </div>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </section>
      </main>

      {/* Delete Class Confirmation Modal */}
      {classToDelete && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs"
          onClick={() => !deletingClass && setClassToDelete(null)}
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-class-title"
        >
          <div
            className="rounded-xl p-6 w-full max-w-sm bg-card text-card-foreground border border-border shadow-xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-12 h-12 rounded-xl bg-destructive/10 text-destructive flex items-center justify-center text-xl">
              <i className="fa-solid fa-trash-can" />
            </div>
            <div className="space-y-1.5">
              <h3 id="delete-class-title" className="text-lg font-bold text-foreground">
                ยืนยันการลบห้องเรียน
              </h3>
              <p className="text-sm font-semibold text-primary">{classToDelete.name}</p>
              <p className="text-xs text-muted-foreground leading-relaxed">
                ระดับชั้น {classToDelete.gradeLevel || "-"} &middot; นักเรียน {classToDelete.studentIds?.length || 0} คน
                <br />
                การลบห้องเรียนจะไม่ลบบัญชีนักเรียนออกจากโรงเรียน แต่ข้อมูลประจำห้องเรียนนี้จะถูกยกเลิก
              </p>
            </div>
            <div className="grid grid-cols-2 gap-2.5 pt-2 border-t border-border">
              <button
                type="button"
                disabled={deletingClass}
                onClick={() => setClassToDelete(null)}
                className="h-10 px-4 rounded-lg border border-border bg-card text-foreground hover:bg-muted text-xs font-semibold transition-colors duration-150 cursor-pointer disabled:opacity-50"
              >
                ยกเลิก
              </button>
              <button
                type="button"
                disabled={deletingClass}
                onClick={handleConfirmDeleteClass}
                className="h-10 px-4 rounded-lg bg-destructive hover:bg-destructive/90 text-destructive-foreground text-xs font-semibold transition-colors duration-150 inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
              >
                {deletingClass ? (
                  <>
                    <i className="fa-solid fa-circle-notch fa-spin text-xs" />
                    <span>กำลังลบ...</span>
                  </>
                ) : (
                  <>
                    <i className="fa-solid fa-trash-can text-xs" />
                    <span>ยืนยันลบ</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      <CreateClassModal
        open={showCreateClass}
        onClose={() => setShowCreateClass(false)}
        onSuccess={refresh}
        defaultGrade={advisorRoom}
      />

      <CreateStudentDialog
        open={showAddStudent}
        onClose={() => setShowAddStudent(false)}
        onSuccess={refresh}
      />

      <TeacherProfileModal
        open={showContactModal}
        onClose={() => setShowContactModal(false)}
        onSuccess={refresh}
      />

      <CreateAnnouncementModal
        open={showAnnouncementModal}
        onClose={() => setShowAnnouncementModal(false)}
        onSuccess={refresh}
        defaultRoom={advisorRoom}
        classes={classes}
      />
    </div>
  );
}
