import { useEffect, useState } from "react";
import { TeacherNav } from "@/components/teacher-nav";
import { SchoolAiAgentsManager } from "@/components/school-ai-agents-manager";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/hooks/use-toast";
import { getSchoolAiAgents } from "@/lib/firestore";
import {
  AI_AGENT_COLOR_STYLES,
  DEFAULT_SCHOOL_AI_AGENTS,
  copyToClipboard,
  openAgent,
} from "@/lib/ai-assistant";
import type { SchoolAiAgent } from "@/types";

type AssistantTab = "general-chat" | "lesson-plan" | "pa-evaluation";

export default function TeacherAiAssistant() {
  const { profile } = useAuth();
  const { toast } = useToast();
  const [activeTab, setActiveTab] = useState<AssistantTab>("general-chat");
  const [schoolAgents, setSchoolAgents] = useState<SchoolAiAgent[]>(() =>
    DEFAULT_SCHOOL_AI_AGENTS.map((a) => ({ ...a })),
  );
  const [loadingAgents, setLoadingAgents] = useState(true);
  const [showAdminEditor, setShowAdminEditor] = useState(false);

  const isAdmin = profile?.role === "admin" || profile?.role === "dev";

  useEffect(() => {
    let mounted = true;
    setLoadingAgents(true);
    getSchoolAiAgents(profile?.schoolId)
      .then((list) => {
        if (mounted && list.length > 0) {
          setSchoolAgents(list);
          setSelectedChatAgent((prev) =>
            list.some((a) => a.id === prev) ? prev : list[0].id,
          );
        }
      })
      .catch(() => {})
      .finally(() => {
        if (mounted) setLoadingAgents(false);
      });
    return () => {
      mounted = false;
    };
  }, [profile?.schoolId]);

  const activeAgents = schoolAgents.filter((a) => a.enabled !== false);

  const [planSubject, setPlanSubject] = useState("วิทยาศาสตร์และเทคโนโลยี");
  const [planGrade, setPlanGrade] = useState("มัธยมศึกษาปีที่ 3");
  const [planTopic, setPlanTopic] = useState("");
  const [planModel, setPlanModel] = useState("Active Learning (การจัดการเรียนรู้เชิงรุก)");
  const [planStandard, setPlanStandard] = useState("");
  const [planErrors, setPlanErrors] = useState<{ subject?: string; grade?: string; topic?: string }>({});
  const [planPromptOutput, setPlanPromptOutput] = useState<string | null>(null);

  const [paCustomPrompt, setPaCustomPrompt] = useState("");
  const [paPromptOutput, setPaPromptOutput] = useState<string | null>(null);

  const [selectedChatAgent, setSelectedChatAgent] = useState<string>("academic");
  const [generalPrompt, setGeneralPrompt] = useState("");
  const [generalPromptOutput, setGeneralPromptOutput] = useState<string | null>(null);

  function notifyCopied() {
    toast({
      title: "คัดลอกคำสั่งแล้ว",
      description: "กดวาง (Ctrl+V) ในหน้าต่างแชต AI ที่เปิดขึ้นได้ทันที",
      duration: 3000,
    });
  }

  async function handleGenerateLessonPlan(e: React.FormEvent) {
    e.preventDefault();
    const errors: { subject?: string; grade?: string; topic?: string } = {};

    if (!planSubject.trim()) errors.subject = "กรุณาเลือกกลุ่มสาระการเรียนรู้";
    if (!planGrade.trim()) errors.grade = "กรุณาเลือกระดับชั้น";
    if (!planTopic.trim()) errors.topic = "กรุณาระบุหน่วยการเรียนรู้หรือเรื่องที่สอน";

    setPlanErrors(errors);
    if (Object.keys(errors).length > 0) return;

    const standardText = planStandard.trim() || "คัดเลือกตัวชี้วัดที่ตรงจากหลักสูตรแกนกลางฯ";
    const promptText = `ช่วยร่างแผนการจัดการเรียนรู้ฉบับสมบูรณ์
กลุ่มสาระการเรียนรู้: ${planSubject}
ระดับชั้น: ${planGrade}
หน่วยการเรียนรู้/เรื่อง: ${planTopic}
รูปแบบการจัดการเรียนรู้: ${planModel}
มาตรฐาน/ตัวชี้วัด: ${standardText}
ขอแผนแบบเต็ม มีจุดประสงค์ สาระสำคัญ กิจกรรม สื่อ การวัดประเมินผล และออกเป็นไฟล์ Word`;

    await copyToClipboard(promptText);
    await openAgent("academic", promptText, activeAgents);
    setPlanPromptOutput(promptText);
    notifyCopied();
  }

  const PA_PRESET_QUESTIONS = [
    "สรุปเกณฑ์การประเมิน ว.PA สำหรับครูชำนาญการ",
    "ช่วยร่างข้อตกลงในการพัฒนางาน (PA) ประเด็นท้าทาย ระดับมัธยมศึกษา",
    "ตัวชี้วัดของ PA มีอะไรบ้าง และต้องเตรียมหลักฐานใดประกอบ",
    "สรุปแนวทางลดภาระงานครูตามนโยบาย Work Smart",
    "แนวทางการจัดทำคลิปการสอนตามเกณฑ์ ว9/2564",
    "การเขียนผลลัพธ์การเรียนรู้ของผู้เรียนจากผลงานจริง",
  ];

  async function handleSendPaQuestion(questionText: string) {
    if (!questionText.trim()) return;
    const promptText = questionText.trim();

    await copyToClipboard(promptText);
    await openAgent("personnel", promptText, activeAgents);
    setPaPromptOutput(promptText);
    notifyCopied();
  }

  async function handleSendGeneralQuestion(e: React.FormEvent) {
    e.preventDefault();
    if (!generalPrompt.trim()) return;

    const promptText = generalPrompt.trim();
    await copyToClipboard(promptText);
    await openAgent(selectedChatAgent, promptText, activeAgents);
    setGeneralPromptOutput(promptText);
    notifyCopied();
  }

  return (
    <div className="min-h-[100dvh] w-full bg-background font-sans pb-16">
      <TeacherNav />

      <main className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
        {/* Page Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <h1 className="text-2xl font-bold tracking-tight text-foreground">
              ผู้ช่วยสอน AI ประจำฝ่ายบริหารงาน
            </h1>
            <p className="text-sm text-muted-foreground">
              เลือกปรึกษา AI แยกตามโครงสร้างบริหารงานสถานศึกษา
              {profile?.schoolName ? ` • ${profile.schoolName}` : ""}
            </p>
          </div>

          {isAdmin && (
            <button
              type="button"
              onClick={() => setShowAdminEditor((prev) => !prev)}
              className={`h-10 px-4 rounded-lg text-xs font-semibold transition-colors duration-150 flex items-center gap-2 cursor-pointer shrink-0 ${
                showAdminEditor
                  ? "bg-foreground text-background"
                  : "bg-card border border-border text-foreground hover:bg-muted"
              }`}
            >
              <i className={`fa-solid ${showAdminEditor ? "fa-xmark" : "fa-sliders"} text-xs`} />
              <span>{showAdminEditor ? "ปิดการตั้งค่าฝ่าย AI" : "แก้ไข / เพิ่มฝ่ายงาน AI"}</span>
            </button>
          )}
        </div>

        {/* Inline School Admin Self-Service Editor */}
        {isAdmin && showAdminEditor && (
          <SchoolAiAgentsManager
            onSaved={(updated) => {
              setSchoolAgents(updated);
              if (updated.length > 0 && !updated.some((a) => a.id === selectedChatAgent)) {
                setSelectedChatAgent(updated[0].id);
              }
            }}
          />
        )}

        {/* Segmented Tab Bar */}
        <div
          role="tablist"
          aria-label="หมวดหมู่ผู้ช่วย AI"
          className="flex overflow-x-auto p-1 rounded-lg bg-muted border border-border gap-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "general-chat"}
            onClick={() => setActiveTab("general-chat")}
            className={`flex-1 min-w-fit h-10 px-4 rounded-md text-xs sm:text-sm font-semibold transition-colors duration-150 flex items-center justify-center gap-2 cursor-pointer ${
              activeTab === "general-chat"
                ? "bg-card text-foreground shadow-2xs"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <i className="fa-solid fa-sitemap text-xs" />
            <span>AI ประจำฝ่ายบริหารงาน ({activeAgents.length})</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "lesson-plan"}
            onClick={() => setActiveTab("lesson-plan")}
            className={`flex-1 min-w-fit h-10 px-4 rounded-md text-xs sm:text-sm font-semibold transition-colors duration-150 flex items-center justify-center gap-2 cursor-pointer ${
              activeTab === "lesson-plan"
                ? "bg-card text-foreground shadow-2xs"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <i className="fa-solid fa-book-open-reader text-xs" />
            <span>ร่างแผนการจัดการเรียนรู้</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "pa-evaluation"}
            onClick={() => setActiveTab("pa-evaluation")}
            className={`flex-1 min-w-fit h-10 px-4 rounded-md text-xs sm:text-sm font-semibold transition-colors duration-150 flex items-center justify-center gap-2 cursor-pointer ${
              activeTab === "pa-evaluation"
                ? "bg-card text-foreground shadow-2xs"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <i className="fa-solid fa-user-tie text-xs" />
            <span>วิทยฐานะ ว.PA</span>
          </button>
        </div>

        {/* =================================================================== */}
        {/* TAB 1: AI ประจำฝ่ายบริหารงาน                                        */}
        {/* =================================================================== */}
        {activeTab === "general-chat" && (
          <div className="space-y-6">
            {loadingAgents ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4" aria-busy="true">
                {[1, 2, 3, 4].map((n) => (
                  <div key={n} className="bg-card rounded-xl p-6 border border-border space-y-4 animate-pulse">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-lg bg-muted" />
                      <div className="h-4 w-44 rounded bg-muted" />
                    </div>
                    <div className="h-3 w-full rounded bg-muted" />
                    <div className="h-9 w-full rounded-lg bg-muted" />
                  </div>
                ))}
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {activeAgents.map((agent) => {
                  const colorStyle =
                    AI_AGENT_COLOR_STYLES[agent.color] || AI_AGENT_COLOR_STYLES.emerald;
                  return (
                    <div
                      key={agent.id}
                      className="bg-card rounded-xl p-6 border border-border hover:border-primary/40 transition-colors duration-150 flex flex-col justify-between gap-5 shadow-2xs"
                    >
                      <div className="space-y-3">
                        <div className="flex items-center gap-3">
                          <div
                            className={`w-10 h-10 rounded-lg flex items-center justify-center text-base border shrink-0 ${colorStyle.iconBox}`}
                          >
                            <i className={agent.icon || "fa-solid fa-sitemap"} />
                          </div>
                          <h2 className="font-bold text-foreground text-base leading-snug">
                            {agent.name}
                          </h2>
                        </div>
                        <p className="text-sm text-muted-foreground leading-relaxed">
                          {agent.description}
                        </p>
                      </div>

                      <button
                        type="button"
                        onClick={() => openAgent(agent.url, undefined, activeAgents)}
                        className="w-full h-10 px-4 rounded-lg border border-border bg-background hover:bg-primary hover:text-primary-foreground hover:border-primary text-foreground font-semibold text-xs transition-colors duration-150 flex items-center justify-center gap-2 cursor-pointer"
                      >
                        <span>เปิดหน้าต่างปรึกษา {agent.name}</span>
                      </button>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Direct Prompt Composer */}
            <div className="bg-card rounded-xl border border-border p-6 shadow-2xs">
              <div className="mb-4 pb-3 border-b border-border">
                <h3 className="font-bold text-foreground text-sm sm:text-base">
                  ส่งคำสั่งตรงไปยังฝ่ายบริหารงาน
                </h3>
                <p className="text-xs text-muted-foreground mt-0.5">
                  ระบบจะคัดลอกข้อความลงคลิปบอร์ดและเปิดหน้าต่างแชตของฝ่ายที่เลือกให้อัตโนมัติ
                </p>
              </div>

              <form onSubmit={handleSendGeneralQuestion} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div className="sm:col-span-1">
                    <label htmlFor="ai-dept-select" className="block text-xs font-semibold text-foreground mb-1.5">
                      ฝ่ายบริหารงานปลายทาง
                    </label>
                    <select
                      id="ai-dept-select"
                      value={selectedChatAgent}
                      onChange={(e) => setSelectedChatAgent(e.target.value)}
                      className="w-full h-10 px-3.5 rounded-lg bg-background border border-input text-foreground text-sm"
                    >
                      {activeAgents.map((agent) => (
                        <option key={agent.id} value={agent.id}>
                          {agent.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="sm:col-span-2">
                    <label htmlFor="ai-general-prompt" className="block text-xs font-semibold text-foreground mb-1.5">
                      ประเด็นที่ต้องการปรึกษาหรือให้ร่างเอกสาร
                    </label>
                    <input
                      id="ai-general-prompt"
                      type="text"
                      value={generalPrompt}
                      onChange={(e) => setGeneralPrompt(e.target.value)}
                      placeholder="ระบุเรื่องที่ต้องการ เช่น ร่างบันทึกข้อความขออนุมัติใช้งบประมาณโครงการ..."
                      className="w-full h-10 px-3.5 rounded-lg bg-background border border-input text-foreground text-sm placeholder:text-muted-foreground"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={!generalPrompt.trim()}
                  className="h-10 px-5 rounded-lg bg-primary text-primary-foreground font-semibold text-sm hover:bg-primary/90 transition-colors duration-150 shadow-2xs disabled:opacity-50 cursor-pointer inline-flex items-center gap-2"
                >
                  <span>คัดลอกคำสั่งและเปิดแชต</span>
                </button>
              </form>
            </div>

            {generalPromptOutput && (
              <PromptCopiedCard
                output={generalPromptOutput}
                onCopy={() => {
                  copyToClipboard(generalPromptOutput);
                  notifyCopied();
                }}
                onReopen={() => openAgent(selectedChatAgent, generalPromptOutput, activeAgents)}
              />
            )}
          </div>
        )}

        {/* =================================================================== */}
        {/* TAB 2: ร่างแผนการจัดการเรียนรู้ (ฝ่ายบริหารงานวิชาการ)                 */}
        {/* =================================================================== */}
        {activeTab === "lesson-plan" && (
          <div className="space-y-6">
            <div className="bg-card rounded-xl border border-border p-6 shadow-2xs">
              <div className="mb-5 pb-3 border-b border-border">
                <h2 className="font-bold text-foreground text-base">
                  ร่างแผนการจัดการเรียนรู้ (เชื่อม AI ฝ่ายบริหารงานวิชาการ)
                </h2>
                <p className="text-xs text-muted-foreground mt-0.5">
                  ระบุข้อมูลรายวิชาเพื่อสร้างคำสั่งร่างแผนการสอนครบองค์ประกอบพร้อมออกไฟล์เอกสาร
                </p>
              </div>

              <form onSubmit={handleGenerateLessonPlan} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-foreground mb-1.5">
                      กลุ่มสาระการเรียนรู้ <span className="text-destructive">*</span>
                    </label>
                    <select
                      value={planSubject}
                      onChange={(e) => {
                        setPlanSubject(e.target.value);
                        setPlanErrors((prev) => ({ ...prev, subject: undefined }));
                      }}
                      className={`w-full h-10 px-3.5 rounded-lg bg-background border text-foreground text-sm ${
                        planErrors.subject ? "border-destructive" : "border-input"
                      }`}
                    >
                      <option value="">-- เลือกกลุ่มสาระการเรียนรู้ --</option>
                      <option value="วิทยาศาสตร์และเทคโนโลยี">วิทยาศาสตร์และเทคโนโลยี</option>
                      <option value="คณิตศาสตร์">คณิตศาสตร์</option>
                      <option value="ภาษาไทย">ภาษาไทย</option>
                      <option value="ภาษาต่างประเทศ (ภาษาอังกฤษ)">ภาษาต่างประเทศ (ภาษาอังกฤษ)</option>
                      <option value="สังคมศึกษา ศาสนา และวัฒนธรรม">สังคมศึกษา ศาสนา และวัฒนธรรม</option>
                      <option value="สุขศึกษาและพลศึกษา">สุขศึกษาและพลศึกษา</option>
                      <option value="ศิลปะ (ทัศนศิลป์/ดนตรี/นาฏศิลป์)">ศิลปะ (ทัศนศิลป์/ดนตรี/นาฏศิลป์)</option>
                      <option value="การงานอาชีพ">การงานอาชีพ</option>
                    </select>
                    {planErrors.subject && (
                      <p className="text-xs text-destructive mt-1 font-medium">{planErrors.subject}</p>
                    )}
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-foreground mb-1.5">
                      ระดับชั้น <span className="text-destructive">*</span>
                    </label>
                    <select
                      value={planGrade}
                      onChange={(e) => {
                        setPlanGrade(e.target.value);
                        setPlanErrors((prev) => ({ ...prev, grade: undefined }));
                      }}
                      className={`w-full h-10 px-3.5 rounded-lg bg-background border text-foreground text-sm ${
                        planErrors.grade ? "border-destructive" : "border-input"
                      }`}
                    >
                      <option value="">-- เลือกระดับชั้น --</option>
                      <option value="ประถมศึกษาปีที่ 1 - 3 (ประถมต้น)">ประถมศึกษาปีที่ 1 - 3 (ประถมต้น)</option>
                      <option value="ประถมศึกษาปีที่ 4 - 6 (ประถมปลาย)">ประถมศึกษาปีที่ 4 - 6 (ประถมปลาย)</option>
                      <option value="มัธยมศึกษาปีที่ 1">มัธยมศึกษาปีที่ 1</option>
                      <option value="มัธยมศึกษาปีที่ 2">มัธยมศึกษาปีที่ 2</option>
                      <option value="มัธยมศึกษาปีที่ 3">มัธยมศึกษาปีที่ 3</option>
                      <option value="มัธยมศึกษาปีที่ 4">มัธยมศึกษาปีที่ 4</option>
                      <option value="มัธยมศึกษาปีที่ 5">มัธยมศึกษาปีที่ 5</option>
                      <option value="มัธยมศึกษาปีที่ 6">มัธยมศึกษาปีที่ 6</option>
                    </select>
                    {planErrors.grade && (
                      <p className="text-xs text-destructive mt-1 font-medium">{planErrors.grade}</p>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-foreground mb-1.5">
                      หน่วยการเรียนรู้ / เรื่องที่สอน <span className="text-destructive">*</span>
                    </label>
                    <input
                      type="text"
                      value={planTopic}
                      onChange={(e) => {
                        setPlanTopic(e.target.value);
                        setPlanErrors((prev) => ({ ...prev, topic: undefined }));
                      }}
                      placeholder="ระบุหัวข้อเรื่องที่ต้องการสอน"
                      className={`w-full h-10 px-3.5 rounded-lg bg-background border text-foreground text-sm placeholder:text-muted-foreground ${
                        planErrors.topic ? "border-destructive" : "border-input"
                      }`}
                    />
                    {planErrors.topic && (
                      <p className="text-xs text-destructive mt-1 font-medium">{planErrors.topic}</p>
                    )}
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-foreground mb-1.5">
                      รูปแบบการจัดการเรียนรู้
                    </label>
                    <select
                      value={planModel}
                      onChange={(e) => setPlanModel(e.target.value)}
                      className="w-full h-10 px-3.5 rounded-lg bg-background border border-input text-foreground text-sm"
                    >
                      <option value="Active Learning (การจัดการเรียนรู้เชิงรุก)">Active Learning (การจัดการเรียนรู้เชิงรุก)</option>
                      <option value="5E Instructional Model (กระบวนการสืบเสาะหาความรู้ 5 ขั้น)">5E Instructional Model (สืบเสาะหาความรู้ 5 ขั้น)</option>
                      <option value="Problem-Based Learning (PBL - ใช้ปัญหาเป็นฐาน)">Problem-Based Learning (ใช้ปัญหาเป็นฐาน)</option>
                      <option value="Game-Based Learning (การเรียนรู้โดยใช้เกม)">Game-Based Learning (การเรียนรู้โดยใช้เกม)</option>
                      <option value="CIPPA Model (เน้นผู้เรียนเป็นสำคัญ)">CIPPA Model (เน้นผู้เรียนเป็นสำคัญ)</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-foreground mb-1.5">
                    มาตรฐานการเรียนรู้ / ตัวชี้วัด (ไม่บังคับ)
                  </label>
                  <input
                    type="text"
                    value={planStandard}
                    onChange={(e) => setPlanStandard(e.target.value)}
                    placeholder="ระบุรหัสตัวชี้วัด หรือเว้นว่างเพื่อให้ AI จับคู่ตามหลักสูตร"
                    className="w-full h-10 px-3.5 rounded-lg bg-background border border-input text-foreground text-sm placeholder:text-muted-foreground"
                  />
                </div>

                <button
                  type="submit"
                  className="h-10 px-6 rounded-lg bg-primary text-primary-foreground font-semibold text-sm hover:bg-primary/90 transition-colors duration-150 shadow-2xs cursor-pointer inline-flex items-center gap-2"
                >
                  <span>สร้างคำสั่งแผนการสอนและเปิดแชต</span>
                </button>
              </form>
            </div>

            {planPromptOutput && (
              <PromptCopiedCard
                output={planPromptOutput}
                rows={6}
                onCopy={() => {
                  copyToClipboard(planPromptOutput);
                  notifyCopied();
                }}
                onReopen={() => openAgent("academic", planPromptOutput, activeAgents)}
              />
            )}
          </div>
        )}

        {/* =================================================================== */}
        {/* TAB 3: ประเมินวิทยฐานะ ว.PA (ฝ่ายบริหารงานบุคคล)                      */}
        {/* =================================================================== */}
        {activeTab === "pa-evaluation" && (
          <div className="space-y-6">
            <div className="bg-card rounded-xl border border-border p-6 shadow-2xs space-y-5">
              <div className="pb-3 border-b border-border">
                <h2 className="font-bold text-foreground text-base">
                  ปรึกษาเกณฑ์ประเมินวิทยฐานะ ว.PA (เชื่อม AI ฝ่ายบริหารงานบุคคล)
                </h2>
                <p className="text-xs text-muted-foreground mt-0.5">
                  เลือกหัวข้อที่พบบ่อยหรือพิมพ์คำถามเฉพาะทางเกี่ยวกับเกณฑ์ ก.ค.ศ., ข้อตกลง PA และระบบ DPA
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {PA_PRESET_QUESTIONS.map((question, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => handleSendPaQuestion(question)}
                    className="text-left p-4 rounded-lg border border-border bg-background hover:border-primary/50 hover:bg-muted/50 text-sm font-medium text-foreground transition-colors duration-150 flex items-start justify-between gap-3 cursor-pointer"
                  >
                    <span className="leading-snug">{question}</span>
                    <i className="fa-solid fa-chevron-right text-xs text-muted-foreground mt-1 shrink-0" />
                  </button>
                ))}
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleSendPaQuestion(paCustomPrompt);
                }}
                className="pt-4 border-t border-border space-y-2"
              >
                <label htmlFor="pa-custom-input" className="block text-xs font-semibold text-foreground">
                  พิมพ์คำถาม ว.PA เพิ่มเติม
                </label>
                <div className="flex flex-col sm:flex-row gap-2.5">
                  <input
                    id="pa-custom-input"
                    type="text"
                    value={paCustomPrompt}
                    onChange={(e) => setPaCustomPrompt(e.target.value)}
                    placeholder="ระบุประเด็นท้าทายหรือคำถามเกี่ยวกับวิทยฐานะ..."
                    className="flex-1 h-10 px-3.5 rounded-lg bg-background border border-input text-foreground text-sm placeholder:text-muted-foreground"
                  />
                  <button
                    type="submit"
                    disabled={!paCustomPrompt.trim()}
                    className="h-10 px-5 rounded-lg bg-primary text-primary-foreground font-semibold text-sm hover:bg-primary/90 transition-colors duration-150 shadow-2xs disabled:opacity-50 cursor-pointer shrink-0"
                  >
                    ส่งคำถาม
                  </button>
                </div>
              </form>
            </div>

            {paPromptOutput && (
              <PromptCopiedCard
                output={paPromptOutput}
                onCopy={() => {
                  copyToClipboard(paPromptOutput);
                  notifyCopied();
                }}
                onReopen={() => openAgent("personnel", paPromptOutput, activeAgents)}
              />
            )}
          </div>
        )}
      </main>
    </div>
  );
}

function PromptCopiedCard({
  output,
  rows = 3,
  onCopy,
  onReopen,
}: {
  output: string;
  rows?: number;
  onCopy: () => void;
  onReopen: () => void;
}) {
  return (
    <div className="bg-secondary/50 border border-border rounded-xl p-5 space-y-3 animate-fade-in-up">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-foreground font-semibold text-sm">
          <i className="fa-solid fa-check text-primary text-xs" />
          <span>คัดลอกคำสั่งลงคลิปบอร์ดแล้ว — กด Ctrl+V ในหน้าต่างแชตแล้วกด Enter</span>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onCopy}
            className="h-8 px-3 rounded-md border border-border bg-card text-foreground text-xs font-semibold hover:bg-muted transition-colors duration-150 cursor-pointer"
          >
            คัดลอกซ้ำ
          </button>
          <button
            type="button"
            onClick={onReopen}
            className="h-8 px-3 rounded-md bg-primary text-primary-foreground text-xs font-semibold hover:bg-primary/90 transition-colors duration-150 cursor-pointer"
          >
            เปิดหน้าต่างแชตอีกครั้ง
          </button>
        </div>
      </div>

      <textarea
        readOnly
        rows={rows}
        value={output}
        aria-label="ข้อความคำสั่งที่คัดลอกแล้ว"
        className="w-full p-3.5 rounded-lg bg-card border border-border text-foreground text-xs sm:text-sm font-sans leading-relaxed resize-y"
      />
    </div>
  );
}
