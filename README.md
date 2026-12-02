# EduConnect360 — ระบบผู้ช่วยครูและบริหารจัดการสถานศึกษา (Teacher Assistant LMS)

แพลตฟอร์มบริหารจัดการห้องเรียน การส่งงาน การตัดเกรด และสื่อสารกับผู้ปกครองสำหรับสถานศึกษาไทย รองรับการใช้งานแบบ **แยกข้อมูลอิสระรายโรงเรียน (Multi-School Isolation)** ครบทั้ง 5 บทบาท (**ผู้พัฒนา/Superadmin (`dev`), ผู้ดูแลระบบสถานศึกษา (`admin` — จำกัดโรงเรียนละ 1 บัญชี), ครูผู้สอน/ครูที่ปรึกษา (`teacher`), นักเรียน (`student`), ผู้ปกครองผ่าน LINE LIFF**)

---

## จุดเด่นและฟีเจอร์หลัก (Core Features)

- **โครงสร้างสิทธิ์แยกชัดเจน (Dev vs School Admin · 1 โรงเรียน = 1 แอดมิน)**:
  - **Developer (`dev`)**: อยู่นอกทุกโรงเรียนโดยสมบูรณ์ (ไม่แสดงในรายชื่อผู้ใช้ของโรงเรียนใดๆ และเข้าเฉพาะหน้า `/admin` เพื่อใช้งาน [dev-dashboard.tsx](artifacts/educonnect360/src/components/dev-dashboard.tsx)) สามารถระบุชื่อโรงเรียนเพื่อออกโค้ดสมัครแอดมิน (`ADM-XXXXXX` ใช้ได้ 1 ครั้ง), ตรวจสอบ/ถอดสิทธิ์เฉพาะบัญชี Admin ประจำแต่ละโรงเรียน (ไม่แสดงครู/นักเรียน), จัดการ **Admin Whitelist** (เมื่ออีเมลที่ได้รับ Whitelist กดเชื่อมต่อ Google ในหน้าสมัครสมาชิก ช่องกรอกรหัสลงทะเบียนบุคลากรจะซ่อนอัตโนมัติ และหากกดเข้าสู่ระบบตรงโดยยังไม่สมัครจะมีแจ้งเตือนมุมขวาล่างให้ไปสมัครก่อน), และ **ล้างข้อมูลขยะใน Firestore** พร้อมปุ่ม **"ดูข้อมูลข้างใน"** เพื่อติ๊กเลือกเอกสารข้างในลบทีเดียว รวมถึงดู/ติ๊กลบบัญชีทดสอบใน `users` ได้โดยระบบล็อกป้องกันการลบบัญชี `dev` อัตโนมัติ
  - **School Admin (`admin`)**: จำกัด **โรงเรียนละ 1 บัญชี Admin เท่านั้น** (บังคับตรวจตอนสมัครทั้งแบบ Email และ Google) มีสิทธิ์จัดการทุกอย่างภายในโรงเรียนของตัวเองได้อย่างอิสระ (รหัสลงทะเบียนครู, ครู/นักเรียน พร้อมล้างข้อมูลค้างใน Firebase อัตโนมัติเมื่อกดลบผู้ใช้ และล็อกป้องกันไม่ให้แอดมินลบตัวเอง, ตารางเรียน, ห้องเรียน, Excel, AI 4 ฝ่าย, Google Drive, เกรด & เลื่อนชั้น) โดยไม่มีสิทธิ์ออกโค้ดหรือแต่งตั้งแอดมินเพิ่ม
