export interface LineGroupNotifyPayload {
  channelAccessToken?: string;
  groupId: string;
  type: "announcement" | "assignment" | "test";
  title: string;
  content: string;
  className?: string;
  gradeLevel?: string;
  periodLabel?: string;
  teacherName?: string;
  priority?: "normal" | "urgent";
  dueDate?: string;
  maxScore?: number;
}

export async function sendLineGroupNotification(
  payload: LineGroupNotifyPayload,
): Promise<{ ok: boolean; error?: string }> {
  try {
    const res = await fetch("/api/line-group-notify", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.ok) {
      return {
        ok: false,
        error: data.error || `ส่งข้อความเข้ากลุ่ม LINE ไม่สำเร็จ (HTTP ${res.status})`,
      };
    }

    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : "ไม่สามารถเชื่อมต่อ API ส่งแจ้งเตือนกลุ่ม LINE ได้",
    };
  }
}
