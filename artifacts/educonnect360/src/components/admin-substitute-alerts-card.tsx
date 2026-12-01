import { useEffect, useMemo, useState } from "react";
import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  query,
  where,
} from "firebase/firestore";
import { db } from "@/lib/firebase";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/hooks/use-toast";
import { backupBeforeResetToDrive, buildCsvBackup } from "@/lib/drive-backup";

interface SubstituteLogItem {
  id: string;
  date: string;
  room: string;
  advisorTeacherName: string;
  substituteTeacherId: string;
  substituteTeacherName: string;
  checkedCount: number;
}

export function AdminSubstituteAlertsCard() {
  const { profile } = useAuth();
  const { toast } = useToast();
  const schoolId = profile?.schoolId || "";

  const [logs, setLogs] = useState<SubstituteLogItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [expanded, setExpanded] = useState(true);

  async function loadLogs() {
    if (!schoolId || !db) return;
    setLoading(true);
    try {
      const snap = await getDocs(
        query(collection(db, "substitute_checkin_logs"), where("schoolId", "==", schoolId)),
      );
      const list = snap.docs
        .map((d) => {
          const data = d.data();
          return {
            id: d.id,
            date: String(data.date || ""),
            room: String(data.room || "-"),
            advisorTeacherName: String(data.advisorTeacherName || "ครูที่ปรึกษา"),
            substituteTeacherId: String(data.substituteTeacherId || ""),
            substituteTeacherName: String(data.substituteTeacherName || "คุณครู"),
            checkedCount: Number(data.checkedCount) || 0,
          };
        })
        .sort((a, b) => b.date.localeCompare(a.date));
      setLogs(list);
    } catch {
      // ignore if collection not created yet
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadLogs();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [schoolId]);

  const statsByTeacher = useMemo(() => {
    const map = new Map<string, { teacherName: string; count: number }>();
    for (const item of logs) {
      const key = item.substituteTeacherId || item.substituteTeacherName;
      const existing = map.get(key) || { teacherName: item.substituteTeacherName, count: 0 };
      existing.count += 1;
      map.set(key, existing);
    }
    return Array.from(map.values()).sort((a, b) => b.count - a.count);
  }, [logs]);

  async function handleResetStats() {
    if (!db || logs.length === 0) return;
    setResetting(true);
    try {
      // Auto-backup to Google Drive (.csv) before resetting
      const csv = buildCsvBackup(
        ["วันที่", "ห้องเรียน", "ครูที่เช็กชื่อแทน", "ครูที่ปรึกษาเจ้าของห้อง", "จำนวนนักเรียนที่เช็ก"],
        logs.map((l) => [
          l.date,
          l.room,
          l.substituteTeacherName,
          l.advisorTeacherName,
          l.checkedCount,
        ]),
      );
      const backupRes = await backupBeforeResetToDrive({
        schoolId,
        role: profile?.role || "admin",
        subFolder: "สถิติเช็กชื่อแทน",
        filePrefix: "backup_substitute_stats",
        content: csv,
        format: "csv",
      });

      await Promise.all(
        logs.map((item) => deleteDoc(doc(db!, "substitute_checkin_logs", item.id))),
      );
      setLogs([]);
      setConfirmReset(false);
      toast({
        title: "รีเซ็ตสถิติและสำรองข้อมูลเรียบร้อย",
        description: backupRes.backedUpToDrive
          ? `สำรองไฟล์ ${backupRes.fileName} ลง Google Drive (โฟลเดอร์ Backups) แล้ว`
          : `ดาวน์โหลดไฟล์สำรอง ${backupRes.fileName} ไว้ในเครื่องแล้ว (ยังไม่ได้เชื่อมต่อ Google Drive)`,
      });
    } catch (err) {
      toast({
        variant: "destructive",
        title: "รีเซ็ตสถิติไม่สำเร็จ",
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setResetting(false);
    }
  }

  if (!loading && logs.length === 0) return null;

  return (
    <div className="mb-6 rounded-2xl border border-amber-300/80 bg-amber-50/70 dark:bg-amber-950/20 p-4 sm:p-5 shadow-xs space-y-3">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-amber-500/20 text-amber-700 flex items-center justify-center shrink-0">
            <i className="fa-solid fa-bell" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-foreground">
              แจ้งเตือน & สถิติการเช็กชื่อโฮมรูมแทน ({logs.length} ครั้ง)
            </h3>
            <p className="text-xs text-slate-600 dark:text-muted-foreground">
              แสดงรายชื่อคุณครูที่กดเช็กชื่อนักเรียนแทนครูที่ปรึกษา พร้อมสถิติสะสม
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={loadLogs}
            className="h-8 px-2.5 rounded-lg border border-amber-300 bg-white hover:bg-amber-100/60 text-xs font-semibold text-slate-700 cursor-pointer"
          >
            <i className={`fa-solid fa-arrows-rotate mr-1 ${loading ? "fa-spin" : ""}`} />
            รีเฟรช
          </button>
          <button
            type="button"
            onClick={() => setExpanded((prev) => !prev)}
            className="h-8 px-2.5 rounded-lg border border-amber-300 bg-white hover:bg-amber-100/60 text-xs font-semibold text-slate-700 cursor-pointer"
          >
            {expanded ? "ย่อรายการ" : "ดูรายละเอียด"}
          </button>
          <button
            type="button"
            disabled={resetting}
            onClick={() => setConfirmReset(true)}
            className="h-8 px-3 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
          >
            <i className="fa-solid fa-rotate-left mr-1" />
            รีเซ็ตสถิติ
          </button>
        </div>
      </div>

      {/* Per-Teacher Substitute Count Pills */}
      {statsByTeacher.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {statsByTeacher.map((st) => (
            <span
              key={st.teacherName}
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white border border-amber-200 text-xs font-bold text-slate-800 shadow-2xs"
            >
              <i className="fa-solid fa-chalkboard-user text-amber-600" />
              <span>{st.teacherName}</span>
              <span className="px-1.5 py-0.2 rounded-full bg-amber-100 text-amber-900 font-mono">
                {st.count} ครั้ง
              </span>
            </span>
          ))}
        </div>
      )}

      {/* Recent Substitute Check-In Log */}
      {expanded && (
        <div className="rounded-xl border border-amber-200/80 bg-white divide-y divide-slate-100 max-h-52 overflow-y-auto">
          {logs.slice(0, 20).map((item) => (
            <div
              key={item.id}
              className="px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-1 text-xs"
            >
              <div className="text-slate-800">
                <strong className="text-emerald-700">{item.substituteTeacherName}</strong>{" "}
                เช็กชื่อนักเรียนห้อง <strong>{item.room}</strong> แทน{" "}
                <strong className="text-slate-700">{item.advisorTeacherName}</strong>
              </div>
              <span className="text-[11px] font-mono text-slate-500 shrink-0">
                วันที่ {item.date}
              </span>
            </div>
          ))}
        </div>
      )}

      {/* Confirm Reset Dialog */}
      {confirmReset && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60"
          onClick={() => !resetting && setConfirmReset(false)}
        >
          <div
            className="w-full max-w-sm rounded-2xl bg-white border border-slate-200 p-5 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <h4 className="text-base font-bold text-slate-900">
              ยืนยันการรีเซ็ตสถิติการเช็กชื่อแทน?
            </h4>
            <p className="text-xs text-slate-600 leading-relaxed">
              ระบบจะล้างประวัติและจำนวนครั้งการเช็กชื่อโฮมรูมแทนของครูทั้งหมด ({logs.length} รายการ) เพื่อเริ่มนับรอบใหม่
            </p>
            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                disabled={resetting}
                onClick={() => setConfirmReset(false)}
                className="h-8 px-3 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 cursor-pointer"
              >
                ยกเลิก
              </button>
              <button
                type="button"
                disabled={resetting}
                onClick={handleResetStats}
                className="h-8 px-4 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                {resetting ? "กำลังรีเซ็ต..." : "ยืนยันรีเซ็ต"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