- **ระบบแยกสถานศึกษาอิสระ (Multi-School Isolation) และโครงสร้างระดับชั้นตามสังกัด**: แยกฐานข้อมูลโรงเรียนตามสังกัด (**สพม. / สพฐ., สพป., สอศ., สช., กทม.**) พร้อมปุ่ม `+ เพิ่มห้อง / กำหนดจำนวนห้อง` สร้างห้องเรียนอัตโนมัติ (เช่น `ม.1/1–ม.1/10`) และระบบแบ่งหน้าตารางผู้ใช้งาน (Pagination) รองรับนักเรียน 300+ คนได้อย่างลื่นไหล
- **เชื่อมต่อ Google Drive ของโรงเรียนด้วยลิงก์โฟลเดอร์เดียว (ผ่าน Google Apps Script)**: ไม่ต้องสร้างหรืออัปโหลด Service Account JSON — แอดมินเพียงแชร์โฟลเดอร์หลักของโรงเรียนเป็น **"ทุกคนที่มีลิงก์ → ผู้แก้ไข (Editor)"** แล้วนำลิงก์มาวาง ระบบจะจัดการให้อัตโนมัติทั้งหมด:
  - สร้างโฟลเดอร์รายวิชาอัตโนมัติพร้อมคำนำหน้าปีการศึกษาและภาคเรียนในรูปแบบ **`[YYYY-S]`** (เช่น `[2569-1] ว21101 วิชาการออกแบบและเทคโนโลยี`)
  - เปลี่ยนชื่อไฟล์ส่งงานของนักเรียนอัตโนมัติเป็น **`[YYYY-S]_[รหัสนักเรียน]_[ชื่อ]-[นามสกุล]_[ชื่อไฟล์เดิม]`** (เช่น `[2569-1]_65001_สมชาย-ใจดี_ใบงานที่1.pdf`)
  - **ฟื้นฟูโฟลเดอร์อัตโนมัติเมื่อรีเซ็ต Drive**: หากแอดมินเปลี่ยนหรือรีเซ็ตลิงก์โฟลเดอร์หลัก ระบบจะล้างอ้างอิงโฟลเดอร์เก่าและสร้างโฟลเดอร์ `[YYYY-S]` ใหม่ใต้โฟลเดอร์หลักปัจจุบันให้อัตโนมัติเมื่อมีการสร้างงานหรือส่งงาน
- **สั่งการบ้าน ตรวจงาน และส่งงานแบบแยก 2 โหมด (บล็อกไฟล์วิดีโอตรง + รองรับส่งลิงก์)**:
  - **แท็บ 1 — อัปโหลดไฟล์เอกสาร / รูปภาพ**: รองรับเฉพาะไฟล์เอกสารและรูปภาพ (`.pdf, .doc, .docx, .xls, .xlsx, .ppt, .pptx, .jpg, .jpeg, .png, .zip`) ขนาดไม่เกิน **15 MB** และ **บล็อกการอัปโหลดไฟล์วิดีโอโดยตรง** (`video/*`, `.mp4, .mov, .avi, .mkv, .webm, .wmv, .flv`) ทั้งฝั่งหน้าเว็บและ API พร้อมข้อความแนะนำให้ส่งเป็นลิงก์แทน
  - **แท็บ 2 — แนบลิงก์งาน / คลิปวิดีโอ (URL)**: นักเรียนส่งลิงก์ YouTube, Google Drive ส่วนตัว หรือ Canva ได้โดยตรงโดยไม่เปลืองพื้นที่ Drive โรงเรียน และครูสามารถกดปุ่ม **"เปิดดูลิงก์งาน / คลิปวิดีโอ"** ได้ทันทีจากหน้าตรวจงาน
  - ครูกรอกคะแนนและ **Feedback / ความเห็นถึงนักเรียน** ได้ทันทีแม้เด็กไม่ได้ส่งไฟล์ผ่านเว็บ พร้อมระบบป้องกันกรอกเกินคะแนนเต็ม และนำเข้า/ส่งออกคะแนนผ่าน Excel
