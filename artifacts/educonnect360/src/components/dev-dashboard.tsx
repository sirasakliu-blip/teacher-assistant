import { useEffect, useMemo, useState } from "react";
import { collection, deleteDoc, doc, getDocs, writeBatch } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/hooks/use-toast";
import { useThemeToggle } from "@/components/teacher-nav";
import type { AdminInvite, AdminWhitelist, User } from "@/types";
import {
  addAdminToWhitelist,
  createAdminInvite,
  deleteAdminFromWhitelist,
  deleteAdminInvite,
  deleteUserFromSystem,
  getAllAdminWhitelist,
  getAllUsers,
  subscribeAdminInvites,
  updateUserRole,
} from "@/lib/firestore";

const FIRESTORE_COLLECTIONS_META: Array<{
  id: string;
  label: string;
  category: "junk" | "school_data";
  inspectOnly?: boolean;
}> = [
  { id: "users", label: "users (บัญชีผู้ใช้ทั้งหมดในระบบ)", category: "school_data", inspectOnly: true },
  { id: "admin_logs", label: "admin_logs (Log เก่าที่เลิกใช้แล้ว)", category: "junk" },
  { id: "line_logs", label: "line_logs (Log LINE เก่าที่เลิกใช้แล้ว)", category: "junk" },
  { id: "parent_bindings", label: "parent_bindings (ผูกผู้ปกครองแบบเก่า)", category: "junk" },
  { id: "student_summaries", label: "student_summaries (สรุปนักเรียนเก่า)", category: "junk" },
  { id: "assignments", label: "assignments (การบ้าน)", category: "school_data" },
  { id: "submissions", label: "submissions (งานที่นักเรียนส่ง)", category: "school_data" },
  { id: "attendance", label: "attendance (บันทึกเช็กชื่อ)", category: "school_data" },
  { id: "sessions", label: "sessions (เซสชัน QR เช็กชื่อ)", category: "school_data" },
  { id: "classes", label: "classes (ห้องเรียน)", category: "school_data" },
  { id: "schedules", label: "schedules (ตารางเรียน)", category: "school_data" },
  { id: "teacher_schedules", label: "teacher_schedules (ตารางสอนครู)", category: "school_data" },
  { id: "announcements", label: "announcements (ประกาศ)", category: "school_data" },
  { id: "leave_requests", label: "leave_requests (ใบลาเรียน)", category: "school_data" },
  { id: "teacher_invites", label: "teacher_invites (รหัสลงทะเบียนครู)", category: "school_data" },
  { id: "admin_invites", label: "admin_invites (โค้ดสมัคร Admin)", category: "school_data" },
  { id: "students", label: "students (รายชื่อนักเรียนแยก)", category: "school_data" },
  { id: "teachers", label: "teachers (ข้อมูลติดต่อครูแยก)", category: "school_data" },
  { id: "parent_view_tokens", label: "parent_view_tokens (ลิงก์ผู้ปกครอง)", category: "school_data" },
  { id: "parent_line_links", label: "parent_line_links (LINE ผู้ปกครอง)", category: "school_data" },
  { id: "line_groups", label: "line_groups (กลุ่ม LINE ประจำชั้น)", category: "school_data" },
  { id: "school_grade_locks", label: "school_grade_locks (ล็อกเกรด)", category: "school_data" },
  { id: "course_grade_configs", label: "course_grade_configs (สัดส่วนคะแนน)", category: "school_data" },
  { id: "student_grades", label: "student_grades (ผลการเรียน)", category: "school_data" },
  { id: "homeroom_substitutes", label: "homeroom_substitutes (ครูเช็กชื่อแทน)", category: "school_data" },
  { id: "substitute_checkin_logs", label: "substitute_checkin_logs (สถิติเช็กชื่อแทน)", category: "school_data" },
  { id: "system_settings", label: "system_settings (ตั้งค่า AI / LangMind)", category: "school_data" },
  { id: "schools", label: "schools (ข้อมูลโรงเรียน)", category: "school_data" },
];

