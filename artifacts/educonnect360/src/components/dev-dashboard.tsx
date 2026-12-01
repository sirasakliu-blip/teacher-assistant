import { useEffect, useMemo, useState } from "react";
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
                value={inviteNote}
                onChange={(e) => setInviteNote(e.target.value)}
                placeholder="ระบุชื่อโรงเรียนหรือหมายเหตุ (เช่น โรงเรียนสุกวิทยาคม จ.อุดรธานี)"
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
                    <th className="py-3 px-4">หมายเหตุ / โรงเรียน</th>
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
      </main>
    </div>
  );
}
