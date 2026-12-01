import { useEffect, useMemo, useState } from "react";
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  where,
} from "firebase/firestore";
import { db } from "@/lib/firebase";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/hooks/use-toast";
import {
  batchSetAllAttendance,
  getAllSchoolClasses,
  getAllTeachers,
  getClassSchedule,
  getOrCreateTodaySession,
  updateOrSetStudentAttendance,
} from "@/lib/firestore";
import { sendLineGroupNotification } from "@/lib/line-notify";
import type {
  Attendance,
  AttendanceStatus,
  Class,
  ClassSession,
  DayOfWeek,
  ScheduleItem,
  User,
} from "@/types";

interface HomeroomStudent {
  id: string;
  uid: string;
  studentId: string;
  fullName: string;
  gradeLevel: string;
}

interface DailySubstituteDoc {
  homeroomClassId: string;
  room: string;
  date: string;
  advisorTeacherId: string;
  advisorTeacherName: string;
  substituteTeacherId: string;
  substituteTeacherName: string;
}

function getTodayIsoDate(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function getDayOfWeekFromIso(isoDate: string): DayOfWeek {
  const d = new Date(`${isoDate}T00:00:00`);
  const map: Record<number, DayOfWeek> = {
    1: "monday",
    2: "tuesday",
    3: "wednesday",
    4: "thursday",
    5: "friday",
  };
  return map[d.getDay()] || "monday";
}

function checkIsWithinHomeroomWindow(now: Date): boolean {
  const mins = now.getHours() * 60 + now.getMinutes();
  // 07:30 (450) to 08:30 (510) inclusive
  return mins >= 7 * 60 + 30 && mins <= 8 * 60 + 30;
}

const STATUS_BADGE: Record<AttendanceStatus, { label: string; cls: string }> = {
  present: { label: "มา", cls: "bg-emerald-100 text-emerald-800 border-emerald-300" },
  late: { label: "สาย", cls: "bg-amber-100 text-amber-800 border-amber-300" },
  excused: { label: "ลา", cls: "bg-sky-100 text-sky-800 border-sky-300" },
  absent: { label: "ขาด", cls: "bg-rose-100 text-rose-800 border-rose-300" },
};

export function AdvisorHomeroomPanel({
  cls,
  students,
  session,
  attendance,
  onSessionCreated,
}: {
  cls: Class;
  students: HomeroomStudent[];
  session: ClassSession | null;
  attendance: Attendance[];
  onSessionCreated: (s: ClassSession) => void;
}) {
  const { profile } = useAuth();
  const { toast } = useToast();

  const todayIso = getTodayIsoDate();
  const [now, setNow] = useState(() => new Date());
  const [selectedDate, setSelectedDate] = useState(todayIso);

  // Manual roll-call state
  const [markingStudentId, setMarkingStudentId] = useState<string | null>(null);
  const [markingAll, setMarkingAll] = useState(false);
  const [sendingLine, setSendingLine] = useState(false);

  // Daily substitute teacher state
  const [schoolTeachers, setSchoolTeachers] = useState<User[]>([]);
  const [dailySubstitute, setDailySubstitute] = useState<DailySubstituteDoc | null>(null);
  const [selectedSubTeacherId, setSelectedSubTeacherId] = useState("");
  const [savingSub, setSavingSub] = useState(false);

  // Period-by-period daily overview state (from both timetable & actual subject teacher check-ins)
  const [subjectColumns, setSubjectColumns] = useState<
    Array<{
      key: string;
      headerTop: string;
      subjectName: string;
      teacherName?: string;
      classId?: string;
    }>
  >([]);
  const [dayAttendanceRows, setDayAttendanceRows] = useState<Attendance[]>([]);
  const [loadingPeriods, setLoadingPeriods] = useState(false);

  // Update clock every 30s to enforce 07:30–08:30 window accurately
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 30000);
    return () => clearInterval(timer);
  }, []);

  const isWithinWindow = checkIsWithinHomeroomWindow(now);
  const currentTimeText = now.toLocaleTimeString("th-TH", {
    hour: "2-digit",
    minute: "2-digit",
  });

  const currentUserId = profile?.id || profile?.uid || "";
  const isSubstituteUser = Boolean(
    dailySubstitute &&
      dailySubstitute.substituteTeacherId === currentUserId &&
      currentUserId !== cls.teacherId,
  );
  const canCheckInNow = isWithinWindow;

  // Load school teachers & today's substitute assignment
  useEffect(() => {
    let cancelled = false;
    async function loadSubAndTeachers() {
      try {
        const teachers = await getAllTeachers(profile?.schoolId);
        if (!cancelled) {
          setSchoolTeachers(teachers.filter((t) => (t.id || t.uid) !== cls.teacherId));
        }
        if (db) {
          const subDocId = `${cls.id}__${todayIso}`;
          const snap = await getDoc(doc(db, "homeroom_substitutes", subDocId));
          if (!cancelled && snap.exists()) {
            setDailySubstitute(snap.data() as DailySubstituteDoc);
          }
        }
      } catch {
        // ignore
      }
    }
    loadSubAndTeachers();
    return () => {
      cancelled = true;
    };
  }, [cls.id, cls.teacherId, profile?.schoolId, todayIso]);

  // Load period-by-period schedule & actual subject teacher attendance records for selectedDate
  useEffect(() => {
    let cancelled = false;
    async function loadPeriodMatrix() {
      setLoadingPeriods(true);
      try {
        const dayKey = getDayOfWeekFromIso(selectedDate);
        const roomKey = cls.gradeLevel || cls.name.replace(/^ห้องเรียน(ประจำชั้น)?\s*/, "").trim();

        const [allSched, schoolClassesList] = await Promise.all([
          getClassSchedule(roomKey, undefined, profile?.schoolId),
          getAllSchoolClasses(profile?.schoolId).catch(() => [] as Class[]),
        ]);

        const classById = new Map(schoolClassesList.map((c) => [c.id, c]));
        const filteredPeriods = allSched
          .filter((item) => item.day === dayKey)
          .sort((a, b) => a.period - b.period);

        let attRows: Attendance[] = [];
        if (db && students.length > 0) {
          const snap = await getDocs(
            query(collection(db, "attendance"), where("date", "==", selectedDate)),
          ).catch(() => null);
          if (snap) {
            const stuIdSet = new Set(students.flatMap((s) => [s.id, s.uid, s.studentId]));
            attRows = snap.docs
              .map((d) => ({ id: d.id, ...(d.data() as Omit<Attendance, "id">) }))
              .filter((a) => stuIdSet.has(a.studentId));
          }
        }

        // Build columns from scheduled periods + any subject class that actually checked attendance on selectedDate
        const cols: Array<{
          key: string;
          headerTop: string;
          subjectName: string;
          teacherName?: string;
          classId?: string;
        }> = [];
        const coveredClassIds = new Set<string>([cls.id]);

        for (const p of filteredPeriods) {
          const matchedClass = schoolClassesList.find(
            (c) =>
              c.id !== cls.id &&
              (c.name === p.subjectName ||
                c.name.includes(p.subjectName) ||
                p.subjectName.includes(c.name)),
          );
          if (matchedClass) coveredClassIds.add(matchedClass.id);
          cols.push({
            key: `sched-${p.id}`,
            headerTop: `คาบ ${p.period}`,
            subjectName: p.subjectName,
            teacherName: p.teacherName || matchedClass?.teacherName,
            classId: matchedClass?.id,
          });
        }

        // Append every subject class that teachers checked attendance for on selectedDate
        const checkedSubjectClassIds = Array.from(
          new Set(attRows.map((a) => a.classId).filter((cid) => cid && !coveredClassIds.has(cid))),
        );
        checkedSubjectClassIds.forEach((cid, idx) => {
          const info = classById.get(cid);
          cols.push({
            key: `checked-${cid}`,
            headerTop: cols.length === 0 ? `วิชาที่ ${idx + 1}` : "รายวิชา",
            subjectName: info?.name || "รายวิชาที่เช็กชื่อ",
            teacherName: info?.teacherName,
            classId: cid,
          });
        });

        if (!cancelled) {
          setSubjectColumns(cols);
          setDayAttendanceRows(attRows);
        }
      } finally {
        if (!cancelled) setLoadingPeriods(false);
      }
    }
    loadPeriodMatrix();
    return () => {
      cancelled = true;
    };
  }, [cls.id, cls.gradeLevel, cls.name, profile?.schoolId, selectedDate, students, attendance]);

  const attendanceByStudent = useMemo(() => {
    const map = new Map<string, Attendance>();
    attendance.forEach((a) => map.set(a.studentId, a));
    return map;
  }, [attendance]);

  async function logSubstituteCheckinIfNeeded(checkedCount: number) {
    if (!isSubstituteUser || !db || !profile) return;
    const logId = `${cls.id}__${todayIso}__${currentUserId}`;
    await setDoc(
      doc(db, "substitute_checkin_logs", logId),
      {
        schoolId: profile.schoolId || cls.schoolId || "",
        date: todayIso,
        room: cls.gradeLevel || cls.name,
        homeroomClassId: cls.id,
        advisorTeacherId: cls.teacherId,
        advisorTeacherName: cls.teacherName || "ครูที่ปรึกษา",
        substituteTeacherId: currentUserId,
        substituteTeacherName: profile.fullName || profile.displayName || "คุณครู",
        checkedCount,
        updatedAt: serverTimestamp(),
      },
      { merge: true },
    ).catch(() => null);
  }

  async function ensureTodaySession(): Promise<ClassSession | null> {
    if (session) return session;
    if (!profile) return null;
    const created = await getOrCreateTodaySession(cls.id, currentUserId);
    onSessionCreated(created);
    return created;
  }

  async function handleManualTick(stu: HomeroomStudent, status: AttendanceStatus) {
    if (!canCheckInNow) {
      toast({
        variant: "destructive",
        title: "อยู่นอกเวลาเช็กชื่อโฮมรูม",
        description: "ระบบเช็กชื่อโฮมรูมเปิดทุกวันเวลา 07:30 – 08:30 น.",
      });
      return;
    }
    setMarkingStudentId(stu.id);
    try {
      const activeSession = await ensureTodaySession();
      if (!activeSession) return;
      await updateOrSetStudentAttendance({
        classId: cls.id,
        sessionId: activeSession.id,
        studentId: stu.id || stu.studentId,
        studentCode: stu.studentId,
        studentName: stu.fullName,
        date: activeSession.date,
        status,
      });
      await logSubstituteCheckinIfNeeded(attendance.length + 1);
      toast({
        title: `บันทึกสถานะ "${STATUS_BADGE[status].label}" สำเร็จ`,
        description: isSubstituteUser
          ? `${stu.fullName} (บันทึกการเช็กชื่อแทนส่งแจ้งแอดมินแล้ว)`
          : stu.fullName,
      });
    } catch (err) {
      toast({
        variant: "destructive",
        title: "บันทึกสถานะไม่สำเร็จ",
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setMarkingStudentId(null);
    }
  }

  async function handleMarkAllPresent() {
    if (!canCheckInNow) {
      toast({
        variant: "destructive",
        title: "อยู่นอกเวลาเช็กชื่อโฮมรูม",
        description: "ระบบเช็กชื่อโฮมรูมเปิดทุกวันเวลา 07:30 – 08:30 น.",
      });
      return;
    }
    if (students.length === 0) return;
    setMarkingAll(true);
    try {
      const activeSession = await ensureTodaySession();
      if (!activeSession) return;
      await batchSetAllAttendance({
        classId: cls.id,
        sessionId: activeSession.id,
        date: activeSession.date,
        students,
        status: "present",
      });
      await logSubstituteCheckinIfNeeded(students.length);
      toast({
        title: "เช็กมาเรียนครบทุกคนเรียบร้อย",
        description: isSubstituteUser
          ? `เช็กชื่อแทน ${students.length} คน และแจ้งเตือนแอดมินเรียบร้อยแล้ว`
          : `บันทึกมาเรียนทั้งหมด ${students.length} คน`,
      });
    } catch (err) {
      toast({
        variant: "destructive",
        title: "เช็กชื่อทั้งหมดไม่สำเร็จ",
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setMarkingAll(false);
    }
  }

  async function handleAssignSubstitute() {
    if (!db || !selectedSubTeacherId) return;
    const targetTeacher = schoolTeachers.find((t) => (t.id || t.uid) === selectedSubTeacherId);
    if (!targetTeacher) return;

    setSavingSub(true);
    try {
      const subDocId = `${cls.id}__${todayIso}`;
      const payload: DailySubstituteDoc & { schoolId: string; createdAt: any } = {
        schoolId: profile?.schoolId || cls.schoolId || "",
        homeroomClassId: cls.id,
        room: cls.gradeLevel || cls.name,
        date: todayIso,
        advisorTeacherId: cls.teacherId,
        advisorTeacherName: cls.teacherName || profile?.fullName || profile?.displayName || "ครูที่ปรึกษา",
        substituteTeacherId: targetTeacher.id || targetTeacher.uid,
        substituteTeacherName: targetTeacher.fullName || targetTeacher.displayName || "คุณครู",
        createdAt: serverTimestamp(),
      };
      await setDoc(doc(db, "homeroom_substitutes", subDocId), payload);
      setDailySubstitute(payload);
      setSelectedSubTeacherId("");
      toast({
        title: "มอบหมายครูเช็กชื่อแทนวันนี้สำเร็จ",
        description: `${payload.substituteTeacherName} สามารถเข้าเช็กชื่อห้อง ${payload.room} แทนได้ในวันนี้`,
      });
    } catch (err) {
      toast({
        variant: "destructive",
        title: "มอบหมายครูแทนไม่สำเร็จ",
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setSavingSub(false);
    }
  }

  async function handleRemoveSubstitute() {
    if (!db) return;
    setSavingSub(true);
    try {
      await deleteDoc(doc(db, "homeroom_substitutes", `${cls.id}__${todayIso}`));
      setDailySubstitute(null);
      toast({ title: "ยกเลิกสิทธิ์ครูเช็กชื่อแทนวันนี้แล้ว" });
    } finally {
      setSavingSub(false);
    }
  }

  function buildDailyAssemblyReport() {
    const presentCount = students.filter((s) => attendanceByStudent.get(s.id)?.status === "present").length;
    const lateList = students.filter((s) => attendanceByStudent.get(s.id)?.status === "late");
    const excusedList = students.filter((s) => attendanceByStudent.get(s.id)?.status === "excused");
    const absentList = students.filter((s) => attendanceByStudent.get(s.id)?.status === "absent");
    const dateLabel = new Date(`${selectedDate}T00:00:00`).toLocaleDateString("th-TH", {
      day: "numeric",
      month: "long",
      year: "numeric",
    });

    const lines = [
      `📋 สรุปการเข้าแถวประจำวัน ห้อง ${cls.gradeLevel || cls.name}`,
      `วันที่ ${dateLabel}`,
      `นักเรียนทั้งหมด ${students.length} คน`,
      `🟢 มาเข้าแถว: ${presentCount} คน`,
      `🟡 มาสาย: ${lateList.length} คน${lateList.length > 0 ? ` (${lateList.map((s) => s.fullName).join(", ")})` : ""}`,
      `🔵 ลา: ${excusedList.length} คน${excusedList.length > 0 ? ` (${excusedList.map((s) => s.fullName).join(", ")})` : ""}`,
      `🔴 ขาด/ไม่มาเข้าแถว: ${absentList.length} คน${absentList.length > 0 ? ` (${absentList.map((s) => s.fullName).join(", ")})` : ""}`,
    ];
    return { text: lines.join("\n"), hasAbsent: absentList.length > 0 };
  }

  function handleCopyDailyParentReport() {
    const { text } = buildDailyAssemblyReport();
    navigator.clipboard?.writeText(text);
    toast({
      title: "คัดลอกรายงานเข้าแถวแล้ว",
      description: "สามารถนำไปวางส่งในกลุ่ม LINE ผู้ปกครองได้ทันที",
    });
  }

  async function handleSendLineAssemblyReport() {
    const targetGroupId = (cls.lineGroupId || profile?.advisorLineGroupId || "").trim();
    const targetToken = (
      cls.lineChannelAccessToken ||
      profile?.advisorLineChannelAccessToken ||
      ""
    ).trim();

    if (!targetGroupId) {
      toast({
        variant: "destructive",
        title: "ยังไม่ได้ตั้งค่ากลุ่ม LINE ห้องที่ปรึกษา",
        description: "กรุณากดปุ่ม 'ตั้งค่ากลุ่ม LINE ห้องที่ปรึกษา' ด้านบนขวาเพื่อใส่ Group ID ก่อนส่งแจ้งเตือน",
      });
      return;
    }

    const { text, hasAbsent } = buildDailyAssemblyReport();
    setSendingLine(true);
    try {
      const result = await sendLineGroupNotification({
        channelAccessToken: targetToken || undefined,
        groupId: targetGroupId,
        type: "announcement",
        title: `สรุปการเช็กชื่อเข้าแถว (${cls.gradeLevel || cls.name})`,
        content: text,
        className: cls.name,
        gradeLevel: cls.gradeLevel,
        teacherName: profile?.fullName || profile?.displayName,
        priority: hasAbsent ? "urgent" : "normal",
      });
      if (!result.ok) {
        throw new Error(result.error || "ส่งข้อความเข้ากลุ่ม LINE ไม่สำเร็จ");
      }
      toast({
        title: "ส่งแจ้งเตือนเข้ากลุ่ม LINE สำเร็จ",
        description: `ส่งสรุปการเข้าแถวห้อง ${cls.gradeLevel || cls.name} เข้ากลุ่ม LINE เรียบร้อยแล้ว`,
      });
    } catch (err) {
      toast({
        variant: "destructive",
        title: "ส่งแจ้งเตือนเข้ากลุ่ม LINE ไม่สำเร็จ",
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setSendingLine(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* 1. Homeroom Manual Roll-Call Header (No QR, 07:30-08:30 Window) */}
      <div className="rounded-3xl border border-border bg-card p-6 shadow-xs space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-border">
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-base sm:text-lg font-bold text-foreground">
                เช็กชื่อเข้าแถวโดยครูที่ปรึกษา (ติ๊กเอง ไม่มี QR)
              </h3>
              <span
                className={`px-2.5 py-0.5 rounded-full text-xs font-bold border ${
                  isWithinWindow
                    ? "bg-emerald-500/15 text-emerald-700 border-emerald-500/30"
                    : "bg-amber-500/15 text-amber-800 border-amber-500/30"
                }`}
              >
                {isWithinWindow
                  ? `เปิดให้เช็กชื่ออยู่ (${currentTimeText} น.)`
                  : `นอกเวลาเช็กชื่อ (${currentTimeText} น. · เปิด 07:30–08:30 น.)`}
              </span>
            </div>
            <p className="text-xs text-muted-foreground mt-1">
              ระบบเช็กชื่อเข้าแถวจะเปิดทุกวันเวลา 07:30 – 08:30 น.
              {isSubstituteUser && " · คุณกำลังเช็กชื่อแทนครูที่ปรึกษา (ระบบจะแจ้งเตือนแอดมินอัตโนมัติ)"}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={!canCheckInNow || markingAll || students.length === 0}
              onClick={handleMarkAllPresent}
              className="h-9 px-4 rounded-lg bg-primary hover:bg-primary/90 text-primary-foreground text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-45 cursor-pointer"
            >
              <i className={`fa-solid ${markingAll ? "fa-circle-notch fa-spin" : "fa-check-double"}`} />
              เช็กมาเข้าแถวทุกคน
            </button>
            <button
              type="button"
              disabled={sendingLine || students.length === 0}
              onClick={handleSendLineAssemblyReport}
              className="h-9 px-3.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-45 cursor-pointer shadow-xs"
            >
              <i className={`fa-brands ${sendingLine ? "fa-solid fa-circle-notch fa-spin" : "fa-line"}`} />
              {sendingLine ? "กำลังส่ง LINE..." : "ส่งแจ้งเตือนเข้าไลน์กลุ่ม"}
            </button>
            <button
              type="button"
              onClick={handleCopyDailyParentReport}
              className="h-9 px-3.5 rounded-lg border border-border bg-background hover:bg-muted text-xs font-semibold text-foreground inline-flex items-center gap-1.5 cursor-pointer"
            >
              <i className="fa-solid fa-copy text-primary" />
              คัดลอกรายงาน
            </button>
          </div>
        </div>

        {/* Daily Substitute Teacher Delegation */}
        <div className="rounded-2xl bg-muted/40 border border-border p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="text-xs space-y-0.5">
            <p className="font-bold text-foreground flex items-center gap-1.5">
              <i className="fa-solid fa-user-plus text-primary" />
              มอบหมายครูคนอื่นเข้ามาเช็กชื่อแทน (รายวัน)
            </p>
            {dailySubstitute ? (
              <p className="text-emerald-700 font-semibold">
                วันนี้มอบหมายให้: {dailySubstitute.substituteTeacherName} เช็กชื่อแทน (ระบบจะแจ้งเตือนและเก็บสถิติให้แอดมิน)
              </p>
            ) : (
              <p className="text-muted-foreground">
                หากครูที่ปรึกษาติดภารกิจ สามารถเลือกครูท่านอื่นมาเช็กชื่อแทนเฉพาะวันนี้ได้
              </p>
            )}
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {dailySubstitute ? (
              <button
                type="button"
                disabled={savingSub}
                onClick={handleRemoveSubstitute}
                className="h-8 px-3 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-semibold cursor-pointer"
              >
                ยกเลิกครูแทนวันนี้
              </button>
            ) : (
              <>
                <select
                  value={selectedSubTeacherId}
                  onChange={(e) => setSelectedSubTeacherId(e.target.value)}
                  aria-label="เลือกครูเช็กชื่อแทน"
                  className="h-8 px-2.5 rounded-lg border border-input bg-background text-xs text-foreground"
                >
                  <option value="">-- เลือกคุณครูในโรงเรียน --</option>
                  {schoolTeachers.map((t) => (
                    <option key={t.id || t.uid} value={t.id || t.uid}>
                      {t.fullName || t.displayName}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={!selectedSubTeacherId || savingSub}
                  onClick={handleAssignSubstitute}
                  className="h-8 px-3 rounded-lg bg-primary hover:bg-primary/90 text-primary-foreground text-xs font-bold disabled:opacity-45 cursor-pointer"
                >
                  {savingSub ? "กำลังบันทึก..." : "เพิ่มครูเช็กแทนวันนี้"}
                </button>
              </>
            )}
          </div>
        </div>

        {/* Manual Roll-Call List */}
        {students.length === 0 ? (
          <p className="text-center text-xs text-muted-foreground py-8">
            ยังไม่มีรายชื่อนักเรียนในห้องที่ปรึกษานี้
          </p>
        ) : (
          <div className="divide-y divide-border rounded-2xl border border-border overflow-hidden">
            {students.map((stu, idx) => {
              const currentStatus = attendanceByStudent.get(stu.id)?.status;
              return (
                <div
                  key={stu.id}
                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-4 py-3 bg-background/60 hover:bg-muted/30"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="w-6 text-xs font-mono text-muted-foreground">{idx + 1}.</span>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-foreground truncate">{stu.fullName}</p>
                      <p className="text-[11px] font-mono text-muted-foreground">รหัส {stu.studentId}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {(["present", "late", "excused", "absent"] as AttendanceStatus[]).map((st) => {
                      const active = currentStatus === st;
                      return (
                        <button
                          key={st}
                          type="button"
                          disabled={!canCheckInNow || markingStudentId === stu.id}
                          onClick={() => handleManualTick(stu, st)}
                          className={`h-8 px-3 rounded-lg text-xs font-bold border transition cursor-pointer disabled:opacity-45 ${
                            active
                              ? STATUS_BADGE[st].cls
                              : "bg-card text-muted-foreground border-border hover:bg-muted"
                          }`}
                        >
                          {STATUS_BADGE[st].label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* 2. Period-by-Period Attendance Matrix (คาบแรกจนคาบสุดท้าย) */}
      <div className="rounded-3xl border border-border bg-card p-6 shadow-xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-foreground flex items-center gap-2">
              <i className="fa-solid fa-table-cells text-primary" />
              สรุปการเข้าเรียนรายคาบ (คาบแรกถึงคาบสุดท้าย)
            </h3>
            <p className="text-xs text-muted-foreground mt-0.5">
              ตรวจสอบการเข้าเรียนของนักเรียนห้อง {cls.gradeLevel || cls.name} ตั้งแต่คาบแรกจนคาบสุดท้าย เพื่อสรุปรายงานผู้ปกครอง
            </p>
          </div>
          <input
            type="date"
            value={selectedDate}
            onChange={(e) => setSelectedDate(e.target.value)}
            aria-label="เลือกวันที่ดูสรุปรายคาบ"
            className="h-9 px-3 rounded-lg border border-input bg-background text-xs font-semibold text-foreground"
          />
        </div>

        {loadingPeriods ? (
          <p className="text-xs text-muted-foreground text-center py-6">
            <i className="fa-solid fa-circle-notch fa-spin mr-1.5" /> กำลังโหลดข้อมูลรายคาบ...
          </p>
        ) : (
          <div className="overflow-x-auto rounded-2xl border border-border">
            <table className="w-full text-left text-xs">
              <thead className="bg-muted/60 border-b border-border text-muted-foreground">
                <tr>
                  <th className="py-2.5 px-3 font-bold">นักเรียน</th>
                  <th className="py-2.5 px-2 text-center font-bold whitespace-nowrap">เข้าแถว</th>
                  {subjectColumns.length === 0 ? (
                    <th className="py-2.5 px-3 text-center font-normal text-muted-foreground">
                      (ยังไม่มีรายวิชาเช็กชื่อในวันนี้)
                    </th>
                  ) : (
                    subjectColumns.map((col) => (
                      <th key={col.key} className="py-2.5 px-2 text-center font-bold whitespace-nowrap">
                        <div>{col.headerTop}</div>
                        <div className="text-[11px] font-semibold text-foreground truncate max-w-[110px]">
                          {col.subjectName}
                        </div>
                        {col.teacherName && (
                          <div className="text-[10px] font-normal text-muted-foreground truncate max-w-[110px]">
                            {col.teacherName}
                          </div>
                        )}
                      </th>
                    ))
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {students.map((stu) => {
                  const homeroomRec =
                    selectedDate === todayIso
                      ? attendanceByStudent.get(stu.id)
                      : dayAttendanceRows.find(
                          (a) =>
                            (a.studentId === stu.id || a.studentId === stu.studentId) &&
                            a.classId === cls.id,
                        );
                  return (
                    <tr key={stu.id} className="hover:bg-muted/20">
                      <td className="py-2.5 px-3 font-semibold text-foreground whitespace-nowrap">
                        {stu.fullName}
                      </td>
                      <td className="py-2.5 px-2 text-center">
                        {homeroomRec ? (
                          <span
                            className={`inline-block px-2 py-0.5 rounded-md border text-[11px] font-bold ${
                              STATUS_BADGE[homeroomRec.status]?.cls || ""
                            }`}
                          >
                            {STATUS_BADGE[homeroomRec.status]?.label || homeroomRec.status}
                          </span>
                        ) : (
                          <span className="text-muted-foreground">-</span>
                        )}
                      </td>
                      {subjectColumns.length === 0 ? (
                        <td className="py-2.5 px-3 text-center text-muted-foreground">-</td>
                      ) : (
                        subjectColumns.map((col) => {
                          const periodRec = col.classId
                            ? dayAttendanceRows.find(
                                (a) =>
                                  (a.studentId === stu.id || a.studentId === stu.studentId) &&
                                  a.classId === col.classId,
                              )
                            : undefined;
                          return (
                            <td key={col.key} className="py-2.5 px-2 text-center">
                              {periodRec ? (
                                <span
                                  className={`inline-block px-2 py-0.5 rounded-md border text-[11px] font-bold ${
                                    STATUS_BADGE[periodRec.status]?.cls || ""
                                  }`}
                                >
                                  {STATUS_BADGE[periodRec.status]?.label || periodRec.status}
                                </span>
                              ) : (
                                <span className="text-muted-foreground">-</span>
                              )}
                            </td>
                          );
                        })
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
