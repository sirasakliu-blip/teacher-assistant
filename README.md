# EduConnect360 — ระบบผู้ช่วยครูและบริหารจัดการสถานศึกษา (Teacher Assistant LMS)

แพลตฟอร์มบริหารจัดการห้องเรียนและสื่อสารกับผู้ปกครองสำหรับสถานศึกษาไทย รองรับการใช้งานแบบ **แยกข้อมูลอิสระรายโรงเรียน (Multi-School Isolation)** ครบทั้ง 4 บทบาท (**ผู้ดูแลระบบสถานศึกษา, ครูผู้สอน/ครูที่ปรึกษา, นักเรียน, ผู้ปกครองผ่าน LINE LIFF**)

---

## จุดเด่นและฟีเจอร์หลัก (Core Features)

- **ระบบแยกสถานศึกษาอิสระ (Multi-School Isolation)**: แยกฐานข้อมูลโรงเรียนด้วยคีย์ภูมิศาสตร์ (`ชื่อโรงเรียน + ตำบล/แขวง + อำเภอ/เขต + จังหวัด`) และตรวจสอบห้ามชื่อบุคลากรซ้ำภายในโรงเรียนเดียวกัน
- **จัดการห้องเรียนแยกตามรายชื่อครู (Teacher-Grouped Admin Console)**: แอดมินจัดการห้องเรียนเป็นหมวดหมู่ตามครูแต่ละท่าน สร้างห้องมอบหมายให้ครูโดยตรง ย้ายผู้รับผิดชอบ และนำเข้ารายชื่อนักเรียนจาก Excel
- **เช็คชื่อเรียนและวิเคราะห์ความเสี่ยง**: เช็คชื่อด้วย QR Code, เช็คชื่อแบบ Kiosk รายคน/ทั้งห้อง และคำนวณอัตราการเข้าเรียนพร้อมตารางนักเรียนกลุ่มเสี่ยง
- **สั่งการบ้านและส่งงานสไตล์ Google Classroom**: อัปโหลดไฟล์จริง (PDF, Word, Excel, PowerPoint, รูปภาพ, ZIP สูงสุด 15 MB) พร้อมแนบลิงก์ Google Drive / YouTube ได้ทั้งฝั่งครูและนักเรียน รวมถึงตรวจงานและนำเข้า/ส่งออกคะแนนผ่าน Excel
- **ตารางสอนจริงและประกาศเฉพาะคาบเรียน**: ซิงก์ตารางสอนจริงของครูจากทั้งตารางสอนรายบุคคลและตารางเรียนรายห้อง รองรับการประกาศข่าวสารเฉพาะห้องที่ปรึกษาหรือเฉพาะคาบเรียนของวิชาที่สอน
- **บอทกลุ่ม LINE แยกรายวิชา (Per-Class LINE Group Bot)**: ครูสามารถใส่ LINE Bot Channel Access Token และ Group ID ของแต่ละวิชาได้เอง พร้อมปุ่มทดสอบส่งข้อความ และแจ้งเตือนอัตโนมัติเข้าแชทกลุ่มเมื่อมีประกาศหรือการบ้านใหม่
- **ผู้ช่วยสอน AI ประจำ 4 ฝ่ายบริหารงาน**: ฝ่ายบริหารงานวิชาการ, ฝ่ายบริหารงานงบประมาณ, ฝ่ายบริหารงานบุคคล และฝ่ายบริหารงานทั่วไป โดยแอดมินแต่ละโรงเรียนแก้ไขและเพิ่มฝ่ายเองได้อิสระ
- **ระบบใบลาเรียนมาตรฐานราชการ (TH Sarabun PSK)** และ **สมุดพกออนไลน์ผู้ปกครองผ่าน LINE LIFF**

---

## สถาปัตยกรรมระบบ (System Architecture)

