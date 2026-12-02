import { Link } from "wouter";
import { useAuth } from "@/contexts/AuthContext";
import { useThemeToggle } from "@/components/teacher-nav";

export default function Home() {
  const { firebaseUser, profile } = useAuth();
  const { isDark, toggleTheme } = useThemeToggle();

  const isAdminOrDev = profile?.role === "admin" || profile?.role === "dev";
  const dashboardHref = profile
    ? isAdminOrDev
      ? "/admin"
      : profile.role === "teacher"
        ? "/teacher"
        : profile.role === "parent"
          ? "/parent"
          : "/student"
    : "/login";

  const rolePortals = [
    {
      title: "สำหรับครูและบุคลากร",
      desc: "จัดการห้องเรียน เช็คชื่อรายคาบ ตรวจการบ้าน สมุดคะแนน และผู้ช่วย AI ประจำฝ่ายบริหารงาน",
      href: firebaseUser && (profile?.role === "teacher" || profile?.role === "admin") ? "/teacher" : "/login?role=teacher",
      icon: "fa-chalkboard-user",
      actionLabel: "เข้าใช้งานระบบครู",
    },
    {
      title: "สำหรับนักเรียน",
      desc: "เช็คชื่อเข้าเรียนด้วยตนเอง ส่งการบ้าน ตรวจสอบคะแนน ตารางเรียน และยื่นหนังสือใบลา",
      href: firebaseUser && profile?.role === "student" ? "/student" : "/login",
      icon: "fa-user-graduate",
      actionLabel: "เข้าสู่ระบบนักเรียน",
    },
    {
      title: "สำหรับผู้ปกครอง",
      desc: "ติดตามการเข้าเรียนรายวัน งานค้าง ผลการเรียน และยื่นใบลาให้บุตรหลานแบบเรียลไทม์",
      href: "/parent",
      icon: "fa-people-roof",
      actionLabel: "เปิดพอร์ทัลผู้ปกครอง",
    },
    {
      title: "สำหรับผู้ดูแลสถานศึกษา (Admin)",
      desc: "ออกรหัสเชิญครู นำเข้าข้อมูลนักเรียนจาก Excel จัดตารางเรียน และตั้งค่าฝ่าย AI ของโรงเรียน",
      href: firebaseUser && isAdminOrDev ? "/admin" : "/admin-register",
      icon: "fa-building-shield",
      actionLabel: firebaseUser && isAdminOrDev ? "เปิดแผงควบคุม" : "ลงทะเบียนสถานศึกษา",
    },
  ];

  return (
    <div className="min-h-[100dvh] w-full bg-background flex flex-col font-sans">
      {/* Top Bar */}
      <header className="sticky top-0 z-20 w-full nav-frosted">
        <div className="max-w-6xl mx-auto h-16 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-lg bg-primary flex items-center justify-center text-primary-foreground">
              <i className="fa-solid fa-graduation-cap text-sm" />
            </div>
            <span className="text-lg font-bold tracking-tight text-foreground">
              EduConnect<span className="text-primary">360</span>
            </span>
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={isDark ? "สลับเป็นโหมดสว่าง" : "สลับเป็นโหมดมืด"}
              className="w-9 h-9 rounded-lg border border-border bg-card hover:bg-muted text-muted-foreground hover:text-foreground flex items-center justify-center transition-colors duration-150 cursor-pointer"
            >
              <i className={`fa-solid ${isDark ? "fa-sun" : "fa-moon"} text-xs`} />
            </button>

            <Link
              href="/register"
              className="hidden sm:inline-flex items-center h-9 px-3.5 rounded-lg border border-border bg-card hover:bg-muted text-foreground text-xs font-semibold transition-colors duration-150"
            >
              ลงทะเบียนครู
            </Link>

            <Link
              href={firebaseUser ? dashboardHref : "/login"}
              className="inline-flex items-center gap-2 h-9 px-4 rounded-lg bg-primary text-primary-foreground font-semibold text-xs sm:text-sm hover:bg-primary/90 transition-colors duration-150 shadow-xs"
            >
              <span>{firebaseUser ? "ไปยังแดชบอร์ด" : "เข้าสู่ระบบ"}</span>
            </Link>
          </div>
        </div>
      </header>

      {/* Main Content — Asymmetric Editorial Split */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-12 lg:py-20 flex items-center">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-start w-full">
          {/* Left Column: Core Statement & Primary Actions */}
          <div className="lg:col-span-5 space-y-6 lg:sticky lg:top-28">
            <h1 className="text-3xl sm:text-4xl lg:text-[2.6rem] font-bold tracking-tight text-foreground leading-[1.22]">
              ระบบบริหารจัดการชั้นเรียนและงานวิชาการสำหรับสถานศึกษาไทย
            </h1>

            <p className="text-base text-muted-foreground leading-relaxed">
              รองรับการแยกพื้นที่ข้อมูลรายโรงเรียนตามตำบล อำเภอ และจังหวัด เช็คชื่อเข้าเรียน สมุดคะแนน หนังสือใบลา ระบบแจ้งผู้ปกครองผ่าน LINE และผู้ช่วย AI ประจำฝ่ายบริหารงานสถานศึกษาในที่เดียว
            </p>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 pt-2">
              <Link
                href={dashboardHref}
                className="min-h-11 px-6 py-2.5 rounded-lg bg-primary text-primary-foreground font-semibold text-sm hover:bg-primary/90 transition-colors duration-150 shadow-sm flex items-center justify-center gap-2"
              >
                <span>{firebaseUser ? "เข้าสู่หน้าจัดการของคุณ" : "เข้าสู่ระบบใช้งาน"}</span>
                <i className="fa-solid fa-arrow-right text-xs" />
              </Link>

              <Link
                href="/register"
                className="min-h-11 px-5 py-2.5 rounded-lg border border-border bg-card hover:bg-muted text-foreground font-semibold text-sm transition-colors duration-150 flex items-center justify-center"
              >
                ลงทะเบียนครูด้วยรหัสเชิญ
              </Link>
            </div>

            <div className="pt-6 border-t border-border grid grid-cols-2 gap-4 text-xs text-muted-foreground">
              <div>
                <p className="font-semibold text-foreground mb-0.5">แยกข้อมูลรายสถานศึกษา</p>
                <p>ผูกตามชื่อโรงเรียน ตำบล อำเภอ และจังหวัดอย่างอิสระ</p>
              </div>
              <div>
                <p className="font-semibold text-foreground mb-0.5">เชื่อมต่อผู้ปกครอง</p>
                <p>แจ้งเช็คชื่อ งานค้าง และผลการเรียนผ่าน LINE OA</p>
              </div>
            </div>
          </div>

          {/* Right Column: Actionable Role Directory */}
          <div className="lg:col-span-7 space-y-3">
            <div className="flex items-center justify-between pb-1">
              <h2 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                เลือกช่องทางเข้าใช้งานตามบทบาท
              </h2>
            </div>

            <div className="divide-y divide-border rounded-xl border border-border bg-card shadow-xs overflow-hidden">
              {rolePortals.map((portal) => (
                <Link
                  key={portal.title}
                  href={portal.href}
                  className="p-5 sm:p-6 flex items-start justify-between gap-4 hover:bg-muted/50 transition-colors duration-150 group block"
                >
                  <div className="flex items-start gap-4 min-w-0">
                    <div className="w-10 h-10 rounded-lg bg-secondary text-primary flex items-center justify-center shrink-0 mt-0.5 group-hover:bg-primary group-hover:text-primary-foreground transition-colors duration-150">
                      <i className={`fa-solid ${portal.icon} text-sm`} />
                    </div>
                    <div className="min-w-0">
                      <h3 className="text-base font-bold text-foreground group-hover:text-primary transition-colors duration-150">
                        {portal.title}
                      </h3>
                      <p className="text-sm text-muted-foreground mt-1 leading-relaxed">
                        {portal.desc}
                      </p>
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary mt-2.5">
                        {portal.actionLabel}
                      </span>
                    </div>
                  </div>
                  <i className="fa-solid fa-chevron-right text-xs text-muted-foreground group-hover:text-primary group-hover:translate-x-0.5 transition-all duration-150 mt-2 shrink-0" />
                </Link>
              ))}
            </div>
          </div>
        </div>
      </main>

      <footer className="w-full border-t border-border py-6 px-4 sm:px-6 lg:px-8 text-xs text-muted-foreground">
        <div className="max-w-6xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-2">
          <span>EduConnect360 &copy; {new Date().getFullYear()} ระบบสารสนเทศเพื่อการบริหารจัดการชั้นเรียน</span>
          <div className="flex items-center gap-4">
            <Link href="/login" className="hover:text-foreground transition-colors">
              เข้าสู่ระบบ
            </Link>
            <Link href="/register" className="hover:text-foreground transition-colors">
              สมัครสมาชิกครู
            </Link>
            <Link href="/admin-register" className="hover:text-foreground transition-colors">
              ลงทะเบียนผู้ดูแลโรงเรียน
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
