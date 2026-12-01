import { useEffect, useState } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/hooks/use-toast";
import { getSchoolAiAgents, saveSchoolAiAgents } from "@/lib/firestore";
import {
  AI_AGENT_COLOR_STYLES,
  DEFAULT_SCHOOL_AI_AGENTS,
  openAgent,
} from "@/lib/ai-assistant";
import type { SchoolAiAgent } from "@/types";

const ICON_OPTIONS: Array<{ value: string; label: string }> = [
  { value: "fa-solid fa-book-bookmark", label: "วิชาการ / หลักสูตร" },
  { value: "fa-solid fa-coins", label: "งบประมาณ / การเงิน" },
  { value: "fa-solid fa-user-tie", label: "งานบุคคล / ว.PA" },
  { value: "fa-solid fa-building-shield", label: "บริหารทั่วไป / ธุรการ" },
  { value: "fa-solid fa-users-gear", label: "กิจการนักเรียน" },
  { value: "fa-solid fa-hand-holding-heart", label: "แนะแนว / ดูแลนักเรียน" },
  { value: "fa-solid fa-laptop-code", label: "เทคโนโลยีสารสนเทศ (ICT)" },
  { value: "fa-solid fa-award", label: "ประกันคุณภาพการศึกษา" },
  { value: "fa-solid fa-file-signature", label: "สารบรรณ / เอกสารราชการ" },
  { value: "fa-solid fa-comments", label: "ผู้ช่วยปรึกษางานทั่วไป" },
];

const COLOR_OPTIONS: Array<{ value: SchoolAiAgent["color"]; label: string }> = [
  { value: "emerald", label: "เขียว (Emerald)" },
  { value: "amber", label: "เหลืองอำพัน (Amber)" },
  { value: "blue", label: "น้ำเงิน (Blue)" },
  { value: "purple", label: "ม่วง (Purple)" },
  { value: "teal", label: "เขียวน้ำทะเล (Teal)" },
  { value: "rose", label: "ชมพูเข้ม (Rose)" },
  { value: "indigo", label: "คราม (Indigo)" },
];

const QUICK_DEPT_PRESETS: Array<{
  name: string;
  description: string;
  icon: string;
  color: SchoolAiAgent["color"];
}> = [
  {
    name: "ฝ่ายกิจการนักเรียน",
    description: "ระเบียบวินัย ระบบดูแลช่วยเหลือนักเรียน กิจกรรมพัฒนาผู้เรียน และสภานักเรียน",
    icon: "fa-solid fa-users-gear",
    color: "teal",
  },
  {
    name: "งานแนะแนวและทุนการศึกษา",
    description: "แนะแนวศึกษาต่อ TCAS ทุนการศึกษา และการให้คำปรึกษานักเรียนรายบุคคล",
    icon: "fa-solid fa-hand-holding-heart",
    color: "rose",
  },
  {
    name: "ฝ่ายประกันคุณภาพการศึกษา (SAR)",
    description: "มาตรฐานการศึกษา การจัดทำรายงานประเมินตนเอง (SAR) และการประเมินภายนอก สมศ.",
    icon: "fa-solid fa-award",
    color: "indigo",
  },
  {
    name: "ศูนย์เทคโนโลยีสารสนเทศ (ICT)",
    description: "ระบบสารสนเทศสถานศึกษา สื่อดิจิทัล และเทคโนโลยีเพื่อการจัดการเรียนรู้",
    icon: "fa-solid fa-laptop-code",
    color: "blue",
  },
];

interface SchoolAiAgentsManagerProps {
  onSaved?: (agents: SchoolAiAgent[]) => void;
}