- **โหมดครูที่ปรึกษา (เช็กชื่อเข้าแถว 07:30–08:30 น.) และครูเช็กชื่อแทนรายวัน**: แยกแท็บ **ตารางสอนของฉัน** และ **ตารางเรียนห้องที่ปรึกษา** ชัดเจน ครูที่ปรึกษาติ๊กเช็กชื่อเข้าแถวเองได้ (เปิด `07:30 – 08:30 น.`), ส่งสรุปการเข้าแถวเข้ากลุ่ม LINE ห้องที่ปรึกษาได้ทันที, ดูสรุปการเข้าเรียนรายคาบจริง, ดูผลการเรียนทุกวิชาแบบอ่านอย่างเดียว (เห็นรายวิชาที่ติด `0 / ร / มส / มผ.` พร้อมจำนวนวิชาและระดับชั้นที่ติด), และมอบหมายครูเช็กชื่อแทนรายวันพร้อมเก็บสถิติให้แอดมินติดตามและรีเซ็ตได้
- **ระบบตัดเกรด 8 ระดับ (4–0, ร, มส) และเลื่อนชั้นตามเกณฑ์การศึกษาไทย**: คำนวณคะแนนเก็บ/กลางภาค/ปลายภาค, GPA/GPAX และใบแสดงผลการเรียน (Transcript) พร้อมระบบล็อกเกรดโดยแอดมิน — แสดงรายละเอียดรายวิชาที่ติดค้าง จำนวนวิชาทั้งหมด และชั้นปีที่ติด (เช่น ติดตอน ม.4) ชั้นปกติเลื่อนชั้นตามระบบโดยแสดงวิชาที่ติดค้าง ส่วนชั้นจบช่วงชั้น (`ป.6, ม.3, ม.6, ปวช.3, ปวส.2`) ที่ติด `0 / ร / มส` จะถูกแยกไปกลุ่ม **นักเรียนตกค้าง / ไม่จบหลักสูตรตามเกณฑ์** ไม่ปนกับรุ่นถัดไปจนกว่าจะแก้ครบและกด **อนุมัติจบหลักสูตร**
- **ระบบผู้ปกครองผ่านกลุ่ม LINE (Senior-Friendly · ไม่ต้องล็อกอิน · เปิดเฉพาะในแอป LINE)**: ครูผูกกลุ่ม LINE ประจำชั้นด้วยคำสั่ง `/ตั้งค่ากลุ่ม` เพื่อสร้างลิงก์เฉพาะชั้นเรียน ผู้ปกครองและผู้สูงอายุใช้งานได้ทันทีด้วยตัวอักษรขนาดใหญ่ (18–22px+) ดูการเข้าเรียน ผลการเรียนย้อนหลังทุกปีการศึกษา/ภาคเรียน และรายวิชาที่ติด `0 / ร / มส`
- **สำรองข้อมูลอัตโนมัติลง Google Drive (`.csv` / `.txt`) ก่อนรีเซ็ตทุกครั้ง**: ทุกครั้งที่แอดมินรีเซ็ตสถิติ ล้างตารางเรียน/ตารางสอน หรือรีเซ็ตโทเค็น ระบบจะสำรองข้อมูลเป็นไฟล์ `.csv` (UTF-8) ลงโฟลเดอร์ `Backups/` ใน Google Drive อัตโนมัติ (หากยังไม่เชื่อม Drive จะดาวน์โหลดลงเครื่องแทน)
- **บอทกลุ่ม LINE แยกรายวิชา (Per-Class LINE Group Bot)**, **ผู้ช่วยสอน AI ประจำ 4 ฝ่ายบริหารงาน** และ **ระบบใบลาเรียนมาตรฐานราชการ (TH Sarabun PSK)**

---

## คู่มือการใช้งานระบบเบื้องต้น (User Guide)

### 0. สำหรับผู้พัฒนา / เจ้าของแพลตฟอร์ม (`role: "dev"`)
- ตั้งค่า `role: "dev"` ให้บัญชีผู้พัฒนาผ่าน Firebase Console (ระบบล็อกไม่ให้สมัครหรือเปลี่ยนเป็น `dev` จากหน้าเว็บ และแยก `dev` ออกจากทุกโรงเรียนโดยอัตโนมัติ)
- เข้าหน้า `/admin` เพื่อใช้งาน **แผงควบคุม Developer**: ระบุชื่อโรงเรียนเพื่อออกโค้ดสมัครแอดมิน (`ADM-XXXXXX`), อนุมัติอีเมลล่วงหน้าใน **Admin Whitelist**, ดู/ถอดสิทธิ์เฉพาะบัญชี Admin ของแต่ละโรงเรียน (จำกัดโรงเรียนละ 1 แอดมิน), และใช้เครื่องมือ **ล้างข้อมูลขยะใน Firestore** (กด "ดูข้อมูลข้างใน" เพื่อเช็กเอกสารก่อนติ๊กลบ)