```mermaid
flowchart TD
    subgraph Clients["ผู้ใช้งาน (Client Layer)"]
        A1["ผู้ดูแลระบบ (Admin)"]
        A2["ครูผู้สอน / ที่ปรึกษา (Teacher)"]
        A3["นักเรียน (Student)"]
        A4["ผู้ปกครอง (Parent / LINE App)"]
    end

    subgraph Frontend["Frontend SPA — React 19 + Vite 7 + Tailwind CSS 4"]
        UI["EduConnect360 Web App\n(Wouter Router, AuthContext, Light/Dark Theme)"]
        LIFF["LINE LIFF Parent Portal\n(/parent-liff)"]
    end

    subgraph Serverless["Vercel Serverless Functions (/api)"]
        WH["/api/line-webhook\n(LINE OA Bot, Group ID, Dual-Engine)"]
        PUSH["/api/line-group-notify\n(Per-Class LINE Group Flex Push)"]
    end

    subgraph Firebase["Firebase Backend Services"]
        AUTH["Firebase Authentication\n(Google OAuth + Email/Password)"]
        FS["Cloud Firestore\n(Multi-School Data & Security Rules)"]
        ST["Firebase Cloud Storage\n(Classroom Files & Worksheets)"]
    end

    subgraph External["External Integrations"]
        LINE["LINE Messaging API\n(Reply / Push / Flex Message)"]
        LM["LangMind AI & Per-School AI Agents\n(4 ฝ่ายบริหารงาน)"]
    end

    A1 & A2 & A3 --> UI
    A4 --> LIFF
    A4 <--> LINE

    UI --> AUTH
    UI --> FS
    UI --> ST
    UI --> PUSH
    UI --> LM
    LIFF --> FS

    LINE <--> WH
    WH --> FS
    WH --> LM
    PUSH --> LINE
```

---

## โครงสร้างโปรเจกต์ (Project File Tree)