export function SchoolAiAgentsManager({ onSaved }: SchoolAiAgentsManagerProps) {
  const { profile } = useAuth();
  const { toast } = useToast();

  const [agents, setAgents] = useState<SchoolAiAgent[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [showAddForm, setShowAddForm] = useState(false);
  const [formName, setFormName] = useState("");
  const [formDesc, setFormDesc] = useState("");
  const [formUrl, setFormUrl] = useState("");
  const [formIcon, setFormIcon] = useState("fa-solid fa-book-bookmark");
  const [formColor, setFormColor] = useState<SchoolAiAgent["color"]>("emerald");

  async function load() {
    setLoading(true);
    try {
      const list = await getSchoolAiAgents(profile?.schoolId);
      setAgents(list);
    } catch (err) {
      console.error("Load school AI agents error:", err);
      setAgents(DEFAULT_SCHOOL_AI_AGENTS.map((a) => ({ ...a })));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile?.schoolId]);

  async function persistList(nextList: SchoolAiAgent[], successMsg: string) {
    setSaving(true);
    try {
      await saveSchoolAiAgents(nextList, profile?.schoolId);
      setAgents(nextList);
      onSaved?.(nextList);
      toast({
        title: successMsg,
        description: profile?.schoolName
          ? `อัปเดตเฉพาะของ ${profile.schoolName} เรียบร้อยแล้ว`
          : "บันทึกการตั้งค่าฝ่าย AI ของโรงเรียนเรียบร้อยแล้ว",
      });
    } catch (err) {
      toast({
        variant: "destructive",
        title: "บันทึกไม่สำเร็จ",
        description: err instanceof Error ? err.message : "กรุณาลองใหม่อีกครั้ง",
      });
    } finally {
      setSaving(false);
    }
  }

  function startAddNew(preset?: (typeof QUICK_DEPT_PRESETS)[number]) {
    setEditingId(null);
    setFormName(preset?.name || "");
    setFormDesc(preset?.description || "");
    setFormUrl(DEFAULT_SCHOOL_AI_AGENTS[0].url);
    setFormIcon(preset?.icon || "fa-solid fa-users-gear");
    setFormColor(preset?.color || "teal");
    setShowAddForm(true);
  }

  function startEdit(agent: SchoolAiAgent) {
    setShowAddForm(false);
    setEditingId(agent.id);
    setFormName(agent.name);
    setFormDesc(agent.description);
    setFormUrl(agent.url);
    setFormIcon(agent.icon);
    setFormColor(agent.color);
  }

  function cancelForm() {
    setEditingId(null);
    setShowAddForm(false);
  }

  async function handleSaveForm(e: React.FormEvent) {
    e.preventDefault();
    if (!formName.trim()) {
      toast({ variant: "destructive", title: "กรุณาระบุชื่อฝ่ายงาน AI" });
      return;
    }
    if (!formUrl.trim() || !/^https?:\/\//i.test(formUrl.trim())) {
      toast({
        variant: "destructive",
        title: "ลิงก์แชต AI ไม่ถูกต้อง",
        description: "กรุณาระบุ URL ที่ขึ้นต้นด้วย https:// หรือ http://",
      });
      return;
    }

    if (editingId) {
      const next = agents.map((a) =>
        a.id === editingId
          ? {
              ...a,
              name: formName.trim(),
              description: formDesc.trim(),
              url: formUrl.trim(),
              icon: formIcon,
              color: formColor,
            }
          : a,
      );
      await persistList(next, `แก้ไข "${formName.trim()}" สำเร็จ`);
      cancelForm();
    } else {
      const newAgent: SchoolAiAgent = {
        id: `dept_${Date.now()}`,
        name: formName.trim(),
        description: formDesc.trim() || `ผู้ช่วย AI ประจำ${formName.trim()}`,
        url: formUrl.trim(),
        icon: formIcon,
        color: formColor,
        enabled: true,
      };
      const next = [...agents, newAgent];
      await persistList(next, `เพิ่ม "${newAgent.name}" สำเร็จ`);
      cancelForm();
    }
  }

  async function handleDelete(agent: SchoolAiAgent) {
    if (agents.length <= 1) {
      toast({
        variant: "destructive",
        title: "ไม่สามารถลบได้",
        description: "ต้องมีฝ่ายงาน AI อย่างน้อย 1 ฝ่ายในระบบ",
      });
      return;
    }
    if (!confirm(`ต้องการลบ "${agent.name}" ออกจากรายการ AI ของโรงเรียนใช่หรือไม่?`)) return;
    const next = agents.filter((a) => a.id !== agent.id);
    await persistList(next, `ลบ "${agent.name}" เรียบร้อยแล้ว`);
  }

  async function handleMove(index: number, direction: -1 | 1) {
    const targetIdx = index + direction;
    if (targetIdx < 0 || targetIdx >= agents.length) return;
    const next = [...agents];
    const [moved] = next.splice(index, 1);
    next.splice(targetIdx, 0, moved);
    await persistList(next, "จัดลำดับฝ่ายงาน AI เรียบร้อยแล้ว");
  }

  async function handleResetDefaults() {
    if (
      !confirm(
        "ต้องการคืนค่าเริ่มต้นกลับเป็น 4 ฝ่ายมาตรฐาน (ฝ่ายบริหารงานวิชาการ, งบประมาณ, บุคคล, ทั่วไป) หรือไม่?",
      )
    ) {
      return;
    }
    const defaults = DEFAULT_SCHOOL_AI_AGENTS.map((a) => ({ ...a }));
    await persistList(defaults, "คืนค่าเริ่มต้น 4 ฝ่ายมาตรฐานสำเร็จ");
    cancelForm();
  }

  return (
    <section className="bg-card rounded-xl border border-border p-6 shadow-xs space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-start justify-between gap-4 pb-4 border-b border-border">
        <div className="space-y-1">
          <div className="flex items-center gap-2.5 flex-wrap">
            <h2 className="text-base font-bold text-foreground">
              จัดการฝ่ายงาน AI ผู้ช่วยครูประจำโรงเรียน
            </h2>
            <span className="px-2 py-0.5 rounded-md text-xs font-semibold bg-secondary text-secondary-foreground">
              {agents.length} ฝ่าย
            </span>
          </div>
          <p className="text-xs text-muted-foreground leading-relaxed max-w-2xl">
            แก้ไขชื่อ คำอธิบาย ลิงก์แชต AI ของทั้ง 4 ฝ่ายหลัก หรือกดเพิ่มฝ่ายงานใหม่ของสถานศึกษาได้เองทันทีโดยไม่ต้องแจ้งผู้ดูแลส่วนกลาง
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={saving}
            onClick={handleResetDefaults}
            className="h-9 px-3 rounded-lg border border-border bg-background hover:bg-muted text-muted-foreground hover:text-foreground text-xs font-semibold transition-colors duration-150 cursor-pointer"
          >
            <i className="fa-solid fa-rotate-left mr-1.5" />
            คืนค่าเริ่มต้น
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => startAddNew()}
            className="h-9 px-4 rounded-lg bg-primary hover:bg-primary/90 text-primary-foreground text-xs font-semibold shadow-2xs transition-colors duration-150 cursor-pointer inline-flex items-center gap-1.5"
          >
            <i className="fa-solid fa-plus text-[11px]" />
            <span>เพิ่มฝ่ายงานใหม่</span>
          </button>
        </div>
      </div>

      {/* Quick Presets */}
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs text-muted-foreground font-medium">เทมเพลตเพิ่มด่วน:</span>
        {QUICK_DEPT_PRESETS.map((preset) => (
          <button
            key={preset.name}
            type="button"
            onClick={() => startAddNew(preset)}
            className="h-7 px-2.5 rounded-md bg-muted hover:bg-secondary text-foreground border border-border text-xs font-medium transition-colors duration-150 cursor-pointer"
          >
            + {preset.name}
          </button>
        ))}
      </div>

      {/* Add / Edit Form */}
      {(showAddForm || editingId) && (
        <form
          onSubmit={handleSaveForm}
          className="p-5 rounded-xl bg-muted/50 border border-border space-y-4 animate-fade-in-up"
        >
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-foreground">
              {editingId ? "แก้ไขข้อมูลฝ่ายงาน AI" : "เพิ่มฝ่ายงาน AI ใหม่ของสถานศึกษา"}
            </h3>
            <button
              type="button"
              onClick={cancelForm}
              className="text-xs font-medium text-muted-foreground hover:text-foreground cursor-pointer"
            >
              ปิดหน้าต่าง
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-foreground mb-1.5">
                ชื่อฝ่ายงาน / กลุ่มงาน <span className="text-destructive">*</span>
              </label>
              <input
                type="text"
                required
                value={formName}
                onChange={(e) => setFormName(e.target.value)}
                placeholder="ระบุชื่อฝ่าย เช่น ฝ่ายกิจการนักเรียน"
                className="w-full h-10 px-3.5 rounded-lg bg-card border border-input text-sm text-foreground"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-foreground mb-1.5">
                ลิงก์แชต AI Agent (URL) <span className="text-destructive">*</span>
              </label>
              <input
                type="url"
                required
                value={formUrl}
                onChange={(e) => setFormUrl(e.target.value)}
                placeholder="https://langmind.in.th/public/agents/.../chat"
                className="w-full h-10 px-3.5 rounded-lg bg-card border border-input text-xs sm:text-sm font-mono text-foreground"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-foreground mb-1.5">
              ขอบเขตงาน / คำอธิบายสำหรับครูผู้ใช้งาน
            </label>
            <input
              type="text"
              value={formDesc}
              onChange={(e) => setFormDesc(e.target.value)}
              placeholder="ระบุขอบเขตงาน เช่น ระเบียบวินัย ระบบดูแลช่วยเหลือนักเรียน..."
              className="w-full h-10 px-3.5 rounded-lg bg-card border border-input text-sm text-foreground"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-foreground mb-1.5">
                สัญลักษณ์ประจำฝ่าย
              </label>
              <select
                value={formIcon}
                onChange={(e) => setFormIcon(e.target.value)}
                className="w-full h-10 px-3.5 rounded-lg bg-card border border-input text-sm text-foreground"
              >
                {ICON_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-foreground mb-1.5">
                สีสัญลักษณ์
              </label>
              <select
                value={formColor}
                onChange={(e) => setFormColor(e.target.value as SchoolAiAgent["color"])}
                className="w-full h-10 px-3.5 rounded-lg bg-card border border-input text-sm text-foreground"
              >
                {COLOR_OPTIONS.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={cancelForm}
              className="h-9 px-4 rounded-lg border border-border bg-card text-foreground text-xs font-semibold hover:bg-muted transition-colors duration-150 cursor-pointer"
            >
              ยกเลิก
            </button>
            <button
              type="submit"
              disabled={saving}
              className="h-9 px-5 rounded-lg bg-primary hover:bg-primary/90 text-primary-foreground text-xs font-semibold shadow-2xs transition-colors duration-150 disabled:opacity-50 cursor-pointer inline-flex items-center gap-1.5"
            >
              {saving && <i className="fa-solid fa-circle-notch fa-spin text-xs" />}
              <span>{editingId ? "บันทึกการแก้ไข" : "บันทึกฝ่ายใหม่"}</span>
            </button>
          </div>
        </form>
      )}

      {/* List / Skeleton */}
      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4" aria-busy="true" aria-label="กำลังโหลดรายการฝ่ายงาน AI">
          {[1, 2, 3, 4].map((n) => (
            <div key={n} className="p-4 rounded-xl border border-border bg-background space-y-3 animate-pulse">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-lg bg-muted shrink-0" />
                <div className="space-y-2 flex-1">
                  <div className="h-4 w-40 rounded bg-muted" />
                  <div className="h-3 w-full rounded bg-muted" />
                </div>
              </div>
              <div className="h-8 w-full rounded bg-muted/70" />
            </div>
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {agents.map((agent, idx) => {
            const colorStyle = AI_AGENT_COLOR_STYLES[agent.color] || AI_AGENT_COLOR_STYLES.emerald;
            return (
              <div
                key={agent.id}
                className="p-4 rounded-xl border border-border bg-background flex flex-col justify-between gap-4 hover:border-primary/40 transition-colors duration-150"
              >
                <div className="flex items-start gap-3 min-w-0">
                  <div
                    className={`w-10 h-10 rounded-lg flex items-center justify-center text-sm border shrink-0 ${colorStyle.iconBox}`}
                  >
                    <i className={agent.icon || "fa-solid fa-sitemap"} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <h4 className="font-bold text-sm text-foreground truncate">{agent.name}</h4>
                    <p className="text-xs text-muted-foreground line-clamp-2 mt-1 leading-relaxed">
                      {agent.description}
                    </p>
                    <p className="text-[11px] font-mono text-muted-foreground/80 truncate mt-1.5" title={agent.url}>
                      {agent.url}
                    </p>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 pt-3 border-t border-border">
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      disabled={idx === 0 || saving}
                      onClick={() => handleMove(idx, -1)}
                      aria-label={`เลื่อน ${agent.name} ขึ้น`}
                      title="เลื่อนขึ้น"
                      className="w-8 h-8 rounded-md border border-border bg-card hover:bg-muted text-muted-foreground hover:text-foreground text-xs disabled:opacity-30 transition-colors duration-150 cursor-pointer"
                    >
                      <i className="fa-solid fa-arrow-up" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === agents.length - 1 || saving}
                      onClick={() => handleMove(idx, 1)}
                      aria-label={`เลื่อน ${agent.name} ลง`}
                      title="เลื่อนลง"
                      className="w-8 h-8 rounded-md border border-border bg-card hover:bg-muted text-muted-foreground hover:text-foreground text-xs disabled:opacity-30 transition-colors duration-150 cursor-pointer"
                    >
                      <i className="fa-solid fa-arrow-down" />
                    </button>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => openAgent(agent.url)}
                      className="h-8 px-2.5 rounded-md border border-border bg-card hover:bg-muted text-foreground text-xs font-medium transition-colors duration-150 cursor-pointer inline-flex items-center gap-1.5"
                    >
                      <span>ทดสอบแชต</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => startEdit(agent)}
                      className="h-8 px-2.5 rounded-md border border-border bg-card hover:bg-muted text-foreground text-xs font-semibold transition-colors duration-150 cursor-pointer inline-flex items-center gap-1.5"
                    >
                      <i className="fa-solid fa-pen text-[10px]" />
                      <span>แก้ไข</span>
                    </button>
                    <button
                      type="button"
                      disabled={saving || agents.length <= 1}
                      onClick={() => handleDelete(agent)}
                      aria-label={`ลบ ${agent.name}`}
                      title="ลบฝ่ายนี้"
                      className="w-8 h-8 rounded-md border border-border bg-card hover:bg-destructive/10 hover:text-destructive hover:border-destructive/30 text-muted-foreground text-xs transition-colors duration-150 cursor-pointer disabled:opacity-40"
                    >
                      <i className="fa-solid fa-trash-can text-[11px]" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