### 1. สำหรับผู้ดูแลระบบสถานศึกษา (Admin — โรงเรียนละ 1 บัญชี)
- **เชื่อมต่อ Google Drive ของโรงเรียน**: เข้าแท็บ **พื้นที่เก็บข้อมูล (Drive)**
  1. สร้างโฟลเดอร์หลักใน Google Drive ของโรงเรียน
  2. คลิกขวาที่โฟลเดอร์ → แชร์ (Share) → ตั้งค่าเป็น **"ทุกคนที่มีลิงก์ (Anyone with the link)"** สิทธิ์ **"ผู้แก้ไข (Editor)"**
  3. นำลิงก์โฟลเดอร์มาวางในช่อง **"ลิงก์โฟลเดอร์หลัก Google Drive ของโรงเรียน"** แล้วกด **ทดสอบการเชื่อมต่อ** และ **บันทึกการตั้งค่า**
- **ตั้งค่าระดับชั้นและจำนวนห้อง**: เข้าแท็บ **จัดการห้องเรียน & ครูที่ปรึกษา** หรือ **จัดการตารางเรียน** กดปุ่ม `+ เพิ่มห้อง / กำหนดจำนวนห้อง` เพื่อสร้างห้องเรียนอัตโนมัติ
- **จัดการเกรดและเลื่อนชั้น**: เข้าแท็บ **จัดการเกรด & เลื่อนชั้น** เพื่อล็อก/ปลดล็อกเกรด ตรวจสอบนักเรียนที่ติด `0 / ร / มส` (พร้อมระบุชื่อวิชา จำนวนวิชา และชั้นปีที่ติด) ดำเนินการเลื่อนชั้น/จบช่วงชั้น และจัดการกลุ่ม **นักเรียนตกค้าง / ไม่จบหลักสูตรตามเกณฑ์**
- **ติดตามและรีเซ็ตสถิติครูเช็กชื่อแทน**: ดูแจ้งเตือนครูเช็กชื่อแทนด้านบนแดชบอร์ด เมื่อกด **รีเซ็ตสถิติ** ระบบจะสำรองข้อมูลเป็น `.csv` ลง `Backups/` ใน Google Drive ให้อัตโนมัติ

### 2. สำหรับครูผู้สอนและครูที่ปรึกษา (Teacher)
- **ตารางสอนของฉัน vs ห้องที่ปรึกษา**: สลับแท็บเพื่อจัดการรายวิชาที่สอน หรือดูแลห้องที่ปรึกษา
- **เช็กชื่อเข้าแถว (07:30–08:30 น.) และติดตามผลการเรียน**: ติ๊กเช็กชื่อเข้าแถว ส่งแจ้งเตือนเข้ากลุ่ม LINE ห้องที่ปรึกษา ดูสรุปการเข้าเรียนรายคาบ มอบหมายครูเช็กชื่อแทนรายวัน และสลับดูแท็บ **ดูผลการเรียน (0 / ร / มส / มผ.)** แบบอ่านอย่างเดียว
- **ตรวจงานและให้คะแนน**: ตรวจสอบทั้งไฟล์ส่งงานเอกสาร/รูปภาพ และกดปุ่ม **"เปิดดูลิงก์งาน / คลิปวิดีโอ"** สำหรับงานที่ส่งเป็น URL พร้อมกรอกคะแนนและข้อเสนอแนะได้ทันที
- **ตั้งค่ากลุ่ม LINE ผู้ปกครองประจำชั้น**: เชิญบอทเข้ากลุ่ม LINE ประจำชั้นแล้วพิมพ์ `/ตั้งค่ากลุ่ม ม.1` (หรือแตะ Quick Reply) เพื่อรับลิงก์พอร์ทัลผู้ปกครองประจำชั้น

### 3. สำหรับนักเรียน (Student)
- ดูตารางเรียน เช็กชื่อเข้าเรียน ยื่นใบลาเรียนออนไลน์ และส่งการบ้านได้ 2 รูปแบบ:
  - **อัปโหลดไฟล์เอกสาร / รูปภาพ** (สูงสุด 15 MB, ไม่อนุญาตไฟล์วิดีโอโดยตรง)
  - **แนบลิงก์งาน / คลิปวิดีโอ** (วาง URL จาก YouTube, Google Drive ส่วนตัว หรือ Canva ที่เปิดสิทธิ์ให้ครูดูได้)

