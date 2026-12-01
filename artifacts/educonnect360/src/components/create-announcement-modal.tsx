import { useState, useEffect, useMemo, type FormEvent } from "react";
import { createPortal } from "react-dom";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/hooks/use-toast";
import {
  createAnnouncement,
  getTeacherSchedule,
  normalizeGradeRoom,
} from "@/lib/firestore";
import { sendLineGroupNotification } from "@/lib/line-notify";
import type { Class, DayOfWeek, ScheduleItem } from "@/types";

interface CreateAnnouncementModalProps {
  open: boolean;
  onClose: () => void;
  onSuccess?: () => void;
  defaultRoom?: string;
  classes?: Class[];
}

const DAY_LABELS: Record<DayOfWeek, string> = {
  monday: "วันจันทร์",
  tuesday: "วันอังคาร",
  wednesday: "วันพุธ",
  thursday: "วันพฤหัสบดี",
  friday: "วันศุกร์",
};

const DAY_ORDER: Record<DayOfWeek, number> = {
  monday: 1,
  tuesday: 2,
  wednesday: 3,
  thursday: 4,
  friday: 5,
};

/** Extract explicit classroom identifier like "ม.2/1" or "ป.6/2" from a schedule slot's room or subject text. */
function extractExplicitClassRoom(text?: string): string {
  if (!text) return "";
  const match = text.match(/(ม\.?\s*\d+\s*\/\s*\d+|ป\.?\s*\d+\s*\/\s*\d+)/u);
  if (!match) return "";
  return normalizeGradeRoom(match[1]);
}

