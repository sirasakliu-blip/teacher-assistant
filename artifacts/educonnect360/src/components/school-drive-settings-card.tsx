import { useEffect, useState, type FormEvent } from "react";
import { doc, getDoc, serverTimestamp, setDoc } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/hooks/use-toast";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";

function extractDriveFolderId(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  const folderMatch = trimmed.match(/\/folders\/([a-zA-Z0-9_-]+)/);
  if (folderMatch?.[1]) return folderMatch[1];
  const queryMatch = trimmed.match(/[?&]id=([a-zA-Z0-9_-]+)/);
  if (queryMatch?.[1]) return queryMatch[1];
  if (/^[a-zA-Z0-9_-]{10,}$/.test(trimmed)) return trimmed;
  return null;
}

export function SchoolDriveSettingsCard() {
  const { profile } = useAuth();
  const { toast } = useToast();

  const [connected, setConnected] = useState(false);
  const [driveFolderUrl, setDriveFolderUrl] = useState("");
  const [rootFolderId, setRootFolderId] = useState("");
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);

  const schoolId = profile?.schoolId || "";

  useEffect(() => {
    if (!schoolId || (profile?.role !== "admin" && profile?.role !== "dev")) return;
    let cancelled = false;

    async function loadSettings() {
      // Load from Firestore first (works on static Vercel hosting)
      if (db) {
        try {
          const snap = await getDoc(doc(db, "schools", schoolId));
          if (!cancelled && snap.exists()) {
            const data = snap.data();
            const savedId = String(data.driveRootFolderId || "").trim();
            const savedUrl =
              String(data.driveFolderUrl || "").trim() ||
              (savedId ? `https://drive.google.com/drive/folders/${savedId}` : "");
            if (savedId) {
              setRootFolderId(savedId);
              setDriveFolderUrl(savedUrl);
              setConnected(true);
            }
          }
        } catch {
          // ignore
        }
      }

      // Also check API server when available
      try {
        const res = await fetch(`/api/school/drive-settings?schoolId=${encodeURIComponent(schoolId)}`, {
          headers: {
            "x-user-role": profile?.role || "",
            "x-school-id": schoolId,
          },
        });
        if (res.ok) {
          const data = await res.json();
          if (!cancelled && data?.rootFolderId) {
            setConnected(Boolean(data.connected));
            setRootFolderId(data.rootFolderId);
            if (data.driveFolderUrl) setDriveFolderUrl(data.driveFolderUrl);
          }
        }
      } catch {
        // ignore if static deployment
      }
    }

    loadSettings();
    return () => {
      cancelled = true;
    };
  }, [schoolId, profile?.role]);

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    if (!schoolId) {
      toast({ variant: "destructive", title: "ไม่พบรหัสสถานศึกษา (School ID)" });
      return;
    }

    const extractedId = extractDriveFolderId(driveFolderUrl);
    if (!extractedId) {
      toast({
        variant: "destructive",
        title: "ลิงก์โฟลเดอร์ Google Drive ไม่ถูกต้อง",
        description: "กรุณาวางลิงก์โฟลเดอร์ Google Drive เช่น https://drive.google.com/drive/folders/...",
      });
      return;
    }

    const normalizedUrl = driveFolderUrl.trim().startsWith("http")
      ? driveFolderUrl.trim()
      : `https://drive.google.com/drive/folders/${extractedId}`;

    setSaving(true);
    try {
      if (db) {
        await setDoc(
          doc(db, "schools", schoolId),
          {
            driveFolderUrl: normalizedUrl,
            driveRootFolderId: extractedId,
            updatedAt: serverTimestamp(),
          },
          { merge: true },
        );
      }

      const res = await fetch("/api/school/drive-settings", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-user-role": profile?.role || "",
          "x-school-id": schoolId,
        },
        body: JSON.stringify({
          schoolId,
          schoolName: profile?.schoolName || "",
          driveFolderUrl: normalizedUrl,
          rootFolderId: extractedId,
        }),
      }).catch(() => null);

      if (res && !res.ok && res.status !== 404 && res.status !== 405) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || "ไม่สามารถบันทึกการตั้งค่า Google Drive ได้");
      }

      setConnected(true);
      setRootFolderId(extractedId);
      setDriveFolderUrl(normalizedUrl);
      toast({
        title: "บันทึกการตั้งค่า Google Drive สำเร็จ",
        description: `เชื่อมต่อโฟลเดอร์หลัก (${extractedId}) เรียบร้อยแล้ว`,
      });
    } catch (err) {
      toast({
        variant: "destructive",
        title: "บันทึกการตั้งค่าไม่สำเร็จ",
        description: err instanceof Error ? err.message : "กรุณาตรวจสอบลิงก์โฟลเดอร์แล้วลองใหม่อีกครั้ง",
      });
    } finally {
      setSaving(false);
    }
  }

  async function handleTestConnection() {
    if (!schoolId) {
      toast({ variant: "destructive", title: "ไม่พบรหัสสถานศึกษา (School ID)" });
      return;
    }
    const targetInput = driveFolderUrl.trim() || rootFolderId.trim();
    if (!extractDriveFolderId(targetInput)) {
      toast({
        variant: "destructive",
        title: "กรุณาวางลิงก์โฟลเดอร์ Google Drive ก่อนทดสอบ",
      });
      return;
    }

    setTesting(true);
    try {
      const res = await fetch("/api/school/drive-test", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-user-role": profile?.role || "",
          "x-school-id": schoolId,
        },
        body: JSON.stringify({
          schoolId,
          driveFolderUrl: targetInput,
        }),
      });
      if (res.status === 404 || res.status === 405) {
        throw new Error(
          "ไม่พบเซิร์ฟเวอร์ API สำหรับทดสอบ Google Drive กรุณาตรวจสอบว่าเปิดใช้งาน Backend API แล้ว",
        );
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        throw new Error(data.error || "ไม่สามารถเข้าถึงโฟลเดอร์ Google Drive ได้");
      }
      toast({
        title: "ทดสอบการเชื่อมต่อสำเร็จ",
        description: `เข้าถึงโฟลเดอร์ "${data.folderName}" ด้วยสิทธิ์ผู้แก้ไข (Editor) ได้เรียบร้อยแล้ว`,
      });
    } catch (err) {
      toast({
        variant: "destructive",
        title: "ทดสอบการเชื่อมต่อไม่สำเร็จ",
        description:
          err instanceof Error
            ? err.message
            : "กรุณาตรวจสอบว่าได้ตั้งค่าแชร์โฟลเดอร์เป็น 'ทุกคนที่มีลิงก์ -> ผู้แก้ไข (Editor)' แล้ว",
      });
    } finally {
      setTesting(false);
    }
  }

  const previewFolderId = extractDriveFolderId(driveFolderUrl) || rootFolderId;

  return (
    <Card className="rounded-2xl border-border bg-card shadow-sm">
      <CardHeader className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <CardTitle className="text-base font-bold flex items-center gap-2">
            <i className="fa-brands fa-google-drive text-primary" />
            ตั้งค่าพื้นที่เก็บข้อมูล Google Drive
          </CardTitle>
          <CardDescription className="text-xs mt-1">
            เชื่อมต่อ Google Drive ของสถานศึกษาผ่านลิงก์โฟลเดอร์ เพื่อสร้างโฟลเดอร์รายวิชาและเก็บไฟล์ส่งงานของนักเรียนอัตโนมัติ
          </CardDescription>
        </div>

        {connected ? (
          <Badge
            variant="secondary"
            className="bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30 gap-1.5 w-fit"
          >
            <span className="w-2 h-2 rounded-full bg-emerald-500" />
            เชื่อมต่อแล้ว
          </Badge>
        ) : (
          <Badge variant="outline" className="w-fit text-muted-foreground">
            ยังไม่ได้เชื่อมต่อ
          </Badge>
        )}
      </CardHeader>

      <CardContent>
        <div className="mb-5 rounded-xl border border-primary/25 bg-primary/5 p-4 text-xs text-foreground space-y-1.5">
          <p className="font-bold text-primary flex items-center gap-1.5">
            <i className="fa-solid fa-circle-info" />
            ขั้นตอนการตั้งค่าโฟลเดอร์ Google Drive ของโรงเรียน
          </p>
          <ol className="text-muted-foreground leading-relaxed space-y-1 list-none pl-0">
            <li>1. สร้างโฟลเดอร์หลักใน Google Drive ของโรงเรียน</li>
            <li>2. คลิกขวาที่โฟลเดอร์ &gt; แชร์ (Share) &gt; ตั้งค่าเป็น &lsquo;ทุกคนที่มีลิงก์ (Anyone with the link)&rsquo; และเปลี่ยนสิทธิ์เป็น &lsquo;ผู้แก้ไข (Editor)&rsquo;</li>
            <li>3. คัดลอกลิงก์โฟลเดอร์มาวางในช่องด้านล่าง แล้วกด &lsquo;ทดสอบการเชื่อมต่อ&rsquo; และ &lsquo;บันทึกการตั้งค่า&rsquo;</li>
          </ol>
        </div>

        <form onSubmit={handleSave} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="drive-folder-url" className="text-xs font-semibold">
              ลิงก์โฟลเดอร์หลัก Google Drive ของโรงเรียน
            </Label>
            <Input
              id="drive-folder-url"
              type="text"
              value={driveFolderUrl}
              onChange={(e) => setDriveFolderUrl(e.target.value)}
              placeholder="เช่น https://drive.google.com/drive/folders/1AbCdEfGhIjKlMnOpQrStUvWxYz?usp=sharing"
              className="font-mono text-xs"
            />
            {previewFolderId && (
              <p className="text-[11px] text-muted-foreground font-mono">
                รหัสโฟลเดอร์ที่ดึงได้: {previewFolderId}
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              disabled={testing || (!driveFolderUrl.trim() && !rootFolderId)}
              onClick={handleTestConnection}
            >
              {testing ? (
                <>
                  <i className="fa-solid fa-circle-notch fa-spin mr-1.5" /> กำลังทดสอบ...
                </>
              ) : (
                <>
                  <i className="fa-solid fa-plug-circle-check mr-1.5" /> ทดสอบการเชื่อมต่อ
                </>
              )}
            </Button>

            <Button type="submit" disabled={saving || !driveFolderUrl.trim()}>
              {saving ? (
                <>
                  <i className="fa-solid fa-circle-notch fa-spin mr-1.5" /> กำลังบันทึก...
                </>
              ) : (
                <>
                  <i className="fa-solid fa-floppy-disk mr-1.5" /> บันทึกการตั้งค่า
                </>
              )}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