### 4. สำหรับผู้ปกครอง (Parent via LINE)
- กดลิงก์ที่ครูส่งในกลุ่ม LINE ประจำชั้น (**เปิดได้เฉพาะในแอป LINE และไม่ต้องล็อกอิน**)
- พิมพ์ชื่อจริงหรือนามสกุลบุตรหลานเพื่อบันทึกไว้ในเครื่อง (รองรับบุตรหลานหลายคน)
- ดูการเข้าเรียน ประวัติผลการเรียนทุกปีการศึกษา/ภาคเรียน GPA/GPAX และการแจ้งเตือนวิชาที่ติด `0 / ร / มส`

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

    subgraph Backend["Backend APIs"]
        API["Express API Server (artifacts/api-server)\n(Courses, Assignments, Submissions, Grades, School Drive)"]
        WH["Vercel Serverless (/api)\n(line-webhook, line-group-notify)"]
    end

    subgraph Data["Databases & Storage"]
        AUTH["Firebase Authentication\n(Google OAuth + Email/Password)"]
        FS["Cloud Firestore\n(Multi-School Data & Security Rules)"]
        PG["PostgreSQL + Drizzle ORM\n(Schools, Courses, Assignments, Submissions, Grades)"]
        ST["Firebase Cloud Storage\n(Classroom Attachments)"]
    end

    subgraph External["External Integrations"]
        GAS["Google Apps Script Web App\n(APPS_SCRIPT_DRIVE_URL)"]
        GD["School Google Drive\n([YYYY-S] Folders, Student Files, Backups)"]
        LINE["LINE Messaging API\n(Reply / Push / Flex Message)"]
        LM["LangMind AI & Per-School AI Agents\n(4 ฝ่ายบริหารงาน)"]
    end

    A1 & A2 & A3 --> UI
    A4 --> LIFF
    A4 <--> LINE

    UI --> AUTH
    UI --> FS
    UI --> ST
    UI --> API
    UI --> WH
    UI --> LM
    LIFF --> FS

    API --> PG
    API --> GAS
    GAS --> GD

    LINE <--> WH
    WH --> FS
    WH --> LM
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
│   │   ├── index.html                        # HTML หลัก, ฟอนต์ IBM Plex Sans Thai + Sarabun และ LINE LIFF SDK
│   │   ├── package.json                      # Dependencies ฝั่ง Frontend
│   │   ├── vite.config.ts                    # การตั้งค่า Vite Build & Alias (@/)
│   │   ├── public/                           # ไฟล์ Static (favicon, parent-portal, robots.txt)
│   │   └── src/
│   │       ├── main.tsx                      # Entry point ของ React
│   │       ├── App.tsx                       # โครงสร้าง Route ทั้งหมด (Wouter + ProtectedRoute)
│   │       ├── index.css                     # Design System Tokens (Light/Dark Mode, Typography, Elevation)
│   │       ├── types.ts                      # TypeScript Domain Types ทั้งระบบ
│   │       ├── contexts/AuthContext.tsx      # จัดการ Auth, Multi-School Registration & Staff Duplicate Check
│   │       ├── pages/                        # หน้าจอหลักแยกตามบทบาทผู้ใช้
│   │       │   ├── home.tsx / login.tsx / register.tsx / admin-register.tsx / admin-verify-email.tsx
│   │       │   ├── admin-dashboard.tsx       # แผงควบคุมแอดมิน (รหัสเชิญ, สิทธิ์, ผู้ใช้, ตาราง, ห้องเรียน, Excel, AI, Drive, เกรด & เลื่อนชั้น)
│   │       │   ├── teacher-home.tsx          # แดชบอร์ดครู แยกแท็บตารางสอน/ห้องที่ปรึกษา และแจ้งเตือนเด็กติด 0/ร/มส
│   │       │   ├── teacher-class.tsx         # หน้าจัดการรายวิชาและห้องที่ปรึกษา
│   │       │   ├── teacher-gradebook.tsx     # สมุดคะแนน ตรวจไฟล์/ลิงก์งานนักเรียน และนำเข้า/ส่งออก Excel
│   │       │   ├── teacher-ai-assistant.tsx  # ผู้ช่วยสอน AI ประจำฝ่ายบริหารงาน (4 ฝ่าย + ฝ่ายที่โรงเรียนเพิ่มเอง)
│   │       │   ├── teacher-leave-requests.tsx# หน้าอนุมัติและพิมพ์หนังสือใบลาของนักเรียน
│   │       │   ├── student-home.tsx / student-class.tsx
│   │       │   ├── parent-portal.tsx / parent-liff.tsx / parent-view.tsx
│   │       │   └── not-found.tsx
│   │       ├── components/                   # คอมโพเนนต์ฟีเจอร์และ Modal
│   │       │   ├── dev-dashboard.tsx               # แผงควบคุม Developer (ออกโค้ด ADM-, ดู/จัดการ Admin ประจำแต่ละโรงเรียน, Admin Whitelist)
│   │       │   ├── school-drive-settings-card.tsx  # ตั้งค่าลิงก์โฟลเดอร์ Google Drive โรงเรียน (Google Apps Script)
│   │       │   ├── classroom-attachments.tsx       # แนบไฟล์ (บล็อกวิดีโอตรง, สูงสุด 15 MB) และลิงก์ URL
│   │       │   ├── student-assignments-panel.tsx   # หน้าส่งงานนักเรียน 2 แท็บ (ไฟล์เอกสาร/รูปภาพ และ ลิงก์งาน/คลิปวิดีโอ)
│   │       │   ├── assignments-panel.tsx           # สั่งการบ้าน แนบไฟล์/ลิงก์ และแจ้งเตือนกลุ่ม LINE
│   │       │   ├── advisor-homeroom-panel.tsx      # เช็กชื่อเข้าแถว (07:30–08:30 น.), แจ้งเตือน LINE, มอบหมายครูแทน
│   │       │   ├── advisor-grades-overview-tab.tsx # ดูผลการเรียนห้องที่ปรึกษาแบบอ่านอย่างเดียว (ระบุวิชา/ชั้นที่ติด 0/ร/มส)
│   │       │   ├── admin-grades-promotion-tab.tsx  # ล็อกเกรด, เลื่อนชั้น และจัดการนักเรียนตกค้างไม่จบช่วงชั้น
│   │       │   ├── admin-substitute-alerts-card.tsx# แจ้งเตือน & สถิติครูเช็กชื่อแทน พร้อมสำรอง Drive ก่อนรีเซ็ต
│   │       │   ├── course-gradebook-tab.tsx        # สมุดเกรดรายวิชา 8 ระดับ (4–0, ร, มส)
│   │       │   ├── student-transcript-modal.tsx    # ใบแสดงผลการเรียน (Transcript), GPA และ GPAX
│   │       │   └── ... (nav, schedule, leave-request, AI agents, ui primitives)
│   │       └── lib/                          # Business Logic, Firebase & Utilities
│   │           ├── firebase.ts / firestore.ts / drive-backup.ts / file-upload.ts
│   │           ├── line-notify.ts / line-flex.ts / liff.ts / ai-assistant.ts
│   │           └── excel-helper.ts / thai-geo.ts / covers.ts / utils.ts
│   │
│   ├── api-server/                           # Express API Server (Backend หลักสำหรับ Drive, งานส่ง, เกรด)
│   │   └── src/
│   │       ├── app.ts / index.ts
│   │       ├── lib/
│   │       │   └── googleDrive.ts            # เชื่อมต่อ Google Apps Script, [YYYY-S] Prefix, จัดรูปชื่อไฟล์ส่งงาน & ฟื้นฟูโฟลเดอร์
│   │       └── routes/
│   │           ├── health.ts                 # Health Check
│   │           ├── school-drive.ts           # ตั้งค่า/ทดสอบลิงก์โฟลเดอร์ Drive, ล้างโฟลเดอร์เก่าเมื่อรีเซ็ต และสำรอง .csv
│   │           ├── courses.ts                # สร้าง/ลบรายวิชา พร้อมสร้าง/ย้ายลงถังขยะโฟลเดอร์ [YYYY-S] อัตโนมัติ
│   │           ├── assignments.ts            # สร้างงาน, ส่งงาน (บล็อกวิดีโอ/15MB/ลิงก์ URL), ตั้งชื่อไฟล์ [YYYY-S] และสร้างโฟลเดอร์ใหม่อัตโนมัติ
│   │           ├── grades.ts                 # คำนวณเกรด 8 ระดับ, GPA/GPAX, ล็อกเกรด และเลื่อนชั้น
│   │           └── line-webhook.ts           # LINE Webhook & Group Binding
│   │
│   └── mockup-sandbox/                       # Sandbox สำหรับทดสอบ UI Component แยกส่วน
│
├── lib/                                      # Shared Workspace Packages
│   ├── api-spec/                             # OpenAPI Specification & Orval Config
│   ├── api-client-react/                     # Generated React Query API Client
│   ├── api-zod/                              # Generated Zod Validation Schemas
│   └── db/                                   # Drizzle ORM Schema & PostgreSQL Client
│       └── src/schema/                       # schools, courses, assignments, submissions, grades, line-groups
│
└── scripts/                                  # สคริปต์เสริมสำหรับ Workspace
```

---

## โครงสร้างฐานข้อมูลและพื้นที่จัดเก็บ (Database & Storage)

| แหล่งจัดเก็บ | คอลเลกชัน / ตาราง | หน้าที่หลัก | การแยกขอบเขต (Isolation) |
| :--- | :--- | :--- | :--- |
| **Cloud Firestore** | `schools/{schoolId}` | ข้อมูลสถานศึกษา (ชื่อโรงเรียน, สังกัด, ตำบล, อำเภอ, จังหวัด) | คีย์หลัก `sch_<hash>` จาก 4 ฟิลด์พื้นที่ |
| **Cloud Firestore** | `users/{uid}` | โปรไฟล์ผู้ใช้ (`admin`, `teacher`, `student`, `parent`) และกลุ่ม LINE ห้องที่ปรึกษา | ผูก `schoolId` + ตรวจห้ามชื่อบุคลากรซ้ำ |
| **Cloud Firestore** | `classes` / `sessions` / `attendance` | ห้องเรียนรายวิชา, เซสชันเช็กชื่อ และบันทึกการเข้าเรียน (มา/สาย/ลา/ขาด) | ผูก `schoolId`, `classId`, `studentId` |
| **Cloud Firestore** | `assignments` / `submissions` | การบ้าน, ไฟล์เอกสาร/รูปภาพ หรือ ลิงก์งาน/คลิปวิดีโอ, คะแนนและ Feedback | ผูก `classId` และ `assignmentId` |
| **Cloud Firestore** | `schedules` / `teacher_schedules` | ตารางเรียนรายห้องและตารางสอนจริงรายครู | ผูก `schoolId` / `teacherId` |
| **Cloud Firestore** | `student_grades` / `school_grade_locks` | ผลการเรียน 8 ระดับ (4–0, ร, มส) แยกปีการศึกษา/ภาคเรียน และสถานะล็อกเกรด | ผูก `schoolId`, `studentId`, `courseId` |
| **Cloud Firestore** | `line_groups` / `homeroom_substitutes` / `substitute_checkin_logs` | ผูกกลุ่ม LINE ผู้ปกครองประจำชั้น และบันทึกครูเช็กชื่อเข้าแถวแทนรายวัน | ผูก `schoolId` |
| **Cloud Firestore** | `announcements` / `leave_requests` / `system_settings` | ประกาศ, หนังสือใบลาเรียน, การตั้งค่า AI 4 ฝ่าย และ LangMind | ผูก `schoolId` |
| **PostgreSQL (Drizzle)** | `schools`, `courses`, `assignments`, `submissions`, `grades`, `line_groups` | เก็บ `driveFolderUrl` / `driveRootFolderId`, `driveFolderId`, `submissionType` (`file`/`link`), `fileUrl`, `externalLink` และข้อมูลเกรด/เลื่อนชั้น | บังคับตรวจสอบ `schoolId` ทุก Endpoint |
| **School Google Drive** | `[YYYY-S] <รหัสวิชา> <ชื่อวิชา>/<ชื่องาน>/` | โฟลเดอร์รายวิชาและไฟล์ส่งงานนักเรียนชื่อ `[YYYY-S]_[รหัส]_[ชื่อ]-[นามสกุล]_[ไฟล์]` (ไม่เก็บวิดีโอตรง, สูงสุด 15 MB) | แยกตามโฟลเดอร์หลักของแต่ละโรงเรียน |
| **School Google Drive** | `Backups/<หมวดหมู่>/` | ไฟล์สำรองอัตโนมัติ `.csv` ก่อนรีเซ็ตสถิติ ตารางเรียน หรือโทเค็น | แยกโฟลเดอร์ย่อยตามประเภทอัตโนมัติ |

---

## เครื่องมือและเทคโนโลยีที่ใช้ (Tech Stack & Tools)

| หมวดหมู่ | เครื่องมือ / ไลบรารี | เวอร์ชัน / บทบาท |
| :--- | :--- | :--- |
| **Frontend Core** | React, TypeScript, Vite | React `19.1`, TypeScript `5.9`, Vite `7.3` |
| **Routing & State** | Wouter, TanStack React Query, React Context | `wouter 3.3`, `@tanstack/react-query 5.90` |
| **Styling & UI** | Tailwind CSS v4, Radix UI, Font Awesome, Lucide | `tailwindcss 4.1`, `@radix-ui/*`, `IBM Plex Sans Thai` + `Inter` + `Sarabun` |
| **Forms & Validation** | React Hook Form, Zod | `react-hook-form 7.55`, `zod 3.25` |
| **Charts & QR & Docs** | Recharts, `qrcode.react`, Excel Helper | กราฟสถิติ, QR เช็กชื่อ, นำเข้า/ส่งออก `.xlsx`/`.csv`, พิมพ์ใบลา PDF |
| **Backend & Database** | Express, Drizzle ORM, PostgreSQL, Firebase (Auth, Firestore, Storage), Vercel Functions | API Server (`artifacts/api-server`), Serverless Routes (`/api/*`), `firebase 12.16` |
| **Google Drive Integration** | Google Apps Script Web App (`APPS_SCRIPT_DRIVE_URL`) | เชื่อมต่อด้วยลิงก์โฟลเดอร์ (Editor) — ไม่ใช้ Service Account JSON |
| **LINE & AI Integration** | LINE Messaging API, LINE LIFF SDK, LangMind Webhook | บอทแจ้งเตือนกลุ่มรายวิชา, Flex Message, สมุดพกผู้ปกครอง และ AI 4 ฝ่าย |
| **Monorepo & Tooling** | pnpm Workspace, tsx, Prettier, Vercel | `pnpm 9.15`, Project References (`tsc -b`), Auto Deploy ผ่าน GitHub |

---

## การติดตั้งและเริ่มต้นใช้งาน (Getting Started)

### 1. ติดตั้ง Dependencies
```bash
pnpm install
```

### 2. ตั้งค่า Environment Variables
คัดลอกไฟล์ตัวอย่างจาก `artifacts/educonnect360/.env.example` เป็น `.env` (และตั้งค่าบน Vercel / Server สำหรับ Production):
- **Frontend (`VITE_*`)**: `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_STORAGE_BUCKET`, `VITE_FIREBASE_MESSAGING_SENDER_ID`, `VITE_FIREBASE_APP_ID`, `VITE_LINE_LIFF_ID`
- **Backend & Serverless (`api/*`, `artifacts/api-server`)**:
  - `DATABASE_URL` — PostgreSQL connection string (Drizzle ORM)
  - `APPS_SCRIPT_DRIVE_URL` — Web App URL ของ Google Apps Script สำหรับจัดการ Google Drive
  - `APPS_SCRIPT_DRIVE_SECRET` — Secret token สำหรับยืนยันคำขอไปยัง Google Apps Script
  - `LINE_CHANNEL_ACCESS_TOKEN`, `LINE_CHANNEL_SECRET`, `WEB_BASE_URL` — สำหรับ LINE OA Bot และลิงก์พอร์ทัล

### 3. คำสั่งสำหรับพัฒนาและตรวจสอบโค้ด
```bash
# อัปเดต Schema ฐานข้อมูล PostgreSQL (Drizzle)
pnpm --filter @workspace/db push

# รันเซิร์ฟเวอร์พัฒนา (Frontend)
pnpm run dev

# ตรวจสอบ TypeScript ทั้ง Monorepo
pnpm run typecheck

# Build โปรดักชัน
pnpm run build
```

### 4. การอัปเดต Security Rules บน Firebase
นำไฟล์ `firestore.rules` และ `storage.rules` ไปวางหรือ Deploy ผ่าน Firebase Console / CLI เพื่อให้สิทธิ์การอ่าน-เขียนฐานข้อมูลและการอัปโหลดไฟล์ทำงานครบถ้วน
