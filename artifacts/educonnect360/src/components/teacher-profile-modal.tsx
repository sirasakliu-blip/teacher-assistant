import { useState, useEffect, type FormEvent } from "react";
import { createPortal } from "react-dom";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/hooks/use-toast";
import { updateTeacherContactProfile } from "@/lib/firestore";
import type { User } from "@/types";

interface TeacherProfileModalProps {
  open: boolean;
  onClose: () => void;
  onSuccess?: () => void;
  targetUser?: User | null;
}

export function TeacherProfileModal({ open, onClose, onSuccess, targetUser }: TeacherProfileModalProps) {
  const { profile, firebaseUser, refreshProfile } = useAuth();
  const { toast } = useToast();
  const [displayName, setDisplayName] = useState("");
  const [advisorRoom, setAdvisorRoom] = useState("");
  const [phoneNumber, setPhoneNumber] = useState("");
  const [lineId, setLineId] = useState("");
  const [advisorLineGroupName, setAdvisorLineGroupName] = useState("");
  const [advisorLineChannelAccessToken, setAdvisorLineChannelAccessToken] = useState("");
  const [advisorLineGroupId, setAdvisorLineGroupId] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (targetUser) {
      setDisplayName(targetUser.fullName || targetUser.displayName || "");
      setAdvisorRoom(targetUser.advisorRoom || targetUser.gradeLevel || "");
      setPhoneNumber(targetUser.phoneNumber || "");
      setLineId(targetUser.lineId || "");
      setAdvisorLineGroupName(targetUser.advisorLineGroupName || "");
      setAdvisorLineChannelAccessToken(targetUser.advisorLineChannelAccessToken || "");
      setAdvisorLineGroupId(targetUser.advisorLineGroupId || "");
    } else if (profile) {
      setDisplayName(profile.displayName || profile.fullName || "");
      setAdvisorRoom(profile.advisorRoom || profile.gradeLevel || "");
      setPhoneNumber(profile.phoneNumber || "");
      setLineId(profile.lineId || "");
      setAdvisorLineGroupName(profile.advisorLineGroupName || "");
      setAdvisorLineChannelAccessToken(profile.advisorLineChannelAccessToken || "");
      setAdvisorLineGroupId(profile.advisorLineGroupId || "");
    } else if (firebaseUser) {
      setDisplayName(firebaseUser.displayName || "");
    }
  }, [targetUser, profile, firebaseUser, open]);

  // Lock scroll & ESC key to close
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

  if (!open) return null;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const targetUid = targetUser?.id || profile?.id || profile?.uid || firebaseUser?.uid;
    if (!targetUid) {
      toast({
        variant: "destructive",
        title: "ไม่พบบัญชีผู้ใช้งาน",
        description: "กรุณาลองเข้าสู่ระบบใหม่อีกครั้ง",
      });
      return;
    }

    if (!displayName.trim()) {
      toast({
        variant: "destructive",
        title: "กรุณาระบุชื่อ-นามสกุล",
      });
      return;
    }

    setSubmitting(true);
    try {
      await updateTeacherContactProfile(
        targetUid,
        {
          displayName: displayName.trim(),
          advisorRoom: advisorRoom.trim(),
          phoneNumber: phoneNumber.trim(),
          lineId: lineId.trim(),
          advisorLineGroupName: advisorLineGroupName.trim(),
          advisorLineChannelAccessToken: advisorLineChannelAccessToken.trim(),
          advisorLineGroupId: advisorLineGroupId.trim(),
        },
        targetUser?.schoolId || profile?.schoolId,
      );

      if (refreshProfile) {
        await refreshProfile();
      }

      toast({
        title: "บันทึกข้อมูลคุณครูสำเร็จ",
        description: "ข้อมูลและห้องที่ปรึกษาถูกอัปเดตเรียบร้อยแล้ว",
      });

      if (onSuccess) onSuccess();
      onClose();
    } catch (err: any) {
      console.error("Save teacher profile error:", err);
      toast({
        variant: "destructive",
        title: "บันทึกไม่สำเร็จ",
        description: err instanceof Error ? err.message : "กรุณาลองใหม่อีกครั้ง",
      });
    } finally {
      setSubmitting(false);
    }
  }

  return createPortal(
    <div
      className="fixed inset-0 z-[9999] flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm animate-fade-in"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        className="rounded-2xl p-6 sm:p-7 w-full max-w-md bg-card text-card-foreground border border-border shadow-2xl relative z-10 max-h-[90vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-5">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-primary/10 text-primary flex items-center justify-center">
              <i className="fa-solid fa-address-card text-lg" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-foreground">
                {targetUser ? "แก้ไขข้อมูลคุณครู & ห้องที่ปรึกษา" : "ข้อมูลติดต่อคุณครู"}
              </h2>
              <p className="text-xs text-muted-foreground">
                {targetUser ? `แก้ไขข้อมูลและกำหนดห้องที่ปรึกษาของ ${targetUser.fullName || targetUser.displayName}` : "ข้อมูลนี้จะแสดงให้ผู้ปกครองติดต่อใน LINE Official Account"}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full flex items-center justify-center text-muted-foreground hover:bg-muted hover:text-foreground transition cursor-pointer"
          >
            <i className="fa-solid fa-xmark" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-foreground mb-1.5 flex items-center gap-1.5">
              <i className="fa-solid fa-user text-primary" />
              ชื่อ-นามสกุลครู / ตำแหน่ง
            </label>
            <input
              type="text"
              required
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="เช่น คุณครูสมชาย ใจดี"
              className="w-full px-3.5 py-2.5 rounded-xl bg-background border border-border focus:outline-none focus:ring-2 focus:ring-primary text-sm text-foreground"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-foreground mb-1.5 flex items-center gap-1.5">
              <i className="fa-solid fa-chalkboard-user text-primary" />
              ครูประจำชั้น / ครูที่ปรึกษา (ชั้น/ห้อง)
            </label>
            <input
              type="text"
              value={advisorRoom}
              onChange={(e) => setAdvisorRoom(e.target.value)}
              placeholder="เช่น ม.2/1 หรือ ม.1/3"
              className="w-full px-3.5 py-2.5 rounded-xl bg-background border border-border focus:outline-none focus:ring-2 focus:ring-primary text-sm text-foreground"
            />
            <p className="text-[11px] text-muted-foreground mt-1">
              ระบุห้องเรียนที่ท่านเป็นที่ปรึกษา เช่น ม.2/1 เพื่อแสดงในระบบ
            </p>
          </div>

          <div>
            <label className="block text-xs font-semibold text-foreground mb-1.5 flex items-center gap-1.5">
              <i className="fa-solid fa-phone text-emerald-600" />
              เบอร์โทรศัพท์ติดต่อ
            </label>
            <input
              type="tel"
              value={phoneNumber}
              onChange={(e) => setPhoneNumber(e.target.value)}
              placeholder="เช่น 081-234-5678"
              className="w-full px-3.5 py-2.5 rounded-xl bg-background border border-border focus:outline-none focus:ring-2 focus:ring-primary text-sm text-foreground font-mono"
            />
            <p className="text-[11px] text-muted-foreground mt-1">
              ผู้ปกครองสามารถกดปุ่มโทรออกจาก LINE ได้โดยตรง
            </p>
          </div>

          <div>
            <label className="block text-xs font-semibold text-foreground mb-1.5 flex items-center gap-1.5">
              <i className="fa-brands fa-line text-[#06C755] text-sm" />
              LINE ID ของคุณครู
            </label>
            <input
              type="text"
              value={lineId}
              onChange={(e) => setLineId(e.target.value)}
              placeholder="เช่น kru_somchai หรือ เบอร์โทร"
              className="w-full px-3.5 py-2.5 rounded-xl bg-background border border-border focus:outline-none focus:ring-2 focus:ring-primary text-sm text-foreground"
            />
            <p className="text-[11px] text-muted-foreground mt-1">
              ผู้ปกครองสามารถกดปุ่ม "เพิ่มเพื่อนใน LINE" เพื่อแชทสอบถามเรื่องบุตรหลานได้ทันที
            </p>
          </div>

          <div className="p-3.5 rounded-xl bg-muted/50 border border-border space-y-3">
            <div className="flex items-center gap-2 text-xs font-bold text-foreground">
              <i className="fa-brands fa-line text-emerald-600 text-sm" />
              <span>กลุ่ม LINE ห้องที่ปรึกษา (สำหรับประกาศประจำชั้น)</span>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-foreground mb-1">
                ชื่อกลุ่ม LINE ห้องที่ปรึกษา (ไม่บังคับ)
              </label>
              <input
                type="text"
                value={advisorLineGroupName}
                onChange={(e) => setAdvisorLineGroupName(e.target.value)}
                placeholder={`เช่น กลุ่มผู้ปกครองห้อง ${advisorRoom || "ม.2/1"}`}
                className="w-full px-3 py-2 rounded-lg bg-background border border-input text-xs text-foreground"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-foreground mb-1">
                LINE Bot Channel Access Token (เว้นว่างได้หากใช้บอทกลาง)
              </label>
              <input
                type="password"
                value={advisorLineChannelAccessToken}
                onChange={(e) => setAdvisorLineChannelAccessToken(e.target.value)}
                placeholder="วาง Channel Access Token ของบอทในกลุ่มห้องที่ปรึกษา"
                className="w-full px-3 py-2 rounded-lg bg-background border border-input text-xs font-mono text-foreground"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-foreground mb-1">
                LINE Group ID ของห้องที่ปรึกษา (พิมพ์ "รหัสกลุ่ม" ในกลุ่มไลน์)
              </label>
              <input
                type="text"
                value={advisorLineGroupId}
                onChange={(e) => setAdvisorLineGroupId(e.target.value)}
                placeholder="เช่น C1a2b3c4d5e6f7890..."
                className="w-full px-3 py-2 rounded-lg bg-background border border-input text-xs font-mono text-foreground"
              />
            </div>
          </div>

          <div className="flex items-center gap-2.5 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="w-1/2 py-2.5 rounded-xl border border-border text-foreground hover:bg-muted font-medium text-xs transition cursor-pointer"
            >
              ยกเลิก
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="w-1/2 py-2.5 rounded-xl bg-primary text-primary-foreground font-semibold text-xs hover:bg-primary/90 transition shadow-md shadow-primary/20 disabled:opacity-60 flex items-center justify-center gap-1.5 cursor-pointer"
            >
              {submitting ? (
                <>
                  <i className="fa-solid fa-circle-notch fa-spin text-xs" />
                  กำลังบันทึก...
                </>
              ) : (
                <>
                  <i className="fa-solid fa-floppy-disk text-xs" />
                  บันทึกข้อมูล
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body
  );
}
