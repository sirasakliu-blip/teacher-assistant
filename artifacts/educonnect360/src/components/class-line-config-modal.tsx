import { useState, useEffect, type FormEvent } from "react";
import { createPortal } from "react-dom";
import { useToast } from "@/hooks/use-toast";
import { updateClassLineConfig } from "@/lib/firestore";
import { sendLineGroupNotification } from "@/lib/line-notify";
import type { Class } from "@/types";

interface ClassLineConfigModalProps {
  open: boolean;
  cls: Class;
  teacherName?: string;
  onClose: () => void;
  onSaved: (updated: {
    lineChannelAccessToken?: string;
    lineGroupId?: string;
    lineGroupName?: string;
    lineNotifyEnabled: boolean;
  }) => void;
}

export function ClassLineConfigModal({
  open,
  cls,
  teacherName,
  onClose,
  onSaved,
}: ClassLineConfigModalProps) {
  const { toast } = useToast();
  const [lineGroupName, setLineGroupName] = useState(cls.lineGroupName || "");
  const [lineChannelAccessToken, setLineChannelAccessToken] = useState(
    cls.lineChannelAccessToken || "",
  );
  const [lineGroupId, setLineGroupId] = useState(cls.lineGroupId || "");
  const [lineNotifyEnabled, setLineNotifyEnabled] = useState(cls.lineNotifyEnabled !== false);
  const [showToken, setShowToken] = useState(false);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);

  useEffect(() => {
    if (open) {
      setLineGroupName(cls.lineGroupName || "");
      setLineChannelAccessToken(cls.lineChannelAccessToken || "");
      setLineGroupId(cls.lineGroupId || "");
      setLineNotifyEnabled(cls.lineNotifyEnabled !== false);
      setShowToken(false);
    }
  }, [open, cls]);

  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKey);
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", handleKey);
      document.body.style.overflow = "";
    };
  }, [open, onClose]);

  if (!open) return null;

  async function handleTestPush() {
    if (!lineGroupId.trim()) {
      toast({
        variant: "destructive",
        title: "กรุณากรอก LINE Group ID ก่อนทดสอบ",
        description: "Group ID ของกลุ่มไลน์จะขึ้นต้นด้วยตัว C เช่น C1234abcd...",
      });
      return;
    }
    setTesting(true);
    try {
      const result = await sendLineGroupNotification({
        channelAccessToken: lineChannelAccessToken.trim() || undefined,
        groupId: lineGroupId.trim(),
        type: "test",
        title: `เชื่อมต่อกลุ่ม LINE สำเร็จ`,
        content: `กลุ่มนี้เชื่อมต่อกับรายวิชา "${cls.name}" (${cls.gradeLevel}) เรียบร้อยแล้ว ประกาศและการบ้านของวิชานี้จะถูกส่งเข้ากลุ่มนี้โดยอัตโนมัติ`,
        className: cls.name,
        gradeLevel: cls.gradeLevel,
        teacherName: teacherName || cls.teacherName || "คุณครูผู้สอน",
      });

      if (result.ok) {
        toast({
          title: "ส่งข้อความทดสอบเข้ากลุ่ม LINE สำเร็จ",
          description: "กรุณาตรวจสอบข้อความแจ้งเตือนในกลุ่ม LINE ของวิชานี้ได้เลยครับ",
        });
      } else {
        toast({
          variant: "destructive",
          title: "ส่งข้อความทดสอบไม่สำเร็จ",
          description: result.error,
        });
      }
    } finally {
      setTesting(false);
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        lineChannelAccessToken: lineChannelAccessToken.trim() || undefined,
        lineGroupId: lineGroupId.trim() || undefined,
        lineGroupName: lineGroupName.trim() || undefined,
        lineNotifyEnabled,
      };
      await updateClassLineConfig(cls.id, payload);
      toast({
        title: "บันทึกการตั้งค่ากลุ่ม LINE วิชานี้สำเร็จ",
        description: payload.lineGroupId
          ? `เชื่อมต่อกลุ่ม "${payload.lineGroupName || payload.lineGroupId}" เรียบร้อยแล้ว`
          : "ยกเลิกการเชื่อมต่อกลุ่ม LINE ของวิชานี้แล้ว",
      });
      onSaved(payload);
      onClose();
    } catch (err) {
      toast({
        variant: "destructive",
        title: "บันทึกการตั้งค่าไม่สำเร็จ",
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setSaving(false);
    }
  }

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="class-line-config-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg bg-card text-card-foreground border border-border rounded-xl p-6 shadow-xl space-y-5 max-h-[92vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between pb-3 border-b border-border">
          <div className="flex items-center gap-2.5">
            <span className="w-9 h-9 rounded-lg bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center text-lg">
              <i className="fa-brands fa-line" />
            </span>
            <div>
              <h2 id="class-line-config-title" className="text-base sm:text-lg font-bold text-foreground">
                ตั้งค่าบอทกลุ่ม LINE ประจำรายวิชา
              </h2>
              <p className="text-xs text-muted-foreground">
                {cls.name} ({cls.gradeLevel}) &middot; ครูตั้งค่าเองได้โดยไม่ต้องแจ้งแอดมิน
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
          {/* Enable Toggle */}
          <label className="flex items-center justify-between p-3 rounded-lg bg-muted/50 border border-border cursor-pointer">
            <div>
              <span className="font-semibold text-foreground block">
                เปิดการส่งแจ้งเตือนเข้ากลุ่ม LINE วิชานี้
              </span>
              <span className="text-[11px] text-muted-foreground">
                เมื่อครูสร้างประกาศหรือสั่งการบ้านในวิชานี้ ระบบจะส่งข้อความเข้ากลุ่ม LINE ที่ตั้งค่าไว้ทันที
              </span>
            </div>
            <input
              type="checkbox"
              checked={lineNotifyEnabled}
              onChange={(e) => setLineNotifyEnabled(e.target.checked)}
              className="w-4 h-4 accent-primary cursor-pointer shrink-0 ml-3"
            />
          </label>

          {/* Group Friendly Name */}
          <div className="space-y-1">
            <label htmlFor="class-line-group-name" className="font-semibold text-foreground">
              ชื่อกลุ่ม LINE (ช่วยจำ)
            </label>
            <input
              id="class-line-group-name"
              type="text"
              value={lineGroupName}
              onChange={(e) => setLineGroupName(e.target.value)}
              placeholder={`เช่น กลุ่ม LINE วิชา${cls.name} ห้อง ${cls.gradeLevel}`}
              className="w-full h-10 px-3.5 rounded-lg border border-input bg-background text-foreground text-xs placeholder:text-muted-foreground"
            />
          </div>

          {/* LINE Bot Channel Access Token */}
          <div className="space-y-1">
            <label htmlFor="class-line-token" className="font-semibold text-foreground flex items-center justify-between">
              <span>LINE Bot Channel Access Token (ของบอทในกลุ่มนี้)</span>
              <button
                type="button"
                onClick={() => setShowToken((prev) => !prev)}
                className="text-[11px] font-medium text-primary hover:underline cursor-pointer"
              >
                {showToken ? "ซ่อน Token" : "แสดง Token"}
              </button>
            </label>
            <input
              id="class-line-token"
              type={showToken ? "text" : "password"}
              value={lineChannelAccessToken}
              onChange={(e) => setLineChannelAccessToken(e.target.value)}
              placeholder="วาง Channel Access Token (Long-lived) จาก LINE Developers"
              className="w-full h-10 px-3.5 rounded-lg border border-input bg-background text-foreground text-xs font-mono placeholder:text-muted-foreground"
            />
            <p className="text-[11px] text-muted-foreground">
              หากใช้บอทตัวกลางของโรงเรียนอยู่แล้ว สามารถเว้นว่างช่อง Token เพื่อใช้ Token กลางของระบบได้
            </p>
          </div>

          {/* LINE Group ID */}
          <div className="space-y-1">
            <label htmlFor="class-line-group-id" className="font-semibold text-foreground">
              LINE Group ID (รหัสแชทกลุ่ม) <span className="text-destructive">*</span>
            </label>
            <input
              id="class-line-group-id"
              type="text"
              value={lineGroupId}
              onChange={(e) => setLineGroupId(e.target.value)}
              placeholder="เช่น C1a2b3c4d5e6f7890..."
              className="w-full h-10 px-3.5 rounded-lg border border-input bg-background text-foreground text-xs font-mono placeholder:text-muted-foreground"
            />
          </div>

          {/* Quick How-To Guide */}
          <div className="p-3 rounded-lg bg-muted/60 border border-border text-[11px] text-muted-foreground space-y-1.5">
            <p className="font-semibold text-foreground flex items-center gap-1.5">
              <i className="fa-solid fa-circle-info text-primary" />
              วิธีดู LINE Group ID ของกลุ่มเรียน (2 ขั้นตอน)
            </p>
            <ol className="list-decimal list-inside space-y-1 leading-relaxed">
              <li>เชิญบอท LINE ของวิชานี้เข้ากลุ่มแชทผู้ปกครอง/นักเรียน (เปิด Allow bot to join group chats ใน LINE OA)</li>
              <li>
                พิมพ์คำว่า <code className="px-1 py-0.5 rounded bg-background border border-border font-mono text-foreground">รหัสกลุ่ม</code> ในกลุ่มไลน์นั้น บอทจะตอบรหัสที่ขึ้นต้นด้วย <code className="font-mono">C...</code> ให้คัดลอกมาวางได้เลย
              </li>
            </ol>
          </div>

          {/* Action buttons */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-3 border-t border-border">
            <button
              type="button"
              onClick={handleTestPush}
              disabled={testing || saving || !lineGroupId.trim()}
              className="h-10 px-3.5 rounded-lg border border-primary/40 bg-primary/10 hover:bg-primary/15 text-primary font-semibold text-xs transition-colors duration-150 inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              {testing ? (
                <>
                  <i className="fa-solid fa-circle-notch fa-spin" /> กำลังทดสอบส่ง...
                </>
              ) : (
                <>
                  <i className="fa-brands fa-line" /> ทดสอบส่งข้อความเข้ากลุ่ม
                </>
              )}
            </button>

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={onClose}
                disabled={saving}
                className="h-10 px-4 rounded-lg border border-border bg-card text-foreground hover:bg-muted font-semibold text-xs transition-colors duration-150 cursor-pointer"
              >
                ยกเลิก
              </button>
              <button
                type="submit"
                disabled={saving}
                className="h-10 px-5 rounded-lg bg-primary hover:bg-primary/90 text-primary-foreground font-semibold text-xs transition-colors duration-150 cursor-pointer shadow-xs inline-flex items-center gap-2"
              >
                {saving ? (
                  <>
                    <i className="fa-solid fa-circle-notch fa-spin" /> กำลังบันทึก...
                  </>
                ) : (
                  <>
                    <i className="fa-solid fa-floppy-disk" /> บันทึกการตั้งค่า
                  </>
                )}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>,
    document.body,
  );
}
