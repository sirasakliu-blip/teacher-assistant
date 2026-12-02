import { useState, useEffect, useRef, useMemo, useDeferredValue } from "react";
import { Link } from "wouter";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/hooks/use-toast";
import type { TeacherInvite, AdminWhitelist, User, ParentViewToken, Class } from "@/types";
import {
  createTeacherInvite,
  createTeacherInvitesBatch,
  deleteTeacherInvite,
  subscribeTeacherInvites,
  getAllAdminWhitelist,
  addAdminToWhitelist,
  deleteAdminFromWhitelist,
  getAllUsers,
  deleteUserFromSystem,
  getAllParentViewTokens,
  toggleParentTokenStatus,
  resetParentViewToken,
  bulkImportStudentsAndClasses,
  normalizeGradeRoom,
  getAllSchoolClasses,
  assignClassAdvisor,
  deduplicateClasses,
  deleteClass,
  getLangMindConfig,
  saveLangMindConfig,
  SCHOOL_GRADE_GROUPS,
  getAllowedGradeGroupsForAffiliation,
  sortThaiGrades,
  getSchoolStructure,
  saveSchoolStructure,
  updateTeacherContactProfile,
  updateUserRole,
} from "@/lib/firestore";
import { parseExcelOrCsv, exportToExcel } from "@/lib/excel-helper";
import { backupBeforeResetToDrive, buildCsvBackup } from "@/lib/drive-backup";
import { CreateStudentDialog } from "@/components/create-student-dialog";
import { TeacherProfileModal } from "@/components/teacher-profile-modal";
import { AdminScheduleManager } from "@/components/admin-schedule-manager";
import { AdminCreateClassModal } from "@/components/admin-create-class-modal";
import { SchoolAiAgentsManager } from "@/components/school-ai-agents-manager";
import { SchoolDriveSettingsCard } from "@/components/school-drive-settings-card";
import { AdminSubstituteAlertsCard } from "@/components/admin-substitute-alerts-card";
import { AdminGradesPromotionTab } from "@/components/admin-grades-promotion-tab";
import { DevDashboard } from "@/components/dev-dashboard";
import { useThemeToggle } from "@/components/teacher-nav";

export default function AdminDashboard() {
  const { profile } = useAuth();
  if (profile?.role === "dev") {
    return <DevDashboard />;
  }
  return <SchoolAdminDashboard />;
}