```text
teacher-assistant/
├── README.md                                 # เอกสารภาพรวม สถาปัตยกรรม และคู่มือโปรเจกต์
├── package.json                              # Root monorepo scripts (pnpm workspace)
├── pnpm-workspace.yaml                       # การตั้งค่า Monorepo Workspace และ Version Catalog
├── tsconfig.json / tsconfig.base.json        # การตั้งค่า TypeScript project references
├── vercel.json                               # กฎ Rewrite สำหรับ Vercel SPA และ /api/*
├── firestore.rules                           # กฎความปลอดภัยฐานข้อมูล Cloud Firestore
├── storage.rules                             # กฎความปลอดภัยพื้นที่เก็บไฟล์ Firebase Storage
├── start-dev.bat                             # สคริปต์รันพัฒนาบน Windows
│
├── api/                                      # Vercel Serverless Functions (Node.js)
│   ├── line-webhook.js                       # Webhook รับข้อความ LINE OA, คำสั่งดูรหัสกลุ่ม และส่งต่อ LangMind AI
│   └── line-group-notify.js                  # API ส่ง Flex Message แจ้งเตือนเข้ากลุ่ม LINE แยกรายวิชา/ห้องที่ปรึกษา
│
├── artifacts/
│   ├── educonnect360/                        # แอปพลิเคชันเว็บหลัก (React + Vite SPA)
│   │   ├── index.html                        # HTML หลัก, โหลดฟอนต์ IBM Plex Sans Thai + Sarabun และ LINE LIFF SDK
│   │   ├── package.json                      # Dependencies ฝั่ง Frontend
│   │   ├── vite.config.ts                    # การตั้งค่า Vite Build & Alias (@/)
│   │   ├── public/                           # ไฟล์ Static (favicon, parent-portal, robots.txt)
│   │   └── src/
│   │       ├── main.tsx                      # Entry point ของ React
│   │       ├── App.tsx                       # โครงสร้าง Route ทั้งหมด (Wouter + ProtectedRoute)
│   │       ├── index.css                     # Design System Tokens (Light/Dark Mode, Typography, Elevation)
│   │       ├── types.ts                      # TypeScript Domain Types ทั้งระบบ
│   │       │
│   │       ├── contexts/
│   │       │   └── AuthContext.tsx           # จัดการ Auth, Multi-School Registration & Staff Duplicate Check
│   │       │
│   │       ├── pages/                        # หน้าจอหลักแยกตามบทบาทผู้ใช้
│   │       │   ├── home.tsx                  # หน้าแรกและทางเข้าสู่ระบบแยก 4 บทบาท
│   │       │   ├── login.tsx                 # เข้าสู่ระบบครู/แอดมิน/นักเรียน (รองรับรหัสนักเรียนแยกโรงเรียน)
│   │       │   ├── register.tsx              # ลงทะเบียนครูด้วยรหัสเชิญ + ระบุพิกัดสถานศึกษา
│   │       │   ├── admin-register.tsx        # ลงทะเบียนผู้ดูแลระบบสถานศึกษา
│   │       │   ├── admin-verify-email.tsx    # หน้ายืนยันอีเมลผู้ดูแลระบบ
│   │       │   ├── admin-dashboard.tsx       # แผงควบคุมแอดมิน 7 แท็บ (รหัสเชิญ, สิทธิ์, ผู้ใช้, ตาราง, ห้องเรียนแยกครู, Excel, AI)
│   │       │   ├── teacher-home.tsx          # แดชบอร์ดครู ตารางสอน และรายการห้องเรียน
│   │       │   ├── teacher-class.tsx         # หน้าจัดการรายวิชา (QR เช็คชื่อ, Kiosk, กลุ่มเสี่ยง, การบ้าน, ตั้งค่ากลุ่ม LINE)
│   │       │   ├── teacher-gradebook.tsx     # สมุดคะแนน ตรวจไฟล์งานนักเรียน และนำเข้า/ส่งออก Excel
│   │       │   ├── teacher-ai-assistant.tsx  # ผู้ช่วยสอน AI ประจำฝ่ายบริหารงาน (4 ฝ่าย + ฝ่ายที่โรงเรียนเพิ่มเอง)
│   │       │   ├── teacher-leave-requests.tsx# หน้าอนุมัติและพิมพ์หนังสือใบลาของนักเรียน
│   │       │   ├── student-home.tsx          # แดชบอร์ดนักเรียน ตารางเรียน และหนังสือใบลา
│   │       │   ├── student-class.tsx         # หน้าเข้าเรียน สแกนเช็คชื่อ และส่งงาน/แนบไฟล์
│   │       │   ├── parent-portal.tsx         # พอร์ทัลผู้ปกครองบนเว็บ
│   │       │   ├── parent-liff.tsx           # สมุดพกออนไลน์ผู้ปกครองใน LINE LIFF
│   │       │   ├── parent-view.tsx           # หน้าดูข้อมูลบุตรหลานด้วยลิงก์โทเค็น
│   │       │   └── not-found.tsx             # หน้า 404
│   │       │
│   │       ├── components/                   # คอมโพเนนต์ฟีเจอร์และ Modal
│   │       │   ├── teacher-nav.tsx           # แถบนำทางหลัก, Mobile Drawer และ Light/Dark Theme Toggle
│   │       │   ├── protected-route.tsx       # ตัวตรวจสอบสิทธิ์การเข้าถึงหน้าตาม Role
│   │       │   ├── create-class-modal.tsx    # Modal สร้างห้องเรียนรายวิชา
│   │       │   ├── class-line-config-modal.tsx   # Modal ตั้งค่าบอท LINE Token & Group ID ประจำรายวิชา + ปุ่มทดสอบส่ง
│   │       │   ├── classroom-attachments.tsx # คอมโพเนนต์อัปโหลดไฟล์/ลิงก์แบบ Google Classroom
│   │       │   ├── assignments-panel.tsx     # จัดการสั่งการบ้าน แนบไฟล์ และแจ้งเตือนกลุ่ม LINE
│   │       │   ├── student-assignments-panel.tsx # หน้านักเรียนดาวน์โหลดใบงานและอัปโหลดไฟล์ส่งงานจริง
│   │       │   ├── create-announcement-modal.tsx # สร้างประกาศเฉพาะห้องที่ปรึกษา/วิชา/คาบสอนจริง + ส่งเข้ากลุ่ม LINE
│   │       │   ├── student-schedule-panel.tsx    # ตารางสอนครูและตารางเรียนนักเรียน (รายวัน/ทั้งสัปดาห์ 8 คาบ)
│   │       │   ├── admin-schedule-manager.tsx    # จัดการตารางเรียน ม.1–ม.6 และตารางสอนครูรายบุคคล
│   │       │   ├── school-ai-agents-manager.tsx  # จัดการ/แก้ไข/เพิ่มฝ่ายงาน AI แยกตามโรงเรียน
│   │       │   ├── risk-table.tsx            # ตารางวิเคราะห์นักเรียนกลุ่มเสี่ยง
│   │       │   ├── leave-request-modal.tsx   # แบบฟอร์มยื่นใบลาเรียน
│   │       │   ├── leave-document-modal.tsx  # พรีวิวและพิมพ์หนังสือใบลามาตรฐาน TH Sarabun PSK
│   │       │   ├── teacher-profile-modal.tsx # แก้ไขข้อมูลติดต่อครู ห้องที่ปรึกษา และกลุ่ม LINE ห้องที่ปรึกษา
│   │       │   ├── create-student-dialog.tsx # เพิ่มบัญชีนักเรียนรายคน
│   │       │   ├── change-password-modal.tsx # เปลี่ยนรหัสผ่านนักเรียน/ผู้ใช้
│   │       │   └── ui/                       # Base UI Primitives (Radix UI + shadcn/ui)
│   │       │
│   │       ├── lib/                          # Business Logic, Firebase & Utilities
│   │       │   ├── firebase.ts               # เริ่มต้นเชื่อมต่อ Firebase App, Auth, Firestore, Storage
│   │       │   ├── firestore.ts              # ฟังก์ชันจัดการข้อมูล Firestore ทั้งหมด & Multi-School Isolation
│   │       │   ├── file-upload.ts            # อัปโหลดไฟล์ขึ้น Firebase Storage พร้อมระบบบีบอัด/โหมดสำรองอัตโนมัติ
│   │       │   ├── line-notify.ts            # ตัวเรียก /api/line-group-notify จากฝั่ง Frontend
│   │       │   ├── line-flex.ts              # ตัวช่วยสร้างโครงสร้าง LINE Flex Message
│   │       │   ├── liff.ts                   # การเชื่อมต่อ LINE LIFF SDK
│   │       │   ├── ai-assistant.ts           # ค่าเริ่มต้นและรูปแบบข้อมูลฝ่ายงาน AI ทั้ง 4 ฝ่าย
│   │       │   ├── excel-helper.ts           # อ่าน/สร้างไฟล์ Excel (.xlsx / .csv) สำหรับรายชื่อและสมุดคะแนน
│   │       │   ├── thai-geo.ts               # ข้อมูลรหัสไปรษณีย์ไทย จังหวัด อำเภอ และเขตพื้นที่ สพม.
│   │       │   ├── covers.ts                 # โทนสีปกห้องเรียน
│   │       │   └── utils.ts                  # ยูทิลิตี้ช่วยรวมคลาส Tailwind (cn)
│   │       │
│   │       └── hooks/
│   │           ├── use-toast.ts              # ระบบแจ้งเตือน Toast
│   │           └── use-mobile.tsx            # ตรวจจับขนาดหน้าจอมือถือ
│   │
│   ├── api-server/                           # Express API Server (สำหรับพัฒนา/ขยาย Backend เพิ่มเติม)
│   │   └── src/
│   │       ├── app.ts / index.ts
│   │       └── routes/ (health.ts, line-webhook.ts)
│   │
│   └── mockup-sandbox/                       # Sandbox สำหรับทดสอบ UI Component แยกส่วน
│
├── lib/                                      # Shared Workspace Packages
│   ├── api-spec/                             # OpenAPI Specification & Orval Config
│   ├── api-client-react/                     # Generated React Query API Client
│   ├── api-zod/                              # Generated Zod Validation Schemas
│   └── db/                                   # Drizzle ORM Schema & Config
│
└── scripts/                                  # สคริปต์เสริมสำหรับ Workspace
```

