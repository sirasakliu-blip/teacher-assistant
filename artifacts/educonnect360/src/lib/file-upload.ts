import { ref, uploadBytesResumable, getDownloadURL } from "firebase/storage";
import { storage } from "@/lib/firebase";
import type { AttachmentFile } from "@/types";

const MAX_STORAGE_FILE_BYTES = 15 * 1024 * 1024; // 15 MB for Firebase Storage
const MAX_INLINE_FILE_BYTES = 650 * 1024; // 650 KB safe fallback for Firestore document storage

export function formatFileSize(bytes?: number): string {
  if (!bytes || bytes <= 0) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function getAttachmentIcon(att: Pick<AttachmentFile, "kind" | "mimeType" | "name">): {
  icon: string;
  colorClass: string;
} {
  if (att.kind === "link") {
    return { icon: "fa-link", colorClass: "text-teal-600 dark:text-teal-400" };
  }
  const lower = (att.name || "").toLowerCase();
  const mime = (att.mimeType || "").toLowerCase();

  if (mime.includes("pdf") || lower.endsWith(".pdf")) {
    return { icon: "fa-file-pdf", colorClass: "text-rose-600 dark:text-rose-400" };
  }
  if (mime.includes("image") || /\.(png|jpe?g|gif|webp|bmp|heic)$/.test(lower)) {
    return { icon: "fa-file-image", colorClass: "text-purple-600 dark:text-purple-400" };
  }
  if (mime.includes("word") || /\.(docx?|rtf)$/.test(lower)) {
    return { icon: "fa-file-word", colorClass: "text-blue-600 dark:text-blue-400" };
  }
  if (mime.includes("excel") || mime.includes("spreadsheet") || /\.(xlsx?|csv)$/.test(lower)) {
    return { icon: "fa-file-excel", colorClass: "text-emerald-600 dark:text-emerald-400" };
  }
  if (mime.includes("presentation") || mime.includes("powerpoint") || /\.(pptx?)$/.test(lower)) {
    return { icon: "fa-file-powerpoint", colorClass: "text-amber-600 dark:text-amber-400" };
  }
  if (/\.(zip|rar|7z)$/.test(lower)) {
    return { icon: "fa-file-zipper", colorClass: "text-slate-600 dark:text-slate-400" };
  }
  return { icon: "fa-file-lines", colorClass: "text-primary" };
}

function fileToDataUrl(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error("ไม่สามารถอ่านไฟล์ได้"));
    reader.readAsDataURL(file);
  });
}

async function compressImageIfNeeded(file: File): Promise<Blob> {
  if (!file.type.startsWith("image/") || file.size <= 350 * 1024) {
    return file;
  }
  return new Promise((resolve) => {
    const img = new Image();
    const objectUrl = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      const maxDim = 1400;
      let { width, height } = img;
      if (width > maxDim || height > maxDim) {
        const ratio = Math.min(maxDim / width, maxDim / height);
        width = Math.round(width * ratio);
        height = Math.round(height * ratio);
      }
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        resolve(file);
        return;
      }
      ctx.drawImage(img, 0, 0, width, height);
      canvas.toBlob(
        (blob) => {
          resolve(blob || file);
        },
        "image/jpeg",
        0.82,
      );
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(file);
    };
    img.src = objectUrl;
  });
}

function uploadToFirebaseStorage(
  file: File,
  folderPath: string,
  onProgress?: (pct: number) => void,
): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!storage) {
      reject(new Error("Firebase Storage not configured"));
      return;
    }

    const safeName = file.name.replace(/[^a-zA-Z0-9ก-๙._-]/g, "_");
    const fullPath = `classroom/${folderPath}/${Date.now()}_${safeName}`;
    const storageRef = ref(storage, fullPath);
    const task = uploadBytesResumable(storageRef, file, {
      contentType: file.type || "application/octet-stream",
    });

    // Guard against stalled upload if Storage bucket/rules aren't enabled yet
    let settled = false;
    const stallTimer = setTimeout(() => {
      if (!settled) {
        settled = true;
        try {
          task.cancel();
        } catch {
          // ignore
        }
        reject(new Error("Firebase Storage upload timed out"));
      }
    }, 10000);

    task.on(
      "state_changed",
      (snap) => {
        if (snap.totalBytes > 0) {
          onProgress?.(Math.round((snap.bytesTransferred / snap.totalBytes) * 100));
        }
      },
      (err) => {
        if (!settled) {
          settled = true;
          clearTimeout(stallTimer);
          reject(err);
        }
      },
      async () => {
        if (!settled) {
          settled = true;
          clearTimeout(stallTimer);
          try {
            const url = await getDownloadURL(task.snapshot.ref);
            resolve(url);
          } catch (err) {
            reject(err);
          }
        }
      },
    );
  });
}

/**
 * Uploads a real file for Google Classroom-style assignments & submissions.
 * Tries Firebase Storage first (up to 15 MB); if Storage rules/billing aren't enabled,
 * seamlessly falls back to inline compressed storage for files <= 650 KB.
 */
export async function uploadClassroomFile(
  file: File,
  folderPath: string,
  onProgress?: (pct: number) => void,
): Promise<AttachmentFile> {
  if (file.size > MAX_STORAGE_FILE_BYTES) {
    throw new Error(`ไฟล์ "${file.name}" มีขนาดเกิน 15 MB กรุณาย่อไฟล์หรือแนบเป็นลิงก์ Google Drive แทน`);
  }

  try {
    const downloadUrl = await uploadToFirebaseStorage(file, folderPath, onProgress);
    onProgress?.(100);
    return {
      id: `att_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      name: file.name,
      url: downloadUrl,
      size: file.size,
      mimeType: file.type || "application/octet-stream",
      kind: "file",
    };
  } catch (storageErr) {
    console.warn("Firebase Storage unavailable, attempting inline fallback:", storageErr);
    const preparedBlob = await compressImageIfNeeded(file);
    if (preparedBlob.size > MAX_INLINE_FILE_BYTES) {
      throw new Error(
        `ไม่สามารถอัปโหลดไฟล์ขนาดใหญ่ (${formatFileSize(file.size)}) ได้เนื่องจากยังไม่ได้เปิดสิทธิ์ Firebase Storage — กรุณาใช้ไฟล์ขนาดไม่เกิน 650 KB หรือแนบเป็นลิงก์ Google Drive แทน`,
      );
    }
    const dataUrl = await fileToDataUrl(preparedBlob);
    onProgress?.(100);
    return {
      id: `att_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      name: file.name,
      url: dataUrl,
      size: preparedBlob.size,
      mimeType: preparedBlob.type || file.type || "application/octet-stream",
      kind: "file",
    };
  }
}

export function openOrDownloadAttachment(att: AttachmentFile) {
  if (!att.url) return;
  if (att.url.startsWith("data:")) {
    const link = document.createElement("a");
    link.href = att.url;
    link.download = att.name || "attachment";
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    return;
  }
  window.open(att.url, "_blank", "noopener,noreferrer");
}