function stripRoomTokens(text?: string): string {
  return (text || "")
    .replace(/(ห้องเรียนประจำชั้น|ห้องเรียน|ห้อง)\s*/gu, "")
    .replace(/(ม\.?\s*\d+(\s*\/\s*\d+)?|ป\.?\s*\d+(\s*\/\s*\d+)?)/gu, "")
    .replace(/[()[\]·\-]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

function formatRealSlotsSummary(slots: ScheduleItem[]): { scheduleDay?: string; periodLabel?: string } {
  if (slots.length === 0) return {};

  const sorted = [...slots].sort((a, b) => {
    const d = (DAY_ORDER[a.day] || 9) - (DAY_ORDER[b.day] || 9);
    return d !== 0 ? d : a.period - b.period;
  });

  if (sorted.length === 1) {
    const s = sorted[0];
    const dayLabel = DAY_LABELS[s.day] || "";
    const time = s.startTime && s.endTime ? ` (${s.startTime}–${s.endTime})` : "";
    return {
      scheduleDay: dayLabel || undefined,
      periodLabel: `${dayLabel} คาบที่ ${s.period}${time}`.trim(),
    };
  }

  const byDay = new Map<DayOfWeek, ScheduleItem[]>();
  for (const s of sorted) {
    const list = byDay.get(s.day) || [];
    list.push(s);
    byDay.set(s.day, list);
  }

  const dayParts: string[] = [];
  const dayNames: string[] = [];

  byDay.forEach((daySlots, dayKey) => {
    const dayLabel = DAY_LABELS[dayKey] || "";
    if (dayLabel) dayNames.push(dayLabel);
    const periods = daySlots.map((s) => s.period).sort((a, b) => a - b);
    const isContiguous = periods.every((p, i) => i === 0 || p === periods[i - 1] + 1);
    const periodText =
      periods.length === 1
        ? `คาบที่ ${periods[0]}`
        : isContiguous
        ? `คาบที่ ${periods[0]}–${periods[periods.length - 1]}`
        : `คาบที่ ${periods.join(", ")}`;
    const firstTime = daySlots[0]?.startTime;
    const lastTime = daySlots[daySlots.length - 1]?.endTime;
    const timeText = firstTime && lastTime ? ` (${firstTime}–${lastTime})` : "";
    dayParts.push(`${dayLabel} ${periodText}${timeText}`.trim());
  });

  return {
    scheduleDay: dayNames.join(", ") || undefined,
    periodLabel: dayParts.join(" / "),
  };
}

export function CreateAnnouncementModal({
  open,
  onClose,
  onSuccess,
  defaultRoom,
  classes = [],
}: CreateAnnouncementModalProps) {
  const { profile, firebaseUser } = useAuth();
  const { toast } = useToast();

  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [priority, setPriority] = useState<"normal" | "urgent">("normal");
  const [targetType, setTargetType] = useState<"advisor" | "class">("advisor");
  const [selectedClassId, setSelectedClassId] = useState("");
  const [teacherSchedule, setTeacherSchedule] = useState<ScheduleItem[]>([]);
  const [loadingSchedule, setLoadingSchedule] = useState(false);
  const [selectedSlotIds, setSelectedSlotIds] = useState<string[]>([]);
  const [showOtherRoomSlots, setShowOtherRoomSlots] = useState(false);
  const [sendToLineGroup, setSendToLineGroup] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  const advisorRoom = defaultRoom || profile?.advisorRoom || profile?.gradeLevel || "ม.2/1";
  const teacherName = profile?.displayName || profile?.fullName || firebaseUser?.displayName || "คุณครู";
  const teacherId = profile?.id || profile?.uid || firebaseUser?.uid || "";

  useEffect(() => {
    if (open) {
      setTitle("");
      setContent("");
      setPriority("normal");
      setTargetType(advisorRoom ? "advisor" : "class");
      setSelectedSlotIds([]);
      setShowOtherRoomSlots(false);
      setSendToLineGroup(true);
      if (classes.length > 0) {
        setSelectedClassId(classes[0].id);
      } else {
        setSelectedClassId("");
      }
    }
  }, [open, advisorRoom, classes]);

  // Load ONLY the teacher's real timetable from Firestore (never random/fake slots)
  useEffect(() => {
    if (!open || !teacherId) return;
    let cancelled = false;
    setLoadingSchedule(true);
    getTeacherSchedule(teacherId, profile, classes)
      .then((items) => {
        if (!cancelled) {
          setTeacherSchedule(items);
        }
      })
      .catch(() => {
        if (!cancelled) setTeacherSchedule([]);
      })
      .finally(() => {
        if (!cancelled) setLoadingSchedule(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, teacherId, profile, classes]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = "";
    };
  }, [open, onClose]);

  const selectedClass = useMemo(
    () => classes.find((c) => c.id === selectedClassId) || null,
    [classes, selectedClassId],
  );

  // Strictly match teacher's real timetable slots to the selected class without leaking other rooms (e.g. ม.2/2 vs ม.2/1)
  const { matchedSlots, nonConflictingOtherSlots } = useMemo(() => {
    if (teacherSchedule.length === 0 || !selectedClass) {
      return { matchedSlots: teacherSchedule, nonConflictingOtherSlots: [] as ScheduleItem[] };
    }

    const targetRoom = normalizeGradeRoom(selectedClass.gradeLevel || "");
    const targetSubjectCore = stripRoomTokens(selectedClass.name);

    const matched: ScheduleItem[] = [];
    const others: ScheduleItem[] = [];

    for (const slot of teacherSchedule) {
      const slotExplicitRoom =
        extractExplicitClassRoom(slot.room) || extractExplicitClassRoom(slot.subjectName);
      const slotSubjectCore = stripRoomTokens(slot.subjectName);

      // If the slot explicitly names a different classroom (e.g. ม.2/2 when ม.2/1 is selected), never treat it as a match
      if (targetRoom && slotExplicitRoom && slotExplicitRoom !== targetRoom) {
        others.push(slot);
        continue;
      }

      const exactRoomMatch = Boolean(targetRoom && slotExplicitRoom && slotExplicitRoom === targetRoom);
      const subjectMatch = Boolean(
        targetSubjectCore &&
          slotSubjectCore &&
          (slotSubjectCore.includes(targetSubjectCore) || targetSubjectCore.includes(slotSubjectCore)),
      );

      if (exactRoomMatch || subjectMatch) {
        matched.push(slot);
      } else {
        others.push(slot);
      }
    }

    return { matchedSlots: matched, nonConflictingOtherSlots: others };
  }, [teacherSchedule, selectedClass]);

  const visibleSlots = showOtherRoomSlots ? teacherSchedule : matchedSlots;

  const selectedSlots = useMemo(
    () => teacherSchedule.filter((s) => selectedSlotIds.includes(s.id)),
    [teacherSchedule, selectedSlotIds],
  );

  const periodSummary = useMemo(() => formatRealSlotsSummary(selectedSlots), [selectedSlots]);

  if (!open) return null;

  function toggleSlot(slotId: string) {
    setSelectedSlotIds((prev) =>
      prev.includes(slotId) ? prev.filter((id) => id !== slotId) : [...prev, slotId],
    );
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!title.trim()) {
      toast({
        variant: "destructive",
        title: "กรุณาระบุหัวข้อประกาศ",
      });
      return;
    }
    if (!content.trim()) {
      toast({
        variant: "destructive",
        title: "กรุณาระบุรายละเอียดข้อความประกาศ",
      });
      return;
    }

    if (targetType === "class" && !selectedClassId) {
      toast({
        variant: "destructive",
        title: "กรุณาเลือกวิชาที่สอน",
      });
      return;
    }

    setSubmitting(true);
    try {
      let gradeLevel: string | undefined;
      let classId: string | undefined;
      let className: string | undefined;
      let scheduleDay: string | undefined;
      let periodLabel: string | undefined;

      if (targetType === "advisor") {
        gradeLevel = advisorRoom;
      } else {
        classId = selectedClassId;
        const targetCls = classes.find((c) => c.id === selectedClassId);
        className = targetCls?.name;
        gradeLevel = targetCls?.gradeLevel;
        scheduleDay = periodSummary.scheduleDay;
        periodLabel = periodSummary.periodLabel;
      }

      await createAnnouncement({
        schoolId: profile?.schoolId,
        teacherId,
        teacherName,
        title: title.trim(),
        content: content.trim(),
        priority,
        gradeLevel,
        classId,
        className,
        scheduleDay,
        periodLabel,
      });

      const targetLabel =
        targetType === "class" && className
          ? `วิชา ${className}${gradeLevel ? ` (${gradeLevel})` : ""}${periodLabel ? ` · ${periodLabel}` : ""}`
          : `ห้องที่ปรึกษา ${gradeLevel || advisorRoom}`;

      // Push directly to the class's own LINE Group (or Advisor Room's LINE Group) if configured
      let linePushNote = "";
      if (sendToLineGroup) {
        const lineTarget =
          targetType === "class" && selectedClass?.lineGroupId && selectedClass.lineNotifyEnabled !== false
            ? {
                groupId: selectedClass.lineGroupId,
                channelAccessToken: selectedClass.lineChannelAccessToken,
                label: selectedClass.lineGroupName || `กลุ่ม LINE วิชา ${selectedClass.name}`,
              }
            : targetType === "advisor" && profile?.advisorLineGroupId
            ? {
                groupId: profile.advisorLineGroupId,
                channelAccessToken: profile.advisorLineChannelAccessToken,
                label: profile.advisorLineGroupName || `กลุ่ม LINE ห้อง ${advisorRoom}`,
              }
            : null;

        if (lineTarget) {
          const pushRes = await sendLineGroupNotification({
            channelAccessToken: lineTarget.channelAccessToken,
            groupId: lineTarget.groupId,
            type: "announcement",
            title: title.trim(),
            content: content.trim(),
            className: targetType === "class" ? className : `ห้องที่ปรึกษา ${advisorRoom}`,
            gradeLevel,
            periodLabel,
            teacherName,
            priority,
          });
          if (pushRes.ok) {
            linePushNote = ` และส่งเข้า ${lineTarget.label} เรียบร้อยแล้ว`;
          } else {
            toast({
              variant: "destructive",
              title: "บันทึกประกาศแล้ว แต่ส่งเข้ากลุ่ม LINE ไม่สำเร็จ",
              description: pushRes.error,
            });
          }
        }
      }

      toast({
        title: "เผยแพร่ประกาศสำเร็จ",
        description: `เผยแพร่ประกาศถึง${targetLabel}${linePushNote}`,
      });

      onSuccess?.();
      onClose();
    } catch (err) {
      console.error("Create announcement error:", err);
      toast({
        variant: "destructive",
        title: "บันทึกไม่สำเร็จ",
        description: err instanceof Error ? err.message : "เกิดข้อผิดพลาดในการเผยแพร่ประกาศ",
      });
    } finally {
      setSubmitting(false);
    }
  }

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="create-announcement-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg bg-card border border-border rounded-xl p-6 shadow-xl space-y-5 max-h-[92vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between pb-3 border-b border-border">
          <div className="flex items-center gap-2.5">
            <span className="w-9 h-9 rounded-lg bg-destructive/10 text-destructive flex items-center justify-center text-base">
              <i className="fa-solid fa-bullhorn" />
            </span>
            <div>
              <h2 id="create-announcement-title" className="text-base sm:text-lg font-bold text-foreground">
                พิมพ์ประกาศถึงผู้ปกครองและนักเรียน
              </h2>
              <p className="text-xs text-muted-foreground">
                แจ้งข่าวสาร นัดหมาย หรือเปลี่ยนแปลงคาบเรียนเฉพาะห้อง/วิชา
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="ปิดหน้าต่าง"
            className="w-8 h-8 rounded-lg hover:bg-muted text-muted-foreground hover:text-foreground flex items-center justify-center transition-colors cursor-pointer"
          >
            <i className="fa-solid fa-xmark" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 text-xs">
          {/* Target Audience */}
          <div className="space-y-2">
            <label className="font-semibold text-foreground flex items-center gap-1.5">
              <i className="fa-solid fa-users text-primary" />
              กลุ่มเป้าหมายผู้รับประกาศ
            </label>
            <div className={`grid grid-cols-1 ${classes.length > 0 ? "sm:grid-cols-2" : ""} gap-2`}>
              <button
                type="button"
                onClick={() => setTargetType("advisor")}
                className={`p-3 rounded-lg border text-left transition-colors duration-150 cursor-pointer flex flex-col gap-0.5 ${
                  targetType === "advisor"
                    ? "border-primary bg-primary/10 text-primary font-bold shadow-2xs"
                    : "border-border bg-card text-muted-foreground hover:bg-muted"
                }`}
              >
                <span className="text-xs">ห้องที่ปรึกษา</span>
                <span className="text-[11px] font-mono opacity-80">{advisorRoom || "ห้องเรียน"}</span>
              </button>

              {classes.length > 0 && (
                <button
                  type="button"
                  onClick={() => setTargetType("class")}
                  className={`p-3 rounded-lg border text-left transition-colors duration-150 cursor-pointer flex flex-col gap-0.5 ${
                    targetType === "class"
                      ? "border-primary bg-primary/10 text-primary font-bold shadow-2xs"
                      : "border-border bg-card text-muted-foreground hover:bg-muted"
                  }`}
                >
                  <span className="text-xs">วิชาที่สอน</span>
                  <span className="text-[11px] opacity-80">อิงตามตารางสอนจริงของคุณครู</span>
                </button>
              )}
            </div>

            {targetType === "class" && classes.length > 0 && (
              <div className="pt-2 space-y-3 p-3.5 rounded-lg bg-muted/50 border border-border">
                <div className="space-y-1">
                  <label htmlFor="announcement-class-select" className="block font-semibold text-foreground">
                    เลือกวิชา / ห้องที่สอน
                  </label>
                  <select
                    id="announcement-class-select"
                    value={selectedClassId}
                    onChange={(e) => {
                      setSelectedClassId(e.target.value);
                      setSelectedSlotIds([]);
                      setShowOtherRoomSlots(false);
                    }}
                    className="w-full h-10 px-3 rounded-lg border border-input bg-background text-foreground text-xs"
                  >
                    {classes.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} ({c.gradeLevel}) &middot; {c.studentIds?.length || 0} คน
                      </option>
                    ))}
                  </select>
                </div>

                {/* Real Teaching Schedule Period Picker */}
                <div className="space-y-2 pt-2 border-t border-border/70">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span className="font-semibold text-foreground flex items-center gap-1.5">
                      <i className="fa-regular fa-calendar-check text-primary" />
                      เลือกคาบจากตารางสอนจริงของคุณครู
                    </span>
                    {selectedSlotIds.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setSelectedSlotIds([])}
                        className="text-[11px] font-medium text-muted-foreground hover:text-foreground underline cursor-pointer"
                      >
                        ล้างที่เลือก ({selectedSlotIds.length})
                      </button>
                    )}
                  </div>

                  {loadingSchedule ? (
                    <div className="space-y-2 py-2 animate-pulse" aria-busy="true">
                      <div className="h-11 rounded-lg bg-muted" />
                      <div className="h-11 rounded-lg bg-muted" />
                    </div>
                  ) : teacherSchedule.length === 0 ? (
                    <div className="p-3 rounded-lg bg-card border border-dashed border-border text-center space-y-1">
                      <p className="font-semibold text-foreground">
                        ยังไม่มีข้อมูลคาบสอนจริงในตารางสอนของคุณครู
                      </p>
                      <p className="text-[11px] text-muted-foreground leading-relaxed">
                        เพิ่มคาบสอนจริงได้ที่แถบ <strong>&ldquo;ตารางสอนของฉัน&rdquo;</strong> บนหน้าหลัก (หรือให้แอดมินเพิ่มในตารางเรียน) แล้วคาบจริงจะปรากฏให้เลือกที่นี่อัตโนมัติ
                      </p>
                    </div>
                  ) : visibleSlots.length === 0 ? (
                    <div className="p-3 rounded-lg bg-card border border-dashed border-border text-center space-y-2">
                      <p className="font-semibold text-foreground">
                        ไม่พบคาบสอนที่ตรงกับ {selectedClass?.name} ({selectedClass?.gradeLevel})
                      </p>
                      <p className="text-[11px] text-muted-foreground">
                        ในตารางสอนของคุณครูมีทั้งหมด {teacherSchedule.length} คาบ (เป็นของห้องหรือวิชาอื่น)
                      </p>
                      <button
                        type="button"
                        onClick={() => setShowOtherRoomSlots(true)}
                        className="text-[11px] font-semibold text-primary hover:underline cursor-pointer"
                      >
                        แสดงคาบสอนทั้งหมดในตารางของฉัน ({teacherSchedule.length} คาบ)
                      </button>
                    </div>
                  ) : (
                    <>
                      <div className="space-y-1.5 max-h-44 overflow-y-auto pr-0.5">
                        {visibleSlots.map((slot) => {
                          const checked = selectedSlotIds.includes(slot.id);
                          return (
                            <button
                              key={slot.id}
                              type="button"
                              onClick={() => toggleSlot(slot.id)}
                              className={`w-full px-3 py-2 rounded-lg border text-left transition-colors duration-150 cursor-pointer flex items-center justify-between gap-2 ${
                                checked
                                  ? "border-primary bg-primary/10 text-foreground"
                                  : "border-border bg-card text-foreground hover:bg-muted"
                              }`}
                            >
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <span className="font-bold text-primary">
                                    {DAY_LABELS[slot.day]} คาบที่ {slot.period}
                                  </span>
                                  {slot.startTime && slot.endTime && (
                                    <span className="text-[11px] font-mono text-muted-foreground">
                                      ({slot.startTime}–{slot.endTime})
                                    </span>
                                  )}
                                </div>
                                <div className="text-[11px] text-muted-foreground truncate mt-0.5">
                                  {slot.subjectName}
                                  {slot.room ? ` · ${slot.room}` : ""}
                                </div>
                              </div>
                              <span
                                className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 ${
                                  checked
                                    ? "bg-primary border-primary text-primary-foreground"
                                    : "border-border bg-background"
                                }`}
                              >
                                {checked && <i className="fa-solid fa-check text-[10px]" />}
                              </span>
                            </button>
                          );
                        })}
                      </div>

                      {nonConflictingOtherSlots.length > 0 && matchedSlots.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setShowOtherRoomSlots((prev) => !prev)}
                          className="text-[11px] font-medium text-primary hover:underline cursor-pointer"
                        >
                          {showOtherRoomSlots
                            ? `แสดงเฉพาะคาบของวิชานี้ (${matchedSlots.length} คาบ)`
                            : `แสดงทุกคาบในตารางสอนของฉัน (${teacherSchedule.length} คาบ)`}
                        </button>
                      )}

                      {periodSummary.periodLabel && (
                        <div className="px-2.5 py-2 rounded-md bg-primary/10 border border-primary/20 text-primary text-[11px] font-semibold flex items-center gap-1.5">
                          <i className="fa-regular fa-clock shrink-0" />
                          <span>เป้าหมายคาบเรียน: {periodSummary.periodLabel}</span>
                        </div>
                      )}
                    </>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Priority */}
          <div className="space-y-1.5">
            <label className="font-semibold text-foreground flex items-center gap-1.5">
              <i className="fa-solid fa-flag text-amber-500" />
              ระดับความสำคัญ
            </label>
            <div className="flex gap-2">
              <label
                className={`flex-1 flex items-center justify-center gap-2 py-2 px-3 rounded-lg border cursor-pointer transition-colors duration-150 ${
                  priority === "normal"
                    ? "bg-secondary border-primary/40 font-bold text-secondary-foreground"
                    : "border-border text-muted-foreground hover:bg-muted"
                }`}
              >
                <input
                  type="radio"
                  name="priority"
                  value="normal"
                  checked={priority === "normal"}
                  onChange={() => setPriority("normal")}
                  className="sr-only"
                />
                <i className="fa-solid fa-circle-info text-primary" />
                <span>ข่าวประชาสัมพันธ์ทั่วไป</span>
              </label>

              <label
                className={`flex-1 flex items-center justify-center gap-2 py-2 px-3 rounded-lg border cursor-pointer transition-colors duration-150 ${
                  priority === "urgent"
                    ? "bg-destructive/10 border-destructive/40 font-bold text-destructive"
                    : "border-border text-muted-foreground hover:bg-muted"
                }`}
              >
                <input
                  type="radio"
                  name="priority"
                  value="urgent"
                  checked={priority === "urgent"}
                  onChange={() => setPriority("urgent")}
                  className="sr-only"
                />
                <i className="fa-solid fa-triangle-exclamation text-destructive" />
                <span>ประกาศด่วนมาก</span>
              </label>
            </div>
          </div>

          {/* Title */}
          <div className="space-y-1">
            <label htmlFor="announcement-title-input" className="font-semibold text-foreground">
              หัวข้อประกาศ <span className="text-destructive">*</span>
            </label>
            <input
              id="announcement-title-input"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="เช่น แจ้งงดสอน / นัดสอบเก็บคะแนน / สิ่งที่ต้องเตรียมมาในคาบเรียน"
              className="w-full h-10 px-3.5 rounded-lg border border-input bg-background text-foreground text-xs placeholder:text-muted-foreground"
              required
            />
          </div>

          {/* Content */}
          <div className="space-y-1">
            <label htmlFor="announcement-content-input" className="font-semibold text-foreground">
              รายละเอียดประกาศ <span className="text-destructive">*</span>
            </label>
            <textarea
              id="announcement-content-input"
              rows={4}
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder="พิมพ์ข้อความที่ต้องการแจ้งให้นักเรียนและผู้ปกครองทราบ เช่น วัน เวลา สถานที่ สิ่งที่ต้องเตรียม..."
              className="w-full px-3.5 py-2.5 rounded-lg border border-input bg-background text-foreground text-xs placeholder:text-muted-foreground leading-relaxed"
              required
            />
          </div>

          <div className="p-3 rounded-lg bg-muted/60 border border-border text-[11px] text-muted-foreground space-y-2">
            {targetType === "class" ? (
              selectedClass?.lineGroupId && selectedClass.lineNotifyEnabled !== false ? (
                <label className="flex items-start gap-2.5 cursor-pointer text-foreground">
                  <input
                    type="checkbox"
                    checked={sendToLineGroup}
                    onChange={(e) => setSendToLineGroup(e.target.checked)}
                    className="mt-0.5 w-4 h-4 accent-primary cursor-pointer shrink-0"
                  />
                  <div>
                    <span className="font-semibold flex items-center gap-1.5">
                      <i className="fa-brands fa-line text-emerald-600 text-sm" />
                      ส่งแจ้งเตือนเข้ากลุ่ม LINE ของวิชานี้ทันที
                    </span>
                    <span className="block text-[11px] text-muted-foreground mt-0.5">
                      กลุ่มเป้าหมาย: <strong>{selectedClass.lineGroupName || selectedClass.lineGroupId}</strong>
                    </span>
                  </div>
                </label>
              ) : (
                <div className="space-y-1">
                  <p className="font-semibold text-foreground flex items-center gap-1.5">
                    <i className="fa-brands fa-line text-muted-foreground" />
                    วิชานี้ยังไม่ได้เชื่อมกลุ่ม LINE ประจำวิชา
                  </p>
                  <p>
                    หากต้องการให้ประกาศเด้งเข้าแชทกลุ่มของวิชานี้โดยตรง ให้เข้าไปในห้องเรียน <strong>{selectedClass?.name}</strong> แล้วกดปุ่ม <strong>&ldquo;ตั้งค่ากลุ่ม LINE วิชานี้&rdquo;</strong> เพื่อใส่ Token บอทและ Group ID
                  </p>
                </div>
              )
            ) : profile?.advisorLineGroupId ? (
              <label className="flex items-start gap-2.5 cursor-pointer text-foreground">
                <input
                  type="checkbox"
                  checked={sendToLineGroup}
                  onChange={(e) => setSendToLineGroup(e.target.checked)}
                  className="mt-0.5 w-4 h-4 accent-primary cursor-pointer shrink-0"
                />
                <div>
                  <span className="font-semibold flex items-center gap-1.5">
                    <i className="fa-brands fa-line text-emerald-600 text-sm" />
                    ส่งแจ้งเตือนเข้ากลุ่ม LINE ห้องที่ปรึกษาทันที
                  </span>
                  <span className="block text-[11px] text-muted-foreground mt-0.5">
                    กลุ่มเป้าหมาย: <strong>{profile.advisorLineGroupName || profile.advisorLineGroupId}</strong>
                  </span>
                </div>
              </label>
            ) : (
              <div className="space-y-1">
                <p className="font-semibold text-foreground flex items-center gap-1.5">
                  <i className="fa-brands fa-line text-primary" />
                  การแจ้งเตือนกลุ่ม LINE ห้องที่ปรึกษา
                </p>
                <p>
                  ผู้ปกครองสามารถเปิดดูผ่านสมุดพก LINE ได้ทันที หรือตั้งค่า Token/Group ID กลุ่มห้องที่ปรึกษาได้ที่ปุ่ม <strong>&ldquo;แก้ไขห้องที่ปรึกษา / ข้อมูลติดต่อ&rdquo;</strong> เพื่อให้ส่งเข้าแชทกลุ่มโดยตรง
                </p>
              </div>
            )}
          </div>

          {/* Action buttons */}
          <div className="flex items-center justify-end gap-2 pt-2 border-t border-border">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="h-10 px-4 rounded-lg border border-border bg-card text-foreground hover:bg-muted font-semibold text-xs transition-colors duration-150 cursor-pointer"
            >
              ยกเลิก
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="h-10 px-5 rounded-lg bg-primary hover:bg-primary/90 text-primary-foreground font-semibold text-xs transition-colors duration-150 cursor-pointer shadow-xs inline-flex items-center gap-2"
            >
              {submitting ? (
                <>
                  <i className="fa-solid fa-circle-notch fa-spin" /> กำลังเผยแพร่...
                </>
              ) : (
                <>
                  <i className="fa-solid fa-paper-plane" /> เผยแพร่ประกาศทันที
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body,
  );
}
