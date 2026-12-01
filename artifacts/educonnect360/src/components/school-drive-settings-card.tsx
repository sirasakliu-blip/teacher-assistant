import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/hooks/use-toast";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";

export function SchoolDriveSettingsCard() {
  const { profile } = useAuth();
  const { toast } = useToast();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [connected, setConnected] = useState(false);
  const [clientEmail, setClientEmail] = useState<string | null>(null);
  const [rootFolderId, setRootFolderId] = useState("");
  const [serviceAccountJson, setServiceAccountJson] = useState("");
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);

  const schoolId = profile?.schoolId || "";

  useEffect(() => {
    if (!schoolId || profile?.role !== "admin") return;
    let cancelled = false;
    fetch(`/api/school/drive-settings?schoolId=${encodeURIComponent(schoolId)}`, {
      headers: {
        "x-user-role": profile.role,
        "x-school-id": schoolId,
      },
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!cancelled && data) {
          setConnected(Boolean(data.connected));
          setClientEmail(data.clientEmail || null);
          if (data.rootFolderId) setRootFolderId(data.rootFolderId);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [schoolId, profile?.role]);

  function handleFileChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      setServiceAccountJson(String(reader.result || ""));
      toast({
        title: "อ่านไฟล์ JSON เรียบร้อยแล้ว",
        description: `โหลดไฟล์ ${file.name} แล้ว กด "บันทึกการตั้งค่า" เพื่อยืนยัน`,
      });
    };
    reader.readAsText(file);
    if (fileInputRef.current) fileInputRef.current.value = "";
  }

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    if (!schoolId) {
      toast({ variant: "destructive", title: "ไม่พบรหัสสถานศึกษา (School ID)" });
      return;
    }
    if (!serviceAccountJson.trim() || !rootFolderId.trim()) {
      toast({
        variant: "destructive",
        title: "กรุณากรอกข้อมูลให้ครบถ้วน",
        description: "ต้องระบุทั้งไฟล์กุญแจ Service Account (JSON) และรหัสโฟลเดอร์หลัก (Root Folder ID)",
      });
      return;
    }

    setSaving(true);
    try {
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
          serviceAccountJson: serviceAccountJson.trim(),
          rootFolderId: rootFolderId.trim(),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || "ไม่สามารถบันทึกการตั้งค่า Google Drive ได้");
      }

      setConnected(true);
      setClientEmail(data.clientEmail || null);
      setServiceAccountJson("");
      toast({
        title: "บันทึกการตั้งค่า Google Drive สำเร็จ",
        description: data.clientEmail ? `เชื่อมต่อบัญชี: ${data.clientEmail}` : undefined,
      });
    } catch (err) {
      toast({
        variant: "destructive",
        title: "บันทึกการตั้งค่าไม่สำเร็จ",
        description: err instanceof Error ? err.message : "กรุณาตรวจสอบรูปแบบไฟล์ JSON และลองใหม่อีกครั้ง",
      });
    } finally {
      setSaving(false);
    }
  }

  async function handleTestConnection() {
    if (!schoolId) return;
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
          rootFolderId: rootFolderId.trim() || undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        throw new Error(data.error || "ไม่สามารถเข้าถึงโฟลเดอร์ Google Drive ได้");
      }
      toast({
        title: "ทดสอบการเชื่อมต่อสำเร็จ",
        description: `เข้าถึงโฟลเดอร์หลัก "${data.folderName}" ได้เรียบร้อยแล้ว`,
      });
    } catch (err) {
      toast({
        variant: "destructive",
        title: "ทดสอบการเชื่อมต่อไม่สำเร็จ",
        description:
          err instanceof Error
            ? err.message
            : "กรุณาตรวจสอบว่าได้แชร์โฟลเดอร์ให้ Service Account อีเมลนี้เป็นสิทธิ์ Editor แล้ว",
      });
    } finally {
      setTesting(false);
    }
  }

  return (
    <Card className="rounded-2xl border-border bg-card shadow-sm">
      <CardHeader className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <CardTitle className="text-base font-bold flex items-center gap-2">
            <i className="fa-brands fa-google-drive text-primary" />
            ตั้งค่าพื้นที่เก็บข้อมูล Google Drive
          </CardTitle>
          <CardDescription className="text-xs mt-1">
            เชื่อมต่อ Google Drive ของสถานศึกษาผ่าน Service Account เพื่อสร้างโฟลเดอร์รายวิชาและเก็บไฟล์ส่งงานของนักเรียนอัตโนมัติ
          </CardDescription>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {connected ? (
            <Badge
              variant="secondary"
              className="bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30"
            >
              เชื่อมต่อแล้ว{clientEmail ? ` · ${clientEmail}` : ""}
            </Badge>
          ) : (
            <Badge variant="outline">ยังไม่ได้เชื่อมต่อ</Badge>
          )}
        </div>
      </CardHeader>

      <CardContent>
        <form onSubmit={handleSave} className="space-y-4">
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <Label htmlFor="drive-sa-json" className="text-xs font-semibold">
                ไฟล์กุญแจ Service Account (JSON)
              </Label>
              <div>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".json,application/json"
                  onChange={handleFileChange}
                  className="hidden"
                />
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => fileInputRef.current?.click()}
                >
                  อัปโหลดไฟล์ .json
                </Button>
              </div>
            </div>
            <Textarea
              id="drive-sa-json"
              rows={4}
              value={serviceAccountJson}
              onChange={(e) => setServiceAccountJson(e.target.value)}
              placeholder={
                connected
                  ? "กุญแจถูกเข้ารหัสและบันทึกไว้อย่างปลอดภัยแล้ว หากต้องการเปลี่ยนกุญแจใหม่ให้วางหรืออัปโหลดไฟล์ JSON ที่นี่"
                  : 'วางเนื้อหาไฟล์ JSON ของ Service Account ที่มีฟิลด์ "client_email" และ "private_key"...'
              }
              className="font-mono text-xs"
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="drive-root-folder" className="text-xs font-semibold">
              รหัสโฟลเดอร์หลัก (Root Folder ID)
            </Label>
            <Input
              id="drive-root-folder"
              type="text"
              value={rootFolderId}
              onChange={(e) => setRootFolderId(e.target.value)}
              placeholder="เช่น 1AbCdEfGhIjKlMnOpQrStUvWxYz (คัดลอกจากท้าย URL ของโฟลเดอร์ Google Drive)"
              className="font-mono text-xs"
            />
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              disabled={testing || saving || !connected}
              onClick={handleTestConnection}
            >
              {testing ? "กำลังทดสอบการเชื่อมต่อ..." : "ทดสอบการเชื่อมต่อ"}
            </Button>
            <Button type="submit" disabled={saving || testing}>
              {saving ? "กำลังบันทึก..." : "บันทึกการตั้งค่า"}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
