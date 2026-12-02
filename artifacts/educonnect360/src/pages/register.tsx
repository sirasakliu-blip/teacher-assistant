import { useState, useEffect, type FormEvent } from "react";
import { Link, useLocation } from "wouter";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/hooks/use-toast";
import { lookupThaiPostalCode, SPM_AREAS } from "@/lib/thai-geo";
import { checkAdminWhitelist, getTeacherInvite } from "@/lib/firestore";
import type { User as FirebaseUser } from "firebase/auth";

export default function Register() {
  const {
    registerTeacherWithEmail,
    registerTeacherWithGoogle,
    registerAdminWithGoogle,
    selectGoogleAccount,
    firebaseUser,
    profile,
    loading,
  } = useAuth();
  const [, setLocation] = useLocation();
  const { toast } = useToast();

  // 1. School & Location state (ย้ายโรงเรียนขึ้นบนสุด + ใส่จังหวัด อำเภอ ตำบล ที่ตั้ง หมู่)
  const [schoolName, setSchoolName] = useState("");
  const [affiliation, setAffiliation] = useState("สพม.");
  const [secArea, setSecArea] = useState("");
  const [address, setAddress] = useState("");
  const [moo, setMoo] = useState("");
  const [postalCode, setPostalCode] = useState("");
  const [province, setProvince] = useState("");
  const [district, setDistrict] = useState("");
  const [subDistrict, setSubDistrict] = useState("");
  const [detectedLocation, setDetectedLocation] = useState<string | null>(null);

  // 2. Teacher Credentials & Invite Code
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [selectedGoogleUser, setSelectedGoogleUser] = useState<FirebaseUser | null>(null);
  const [selectingGoogle, setSelectingGoogle] = useState(false);
  const [isWhitelistedAdmin, setIsWhitelistedAdmin] = useState(false);
  const [displayName, setDisplayName] = useState("");
  const [inviteCode, setInviteCode] = useState(() => {
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      return (params.get("code") || "").trim().toUpperCase();
    }
    return "";
  });
  const [inviteSchoolBound, setInviteSchoolBound] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Auto-fill school & area from teacher invite code if bound by Admin
  useEffect(() => {
    const clean = inviteCode.trim().toUpperCase();
    if (!clean.startsWith("TCH-") || clean.length < 10) {
      setInviteSchoolBound(null);
      return;
    }
    let cancelled = false;
    getTeacherInvite(clean)
      .then((inv) => {
        if (cancelled || !inv || inv.isUsed) return;
        if (inv.schoolName) {
          setSchoolName(inv.schoolName);
          if (inv.affiliation) setAffiliation(inv.affiliation);
          if (inv.secArea) setSecArea(inv.secArea);
          if (inv.province) setProvince(inv.province);
          if (inv.district) setDistrict(inv.district);
          if (inv.subDistrict) setSubDistrict(inv.subDistrict);
          if (inv.postalCode) setPostalCode(inv.postalCode);
          const locParts = [
            inv.subDistrict ? `ต.${inv.subDistrict}` : "",
            inv.district ? `อ.${inv.district}` : "",
            inv.province ? `จ.${inv.province}` : "",
          ].filter(Boolean).join(" ");
          setInviteSchoolBound(
            locParts ? `${inv.schoolName} (${locParts})` : inv.schoolName
          );
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [inviteCode]);

  useEffect(() => {
    if (!loading && firebaseUser && profile) {
      if (profile.role === "admin" || profile.role === "dev") setLocation("/admin");
      else if (profile.role === "teacher") setLocation("/teacher");
      else if (profile.role === "parent") setLocation("/parent");
      else setLocation("/student");
    }
  }, [loading, firebaseUser, profile, setLocation]);

  // Handle postal code change and auto-detect area
  function handlePostalCodeChange(val: string) {
    const clean = val.replace(/\D/g, "").slice(0, 5);
    setPostalCode(clean);

    if (clean.length >= 2) {
      const geo = lookupThaiPostalCode(clean);
      if (geo.found) {
        setProvince(geo.province);
        if (geo.district) setDistrict(geo.district);
        setDetectedLocation(
          geo.district ? `${geo.district}, จ.${geo.province}` : `จ.${geo.province}`
        );
        // Smart auto-match สพม. based on province if not set yet
        if (!secArea && affiliation === "สพม.") {
          const matchedArea = SPM_AREAS.find((a) => a.includes(geo.province));
          if (matchedArea) {
            setSecArea(matchedArea);
          }
        }
      } else {
        setDetectedLocation(null);
      }
    } else {
      setDetectedLocation(null);
    }
  }

  // Auto-detect when popup is closed/cancelled by monitoring window focus
  useEffect(() => {
    if (!selectingGoogle) return;
    let timer: ReturnType<typeof setTimeout>;

    const handleFocus = () => {
      // User returned focus to main window.
      // Give Firebase 1 second to dispatch auth state if successful; otherwise auto-cancel loading.
      timer = setTimeout(() => {
        setSelectingGoogle(false);
      }, 1000);
    };

    window.addEventListener("focus", handleFocus);
    return () => {
      window.removeEventListener("focus", handleFocus);
      clearTimeout(timer);
    };
  }, [selectingGoogle]);

  // Handle Google account selection
  async function handleSelectGoogle() {
    setSelectingGoogle(true);
    try {
      const user = await selectGoogleAccount();
      setSelectedGoogleUser(user);
      const googleEmail = (user.email || user.providerData?.[0]?.email || "").trim();
      if (googleEmail) {
        setEmail(googleEmail);
      }
      if (!displayName.trim() && user.displayName) {
        setDisplayName(user.displayName);
      }
      const approved = googleEmail
        ? await checkAdminWhitelist(googleEmail).catch(() => false)
        : false;
      setIsWhitelistedAdmin(approved);
      if (approved) {
        toast({
          title: "อีเมลนี้ได้รับสิทธิ์ Admin Whitelist แล้ว",
          description: `${user.email} — ไม่ต้องกรอกรหัสลงทะเบียนบุคลากร กรอกข้อมูลให้ครบแล้วกดยืนยันการลงทะเบียนได้เลย`,
        });
      } else {
        toast({
          title: "เชื่อมต่อบัญชี Google แล้ว",
          description: `อีเมล: ${user.email} (กรุณากำหนดรหัสผ่านด้านล่างเพื่อใช้ล็อกอินด้วยอีเมล)`,
        });
      }
    } catch (err: any) {
      if (
        err?.code === "auth/popup-closed-by-user" ||
        err?.code === "auth/cancelled-popup-request"
      ) {
        setSelectingGoogle(false);
        return;
      }
      console.error("Google selection error:", err);
      let errorMsg = "ไม่สามารถเชื่อมต่อบัญชี Google ได้";
      if (err?.code === "auth/operation-not-allowed") {
        errorMsg = "ยังไม่ได้เปิดใช้งาน Google Provider ใน Firebase Console";
      } else if (err?.code === "auth/unauthorized-domain") {
        errorMsg = `โดเมน ${window.location.hostname} ยังไม่ได้รับอนุญาตใน Firebase ให้เพิ่มใน Authentication > Settings > Authorized domains`;
      } else if (err?.message) {
        errorMsg = err.message;
      }
      toast({
        variant: "destructive",
        title: "เลือกบัญชีไม่สำเร็จ",
        description: errorMsg,
      });
    } finally {
      setSelectingGoogle(false);
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();

    if (!selectedGoogleUser) {
      toast({
        variant: "destructive",
        title: "กรุณาเชื่อมต่อบัญชี Google",
        description: "กดปุ่ม 'ลงชื่อเข้าใช้ด้วย Google' ด้านบนเพื่อเชื่อมต่อบัญชีก่อนลงทะเบียน",
      });
      return;
    }

    if (!password) {
      toast({
        variant: "destructive",
        title: "กรุณากำหนดรหัสผ่าน",
        description: "กำหนดรหัสผ่านอย่างน้อย 6 ตัวอักษร สำหรับเข้าใช้งานเว็บ EduConnect360",
      });
      return;
    }

    if (password.length < 6) {
      toast({
        variant: "destructive",
        title: "รหัสผ่านสั้นเกินไป",
        description: "รหัสผ่านต้องมีความยาวอย่างน้อย 6 ตัวอักษร",
      });
      return;
    }

    if (password !== confirmPassword) {
      toast({
        variant: "destructive",
        title: "รหัสผ่านไม่ตรงกัน",
        description: "กรุณาตรวจสอบการยืนยันรหัสผ่านอีกครั้ง",
      });
      return;
    }

    if (!displayName.trim()) {
      toast({
        variant: "destructive",
        title: "กรุณาระบุชื่อ-นามสกุล",
        description: "กรุณากรอกชื่อและนามสกุลจริงพร้อมคำนำหน้า",
      });
      return;
    }

    if (!isWhitelistedAdmin && !inviteCode.trim()) {
      toast({
        variant: "destructive",
        title: "กรุณากรอกรหัสลงทะเบียนบุคลากร",
        description: "จำเป็นต้องระบุรหัสลงทะเบียนที่ได้รับจากผู้ดูแลระบบสถานศึกษา (Admin)",
      });
      return;
    }

    if (!inviteSchoolBound && (!schoolName.trim() || !province.trim() || !district.trim() || !subDistrict.trim())) {
      toast({
        variant: "destructive",
        title: "กรุณาระบุข้อมูลพื้นที่ตั้งโรงเรียนให้ครบถ้วน",
        description: "ต้องระบุ ชื่อโรงเรียน, จังหวัด, อำเภอ/เขต และตำบล/แขวง ให้ครบ เพื่อแยกสถานศึกษาแต่ละแห่งออกจากกัน",
      });
      return;
    }

    setSubmitting(true);
    try {
      const schoolInfo = {
        schoolName: schoolName.trim() || undefined,
        affiliation: affiliation || undefined,
        secArea: secArea.trim() || undefined,
        address: address.trim() || undefined,
        moo: moo.trim() || undefined,
        postalCode: postalCode.trim() || undefined,
        province: province.trim() || undefined,
        district: district.trim() || undefined,
        subDistrict: subDistrict.trim() || undefined,
      };

      if (isWhitelistedAdmin) {
        await registerAdminWithGoogle(
          selectedGoogleUser,
          displayName.trim(),
          "",
          schoolInfo,
          password,
        );
        toast({
          title: "ลงทะเบียนผู้ดูแลระบบ (Admin) สำเร็จ",
          description: `ยินดีต้อนรับ ${displayName} เข้าสู่แผงควบคุม EduConnect360`,
        });
        setLocation("/admin");
        return;
      }

      await registerTeacherWithGoogle(
        selectedGoogleUser,
        displayName.trim(),
        inviteCode.trim(),
        schoolInfo,
        password
      );

      toast({
        title: "ลงทะเบียนบุคลากรสำเร็จ",
        description: `ยินดีต้อนรับ ${displayName} สู่ระบบ EduConnect360 (สามารถใช้รหัสผ่านนี้ล็อกอินได้)`,
      });
      setLocation("/teacher");
    } catch (err) {
      toast({
        variant: "destructive",
        title: "ลงทะเบียนไม่สำเร็จ",
        description: err instanceof Error ? err.message : "กรุณาลองใหม่อีกครั้ง",
      });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-[100dvh] w-full bg-background flex items-center justify-center p-4 sm:p-6 font-sans py-10">
      <div className="w-full max-w-lg animate-fade-in-up">
        <Link
          href="/"
          className="flex items-center gap-2.5 justify-center mb-6 group w-fit mx-auto"
        >
          <div className="w-9 h-9 rounded-lg bg-primary flex items-center justify-center text-primary-foreground shadow-xs">
            <i className="fa-solid fa-graduation-cap text-base" />
          </div>
          <span className="text-lg font-bold tracking-tight text-foreground">
            EduConnect<span className="text-primary">360</span>
          </span>
        </Link>

        <div className="rounded-xl bg-card border border-border shadow-sm p-6 sm:p-8">
          <div className="flex items-center gap-2 px-3 py-1 rounded-full bg-primary/10 text-primary w-fit text-xs font-semibold mb-3">
            <i className="fa-solid fa-chalkboard-user" /> สำหรับครูและบุคลากรทางการศึกษา
          </div>

          <h1 className="text-2xl font-bold text-foreground mb-1">
            ลงทะเบียนสำหรับครูและบุคลากร
          </h1>
          <p className="text-muted-foreground text-xs sm:text-sm mb-6">
            ระบุข้อมูลสถานศึกษาและสร้างบัญชีผู้ใช้งานเพื่อเข้าสู่ระบบ
          </p>

          <form onSubmit={handleSubmit} className="space-y-4">
            {/* Section 1: ข้อมูลสถานศึกษาและพื้นที่ตั้ง (ย้ายโรงเรียนขึ้นบนสุด + ใส่จังหวัด อำเภอ ตำบล) */}
            <div className="p-4 rounded-2xl bg-muted/40 border border-border/80 space-y-3.5">
              <div className="flex items-center gap-2 text-xs font-bold text-foreground pb-1 border-b border-border/40">
                <i className="fa-solid fa-school-flag text-primary" />
                <span>ข้อมูลสถานศึกษาและพื้นที่ตั้ง (จำเป็นต้องตรงกันทั้ง ชื่อโรงเรียน ตำบล อำเภอ จังหวัด)</span>
              </div>

              {inviteSchoolBound && (
                <div className="px-3.5 py-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-800 dark:text-emerald-300 text-xs flex items-center gap-2">
                  <i className="fa-solid fa-building-circle-check text-emerald-600 shrink-0" />
                  <span>
                    รหัสเชิญผูกกับสถานศึกษา: <strong>{inviteSchoolBound}</strong>
                  </span>
                </div>
              )}

              {/* 1. ชื่อโรงเรียน / สถานศึกษา (บนสุดตามคำขอ) */}
              <div>
                <label className="block text-xs font-semibold text-foreground mb-1.5">
                  ชื่อโรงเรียน / สถานศึกษา
                </label>
                <div className="relative">
                  <input
                    type="text"
                    value={schoolName}
                    onChange={(e) => setSchoolName(e.target.value)}
                    placeholder="กรุณากรอกชื่อโรงเรียน"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-background/80 border border-border focus:outline-none focus:ring-2 focus:ring-primary/80 text-foreground text-sm placeholder:text-muted-foreground/60 transition"
                  />
                  <i className="fa-solid fa-school absolute right-3.5 top-3.5 text-muted-foreground/60 text-xs pointer-events-none" />
                </div>
              </div>

              {/* 2. สังกัดสถานศึกษา & เขตพื้นที่ สพม. */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 items-start">
                <div>
                  <label className="block text-xs font-semibold text-foreground mb-1.5 flex items-center justify-between">
                    <span>สังกัดการศึกษา</span>
                    <span className="text-[10px] text-emerald-600 dark:text-emerald-400 font-medium bg-emerald-50 dark:bg-emerald-950/40 px-1.5 py-0.5 rounded">
                      มัธยม: สพม.
                    </span>
                  </label>
                  <select
                    value={affiliation}
                    onChange={(e) => {
                      const val = e.target.value;
                      setAffiliation(val);
                      if (val === "สพม." && !secArea && province) {
                        const matched = SPM_AREAS.find((a) => a.includes(province));
                        if (matched) setSecArea(matched);
                      }
                    }}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-background/80 border border-border focus:outline-none focus:ring-2 focus:ring-primary/80 text-foreground text-sm"
                  >
                    <option value="สพม.">สำนักงานเขตพื้นที่การศึกษามัธยมศึกษา (สพม.)</option>
                    <option value="สพป.">สำนักงานเขตพื้นที่การศึกษาประถมศึกษา (สพป.)</option>
                    <option value="สพฐ.">สำนักงานคณะกรรมการการศึกษาขั้นพื้นฐาน (สพฐ.)</option>
                    <option value="สช.">สำนักงานคณะกรรมการส่งเสริมการศึกษาเอกชน (สช.)</option>
                    <option value="กทม.">กรุงเทพมหานคร (กทม.)</option>
                    <option value="สอศ.">สำนักงานคณะกรรมการการอาชีวศึกษา (สอศ.)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-foreground mb-1.5 flex items-center justify-between">
                    <span>{affiliation === "สพม." ? "เขตพื้นที่ สพม." : "เขตพื้นที่ / สังกัดย่อย"}</span>
                    <span className="text-[10px] text-muted-foreground">{affiliation === "สพม." ? "62 เขตทั่วประเทศ" : "ระบุถ้ามี"}</span>
                  </label>
                  <div className="relative">
                    <input
                      type="text"
                      list="spm-area-list"
                      value={secArea}
                      onChange={(e) => setSecArea(e.target.value)}
                      placeholder={affiliation === "สพม." ? "เช่น สพม.กรุงเทพมหานคร เขต 1" : "ระบุเขตพื้นที่การศึกษา"}
                      className="w-full px-3.5 py-2.5 rounded-xl bg-background/80 border border-border focus:outline-none focus:ring-2 focus:ring-primary/80 text-foreground text-sm placeholder:text-muted-foreground/60 transition"
                    />
                    <datalist id="spm-area-list">
                      {SPM_AREAS.map((area) => (
                        <option key={area} value={area} />
                      ))}
                    </datalist>
                    <i className="fa-solid fa-landmark absolute right-3.5 top-3.5 text-muted-foreground/60 text-xs pointer-events-none" />
                  </div>
                </div>
              </div>

              {/* 3. ที่ตั้งสถานศึกษา (เลขที่/ถนน) & หมู่ที่ */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5 items-start">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-foreground mb-1.5">
                    ที่ตั้งสถานศึกษา (เลขที่ / ซอย / ถนน)
                  </label>
                  <div className="relative">
                    <input
                      type="text"
                      value={address}
                      onChange={(e) => setAddress(e.target.value)}
                      placeholder="เช่น 99 ถ.พญาไท หรือ 123 ม.1"
                      className="w-full px-3.5 py-2.5 rounded-xl bg-background/80 border border-border focus:outline-none focus:ring-2 focus:ring-primary/80 text-foreground text-sm placeholder:text-muted-foreground/60 transition"
                    />
                    <i className="fa-solid fa-house-chimney absolute right-3.5 top-3.5 text-muted-foreground/60 text-xs pointer-events-none" />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-foreground mb-1.5">
                    หมู่ที่
                  </label>
                  <input
                    type="text"
                    value={moo}
                    onChange={(e) => setMoo(e.target.value)}
                    placeholder="เช่น 1 หรือ - (หากไม่มี)"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-background/80 border border-border focus:outline-none focus:ring-2 focus:ring-primary/80 text-foreground text-sm placeholder:text-muted-foreground/60 transition"
                  />
                </div>
              </div>

              {/* 4. รหัสไปรษณีย์ & จังหวัด (แถวคู่ที่ 1 สมมาตร) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 items-start">
                <div>
                  <label className="block text-xs font-semibold text-foreground mb-1.5">
                    รหัสไปรษณีย์สถานศึกษา
                  </label>
                  <div className="relative">
                    <input
                      type="text"
                      maxLength={5}
                      value={postalCode}
                      onChange={(e) => handlePostalCodeChange(e.target.value)}
                      placeholder="เช่น 10330 หรือ 50000"
                      className="w-full px-3.5 py-2.5 rounded-xl bg-background/80 border border-border focus:outline-none focus:ring-2 focus:ring-primary/80 text-foreground font-mono text-sm placeholder:font-sans placeholder:text-muted-foreground/60 transition"
                    />
                    <i className="fa-solid fa-map-pin absolute right-3.5 top-3.5 text-muted-foreground/60 text-xs pointer-events-none" />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-foreground mb-1.5">
                    จังหวัด
                  </label>
                  <div className="relative">
                    <input
                      type="text"
                      value={province}
                      onChange={(e) => setProvince(e.target.value)}
                      placeholder="ตรวจพบอัตโนมัติ"
                      className="w-full px-3.5 py-2.5 rounded-xl bg-background/80 border border-border focus:outline-none focus:ring-2 focus:ring-primary/80 text-foreground text-sm placeholder:text-muted-foreground/60 transition"
                    />
                    <i className="fa-solid fa-location-dot absolute right-3.5 top-3.5 text-muted-foreground/60 text-xs pointer-events-none" />
                  </div>
                </div>
              </div>

              {/* 4. อำเภอ & ตำบล (แถวคู่ที่ 2 ตามคำขอ) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 items-start">
                <div>
                  <label className="block text-xs font-semibold text-foreground mb-1.5">
                    อำเภอ / เขต
                  </label>
                  <input
                    type="text"
                    value={district}
                    onChange={(e) => setDistrict(e.target.value)}
                    placeholder="เช่น ปทุมวัน หรือ เมือง"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-background/80 border border-border focus:outline-none focus:ring-2 focus:ring-primary/80 text-foreground text-sm placeholder:text-muted-foreground/60 transition"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-foreground mb-1.5">
                    ตำบล / แขวง
                  </label>
                  <input
                    type="text"
                    value={subDistrict}
                    onChange={(e) => setSubDistrict(e.target.value)}
                    placeholder="เช่น วังใหม่ หรือ สุเทพ"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-background/80 border border-border focus:outline-none focus:ring-2 focus:ring-primary/80 text-foreground text-sm placeholder:text-muted-foreground/60 transition"
                  />
                </div>
              </div>

              {detectedLocation ? (
                <div className="px-3.5 py-2 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-800 dark:text-emerald-300 text-xs flex items-center gap-2 animate-in fade-in">
                  <i className="fa-solid fa-circle-check text-emerald-600 shrink-0 text-xs" />
                  <span>
                    พื้นที่ที่ตรวจพบ: <strong>{detectedLocation}</strong>
                  </span>
                </div>
              ) : (
                <div className="px-3 py-1.5 rounded-xl bg-muted/60 text-muted-foreground text-[11px] flex items-center gap-1.5">
                  <i className="fa-solid fa-wand-magic-sparkles text-primary text-[10px]" />
                  <span>ระบบจะตรวจหาจังหวัดและอำเภอให้อัตโนมัติเมื่อพิมพ์รหัสไปรษณีย์</span>
                </div>
              )}
            </div>

            {/* Section 2: Google Account Fast Connect (ตัวเลือกสะดวก) */}
            <div className="rounded-2xl p-4 bg-muted/40 border border-border/80 text-center space-y-3">
              <p className="text-xs text-muted-foreground font-medium flex items-center justify-center gap-1.5">
                <span className="text-primary text-sm">✦</span> ดึงอีเมลและชื่อจาก Google ขององค์กร (ทางเลือก)
              </p>

              {!selectedGoogleUser ? (
                <button
                  type="button"
                  onClick={handleSelectGoogle}
                  className="w-full py-3 px-4 rounded-xl border border-border bg-white hover:bg-slate-50 dark:bg-card dark:hover:bg-accent text-slate-800 dark:text-foreground font-semibold text-xs sm:text-sm transition-all duration-200 shadow-sm flex items-center justify-center gap-3 hover:-translate-y-0.5 active:translate-y-0 cursor-pointer"
                >
                  {selectingGoogle ? (
                    <div className="flex items-center justify-between w-full">
                      <div className="flex items-center gap-2.5 text-primary">
                        <i className="fa-solid fa-circle-notch fa-spin text-sm" />
                        <span className="text-xs sm:text-sm font-medium">กำลังเปิดหน้าต่าง Google...</span>
                      </div>
                      <span
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectingGoogle(false);
                        }}
                        className="text-xs font-semibold px-2.5 py-1 rounded-lg bg-red-50 text-red-600 hover:bg-red-100 dark:bg-red-950/50 dark:text-red-300 border border-red-200 dark:border-red-800 transition cursor-pointer"
                      >
                        ยกเลิก
                      </span>
                    </div>
                  ) : (
                    <>
                      <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24">
                        <path
                          fill="#4285F4"
                          d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                        />
                        <path
                          fill="#34A853"
                          d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                        />
                        <path
                          fill="#FBBC05"
                          d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
                        />
                        <path
                          fill="#EA4335"
                          d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
                        />
                      </svg>
                      <span>เชื่อมต่อด้วย Google เพื่อดึงข้อมูล</span>
                    </>
                  )}
                </button>
              ) : (
                <div className="flex items-center justify-between p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-300 dark:border-emerald-800 text-left">
                  <div className="flex items-center gap-3 overflow-hidden">
                    <div className="w-9 h-9 rounded-full bg-emerald-600 text-white flex items-center justify-center font-bold text-sm shrink-0 overflow-hidden">
                      {selectedGoogleUser.photoURL ? (
                        <img
                          src={selectedGoogleUser.photoURL}
                          alt="Google Profile"
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <i className="fa-brands fa-google" />
                      )}
                    </div>
                    <div className="truncate">
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs font-bold text-emerald-900 dark:text-emerald-200 truncate">
                          {selectedGoogleUser.email}
                        </span>
                        <i className="fa-solid fa-circle-check text-emerald-600 text-xs shrink-0" />
                      </div>
                      <span className="text-[11px] text-emerald-700/80 dark:text-emerald-300 block">
                        ดึงอีเมลจาก Google สำเร็จ
                      </span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={handleSelectGoogle}
                    className="text-xs text-slate-500 hover:text-emerald-800 dark:text-slate-400 dark:hover:text-emerald-300 underline shrink-0 ml-2 cursor-pointer"
                  >
                    เปลี่ยน
                  </button>
                </div>
              )}
            </div>

            {/* Section 3: กำหนดรหัสผ่านสำหรับเข้าใช้งานระบบเว็บ */}
            <div className="space-y-3.5 pt-1">
              {/* รหัสผ่าน & ยืนยันรหัสผ่าน */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 items-start">
                <div>
                  <label className="block text-xs font-semibold text-foreground mb-1.5">
                    กำหนดรหัสผ่าน (อย่างน้อย 6 ตัวอักษร)
                  </label>
                  <div className="relative">
                    <input
                      type="password"
                      required
                      minLength={6}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                      className="w-full px-4 py-2.5 rounded-xl bg-background/60 border border-border focus:outline-none focus:ring-2 focus:ring-primary/80 text-foreground text-sm placeholder:text-muted-foreground/70"
                    />
                    <i className="fa-solid fa-lock absolute right-3.5 top-3.5 text-muted-foreground/60 text-xs pointer-events-none" />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-foreground mb-1.5">
                    ยืนยันรหัสผ่าน
                  </label>
                  <div className="relative">
                    <input
                      type="password"
                      required
                      minLength={6}
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="••••••••"
                      className="w-full px-4 py-2.5 rounded-xl bg-background/60 border border-border focus:outline-none focus:ring-2 focus:ring-primary/80 text-foreground text-sm placeholder:text-muted-foreground/70"
                    />
                    <i className="fa-solid fa-shield-check absolute right-3.5 top-3.5 text-muted-foreground/60 text-xs pointer-events-none" />
                  </div>
                </div>
              </div>

              {/* ข้อความคำแนะนำ: รหัสผ่านของเว็บเรา ซึ่งไม่เกี่ยวกับรหัส Email ของผู้ใช้งาน */}
              <div className="p-3 rounded-xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200/80 dark:border-amber-800/50 flex items-start gap-2.5 text-amber-900 dark:text-amber-200 text-xs">
                <i className="fa-solid fa-circle-info text-amber-600 dark:text-amber-400 mt-0.5 text-sm shrink-0" />
                <div className="leading-relaxed">
                  <span className="font-semibold">คำแนะนำการตั้งรหัสผ่าน:</span> รหัสผ่านนี้เป็นรหัสสำหรับเข้าสู่ระบบของ <strong>EduConnect360</strong> เท่านั้น <span className="underline font-medium">ซึ่งไม่เกี่ยวข้องกับรหัสผ่าน Email ของผู้ใช้งาน</span> เพื่อความปลอดภัยในการใช้งาน
                </div>
              </div>

              {/* ชื่อ-นามสกุล */}
              <div>
                <label className="block text-xs font-semibold text-foreground mb-1.5">
                  ชื่อ-นามสกุล (พร้อมคำนำหน้า)
                </label>
                <div className="relative">
                  <input
                    type="text"
                    required
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="กรุณาใส่ชื่อ - นามสกุล"
                    className="w-full px-4 py-2.5 rounded-xl bg-background/60 border border-border focus:outline-none focus:ring-2 focus:ring-primary/80 text-foreground text-sm placeholder:text-muted-foreground/70"
                  />
                  <i className="fa-solid fa-user absolute right-3.5 top-3.5 text-muted-foreground/60 text-xs pointer-events-none" />
                </div>
              </div>

              {/* รหัสลงทะเบียนบุคลากร (ซ่อนอัตโนมัติหากอีเมลอยู่ใน Admin Whitelist) */}
              {isWhitelistedAdmin ? (
                <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-300 dark:border-emerald-800 text-xs text-emerald-900 dark:text-emerald-200 flex items-center gap-2.5">
                  <i className="fa-solid fa-shield-check text-emerald-600 text-base shrink-0" />
                  <div>
                    <p className="font-bold">อีเมลนี้ได้รับอนุมัติสิทธิ์ Admin Whitelist แล้ว</p>
                    <p className="text-[11px] opacity-90">ไม่ต้องกรอกรหัสลงทะเบียนบุคลากร สามารถกดปุ่มยืนยันการลงทะเบียนด้านล่างได้ทันที</p>
                  </div>
                </div>
              ) : (
                <div>
                  <label className="block text-xs font-semibold text-foreground mb-1.5 flex items-center justify-between">
                    <span>รหัสลงทะเบียนบุคลากร</span>
                    <span className="text-[11px] font-normal text-muted-foreground">ใช้ได้ 1 ครั้ง</span>
                  </label>
                  <div className="relative">
                    <input
                      type="text"
                      required
                      value={inviteCode}
                      onChange={(e) => setInviteCode(e.target.value.toUpperCase().replace(/\s+/g, ""))}
                      placeholder="กรุณาเอารหัสที่ได้จาก Admin มากรอกตรงนี้"
                      className="w-full px-4 py-2.5 rounded-xl bg-primary/5 border border-primary/30 focus:outline-none focus:ring-2 focus:ring-primary text-foreground font-mono uppercase tracking-wider placeholder:normal-case placeholder:tracking-normal placeholder:font-sans placeholder:text-muted-foreground/60 text-sm"
                    />
                    <i className="fa-solid fa-key absolute right-3.5 top-3 text-muted-foreground/60 text-xs" />
                  </div>
                  <p className="text-[11px] text-muted-foreground mt-1">
                    กรุณาเอารหัสที่ได้จาก Admin มากรอกตรงนี้ (ขอรับได้จากผู้ดูแลระบบสถานศึกษา)
                  </p>
                </div>
              )}
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-3.5 rounded-xl bg-primary text-primary-foreground font-semibold hover:bg-primary/90 transition-all duration-300 shadow-lg shadow-primary/25 hover:-translate-y-0.5 active:translate-y-0 disabled:opacity-60 disabled:hover:translate-y-0 flex items-center justify-center gap-2 mt-4 cursor-pointer text-sm"
            >
              {submitting ? (
                <>
                  <i className="fa-solid fa-circle-notch fa-spin text-sm" />
                  กำลังลงทะเบียน...
                </>
              ) : (
                <>
                  ยืนยันการลงทะเบียน <i className="fa-solid fa-arrow-right text-xs" />
                </>
              )}
            </button>
          </form>

          {/* Student & Parent Notice */}
          <div className="mt-6 p-3.5 rounded-2xl bg-muted/60 border border-border/80 text-xs text-muted-foreground space-y-1.5">
            <p className="flex items-start gap-2">
              <i className="fa-solid fa-user-graduate text-primary mt-0.5" />
              <span>
                <strong>สำหรับนักเรียน:</strong> บัญชีจะถูกสร้างโดยครูประจำชั้น กรุณารับรหัสนักเรียนและรหัสผ่านจากครู
              </span>
            </p>
            <p className="flex items-start gap-2">
              <i className="fa-solid fa-comment-dots text-emerald-600 mt-0.5" />
              <span>
                <strong>สำหรับผู้ปกครอง:</strong> ไม่ต้องสร้างบัญชี สามารถติดตามผลการเรียนและการเข้าเรียนได้ทาง LINE Official Account
              </span>
            </p>
          </div>

          <p className="text-center text-sm text-muted-foreground mt-6">
            มีบัญชีอยู่แล้ว?{" "}
            <Link href="/login" className="text-primary font-semibold hover:underline">
              เข้าสู่ระบบ
            </Link>
          </p>

          <div className="pt-4 mt-6 border-t border-border/40 text-center">
            <Link
              href="/admin-register"
              className="text-xs text-muted-foreground/70 hover:text-primary transition-colors inline-flex items-center gap-1.5"
            >
              <i className="fa-solid fa-shield-halved text-[11px]" />
              ลงทะเบียนสำหรับผู้ดูแลระบบสถานศึกษา (Admin)
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