---

## โครงสร้างฐานข้อมูลหลัก (Cloud Firestore & Storage)

| Collection / Bucket | หน้าที่หลัก | การแยกขอบเขต (Isolation) |
| :--- | :--- | :--- |
| `schools/{schoolId}` | ข้อมูลสถานศึกษา (ชื่อโรงเรียน, สังกัด, ตำบล, อำเภอ, จังหวัด) | คีย์หลัก `sch_<hash>` จาก 4 ฟิลด์พื้นที่ |
| `users/{uid}` | โปรไฟล์ผู้ใช้ (`admin`, `teacher`, `student`, `parent`) และกลุ่ม LINE ห้องที่ปรึกษา | ผูก `schoolId` + ตรวจห้ามชื่อบุคลากรซ้ำ |
| `classes/{classId}` | ห้องเรียนรายวิชา, รหัสเข้าห้อง, รายชื่อนักเรียน, LINE Bot Token & Group ID | ผูก `schoolId` และ `teacherId` |
| `sessions` / `attendance` | เซสชันเช็คชื่อรายวันและบันทึกการเข้าเรียน (มา/สาย/ลา/ขาด) | ผูก `classId` และ `studentId` |
| `assignments` / `submissions` | การบ้าน, ไฟล์แนบ/ลิงก์แบบ Classroom, การส่งงานและคะแนน | ผูก `classId` และ `assignmentId` |
| `schedules` / `teacher_schedules` | ตารางเรียนรายห้อง (ม.1–ม.6) และตารางสอนจริงรายครู | ผูก `schoolId` / `teacherId` |
| `announcements` | ประกาศข่าวสารประจำห้องที่ปรึกษาหรือวิชา+คาบเรียนจริง | ผูก `schoolId`, `classId`, `gradeLevel` |
| `leave_requests` | หนังสือใบลาเรียนพร้อมสถานะอนุมัติ | ผูก `schoolId`, `studentId`, `advisorId` |
| `teacher_invites` / `admin_whitelist` | รหัสลงทะเบียนบุคลากรและสิทธิ์ผู้ดูแลระบบ | ผูก `schoolId` |
| `system_settings` | การตั้งค่าฝ่ายงาน AI (`ai_agents_{schoolId}`) และ LangMind (`langmind_{schoolId}`) | แยกอิสระรายโรงเรียน |
| Storage: `classroom/**` | ไฟล์ใบงานครู (`assignments/`) และไฟล์ส่งการบ้านนักเรียน (`submissions/`) | จำกัดขนาดไม่เกิน 15 MB/ไฟล์ |

