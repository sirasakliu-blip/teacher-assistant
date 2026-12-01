// @ts-nocheck
"use strict";

const DEFAULT_LINE_TOKEN = process.env.LINE_CHANNEL_ACCESS_TOKEN || "";

function buildFlexMessage(payload) {
  const {
    type = "announcement",
    title = "",
    content = "",
    className = "",
    gradeLevel = "",
    periodLabel = "",
    teacherName = "คุณครูผู้สอน",
    priority = "normal",
    dueDate = "",
    maxScore,
  } = payload;

  const isUrgent = priority === "urgent";
  const isAssignment = type === "assignment";
  const isTest = type === "test";

  const headerBg = isTest
    ? "#0f766e"
    : isAssignment
    ? "#1d4ed8"
    : isUrgent
    ? "#be123c"
    : "#1c6b48";

  const badgeText = isTest
    ? "ทดสอบการเชื่อมต่อกลุ่ม LINE"
    : isAssignment
    ? "แจ้งเตือนการบ้าน / งานใหม่"
    : isUrgent
    ? "ประกาศด่วนจากครูผู้สอน"
    : "ประกาศข่าวสารประจำวิชา";

  const subtitleParts = [
    className ? `วิชา ${className}` : "",
    gradeLevel ? `ห้อง ${gradeLevel}` : "",
  ].filter(Boolean);
  const subtitle = subtitleParts.join(" · ") || "EduConnect360";

  const bodyContents = [];

  if (periodLabel) {
    bodyContents.push({
      type: "box",
      layout: "horizontal",
      backgroundColor: "#fef3c7",
      cornerRadius: "8px",
      paddingAll: "8px",
      margin: "none",
      contents: [
        {
          type: "text",
          text: `คาบเรียน: ${periodLabel}`,
          size: "xs",
          weight: "bold",
          color: "#92400e",
          wrap: true,
        },
      ],
    });
  }

  if (title) {
    bodyContents.push({
      type: "text",
      text: String(title).slice(0, 300),
      weight: "bold",
      size: "md",
      color: "#0f172a",
      wrap: true,
      margin: bodyContents.length > 0 ? "md" : "none",
    });
  }

  if (content) {
    bodyContents.push({
      type: "text",
      text: String(content).slice(0, 1200),
      size: "sm",
      color: "#334155",
      wrap: true,
      margin: "sm",
    });
  }

  if (isAssignment && (dueDate || maxScore !== undefined)) {
    const metaLines = [];
    if (dueDate) metaLines.push(`กำหนดส่ง: ${dueDate}`);
    if (maxScore !== undefined && maxScore !== null && maxScore !== "") {
      metaLines.push(`คะแนนเต็ม: ${maxScore} คะแนน`);
    }
    bodyContents.push({
      type: "box",
      layout: "vertical",
      backgroundColor: "#eff6ff",
      cornerRadius: "8px",
      paddingAll: "10px",
      margin: "md",
      contents: [
        {
          type: "text",
          text: metaLines.join(" · "),
          size: "xs",
          weight: "bold",
          color: "#1e40af",
          wrap: true,
        },
      ],
    });
  }

  bodyContents.push(
    {
      type: "separator",
      margin: "lg",
      color: "#e2e8f0",
    },
    {
      type: "text",
      text: `โดย: ${teacherName}`,
      size: "xs",
      color: "#64748b",
      margin: "md",
      align: "end",
      wrap: true,
    },
  );

  const altText = `[${subtitle}] ${title || badgeText}`.slice(0, 380);

  return {
    type: "flex",
    altText,
    contents: {
      type: "bubble",
      header: {
        type: "box",
        layout: "vertical",
        backgroundColor: headerBg,
        paddingAll: "16px",
        contents: [
          {
            type: "text",
            text: badgeText,
            color: "#ffffff",
            weight: "bold",
            size: "md",
            wrap: true,
          },
          {
            type: "text",
            text: subtitle,
            color: "#e2e8f0",
            size: "xs",
            margin: "xs",
            wrap: true,
          },
        ],
      },
      body: {
        type: "box",
        layout: "vertical",
        paddingAll: "16px",
        contents: bodyContents,
      },
    },
  };
}

module.exports = async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");

  if (req.method === "OPTIONS") {
    return res.status(200).end();
  }

  if (req.method !== "POST") {
    return res.status(405).json({ ok: false, error: "Method not allowed" });
  }

  try {
    let body = {};
    if (typeof req.body === "string") {
      try {
        body = JSON.parse(req.body || "{}");
      } catch {
        return res.status(400).json({ ok: false, error: "รูปแบบข้อมูล JSON ไม่ถูกต้อง" });
      }
    } else {
      body = req.body || {};
    }
    const token = String(body.channelAccessToken || DEFAULT_LINE_TOKEN || "").trim();
    const groupId = String(body.groupId || "").trim();

    if (!token) {
      return res.status(400).json({
        ok: false,
        error: "กรุณาระบุ LINE Bot Channel Access Token ของวิชานี้ก่อนส่งแจ้งเตือน",
      });
    }

    if (!groupId) {
      return res.status(400).json({
        ok: false,
        error: "กรุณาระบุ LINE Group ID (ขึ้นต้นด้วย C...) ของกลุ่มไลน์วิชานี้",
      });
    }

    const flexMessage = buildFlexMessage(body);

    const lineRes = await fetch("https://api.line.me/v2/bot/message/push", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        to: groupId,
        messages: [flexMessage],
      }),
      signal: AbortSignal.timeout(15000),
    });

    if (!lineRes.ok) {
      const errText = await lineRes.text();
      let friendly = `ส่งเข้า LINE ไม่สำเร็จ (HTTP ${lineRes.status})`;
      if (lineRes.status === 401) {
        friendly = "LINE Channel Access Token ไม่ถูกต้องหรือหมดอายุ กรุณาตรวจสอบ Token ใหม่";
      } else if (lineRes.status === 400 || lineRes.status === 404) {
        friendly = "ไม่พบกลุ่ม LINE นี้ หรือยังไม่ได้เชิญบอทเข้ากลุ่ม (ตรวจสอบ Group ID ให้ขึ้นต้นด้วย C...)";
      } else if (lineRes.status === 429) {
        friendly = "เกินโควต้าส่งข้อความรายเดือนของบอท LINE นี้แล้ว";
      }
      console.error("LINE push failed:", lineRes.status, errText);
      return res.status(lineRes.status).json({
        ok: false,
        error: friendly,
        details: errText,
      });
    }

    return res.status(200).json({ ok: true });
  } catch (err) {
    console.error("line-group-notify error:", err);
    return res.status(500).json({
      ok: false,
      error: err instanceof Error ? err.message : "เกิดข้อผิดพลาดในการส่งข้อความเข้ากลุ่ม LINE",
    });
  }
};
