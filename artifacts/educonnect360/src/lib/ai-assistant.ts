/**
 * ai-assistant.ts
 * โมดูลเชื่อมต่อ AI Agent ผู้ช่วยครูแยกตามฝ่ายบริหารงานของแต่ละโรงเรียน
 * ค่าเริ่มต้น 4 ฝ่ายมาตรฐาน:
 * 1. ฝ่ายบริหารงานวิชาการ
 * 2. ฝ่ายบริหารงานงบประมาณ
 * 3. ฝ่ายบริหารงานบุคคล
 * 4. ฝ่ายบริหารงานทั่วไป
 * โดยแอดมินของแต่ละโรงเรียนสามารถแก้ไขชื่อ คำอธิบาย ลิงก์แชต และเพิ่มฝ่ายใหม่ได้เอง
 */
import type { SchoolAiAgent } from "@/types";

export type AgentKey = "academic" | "budget" | "personnel" | "general" | "plan" | "pa" | "docs" | "read" | string;

export const AGENT_LINKS: Record<string, string> = {
  // 4 ฝ่ายมาตรฐาน
  academic: "https://langmind.in.th/public/agents/8cf30138-5ec2-4ea2-93ce-2d13b9f688df/chat",
  budget: "https://langmind.in.th/public/agents/0104e3b5-bf8b-4415-b1b0-4be7db3e249c/chat",
  personnel: "https://langmind.in.th/public/agents/24dbc471-50f6-4f16-903c-4b308caf5324/chat",
  general: "https://langmind.in.th/public/agents/6ad34cd6-4679-4cd2-8621-190f42b1eb27/chat",
  // Legacy aliases for backward compatibility
  plan: "https://langmind.in.th/public/agents/8cf30138-5ec2-4ea2-93ce-2d13b9f688df/chat",
  read: "https://langmind.in.th/public/agents/0104e3b5-bf8b-4415-b1b0-4be7db3e249c/chat",
  pa: "https://langmind.in.th/public/agents/24dbc471-50f6-4f16-903c-4b308caf5324/chat",
  docs: "https://langmind.in.th/public/agents/6ad34cd6-4679-4cd2-8621-190f42b1eb27/chat",
};

export const DEFAULT_SCHOOL_AI_AGENTS: SchoolAiAgent[] = [
  {
    id: "academic",
    name: "ฝ่ายบริหารงานวิชาการ",
    description: "หลักสูตรสถานศึกษา แผนการจัดการเรียนรู้ การวัดและประเมินผล สื่อการสอน และวิจัยในชั้นเรียน",
    url: AGENT_LINKS.academic,
    icon: "fa-solid fa-book-bookmark",
    color: "emerald",
    enabled: true,
  },
  {
    id: "budget",
    name: "ฝ่ายบริหารงานงบประมาณ",
    description: "แผนปฏิบัติการประจำปี การขอใช้งบประมาณ การเงิน บัญชี และระเบียบพัสดุจัดซื้อจัดจ้าง",
    url: AGENT_LINKS.budget,
    icon: "fa-solid fa-coins",
    color: "amber",
    enabled: true,
  },
  {
    id: "personnel",
    name: "ฝ่ายบริหารงานบุคคล",
    description: "การประเมินวิทยฐานะ (ว.PA) ข้อตกลงพัฒนางาน การเลื่อนเงินเดือน สิทธิสวัสดิการ และระเบียบการลา",
    url: AGENT_LINKS.personnel,
    icon: "fa-solid fa-user-tie",
    color: "blue",
    enabled: true,
  },
  {
    id: "general",
    name: "ฝ่ายบริหารงานทั่วไป",
    description: "งานธุรการ สารบรรณ ร่างหนังสือราชการ บันทึกข้อความ อาคารสถานที่ และงานกิจการนักเรียน",
    url: AGENT_LINKS.general,
    icon: "fa-solid fa-building-shield",
    color: "purple",
    enabled: true,
  },
];

export const AI_AGENT_COLOR_STYLES: Record<
  SchoolAiAgent["color"],
  { iconBox: string; badge: string }