---

## เครื่องมือและเทคโนโลยีที่ใช้ (Tech Stack & Tools)

| หมวดหมู่ | เครื่องมือ / ไลบรารี | เวอร์ชัน / บทบาท |
| :--- | :--- | :--- |
| **Frontend Core** | React, TypeScript, Vite | React `19.1`, TypeScript `5.9`, Vite `7.3` |
| **Routing & State** | Wouter, TanStack React Query, React Context | `wouter 3.3`, `@tanstack/react-query 5.90` |
| **Styling & UI** | Tailwind CSS v4, Radix UI, Font Awesome, Lucide | `tailwindcss 4.1`, `@radix-ui/*`, `IBM Plex Sans Thai` + `Inter` + `Sarabun` |
| **Forms & Validation** | React Hook Form, Zod | `react-hook-form 7.55`, `zod 3.25` |
| **Charts & QR & Docs** | Recharts, `qrcode.react`, Excel Helper | กราฟสถิติ, QR เช็คชื่อ, นำเข้า/ส่งออก `.xlsx`/`.csv`, พิมพ์ใบลา PDF |
| **Backend & Database** | Firebase (Auth, Firestore, Storage), Vercel Serverless Functions | `firebase 12.16`, Node.js API Routes (`/api/*`) |
| **LINE & AI Integration** | LINE Messaging API, LINE LIFF SDK, LangMind Webhook | บอทแจ้งเตือนกลุ่มรายวิชา, Flex Message, สมุดพกผู้ปกครอง และ AI 4 ฝ่าย |
| **Monorepo & Tooling** | pnpm Workspace, tsx, Prettier, Vercel | `pnpm 9.15`, Project References (`tsc -b`), Auto Deploy ผ่าน GitHub |

---

## การติดตั้งและเริ่มต้นใช้งาน (Getting Started)

### 1. ติดตั้ง Dependencies
```bash
pnpm install
```

### 2. ตั้งค่า Environment Variables
คัดลอกไฟล์ตัวอย่างจาก `artifacts/educonnect360/.env.example` เป็น `.env` (และตั้งค่าบน Vercel Environment Variables สำหรับ Production):
- **Frontend (`VITE_*`)**: `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_STORAGE_BUCKET`, `VITE_FIREBASE_MESSAGING_SENDER_ID`, `VITE_FIREBASE_APP_ID`, `VITE_LINE_LIFF_ID`
- **Serverless API (`api/*`)**: `LINE_CHANNEL_ACCESS_TOKEN` (Token กลางกรณีใช้บอทโรงเรียน), `LINE_CHANNEL_SECRET`, `WEB_BASE_URL`

### 3. คำสั่งสำหรับพัฒนาและตรวจสอบโค้ด
```bash
# รันเซิร์ฟเวอร์พัฒนา (Frontend)
pnpm run dev

# ตรวจสอบ TypeScript ทั้ง Monorepo
pnpm run typecheck

# Build โปรดักชัน
pnpm run build
```

### 4. การอัปเดต Security Rules บน Firebase
นำไฟล์ `firestore.rules` และ `storage.rules` ไปวางหรือ Deploy ผ่าน Firebase Console / CLI เพื่อให้สิทธิ์การอ่าน-เขียนฐานข้อมูลและการอัปโหลดไฟล์การบ้านทำงานครบถ้วน
