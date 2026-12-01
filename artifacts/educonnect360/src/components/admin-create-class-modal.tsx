import { useEffect, useMemo, useState, type FormEvent } from "react";
import { createPortal } from "react-dom";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/hooks/use-toast";
import { createClass, normalizeGradeRoom } from "@/lib/firestore";
import { CLASS_COVERS } from "@/lib/covers";
import type { ClassCover, User } from "@/types";

interface AdminCreateClassModalProps {
  open: boolean;
  onClose: () => void;
  onSuccess?: () => void;
  teachers: User[];
  defaultTeacherId?: string | null;
  defaultGrade?: string;
  schoolGradeLevels?: string[];
  schoolRoomsByGrade?: Record<string, string[]>;
}

const QUICK_SUBJECTS = [
  "คณิตศาสตร์พื้นฐาน",
  "วิทยาศาสตร์",
  "ภาษาอังกฤษ",
  "ภาษาไทย",
  "สังคมศึกษา",
  "วิทยาการคำนวณ",
  "สุขศึกษาและพลศึกษา",
  "ศิลปะ",
];

const DEFAULT_GRADE_YEARS = ["ม.1", "ม.2", "ม.3", "ม.4", "ม.5", "ม.6"];

export function AdminCreateClassModal({
  open,
  onClose,
  onSuccess,
  teachers,
  defaultTeacherId = null,
  defaultGrade = "",
  schoolGradeLevels,
  schoolRoomsByGrade,
}: AdminCreateClassModalProps) {
  const { profile } = useAuth();
  const { toast } = useToast();

  const availableGrades = useMemo(
    () => (schoolGradeLevels && schoolGradeLevels.length > 0 ? schoolGradeLevels : DEFAULT_GRADE_YEARS),
    [schoolGradeLevels],
  );

  const [selectedTeacherId, setSelectedTeacherId] = useState("");
  const [teacherSearch, setTeacherSearch] = useState("");
  const [subjectName, setSubjectName] = useState("");
  const [isHomeroomMode, setIsHomeroomMode] = useState(false);
  const [activeYear, setActiveYear] = useState(availableGrades[0] || "ม.2");
  const [selectedRooms, setSelectedRooms] = useState<string[]>([]);
  const [customRoomInput, setCustomRoomInput] = useState("");
  const [cover, setCover] = useState<ClassCover>("emerald");

  // Optional LINE Group Bot config set by Admin on behalf of teacher
  const [showLineOptions, setShowLineOptions] = useState(false);
  const [lineGroupName, setLineGroupName] = useState("");
  const [lineChannelAccessToken, setLineChannelAccessToken] = useState("");
  const [lineGroupId, setLineGroupId] = useState("");

  const [submitting, setSubmitting] = useState(false);

  const sortedTeachers = useMemo(
    () =>
      [...teachers].sort((a, b) =>
        (a.fullName || a.displayName || "").localeCompare(b.fullName || b.displayName || "", "th"),
      ),
    [teachers],
  );

  const filteredTeachers = useMemo(() => {
    const q = teacherSearch.trim().toLowerCase();
    if (!q) return sortedTeachers;
    return sortedTeachers.filter((t) => {
      const name = (t.fullName || t.displayName || "").toLowerCase();
      const email = (t.email || "").toLowerCase();
      const room = (t.advisorRoom || t.gradeLevel || "").toLowerCase();
      return name.includes(q) || email.includes(q) || room.includes(q);
    });
  }, [sortedTeachers, teacherSearch]);

  const selectedTeacher = useMemo(
    () => sortedTeachers.find((t) => (t.id || t.uid) === selectedTeacherId) || null,
    [sortedTeachers, selectedTeacherId],
  );

  useEffect(() => {
    if (!open) return;
    setTeacherSearch("");
    setSubjectName("");
    setIsHomeroomMode(false);
    setCustomRoomInput("");
    setShowLineOptions(false);
    setLineGroupName("");
    setLineChannelAccessToken("");
    setLineGroupId("");
    setCover("emerald");

    if (defaultTeacherId) {
      setSelectedTeacherId(defaultTeacherId);
    } else if (sortedTeachers.length > 0) {
      // Prefer a non-admin teacher first if available, otherwise first staff member
      const firstTeacher = sortedTeachers.find((t) => t.role === "teacher") || sortedTeachers[0];
      setSelectedTeacherId(firstTeacher.id || firstTeacher.uid);
    } else {
      setSelectedTeacherId("");
    }

    if (defaultGrade) {
      const norm = normalizeGradeRoom(defaultGrade);
      setSelectedRooms(norm ? [norm] : []);
      const yearMatch = norm.match(/^(ปวช\.\d|ปวส\.\d|[อปม]\.\d)/);
      if (yearMatch && availableGrades.includes(yearMatch[1])) {
        setActiveYear(yearMatch[1]);
      } else {
        setActiveYear(availableGrades[0] || "ม.2");
      }
    } else {
      setSelectedRooms([]);
      setActiveYear(availableGrades[0] || "ม.2");
    }
  }, [open, defaultTeacherId, defaultGrade, sortedTeachers, availableGrades]);

  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !submitting) onClose();
    };
    window.addEventListener("keydown", handleKey);
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", handleKey);
      document.body.style.overflow = "";
    };
  }, [open, submitting, onClose]);

  if (!open) return null;

  function toggleRoom(room: string) {
    setSelectedRooms((prev) =>
      prev.includes(room) ? prev.filter((r) => r !== room) : [...prev, room],
    );
  }

  function addCustomRooms() {
    const rawParts = customRoomInput
      .split(/[,،\s]+/)
      .map((s) => normalizeGradeRoom(s))
      .filter(Boolean);
    if (rawParts.length === 0) return;
    setSelectedRooms((prev) => Array.from(new Set([...prev, ...rawParts])));
    setCustomRoomInput("");
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();

    if (!selectedTeacher) {
      toast({
        variant: "destructive",
        title: "กรุณาเลือกคุณครูผู้รับผิดชอบ",
        description: "เลือกคุณครูที่ต้องการสร้างห้องเรียนให้ก่อนดำเนินการ",
      });
      return;
    }

    // Merge any pending text in customRoomInput
    const pendingCustom = customRoomInput
      .split(/[,،\s]+/)
      .map((s) => normalizeGradeRoom(s))
      .filter(Boolean);
    const finalRooms = Array.from(new Set([...selectedRooms, ...pendingCustom]));

    if (finalRooms.length === 0) {
      toast({
        variant: "destructive",
        title: "กรุณาเลือกระดับชั้น / ห้องอย่างน้อย 1 ห้อง",
      });
      return;
    }

    if (!isHomeroomMode && !subjectName.trim()) {
      toast({
        variant: "destructive",
        title: "กรุณาระบุชื่อรายวิชา",
      });
      return;
    }

    const teacherId = selectedTeacher.id || selectedTeacher.uid;
    const teacherName =
      selectedTeacher.fullName || selectedTeacher.displayName || selectedTeacher.email || "คุณครู";

    setSubmitting(true);
    try {
      const createdList = [];
      for (const room of finalRooms) {
        const finalClassName = isHomeroomMode
          ? `ห้องเรียนประจำชั้น ${room}`
          : subjectName.trim();

        const created = await createClass({
          name: finalClassName,
          gradeLevel: room,
          cover,
          teacherId,
          teacherName,
          schoolId: selectedTeacher.schoolId || profile?.schoolId,
          schoolName: selectedTeacher.schoolName || profile?.schoolName,
          lineChannelAccessToken:
            finalRooms.length === 1 ? lineChannelAccessToken.trim() || undefined : undefined,
          lineGroupId: finalRooms.length === 1 ? lineGroupId.trim() || undefined : undefined,
          lineGroupName: finalRooms.length === 1 ? lineGroupName.trim() || undefined : undefined,
        });
        createdList.push(created);
      }

      toast({
        title: `สร้างห้องเรียนให้ ${teacherName} สำเร็จ (${createdList.length} ห้อง)`,
        description: createdList
          .map((c) => `${c.name} (${c.gradeLevel})`)
          .slice(0, 4)
          .join(", "),
      });

      onSuccess?.();
      onClose();
    } catch (err) {
      toast({
        variant: "destructive",
        title: "สร้างห้องเรียนไม่สำเร็จ",
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setSubmitting(false);
    }
  }

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="admin-create-class-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65 backdrop-blur-xs"
      onClick={() => !submitting && onClose()}
    >
      <div
        className="w-full max-w-xl bg-card text-card-foreground border border-border rounded-2xl p-6 shadow-2xl space-y-5 max-h-[92vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between pb-3 border-b border-border">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-primary/10 text-primary flex items-center justify-center text-lg">
              <i className="fa-solid fa-user-gear" />
            </div>
            <div>
              <h2 id="admin-create-class-title" className="text-base sm:text-lg font-bold text-foreground">
                สร้างห้องเรียนให้คุณครู (โหมดผู้ดูแลระบบ)
              </h2>
              <p className="text-xs text-muted-foreground">
                เลือกคุณครูผู้สอนและเลือกระดับชั้นได้หลายห้องพร้อมกัน ระบบจะดึงรายชื่อนักเรียนเข้าห้องให้อัตโนมัติ
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            aria-label="ปิดหน้าต่าง"
            className="w-8 h-8 rounded-lg flex items-center justify-center text-muted-foreground hover:bg-muted transition cursor-pointer"
          >
            <i className="fa-solid fa-xmark" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 text-xs">
          {/* Step 1: Select Teacher */}
          <div className="p-3.5 rounded-xl bg-muted/50 border border-border space-y-2.5">
            <label className="font-bold text-foreground flex items-center justify-between">
              <span className="flex items-center gap-1.5">
                <span className="w-5 h-5 rounded-full bg-primary text-primary-foreground text-[10px] inline-flex items-center justify-center">
                  1
                </span>
                เลือกคุณครูผู้รับผิดชอบห้องเรียน <span className="text-destructive">*</span>
              </span>
              <span className="text-[11px] font-normal text-muted-foreground">
                ทั้งหมด {sortedTeachers.length} ท่าน
              </span>
            </label>

            {sortedTeachers.length > 6 && (
              <input
                type="text"
                value={teacherSearch}
                onChange={(e) => setTeacherSearch(e.target.value)}
                placeholder="พิมพ์ค้นหาชื่อคุณครู..."
                className="w-full h-9 px-3 rounded-lg bg-background border border-input text-xs text-foreground"
              />
            )}

            <select
              required
              value={selectedTeacherId}
              onChange={(e) => {
                const tid = e.target.value;
                setSelectedTeacherId(tid);
                const t = sortedTeachers.find((u) => (u.id || u.uid) === tid);
                if (t?.advisorRoom && selectedRooms.length === 0) {
                  setSelectedRooms([normalizeGradeRoom(t.advisorRoom)]);
                }
              }}
              className="w-full h-10 px-3 rounded-lg bg-background border border-input text-xs sm:text-sm font-medium text-foreground"
            >
              <option value="">-- กรุณาเลือกคุณครู --</option>
              {filteredTeachers.map((t) => {
                const tid = t.id || t.uid;
                return (
                  <option key={tid} value={tid}>
                    {t.fullName || t.displayName || t.email}
                    {t.advisorRoom ? ` (ที่ปรึกษา ${t.advisorRoom})` : ""}
                    {t.role === "admin" ? " [แอดมิน]" : ""}
                  </option>
                );
              })}
            </select>
          </div>

          {/* Step 2: Class Type & Subject Name */}
          <div className="space-y-2.5">
            <div className="font-bold text-foreground flex items-center gap-1.5">
              <span className="w-5 h-5 rounded-full bg-primary text-primary-foreground text-[10px] inline-flex items-center justify-center">
                2
              </span>
              ประเภทห้องเรียนและชื่อวิชา
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setIsHomeroomMode(false)}
                className={`p-2.5 rounded-lg border text-left transition cursor-pointer ${
                  !isHomeroomMode
                    ? "border-primary bg-primary/10 text-primary font-bold"
                    : "border-border bg-card text-muted-foreground hover:bg-muted"
                }`}
              >
                <div className="text-xs">ห้องรายวิชา</div>
                <div className="text-[11px] opacity-80 font-normal">เช่น คณิตศาสตร์, ภาษาอังกฤษ</div>
              </button>
              <button
                type="button"
                onClick={() => setIsHomeroomMode(true)}
                className={`p-2.5 rounded-lg border text-left transition cursor-pointer ${
                  isHomeroomMode
                    ? "border-primary bg-primary/10 text-primary font-bold"
                    : "border-border bg-card text-muted-foreground hover:bg-muted"
                }`}
              >
                <div className="text-xs">ห้องเรียนประจำชั้น (ที่ปรึกษา)</div>
                <div className="text-[11px] opacity-80 font-normal">ตั้งชื่ออัตโนมัติตามห้องที่เลือก</div>
              </button>
            </div>

            {!isHomeroomMode && (
              <div className="space-y-2">
                <input
                  type="text"
                  required
                  value={subjectName}
                  onChange={(e) => setSubjectName(e.target.value)}
                  placeholder="ระบุชื่อรายวิชา เช่น คณิตศาสตร์พื้นฐาน, ภาษาอังกฤษ 1"
                  className="w-full h-10 px-3.5 rounded-lg bg-background border border-input text-sm text-foreground"
                />
                <div className="flex items-center gap-1.5 flex-wrap">
                  {QUICK_SUBJECTS.map((subj) => (
                    <button
                      key={subj}
                      type="button"
                      onClick={() => setSubjectName(subj)}
                      className={`px-2.5 py-1 rounded-md text-[11px] transition cursor-pointer border ${
                        subjectName === subj
                          ? "bg-primary text-primary-foreground border-primary font-semibold"
                          : "bg-muted hover:bg-muted/80 text-foreground border-border"
                      }`}
                    >
                      {subj}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Step 3: Multi-Room Selection */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="font-bold text-foreground flex items-center gap-1.5">
                <span className="w-5 h-5 rounded-full bg-primary text-primary-foreground text-[10px] inline-flex items-center justify-center">
                  3
                </span>
                เลือกระดับชั้น / ห้อง (เลือกได้หลายห้องพร้อมกัน)
              </span>
              {selectedRooms.length > 0 && (
                <button
                  type="button"
                  onClick={() => setSelectedRooms([])}
                  className="text-[11px] text-muted-foreground hover:text-foreground underline cursor-pointer"
                >
                  ล้างห้องที่เลือก ({selectedRooms.length})
                </button>
              )}
            </div>

            {/* Grade Year Tabs */}
            <div className="flex items-center gap-1.5 flex-wrap">
              {availableGrades.map((yr) => (
                <button
                  key={yr}
                  type="button"
                  onClick={() => setActiveYear(yr)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer border ${
                    activeYear === yr
                      ? "bg-primary text-primary-foreground border-primary"
                      : "bg-card text-muted-foreground border-border hover:bg-muted"
                  }`}
                >
                  {yr}
                </button>
              ))}
            </div>

            {/* Rooms for active grade (uses school's configured rooms or 1..6 default) */}
            <div className="grid grid-cols-4 sm:grid-cols-6 gap-1.5">
              {(schoolRoomsByGrade?.[activeYear] && schoolRoomsByGrade[activeYear].length > 0
                ? schoolRoomsByGrade[activeYear]
                : [1, 2, 3, 4, 5, 6].map((n) => `${activeYear}/${n}`)
              ).map((roomCode) => {
                const isSelected = selectedRooms.includes(roomCode);
                return (
                  <button
                    key={roomCode}
                    type="button"
                    onClick={() => toggleRoom(roomCode)}
                    className={`h-9 rounded-lg border text-xs font-semibold transition cursor-pointer ${
                      isSelected
                        ? "bg-primary text-primary-foreground border-primary shadow-2xs"
                        : "bg-background text-foreground border-border hover:bg-muted"
                    }`}
                  >
                    {roomCode}
                  </button>
                );
              })}
            </div>

            {/* Custom room input */}
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={customRoomInput}
                onChange={(e) => setCustomRoomInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    addCustomRooms();
                  }
                }}
                placeholder="หรือพิมพ์ห้องอื่น เช่น ป.6/1, ม.2/9 (คั่นด้วยจุลภาคได้)"
                className="flex-1 h-9 px-3 rounded-lg bg-background border border-input text-xs text-foreground"
              />
              <button
                type="button"
                onClick={addCustomRooms}
                className="h-9 px-3 rounded-lg border border-border bg-card hover:bg-muted text-foreground text-xs font-semibold cursor-pointer shrink-0"
              >
                + เพิ่มห้อง
              </button>
            </div>

            {/* Selected Rooms Preview */}
            {selectedRooms.length > 0 && (
              <div className="p-2.5 rounded-lg bg-primary/10 border border-primary/20 space-y-1.5">
                <div className="text-[11px] font-semibold text-primary">
                  จะสร้าง {selectedRooms.length} ห้องเรียนให้{" "}
                  {selectedTeacher?.fullName || selectedTeacher?.displayName || "คุณครู"}:
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {selectedRooms.map((r) => (
                    <span
                      key={r}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-card border border-primary/30 text-foreground text-[11px] font-medium"
                    >
                      <span>{isHomeroomMode ? `ห้องประจำชั้น ${r}` : `${subjectName.trim() || "รายวิชา"} (${r})`}</span>
                      <button
                        type="button"
                        onClick={() => toggleRoom(r)}
                        className="text-muted-foreground hover:text-destructive cursor-pointer ml-0.5"
                      >
                        <i className="fa-solid fa-xmark text-[10px]" />
                      </button>
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Cover Color */}
          <div className="space-y-1.5">
            <label className="font-semibold text-foreground block">โทนสีปกห้องเรียน</label>
            <div className="grid grid-cols-6 gap-2">
              {CLASS_COVERS.map((c) => (
                <button
                  type="button"
                  key={c.value}
                  onClick={() => setCover(c.value)}
                  className={`h-9 rounded-lg bg-gradient-to-br ${c.gradient} transition cursor-pointer ${
                    cover === c.value ? "ring-2 ring-offset-2 ring-primary ring-offset-card scale-105" : "opacity-80 hover:opacity-100"
                  }`}
                  title={c.label}
                />
              ))}
            </div>
          </div>

          {/* Optional LINE Group setup (shown when creating 1 class) */}
          {selectedRooms.length <= 1 && (
            <div className="rounded-xl border border-border bg-muted/40 overflow-hidden">
              <button
                type="button"
                onClick={() => setShowLineOptions((prev) => !prev)}
                className="w-full px-3.5 py-2.5 flex items-center justify-between text-xs font-semibold text-foreground hover:bg-muted/70 transition cursor-pointer"
              >
                <span className="flex items-center gap-2">
                  <i className="fa-brands fa-line text-emerald-600 text-sm" />
                  <span>ตั้งค่ากลุ่ม LINE ประจำวิชานี้ให้ครูด้วยเลย (ไม่บังคับ)</span>
                </span>
                <i className={`fa-solid fa-chevron-${showLineOptions ? "up" : "down"} text-[10px] text-muted-foreground`} />
              </button>

              {showLineOptions && (
                <div className="p-3.5 pt-1 space-y-2.5 border-t border-border">
                  <input
                    type="text"
                    value={lineGroupName}
                    onChange={(e) => setLineGroupName(e.target.value)}
                    placeholder="ชื่อกลุ่ม LINE (เช่น กลุ่มวิทย์ ม.2/1)"
                    className="w-full h-9 px-3 rounded-lg bg-background border border-input text-xs text-foreground"
                  />
                  <input
                    type="password"
                    value={lineChannelAccessToken}
                    onChange={(e) => setLineChannelAccessToken(e.target.value)}
                    placeholder="LINE Bot Channel Access Token (เว้นว่างได้หากใช้บอทกลาง)"
                    className="w-full h-9 px-3 rounded-lg bg-background border border-input text-xs font-mono text-foreground"
                  />
                  <input
                    type="text"
                    value={lineGroupId}
                    onChange={(e) => setLineGroupId(e.target.value)}
                    placeholder="LINE Group ID (ขึ้นต้นด้วย C...)"
                    className="w-full h-9 px-3 rounded-lg bg-background border border-input text-xs font-mono text-foreground"
                  />
                </div>
              )}
            </div>
          )}

          {/* Footer Buttons */}
          <div className="flex items-center justify-end gap-2 pt-3 border-t border-border">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="h-10 px-4 rounded-lg border border-border bg-card hover:bg-muted text-foreground font-semibold text-xs transition cursor-pointer"
            >
              ยกเลิก
            </button>
            <button
              type="submit"
              disabled={submitting || !selectedTeacherId}
              className="h-10 px-5 rounded-lg bg-primary hover:bg-primary/90 text-primary-foreground font-semibold text-xs transition shadow-xs cursor-pointer disabled:opacity-50 inline-flex items-center gap-2"
            >
              {submitting ? (
                <>
                  <i className="fa-solid fa-circle-notch fa-spin text-xs" /> กำลังสร้างห้องเรียน...
                </>
              ) : (
                <>
                  <i className="fa-solid fa-plus" />{" "}
                  {selectedRooms.length > 1
                    ? `สร้าง ${selectedRooms.length} ห้องเรียนให้ครู`
                    : "สร้างห้องเรียนให้ครู"}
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