function SchoolAdminDashboard() {
  const { profile, firebaseUser, logout } = useAuth();
  const { toast } = useToast();
  const { isDark, toggleTheme } = useThemeToggle();
  const isDev = profile?.role === "dev";

  const [activeTab, setActiveTab] = useState<
    "invites" | "whitelist" | "users" | "schedules" | "import-students" | "classes" | "langmind" | "drive" | "grades-promotion"
  >("invites");

  // Tab: LangMind Integration state
  const [langmindUrl, setLangmindUrl] = useState("");
  const [langmindEnabled, setLangmindEnabled] = useState(true);
  const [loadingLangmind, setLoadingLangmind] = useState(false);
  const [savingLangmind, setSavingLangmind] = useState(false);

  // Tab: Classes grouped by teacher UI state
  const [classSearch, setClassSearch] = useState("");
  const [selectedClassTeacherId, setSelectedClassTeacherId] = useState<string>("all");
  const [collapsedTeacherIds, setCollapsedTeacherIds] = useState<Record<string, boolean>>({});
  const [createClassForTeacher, setCreateClassForTeacher] = useState<{
    id: string;
    name: string;
    defaultGrade?: string;
  } | null>(null);

  // School Grade & Room Structure + Co-Advisor appointment state
  const [schoolGradeLevels, setSchoolGradeLevels] = useState<string[]>([]);
  const [schoolRoomsByGrade, setSchoolRoomsByGrade] = useState<Record<string, string[]>>({});
  const [showRoomStructureManager, setShowRoomStructureManager] = useState(false);
  const [editingRoomCountGrade, setEditingRoomCountGrade] = useState<string | null>(null);
  const [roomCountDraft, setRoomCountDraft] = useState<string>("2");
  const [savingStructure, setSavingStructure] = useState(false);
  const [appointingTeacherId, setAppointingTeacherId] = useState<string | null>(null);

  // Tab 1: Teacher Invites state
  const [invites, setInvites] = useState<TeacherInvite[]>([]);
  const [loadingInvites, setLoadingInvites] = useState(true);
  const [note, setNote] = useState("");
  const [inviteQuantity, setInviteQuantity] = useState(1);
  const [creatingInvite, setCreatingInvite] = useState(false);
  const [latestCode, setLatestCode] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);
  const [inviteSearch, setInviteSearch] = useState("");
  const [inviteFilter, setInviteFilter] = useState<"all" | "unused" | "used">("all");
  const [deletingCode, setDeletingCode] = useState<string | null>(null);

  // Excel Teacher Batch State
  const fileInputTeacherRef = useRef<HTMLInputElement>(null);
  const [teacherExcelRows, setTeacherExcelRows] = useState<any[]>([]);
  const [teacherExcelFileName, setTeacherExcelFileName] = useState("");
  const [generatingTeacherCodes, setGeneratingTeacherCodes] = useState(false);

  // Excel Student & Class Setup State
  const fileInputStudentRef = useRef<HTMLInputElement>(null);
  const [studentExcelRows, setStudentExcelRows] = useState<any[]>([]);
  const [studentExcelFileName, setStudentExcelFileName] = useState("");
  const [importingStudents, setImportingStudents] = useState(false);
  const [importProgress, setImportProgress] = useState<{ current: number; total: number; percent: number } | null>(null);
  const [studentImportResult, setStudentImportResult] = useState<{
    totalStudents: number;
    createdStudents: number;
    totalClasses: number;
    classList: string[];
  } | null>(null);

  // Tab 2: Developer Superadmin Role Manager & Admin Whitelist state (Dev only)
  const [whitelist, setWhitelist] = useState<AdminWhitelist[]>([]);
  const [allSystemUsers, setAllSystemUsers] = useState<User[]>([]);
  const [devUserSearch, setDevUserSearch] = useState("");
  const [devRoleFilter, setDevRoleFilter] = useState<"all" | "dev" | "admin" | "teacher">("all");
  const [updatingRoleUid, setUpdatingRoleUid] = useState<string | null>(null);
  const [loadingWhitelist, setLoadingWhitelist] = useState(false);
  const [newAdminEmail, setNewAdminEmail] = useState("");
  const [newAdminNote, setNewAdminNote] = useState("");
  const [addingAdmin, setAddingAdmin] = useState(false);
  const [deletingAdminEmail, setDeletingAdminEmail] = useState<string | null>(null);

  // Tab 3: Users & Parent Tokens state
  const [users, setUsers] = useState<User[]>([]);
  const [parentTokens, setParentTokens] = useState<ParentViewToken[]>([]);
  const [loadingUsers, setLoadingUsers] = useState(false);
  const [userSearch, setUserSearch] = useState("");
  const deferredUserSearch = useDeferredValue(userSearch);
  const [userRoleFilter, setUserRoleFilter] = useState<"all" | "student" | "teacher" | "admin">("all");
  const [userPage, setUserPage] = useState(1);
  const [usersPerPage, setUsersPerPage] = useState(30);
  const [deletingUserId, setDeletingUserId] = useState<string | null>(null);
  const [togglingToken, setTogglingToken] = useState<string | null>(null);
  const [resettingTokenForStudent, setResettingTokenForStudent] = useState<string | null>(null);
  const [showCreateStudent, setShowCreateStudent] = useState(false);
  const [showCreateClassModal, setShowCreateClassModal] = useState(false);
  const [showContactModal, setShowContactModal] = useState(false);
  const [editingTeacherUser, setEditingTeacherUser] = useState<User | null>(null);

  // Tab 6: Classes & Advisors state
  const [schoolClasses, setSchoolClasses] = useState<Class[]>([]);
  const [loadingSchoolClasses, setLoadingSchoolClasses] = useState(false);
  const [deduplicating, setDeduplicating] = useState(false);
  const [assigningAdvisorId, setAssigningAdvisorId] = useState<string | null>(null);
  const [deletingClassId, setDeletingClassId] = useState<string | null>(null);

  async function loadSchoolClasses() {
    setLoadingSchoolClasses(true);
    try {
      const list = await getAllSchoolClasses(profile?.schoolId);
      setSchoolClasses(list.sort((a, b) => (a.gradeLevel || "").localeCompare(b.gradeLevel || "")));
    } catch (err) {
      toast({
        variant: "destructive",
        title: "โหลดห้องเรียนไม่สำเร็จ",
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setLoadingSchoolClasses(false);
    }
  }

  async function handleDeduplicateClasses() {
    setDeduplicating(true);
    try {
      const res = await deduplicateClasses(profile?.schoolId);
      toast({
        title: "ล้างและรวมห้องเรียนซ้ำสำเร็จ",
        description: `ตรวจสอบ ${res.scanned} ห้อง, รวมห้องซ้ำ ${res.merged} รายการ, ลบห้องว่าง ${res.removed} รายการ`,
      });
      await loadSchoolClasses();
      if (users.length > 0) await loadUsersAndTokens();
    } catch (err) {
      toast({
        variant: "destructive",
        title: "ดำเนินการไม่สำเร็จ",
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setDeduplicating(false);
    }
  }

  async function handleAssignAdvisor(classId: string, teacherUser: User | null) {
    setAssigningAdvisorId(classId);
    try {
      const tId = teacherUser ? teacherUser.id || teacherUser.uid : "unassigned";
      const tName = teacherUser
        ? teacherUser.fullName || teacherUser.displayName || "คุณครู"
        : "ยังไม่กำหนดครูที่ปรึกษา";
      await assignClassAdvisor(classId, tId, tName);
      toast({
        title: "กำหนดครูที่ปรึกษาสำเร็จ",
        description: teacherUser
          ? `กำหนดให้ ${tName} เป็นครูที่ปรึกษาห้องเรียนนี้แล้ว`
          : "ยกเลิกครูที่ปรึกษาของห้องนี้แล้ว",
      });
      await loadSchoolClasses();
      if (users.length > 0) await loadUsersAndTokens();
    } catch (err) {
      toast({
        variant: "destructive",
        title: "กำหนดครูที่ปรึกษาไม่สำเร็จ",
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setAssigningAdvisorId(null);
    }
  }

  async function handleDeleteSchoolClass(classId: string, name: string) {
    if (!confirm(`คุณต้องการลบห้องเรียน "${name}" หรือไม่?`)) return;
    setDeletingClassId(classId);
    try {
      await deleteClass(classId);
      toast({
        title: "ลบห้องเรียนสำเร็จ",
        description: `ลบห้องเรียน "${name}" ออกจากระบบเรียบร้อยแล้ว`,
      });
      await loadSchoolClasses();
    } catch (err) {
      toast({
        variant: "destructive",
        title: "ลบห้องเรียนไม่สำเร็จ",
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setDeletingClassId(null);
    }
  }

  // Subscribe to Teacher Invites (scoped to current admin's school)
  useEffect(() => {
    const unsubscribe = subscribeTeacherInvites((list) => {
      setInvites(list);
      setLoadingInvites(false);
    }, profile?.schoolId);
    return () => unsubscribe();
  }, [profile?.schoolId]);

  // Load school's configured grade levels and rooms per grade
  async function loadSchoolStructure() {
    try {
      const struct = await getSchoolStructure(profile?.schoolId, profile?.affiliation);
      setSchoolGradeLevels(struct.gradeLevels);
      setSchoolRoomsByGrade(struct.roomsByGrade);
    } catch (err) {
      console.warn("loadSchoolStructure error:", err);
    }
  }

  async function handleSaveSchoolStructure() {
    if (!profile?.schoolId) {
      toast({ variant: "destructive", title: "ไม่พบรหัสสถานศึกษา" });
      return;
    }
    if (schoolGradeLevels.length === 0) {
      toast({ variant: "destructive", title: "กรุณาเลือกระดับชั้นอย่างน้อย 1 ชั้น" });
      return;
    }
    setSavingStructure(true);
    try {
      await saveSchoolStructure(profile.schoolId, schoolGradeLevels, schoolRoomsByGrade);
      toast({
        title: "บันทึกโครงสร้างระดับชั้นและห้องเรียนสำเร็จ",
        description: `เปิดสอน ${schoolGradeLevels.length} ระดับชั้น`,
      });
    } catch (err) {
      toast({
        variant: "destructive",
        title: "บันทึกไม่สำเร็จ",
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setSavingStructure(false);
    }
  }

  async function handleAppointTeacherAdvisor(teacherId: string, teacherName: string, newAdvisorRoom: string) {
    setAppointingTeacherId(teacherId);
    try {
      await updateTeacherContactProfile(
        teacherId,
        { advisorRoom: newAdvisorRoom },
        profile?.schoolId,
      );
      setUsers((prev) =>
        prev.map((u) =>
          (u.id || u.uid) === teacherId
            ? { ...u, advisorRoom: newAdvisorRoom || undefined, gradeLevel: newAdvisorRoom || undefined }
            : u,
        ),
      );
      toast({
        title: newAdvisorRoom
          ? `แต่งตั้งครูที่ปรึกษาห้อง ${newAdvisorRoom} สำเร็จ`
          : "ยกเลิกตำแหน่งครูที่ปรึกษาสำเร็จ",
        description: newAdvisorRoom
          ? `${teacherName} เป็นครูที่ปรึกษาห้อง ${newAdvisorRoom} แล้ว (รองรับที่ปรึกษาร่วมห้องเดียวกันได้)`
          : `ยกเลิกห้องที่ปรึกษาของ ${teacherName} แล้ว`,
      });
    } catch (err) {
      toast({
        variant: "destructive",
        title: "แต่งตั้งครูที่ปรึกษาไม่สำเร็จ",
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setAppointingTeacherId(null);
    }
  }

  useEffect(() => {
    loadSchoolStructure();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile?.schoolId, profile?.affiliation]);

  // Ensure teacher list is loaded whenever Admin opens the Create Class for Teachers modal
  useEffect(() => {
    if (showCreateClassModal && users.length === 0) {
      loadUsersAndTokens();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showCreateClassModal]);

  // Fetch Whitelist, Users, and Classes when switching tabs
  useEffect(() => {
    if (activeTab === "whitelist") {
      if (!isDev) {
        setActiveTab("invites");
        return;
      }
      loadWhitelist();
    } else if (activeTab === "users" && users.length === 0) {
      loadUsersAndTokens();
    } else if (activeTab === "classes") {
      loadSchoolClasses();
      if (users.length === 0) loadUsersAndTokens();
    } else if (activeTab === "grades-promotion") {
      if (schoolClasses.length === 0) loadSchoolClasses();
      if (users.length === 0) loadUsersAndTokens();
    } else if (activeTab === "langmind") {
      loadLangMind();
    }
  }, [activeTab, isDev]);

  async function loadLangMind() {
    setLoadingLangmind(true);
    try {
      const cfg = await getLangMindConfig(profile?.schoolId);
      setLangmindUrl(cfg.webhookUrl || "");
      setLangmindEnabled(cfg.enabled !== false);
    } catch (err) {
      console.error("loadLangMind error:", err);
    } finally {
      setLoadingLangmind(false);
    }
  }

  async function handleSaveLangMind(e: React.FormEvent) {
    e.preventDefault();
    setSavingLangmind(true);
    try {
      await saveLangMindConfig(
        {
          webhookUrl: langmindUrl.trim(),
          enabled: langmindEnabled,
        },
        profile?.schoolId,
      );
      toast({
        title: "บันทึกการตั้งค่า AI LangMind สำเร็จ",
        description: "บอท LINE OA จะส่งต่อคำถามในกลุ่มและแชทไปยัง AI LangMind โดยอัตโนมัติแล้วครับ",
      });
    } catch (err: any) {
      toast({
        variant: "destructive",
        title: "บันทึกไม่สำเร็จ",
        description: err.message || "เกิดข้อผิดพลาดในการบันทึกข้อมูล",
      });
    } finally {
      setSavingLangmind(false);
    }
  }

  async function loadWhitelist() {
    if (!isDev) return;
    setLoadingWhitelist(true);
    try {
      const [list, systemUsers] = await Promise.all([
        getAllAdminWhitelist(),
        getAllUsers(),
      ]);
      setWhitelist(list);
      setAllSystemUsers(
        systemUsers.sort((a, b) => {
          const order: Record<string, number> = { dev: 0, admin: 1, teacher: 2, student: 3, parent: 4 };
          const diff = (order[a.role] ?? 9) - (order[b.role] ?? 9);
          if (diff !== 0) return diff;
          return (b.createdAt || "").localeCompare(a.createdAt || "");
        }),
      );
    } catch (err) {
      toast({
        variant: "destructive",
        title: "โหลดข้อมูลผู้ดูแลระบบไม่สำเร็จ",
        description: err instanceof Error ? err.message : "กรุณาลองใหม่อีกครั้ง",
      });
    } finally {
      setLoadingWhitelist(false);
    }
  }

  async function handleChangeUserRole(targetUser: User, nextRole: User["role"]) {
    if (!isDev) return;
    if (targetUser.id === (profile?.id || profile?.uid) && nextRole !== "dev") {
      toast({
        variant: "destructive",
        title: "ไม่สามารถลดสิทธิ์บัญชีของตัวเองได้",
        description: "เพื่อป้องกันการล็อกตัวเองออกจากระบบ Developer",
      });
      return;
    }
    setUpdatingRoleUid(targetUser.id);
    try {
      await updateUserRole(targetUser.id, nextRole);
      const roleLabels: Record<string, string> = {
        dev: "Developer (Superadmin)",
        admin: "ผู้ดูแลสถานศึกษา (Admin)",
        teacher: "คุณครู (Teacher)",
        student: "นักเรียน (Student)",
        parent: "ผู้ปกครอง (Parent)",
      };
      toast({
        title: "เปลี่ยนยศผู้ใช้สำเร็จ",
        description: `${targetUser.fullName || targetUser.displayName || targetUser.email} → ${roleLabels[nextRole] || nextRole}`,
      });
      setAllSystemUsers((prev) =>
        prev.map((u) => (u.id === targetUser.id ? { ...u, role: nextRole } : u)),
      );
      setUsers((prev) =>
        prev.map((u) => (u.id === targetUser.id ? { ...u, role: nextRole } : u)),
      );
    } catch (err) {
      toast({
        variant: "destructive",
        title: "เปลี่ยนยศไม่สำเร็จ",
        description:
          err instanceof Error
            ? `${err.message} (กรุณาตรวจสอบว่าได้ Publish ไฟล์ firestore.rules ล่าสุดบน Firebase Console แล้ว)`
            : "กรุณาลองใหม่อีกครั้ง",
      });
    } finally {
      setUpdatingRoleUid(null);
    }
  }

  async function loadUsersAndTokens() {
    setLoadingUsers(true);
    try {
      const [userList, tokenList] = await Promise.all([
        getAllUsers(profile?.schoolId),
        getAllParentViewTokens(profile?.schoolId),
      ]);
      setUsers(userList.filter((u) => u.role !== "dev"));
      setParentTokens(tokenList);
    } catch (err) {
      toast({
        variant: "destructive",
        title: "โหลดข้อมูลผู้ใช้ไม่สำเร็จ",
        description: err instanceof Error ? err.message : "กรุณาลองใหม่อีกครั้ง",
      });
    } finally {
      setLoadingUsers(false);
    }
  }

  const adminSchoolInfo = profile?.schoolId || profile?.schoolName
    ? {
        schoolId: profile.schoolId,
        schoolName: profile.schoolName,
        affiliation: profile.affiliation,
        secArea: profile.secArea,
        province: profile.province,
        district: profile.district,
        subDistrict: profile.subDistrict,
        postalCode: profile.postalCode,
      }
    : undefined;

  /* ---------------- Tab 1: Teacher Invites Handlers ---------------- */
  async function handleCreateInvite(e: React.FormEvent) {
    e.preventDefault();
    setCreatingInvite(true);
    try {
      if (inviteQuantity > 1) {
        const batch = await createTeacherInvitesBatch(inviteQuantity, {
          prefixNote: note.trim() || undefined,
          createdByUid: profile?.uid,
          createdByName: profile?.displayName || profile?.fullName,
          schoolInfo: adminSchoolInfo,
        });
        setLatestCode(batch[batch.length - 1]?.code || null);
        setNote("");
        setInviteQuantity(1);
        toast({
          title: `สร้างรหัสเชิญครูสำเร็จ ${batch.length} รหัส!`,
          description: `สามารถกดปุ่ม "แม่แบบ Excel ครู (พร้อมรหัส)" เพื่อดาวน์โหลดไฟล์ Excel ส่งต่อให้คุณครูได้ทันที`,
        });
      } else {
        const newInvite = await createTeacherInvite({
          note: note.trim() || undefined,
          createdByUid: profile?.uid,
          createdByName: profile?.displayName || profile?.fullName,
          schoolInfo: adminSchoolInfo,
        });
        setLatestCode(newInvite.code);
        setNote("");
        toast({
          title: "สร้างรหัสเชิญครูสำเร็จ",
          description: `รหัส: ${newInvite.code} สามารถคัดลอกและส่งให้ครูได้ทันที`,
        });
      }
    } catch (err) {
      toast({
        variant: "destructive",
        title: "สร้างรหัสไม่สำเร็จ",
        description: err instanceof Error ? err.message : "กรุณาลองใหม่อีกครั้ง",
      });
    } finally {
      setCreatingInvite(false);
    }
  }

  async function handleCopy(code: string) {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedCode(code);
      toast({
        title: "คัดลอกรหัสแล้ว",
        description: `คัดลอกรหัส ${code} ไปยังคลิปบอร์ดแล้ว`,
      });
      setTimeout(() => setCopiedCode(null), 2500);
    } catch {
      toast({
        variant: "destructive",
        title: "คัดลอกไม่สำเร็จ",
        description: "กรุณาคัดลอกด้วยตนเอง",
      });
    }
  }

  async function handleDeleteInvite(code: string) {
    if (!confirm(`คุณต้องการลบรหัส ${code} ใช่หรือไม่?`)) return;
    setDeletingCode(code);
    try {
      await deleteTeacherInvite(code);
      toast({
        title: "ลบรหัสเชิญแล้ว",
        description: `ลบรหัส ${code} สำเร็จ`,
      });
    } catch (err) {
      toast({
        variant: "destructive",
        title: "ลบรหัสไม่สำเร็จ",
        description: err instanceof Error ? err.message : "กรุณาลองใหม่อีกครั้ง",
      });
    } finally {
      setDeletingCode(null);
    }
  }

  /* ---------------- Teacher Excel Batch Invite Handlers ---------------- */
  async function handleTeacherExcelUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setTeacherExcelFileName(file.name);
    try {
      const rows = await parseExcelOrCsv(file);
      if (!rows || rows.length === 0) {
        throw new Error("ไม่พบข้อมูลในไฟล์ Excel ที่อัปโหลด");
      }
      setTeacherExcelRows(rows);
      toast({
        title: "อ่านไฟล์ Excel สำเร็จ",
        description: `พบรายชื่อครูทั้งหมด ${rows.length} รายการ`,
      });
    } catch (err) {
      toast({
        variant: "destructive",
        title: "อ่านไฟล์ไม่สำเร็จ",
        description: err instanceof Error ? err.message : "กรุณาตรวจสอบไฟล์",
      });
    }
  }

  async function handleGenerateTeacherCodesFromExcel() {
    if (!teacherExcelRows || teacherExcelRows.length === 0) return;
    setGeneratingTeacherCodes(true);
    try {
      const updatedRows: any[] = [];
      for (const row of teacherExcelRows) {
        const teacherName =
          row["ชื่อ-นามสกุล"] ||
          row["ชื่อครู"] ||
          row["ชื่อ"] ||
          row["fullName"] ||
          row["name"] ||
          "ครูผู้สอน";
        const subject = row["กลุ่มสาระ"] || row["วิชา"] || row["ตำแหน่ง"] || "";
        const noteStr = subject ? `${teacherName} (${subject})` : teacherName;

        const newInvite = await createTeacherInvite({
          note: noteStr,
          createdByUid: profile?.uid,
          createdByName: profile?.displayName || profile?.fullName,
          schoolInfo: adminSchoolInfo,
        });

        updatedRows.push({
          ...row,
          "รหัสลงทะเบียนบุคลากร (Teacher Invite Code)": newInvite.code,
        });
      }

      setTeacherExcelRows(updatedRows);
      const exportName = `รายชื่อครูพร้อมรหัสลงทะเบียน_${new Date().toISOString().slice(0, 10)}`;
      await exportToExcel(updatedRows, exportName, "รายชื่อครู");

      toast({
        title: "สร้างรหัสเชิญครูสำเร็จและดาวน์โหลดแล้ว!",
        description: `สร้างรหัสลงทะเบียนครูและบรรจุลงในไฟล์ Excel ${updatedRows.length} รายการเรียบร้อยแล้ว`,
      });
    } catch (err) {
      toast({
        variant: "destructive",
        title: "เกิดข้อผิดพลาดในการสร้างรหัส",
        description: err instanceof Error ? err.message : "กรุณาลองใหม่อีกครั้ง",
      });
    } finally {
      setGeneratingTeacherCodes(false);
    }
  }

  async function handleDownloadTeacherTemplate() {
    const origin = typeof window !== "undefined" ? window.location.origin : "";
    const availableInvites = invites.filter((i) => !i.isUsed);
    const targetInvites = availableInvites.length > 0 ? availableInvites : invites;

    if (targetInvites.length > 0) {
      const rows = targetInvites.map((inv, idx) => ({
        "ลำดับ": idx + 1,
        "รหัสลงทะเบียนครู (Invite Code)": inv.code,
        "สถานะรหัส": inv.isUsed ? "ใช้งานแล้ว" : "พร้อมใช้งาน",
        "ชื่อ-นามสกุลครู": inv.usedByName || inv.note || "",
        "กลุ่มสาระ / วิชาที่สอน": "",
        "เบอร์โทรศัพท์": "",
        "ลิงก์ลงทะเบียนสำหรับครู": `${origin}/register?code=${inv.code}`,
        "วันที่สร้าง": inv.createdAt ? new Date(inv.createdAt).toLocaleDateString("th-TH") : new Date().toLocaleDateString("th-TH"),
        "คำแนะนำสำหรับครู": `เข้าลิงก์ ${origin}/register แล้วกรอกรหัส ${inv.code} เพื่อสร้างบัญชีครู`,
      }));

      const exportName = `แม่แบบรายชื่อครู_พร้อมรหัสลงทะเบียน_${targetInvites.length}รหัส_${new Date().toISOString().slice(0, 10)}`;
      await exportToExcel(rows, exportName, "รหัสลงทะเบียนครู");

      toast({
        title: "ดาวน์โหลดแม่แบบ Excel พร้อมรหัสสำเร็จ!",
        description: `นำรหัสลงทะเบียนครู ${targetInvites.length} รหัส บรรจุลงในไฟล์ Excel เรียบร้อยแล้ว สามารถส่งต่อให้ครูได้ทันที`,
      });
      return;
    }

    // หากยังไม่มีรหัสในระบบเลย ระบบจะสร้างรหัสชุดเริ่มต้น 10 รหัสบรรจุลงใน Excel ให้อัตโนมัติ
    setCreatingInvite(true);
    try {
      toast({
        title: "กำลังเตรียมแม่แบบและสร้างรหัส...",
        description: "ระบบกำลังสร้างรหัสลงทะเบียนครู 10 รหัสบรรจุลงในไฟล์ Excel",
      });

      const newInvites = await createTeacherInvitesBatch(10, {
        prefixNote: "ครูท่านที่",
        createdByUid: profile?.uid,
        createdByName: profile?.displayName || profile?.fullName,
        schoolInfo: adminSchoolInfo,
      });

      const rows = newInvites.map((inv, idx) => ({
        "ลำดับ": idx + 1,
        "รหัสลงทะเบียนครู (Invite Code)": inv.code,
        "สถานะรหัส": "พร้อมใช้งาน",
        "ชื่อ-นามสกุลครู": "",
        "กลุ่มสาระ / วิชาที่สอน": "",
        "เบอร์โทรศัพท์": "",
        "ลิงก์ลงทะเบียนสำหรับครู": `${origin}/register?code=${inv.code}`,
        "วันที่สร้าง": new Date().toLocaleDateString("th-TH"),
        "คำแนะนำสำหรับครู": `เข้าลิงก์ ${origin}/register แล้วกรอกรหัส ${inv.code} เพื่อสร้างบัญชีครู`,
      }));

      const exportName = `แม่แบบรายชื่อครู_พร้อมรหัสลงทะเบียน_10รหัส_${new Date().toISOString().slice(0, 10)}`;
      await exportToExcel(rows, exportName, "รหัสลงทะเบียนครู");

      toast({
        title: "ดาวน์โหลดแม่แบบ Excel สำเร็จ!",
        description: "ระบบสร้างรหัสลงทะเบียนครู 10 รหัสพร้อมใช้งานและบรรจุลงในไฟล์เรียบร้อยแล้ว",
      });
    } catch (err) {
      toast({
        variant: "destructive",
        title: "ดาวน์โหลดแม่แบบไม่สำเร็จ",
        description: err instanceof Error ? err.message : "กรุณาลองใหม่อีกครั้ง",
      });
    } finally {
      setCreatingInvite(false);
    }
  }

  /* ---------------- Student Excel Batch Import & Class Setup Handlers ---------------- */
  async function handleStudentExcelUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setStudentExcelFileName(file.name);
    try {
      const rows = await parseExcelOrCsv(file);
      if (!rows || rows.length === 0) {
        throw new Error("ไม่พบข้อมูลในไฟล์ Excel ที่อัปโหลด");
      }
      setStudentExcelRows(rows);
      setStudentImportResult(null);
      toast({
        title: "อ่านไฟล์ Excel สำเร็จ",
        description: `พบข้อมูลนักเรียนทั้งหมด ${rows.length} คน`,
      });
    } catch (err) {
      toast({
        variant: "destructive",
        title: "อ่านไฟล์ไม่สำเร็จ",
        description: err instanceof Error ? err.message : "กรุณาตรวจสอบไฟล์",
      });
    }
  }

  async function handleExecuteStudentImport() {
    if (!studentExcelRows || studentExcelRows.length === 0) return;
    setImportingStudents(true);
    setImportProgress({ current: 0, total: studentExcelRows.length, percent: 0 });
    try {
      const mappedStudents: Array<{ studentId: string; fullName: string; gradeLevel: string }> = [];

      for (const row of studentExcelRows) {
        const rawId = (row["รหัสนักเรียน"] || row["studentId"] || row["ID"] || row["รหัส"] || "").toString().trim();
        const rawName = (row["ชื่อ-นามสกุล"] || row["ชื่อ"] || row["fullName"] || row["name"] || "").toString().trim();
        const rawGrade = (row["ระดับชั้น"] || row["ชั้นเรียน"] || row["ห้อง"] || row["grade"] || row["gradeLevel"] || "").toString().trim();

        if (rawId && rawName) {
          mappedStudents.push({
            studentId: rawId,
            fullName: rawName,
            gradeLevel: rawGrade,
          });
        }
      }

      if (mappedStudents.length === 0) {
        throw new Error("ไม่พบข้อมูลรหัสนักเรียนและชื่อ-นามสกุลในไฟล์ กรุณาตรวจสอบหัวตาราง");
      }

      const result = await bulkImportStudentsAndClasses(
        mappedStudents,
        profile?.uid || "admin",
        (current, total) => {
          setImportProgress({
            current,
            total,
            percent: Math.min(100, Math.round((current / total) * 100)),
          });
        },
        adminSchoolInfo,
      );
      setStudentImportResult(result);
      toast({
        title: "นำเข้านักเรียนและจัดห้องเรียนสำเร็จ!",
        description: `สร้างบัญชีนักเรียน ${result.createdStudents} คน และจัดสรร ${result.totalClasses} ห้องเรียนเรียบร้อยแล้ว`,
      });
      loadUsersAndTokens();
    } catch (err) {
      toast({
        variant: "destructive",
        title: "นำเข้าไม่สำเร็จ",
        description: err instanceof Error ? err.message : "เกิดข้อผิดพลาด",
      });
    } finally {
      setImportingStudents(false);
      setImportProgress(null);
    }
  }

  async function handleDownloadStudentTemplate() {
    const template = [
      {
        "รหัสนักเรียน": "67101",
        "ชื่อ-นามสกุล": "เด็กชายกิตติศักดิ์ พัฒนา",
        "ระดับชั้น": "ม.1/1",
      },
      {
        "รหัสนักเรียน": "67102",
        "ชื่อ-นามสกุล": "เด็กหญิงกัญญารัตน์ สดใส",
        "ระดับชั้น": "ม.1/1",
      },
      {
        "รหัสนักเรียน": "67103",
        "ชื่อ-นามสกุล": "เด็กชายธนากร เก่งกล้า",
        "ระดับชั้น": "ม.1/2",
      },
      {
        "รหัสนักเรียน": "67201",
        "ชื่อ-นามสกุล": "เด็กหญิงปาริฉัตร สมบูรณ์",
        "ระดับชั้น": "ป.4",
      },
    ];
    await exportToExcel(template, "แม่แบบรายชื่อนักเรียน_EduConnect360", "รายชื่อนักเรียน");
  }

  /* ---------------- Tab 2: Admin Whitelist Handlers ---------------- */
  async function handleAddAdmin(e: React.FormEvent) {
    e.preventDefault();
    const cleanEmail = newAdminEmail.trim().toLowerCase();
    if (!cleanEmail || !cleanEmail.includes("@")) {
      toast({
        variant: "destructive",
        title: "รูปแบบอีเมลไม่ถูกต้อง",
        description: "กรุณาระบุอีเมลที่ถูกต้อง",
      });
      return;
    }

    setAddingAdmin(true);
    try {
      await addAdminToWhitelist(
        cleanEmail,
        newAdminNote,
        {
          uid: profile?.uid || "",
          name: profile?.displayName || profile?.fullName || "Admin",
        },
        adminSchoolInfo,
      );
      setNewAdminEmail("");
      setNewAdminNote("");
      toast({
        title: "อนุมัติสิทธิ์แอดมินสำเร็จ",
        description: `เพิ่ม ${cleanEmail} เข้าสู่ระบบเรียบร้อย สามารถลงทะเบียนได้ทันที`,
      });
      loadWhitelist();
    } catch (err) {
      toast({
        variant: "destructive",
        title: "เพิ่มแอดมินไม่สำเร็จ",
        description: err instanceof Error ? err.message : "กรุณาลองใหม่อีกครั้ง",
      });
    } finally {
      setAddingAdmin(false);
    }
  }

  async function handleDeleteAdmin(email: string) {
    if (!confirm(`ต้องการยกเลิกสิทธิ์แอดมินของ ${email} ใช่หรือไม่?`)) return;
    setDeletingAdminEmail(email);
    try {
      await deleteAdminFromWhitelist(email);
      toast({
        title: "ยกเลิกสิทธิ์สำเร็จ",
        description: `ลบ ${email} ออกจากสิทธิ์แอดมินแล้ว`,
      });
      loadWhitelist();
    } catch (err) {
      toast({
        variant: "destructive",
        title: "ยกเลิกสิทธิ์ไม่สำเร็จ",
        description: err instanceof Error ? err.message : "กรุณาลองใหม่อีกครั้ง",
      });
    } finally {
      setDeletingAdminEmail(null);
    }
  }

  /* ---------------- Tab 3: Users & Parent Tokens Handlers ---------------- */
  async function handleDeleteUser(userId: string, userName: string) {
    const currentUid = profile?.id || profile?.uid || firebaseUser?.uid;
    if (userId === currentUid) {
      toast({
        variant: "destructive",
        title: "ไม่สามารถลบบัญชีของตนเองได้",
        description: "คุณกำลังเข้าสู่ระบบด้วยบัญชีนี้อยู่ ไม่สามารถลบผู้ดูแลระบบปัจจุบันได้",
      });
      return;
    }

    if (!confirm(`คุณแน่ใจหรือไม่ว่าต้องการลบผู้ใช้ "${userName}" ออกจากระบบ?`)) return;
    setDeletingUserId(userId);
    try {
      await deleteUserFromSystem(userId);
      toast({
        title: "ลบผู้ใช้สำเร็จ",
        description: `ลบ "${userName}" ออกจากฐานข้อมูลเรียบร้อยแล้ว`,
      });
      setUsers((prev) => prev.filter((u) => u.id !== userId));
    } catch (err) {
      toast({
        variant: "destructive",
        title: "ลบผู้ใช้ไม่สำเร็จ",
        description: err instanceof Error ? err.message : "กรุณาลองใหม่อีกครั้ง",
      });
    } finally {
      setDeletingUserId(null);
    }
  }

  async function handleToggleToken(token: string, currentStatus: boolean) {
    setTogglingToken(token);
    try {
      await toggleParentTokenStatus(token, !currentStatus);
      setParentTokens((prev) =>
        prev.map((t) => (t.token === token ? { ...t, isActive: !currentStatus } : t))
      );
      toast({
        title: "เปลี่ยนสถานะโทเค็นแล้ว",
        description: !currentStatus ? "เปิดใช้งานลิงก์ผู้ปกครองแล้ว" : "ปิดการเข้าถึงผ่านลิงก์แล้ว",
      });
    } catch (err) {
      toast({
        variant: "destructive",
        title: "เปลี่ยนสถานะไม่สำเร็จ",
        description: err instanceof Error ? err.message : "กรุณาลองใหม่อีกครั้ง",
      });
    } finally {
      setTogglingToken(null);
    }
  }

  async function handleResetToken(studentUid: string, studentName: string) {
    if (!confirm(`คุณต้องการรีเซ็ตและสร้างลิงก์ผู้ปกครองใหม่สำหรับ "${studentName}" หรือไม่? ระบบจะสำรองข้อมูลลิงก์เดิมเป็นไฟล์ .csv ลง Google Drive ก่อนรีเซ็ต`)) return;
    setResettingTokenForStudent(studentUid);
    try {
      const oldToken = parentTokenLookup.byUid.get(studentUid);
      const csv = buildCsvBackup(
        ["วันที่รีเซ็ต", "รหัสอ้างอิงนักเรียน", "ชื่อนักเรียน", "โทเค็นเดิม"],
        [[new Date().toISOString(), studentUid, studentName, oldToken?.token || "-"]],
      );
      const backupRes = await backupBeforeResetToDrive({
        schoolId: profile?.schoolId,
        role: profile?.role || "admin",
        subFolder: "โทเค็นผู้ปกครอง",
        filePrefix: "backup_parent_token_reset",
        content: csv,
        format: "csv",
      });
      const newToken = await resetParentViewToken(studentUid);
      toast({
        title: "รีเซ็ตลิงก์และสำรองข้อมูลสำเร็จ",
        description: backupRes.backedUpToDrive
          ? `สร้างลิงก์ใหม่ (${newToken.slice(0, 8)}...) และสำรอง ${backupRes.fileName} ลง Google Drive แล้ว`
          : `สร้างลิงก์ใหม่ (${newToken.slice(0, 8)}...) และดาวน์โหลดไฟล์สำรอง ${backupRes.fileName} แล้ว`,
      });
      await loadUsersAndTokens();
    } catch (err) {
      toast({
        variant: "destructive",
        title: "รีเซ็ตลิงก์ไม่สำเร็จ",
        description: err instanceof Error ? err.message : "กรุณาลองใหม่อีกครั้ง",
      });
    } finally {
      setResettingTokenForStudent(null);
    }
  }

  async function handleCopyParentLink(token: string) {
    const url = `${window.location.origin}/parent-view?token=${token}`;
    try {
      await navigator.clipboard.writeText(url);
      toast({
        title: "คัดลอกลิงก์ผู้ปกครองแล้ว",
        description: url,
      });
    } catch {
      toast({
        variant: "destructive",
        title: "คัดลอกไม่สำเร็จ",
        description: "กรุณาคัดลอกด้วยตนเอง",
      });
    }
  }

  // Filtered lists
  const filteredInvites = invites.filter((inv) => {
    const matchesSearch =
      inv.code.toLowerCase().includes(inviteSearch.toLowerCase()) ||
      (inv.note && inv.note.toLowerCase().includes(inviteSearch.toLowerCase())) ||
      (inv.usedByName && inv.usedByName.toLowerCase().includes(inviteSearch.toLowerCase()));
    if (!matchesSearch) return false;
    if (inviteFilter === "unused") return !inv.isUsed;
    if (inviteFilter === "used") return inv.isUsed;
    return true;
  });

  const { studentCount, teacherCount, adminCount } = useMemo(() => {
    let stu = 0;
    let tch = 0;
    let adm = 0;
    for (const u of users) {
      if (u.role === "student") stu++;
      else if (u.role === "teacher") tch++;
      else if (u.role === "admin") adm++;
    }
    return { studentCount: stu, teacherCount: tch, adminCount: adm };
  }, [users]);

  const parentTokenLookup = useMemo(() => {
    const byUid = new Map<string, ParentViewToken>();
    const byToken = new Map<string, ParentViewToken>();
    for (const pt of parentTokens) {
      if (pt.studentUid) byUid.set(pt.studentUid, pt);
      if (pt.token) byToken.set(pt.token, pt);
    }
    return { byUid, byToken };
  }, [parentTokens]);

  const filteredUsers = useMemo(() => {
    const query = deferredUserSearch.trim().toLowerCase();
    return users.filter((u) => {
      if (userRoleFilter !== "all" && u.role !== userRoleFilter) return false;
      if (!query) return true;
      const nameMatch = (u.fullName || u.displayName || "").toLowerCase().includes(query);
      const emailMatch = (u.email || "").toLowerCase().includes(query);
      const studentIdMatch = (u.studentId || "").toLowerCase().includes(query);
      const roomMatch =
        (u.gradeLevel || "").toLowerCase().includes(query) ||
        (u.advisorRoom || "").toLowerCase().includes(query);
      return nameMatch || emailMatch || studentIdMatch || roomMatch;
    });
  }, [users, deferredUserSearch, userRoleFilter]);

  useEffect(() => {
    setUserPage(1);
  }, [deferredUserSearch, userRoleFilter, usersPerPage]);

  const totalUserPages = Math.max(1, Math.ceil(filteredUsers.length / usersPerPage));
  const safeUserPage = Math.min(userPage, totalUserPages);
  const paginatedUsers = useMemo(() => {
    const start = (safeUserPage - 1) * usersPerPage;
    return filteredUsers.slice(start, start + usersPerPage);
  }, [filteredUsers, safeUserPage, usersPerPage]);

  const unusedCount = invites.filter((i) => !i.isUsed).length;
  const usedCount = invites.filter((i) => i.isUsed).length;

  return (
    <div className="min-h-[100dvh] bg-background text-foreground pb-16 admin-surface font-sans overflow-x-clip">
      {/* Top Navigation */}
      <header className="sticky top-0 z-30 nav-frosted">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-primary flex items-center justify-center text-primary-foreground shadow-xs shrink-0">
              <i className="fa-solid fa-shield-halved text-base" />
            </div>
            <div className="min-w-0">
              <h1 className="font-bold text-foreground leading-tight text-sm sm:text-base truncate flex items-center gap-2">
                <span>{isDev ? "แผงควบคุม Developer (Superadmin)" : "แผงควบคุมผู้ดูแลระบบสถานศึกษา"}</span>
                {isDev && (
                  <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-indigo-600 text-white uppercase tracking-wider">
                    DEV
                  </span>
                )}
              </h1>
              <p className="text-xs text-muted-foreground hidden sm:block truncate">
                {isDev
                  ? "สิทธิ์สูงสุด: จัดการยศ Developer / Admin และควบคุมทุกสถานศึกษาในระบบ"
                  : "จัดการบุคลากร ตารางเรียน นักเรียน และฝ่าย AI ประจำโรงเรียน"}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <span className="hidden lg:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium bg-muted text-muted-foreground border border-border">
              <i className="fa-solid fa-user-shield text-primary text-[11px]" />
              <span className="max-w-[180px] truncate">{profile?.email || firebaseUser?.email || "Admin"}</span>
            </span>

            <button
              type="button"
              onClick={toggleTheme}
              className="h-9 w-9 rounded-lg border border-border bg-card hover:bg-muted text-muted-foreground hover:text-foreground transition-colors duration-150 inline-flex items-center justify-center cursor-pointer"
              title={isDark ? "สลับเป็นโหมดสว่าง" : "สลับเป็นโหมดมืด"}
              aria-label={isDark ? "สลับเป็นโหมดสว่าง" : "สลับเป็นโหมดมืด"}
            >
              <i className={`fa-solid ${isDark ? "fa-sun" : "fa-moon"} text-xs`} />
            </button>

            <button
              type="button"
              onClick={() => setShowContactModal(true)}
              className="h-9 px-3 rounded-lg border border-border bg-card hover:bg-muted text-foreground text-xs font-semibold inline-flex items-center gap-1.5 transition-colors duration-150 cursor-pointer"
              title="แก้ไขข้อมูลติดต่อคุณครู"
            >
              <i className="fa-solid fa-address-card text-primary" />
              <span className="hidden md:inline">ข้อมูลติดต่อครู</span>
            </button>

            <Link
              href="/teacher"
              className="h-9 px-3.5 rounded-lg bg-primary hover:bg-primary/90 text-primary-foreground text-xs font-semibold shadow-2xs inline-flex items-center gap-1.5 transition-colors duration-150"
              title="เข้าสู่ระบบการเรียนการสอน"
            >
              <i className="fa-solid fa-chalkboard-user" />
              <span className="hidden sm:inline">โหมดการสอน</span>
            </Link>

            <button
              type="button"
              onClick={logout}
              className="h-9 w-9 sm:w-auto sm:px-3 rounded-lg border border-border bg-card hover:bg-muted text-muted-foreground hover:text-foreground text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors duration-150 cursor-pointer"
              title="ออกจากระบบ"
            >
              <i className="fa-solid fa-right-from-bracket" />
              <span className="hidden xl:inline">ออก</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Container */}
      <main className="max-w-6xl mx-auto px-4 sm:px-6 pt-6 space-y-6">
        {/* School Context & Teaching Shortcuts Bar */}
        <section
          aria-label="ข้อมูลสถานศึกษาและทางลัดระบบการเรียนการสอน"
          className="bg-card border border-border rounded-xl p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 shadow-2xs"
        >
          <div className="flex items-start sm:items-center gap-3.5">
            <div className="w-10 h-10 rounded-lg bg-primary/10 text-primary flex items-center justify-center shrink-0">
              <i className="fa-solid fa-school text-lg" />
            </div>
            <div className="space-y-1">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="font-bold text-foreground text-sm sm:text-base">
                  {profile?.schoolName || "ระบบบริหารจัดการสถานศึกษา"}
                </h2>
                {(profile?.subDistrict || profile?.district || profile?.province) && (
                  <span className="px-2.5 py-0.5 rounded-md text-xs font-medium bg-secondary text-secondary-foreground border border-border">
                    {[
                      profile.subDistrict ? `ต.${profile.subDistrict}` : "",
                      profile.district ? `อ.${profile.district}` : "",
                      profile.province ? `จ.${profile.province}` : "",
                    ]
                      .filter(Boolean)
                      .join(" ")}
                  </span>
                )}
              </div>
              <p className="text-xs text-muted-foreground">
                ทางลัดเข้าใช้งานห้องเรียน เช็คชื่อ มอบหมายงาน อนุมัติใบลา และผู้ช่วย AI ประจำฝ่ายบริหาร
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/teacher"
              className="h-9 px-3 rounded-lg bg-background border border-border hover:bg-muted text-foreground text-xs font-semibold transition-colors duration-150 inline-flex items-center gap-1.5"
            >
              <i className="fa-solid fa-chalkboard text-primary" /> ห้องเรียนทั้งหมด
            </Link>
            <Link
              href="/teacher/leave-requests"
              className="h-9 px-3 rounded-lg bg-background border border-border hover:bg-muted text-foreground text-xs font-semibold transition-colors duration-150 inline-flex items-center gap-1.5"
            >
              <i className="fa-solid fa-file-signature text-primary" /> ตรวจสอบใบลา
            </Link>
            <Link
              href="/teacher/ai-assistant"
              className="h-9 px-3 rounded-lg bg-background border border-border hover:bg-muted text-foreground text-xs font-semibold transition-colors duration-150 inline-flex items-center gap-1.5"
            >
              <i className="fa-solid fa-layer-group text-primary" /> ผู้ช่วย AI 4 ฝ่าย
            </Link>
            <button
              type="button"
              onClick={() => setShowCreateClassModal(true)}
              className="h-9 px-3.5 rounded-lg bg-primary hover:bg-primary/90 text-primary-foreground text-xs font-semibold transition-colors duration-150 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <i className="fa-solid fa-plus" /> สร้างห้องเรียนใหม่
            </button>
          </div>
        </section>

        {/* Responsive Scrollable Navigation Tabs */}
        <div
          role="tablist"
          aria-label="หมวดหมู่การตั้งค่าระบบโรงเรียน"
          className="flex items-center border-b border-border bg-card rounded-t-xl px-2 pt-1.5 overflow-x-auto whitespace-nowrap"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "invites"}
            onClick={() => setActiveTab("invites")}
            className={`inline-flex items-center gap-2 px-4 py-3 text-xs sm:text-sm font-medium border-b-2 transition-colors duration-150 shrink-0 cursor-pointer ${
              activeTab === "invites"
                ? "border-primary text-primary font-semibold"
                : "border-transparent text-muted-foreground hover:text-foreground"
            }`}
          >
            <i className="fa-solid fa-ticket" />
            <span>รหัสลงทะเบียนครู</span>
            <span className="px-1.5 py-0.5 text-xs rounded-md bg-muted text-muted-foreground font-semibold">
              {invites.length}
            </span>
          </button>

          {isDev && (
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "whitelist"}
              onClick={() => setActiveTab("whitelist")}
              className={`inline-flex items-center gap-2 px-4 py-3 text-xs sm:text-sm font-medium border-b-2 transition-colors duration-150 shrink-0 cursor-pointer ${
                activeTab === "whitelist"
                  ? "border-indigo-600 text-indigo-700 dark:text-indigo-400 font-semibold"
                  : "border-transparent text-muted-foreground hover:text-foreground"
              }`}
            >
              <i className="fa-solid fa-crown text-indigo-600" />
              <span>จัดการยศ Dev / Admin</span>
              {allSystemUsers.filter((u) => u.role === "admin" || u.role === "dev").length > 0 && (
                <span className="px-1.5 py-0.5 text-xs rounded-md bg-indigo-50 text-indigo-700 border border-indigo-200 font-semibold">
                  {allSystemUsers.filter((u) => u.role === "admin" || u.role === "dev").length}
                </span>
              )}
            </button>
          )}

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "users"}
            onClick={() => setActiveTab("users")}
            className={`inline-flex items-center gap-2 px-4 py-3 text-xs sm:text-sm font-medium border-b-2 transition-colors duration-150 shrink-0 cursor-pointer ${
              activeTab === "users"
                ? "border-primary text-primary font-semibold"
                : "border-transparent text-muted-foreground hover:text-foreground"
            }`}
          >
            <i className="fa-solid fa-users" />
            <span>ผู้ใช้งานและโทเค็น</span>
            {users.length > 0 && (
              <span className="px-1.5 py-0.5 text-xs rounded-md bg-muted text-muted-foreground font-semibold">
                {users.length}
              </span>
            )}
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "schedules"}
            onClick={() => setActiveTab("schedules")}
            className={`inline-flex items-center gap-2 px-4 py-3 text-xs sm:text-sm font-medium border-b-2 transition-colors duration-150 shrink-0 cursor-pointer ${
              activeTab === "schedules"
                ? "border-primary text-primary font-semibold"
                : "border-transparent text-muted-foreground hover:text-foreground"
            }`}
          >
            <i className="fa-solid fa-calendar-days" />
            <span>ตารางเรียน (ม.1–ม.6)</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "classes"}
            onClick={() => setActiveTab("classes")}
            className={`inline-flex items-center gap-2 px-4 py-3 text-xs sm:text-sm font-medium border-b-2 transition-colors duration-150 shrink-0 cursor-pointer ${
              activeTab === "classes"
                ? "border-primary text-primary font-semibold"
                : "border-transparent text-muted-foreground hover:text-foreground"
            }`}
          >
            <i className="fa-solid fa-chalkboard-user" />
            <span>ห้องเรียน &amp; ครูที่ปรึกษา</span>
            {schoolClasses.length > 0 && (
              <span className="px-1.5 py-0.5 text-xs rounded-md bg-muted text-muted-foreground font-semibold">
                {schoolClasses.length}
              </span>
            )}
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "import-students"}
            onClick={() => setActiveTab("import-students")}
            className={`inline-flex items-center gap-2 px-4 py-3 text-xs sm:text-sm font-medium border-b-2 transition-colors duration-150 shrink-0 cursor-pointer ${
              activeTab === "import-students"
                ? "border-primary text-primary font-semibold"
                : "border-transparent text-muted-foreground hover:text-foreground"
            }`}
          >
            <i className="fa-solid fa-file-excel" />
            <span>นำเข้ารายชื่อนักเรียน (Excel)</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "langmind"}
            onClick={() => setActiveTab("langmind")}
            className={`inline-flex items-center gap-2 px-4 py-3 text-xs sm:text-sm font-medium border-b-2 transition-colors duration-150 shrink-0 cursor-pointer ${
              activeTab === "langmind"
                ? "border-primary text-primary font-semibold"
                : "border-transparent text-muted-foreground hover:text-foreground"
            }`}
          >
            <i className="fa-solid fa-layer-group" />
            <span>ตั้งค่าฝ่าย AI &amp; LINE</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "drive"}
            onClick={() => setActiveTab("drive")}
            className={`inline-flex items-center gap-2 px-4 py-3 text-xs sm:text-sm font-medium border-b-2 transition-colors duration-150 shrink-0 cursor-pointer ${
              activeTab === "drive"
                ? "border-primary text-primary font-semibold"
                : "border-transparent text-muted-foreground hover:text-foreground"
            }`}
          >
            <i className="fa-brands fa-google-drive" />
            <span>พื้นที่เก็บข้อมูล (Drive)</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "grades-promotion"}
            onClick={() => setActiveTab("grades-promotion")}
            className={`inline-flex items-center gap-2 px-4 py-3 text-xs sm:text-sm font-medium border-b-2 transition-colors duration-150 shrink-0 cursor-pointer ${
              activeTab === "grades-promotion"
                ? "border-primary text-primary font-semibold"
                : "border-transparent text-muted-foreground hover:text-foreground"
            }`}
          >
            <i className="fa-solid fa-graduation-cap" />
            <span>จัดการเกรด & เลื่อนชั้น</span>
          </button>
        </div>

        {/* Substitute Homeroom Check-In Alerts & Stats (Resettable by Admin) */}
        <AdminSubstituteAlertsCard />

        {/* TAB 1: TEACHER INVITES */}
        {activeTab === "invites" && (
          <div className="space-y-6">
            {/* Generator Card */}
            <div className="bg-white rounded-2xl border border-slate-200/80 p-6 shadow-sm">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div>
                  <h2 className="text-lg font-semibold text-slate-900 flex items-center gap-2">
                    <i className="fa-solid fa-plus-circle text-emerald-600" />
                    สร้างรหัสลงทะเบียนครูใหม่
                  </h2>
                  <p className="text-xs text-slate-500 mt-1">
                    รหัสจะอยู่ในรูปแบบ <code className="text-emerald-700 font-mono bg-emerald-50 px-1 py-0.5 rounded">TCH-XXXX-XX</code> ใช้งานได้เพียง 1 ครั้งต่อ 1 บัญชี
                  </p>
                </div>
                <form onSubmit={handleCreateInvite} className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 w-full md:w-auto">
                  <div className="flex items-center gap-1.5 bg-slate-50 border border-slate-200 px-2.5 py-1.5 rounded-xl">
                    <span className="text-xs font-semibold text-slate-500 shrink-0">จำนวน:</span>
                    <input
                      type="number"
                      min={1}
                      max={100}
                      value={inviteQuantity}
                      onChange={(e) => setInviteQuantity(Math.max(1, Math.min(100, parseInt(e.target.value) || 1)))}
                      className="w-14 px-1 py-0.5 text-sm text-center font-bold font-mono rounded bg-white border border-slate-200 focus:outline-none focus:ring-1 focus:ring-emerald-500"
                    />
                    <span className="text-xs text-slate-400">รหัส</span>
                  </div>
                  <input
                    type="text"
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    placeholder="บันทึกช่วยจำ (เช่น กลุ่มสาระวิทย์ หรือเว้นว่าง)"
                    className="px-3.5 py-2 text-sm rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 min-w-[220px]"
                  />
                  <button
                    type="submit"
                    disabled={creatingInvite}
                    className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-medium text-sm transition shadow-sm shadow-emerald-600/20 disabled:opacity-50 flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap"
                  >
                    {creatingInvite ? (
                      <>
                        <i className="fa-solid fa-circle-notch fa-spin text-xs" />
                        กำลังสร้าง...
                      </>
                    ) : (
                      <>
                        <i className="fa-solid fa-key" />
                        {inviteQuantity > 1 ? `สร้าง ${inviteQuantity} รหัส` : "สร้างรหัสใหม่"}
                      </>
                    )}
                  </button>
                </form>
              </div>

              <div className="mt-3 pt-3 border-t border-slate-100 flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
                <span className="mr-1">เลือกจำนวนด่วน:</span>
                {[1, 5, 10, 20, 50, 100].map((qty) => (
                  <button
                    key={qty}
                    type="button"
                    onClick={() => setInviteQuantity(qty)}
                    className={`px-2.5 py-1 rounded-lg border font-mono transition cursor-pointer ${
                      inviteQuantity === qty
                        ? "bg-emerald-100 border-emerald-300 text-emerald-800 font-bold"
                        : "bg-slate-50 border-slate-200 hover:bg-slate-100 text-slate-700"
                    }`}
                  >
                    +{qty} รหัส
                  </button>
                ))}
              </div>

              {latestCode && (
                <div className="mt-4 p-4 rounded-xl bg-emerald-50/70 border border-emerald-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 animate-in fade-in">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-lg bg-emerald-600 text-white flex items-center justify-center">
                      <i className="fa-solid fa-check" />
                    </div>
                    <div>
                      <p className="text-xs font-medium text-emerald-800">รหัสล่าสุดที่สร้างสำเร็จ</p>
                      <p className="text-xl font-bold font-mono tracking-wider text-emerald-950">{latestCode}</p>
                    </div>
                  </div>
                  <button
                    onClick={() => handleCopy(latestCode)}
                    className="px-4 py-2 rounded-lg bg-white border border-emerald-300 text-emerald-700 hover:bg-emerald-100/50 text-xs font-semibold transition flex items-center justify-center gap-2"
                  >
                    <i className="fa-solid fa-copy" />
                    {copiedCode === latestCode ? "คัดลอกแล้ว!" : "คัดลอกรหัส"}
                  </button>
                </div>
              )}
            </div>

            {/* Teacher Batch Excel Card */}
            <div className="bg-white rounded-2xl border border-slate-200/80 p-6 shadow-sm">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div>
                  <h2 className="text-base font-bold text-slate-800 flex items-center gap-2">
                    <span className="w-7 h-7 rounded-lg bg-teal-100 text-teal-700 flex items-center justify-center text-xs">
                      <i className="fa-solid fa-file-excel" />
                    </span>
                    แนบไฟล์ Excel ครู &amp; เจนรหัสลงทะเบียน (Teacher Invite Code)
                  </h2>
                  <p className="text-xs text-slate-500 mt-1">
                    อัปโหลดรายชื่อครูจาก Excel ระบบจะสร้างรหัสลงทะเบียนบุคลากร และบันทึกรหัสลงในคอลัมน์ของไฟล์ให้ทันที
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleDownloadTeacherTemplate}
                    className="px-3.5 py-2 rounded-xl border border-teal-200 bg-teal-50 hover:bg-teal-100 text-teal-800 text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer shadow-xs"
                    title="ดาวน์โหลดแม่แบบ Excel พร้อมรหัสลงทะเบียนครูที่มีอยู่ เพื่อนำไปส่งให้ครูหลายๆ คนได้ทันที"
                  >
                    <i className="fa-solid fa-file-excel text-teal-600" /> แม่แบบ Excel ครู (พร้อมรหัส)
                  </button>
                  <button
                    type="button"
                    onClick={() => fileInputTeacherRef.current?.click()}
                    className="px-4 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold flex items-center gap-1.5 shadow-sm transition"
                  >
                    <i className="fa-solid fa-upload" /> แนบไฟล์ Excel ครู
                  </button>
                  <input
                    type="file"
                    ref={fileInputTeacherRef}
                    onChange={handleTeacherExcelUpload}
                    accept=".xlsx,.xls,.csv"
                    className="hidden"
                  />
                </div>
              </div>

              {teacherExcelRows.length > 0 && (
                <div className="mt-4 pt-4 border-t border-slate-100 animate-in fade-in space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <span className="text-xs text-slate-600">
                      ตรวจพบรายชื่อครู <strong>{teacherExcelRows.length}</strong> ท่าน จากไฟล์ <span className="font-mono text-teal-700 font-semibold">{teacherExcelFileName}</span>
                    </span>
                    <button
                      type="button"
                      onClick={handleGenerateTeacherCodesFromExcel}
                      disabled={generatingTeacherCodes}
                      className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-2 shadow-sm transition disabled:opacity-50"
                    >
                      {generatingTeacherCodes ? (
                        <>
                          <i className="fa-solid fa-circle-notch fa-spin" /> กำลังเจนรหัสลงทะเบียนและบันทึกลง Excel...
                        </>
                      ) : (
                        <>
                          <i className="fa-solid fa-wand-magic-sparkles" /> กดเจนรหัสมาใส่ในรายชื่อของครูใน Excel
                        </>
                      )}
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* List & Filter Card */}
            <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm overflow-hidden">
              <div className="p-4 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-semibold text-slate-800">รายการรหัสทั้งหมด</span>
                  <span className="text-xs text-slate-400">({invites.length} รายการ)</span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative">
                    <i className="fa-solid fa-search absolute left-3 top-2.5 text-xs text-slate-400" />
                    <input
                      type="text"
                      value={inviteSearch}
                      onChange={(e) => setInviteSearch(e.target.value)}
                      placeholder="ค้นหารหัส / บันทึก..."
                      className="pl-8 pr-3 py-1.5 text-xs rounded-lg border border-slate-200 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
                    />
                  </div>
                  <div className="flex rounded-lg border border-slate-200 p-0.5 bg-slate-50 text-xs">
                    <button
                      onClick={() => setInviteFilter("all")}
                      className={`px-2.5 py-1 rounded-md transition ${inviteFilter === "all" ? "bg-white font-semibold text-slate-900 shadow-sm" : "text-slate-600"}`}
                    >
                      ทั้งหมด ({invites.length})
                    </button>
                    <button
                      onClick={() => setInviteFilter("unused")}
                      className={`px-2.5 py-1 rounded-md transition ${inviteFilter === "unused" ? "bg-white font-semibold text-emerald-700 shadow-sm" : "text-slate-600"}`}
                    >
                      ยังไม่ใช้ ({unusedCount})
                    </button>
                    <button
                      onClick={() => setInviteFilter("used")}
                      className={`px-2.5 py-1 rounded-md transition ${inviteFilter === "used" ? "bg-white font-semibold text-slate-700 shadow-sm" : "text-slate-600"}`}
                    >
                      ใช้แล้ว ({usedCount})
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={handleDownloadTeacherTemplate}
                    className="px-3 py-1.5 rounded-lg border border-teal-200 bg-teal-50 hover:bg-teal-100 text-teal-800 text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer"
                    title="ส่งออกรหัสลงทะเบียนครูทั้งหมดลงไฟล์ Excel"
                  >
                    <i className="fa-solid fa-file-excel text-teal-600" />
                    <span>ส่งออก Excel ({invites.length})</span>
                  </button>
                </div>
              </div>

              {loadingInvites ? (
                <div className="p-12 text-center text-slate-400 text-sm">
                  <i className="fa-solid fa-circle-notch fa-spin mr-2" /> กำลังโหลดข้อมูล...
                </div>
              ) : filteredInvites.length === 0 ? (
                <div className="p-12 text-center text-slate-400 text-sm">
                  <i className="fa-solid fa-inbox text-3xl mb-2 text-slate-300 block" />
                  ไม่พบรหัสเชิญตามเงื่อนไข
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50/70 border-b border-slate-200 text-slate-500 uppercase tracking-wider font-semibold">
                      <tr>
                        <th className="py-3 px-4">รหัส (Invite Code)</th>
                        <th className="py-3 px-4">สถานะ</th>
                        <th className="py-3 px-4">บันทึกช่วยจำ</th>
                        <th className="py-3 px-4">ผู้ใช้งาน</th>
                        <th className="py-3 px-4">วันที่สร้าง</th>
                        <th className="py-3 px-4 text-right">การจัดการ</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-slate-700">
                      {filteredInvites.map((inv) => (
                        <tr key={inv.code} className="hover:bg-slate-50/60 transition">
                          <td className="py-3 px-4 font-mono font-bold text-slate-900 tracking-wider">
                            <span className="bg-slate-100 px-2 py-0.5 rounded border border-slate-200">
                              {inv.code}
                            </span>
                          </td>
                          <td className="py-3 px-4">
                            {inv.isUsed ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-slate-600 bg-slate-100 border border-slate-200 font-medium">
                                <span className="w-1.5 h-1.5 rounded-full bg-slate-400" /> ใช้แล้ว
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-emerald-700 bg-emerald-50 border border-emerald-200 font-medium">
                                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" /> พร้อมใช้งาน
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-4 text-slate-600 max-w-[200px] truncate">
                            {inv.note || "-"}
                          </td>
                          <td className="py-3 px-4">
                            {inv.usedByName ? (
                              <div>
                                <p className="font-medium text-slate-900">{inv.usedByName}</p>
                                <p className="text-[10px] text-slate-400">
                                  {inv.usedAt ? new Date(inv.usedAt).toLocaleDateString("th-TH") : ""}
                                </p>
                              </div>
                            ) : (
                              <span className="text-slate-400">-</span>
                            )}
                          </td>
                          <td className="py-3 px-4 text-slate-500">
                            {inv.createdAt ? new Date(inv.createdAt).toLocaleDateString("th-TH") : "-"}
                          </td>
                          <td className="py-3 px-4 text-right space-x-1">
                            {!inv.isUsed && (
                              <button
                                onClick={() => handleCopy(inv.code)}
                                title="คัดลอกรหัส"
                                className="px-2.5 py-1 rounded bg-slate-100 hover:bg-slate-200 text-slate-700 font-medium transition"
                              >
                                <i className="fa-solid fa-copy mr-1" />
                                {copiedCode === inv.code ? "คัดลอกแล้ว" : "คัดลอก"}
                              </button>
                            )}
                            <button
                              onClick={() => handleDeleteInvite(inv.code)}
                              disabled={deletingCode === inv.code}
                              title="ลบรหัส"
                              className="px-2 py-1 rounded bg-rose-50 hover:bg-rose-100 text-rose-600 transition disabled:opacity-50"
                            >
                              <i className="fa-solid fa-trash-can" />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 2: DEVELOPER SUPERADMIN DASHBOARD (Dev Only) */}
        {isDev && activeTab === "whitelist" && (() => {
          const devCount = allSystemUsers.filter((u) => u.role === "dev").length;
          const adminCount = allSystemUsers.filter((u) => u.role === "admin").length;
          const teacherCount = allSystemUsers.filter((u) => u.role === "teacher").length;
          const studentCount = allSystemUsers.filter((u) => u.role === "student").length;
          const q = devUserSearch.trim().toLowerCase();
          const filteredDevUsers = allSystemUsers.filter((u) => {
            if (devRoleFilter !== "all" && u.role !== devRoleFilter) return false;
            if (!q) return true;
            return (
              (u.fullName || "").toLowerCase().includes(q) ||
              (u.displayName || "").toLowerCase().includes(q) ||
              (u.email || "").toLowerCase().includes(q) ||
              (u.schoolName || "").toLowerCase().includes(q)
            );
          });

          return (
          <div className="space-y-6">
            {/* Developer Overview Stats */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="bg-white rounded-2xl border border-indigo-200 p-4 shadow-sm">
                <p className="text-xs font-semibold text-indigo-600 flex items-center gap-1.5">
                  <i className="fa-solid fa-crown" /> Developer (สูงสุด)
                </p>
                <p className="text-2xl font-extrabold text-slate-900 mt-1">{devCount}</p>
              </div>
              <div className="bg-white rounded-2xl border border-purple-200 p-4 shadow-sm">
                <p className="text-xs font-semibold text-purple-600 flex items-center gap-1.5">
                  <i className="fa-solid fa-shield-halved" /> ผู้ดูแลสถานศึกษา (Admin)
                </p>
                <p className="text-2xl font-extrabold text-slate-900 mt-1">{adminCount}</p>
              </div>
              <div className="bg-white rounded-2xl border border-teal-200 p-4 shadow-sm">
                <p className="text-xs font-semibold text-teal-600 flex items-center gap-1.5">
                  <i className="fa-solid fa-chalkboard-user" /> คุณครูทั้งระบบ
                </p>
                <p className="text-2xl font-extrabold text-slate-900 mt-1">{teacherCount}</p>
              </div>
              <div className="bg-white rounded-2xl border border-emerald-200 p-4 shadow-sm">
                <p className="text-xs font-semibold text-emerald-600 flex items-center gap-1.5">
                  <i className="fa-solid fa-user-graduate" /> นักเรียนทั้งระบบ
                </p>
                <p className="text-2xl font-extrabold text-slate-900 mt-1">{studentCount}</p>
              </div>
            </div>

            {/* Role Management Table (All Users across All Schools) */}
            <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm overflow-hidden">
              <div className="p-4 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm sm:text-base font-bold text-slate-900 flex items-center gap-2">
                    <i className="fa-solid fa-user-gear text-indigo-600" />
                    จัดการยศผู้ใช้งานทั้งระบบ (มอบสิทธิ์ Admin / Dev)
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    สามารถแต่งตั้งหรือเปลี่ยนยศผู้ใช้ระหว่าง Developer, Admin, คุณครู และนักเรียนได้ทันที
                  </p>
                </div>
                <button
                  onClick={loadWhitelist}
                  className="text-xs text-slate-500 hover:text-indigo-600 flex items-center gap-1 transition cursor-pointer w-fit"
                >
                  <i className="fa-solid fa-rotate-right" /> รีเฟรชข้อมูล
                </button>
              </div>

              <div className="p-4 border-b border-slate-100 bg-slate-50/50 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
                <input
                  type="text"
                  value={devUserSearch}
                  onChange={(e) => setDevUserSearch(e.target.value)}
                  placeholder="ค้นหาชื่อ, อีเมล หรือชื่อโรงเรียน..."
                  className="flex-1 px-3.5 py-2 text-xs rounded-xl border border-slate-200 bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                />
                <div className="flex items-center gap-1.5 flex-wrap">
                  {(
                    [
                      { id: "all", label: `ทั้งหมด (${allSystemUsers.length})` },
                      { id: "dev", label: `Dev (${devCount})` },
                      { id: "admin", label: `Admin (${adminCount})` },
                      { id: "teacher", label: `ครู (${teacherCount})` },
                    ] as const
                  ).map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setDevRoleFilter(f.id)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
                        devRoleFilter === f.id
                          ? "bg-indigo-600 text-white shadow-xs"
                          : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-100"
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              </div>

              {loadingWhitelist ? (
                <div className="p-10 text-center text-slate-400 text-sm">
                  <i className="fa-solid fa-circle-notch fa-spin mr-2" /> กำลังโหลดรายชื่อผู้ใช้ทั้งระบบ...
                </div>
              ) : filteredDevUsers.length === 0 ? (
                <div className="p-10 text-center text-slate-400 text-sm">
                  ไม่พบผู้ใช้งานที่ตรงกับเงื่อนไข
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50/70 border-b border-slate-200 text-slate-500 uppercase tracking-wider font-semibold">
                      <tr>
                        <th className="py-3 px-4">ชื่อ-นามสกุล</th>
                        <th className="py-3 px-4">อีเมล</th>
                        <th className="py-3 px-4">สถานศึกษา</th>
                        <th className="py-3 px-4">ยศปัจจุบัน</th>
                        <th className="py-3 px-4 text-right">เปลี่ยนยศ (เฉพาะ Dev)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-slate-700">
                      {filteredDevUsers.slice(0, 100).map((u) => {
                        const isSelf = u.id === (profile?.id || profile?.uid);
                        return (
                          <tr key={u.id} className="hover:bg-slate-50/60 transition">
                            <td className="py-3 px-4 font-semibold text-slate-900">
                              {u.fullName || u.displayName || "ไม่มีชื่อ"}
                              {isSelf && (
                                <span className="ml-1.5 px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 text-[10px] font-bold">
                                  คุณ
                                </span>
                              )}
                            </td>
                            <td className="py-3 px-4 font-medium text-slate-700">
                              {u.email || "-"}
                            </td>
                            <td className="py-3 px-4 text-slate-600">
                              {u.schoolName || u.schoolId || "-"}
                            </td>
                            <td className="py-3 px-4">
                              {u.role === "dev" ? (
                                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-indigo-800 bg-indigo-100 border border-indigo-300 font-bold">
                                  <i className="fa-solid fa-crown text-[10px]" /> Developer
                                </span>
                              ) : u.role === "admin" ? (
                                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-purple-700 bg-purple-50 border border-purple-200 font-semibold">
                                  <i className="fa-solid fa-shield-halved text-[10px]" /> Admin
                                </span>
                              ) : u.role === "teacher" ? (
                                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-teal-700 bg-teal-50 border border-teal-200 font-medium">
                                  คุณครู
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-slate-600 bg-slate-100 border border-slate-200 font-medium">
                                  {u.role === "student" ? "นักเรียน" : u.role}
                                </span>
                              )}
                            </td>
                            <td className="py-3 px-4 text-right">
                              <select
                                aria-label={`เปลี่ยนยศของ ${u.fullName || u.email}`}
                                disabled={updatingRoleUid === u.id || isSelf}
                                value={u.role}
                                onChange={(e) =>
                                  handleChangeUserRole(u, e.target.value as User["role"])
                                }
                                className="h-8 px-2.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-800 disabled:opacity-50 cursor-pointer"
                              >
                                <option value="dev">Developer (Dev)</option>
                                <option value="admin">ผู้ดูแลสถานศึกษา (Admin)</option>
                                <option value="teacher">คุณครู (Teacher)</option>
                                <option value="student">นักเรียน (Student)</option>
                              </select>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* Add Admin Form */}
            <div className="bg-white rounded-2xl border border-slate-200/80 p-6 shadow-sm">
              <h2 className="text-base font-semibold text-slate-900 flex items-center gap-2">
                <i className="fa-solid fa-user-plus text-emerald-600" />
                เพิ่มอีเมลผู้ดูแลระบบล่วงหน้า (Admin Whitelist)
              </h2>
              <p className="text-xs text-slate-500 mt-1">
                เพิ่มอีเมลสำหรับผู้ที่ยังไม่ได้สมัครสมาชิก เพื่อให้ลงทะเบียนเป็น Admin ได้ทันที
              </p>

              <form onSubmit={handleAddAdmin} className="mt-4 flex flex-col sm:flex-row gap-3">
                <input
                  type="email"
                  required
                  value={newAdminEmail}
                  onChange={(e) => setNewAdminEmail(e.target.value)}
                  placeholder="กรอกอีเมล เช่น admin@school.ac.th หรือ admin@gmail.com"
                  className="flex-1 px-3.5 py-2 text-sm rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
                />
                <input
                  type="text"
                  value={newAdminNote}
                  onChange={(e) => setNewAdminNote(e.target.value)}
                  placeholder="หมายเหตุ (เช่น ฝ่ายวิชาการ)"
                  className="px-3.5 py-2 text-sm rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 min-w-[200px]"
                />
                <button
                  type="submit"
                  disabled={addingAdmin}
                  className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-medium text-sm transition shadow-sm shadow-emerald-600/20 disabled:opacity-50 flex items-center justify-center gap-2 cursor-pointer"
                >
                  {addingAdmin ? (
                    <>
                      <i className="fa-solid fa-circle-notch fa-spin text-xs" />
                      กำลังบันทึก...
                    </>
                  ) : (
                    <>
                      <i className="fa-solid fa-shield-check" />
                      อนุมัติสิทธิ์
                    </>
                  )}
                </button>
              </form>
            </div>

            {/* Whitelist Table */}
            <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm overflow-hidden">
              <div className="p-4 border-b border-slate-100 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-semibold text-slate-800">รายชื่ออีเมลที่อนุมัติล่วงหน้า (Admin Whitelist)</span>
                  <span className="text-xs text-slate-400">({whitelist.length} บัญชี)</span>
                </div>
                <button
                  onClick={loadWhitelist}
                  className="text-xs text-slate-500 hover:text-emerald-600 flex items-center gap-1 transition cursor-pointer"
                >
                  <i className="fa-solid fa-rotate-right" /> รีเฟรช
                </button>
              </div>

              {loadingWhitelist ? (
                <div className="p-12 text-center text-slate-400 text-sm">
                  <i className="fa-solid fa-circle-notch fa-spin mr-2" /> กำลังโหลดรายชื่อ...
                </div>
              ) : whitelist.length === 0 ? (
                <div className="p-12 text-center text-slate-400 text-sm">
                  <i className="fa-solid fa-user-shield text-3xl mb-2 text-slate-300 block" />
                  ยังไม่มีอีเมลในรายการ Whitelist
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50/70 border-b border-slate-200 text-slate-500 uppercase tracking-wider font-semibold">
                      <tr>
                        <th className="py-3 px-4">อีเมลที่ได้รับอนุญาต</th>
                        <th className="py-3 px-4">สถานะ</th>
                        <th className="py-3 px-4">หมายเหตุ</th>
                        <th className="py-3 px-4">ผู้อนุมัติ</th>
                        <th className="py-3 px-4">วันที่บันทึก</th>
                        <th className="py-3 px-4 text-right">การจัดการ</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-slate-700">
                      {whitelist.map((w) => (
                        <tr key={w.email} className="hover:bg-slate-50/60 transition">
                          <td className="py-3 px-4 font-medium text-slate-900">
                            <span className="inline-flex items-center gap-1.5">
                              <i className="fa-solid fa-envelope text-slate-400" />
                              {w.email}
                            </span>
                          </td>
                          <td className="py-3 px-4">
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-emerald-700 bg-emerald-50 border border-emerald-200 font-medium">
                              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" /> อนุมัติแล้ว
                            </span>
                          </td>
                          <td className="py-3 px-4 text-slate-600">{w.note || "-"}</td>
                          <td className="py-3 px-4 text-slate-500">{w.addedByName || "-"}</td>
                          <td className="py-3 px-4 text-slate-500">
                            {w.createdAt ? new Date(w.createdAt).toLocaleDateString("th-TH") : "-"}
                          </td>
                          <td className="py-3 px-4 text-right">
                            <button
                              onClick={() => handleDeleteAdmin(w.email)}
                              disabled={deletingAdminEmail === w.email}
                              className="px-2 py-1 rounded bg-rose-50 hover:bg-rose-100 text-rose-600 transition disabled:opacity-50 text-xs font-medium"
                            >
                              <i className="fa-solid fa-trash-can mr-1" /> ลบสิทธิ์
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
          );
        })()}

        {/* TAB 3: USERS & PARENT TOKENS */}
        {activeTab === "users" && (
          <div className="space-y-6">
            <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm overflow-hidden">
              <div className="p-4 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-semibold text-slate-800">รายชื่อผู้ใช้ทั้งหมดในระบบ</span>
                  <span className="text-xs text-slate-400">({users.length} คน)</span>
                  <button
                    onClick={() => setShowCreateStudent(true)}
                    className="ml-2 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition shadow-sm flex items-center gap-1.5"
                  >
                    <i className="fa-solid fa-user-plus" />
                    + สร้างบัญชีนักเรียนใหม่
                  </button>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative">
                    <i className="fa-solid fa-search absolute left-3 top-2.5 text-xs text-slate-400" />
                    <input
                      type="text"
                      value={userSearch}
                      onChange={(e) => setUserSearch(e.target.value)}
                      placeholder="ค้นหาชื่อ / รหัสนักเรียน / อีเมล..."
                      className="pl-8 pr-3 py-1.5 text-xs rounded-lg border border-slate-200 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 min-w-[200px]"
                    />
                  </div>
                  <div className="flex rounded-xl border border-slate-200 p-1 bg-slate-100/70 text-xs gap-1">
                    <button
                      onClick={() => setUserRoleFilter("all")}
                      className={`px-3 py-1.5 rounded-lg transition font-medium flex items-center gap-1.5 ${
                        userRoleFilter === "all"
                          ? "bg-white font-semibold text-slate-900 shadow-sm"
                          : "text-slate-600 hover:text-slate-900"
                      }`}
                    >
                      <i className="fa-solid fa-users text-slate-400" />
                      ทั้งหมด ({users.length})
                    </button>
                    <button
                      onClick={() => setUserRoleFilter("student")}
                      className={`px-3 py-1.5 rounded-lg transition font-medium flex items-center gap-1.5 ${
                        userRoleFilter === "student"
                          ? "bg-emerald-600 font-semibold text-white shadow-sm"
                          : "text-slate-600 hover:text-emerald-700"
                      }`}
                    >
                      <i className="fa-solid fa-graduation-cap" />
                      นักเรียน ({studentCount})
                    </button>
                    <button
                      onClick={() => setUserRoleFilter("teacher")}
                      className={`px-3 py-1.5 rounded-lg transition font-medium flex items-center gap-1.5 ${
                        userRoleFilter === "teacher"
                          ? "bg-teal-600 font-semibold text-white shadow-sm"
                          : "text-slate-600 hover:text-teal-700"
                      }`}
                    >
                      <i className="fa-solid fa-chalkboard-user" />
                      ครูและบุคลากร ({teacherCount})
                    </button>
                    <button
                      onClick={() => setUserRoleFilter("admin")}
                      className={`px-3 py-1.5 rounded-lg transition font-medium flex items-center gap-1.5 ${
                        userRoleFilter === "admin"
                          ? "bg-purple-600 font-semibold text-white shadow-sm"
                          : "text-slate-600 hover:text-purple-700"
                      }`}
                    >
                      <i className="fa-solid fa-shield-halved" />
                      แอดมิน ({adminCount})
                    </button>
                  </div>
                </div>
              </div>

              {loadingUsers ? (
                <div className="p-12 text-center text-slate-400 text-sm">
                  <i className="fa-solid fa-circle-notch fa-spin mr-2" /> กำลังโหลดรายชื่อผู้ใช้...
                </div>
              ) : filteredUsers.length === 0 ? (
                <div className="p-12 text-center text-slate-400 text-sm">
                  <i className="fa-solid fa-users text-3xl mb-2 text-slate-300 block" />
                  ไม่พบผู้ใช้ตามที่ค้นหา
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50/70 border-b border-slate-200 text-slate-500 uppercase tracking-wider font-semibold">
                      <tr>
                        <th className="py-3 px-4">ผู้ใช้งาน</th>
                        <th className="py-3 px-4">บทบาท</th>
                        <th className="py-3 px-4">ชั้นเรียน / ห้องที่ปรึกษา</th>
                        <th className="py-3 px-4">ข้อมูลระบุตัวตน / โทเค็น</th>
                        <th className="py-3 px-4">วันที่ลงทะเบียน</th>
                        <th className="py-3 px-4 text-right">การจัดการ</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-slate-700">
                      {paginatedUsers.map((u) => {
                        const tokenInfo =
                          parentTokenLookup.byUid.get(u.id) ||
                          (u.parentViewToken ? parentTokenLookup.byToken.get(u.parentViewToken) : undefined);
                        const isStudent = u.role === "student";
                        const isTeacher = u.role === "teacher";
                        const isAdmin = u.role === "admin";
                        const isDevRow = u.role === "dev";
                        const isSelfRow = u.id === (profile?.id || profile?.uid);

                        return (
                          <tr key={u.id} className="hover:bg-slate-50/60 transition">
                            <td className="py-3 px-4">
                              <p className="font-semibold text-slate-900">{u.fullName || u.displayName || "ไม่มีชื่อ"}</p>
                              <p className="text-[10px] text-slate-400 font-mono truncate max-w-[150px]">UID: {u.id}</p>
                            </td>
                            <td className="py-3 px-4">
                              {isStudent ? (
                                <span className="inline-flex items-center px-2 py-0.5 rounded-full text-emerald-700 bg-emerald-50 border border-emerald-200 font-medium">
                                  <i className="fa-solid fa-graduation-cap mr-1 text-[10px]" />
                                  นักเรียน
                                </span>
                              ) : isTeacher ? (
                                <span className="inline-flex items-center px-2 py-0.5 rounded-full text-teal-700 bg-teal-50 border border-teal-200 font-medium">
                                  <i className="fa-solid fa-chalkboard-user mr-1 text-[10px]" />
                                  คุณครู
                                </span>
                              ) : isDevRow ? (
                                <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-indigo-800 bg-indigo-100 border border-indigo-300 font-bold">
                                  <i className="fa-solid fa-crown mr-1 text-[10px]" />
                                  Developer
                                </span>
                              ) : isAdmin ? (
                                <span className="inline-flex items-center px-2 py-0.5 rounded-full text-purple-700 bg-purple-50 border border-purple-200 font-medium">
                                  <i className="fa-solid fa-shield-halved mr-1 text-[10px]" />
                                  ผู้ดูแลระบบ
                                </span>
                              ) : (
                                <span className="inline-flex items-center px-2 py-0.5 rounded-full text-slate-600 bg-slate-100 border border-slate-200 font-medium">
                                  {u.role}
                                </span>
                              )}
                            </td>
                            <td className="py-3 px-4">
                              {isStudent ? (
                                u.gradeLevel ? (
                                  <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200 shadow-sm">
                                    <i className="fa-solid fa-door-open mr-1 text-emerald-600" />
                                    ห้อง {u.gradeLevel}
                                  </span>
                                ) : (
                                  <span className="text-slate-400 text-xs italic">ยังไม่ระบุห้อง</span>
                                )
                              ) : isTeacher ? (
                                (u.advisorRoom || u.gradeLevel) ? (
                                  <div className="flex items-center gap-1.5">
                                    <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold bg-teal-50 text-teal-800 border border-teal-200 shadow-sm">
                                      <i className="fa-solid fa-id-badge mr-1.5 text-teal-600" />
                                      ที่ปรึกษา {u.advisorRoom || u.gradeLevel}
                                    </span>
                                    <button
                                      onClick={() => setEditingTeacherUser(u)}
                                      title="แก้ไขห้องที่ปรึกษา"
                                      className="px-1.5 py-0.5 text-xs text-teal-700 hover:text-teal-900 bg-teal-50 hover:bg-teal-100 rounded border border-teal-200 transition cursor-pointer"
                                    >
                                      <i className="fa-solid fa-pen text-[10px]" />
                                    </button>
                                  </div>
                                ) : (
                                  <button
                                    onClick={() => setEditingTeacherUser(u)}
                                    className="inline-flex items-center px-2.5 py-1 rounded-lg text-xs font-medium text-teal-700 bg-teal-50/80 hover:bg-teal-100 border border-dashed border-teal-300 transition cursor-pointer"
                                  >
                                    <i className="fa-solid fa-plus mr-1" /> กำหนดห้องที่ปรึกษา
                                  </button>
                                )
                              ) : (
                                <span className="text-slate-400 text-xs">-</span>
                              )}
                            </td>
                            <td className="py-3 px-4">
                              {isStudent ? (
                                <div className="space-y-1.5">
                                  <div>
                                    <span className="font-mono font-medium text-emerald-800 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200 text-xs">
                                      รหัส: {u.studentId || "-"}
                                    </span>
                                  </div>
                                  {tokenInfo ? (
                                    <div className="space-y-1">
                                      <div className="flex items-center gap-1.5">
                                        <span
                                          className={`inline-block w-2 h-2 rounded-full ${
                                            tokenInfo.isActive ? "bg-emerald-500" : "bg-rose-400"
                                          }`}
                                        />
                                        <span className="font-mono text-[11px] text-slate-600">
                                          {tokenInfo.token.slice(0, 10)}...
                                        </span>
                                        <span className={`text-[10px] px-1.5 py-0.2 rounded font-medium ${
                                          tokenInfo.isActive ? "bg-emerald-50 text-emerald-700 border border-emerald-200" : "bg-slate-100 text-slate-500"
                                        }`}>
                                          {tokenInfo.isActive ? "เปิด" : "ปิด"}
                                        </span>
                                      </div>
                                      <div className="flex items-center gap-1">
                                        <button
                                          onClick={() => handleCopyParentLink(tokenInfo.token)}
                                          title="คัดลอกลิงก์ผู้ปกครอง"
                                          className="px-1.5 py-0.5 rounded bg-slate-100 hover:bg-slate-200 text-slate-600 text-[10px] transition cursor-pointer"
                                        >
                                          <i className="fa-solid fa-copy mr-1" /> ลิงก์
                                        </button>
                                        <button
                                          onClick={() => handleToggleToken(tokenInfo.token, tokenInfo.isActive)}
                                          disabled={togglingToken === tokenInfo.token}
                                          title={tokenInfo.isActive ? "ปิดการเข้าถึง" : "เปิดการเข้าถึง"}
                                          className="px-1.5 py-0.5 rounded bg-slate-100 hover:bg-slate-200 text-slate-600 text-[10px] transition cursor-pointer"
                                        >
                                          {tokenInfo.isActive ? "ปิดใช้งาน" : "เปิดใช้งาน"}
                                        </button>
                                        <button
                                          onClick={() => handleResetToken(u.id, u.fullName || u.displayName || "")}
                                          disabled={resettingTokenForStudent === u.id}
                                          title="สร้างลิงก์ใหม่ (รีเซ็ต)"
                                          className="px-1.5 py-0.5 rounded bg-amber-50 hover:bg-amber-100 text-amber-700 text-[10px] transition cursor-pointer"
                                        >
                                          <i className="fa-solid fa-rotate mr-0.5" /> รีเซ็ต
                                        </button>
                                      </div>
                                    </div>
                                  ) : (
                                    <button
                                      onClick={() => handleResetToken(u.id, u.fullName || u.displayName || "")}
                                      disabled={resettingTokenForStudent === u.id}
                                      className="px-2 py-1 rounded bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-[10px] font-medium transition cursor-pointer"
                                    >
                                      + สร้างลิงก์ผู้ปกครอง
                                    </button>
                                  )}
                                </div>
                              ) : (
                                <div className="space-y-0.5">
                                  <div className="text-slate-700 font-medium text-xs flex items-center gap-1.5">
                                    <i className="fa-regular fa-envelope text-slate-400 text-[11px]" />
                                    {u.email || "-"}
                                  </div>
                                  {(u.phoneNumber || u.lineId) && (
                                    <div className="flex items-center gap-2 text-[11px] text-slate-500">
                                      {u.phoneNumber && (
                                        <span>
                                          <i className="fa-solid fa-phone text-slate-400 mr-0.5" />
                                          {u.phoneNumber}
                                        </span>
                                      )}
                                      {u.lineId && (
                                        <span>
                                          <i className="fa-brands fa-line text-emerald-500 mr-0.5" />
                                          {u.lineId}
                                        </span>
                                      )}
                                    </div>
                                  )}
                                </div>
                              )}
                            </td>
                            <td className="py-3 px-4 text-slate-500">
                              {u.createdAt ? new Date(u.createdAt).toLocaleDateString("th-TH") : "-"}
                            </td>
                            <td className="py-3 px-4 text-right">
                              <div className="flex items-center justify-end gap-1.5 flex-wrap">
                                {isDev && !isSelfRow && (
                                  <select
                                    aria-label={`เปลี่ยนยศของ ${u.fullName || u.email}`}
                                    disabled={updatingRoleUid === u.id}
                                    value={u.role}
                                    onChange={(e) =>
                                      handleChangeUserRole(u, e.target.value as User["role"])
                                    }
                                    className="h-7 px-2 rounded-lg border border-indigo-200 bg-indigo-50/70 text-[11px] font-semibold text-indigo-800 disabled:opacity-50 cursor-pointer"
                                    title="เปลี่ยนยศผู้ใช้ (เฉพาะ Developer)"
                                  >
                                    <option value="dev">Dev</option>
                                    <option value="admin">Admin</option>
                                    <option value="teacher">คุณครู</option>
                                    <option value="student">นักเรียน</option>
                                  </select>
                                )}
                                {isTeacher && (
                                  <button
                                    onClick={() => setEditingTeacherUser(u)}
                                    className="px-2.5 py-1 rounded-lg bg-teal-50 hover:bg-teal-100 text-teal-700 transition text-xs font-semibold flex items-center gap-1 cursor-pointer"
                                    title="แก้ไขข้อมูลคุณครูและห้องที่ปรึกษา"
                                  >
                                    <i className="fa-solid fa-pen-to-square" /> แก้ไขที่ปรึกษา
                                  </button>
                                )}
                                {isSelfRow ? (
                                  <span
                                    className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-500 border border-slate-200 text-[11px] font-medium inline-flex items-center gap-1"
                                    title="ล็อกป้องกันแอดมินเผลอลบบัญชีตัวเอง"
                                  >
                                    <i className="fa-solid fa-lock text-[10px]" /> บัญชีของคุณ
                                  </span>
                                ) : (!isDevRow && (!isAdmin || isDev)) ? (
                                  <button
                                    onClick={() => handleDeleteUser(u.id, u.fullName || u.displayName || u.email)}
                                    disabled={deletingUserId === u.id}
                                    className="px-2.5 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-600 transition disabled:opacity-50 text-xs font-medium cursor-pointer flex items-center gap-1"
                                  >
                                    {deletingUserId === u.id ? (
                                      <>
                                        <i className="fa-solid fa-circle-notch fa-spin text-[10px]" /> กำลังลบ...
                                      </>
                                    ) : (
                                      <>
                                        <i className="fa-solid fa-trash-can mr-1" /> ลบ
                                      </>
                                    )}
                                  </button>
                                ) : null}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                  {/* Pagination Bar for Large User Lists (300+ users) */}
                  <div className="flex flex-col sm:flex-row items-center justify-between gap-3 px-4 py-3 border-t border-slate-200 bg-slate-50/70 text-xs text-slate-600">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span>
                        แสดง{" "}
                        <strong className="text-slate-900">
                          {(safeUserPage - 1) * usersPerPage + 1}–{Math.min(safeUserPage * usersPerPage, filteredUsers.length)}
                        </strong>{" "}
                        จากทั้งหมด <strong className="text-slate-900">{filteredUsers.length}</strong> รายการ
                      </span>
                      <select
                        value={usersPerPage}
                        onChange={(e) => setUsersPerPage(Number(e.target.value))}
                        aria-label="จำนวนรายการต่อหน้า"
                        className="h-7 px-2 rounded-md border border-slate-300 bg-white text-xs font-medium text-slate-700"
                      >
                        <option value={30}>30 คน/หน้า</option>
                        <option value={50}>50 คน/หน้า</option>
                        <option value={100}>100 คน/หน้า</option>
                      </select>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={safeUserPage <= 1}
                        onClick={() => setUserPage(1)}
                        className="px-2.5 py-1 rounded-md border border-slate-300 bg-white hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
                      >
                        หน้าแรก
                      </button>
                      <button
                        type="button"
                        disabled={safeUserPage <= 1}
                        onClick={() => setUserPage((p) => Math.max(1, p - 1))}
                        className="px-2.5 py-1 rounded-md border border-slate-300 bg-white hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
                      >
                        ก่อนหน้า
                      </button>
                      <span className="px-2 font-semibold text-slate-800">
                        หน้า {safeUserPage} / {totalUserPages}
                      </span>
                      <button
                        type="button"
                        disabled={safeUserPage >= totalUserPages}
                        onClick={() => setUserPage((p) => Math.min(totalUserPages, p + 1))}
                        className="px-2.5 py-1 rounded-md border border-slate-300 bg-white hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
                      >
                        ถัดไป
                      </button>
                      <button
                        type="button"
                        disabled={safeUserPage >= totalUserPages}
                        onClick={() => setUserPage(totalUserPages)}
                        className="px-2.5 py-1 rounded-md border border-slate-300 bg-white hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
                      >
                        หน้าสุดท้าย
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {activeTab === "schedules" && (
          <AdminScheduleManager />
        )}

        {activeTab === "import-students" && (
          <div className="space-y-6 animate-in fade-in">
            {/* Header / Intro Card */}
            <div className="p-6 rounded-2xl bg-white border border-slate-200/80 shadow-sm">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2 mb-1">
                    <span className="w-8 h-8 rounded-lg bg-emerald-100 text-emerald-700 flex items-center justify-center font-bold text-sm">
                      <i className="fa-solid fa-file-excel" />
                    </span>
                    <h2 className="text-lg font-bold text-slate-800">
                      นำเข้ารายชื่อนักเรียน &amp; จัดห้องเรียนอัตโนมัติ (Excel)
                    </h2>
                  </div>
                  <p className="text-xs text-slate-500">
                    อัปโหลดไฟล์ Excel (.xlsx, .xls, .csv) เพื่อสร้างบัญชีนักเรียน และสร้างห้องเรียนอัตโนมัติตามระดับชั้นของสถานศึกษา
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    onClick={handleDownloadStudentTemplate}
                    className="px-3.5 py-2 rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-50 text-xs font-semibold flex items-center gap-2 transition"
                  >
                    <i className="fa-solid fa-download text-emerald-600" /> ดาวน์โหลดแม่แบบ Excel
                  </button>
                  <button
                    onClick={() => fileInputStudentRef.current?.click()}
                    className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center gap-2 shadow-sm transition"
                  >
                    <i className="fa-solid fa-upload" /> เลือกไฟล์ Excel นักเรียน
                  </button>
                  <input
                    type="file"
                    ref={fileInputStudentRef}
                    onChange={handleStudentExcelUpload}
                    accept=".xlsx,.xls,.csv"
                    className="hidden"
                  />
                </div>
              </div>

              {/* Requirement Rule Notice */}
              <div className="mt-5 grid grid-cols-1 md:grid-cols-2 gap-3 pt-4 border-t border-slate-100">
                <div className="p-3 rounded-xl bg-emerald-50/60 border border-emerald-100 flex items-start gap-2.5">
                  <i className="fa-solid fa-layer-group text-emerald-600 mt-0.5 text-sm" />
                  <div className="text-xs text-emerald-900 leading-relaxed">
                    <span className="font-semibold">กฎการจัดห้องเรียนอัตโนมัติ:</span> หากในไฟล์ระบุระดับชั้นแบบไม่มีห้อง เช่น <code className="bg-emerald-100/70 px-1 py-0.5 rounded text-emerald-800 font-mono">ม.1</code> หรือ <code className="bg-emerald-100/70 px-1 py-0.5 rounded text-emerald-800 font-mono">ป.4</code> ระบบจะจัดสรรเข้าเป็น <strong>ห้อง 1</strong> โดยอัตโนมัติ (เช่น <span className="font-semibold">ม.1/1</span> หรือ <span className="font-semibold">ป.4/1</span>)
                  </div>
                </div>

                <div className="p-3 rounded-xl bg-teal-50/60 border border-teal-100 flex items-start gap-2.5">
                  <i className="fa-solid fa-key text-teal-600 mt-0.5 text-sm" />
                  <div className="text-xs text-teal-900 leading-relaxed">
                    <span className="font-semibold">รหัสนักเรียน &amp; รหัสผ่าน:</span> นักเรียนสามารถเข้าสู่ระบบด้วย <strong>รหัสนักเรียน</strong> และรหัสผ่านเหมือนกันทุกคนคือ <code className="bg-teal-100/70 px-1 py-0.5 rounded text-teal-800 font-mono font-bold">0000</code> โดยระบบจะสร้างบัญชีและลิงก์ผู้ปกครองให้อัตโนมัติ
                  </div>
                </div>
              </div>
            </div>

            {/* Import Result Notification */}
            {studentImportResult && (
              <div className="p-5 rounded-2xl bg-emerald-50 border border-emerald-200 shadow-sm animate-in fade-in">
                <div className="flex items-start gap-3">
                  <div className="w-10 h-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
                    <i className="fa-solid fa-circle-check text-lg" />
                  </div>
                  <div className="flex-1">
                    <h3 className="text-sm font-bold text-emerald-900">
                      นำเข้าข้อมูลนักเรียนและสร้างห้องเรียนสำเร็จ!
                    </h3>
                    <p className="text-xs text-emerald-700 mt-1">
                      เพิ่มนักเรียนใหม่จำนวน <span className="font-bold">{studentImportResult.createdStudents}</span> คน และจัดสรรห้องเรียน <span className="font-bold">{studentImportResult.totalClasses}</span> ห้อง
                    </p>
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {studentImportResult.classList.map((cName) => (
                        <span key={cName} className="px-2.5 py-1 rounded-lg bg-white border border-emerald-200 text-emerald-800 text-xs font-semibold shadow-xs">
                          <i className="fa-solid fa-chalkboard-user mr-1 text-emerald-600" /> {cName}
                        </span>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* Preview Table if file loaded */}
            {studentExcelRows.length > 0 && (
              <div className="p-6 rounded-2xl bg-white border border-slate-200/80 shadow-sm space-y-4 animate-in fade-in">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div className="w-9 h-9 rounded-xl bg-slate-100 text-slate-700 flex items-center justify-center font-bold text-xs">
                      {studentExcelRows.length}
                    </div>
                    <div>
                      <h3 className="text-sm font-bold text-slate-800">
                        ตัวอย่างรายชื่อนักเรียนจากไฟล์: <span className="text-emerald-700 font-mono">{studentExcelFileName}</span>
                      </h3>
                      <p className="text-xs text-slate-500">
                        ตรวจสอบความถูกต้องของรหัสและระดับชั้นก่อนกดยืนยันนำเข้า
                      </p>
                    </div>
                  </div>

                  <button
                    onClick={handleExecuteStudentImport}
                    disabled={importingStudents}
                    className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center justify-center gap-2 shadow-sm transition disabled:opacity-75"
                  >
                    {importingStudents ? (
                      <>
                        <i className="fa-solid fa-circle-notch fa-spin text-sm" />
                        <span>
                          {importProgress
                            ? `กำลังนำเข้า ${importProgress.current}/${importProgress.total} คน (${importProgress.percent}%)`
                            : "กำลังเริ่มต้นนำเข้า..."}
                        </span>
                      </>
                    ) : (
                      <>
                        <i className="fa-solid fa-user-check" /> เริ่มนำเข้าและจัดห้องเรียนอัตโนมัติ
                      </>
                    )}
                  </button>
                </div>

                {importingStudents && importProgress && (
                  <div className="space-y-1.5 p-3 rounded-xl bg-emerald-50 border border-emerald-200 animate-in fade-in">
                    <div className="flex items-center justify-between text-xs text-emerald-800 font-semibold">
                      <span>กำลังประมวลผลข้อมูลนักเรียนแบบกลุ่ม (Batch)</span>
                      <span>{importProgress.percent}% ({importProgress.current} จาก {importProgress.total} คน)</span>
                    </div>
                    <div className="w-full bg-emerald-100 rounded-full h-2.5 overflow-hidden">
                      <div
                        className="bg-emerald-600 h-2.5 rounded-full transition-all duration-200"
                        style={{ width: `${importProgress.percent}%` }}
                      />
                    </div>
                  </div>
                )}

                <div className="overflow-x-auto border border-slate-100 rounded-xl">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 text-slate-600 font-semibold border-b border-slate-200">
                      <tr>
                        <th className="py-2.5 px-4 w-12 text-center">#</th>
                        <th className="py-2.5 px-4">รหัสนักเรียน</th>
                        <th className="py-2.5 px-4">ชื่อ-นามสกุล</th>
                        <th className="py-2.5 px-4">ระดับชั้นจากไฟล์</th>
                        <th className="py-2.5 px-4">ห้องเรียนอัตโนมัติ</th>
                        <th className="py-2.5 px-4 text-center">รหัสผ่านเริ่มต้น</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-slate-700">
                      {studentExcelRows.slice(0, 30).map((row, idx) => {
                        const rawId = (row["รหัสนักเรียน"] || row["studentId"] || row["ID"] || row["รหัส"] || "-").toString();
                        const rawName = (row["ชื่อ-นามสกุล"] || row["ชื่อ"] || row["fullName"] || row["name"] || "-").toString();
                        const rawGrade = (row["ระดับชั้น"] || row["ชั้นเรียน"] || row["ห้อง"] || row["grade"] || row["gradeLevel"] || "ห้อง 1").toString();
                        const resolvedRoom = normalizeGradeRoom(rawGrade);

                        return (
                          <tr key={idx} className="hover:bg-slate-50/70 transition">
                            <td className="py-2 px-4 text-center text-slate-400">{idx + 1}</td>
                            <td className="py-2 px-4 font-mono font-bold text-slate-900">{rawId}</td>
                            <td className="py-2 px-4 font-medium text-slate-800">{rawName}</td>
                            <td className="py-2 px-4 text-slate-600">{rawGrade}</td>
                            <td className="py-2 px-4">
                              <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200">
                                <i className="fa-solid fa-door-open mr-1 text-emerald-600" />
                                {resolvedRoom}
                              </span>
                            </td>
                            <td className="py-2 px-4 text-center">
                              <span className="font-mono bg-slate-100 px-2 py-0.5 rounded text-slate-600 font-bold text-[11px]">
                                0000
                              </span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                {studentExcelRows.length > 30 && (
                  <p className="text-center text-xs text-slate-400 py-1">
                    แสดง 30 จากทั้งหมด {studentExcelRows.length} รายการ (ระบบจะนำเข้าข้อมูลครบทุกแถว)
                  </p>
                )}
              </div>
            )}
          </div>
        )}

        {/* TAB 6: CLASSES & HOMEROOM ADVISORS (GROUPED BY TEACHER) */}
        {activeTab === "classes" && (() => {
          const teacherUsers = users
            .filter((u) => u.role === "teacher" || u.role === "admin")
            .sort((a, b) =>
              (a.fullName || a.displayName || "").localeCompare(b.fullName || b.displayName || "", "th"),
            );

          const searchQ = classSearch.trim().toLowerCase();

          // Build teacher groups map
          const groupsMap = new Map<
            string,
            {
              key: string;
              teacherId: string;
              teacherName: string;
              advisorRoom?: string;
              role?: string;
              isUnassigned?: boolean;
              classes: Class[];
            }
          >();

          for (const t of teacherUsers) {
            const tid = t.id || t.uid;
            groupsMap.set(tid, {
              key: tid,
              teacherId: tid,
              teacherName: t.fullName || t.displayName || t.email || "คุณครู",
              advisorRoom: t.advisorRoom || t.gradeLevel || undefined,
              role: t.role,
              classes: [],
            });
          }

          const unassignedClasses: Class[] = [];

          for (const cls of schoolClasses) {
            if (!cls.teacherId || cls.teacherId === "unassigned") {
              unassignedClasses.push(cls);
              continue;
            }
            const existing = groupsMap.get(cls.teacherId);
            if (existing) {
              existing.classes.push(cls);
            } else {
              groupsMap.set(cls.teacherId, {
                key: cls.teacherId,
                teacherId: cls.teacherId,
                teacherName: cls.teacherName || cls.teacherId,
                classes: [cls],
              });
            }
          }

          const allGroups = [
            ...(unassignedClasses.length > 0
              ? [
                  {
                    key: "unassigned",
                    teacherId: "unassigned",
                    teacherName: "ยังไม่ระบุครูผู้สอน / ครูที่ปรึกษา",
                    isUnassigned: true,
                    classes: unassignedClasses,
                  },
                ]
              : []),
            ...Array.from(groupsMap.values()).sort((a, b) => {
              // Teachers who have classes appear first, then alphabetical
              if (b.classes.length !== a.classes.length) {
                return b.classes.length - a.classes.length;
              }
              return a.teacherName.localeCompare(b.teacherName, "th");
            }),
          ];

          const visibleGroups = allGroups
            .filter((g) => selectedClassTeacherId === "all" || g.key === selectedClassTeacherId)
            .map((g) => {
              if (!searchQ) return g;
              const teacherMatches =
                g.teacherName.toLowerCase().includes(searchQ) ||
                (g.advisorRoom || "").toLowerCase().includes(searchQ);
              if (teacherMatches) return g;
              const matchedClasses = g.classes.filter(
                (c) =>
                  (c.name || "").toLowerCase().includes(searchQ) ||
                  (c.gradeLevel || "").toLowerCase().includes(searchQ) ||
                  (c.joinCode || "").toLowerCase().includes(searchQ),
              );
              return { ...g, classes: matchedClasses };
            })
            .filter((g) => {
              if (!searchQ) return true;
              const teacherMatches =
                g.teacherName.toLowerCase().includes(searchQ) ||
                (g.advisorRoom || "").toLowerCase().includes(searchQ);
              return teacherMatches || g.classes.length > 0;
            });

          return (
            <div className="space-y-5 animate-fade-in">
              {/* Header Card */}
              <div className="bg-white rounded-2xl border border-slate-200/80 p-5 sm:p-6 shadow-sm space-y-4">
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                  <div>
                    <h2 className="text-base font-bold text-slate-800 flex items-center gap-2">
                      <span className="w-8 h-8 rounded-lg bg-emerald-100 text-emerald-700 flex items-center justify-center text-sm">
                        <i className="fa-solid fa-chalkboard-user" />
                      </span>
                      จัดการห้องเรียนแยกตามรายชื่อครู ({schoolClasses.length} ห้อง &middot; {teacherUsers.length} ครู)
                    </h2>
                    <p className="text-xs text-slate-500 mt-1">
                      จัดหมวดหมู่ห้องเรียนตามคุณครูผู้รับผิดชอบ เพื่อเพิ่มห้อง ย้ายผู้สอน หรือตรวจสถานะได้สะดวก
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setShowRoomStructureManager((prev) => !prev)}
                      className={`px-3.5 py-2 rounded-xl border text-xs font-bold transition flex items-center gap-1.5 cursor-pointer ${
                        showRoomStructureManager
                          ? "bg-primary text-primary-foreground border-primary"
                          : "bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200"
                      }`}
                      title="ตั้งค่าระดับชั้นและเพิ่ม/ลบห้องเรียนในแต่ละชั้นของโรงเรียน"
                    >
                      <i className="fa-solid fa-sliders text-xs" />
                      <span>ตั้งค่าระดับชั้นและห้อง ({schoolGradeLevels.length} ชั้น)</span>
                    </button>

                    <button
                      type="button"
                      onClick={handleDeduplicateClasses}
                      disabled={deduplicating}
                      className="px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-xs font-bold transition shadow-sm flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                      title="ตรวจสอบ รวมห้องเรียนที่ซ้ำซ้อน และลบห้องว่างที่ไม่มีนักเรียน"
                    >
                      {deduplicating ? (
                        <>
                          <i className="fa-solid fa-circle-notch fa-spin text-xs" /> กำลังตรวจสอบ...
                        </>
                      ) : (
                        <>
                          <i className="fa-solid fa-broom text-xs" /> รวมห้อง &amp; ล้างข้อมูลซ้ำซ้อน
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setCreateClassForTeacher(null);
                        setShowCreateClassModal(true);
                      }}
                      className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition shadow-sm flex items-center gap-1.5 cursor-pointer"
                    >
                      <i className="fa-solid fa-plus text-xs" /> สร้างห้องเรียนใหม่
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        loadSchoolClasses();
                        loadUsersAndTokens();
                      }}
                      className="px-3 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-600 text-xs font-semibold transition cursor-pointer"
                      title="รีเฟรช"
                    >
                      <i className="fa-solid fa-arrows-rotate" />
                    </button>
                  </div>
                </div>

                {/* Search & Quick Teacher Filter Pills */}
                <div className="pt-3 border-t border-slate-100 space-y-3">
                  <div className="relative max-w-md">
                    <i className="fa-solid fa-magnifying-glass absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 text-xs" />
                    <input
                      type="text"
                      value={classSearch}
                      onChange={(e) => setClassSearch(e.target.value)}
                      placeholder="ค้นหาชื่อครู ชื่อวิชา ระดับชั้น หรือรหัสเข้าห้อง..."
                      className="w-full h-9 pl-8 pr-3 rounded-lg border border-slate-200 bg-slate-50 text-xs text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
                    />
                  </div>

                  <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                    <button
                      type="button"
                      onClick={() => setSelectedClassTeacherId("all")}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition cursor-pointer border ${
                        selectedClassTeacherId === "all"
                          ? "bg-emerald-600 text-white border-emerald-600"
                          : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"
                      }`}
                    >
                      ครูทั้งหมด ({allGroups.length})
                    </button>
                    {allGroups.map((g) => (
                      <button
                        key={g.key}
                        type="button"
                        onClick={() => setSelectedClassTeacherId(g.key)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition cursor-pointer border inline-flex items-center gap-1.5 ${
                          selectedClassTeacherId === g.key
                            ? g.isUnassigned
                              ? "bg-amber-600 text-white border-amber-600"
                              : "bg-emerald-600 text-white border-emerald-600"
                            : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"
                        }`}
                      >
                        <span>{g.teacherName}</span>
                        <span
                          className={`px-1.5 py-0.2 rounded text-[10px] font-bold ${
                            selectedClassTeacherId === g.key
                              ? "bg-white/20 text-white"
                              : "bg-slate-200/80 text-slate-600"
                          }`}
                        >
                          {g.classes.length}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Collapsible School Grade & Room Structure Manager */}
              {showRoomStructureManager && (
                <div className="bg-white rounded-2xl border border-emerald-200 p-5 sm:p-6 shadow-sm space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100">
                    <div>
                      <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                        <i className="fa-solid fa-layer-group text-emerald-600" />
                        โครงสร้างระดับชั้นและห้องเรียนของโรงเรียน
                      </h3>
                      <p className="text-xs text-slate-500 mt-0.5">
                        เลือกระดับชั้นที่โรงเรียนเปิดสอน และกดเพิ่ม/ลบห้องในแต่ละชั้นได้อิสระ (เช่น ป.1/1–ป.1/4 หรือ ม.1/1–ม.6/10)
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={savingStructure}
                      onClick={handleSaveSchoolStructure}
                      className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition shadow-xs inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 shrink-0"
                    >
                      {savingStructure ? (
                        <>
                          <i className="fa-solid fa-circle-notch fa-spin" /> กำลังบันทึก...
                        </>
                      ) : (
                        <>
                          <i className="fa-solid fa-floppy-disk" /> บันทึกโครงสร้างห้องเรียน
                        </>
                      )}
                    </button>
                  </div>

                  {/* Grade Group & Individual Grade Toggles (Filtered by School Affiliation) */}
                  {(() => {
                    const allowedGroups = getAllowedGradeGroupsForAffiliation(profile?.affiliation);
                    return (
                  <div className="space-y-2.5">
                    <div className="flex flex-wrap gap-1.5">
                      {allowedGroups.map((grp) => {
                        const allIn = grp.grades.every((g) => schoolGradeLevels.includes(g));
                        return (
                          <button
                            key={grp.id}
                            type="button"
                            onClick={() => {
                              if (allIn) {
                                setSchoolGradeLevels((prev) => prev.filter((g) => !grp.grades.includes(g)));
                              } else {
                                setSchoolGradeLevels((prev) => sortThaiGrades([...prev, ...grp.grades]));
                                setSchoolRoomsByGrade((prev) => {
                                  const next = { ...prev };
                                  for (const g of grp.grades) {
                                    if (!next[g] || next[g].length === 0) {
                                      next[g] = [g];
                                    }
                                  }
                                  return next;
                                });
                              }
                            }}
                            className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition cursor-pointer ${
                              allIn
                                ? "bg-emerald-600 text-white border-emerald-600"
                                : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"
                            }`}
                          >
                            {grp.label}
                          </button>
                        );
                      })}
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 pt-1">
                      <span className="text-[11px] font-semibold text-slate-500 mr-1">
                        เลือกเปิด/ปิดรายชั้น:
                      </span>
                      {allowedGroups.flatMap((g) => g.grades).map((grade) => {
                        const active = schoolGradeLevels.includes(grade);
                        return (
                          <button
                            key={grade}
                            type="button"
                            onClick={() => {
                              if (active) {
                                setSchoolGradeLevels((prev) => prev.filter((x) => x !== grade));
                              } else {
                                setSchoolGradeLevels((prev) => sortThaiGrades([...prev, grade]));
                                setSchoolRoomsByGrade((prev) => ({
                                  ...prev,
                                  [grade]:
                                    prev[grade] && prev[grade].length > 0
                                      ? prev[grade]
                                      : [grade],
                                }));
                              }
                            }}
                            className={`px-2.5 py-1 rounded-md text-xs font-semibold border transition cursor-pointer ${
                              active
                                ? "bg-emerald-50 text-emerald-800 border-emerald-300"
                                : "bg-white text-slate-400 border-slate-200 hover:text-slate-700"
                            }`}
                          >
                            {active ? `✓ ${grade}` : `+ ${grade}`}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                    );
                  })()}

                  {/* Rooms per Grade */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {schoolGradeLevels.map((grade) => {
                      const rooms =
                        schoolRoomsByGrade[grade] && schoolRoomsByGrade[grade].length > 0
                          ? schoolRoomsByGrade[grade]
                          : [grade];
                      const isSingleDefault = rooms.length === 1 && rooms[0] === grade;
                      const nextRoomNumber = isSingleDefault
                        ? 2
                        : Math.max(
                            0,
                            ...rooms.map((r) => {
                              const m = r.match(/\/(\d+)$/);
                              return m ? parseInt(m[1], 10) : 0;
                            }),
                          ) + 1;
                      return (
                        <div
                          key={grade}
                          className="p-3.5 rounded-xl bg-slate-50/80 border border-slate-200/80 space-y-2"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-bold text-slate-800">
                              ระดับชั้น {grade} ({isSingleDefault ? "ห้องเดียว" : `${rooms.length} ห้อง`})
                            </span>
                            <div className="flex items-center gap-1.5 flex-wrap">
                              {editingRoomCountGrade === grade ? (
                                <div className="flex items-center gap-1 bg-white border border-emerald-300 rounded-lg px-2 py-0.5">
                                  <input
                                    type="number"
                                    min={1}
                                    max={30}
                                    autoFocus
                                    value={roomCountDraft}
                                    onChange={(e) => setRoomCountDraft(e.target.value)}
                                    onKeyDown={(e) => {
                                      if (e.key === "Enter") {
                                        const count = parseInt(roomCountDraft, 10);
                                        if (!Number.isNaN(count) && count >= 1 && count <= 30) {
                                          setSchoolRoomsByGrade((prev) => ({
                                            ...prev,
                                            [grade]:
                                              count === 1
                                                ? [grade]
                                                : Array.from({ length: count }, (_, i) => `${grade}/${i + 1}`),
                                          }));
                                          setEditingRoomCountGrade(null);
                                        }
                                      }
                                    }}
                                    className="w-12 h-6 px-1 text-center text-xs font-bold text-slate-900 border border-slate-200 rounded"
                                    placeholder="จำนวน"
                                  />
                                  <span className="text-[11px] text-slate-500">ห้อง</span>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const count = parseInt(roomCountDraft, 10);
                                      if (Number.isNaN(count) || count < 1 || count > 30) {
                                        toast({
                                          variant: "destructive",
                                          title: "จำนวนห้องไม่ถูกต้อง",
                                          description: "กรุณากรอกจำนวนห้องระหว่าง 1 ถึง 30 ห้อง",
                                        });
                                        return;
                                      }
                                      setSchoolRoomsByGrade((prev) => ({
                                        ...prev,
                                        [grade]:
                                          count === 1
                                            ? [grade]
                                            : Array.from({ length: count }, (_, i) => `${grade}/${i + 1}`),
                                      }));
                                      setEditingRoomCountGrade(null);
                                    }}
                                    className="px-2 py-0.5 rounded bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold cursor-pointer"
                                  >
                                    ตกลง
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setEditingRoomCountGrade(null)}
                                    className="px-1.5 py-0.5 rounded text-slate-500 hover:bg-slate-100 text-[11px] cursor-pointer"
                                  >
                                    ยกเลิก
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setRoomCountDraft(String(isSingleDefault ? 2 : rooms.length));
                                    setEditingRoomCountGrade(grade);
                                  }}
                                  className="px-2.5 py-1 rounded-lg bg-emerald-100 hover:bg-emerald-200 text-emerald-800 text-[11px] font-bold transition inline-flex items-center gap-1 cursor-pointer"
                                >
                                  <i className="fa-solid fa-plus text-[10px]" />
                                  เพิ่มห้อง / กำหนดจำนวนห้อง
                                </button>
                              )}
                              {schoolGradeLevels.length > 1 && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSchoolGradeLevels((prev) => prev.filter((g) => g !== grade));
                                    setSchoolRoomsByGrade((prev) => {
                                      const next = { ...prev };
                                      delete next[grade];
                                      return next;
                                    });
                                  }}
                                  className="px-2 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-600 text-[11px] font-semibold transition inline-flex items-center gap-1 cursor-pointer"
                                  title={`ลบระดับชั้น ${grade} ออกจากโรงเรียน`}
                                >
                                  <i className="fa-solid fa-trash-can text-[10px]" />
                                  <span>ลบชั้น</span>
                                </button>
                              )}
                            </div>
                          </div>
                          <div className="flex flex-wrap gap-1.5">
                            {rooms.map((rm) => (
                              <span
                                key={rm}
                                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-xs font-semibold text-slate-700"
                              >
                                <span>{rm}</span>
                                {!isSingleDefault && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const remaining = rooms.filter((x) => x !== rm);
                                      setSchoolRoomsByGrade((prev) => ({
                                        ...prev,
                                        [grade]: remaining.length <= 1 ? [grade] : remaining,
                                      }));
                                    }}
                                    className="text-slate-400 hover:text-rose-600 cursor-pointer"
                                    title={`ลบห้อง ${rm}`}
                                  >
                                    <i className="fa-solid fa-xmark text-[10px]" />
                                  </button>
                                )}
                              </span>
                            ))}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Teacher-Grouped Class Cards */}
              {loadingSchoolClasses ? (
                <div className="bg-white rounded-2xl border border-slate-200/80 text-center py-16 text-slate-400 text-sm">
                  <i className="fa-solid fa-circle-notch fa-spin text-emerald-600 text-xl mb-2" />
                  <p>กำลังโหลดรายชื่อห้องเรียนแยกตามครู...</p>
                </div>
              ) : visibleGroups.length === 0 ? (
                <div className="bg-white rounded-2xl border border-slate-200/80 text-center py-16 text-slate-400">
                  <i className="fa-solid fa-chalkboard text-3xl opacity-30 mb-2" />
                  <p className="text-sm font-semibold text-slate-600">ไม่พบห้องเรียนหรือรายชื่อครูที่ตรงกับการค้นหา</p>
                  <p className="text-xs mt-1">ลองล้างคำค้นหา หรือกดปุ่ม &ldquo;สร้างห้องเรียนใหม่&rdquo; ด้านบน</p>
                </div>
              ) : (
                <div className="space-y-4">
                  {visibleGroups.map((group) => {
                    const isCollapsed = Boolean(collapsedTeacherIds[group.key]);
                    const totalStudentsInGroup = group.classes.reduce(
                      (sum, c) => sum + (c.studentIds?.length || 0),
                      0,
                    );

                    return (
                      <div
                        key={group.key}
                        className={`bg-white rounded-2xl border shadow-sm overflow-hidden ${
                          group.isUnassigned ? "border-amber-300" : "border-slate-200/80"
                        }`}
                      >
                        {/* Teacher Group Header */}
                        <div
                          className={`px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b ${
                            group.isUnassigned
                              ? "bg-amber-50/70 border-amber-200"
                              : "bg-slate-50/80 border-slate-200/80"
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() =>
                              setCollapsedTeacherIds((prev) => ({
                                ...prev,
                                [group.key]: !prev[group.key],
                              }))
                            }
                            className="flex items-center gap-3 text-left cursor-pointer min-w-0"
                          >
                            <span
                              className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 text-sm ${
                                group.isUnassigned
                                  ? "bg-amber-100 text-amber-700"
                                  : "bg-emerald-100 text-emerald-700"
                              }`}
                            >
                              <i
                                className={`fa-solid ${
                                  group.isUnassigned ? "fa-triangle-exclamation" : "fa-chalkboard-user"
                                }`}
                              />
                            </span>
                            <div className="min-w-0">
                              <div className="flex items-center gap-2 flex-wrap">
                                <h3 className="font-bold text-slate-900 text-sm truncate">
                                  {group.teacherName}
                                </h3>
                                {group.advisorRoom && (() => {
                                  const coAdvisorCount = teacherUsers.filter(
                                    (t) =>
                                      normalizeGradeRoom(t.advisorRoom || t.gradeLevel || "") ===
                                      normalizeGradeRoom(group.advisorRoom || ""),
                                  ).length;
                                  return (
                                    <span className="px-2 py-0.5 rounded-md text-[11px] font-semibold bg-teal-50 text-teal-800 border border-teal-200">
                                      {coAdvisorCount > 1
                                        ? `ที่ปรึกษาร่วม ${group.advisorRoom} (${coAdvisorCount} ท่าน)`
                                        : `ที่ปรึกษา ${group.advisorRoom}`}
                                    </span>
                                  );
                                })()}
                                <span className="px-2 py-0.5 rounded-md text-[11px] font-semibold bg-slate-200/70 text-slate-700">
                                  {group.classes.length} ห้องเรียน
                                </span>
                                <span className="text-[11px] text-slate-500">
                                  ({totalStudentsInGroup} ที่นั่งนักเรียน)
                                </span>
                              </div>
                            </div>
                          </button>

                          <div className="flex items-center gap-2 flex-wrap shrink-0">
                            {!group.isUnassigned && (
                              <div className="inline-flex items-center gap-1.5">
                                <span className="text-[11px] text-slate-500 font-medium hidden md:inline">
                                  ที่ปรึกษาห้อง:
                                </span>
                                <select
                                  disabled={appointingTeacherId === group.teacherId}
                                  value={group.advisorRoom || ""}
                                  onChange={(e) =>
                                    handleAppointTeacherAdvisor(
                                      group.teacherId,
                                      group.teacherName,
                                      e.target.value,
                                    )
                                  }
                                  title="แต่งตั้งครูที่ปรึกษา (เลือกห้องซ้ำกันได้สำหรับครูที่ปรึกษาร่วม)"
                                  className="h-8 px-2.5 rounded-lg border border-slate-200 bg-white text-slate-700 text-xs font-semibold cursor-pointer disabled:opacity-50"
                                >
                                  <option value="">-- ไม่เป็นที่ปรึกษา --</option>
                                  {group.advisorRoom &&
                                    !Object.values(schoolRoomsByGrade)
                                      .flat()
                                      .includes(group.advisorRoom) && (
                                      <option value={group.advisorRoom}>{group.advisorRoom}</option>
                                    )}
                                  {schoolGradeLevels.map((g) => (
                                    <optgroup key={g} label={`ระดับชั้น ${g}`}>
                                      {(schoolRoomsByGrade[g] || [`${g}/1`]).map((rm) => (
                                        <option key={rm} value={rm}>
                                          {rm}
                                        </option>
                                      ))}
                                    </optgroup>
                                  ))}
                                </select>
                                {appointingTeacherId === group.teacherId && (
                                  <i className="fa-solid fa-circle-notch fa-spin text-xs text-emerald-600" />
                                )}
                              </div>
                            )}

                            {!group.isUnassigned && (
                              <button
                                type="button"
                                onClick={() => {
                                  setCreateClassForTeacher({
                                    id: group.teacherId,
                                    name: group.teacherName,
                                    defaultGrade: group.advisorRoom || Object.values(schoolRoomsByGrade).flat()[0] || "ม.2/1",
                                  });
                                  setShowCreateClassModal(true);
                                }}
                                className="px-3 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 text-xs font-semibold transition inline-flex items-center gap-1.5 cursor-pointer"
                              >
                                <i className="fa-solid fa-plus text-[10px]" />
                                <span>เพิ่มห้องให้ครูท่านนี้</span>
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() =>
                                setCollapsedTeacherIds((prev) => ({
                                  ...prev,
                                  [group.key]: !prev[group.key],
                                }))
                              }
                              className="w-8 h-8 rounded-lg hover:bg-slate-200/60 text-slate-500 inline-flex items-center justify-center transition cursor-pointer"
                              aria-label={isCollapsed ? "ขยายรายการห้องเรียน" : "ย่อรายการห้องเรียน"}
                            >
                              <i className={`fa-solid fa-chevron-${isCollapsed ? "down" : "up"} text-xs`} />
                            </button>
                          </div>
                        </div>

                        {/* Teacher's Classes Table */}
                        {!isCollapsed && (
                          group.classes.length === 0 ? (
                            <div className="px-5 py-6 text-center text-xs text-slate-400">
                              คุณครูท่านนี้ยังไม่มีห้องเรียนในระบบ — กดปุ่ม <strong>&ldquo;เพิ่มห้องให้ครูท่านนี้&rdquo;</strong> ด้านบนเพื่อสร้างห้องเรียนได้เลย
                            </div>
                          ) : (
                            <div className="overflow-x-auto">
                              <table className="w-full text-left text-sm">
                                <thead className="bg-slate-50/50 text-xs font-semibold text-slate-500 border-b border-slate-100">
                                  <tr>
                                    <th className="py-2.5 px-4 w-10 text-center">#</th>
                                    <th className="py-2.5 px-4">ระดับชั้น</th>
                                    <th className="py-2.5 px-4">ชื่อวิชา / ห้องเรียน</th>
                                    <th className="py-2.5 px-4 text-center">รหัสเข้าห้อง</th>
                                    <th className="py-2.5 px-4 text-center">นักเรียน</th>
                                    <th className="py-2.5 px-4 text-center">ย้าย / มอบหมายครู</th>
                                    <th className="py-2.5 px-4 text-right">การจัดการ</th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100">
                                  {group.classes.map((cls, idx) => {
                                    const isAssigning = assigningAdvisorId === cls.id;
                                    return (
                                      <tr key={cls.id} className="hover:bg-slate-50/60 transition">
                                        <td className="py-3 px-4 text-center text-xs text-slate-400 font-mono">
                                          {idx + 1}
                                        </td>
                                        <td className="py-3 px-4 font-semibold text-slate-800">
                                          <span className="inline-flex items-center px-2.5 py-0.5 rounded-md text-xs font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200">
                                            {cls.gradeLevel || "-"}
                                          </span>
                                        </td>
                                        <td className="py-3 px-4">
                                          <div className="flex items-center gap-2 flex-wrap">
                                            <Link
                                              href={`/teacher/classes/${cls.id}`}
                                              className="font-semibold text-slate-800 hover:text-emerald-700 hover:underline"
                                            >
                                              {cls.name}
                                            </Link>
                                            {cls.lineGroupId && cls.lineNotifyEnabled !== false && (
                                              <span
                                                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200"
                                                title={cls.lineGroupName || cls.lineGroupId}
                                              >
                                                <i className="fa-brands fa-line" /> LINE
                                              </span>
                                            )}
                                          </div>
                                        </td>
                                        <td className="py-3 px-4 text-center font-mono text-xs text-slate-500">
                                          {cls.joinCode}
                                        </td>
                                        <td className="py-3 px-4 text-center">
                                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-slate-100 text-slate-700">
                                            <i className="fa-solid fa-users text-[10px]" />
                                            {cls.studentIds?.length || 0} คน
                                          </span>
                                        </td>
                                        <td className="py-3 px-4 text-center">
                                          <div className="inline-flex items-center gap-1.5">
                                            <select
                                              disabled={isAssigning}
                                              value={cls.teacherId || "unassigned"}
                                              onChange={(e) => {
                                                const val = e.target.value;
                                                if (val === "unassigned") {
                                                  handleAssignAdvisor(cls.id, null);
                                                } else {
                                                  const foundTeacher = teacherUsers.find(
                                                    (u) => (u.id || u.uid) === val,
                                                  );
                                                  if (foundTeacher) handleAssignAdvisor(cls.id, foundTeacher);
                                                }
                                              }}
                                              className="text-xs px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-700 font-medium focus:outline-none focus:ring-2 focus:ring-emerald-500/20 cursor-pointer disabled:opacity-50"
                                            >
                                              <option value="unassigned">-- ยังไม่ระบุ --</option>
                                              {teacherUsers.map((t) => (
                                                <option key={t.id || t.uid} value={t.id || t.uid}>
                                                  {t.fullName || t.displayName || t.email}{" "}
                                                  {t.advisorRoom ? `(${t.advisorRoom})` : ""}
                                                </option>
                                              ))}
                                            </select>
                                            {isAssigning && (
                                              <i className="fa-solid fa-circle-notch fa-spin text-xs text-emerald-600" />
                                            )}
                                          </div>
                                        </td>
                                        <td className="py-3 px-4 text-right">
                                          <div className="inline-flex items-center gap-1">
                                            <Link
                                              href={`/teacher/classes/${cls.id}`}
                                              className="px-2.5 py-1.5 rounded-lg text-emerald-700 hover:bg-emerald-50 text-xs font-semibold transition inline-flex items-center gap-1"
                                              title="เข้าจัดการห้องเรียนนี้"
                                            >
                                              <i className="fa-solid fa-arrow-up-right-from-square text-[11px]" />
                                            </Link>
                                            <button
                                              type="button"
                                              disabled={deletingClassId === cls.id}
                                              onClick={() => handleDeleteSchoolClass(cls.id, cls.name)}
                                              className="px-2.5 py-1.5 rounded-lg text-rose-600 hover:bg-rose-50 text-xs font-semibold transition cursor-pointer disabled:opacity-50 inline-flex items-center gap-1"
                                              title="ลบห้องเรียนนี้"
                                            >
                                              {deletingClassId === cls.id ? (
                                                <i className="fa-solid fa-circle-notch fa-spin text-xs" />
                                              ) : (
                                                <i className="fa-solid fa-trash-can text-xs" />
                                              )}
                                            </button>
                                          </div>
                                        </td>
                                      </tr>
                                    );
                                  })}
                                </tbody>
                              </table>
                            </div>
                          )
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })()}

        {/* TAB 7: SCHOOL AI DIVISIONS & LANGMIND LINE INTEGRATION */}
        {activeTab === "langmind" && (
          <div className="space-y-6 animate-fade-in">
            {/* School AI Divisions Self-Service Manager (4 ฝ่ายมาตรฐาน + เพิ่ม/แก้ไขได้เอง) */}
            <SchoolAiAgentsManager />

            {/* Header & Status Card */}
            <div className="bg-white rounded-2xl border border-slate-200/80 p-6 shadow-sm">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div>
                  <h2 className="text-base font-bold text-slate-800 flex items-center gap-2">
                    <span className="w-8 h-8 rounded-lg bg-purple-100 text-purple-700 flex items-center justify-center text-sm">
                      <i className="fa-solid fa-brain" />
                    </span>
                    เชื่อมต่อ AI LangMind กับ LINE OA (กลุ่มและแชทส่วนตัว)
                  </h2>
                  <p className="text-xs text-slate-500 mt-1">
                    ระบบจะส่งต่อข้อความการสนทนาและคำถามในกลุ่มไปยัง AI Agent ของ LangMind เพื่อตอบคำถามอัตโนมัติตามเอกสารของสถานศึกษา
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <span
                    className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold ${
                      langmindUrl && langmindEnabled
                        ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                        : "bg-slate-100 text-slate-600 border border-slate-200"
                    }`}
                  >
                    <span
                      className={`w-2 h-2 rounded-full ${
                        langmindUrl && langmindEnabled ? "bg-emerald-500 animate-pulse" : "bg-slate-400"
                      }`}
                    />
                    {langmindUrl && langmindEnabled ? "เชื่อมต่อ AI แล้ว" : "ยังไม่ได้ระบุ Webhook URL"}
                  </span>
                </div>
              </div>
            </div>

            {/* Webhook Configuration Form */}
            <div className="bg-white rounded-2xl border border-slate-200/80 p-6 shadow-sm">
              <form onSubmit={handleSaveLangMind} className="space-y-5">
                <div className="flex items-center gap-2 pb-2 border-b border-slate-100">
                  <i className="fa-solid fa-link text-purple-600" />
                  <h3 className="text-sm font-bold text-slate-800">ตั้งค่า LangMind Webhook Endpoint</h3>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5 flex items-center justify-between">
                    <span>LangMind Webhook URL (จาก langmind.in.th)</span>
                    <span className="text-[11px] text-purple-600 font-normal">เช่น https://api.langmind.in.th/webhook/...</span>
                  </label>
                  <div className="relative">
                    <input
                      type="url"
                      value={langmindUrl}
                      onChange={(e) => setLangmindUrl(e.target.value)}
                      placeholder="วาง Webhook URL ของ AI Agent จาก LangMind ที่นี่..."
                      className="w-full px-4 py-2.5 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-purple-500 font-mono text-xs sm:text-sm text-slate-800 placeholder:text-slate-400 transition"
                    />
                    <i className="fa-solid fa-globe absolute right-3.5 top-3.5 text-slate-400 text-xs pointer-events-none" />
                  </div>
                  <p className="text-[11px] text-slate-500 mt-1">
                    คัดลอก Webhook URL มาจากหน้าจัดการ AI Agent บน LangMind (Channels &gt; LINE)
                  </p>
                </div>

                <div className="flex items-center gap-3 pt-1">
                  <input
                    type="checkbox"
                    id="enable-langmind"
                    checked={langmindEnabled}
                    onChange={(e) => setLangmindEnabled(e.target.checked)}
                    className="w-4 h-4 rounded text-purple-600 focus:ring-purple-500 border-slate-300"
                  />
                  <label htmlFor="enable-langmind" className="text-xs font-semibold text-slate-700 cursor-pointer">
                    เปิดใช้งาน AI LangMind ตอบคำถามในกลุ่มและแชท LINE OA อัตโนมัติ
                  </label>
                </div>

                <div className="pt-2">
                  <button
                    type="submit"
                    disabled={savingLangmind}
                    className="px-5 py-2.5 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-xs sm:text-sm font-semibold shadow-sm transition disabled:opacity-50 inline-flex items-center gap-2 cursor-pointer"
                  >
                    {savingLangmind ? (
                      <>
                        <i className="fa-solid fa-circle-notch fa-spin text-xs" />
                        <span>กำลังบันทึก...</span>
                      </>
                    ) : (
                      <>
                        <i className="fa-solid fa-floppy-disk" />
                        <span>บันทึกการตั้งค่า LangMind</span>
                      </>
                    )}
                  </button>
                </div>
              </form>
            </div>

            {/* Step-by-Step Guide for LINE Group Chat */}
            <div className="bg-gradient-to-br from-purple-50/60 to-indigo-50/40 rounded-2xl border border-purple-200/70 p-6 shadow-sm space-y-4">
              <div className="flex items-center gap-2 pb-2 border-b border-purple-200/50">
                <i className="fa-solid fa-users text-purple-700 text-base" />
                <h3 className="text-sm font-bold text-slate-900">
                  คู่มือตั้งค่า: วิธีดึง LINE OA และ AI LangMind เข้าหน้าคุยในกลุ่ม
                </h3>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="bg-white p-4 rounded-xl border border-purple-100 shadow-xs space-y-2">
                  <div className="w-7 h-7 rounded-lg bg-purple-600 text-white flex items-center justify-center font-bold text-xs">
                    1
                  </div>
                  <h4 className="text-xs font-bold text-slate-800">เปิดอนุญาตให้บอทเข้ากลุ่ม</h4>
                  <p className="text-[11px] text-slate-600 leading-relaxed">
                    เข้าสู่ <strong>LINE Official Account Manager</strong> (chat.line.biz) &gt; ไปที่ <strong>การตั้งค่า (Settings)</strong> &gt; <strong>การตั้งค่าการตอบกลับ</strong> &gt; ติ๊กเลือก <strong>"อนุญาตให้บัญชีเข้าร่วมกลุ่มและแชทหลายคน"</strong>
                  </p>
                </div>

                <div className="bg-white p-4 rounded-xl border border-purple-100 shadow-xs space-y-2">
                  <div className="w-7 h-7 rounded-lg bg-purple-600 text-white flex items-center justify-center font-bold text-xs">
                    2
                  </div>
                  <h4 className="text-xs font-bold text-slate-800">ใส่ Webhook URL ด้านบน</h4>
                  <p className="text-[11px] text-slate-600 leading-relaxed">
                    นำ Webhook URL ของ Agent ที่สร้างบน <strong>langmind.in.th</strong> มาวางลงในช่องด้านบน แล้วกด <strong>"บันทึกการตั้งค่า"</strong>
                  </p>
                </div>

                <div className="bg-white p-4 rounded-xl border border-purple-100 shadow-xs space-y-2">
                  <div className="w-7 h-7 rounded-lg bg-purple-600 text-white flex items-center justify-center font-bold text-xs">
                    3
                  </div>
                  <h4 className="text-xs font-bold text-slate-800">เชิญ LINE OA เข้ากลุ่ม</h4>
                  <p className="text-[11px] text-slate-600 leading-relaxed">
                    เปิดแอป LINE ในมือถือ เข้าห้องกลุ่มที่ต้องการ กด <strong>"เชิญเพื่อน"</strong> แล้วเลือกบัญชี LINE Official Account ของโรงเรียนเข้ากลุ่มได้ทันที!
                  </p>
                </div>
              </div>

              <div className="bg-white/80 p-3.5 rounded-xl border border-purple-100 text-xs text-slate-600 flex items-start gap-2.5">
                <i className="fa-solid fa-circle-check text-emerald-600 mt-0.5 text-sm shrink-0" />
                <div className="leading-relaxed">
                  <strong className="text-slate-800 font-semibold">ระบบ Dual-Engine ทำงานอัตโนมัติ:</strong>{" "}
                  เมื่อมีคนพิมพ์รหัสนักเรียนหรือกดเมนู ระบบ EduConnect360 จะดึงผลการเรียน/เช็คชื่อให้ทันที และเมื่อมีสมาชิกในกลุ่มพิมพ์ถามคำถามทั่วไป ระบบจะส่งต่อไปให้ <strong>AI LangMind</strong> ดึงคำตอบจากเอกสารโรงเรียนมาตอบให้อัตโนมัติโดยไม่รบกวนการคุยปกติในกลุ่ม
                </div>
              </div>
            </div>
          </div>
        )}

        {/* TAB 8: GOOGLE DRIVE STORAGE */}
        {activeTab === "drive" && (
          <div className="space-y-6 animate-fade-in">
            <SchoolDriveSettingsCard />
          </div>
        )}

        {/* TAB 9: GRADES & PROMOTION */}
        {activeTab === "grades-promotion" && (
          <AdminGradesPromotionTab
            schoolUsers={users}
            schoolClasses={schoolClasses}
          />
        )}
      </main>

      <CreateStudentDialog
        open={showCreateStudent}
        onClose={() => setShowCreateStudent(false)}
        onSuccess={() => loadUsersAndTokens()}
      />

      <AdminCreateClassModal
        open={showCreateClassModal}
        onClose={() => {
          setShowCreateClassModal(false);
          setCreateClassForTeacher(null);
        }}
        onSuccess={() => {
          loadSchoolClasses();
          loadUsersAndTokens();
        }}
        teachers={users.filter((u) => u.role === "teacher" || u.role === "admin")}
        defaultTeacherId={createClassForTeacher?.id || null}
        defaultGrade={createClassForTeacher?.defaultGrade || ""}
        schoolGradeLevels={schoolGradeLevels}
        schoolRoomsByGrade={schoolRoomsByGrade}
      />

      <TeacherProfileModal
        open={showContactModal}
        onClose={() => setShowContactModal(false)}
      />

      <TeacherProfileModal
        open={!!editingTeacherUser}
        targetUser={editingTeacherUser}
        onClose={() => setEditingTeacherUser(null)}
        onSuccess={() => loadUsersAndTokens()}
      />
    </div>
  );
}
