import { useEffect, useRef, useState } from "react";
import { Link, useLocation } from "wouter";
import { useAuth } from "@/contexts/AuthContext";
import { TeacherProfileModal } from "@/components/teacher-profile-modal";

export function useThemeToggle() {
  const [isDark, setIsDark] = useState(() => {
    if (typeof document === "undefined") return false;
    const saved = localStorage.getItem("educonnect_theme");
    if (saved === "dark") return true;
    if (saved === "light") return false;
    return document.documentElement.classList.contains("dark");
  });

  useEffect(() => {
    const root = document.documentElement;
    if (isDark) {
      root.classList.add("dark");
      localStorage.setItem("educonnect_theme", "dark");
    } else {
      root.classList.remove("dark");
      localStorage.setItem("educonnect_theme", "light");
    }
  }, [isDark]);

  return { isDark, toggleTheme: () => setIsDark((prev) => !prev) };
}

export function TeacherNav() {
  const { profile, logout } = useAuth();
  const [location] = useLocation();
  const [showProfileModal, setShowProfileModal] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const mobileTriggerRef = useRef<HTMLButtonElement>(null);
  const { isDark, toggleTheme } = useThemeToggle();

  const links = [
    { href: "/teacher", label: "ห้องเรียน", icon: "fa-chalkboard" },
    { href: "/teacher/leave-requests", label: "หนังสือใบลา", icon: "fa-file-signature" },
    { href: "/teacher/ai-assistant", label: "ผู้ช่วยสอน AI", icon: "fa-sitemap" },
  ];

  useEffect(() => {
    setMobileMenuOpen(false);
  }, [location]);

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setMobileMenuOpen(false);
        mobileTriggerRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [mobileMenuOpen]);

  return (
    <header className="sticky top-0 z-30 w-full nav-frosted">
      <div className="max-w-6xl mx-auto h-16 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4">
        {/* Brand + Desktop Primary Nav */}
        <div className="flex items-center gap-6 min-w-0">
          <Link
            href="/teacher"
            className="flex items-center gap-2.5 shrink-0 rounded-lg py-1 focus-visible:outline-2"
          >
            <div className="w-9 h-9 rounded-lg bg-primary flex items-center justify-center text-primary-foreground">
              <i className="fa-solid fa-graduation-cap text-sm" />
            </div>
            <span className="text-base font-bold tracking-tight text-foreground">
              EduConnect<span className="text-primary">360</span>
            </span>
          </Link>

          <nav aria-label="เมนูหลักสำหรับครู" className="hidden md:flex items-center gap-1">
            {links.map((link) => {
              const active =
                link.href === "/teacher"
                  ? location === "/teacher" || location.startsWith("/teacher/classes")
                  : location.startsWith(link.href);
              return (
                <Link
                  key={link.href}
                  href={link.href}
                  aria-current={active ? "page" : undefined}
                  className={`relative px-3.5 py-2 rounded-lg text-sm flex items-center gap-2 transition-colors duration-150 ${
                    active
                      ? "bg-primary/10 text-primary font-semibold"
                      : "text-muted-foreground font-medium hover:text-foreground hover:bg-muted/70"
                  }`}
                >
                  <i className={`fa-solid ${link.icon} text-xs`} />
                  <span>{link.label}</span>
                </Link>
              );
            })}
          </nav>
        </div>

        {/* Right Controls */}
        <div className="flex items-center gap-2">
          {(profile?.role === "admin" || profile?.role === "dev") && (
            <Link
              href="/admin"
              className="hidden sm:inline-flex items-center gap-1.5 h-9 px-3 rounded-lg border border-border bg-card hover:bg-muted text-foreground text-xs font-semibold transition-colors duration-150"
              title="เปิดแผงควบคุมผู้ดูแลสถานศึกษา"
            >
              <i className="fa-solid fa-sliders text-primary text-xs" />
              <span>แผงควบคุมแอดมิน</span>
            </Link>
          )}

          <button
            type="button"
            onClick={() => setShowProfileModal(true)}
            className="hidden sm:inline-flex items-center gap-1.5 h-9 px-3 rounded-lg border border-border bg-card hover:bg-muted text-foreground text-xs font-medium transition-colors duration-150 cursor-pointer"
            title="แก้ไขชื่อ ห้องที่ปรึกษา เบอร์โทร และ LINE ID"
          >
            <i className="fa-solid fa-address-card text-muted-foreground text-xs" />
            <span>ข้อมูลติดต่อครู</span>
          </button>

          <button
            type="button"
            onClick={toggleTheme}
            aria-label={isDark ? "สลับเป็นโหมดสว่าง" : "สลับเป็นโหมดมืด"}
            title={isDark ? "โหมดสว่าง" : "โหมดมืด"}
            className="w-9 h-9 rounded-lg border border-border bg-card hover:bg-muted text-muted-foreground hover:text-foreground flex items-center justify-center transition-colors duration-150 cursor-pointer"
          >
            <i className={`fa-solid ${isDark ? "fa-sun" : "fa-moon"} text-xs`} />
          </button>

          <div className="hidden lg:flex items-center gap-2 pl-2 border-l border-border text-xs text-muted-foreground">
            <span className="font-semibold text-foreground max-w-[150px] truncate">
              {profile?.displayName}
            </span>
            {(profile?.advisorRoom || profile?.gradeLevel) && (
              <span className="px-2 py-0.5 rounded-md bg-secondary text-secondary-foreground font-semibold">
                {profile.advisorRoom || profile.gradeLevel}
              </span>
            )}
          </div>

          <button
            type="button"
            onClick={logout}
            className="hidden md:inline-flex items-center gap-1.5 h-9 px-3 rounded-lg border border-border bg-card hover:bg-destructive/10 hover:text-destructive hover:border-destructive/30 text-muted-foreground text-xs font-semibold transition-colors duration-150 cursor-pointer"
          >
            <i className="fa-solid fa-right-from-bracket text-xs" />
            <span>ออก</span>
          </button>

          {/* Mobile Hamburger Trigger (R-26 / R-39) */}
          <button
            ref={mobileTriggerRef}
            type="button"
            aria-expanded={mobileMenuOpen}
            aria-controls="teacher-mobile-nav"
            aria-label={mobileMenuOpen ? "ปิดเมนูนำทาง" : "เปิดเมนูนำทาง"}
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            className="md:hidden w-10 h-10 rounded-lg border border-border bg-card hover:bg-muted text-foreground flex items-center justify-center transition-colors duration-150 cursor-pointer"
          >
            <i className={`fa-solid ${mobileMenuOpen ? "fa-xmark" : "fa-bars"} text-sm`} />
          </button>
        </div>
      </div>

      {/* Mobile Navigation Drawer */}
      {mobileMenuOpen && (
        <div
          id="teacher-mobile-nav"
          className="md:hidden border-t border-border bg-card px-4 py-4 space-y-3 shadow-md animate-fade-in-down"
        >
          <div className="pb-3 border-b border-border flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="text-sm font-bold text-foreground truncate">{profile?.displayName}</p>
              {profile?.schoolName && (
                <p className="text-xs text-muted-foreground truncate">{profile.schoolName}</p>
              )}
            </div>
            {(profile?.advisorRoom || profile?.gradeLevel) && (
              <span className="px-2 py-0.5 rounded-md bg-secondary text-secondary-foreground text-xs font-semibold shrink-0">
                ที่ปรึกษา {profile.advisorRoom || profile.gradeLevel}
              </span>
            )}
          </div>

          <nav aria-label="เมนูมือถือ" className="space-y-1">
            {links.map((link) => {
              const active =
                link.href === "/teacher"
                  ? location === "/teacher" || location.startsWith("/teacher/classes")
                  : location.startsWith(link.href);
              return (
                <Link
                  key={link.href}
                  href={link.href}
                  aria-current={active ? "page" : undefined}
                  className={`min-h-11 px-3.5 py-2.5 rounded-lg text-sm flex items-center gap-3 transition-colors duration-150 ${
                    active
                      ? "bg-primary/10 text-primary font-semibold"
                      : "text-foreground font-medium hover:bg-muted"
                  }`}
                >
                  <i className={`fa-solid ${link.icon} w-4 text-center`} />
                  <span>{link.label}</span>
                </Link>
              );
            })}

            {(profile?.role === "admin" || profile?.role === "dev") && (
              <Link
                href="/admin"
                className="min-h-11 px-3.5 py-2.5 rounded-lg text-sm font-semibold text-foreground hover:bg-muted flex items-center gap-3 transition-colors duration-150"
              >
                <i className="fa-solid fa-sliders w-4 text-center text-primary" />
                <span>แผงควบคุมผู้ดูแลระบบ</span>
              </Link>
            )}

            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                setShowProfileModal(true);
              }}
              className="w-full min-h-11 px-3.5 py-2.5 rounded-lg text-sm font-medium text-foreground hover:bg-muted flex items-center gap-3 transition-colors duration-150 cursor-pointer text-left"
            >
              <i className="fa-solid fa-address-card w-4 text-center text-muted-foreground" />
              <span>ข้อมูลติดต่อครู</span>
            </button>
          </nav>

          <div className="pt-2 border-t border-border">
            <button
              type="button"
              onClick={logout}
              className="w-full min-h-11 px-3.5 py-2.5 rounded-lg text-sm font-semibold text-destructive hover:bg-destructive/10 flex items-center gap-3 transition-colors duration-150 cursor-pointer text-left"
            >
              <i className="fa-solid fa-right-from-bracket w-4 text-center" />
              <span>ออกจากระบบ</span>
            </button>
          </div>
        </div>
      )}

      <TeacherProfileModal
        open={showProfileModal}
        onClose={() => setShowProfileModal(false)}
      />
    </header>
  );
}