export function DevDashboard() {
  const { profile, firebaseUser, logout } = useAuth();
  const { toast } = useToast();
  const { isDark, toggleTheme } = useThemeToggle();

  // 1. Admin Invite Codes (ADM-XXXXXX)
  const [adminInvites, setAdminInvites] = useState<AdminInvite[]>([]);
  const [inviteNote, setInviteNote] = useState("");
  const [creatingInvite, setCreatingInvite] = useState(false);
  const [deletingInviteCode, setDeletingInviteCode] = useState<string | null>(null);

  // 2. Per-School Admins (ONLY role === "admin" & "dev" — NO teachers/students shown)
  const [adminAccounts, setAdminAccounts] = useState<User[]>([]);
  const [loadingAdmins, setLoadingAdmins] = useState(true);
  const [searchAdmin, setSearchAdmin] = useState("");
  const [revokingUid, setRevokingUid] = useState<string | null>(null);
  const [deletingUid, setDeletingUid] = useState<string | null>(null);

  // 3. Admin Whitelist
  const [whitelist, setWhitelist] = useState<AdminWhitelist[]>([]);
  const [newWhitelistEmail, setNewWhitelistEmail] = useState("");
  const [newWhitelistNote, setNewWhitelistNote] = useState("");
  const [addingWhitelist, setAddingWhitelist] = useState(false);
  const [deletingWhitelistEmail, setDeletingWhitelistEmail] = useState<string | null>(null);

  // 4. Firestore Collection Cleanup (Tick & Delete)
  const [collectionCounts, setCollectionCounts] = useState<Record<string, number | null>>({});
  const [scanningCollections, setScanningCollections] = useState(false);
  const [selectedCollections, setSelectedCollections] = useState<Set<string>>(
    () => new Set(["admin_logs", "line_logs", "parent_bindings", "student_summaries"]),
  );
  const [confirmCleanupOpen, setConfirmCleanupOpen] = useState(false);
  const [deletingCollections, setDeletingCollections] = useState(false);
  const [inspectingCollection, setInspectingCollection] = useState<{ id: string; label: string } | null>(null);
  const [inspectDocs, setInspectDocs] = useState<Array<{ id: string; data: Record<string, unknown> }>>([]);
  const [loadingInspect, setLoadingInspect] = useState(false);
  const [deletingSingleDocId, setDeletingSingleDocId] = useState<string | null>(null);
  const [selectedInspectDocIds, setSelectedInspectDocIds] = useState<Set<string>>(() => new Set());
  const [deletingSelectedDocs, setDeletingSelectedDocs] = useState(false);

  useEffect(() => {
    const unsub = subscribeAdminInvites((list) => {
      setAdminInvites(list);
    });
    return () => unsub();
  }, []);

  async function loadDevData() {
    setLoadingAdmins(true);
    try {
      const [allUsers, wl] = await Promise.all([getAllUsers(), getAllAdminWhitelist()]);
      const onlyAdminsAndDevs = allUsers
        .filter((u) => u.role === "admin" || u.role === "dev")
        .sort((a, b) => {
          if (a.role !== b.role) return a.role === "dev" ? -1 : 1;
          return (a.schoolName || "").localeCompare(b.schoolName || "", "th");
        });
      setAdminAccounts(onlyAdminsAndDevs);
      setWhitelist(wl);
    } catch (err) {
      toast({
        variant: "destructive",
        title: "โหลดข้อมูลไม่สำเร็จ",
        description: err instanceof Error ? err.message : "กรุณาลองใหม่อีกครั้ง",
      });
    } finally {
      setLoadingAdmins(false);
    }
  }

  useEffect(() => {
    loadDevData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function handleCreateAdminInvite(e: React.FormEvent) {
    e.preventDefault();
    setCreatingInvite(true);
    try {
      const created = await createAdminInvite({
        createdByUid: profile?.id || firebaseUser?.uid || "dev",
        createdByName: profile?.displayName || profile?.fullName || "Developer",
        note: inviteNote.trim(),
      });
      setInviteNote("");
      toast({
        title: "สร้างโค้ดสมัคร Admin สำเร็จ",
        description: `รหัส: ${created.code} (ใช้ได้ 1 ครั้ง สำหรับโรงเรียนละ 1 แอดมิน)`,
      });
    } catch (err) {
      toast({
        variant: "destructive",
        title: "สร้างโค้ดสมัคร Admin ไม่สำเร็จ",
        description: err instanceof Error ? err.message : "กรุณาตรวจสอบ firestore.rules บน Firebase Console",
      });
    } finally {
      setCreatingInvite(false);
    }
  }

  async function handleCopyCode(code: string) {
    try {
      await navigator.clipboard.writeText(code);
      toast({ title: "คัดลอกรหัสแล้ว", description: code });
    } catch {
      toast({ variant: "destructive", title: "คัดลอกไม่สำเร็จ" });
    }
  }

  async function handleDeleteInvite(code: string) {
    setDeletingInviteCode(code);
    try {
      await deleteAdminInvite(code);
      toast({ title: "ลบรหัสสมัคร Admin สำเร็จ", description: code });
    } catch (err) {
      toast({
        variant: "destructive",
        title: "ลบรหัสไม่สำเร็จ",
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setDeletingInviteCode(null);
    }
  }

  async function handleRevokeAdmin(user: User) {
    if (user.id === (profile?.id || profile?.uid)) return;
    setRevokingUid(user.id);
    try {
      await updateUserRole(user.id, "teacher");
      toast({
        title: "ถอดสิทธิ์แอดมินสำเร็จ",
        description: `เปลี่ยน ${user.fullName || user.displayName || user.email} เป็นคุณครูแล้ว (โรงเรียนสามารถสมัคร Admin ใหม่แทนได้)`,
      });
      await loadDevData();
    } catch (err) {
      toast({
        variant: "destructive",
        title: "ถอดสิทธิ์ไม่สำเร็จ",
        description:
          err instanceof Error
            ? `${err.message} (กรุณาตรวจสอบว่าได้ Publish firestore.rules ล่าสุดแล้ว)`
            : undefined,
      });
    } finally {
      setRevokingUid(null);
    }
  }

  async function handleDeleteAdminAccount(user: User) {
    if (user.id === (profile?.id || profile?.uid)) return;
    setDeletingUid(user.id);
    try {
      await deleteUserFromSystem(user.id);
      toast({
        title: "ลบบัญชีแอดมินสำเร็จ",
        description: `ลบบัญชี ${user.fullName || user.displayName || user.email} ออกจากระบบแล้ว`,
      });
      await loadDevData();
    } catch (err) {
      toast({
        variant: "destructive",
        title: "ลบบัญชีไม่สำเร็จ",
        description:
          err instanceof Error
            ? `${err.message} (กรุณาตรวจสอบว่าได้ Publish firestore.rules ล่าสุดแล้ว)`
            : undefined,
      });
    } finally {
      setDeletingUid(null);
    }
  }

  async function handleAddWhitelist(e: React.FormEvent) {
    e.preventDefault();
    const clean = newWhitelistEmail.trim().toLowerCase();
    if (!clean) return;
    setAddingWhitelist(true);
    try {
      await addAdminToWhitelist(clean, newWhitelistNote.trim(), {
        uid: profile?.id || firebaseUser?.uid || "dev",
        name: profile?.displayName || profile?.fullName || "Developer",
      });
      setNewWhitelistEmail("");
      setNewWhitelistNote("");
      toast({ title: "เพิ่มอีเมลใน Admin Whitelist สำเร็จ", description: clean });
      await loadDevData();
    } catch (err) {
      toast({
        variant: "destructive",
        title: "เพิ่มอีเมลไม่สำเร็จ",
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setAddingWhitelist(false);
    }
  }

  async function handleDeleteWhitelist(email: string) {
    setDeletingWhitelistEmail(email);
    try {
      await deleteAdminFromWhitelist(email);
      toast({ title: "ลบอีเมลออกจาก Whitelist สำเร็จ", description: email });
      await loadDevData();
    } catch (err) {
      toast({
        variant: "destructive",
        title: "ลบอีเมลไม่สำเร็จ",
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setDeletingWhitelistEmail(null);
    }
  }

  const schoolAdminCounts = useMemo(() => {
    const counts = new Map<string, number>();
    adminAccounts
      .filter((u) => u.role === "admin" && u.schoolId)
      .forEach((u) => {
        counts.set(u.schoolId!, (counts.get(u.schoolId!) || 0) + 1);
      });
    return counts;
  }, [adminAccounts]);

  const filteredAdmins = useMemo(() => {
    const q = searchAdmin.trim().toLowerCase();
    const onlySchoolAdmins = adminAccounts.filter((u) => u.role === "admin");
    if (!q) return onlySchoolAdmins;
    return onlySchoolAdmins.filter(
      (u) =>
        (u.schoolName || "").toLowerCase().includes(q) ||
        (u.fullName || "").toLowerCase().includes(q) ||
        (u.displayName || "").toLowerCase().includes(q) ||
        (u.email || "").toLowerCase().includes(q) ||
        (u.province || "").toLowerCase().includes(q),
    );
  }, [adminAccounts, searchAdmin]);

  const unusedInvitesCount = adminInvites.filter((i) => !i.isUsed).length;
  const totalSchoolAdmins = adminAccounts.filter((u) => u.role === "admin").length;

  async function handleScanCollections() {
    if (!db) return;
    setScanningCollections(true);
    try {
      const results = await Promise.all(
        FIRESTORE_COLLECTIONS_META.map(async (col) => {
          try {
            const snap = await getDocs(collection(db!, col.id));
            return [col.id, snap.size] as const;
          } catch {
            return [col.id, null] as const;
          }
        }),
      );
      setCollectionCounts(Object.fromEntries(results));
      toast({ title: "ตรวจสอบจำนวนเอกสารใน Firestore สำเร็จ" });
    } catch (err) {
      toast({
        variant: "destructive",
        title: "ตรวจสอบคอลเลกชันไม่สำเร็จ",
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setScanningCollections(false);
    }
  }

  function toggleCollectionSelection(id: string) {
    setSelectedCollections((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function handleBulkDeleteCollections() {
    if (!db || selectedCollections.size === 0) return;
    setDeletingCollections(true);
    let totalDeleted = 0;
    const failed: string[] = [];

    try {
      for (const colId of Array.from(selectedCollections)) {
        try {
          const snap = await getDocs(collection(db, colId));
          if (snap.empty) continue;
          const docs = snap.docs;
          for (let i = 0; i < docs.length; i += 400) {
            const batch = writeBatch(db);
            docs.slice(i, i + 400).forEach((d) => batch.delete(d.ref));
            await batch.commit();
            totalDeleted += Math.min(400, docs.length - i);
          }
        } catch {
          failed.push(colId);
        }
      }

      if (failed.length > 0) {
        toast({
          variant: "destructive",
          title: `ลบสำเร็จ ${totalDeleted} รายการ (ไม่สำเร็จ ${failed.length} คอลเลกชัน)`,
          description: `คอลเลกชันที่ไม่สามารถลบได้: ${failed.join(", ")} (กรุณา Publish firestore.rules ล่าสุดก่อน)`,
        });
      } else {
        toast({
          title: "ล้างข้อมูลคอลเลกชันที่เลือกสำเร็จ",
          description: `ลบเอกสารทั้งหมด ${totalDeleted} รายการเรียบร้อยแล้ว`,
        });
      }
      setConfirmCleanupOpen(false);
      await handleScanCollections();
    } finally {
      setDeletingCollections(false);
    }
  }

  function isProtectedInspectDoc(colId: string, item: { id: string; data: Record<string, unknown> }): boolean {
    if (colId !== "users") return false;
    const myUid = profile?.id || profile?.uid || "";
    return item.id === myUid || item.data.role === "dev";
  }

  async function handleInspectCollection(col: { id: string; label: string }) {
    if (!db) return;
    setInspectingCollection(col);
    setLoadingInspect(true);
    setInspectDocs([]);
    setSelectedInspectDocIds(new Set());
    try {
      const snap = await getDocs(collection(db, col.id));
      const docs = snap.docs.slice(0, 100).map((d) => ({
        id: d.id,
        data: d.data() as Record<string, unknown>,
      }));
      setInspectDocs(docs);
      setCollectionCounts((prev) => ({ ...prev, [col.id]: snap.size }));
    } catch (err) {
      toast({
        variant: "destructive",
        title: `ไม่สามารถเปิดดูข้อมูลใน ${col.id} ได้`,
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setLoadingInspect(false);
    }
  }

  function toggleInspectDocSelection(docId: string) {
    setSelectedInspectDocIds((prev) => {
      const next = new Set(prev);
      if (next.has(docId)) next.delete(docId);
      else next.add(docId);
      return next;
    });
  }

  async function handleDeleteSelectedInspectDocs() {
    if (!db || !inspectingCollection || selectedInspectDocIds.size === 0) return;
    setDeletingSelectedDocs(true);
    try {
      const colId = inspectingCollection.id;
      const targetIds = Array.from(selectedInspectDocIds).filter((id) => {
        const found = inspectDocs.find((d) => d.id === id);
        return found ? !isProtectedInspectDoc(colId, found) : true;
      });
      for (let i = 0; i < targetIds.length; i += 400) {
        const batch = writeBatch(db);
        targetIds.slice(i, i + 400).forEach((id) => {
          batch.delete(doc(db!, colId, id));
        });
        await batch.commit();
      }
      const deletedSet = new Set(targetIds);
      setInspectDocs((prev) => prev.filter((d) => !deletedSet.has(d.id)));
      setSelectedInspectDocIds(new Set());
      setCollectionCounts((prev) => ({
        ...prev,
        [colId]:
          typeof prev[colId] === "number"
            ? Math.max(0, (prev[colId] as number) - targetIds.length)
            : prev[colId],
      }));
      toast({
        title: "ลบรายการที่เลือกสำเร็จ",
        description: `ลบ ${targetIds.length} รายการออกจาก ${colId} แล้ว`,
      });
    } catch (err) {
      toast({
        variant: "destructive",
        title: "ลบรายการที่เลือกไม่สำเร็จ",
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setDeletingSelectedDocs(false);
    }
  }

  async function handleDeleteSingleDoc(colId: string, docId: string) {
    if (!db) return;
    setDeletingSingleDocId(docId);
    try {
      await deleteDoc(doc(db, colId, docId));
      setInspectDocs((prev) => prev.filter((d) => d.id !== docId));
      setCollectionCounts((prev) => ({
        ...prev,
        [colId]: typeof prev[colId] === "number" ? Math.max(0, (prev[colId] as number) - 1) : prev[colId],
      }));
      toast({ title: "ลบรายการสำเร็จ", description: `${colId}/${docId}` });
    } catch (err) {
      toast({
        variant: "destructive",
        title: "ลบรายการไม่สำเร็จ",
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setDeletingSingleDocId(null);
    }
  }

  return (
    <div className="min-h-[100dvh] w-full bg-background pb-16 font-sans">
      {/* Top Bar */}
      <header className="sticky top-0 z-20 w-full nav-frosted border-b border-border">
        <div className="max-w-6xl mx-auto h-16 px-4 sm:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-indigo-600 text-white flex items-center justify-center shrink-0">
              <i className="fa-solid fa-crown text-sm" />
            </div>
            <div className="min-w-0">
              <h1 className="font-bold text-foreground leading-tight text-sm sm:text-base truncate flex items-center gap-2">
                <span>แผงควบคุม Developer (Superadmin)</span>
                <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-indigo-600 text-white uppercase">
                  DEV
                </span>
              </h1>
              <p className="text-xs text-muted-foreground hidden sm:block truncate">
                ออกโค้ดสมัคร Admin และตรวจสอบผู้ดูแลระบบประจำแต่ละสถานศึกษา (จำกัดโรงเรียนละ 1 แอดมิน)
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <span className="hidden md:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium bg-indigo-50 text-indigo-700 border border-indigo-200">
              <i className="fa-solid fa-code text-[11px]" />
              <span className="max-w-[180px] truncate">{profile?.email || firebaseUser?.email}</span>
            </span>

            <button
              type="button"
              onClick={toggleTheme}
              className="h-9 w-9 rounded-lg border border-border bg-card hover:bg-muted text-muted-foreground hover:text-foreground inline-flex items-center justify-center cursor-pointer"
              title={isDark ? "สลับเป็นโหมดสว่าง" : "สลับเป็นโหมดมืด"}
            >
              <i className={`fa-solid ${isDark ? "fa-sun" : "fa-moon"} text-xs`} />
            </button>

            <button
              type="button"
              onClick={logout}
              className="h-9 px-3 rounded-lg border border-border bg-card hover:bg-muted text-muted-foreground hover:text-foreground text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <i className="fa-solid fa-right-from-bracket" />
              <span className="hidden sm:inline">ออกจากระบบ</span>
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 sm:px-6 pt-6 space-y-6">
        {/* Overview Cards */}
        <section className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="bg-card border border-border rounded-2xl p-5 shadow-2xs">
            <p className="text-xs font-semibold text-purple-600 flex items-center gap-1.5">
              <i className="fa-solid fa-building-shield" /> แอดมินประจำโรงเรียนทั้งหมด
            </p>
            <p className="text-3xl font-extrabold text-foreground mt-1">{totalSchoolAdmins}</p>
            <p className="text-[11px] text-muted-foreground mt-1">
              จำกัดโรงเรียนละ 1 บัญชี Admin (ครู/นักเรียนให้แอดมินโรงเรียนจัดการเอง)
            </p>
          </div>

          <div className="bg-card border border-border rounded-2xl p-5 shadow-2xs">
            <p className="text-xs font-semibold text-indigo-600 flex items-center gap-1.5">
              <i className="fa-solid fa-key" /> โค้ดสมัคร Admin ที่พร้อมใช้งาน
            </p>
            <p className="text-3xl font-extrabold text-foreground mt-1">{unusedInvitesCount}</p>
            <p className="text-[11px] text-muted-foreground mt-1">
              จากทั้งหมด {adminInvites.length} โค้ด (ใช้ได้ 1 ครั้งต่อ 1 โรงเรียน)
            </p>
          </div>

          <div className="bg-card border border-border rounded-2xl p-5 shadow-2xs">
            <p className="text-xs font-semibold text-emerald-600 flex items-center gap-1.5">
              <i className="fa-solid fa-envelope-circle-check" /> อีเมลใน Admin Whitelist
            </p>
            <p className="text-3xl font-extrabold text-foreground mt-1">{whitelist.length}</p>
            <p className="text-[11px] text-muted-foreground mt-1">
              อีเมลที่อนุมัติล่วงหน้าให้ลงทะเบียนเป็นแอดมินได้
            </p>
          </div>
        </section>

        {/* Section 1: Generate Admin Invite Codes (ADM-XXXXXX) */}
        <section className="bg-card border border-border rounded-2xl shadow-2xs overflow-hidden">
          <div className="p-5 border-b border-border">
            <h2 className="text-base font-bold text-foreground flex items-center gap-2">
              <i className="fa-solid fa-ticket text-indigo-600" />
              ออกโค้ดสมัครผู้ดูแลระบบสถานศึกษา (Admin Invite Code)
            </h2>
            <p className="text-xs text-muted-foreground mt-1">
              สร้างรหัส <code className="font-mono font-bold text-indigo-600">ADM-XXXXXX</code> ส่งให้ตัวแทนโรงเรียนนำไปสมัครแอดมิน (1 โค้ดใช้ได้ 1 ครั้ง และแต่ละโรงเรียนสมัครแอดมินได้เพียง 1 ไอดีเท่านั้น)
            </p>

            <form onSubmit={handleCreateAdminInvite} className="mt-4 flex flex-col sm:flex-row gap-3">
              <input
                type="text"
                required
                value={inviteNote}
                onChange={(e) => setInviteNote(e.target.value)}
                placeholder="ระบุชื่อโรงเรียน (เช่น โรงเรียนสุกวิทยาคม)"
                className="flex-1 h-10 px-3.5 text-sm rounded-xl border border-input bg-background text-foreground focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
              />
              <button
                type="submit"
                disabled={creatingInvite}
                className="h-10 px-5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-sm transition shadow-sm disabled:opacity-50 inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                {creatingInvite ? (
                  <>
                    <i className="fa-solid fa-circle-notch fa-spin text-xs" /> กำลังสร้าง...
                  </>
                ) : (
                  <>
                    <i className="fa-solid fa-plus" /> สร้างโค้ดสมัคร Admin
                  </>
                )}
              </button>
            </form>
          </div>

          {adminInvites.length === 0 ? (
            <div className="p-10 text-center text-muted-foreground text-sm">
              ยังไม่มีโค้ดสมัคร Admin กดปุ่ม &ldquo;สร้างโค้ดสมัคร Admin&rdquo; ด้านบนเพื่อออกรหัสแรก
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-muted/60 border-b border-border text-muted-foreground font-semibold">
                  <tr>
                    <th className="py-3 px-4">รหัสสมัคร Admin</th>
                    <th className="py-3 px-4">ชื่อโรงเรียน</th>
                    <th className="py-3 px-4">สถานะ</th>
                    <th className="py-3 px-4">ผู้ใช้งานรหัส</th>
                    <th className="py-3 px-4">วันที่สร้าง</th>
                    <th className="py-3 px-4 text-right">การจัดการ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {adminInvites.map((inv) => (
                    <tr key={inv.code} className="hover:bg-muted/30 transition">
                      <td className="py-3 px-4">
                        <span className="font-mono font-bold text-sm text-indigo-700 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-950/40 px-2.5 py-1 rounded-lg border border-indigo-200 dark:border-indigo-800">
                          {inv.code}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-foreground">{inv.note || "-"}</td>
                      <td className="py-3 px-4">
                        {inv.isUsed ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-muted text-muted-foreground font-medium">
                            ใช้แล้ว
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30 font-semibold">
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" /> พร้อมใช้งาน
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-muted-foreground">{inv.usedByName || "-"}</td>
                      <td className="py-3 px-4 text-muted-foreground">
                        {inv.createdAt ? new Date(inv.createdAt).toLocaleDateString("th-TH") : "-"}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          {!inv.isUsed && (
                            <button
                              type="button"
                              onClick={() => handleCopyCode(inv.code)}
                              className="px-2.5 py-1 rounded-lg bg-muted hover:bg-muted/80 text-foreground text-xs font-medium cursor-pointer"
                            >
                              <i className="fa-regular fa-copy mr-1" /> คัดลอก
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleDeleteInvite(inv.code)}
                            disabled={deletingInviteCode === inv.code}
                            className="px-2.5 py-1 rounded-lg bg-destructive/10 hover:bg-destructive/20 text-destructive text-xs font-medium cursor-pointer disabled:opacity-50"
                          >
                            <i className="fa-solid fa-trash-can mr-1" /> ลบ
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* Section 2: Per-School Admins ONLY (No Teachers/Students) */}
        <section className="bg-card border border-border rounded-2xl shadow-2xs overflow-hidden">
          <div className="p-5 border-b border-border flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-foreground flex items-center gap-2">
                <i className="fa-solid fa-user-shield text-purple-600" />
                รายชื่อแอดมินประจำแต่ละโรงเรียน ({filteredAdmins.length} แห่ง)
              </h2>
              <p className="text-xs text-muted-foreground mt-0.5">
                แสดงเฉพาะบัญชี Admin ของแต่ละโรงเรียนเท่านั้น (รายชื่อครูและนักเรียนให้ Admin ของแต่ละโรงเรียนจัดการเอง)
              </p>
            </div>
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={searchAdmin}
                onChange={(e) => setSearchAdmin(e.target.value)}
                placeholder="ค้นหาชื่อโรงเรียน / แอดมิน / อีเมล..."
                className="h-9 px-3 text-xs rounded-xl border border-input bg-background text-foreground w-56"
              />
              <button
                type="button"
                onClick={loadDevData}
                className="h-9 px-3 rounded-xl border border-border bg-background hover:bg-muted text-xs font-medium text-foreground cursor-pointer"
              >
                <i className="fa-solid fa-rotate-right mr-1" /> รีเฟรช
              </button>
            </div>
          </div>

          {loadingAdmins ? (
            <div className="p-10 text-center text-muted-foreground text-sm">
              <i className="fa-solid fa-circle-notch fa-spin mr-2" /> กำลังโหลดรายชื่อแอดมินแต่ละโรงเรียน...
            </div>
          ) : filteredAdmins.length === 0 ? (
            <div className="p-10 text-center text-muted-foreground text-sm">
              ยังไม่มีบัญชี Admin ของโรงเรียนในระบบ
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-muted/60 border-b border-border text-muted-foreground font-semibold">
                  <tr>
                    <th className="py-3 px-4">สถานศึกษา</th>
                    <th className="py-3 px-4">ผู้ดูแลระบบ (Admin)</th>
                    <th className="py-3 px-4">อีเมล</th>
                    <th className="py-3 px-4">วันที่ลงทะเบียน</th>
                    <th className="py-3 px-4 text-right">การจัดการ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {filteredAdmins.map((adm) => {
                    const countInSchool = adm.schoolId ? schoolAdminCounts.get(adm.schoolId) || 1 : 1;
                    return (
                      <tr key={adm.id} className="hover:bg-muted/30 transition">
                        <td className="py-3 px-4">
                          <div className="font-bold text-foreground">
                            {adm.schoolName || adm.schoolId || "ไม่ระบุโรงเรียน"}
                          </div>
                          {(adm.district || adm.province) && (
                            <div className="text-[11px] text-muted-foreground">
                              {[adm.subDistrict ? `ต.${adm.subDistrict}` : "", adm.district ? `อ.${adm.district}` : "", adm.province ? `จ.${adm.province}` : ""]
                                .filter(Boolean)
                                .join(" ")}
                            </div>
                          )}
                          {countInSchool > 1 && (
                            <span className="mt-1 inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-500/15 text-amber-700 text-[10px] font-bold">
                              <i className="fa-solid fa-triangle-exclamation" /> โรงเรียนนี้มีแอดมิน {countInSchool} คน (เกินโควต้า 1 คน)
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4 font-semibold text-foreground">
                          {adm.fullName || adm.displayName || "ไม่มีชื่อ"}
                        </td>
                        <td className="py-3 px-4 text-muted-foreground font-mono">{adm.email || "-"}</td>
                        <td className="py-3 px-4 text-muted-foreground">
                          {adm.createdAt ? new Date(adm.createdAt).toLocaleDateString("th-TH") : "-"}
                        </td>
                        <td className="py-3 px-4 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleRevokeAdmin(adm)}
                              disabled={revokingUid === adm.id}
                              className="px-2.5 py-1 rounded-lg bg-amber-500/10 hover:bg-amber-500/20 text-amber-700 dark:text-amber-300 text-xs font-semibold cursor-pointer disabled:opacity-50"
                              title="ถอดสิทธิ์แอดมินเพื่อให้โรงเรียนสมัครแอดมินใหม่แทน"
                            >
                              <i className="fa-solid fa-user-minus mr-1" /> ถอดสิทธิ์แอดมิน
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteAdminAccount(adm)}
                              disabled={deletingUid === adm.id}
                              className="px-2.5 py-1 rounded-lg bg-destructive/10 hover:bg-destructive/20 text-destructive text-xs font-semibold cursor-pointer disabled:opacity-50"
                            >
                              <i className="fa-solid fa-trash-can mr-1" /> ลบ
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* Section 3: Admin Whitelist (Optional Pre-approval by Email) */}
        <section className="bg-card border border-border rounded-2xl shadow-2xs overflow-hidden">
          <div className="p-5 border-b border-border">
            <h2 className="text-base font-bold text-foreground flex items-center gap-2">
              <i className="fa-solid fa-envelope-circle-check text-emerald-600" />
              อนุมัติอีเมลแอดมินล่วงหน้า (Admin Whitelist)
            </h2>
            <p className="text-xs text-muted-foreground mt-1">
              ทางเลือกเสริม: เพิ่มอีเมลเพื่อให้ลงทะเบียนเป็นแอดมินได้โดยไม่ต้องกรอกโค้ด ADM- (ยังคงจำกัดโรงเรียนละ 1 แอดมินเช่นเดิม)
            </p>
            <form onSubmit={handleAddWhitelist} className="mt-4 flex flex-col sm:flex-row gap-3">
              <input
                type="email"
                required
                value={newWhitelistEmail}
                onChange={(e) => setNewWhitelistEmail(e.target.value)}
                placeholder="กรอกอีเมล เช่น admin@school.ac.th"
                className="flex-1 h-10 px-3.5 text-sm rounded-xl border border-input bg-background text-foreground"
              />
              <input
                type="text"
                value={newWhitelistNote}
                onChange={(e) => setNewWhitelistNote(e.target.value)}
                placeholder="ชื่อโรงเรียน / หมายเหตุ"
                className="h-10 px-3.5 text-sm rounded-xl border border-input bg-background text-foreground sm:w-64"
              />
              <button
                type="submit"
                disabled={addingWhitelist}
                className="h-10 px-5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold cursor-pointer disabled:opacity-50"
              >
                {addingWhitelist ? "กำลังบันทึก..." : "อนุมัติอีเมล"}
              </button>
            </form>
          </div>

          {whitelist.length > 0 && (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-muted/60 border-b border-border text-muted-foreground font-semibold">
                  <tr>
                    <th className="py-3 px-4">อีเมล</th>
                    <th className="py-3 px-4">หมายเหตุ</th>
                    <th className="py-3 px-4">วันที่เพิ่ม</th>
                    <th className="py-3 px-4 text-right">การจัดการ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {whitelist.map((w) => (
                    <tr key={w.email} className="hover:bg-muted/30 transition">
                      <td className="py-3 px-4 font-mono font-semibold text-foreground">{w.email}</td>
                      <td className="py-3 px-4 text-muted-foreground">{w.note || "-"}</td>
                      <td className="py-3 px-4 text-muted-foreground">
                        {w.createdAt ? new Date(w.createdAt).toLocaleDateString("th-TH") : "-"}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <button
                          type="button"
                          onClick={() => handleDeleteWhitelist(w.email)}
                          disabled={deletingWhitelistEmail === w.email}
                          className="px-2.5 py-1 rounded-lg bg-destructive/10 hover:bg-destructive/20 text-destructive text-xs font-semibold cursor-pointer disabled:opacity-50"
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
        </section>

        {/* Section 4: Firestore Collection Cleanup Tool */}
        <section className="bg-card border border-border rounded-2xl shadow-2xs overflow-hidden">
          <div className="p-5 border-b border-border flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-foreground flex items-center gap-2">
                <i className="fa-solid fa-broom text-rose-600" />
                ล้างข้อมูลขยะ / คอลเลกชันค้างใน Firebase Firestore
              </h2>
              <p className="text-xs text-muted-foreground mt-0.5">
                ติ๊กเลือกคอลเลกชันที่ต้องการล้างข้อมูลแล้วกดลบทีเดียว (ระบบป้องกันไม่ให้ลบบัญชี <code className="font-mono">users</code> ของ Developer)
              </p>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                onClick={handleScanCollections}
                disabled={scanningCollections}
                className="h-9 px-3.5 rounded-xl border border-border bg-background hover:bg-muted text-xs font-semibold text-foreground cursor-pointer disabled:opacity-50 inline-flex items-center gap-1.5"
              >
                <i className={`fa-solid ${scanningCollections ? "fa-circle-notch fa-spin" : "fa-magnifying-glass"}`} />
                {scanningCollections ? "กำลังสแกน..." : "ตรวจสอบจำนวนข้อมูล"}
              </button>
              <button
                type="button"
                onClick={() =>
                  setSelectedCollections(
                    new Set(FIRESTORE_COLLECTIONS_META.filter((c) => c.category === "junk").map((c) => c.id)),
                  )
                }
                className="h-9 px-3 rounded-xl bg-amber-500/10 hover:bg-amber-500/20 text-amber-700 dark:text-amber-300 text-xs font-semibold cursor-pointer"
              >
                เลือกเฉพาะขยะเก่า
              </button>
              <button
                type="button"
                onClick={() => setSelectedCollections(new Set())}
                className="h-9 px-3 rounded-xl border border-border bg-background hover:bg-muted text-xs font-medium text-muted-foreground cursor-pointer"
              >
                ล้างการเลือก
              </button>
            </div>
          </div>

          <div className="p-5 space-y-4">
            <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/5 px-3.5 py-2.5 text-xs text-emerald-800 dark:text-emerald-200 flex items-center gap-2">
              <i className="fa-solid fa-shield-check text-emerald-600 shrink-0" />
              <span>
                ปลอดภัย: บัญชี <strong>Developer (dev)</strong> และ <strong>Admin Whitelist</strong> ไม่ได้อยู่ในรายการลบนี้ ไม่สามารถเผลอลบไอดี Dev จากหน้านี้ได้ และสามารถกด <strong>&ldquo;ดูข้อมูล&rdquo;</strong> เพื่อตรวจดูเอกสารข้างในก่อนลบทุกครั้ง
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {FIRESTORE_COLLECTIONS_META.map((col) => {
                const checked = selectedCollections.has(col.id);
                const count = collectionCounts[col.id];
                return (
                  <div
                    key={col.id}
                    className={`flex flex-col justify-between gap-2 p-3 rounded-xl border text-xs transition ${
                      checked
                        ? "border-rose-400 bg-rose-500/10 text-foreground"
                        : "border-border bg-background hover:bg-muted/40 text-foreground"
                    }`}
                  >
                    <label className={`flex items-start justify-between gap-2 ${col.inspectOnly ? "cursor-default" : "cursor-pointer"}`}>
                      <div className="flex items-start gap-2.5 min-w-0">
                        <input
                          type="checkbox"
                          disabled={col.inspectOnly}
                          checked={checked}
                          onChange={() => !col.inspectOnly && toggleCollectionSelection(col.id)}
                          title={col.inspectOnly ? "ป้องกันลบล้างทั้งคอลเลกชัน — กด 'ดูข้อมูลข้างใน' เพื่อติ๊กลบรายคน" : undefined}
                          className="w-4 h-4 mt-0.5 accent-rose-600 rounded cursor-pointer shrink-0 disabled:opacity-40"
                        />
                        <div className="min-w-0">
                          <div className="font-semibold break-words">{col.label}</div>
                          <div className="text-[10px] text-muted-foreground">
                            {col.inspectOnly
                              ? "ดูข้อมูลข้างในเพื่อติ๊กลบรายคน (ป้องกันลบ Dev)"
                              : col.category === "junk"
                              ? "คอลเลกชันเก่า / ขยะ"
                              : "ข้อมูลระบบโรงเรียน"}
                          </div>
                        </div>
                      </div>
                      {count !== undefined && (
                        <span
                          className={`px-2 py-0.5 rounded-md font-mono text-[11px] font-bold shrink-0 ${
                            count === null
                              ? "bg-muted text-muted-foreground"
                              : count > 0
                              ? "bg-rose-500/15 text-rose-700 dark:text-rose-300"
                              : "bg-muted text-muted-foreground"
                          }`}
                        >
                          {count === null ? "?" : `${count} รายการ`}
                        </span>
                      )}
                    </label>
                    <div className="flex items-center justify-end pt-1 border-t border-border/50">
                      <button
                        type="button"
                        onClick={() => handleInspectCollection(col)}
                        className="px-2.5 py-1 rounded-lg bg-muted hover:bg-muted/80 text-foreground text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <i className="fa-solid fa-eye text-[10px] text-primary" /> ดูข้อมูลข้างใน
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="flex items-center justify-between gap-3 pt-2 border-t border-border">
              <span className="text-xs text-muted-foreground">
                เลือกไว้ <strong className="text-foreground">{selectedCollections.size}</strong> คอลเลกชัน
              </span>
              <button
                type="button"
                disabled={selectedCollections.size === 0 || deletingCollections}
                onClick={() => setConfirmCleanupOpen(true)}
                className="h-10 px-5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs sm:text-sm font-bold shadow-sm disabled:opacity-40 cursor-pointer inline-flex items-center gap-2"
              >
                <i className="fa-solid fa-trash-can" />
                ลบข้อมูลในคอลเลกชันที่เลือก ({selectedCollections.size})
              </button>
            </div>
          </div>
        </section>
      </main>

      {/* Collection Document Inspector Modal */}
      {inspectingCollection && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-xs"
          onClick={() => setInspectingCollection(null)}
        >
          <div
            className="w-full max-w-3xl max-h-[88vh] flex flex-col rounded-2xl bg-card border border-border shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-4 sm:p-5 border-b border-border flex items-center justify-between gap-3">
              <div className="min-w-0">
                <h3 className="text-base font-bold text-foreground truncate flex items-center gap-2">
                  <i className="fa-solid fa-database text-primary" />
                  <span>ข้อมูลในคอลเลกชัน: {inspectingCollection.label}</span>
                </h3>
                <p className="text-xs text-muted-foreground">
                  แสดงสูงสุด 100 รายการแรก — ติ๊กเลือกรายการที่ต้องการแล้วกดลบทีเดียวได้ (ล็อกบัญชี Dev อัตโนมัติ)
                </p>
              </div>
              <button
                type="button"
                onClick={() => setInspectingCollection(null)}
                className="w-8 h-8 rounded-lg hover:bg-muted text-muted-foreground flex items-center justify-center cursor-pointer shrink-0"
              >
                <i className="fa-solid fa-xmark" />
              </button>
            </div>

            {!loadingInspect && inspectDocs.length > 0 && (
              <div className="px-4 sm:px-5 py-2.5 border-b border-border bg-muted/40 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setSelectedInspectDocIds(
                        new Set(
                          inspectDocs
                            .filter((d) => !isProtectedInspectDoc(inspectingCollection.id, d))
                            .map((d) => d.id),
                        ),
                      )
                    }
                    className="px-2.5 py-1 rounded-lg border border-border bg-background hover:bg-muted font-semibold cursor-pointer"
                  >
                    เลือกทั้งหมด
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedInspectDocIds(new Set())}
                    className="px-2.5 py-1 rounded-lg border border-border bg-background hover:bg-muted text-muted-foreground font-medium cursor-pointer"
                  >
                    ล้างการเลือก
                  </button>
                  <span className="text-muted-foreground">
                    ติ๊กไว้ <strong className="text-foreground">{selectedInspectDocIds.size}</strong> รายการ
                  </span>
                </div>
                <button
                  type="button"
                  disabled={selectedInspectDocIds.size === 0 || deletingSelectedDocs}
                  onClick={handleDeleteSelectedInspectDocs}
                  className="px-3.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-bold disabled:opacity-40 cursor-pointer inline-flex items-center gap-1.5"
                >
                  <i className={`fa-solid ${deletingSelectedDocs ? "fa-circle-notch fa-spin" : "fa-trash-can"}`} />
                  {deletingSelectedDocs ? "กำลังลบ..." : `ลบรายการที่ติ๊กไว้ (${selectedInspectDocIds.size})`}
                </button>
              </div>
            )}

            <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-3">
              {loadingInspect ? (
                <div className="py-12 text-center text-muted-foreground text-sm">
                  <i className="fa-solid fa-circle-notch fa-spin mr-2 text-primary" /> กำลังดึงข้อมูลเอกสาร...
                </div>
              ) : inspectDocs.length === 0 ? (
                <div className="py-12 text-center text-muted-foreground text-sm">
                  ไม่มีข้อมูลหลงเหลืออยู่ในคอลเลกชันนี้ (0 รายการ)
                </div>
              ) : (
                inspectDocs.map((item) => {
                  const isProtected = isProtectedInspectDoc(inspectingCollection.id, item);
                  const isDocChecked = selectedInspectDocIds.has(item.id);
                  const summaryTitle = String(
                    item.data.name ||
                      item.data.schoolName ||
                      item.data.title ||
                      item.data.studentName ||
                      item.data.fullName ||
                      item.data.email ||
                      item.data.action ||
                      item.data.message ||
                      item.data.grade ||
                      "",
                  ).trim();
                  return (
                    <div
                      key={item.id}
                      className={`rounded-xl border p-3.5 space-y-2 text-xs transition ${
                        isDocChecked
                          ? "border-rose-400 bg-rose-500/5"
                          : "border-border bg-background"
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <label className={`flex items-start gap-2.5 min-w-0 ${isProtected ? "cursor-not-allowed" : "cursor-pointer"}`}>
                          <input
                            type="checkbox"
                            disabled={isProtected}
                            checked={isDocChecked}
                            onChange={() => !isProtected && toggleInspectDocSelection(item.id)}
                            className="w-4 h-4 mt-0.5 accent-rose-600 rounded cursor-pointer shrink-0 disabled:opacity-40"
                          />
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="font-mono font-bold text-primary">ID: {item.id}</span>
                              {isProtected && (
                                <span className="px-2 py-0.5 rounded bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 text-[10px] font-bold">
                                  บัญชี Dev (ป้องกันการลบ)
                                </span>
                              )}
                              {typeof item.data.role === "string" && item.data.role !== "dev" && (
                                <span className="px-2 py-0.5 rounded bg-muted text-muted-foreground text-[10px] font-semibold">
                                  role: {item.data.role}
                                </span>
                              )}
                            </div>
                            {summaryTitle && (
                              <p className="font-semibold text-foreground mt-0.5 break-words">
                                {summaryTitle}
                              </p>
                            )}
                          </div>
                        </label>
                        {!isProtected && (
                          <button
                            type="button"
                            disabled={deletingSingleDocId === item.id || deletingSelectedDocs}
                            onClick={() => handleDeleteSingleDoc(inspectingCollection.id, item.id)}
                            className="px-2.5 py-1 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 text-rose-600 font-semibold shrink-0 cursor-pointer disabled:opacity-50"
                          >
                            {deletingSingleDocId === item.id ? "กำลังลบ..." : "ลบรายการนี้"}
                          </button>
                        )}
                      </div>
                      <pre className="p-2.5 rounded-lg bg-muted/60 border border-border/70 text-[11px] font-mono text-muted-foreground overflow-x-auto max-h-36">
                        {JSON.stringify(item.data, null, 2)}
                      </pre>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}

      {/* Confirmation Modal */}
      {confirmCleanupOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-xs"
          onClick={() => !deletingCollections && setConfirmCleanupOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-2xl bg-card border border-border p-6 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-3 text-rose-600">
              <div className="w-10 h-10 rounded-full bg-rose-500/15 flex items-center justify-center shrink-0">
                <i className="fa-solid fa-triangle-exclamation text-lg" />
              </div>
              <div>
                <h3 className="text-base font-bold text-foreground">ยืนยันการลบข้อมูลใน Firestore?</h3>
                <p className="text-xs text-muted-foreground">
                  ข้อมูลที่ลบแล้วไม่สามารถกู้คืนได้ ({selectedCollections.size} คอลเลกชัน)
                </p>
              </div>
            </div>

            <div className="max-h-40 overflow-y-auto rounded-xl bg-muted/50 border border-border p-3 text-xs font-mono space-y-1">
              {Array.from(selectedCollections).map((id) => (
                <div key={id} className="flex items-center justify-between">
                  <span>• {id}</span>
                  {collectionCounts[id] !== undefined && collectionCounts[id] !== null && (
                    <span className="text-rose-600 font-bold">{collectionCounts[id]} รายการ</span>
                  )}
                </div>
              ))}
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={deletingCollections}
                onClick={() => setConfirmCleanupOpen(false)}
                className="h-9 px-4 rounded-xl border border-border bg-background hover:bg-muted text-xs font-semibold cursor-pointer"
              >
                ยกเลิก
              </button>
              <button
                type="button"
                disabled={deletingCollections}
                onClick={handleBulkDeleteCollections}
                className="h-9 px-4 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer disabled:opacity-50 inline-flex items-center gap-1.5"
              >
                {deletingCollections ? (
                  <>
                    <i className="fa-solid fa-circle-notch fa-spin" /> กำลังลบ...
                  </>
                ) : (
                  <>
                    <i className="fa-solid fa-trash-can" /> ยืนยันลบทั้งหมด
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
