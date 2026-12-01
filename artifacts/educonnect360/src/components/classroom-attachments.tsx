import { useRef, useState } from "react";
import { useToast } from "@/hooks/use-toast";
import {
  formatFileSize,
  getAttachmentIcon,
  openOrDownloadAttachment,
  uploadClassroomFile,
} from "@/lib/file-upload";
import type { AttachmentFile } from "@/types";

interface ClassroomAttachmentUploaderProps {
  attachments: AttachmentFile[];
  onChange: (next: AttachmentFile[]) => void;
  folderPath: string;
  label?: string;
  disabled?: boolean;
}

const BLOCKED_VIDEO_EXT_RE = /\.(mp4|mov|avi|mkv|webm|wmv|flv)$/i;
const ALLOWED_DOC_EXT_RE = /\.(pdf|doc|docx|xls|xlsx|ppt|pptx|jpg|jpeg|png|zip)$/i;
const ALLOWED_ACCEPT_ATTR = ".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.jpg,.jpeg,.png,.zip";
const MAX_UPLOAD_BYTES = 15 * 1024 * 1024;

export function ClassroomAttachmentUploader({
  attachments,
  onChange,
  folderPath,
  label = "แนบไฟล์งาน / เอกสารประกอบ (เหมือน Google Classroom)",
  disabled = false,
}: ClassroomAttachmentUploaderProps) {
  const { toast } = useToast();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [uploadingName, setUploadingName] = useState<string | null>(null);
  const [progress, setProgress] = useState<number>(0);
  const [isDragging, setIsDragging] = useState(false);
  const [showLinkInput, setShowLinkInput] = useState(false);
  const [linkUrl, setLinkUrl] = useState("");
  const [linkTitle, setLinkTitle] = useState("");

  async function processFiles(fileList: FileList | File[]) {
    const files = Array.from(fileList);
    if (files.length === 0) return;

    const current = [...attachments];
    for (const file of files) {
      if (file.type.toLowerCase().startsWith("video/") || BLOCKED_VIDEO_EXT_RE.test(file.name)) {
        toast({
          variant: "destructive",
          title: "ไม่อนุญาตให้อัปโหลดไฟล์วิดีโอโดยตรง",
          description:
            "ระบบไม่อนุญาตให้อัปโหลดไฟล์วิดีโอโดยตรง กรุณาใช้ปุ่ม 'แนบลิงก์' เพื่อส่งเป็นลิงก์วิดีโอ (URL) แทนครับ",
        });
        continue;
      }
      if (!ALLOWED_DOC_EXT_RE.test(file.name)) {
        toast({
          variant: "destructive",
          title: `ไฟล์ "${file.name}" ไม่รองรับ`,
          description:
            "รองรับเฉพาะไฟล์เอกสารและรูปภาพ (.pdf, .doc, .docx, .xls, .xlsx, .ppt, .pptx, .jpg, .jpeg, .png, .zip) เท่านั้น",
        });
        continue;
      }
      if (file.size > MAX_UPLOAD_BYTES) {
        toast({
          variant: "destructive",
          title: `ไฟล์ "${file.name}" มีขนาดใหญ่เกิน 15 MB`,
          description: "กรุณาลดขนาดไฟล์ให้ไม่เกิน 15 MB หรือส่งเป็นลิงก์ URL แทนครับ",
        });
        continue;
      }
      setUploadingName(file.name);
      setProgress(5);
      try {
        const uploaded = await uploadClassroomFile(file, folderPath, (pct) => setProgress(pct));
        current.push(uploaded);
        onChange([...current]);
      } catch (err) {
        toast({
          variant: "destructive",
          title: `อัปโหลดไฟล์ "${file.name}" ไม่สำเร็จ`,
          description: err instanceof Error ? err.message : undefined,
        });
      }
    }
    setUploadingName(null);
    setProgress(0);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  }

  function handleAddLink() {
    const raw = linkUrl.trim();
    if (!raw) {
      toast({ variant: "destructive", title: "กรุณาวางลิงก์ URL" });
      return;
    }
    const normalizedUrl = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
    try {
      const parsed = new URL(normalizedUrl);
      const displayName = linkTitle.trim() || parsed.hostname.replace(/^www\./, "") + parsed.pathname.slice(0, 24);
      const nextItem: AttachmentFile = {
        id: `lnk_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        name: displayName,
        url: normalizedUrl,
        kind: "link",
      };
      onChange([...attachments, nextItem]);
      setLinkUrl("");
      setLinkTitle("");
      setShowLinkInput(false);
    } catch {
      toast({ variant: "destructive", title: "รูปแบบลิงก์ไม่ถูกต้อง", description: "กรุณาตรวจสอบ URL เช่น https://drive.google.com/..." });
    }
  }

  function handleRemove(id: string) {
    onChange(attachments.filter((a) => a.id !== id));
  }

  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <label className="text-xs font-semibold text-foreground flex items-center gap-1.5">
          <i className="fa-solid fa-paperclip text-primary" />
          <span>{label}</span>
        </label>
        <span className="text-[11px] text-muted-foreground">
          PDF, Word, Excel, PowerPoint, รูปภาพ, ZIP (สูงสุด 15 MB)
        </span>
      </div>

      {/* Dropzone & Action Buttons */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          if (!disabled) setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setIsDragging(false);
          if (!disabled && e.dataTransfer.files?.length) {
            processFiles(e.dataTransfer.files);
          }
        }}
        className={`rounded-xl border-2 border-dashed p-4 transition-colors duration-150 ${
          isDragging
            ? "border-primary bg-primary/10"
            : "border-border bg-muted/40 hover:border-primary/40"
        }`}
      >
        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept={ALLOWED_ACCEPT_ATTR}
          disabled={disabled || Boolean(uploadingName)}
          onChange={(e) => {
            if (e.target.files?.length) {
              processFiles(e.target.files);
            }
          }}
          className="hidden"
        />

        {uploadingName ? (
          <div className="space-y-2 py-1">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-foreground truncate flex items-center gap-2">
                <i className="fa-solid fa-circle-notch fa-spin text-primary" />
                กำลังอัปโหลด: {uploadingName}
              </span>
              <span className="font-mono text-primary font-semibold">{progress}%</span>
            </div>
            <div className="w-full h-2 rounded-full bg-muted overflow-hidden">
              <div
                className="h-full bg-primary transition-all duration-150"
                style={{ width: `${Math.max(8, progress)}%` }}
              />
            </div>
          </div>
        ) : (
          <div className="flex flex-col sm:flex-row items-center justify-between gap-3">
            <div className="text-center sm:text-left">
              <p className="text-xs font-semibold text-foreground">
                ลากไฟล์มาวางที่นี่ หรือเลือกไฟล์จากเครื่อง
              </p>
              <p className="text-[11px] text-muted-foreground">
                สามารถแนบหลายไฟล์พร้อมกัน หรือแนบลิงก์ Google Drive / YouTube ได้
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={disabled}
                onClick={() => fileInputRef.current?.click()}
                className="h-9 px-3.5 rounded-lg bg-primary hover:bg-primary/90 text-primary-foreground text-xs font-semibold transition-colors duration-150 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <i className="fa-solid fa-cloud-arrow-up" />
                <span>อัปโหลดไฟล์</span>
              </button>
              <button
                type="button"
                disabled={disabled}
                onClick={() => setShowLinkInput((prev) => !prev)}
                className="h-9 px-3 rounded-lg border border-border bg-card hover:bg-muted text-foreground text-xs font-semibold transition-colors duration-150 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <i className="fa-solid fa-link text-primary" />
                <span>แนบลิงก์</span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Inline Link Adder */}
      {showLinkInput && (
        <div className="p-3 rounded-xl bg-card border border-border space-y-2">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <input
              type="url"
              value={linkUrl}
              onChange={(e) => setLinkUrl(e.target.value)}
              placeholder="วาง URL เช่น https://drive.google.com/..."
              className="h-9 px-3 rounded-lg border border-input bg-background text-xs text-foreground"
            />
            <input
              type="text"
              value={linkTitle}
              onChange={(e) => setLinkTitle(e.target.value)}
              placeholder="ชื่อลิงก์ (ไม่บังคับ เช่น ใบงานบทที่ 5)"
              className="h-9 px-3 rounded-lg border border-input bg-background text-xs text-foreground"
            />
          </div>
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowLinkInput(false)}
              className="h-8 px-3 rounded-lg text-xs text-muted-foreground hover:bg-muted cursor-pointer"
            >
              ยกเลิก
            </button>
            <button
              type="button"
              onClick={handleAddLink}
              className="h-8 px-3.5 rounded-lg bg-primary text-primary-foreground text-xs font-semibold hover:bg-primary/90 cursor-pointer"
            >
              เพิ่มลิงก์นี้
            </button>
          </div>
        </div>
      )}

      {/* Attached Files List */}
      {attachments.length > 0 && (
        <ul className="space-y-1.5">
          {attachments.map((att) => {
            const { icon, colorClass } = getAttachmentIcon(att);
            return (
              <li
                key={att.id}
                className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-card border border-border text-xs"
              >
                <button
                  type="button"
                  onClick={() => openOrDownloadAttachment(att)}
                  className="flex items-center gap-2 min-w-0 text-left hover:text-primary transition-colors cursor-pointer"
                  title="คลิกเพื่อเปิดหรือดาวน์โหลดไฟล์"
                >
                  <i className={`fa-solid ${icon} text-sm shrink-0 ${colorClass}`} />
                  <span className="font-medium text-foreground truncate">{att.name}</span>
                  {att.size ? (
                    <span className="text-[11px] text-muted-foreground font-mono shrink-0">
                      ({formatFileSize(att.size)})
                    </span>
                  ) : null}
                </button>
                <button
                  type="button"
                  onClick={() => handleRemove(att.id)}
                  className="w-7 h-7 rounded-md text-muted-foreground hover:text-destructive hover:bg-destructive/10 inline-flex items-center justify-center shrink-0 cursor-pointer"
                  aria-label={`ลบไฟล์ ${att.name}`}
                >
                  <i className="fa-solid fa-xmark text-xs" />
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

export function ClassroomAttachmentList({
  attachments,
  compact = false,
}: {
  attachments?: AttachmentFile[];
  compact?: boolean;
}) {
  if (!attachments || attachments.length === 0) return null;

  return (
    <div className={`flex flex-wrap gap-1.5 ${compact ? "" : "mt-2"}`}>
      {attachments.map((att) => {
        const { icon, colorClass } = getAttachmentIcon(att);
        return (
          <button
            key={att.id}
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              openOrDownloadAttachment(att);
            }}
            className={`inline-flex items-center gap-1.5 rounded-lg border border-border bg-background hover:border-primary/50 hover:bg-primary/5 text-foreground transition-colors duration-150 cursor-pointer max-w-full ${
              compact ? "px-2 py-1 text-[11px]" : "px-2.5 py-1.5 text-xs"
            }`}
            title={`เปิด/ดาวน์โหลด: ${att.name}`}
          >
            <i className={`fa-solid ${icon} shrink-0 ${colorClass}`} />
            <span className="font-medium truncate max-w-[180px]">{att.name}</span>
            {att.size ? (
              <span className="text-[10px] text-muted-foreground font-mono shrink-0">
                {formatFileSize(att.size)}
              </span>
            ) : null}
            <i className="fa-solid fa-arrow-up-right-from-square text-[9px] text-muted-foreground shrink-0" />
          </button>
        );
      })}
    </div>
  );
}