> = {
  emerald: {
    iconBox: "text-emerald-700 bg-emerald-50 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800",
    badge: "bg-emerald-100 text-emerald-800",
  },
  amber: {
    iconBox: "text-amber-700 bg-amber-50 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800",
    badge: "bg-amber-100 text-amber-800",
  },
  blue: {
    iconBox: "text-blue-700 bg-blue-50 border-blue-200 dark:bg-blue-950/40 dark:text-blue-300 dark:border-blue-800",
    badge: "bg-blue-100 text-blue-800",
  },
  purple: {
    iconBox: "text-purple-700 bg-purple-50 border-purple-200 dark:bg-purple-950/40 dark:text-purple-300 dark:border-purple-800",
    badge: "bg-purple-100 text-purple-800",
  },
  rose: {
    iconBox: "text-rose-700 bg-rose-50 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800",
    badge: "bg-rose-100 text-rose-800",
  },
  teal: {
    iconBox: "text-teal-700 bg-teal-50 border-teal-200 dark:bg-teal-950/40 dark:text-teal-300 dark:border-teal-800",
    badge: "bg-teal-100 text-teal-800",
  },
  indigo: {
    iconBox: "text-indigo-700 bg-indigo-50 border-indigo-200 dark:bg-indigo-950/40 dark:text-indigo-300 dark:border-indigo-800",
    badge: "bg-indigo-100 text-indigo-800",
  },
};

/**
 * คัดลอกข้อความลงคลิปบอร์ด (Clipboard API พร้อม Fallback ด้วย textarea + execCommand)
 */
export async function copyToClipboard(text: string): Promise<boolean> {
  if (!text) return false;

  if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch (err) {
      console.warn("navigator.clipboard.writeText failed, using fallback:", err);
    }
  }

  if (typeof document !== "undefined") {
    try {
      const textarea = document.createElement("textarea");
      textarea.value = text;
      textarea.setAttribute("readonly", "");
      textarea.style.position = "fixed";
      textarea.style.top = "-9999px";
      textarea.style.left = "-9999px";
      textarea.style.opacity = "0";
      document.body.appendChild(textarea);
      textarea.focus();
      textarea.select();
      const successful = document.execCommand("copy");
      document.body.removeChild(textarea);
      return successful;
    } catch (fallbackErr) {
      console.error("execCommand fallback copy failed:", fallbackErr);
      return false;
    }
  }

  return false;
}

/**
 * Resolve agent key or direct URL against school's configured agents.
 */
export function resolveAgentUrl(
  keyOrUrl: AgentKey,
  customAgents?: SchoolAiAgent[],
): string {
  if (/^https?:\/\//i.test(keyOrUrl)) {
    return keyOrUrl;
  }

  const aliasMap: Record<string, string> = {
    plan: "academic",
    read: "budget",
    pa: "personnel",
    docs: "general",
  };
  const normalizedId = aliasMap[keyOrUrl] || keyOrUrl;

  if (customAgents && customAgents.length > 0) {
    const matched = customAgents.find((a) => a.id === keyOrUrl || a.id === normalizedId);
    if (matched?.url?.trim()) {
      return matched.url.trim();
    }
  }

  return AGENT_LINKS[normalizedId] || AGENT_LINKS[keyOrUrl] || AGENT_LINKS.academic;
}

/**
 * เปิดหน้าต่างแชต AI Agent (รองรับทั้งรหัสฝ่าย และ URL โดยตรงจากที่แอดมินโรงเรียนตั้งค่า)
 */
export async function openAgent(
  keyOrUrl: AgentKey,
  promptText?: string,
  customAgents?: SchoolAiAgent[],
): Promise<void> {
  const url = resolveAgentUrl(keyOrUrl, customAgents);

  if (promptText) {
    await copyToClipboard(promptText);
  }

  if (typeof window === "undefined") return;

  const isMobile =
    window.innerWidth < 768 ||
    /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(
      navigator.userAgent
    );

  if (isMobile) {
    window.open(url, "_blank", "noopener,noreferrer");
    return;
  }

  const width = 460;
  const availHeight = window.screen ? window.screen.availHeight : window.innerHeight;
  const height = Math.max(600, availHeight - 80);
  const availWidth = window.screen ? window.screen.availWidth : window.innerWidth;
  const left = Math.max(0, availWidth - width - 20);
  const top = 40;

  const windowFeatures = [
    `width=${width}`,
    `height=${height}`,
    `top=${top}`,
    `left=${left}`,
    "resizable=yes",
    "scrollbars=yes",
    "status=no",
    "toolbar=no",
    "menubar=no",
  ].join(",");

  const safeWindowName = `langmind_agent_${keyOrUrl.replace(/[^a-zA-Z0-9_]/g, "_").slice(0, 24)}`;

  try {
    const popup = window.open(url, safeWindowName, windowFeatures);
    if (!popup || popup.closed || typeof popup.closed === "undefined") {
      window.open(url, "_blank", "noopener,noreferrer");
    } else {
      popup.focus();
    }
  } catch (err) {
    console.warn("Popup blocked, fallback to new tab:", err);
    window.open(url, "_blank", "noopener,noreferrer");
  }
}
