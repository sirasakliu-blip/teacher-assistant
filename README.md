# EduConnect360 — ระบบผู้ช่วยครูและบริหารจัดการสถานศึกษา (Teacher Assistant LMS)

แพลตฟอร์มบริหารจัดการห้องเรียนและสื่อสารกับผู้ปกครองสำหรับสถานศึกษาไทย รองรับการใช้งานแบบ **แยกข้อมูลอิสระรายโรงเรียน (Multi-School Isolation)** ครบทั้ง 4 บทบาท (**ผู้ดูแลระบบสถานศึกษา, ครูผู้สอน/ครูที่ปรึกษา, นักเรียน, ผู้ปกครองผ่าน LINE LIFF**)

---

## จุดเด่นและฟีเจอร์หลัก (Core Features)

- **ระบบแยกสถานศึกษาอิสระ (Multi-School Isolation) และโครงสร้างระดับชั้นตามสังกัด**: แยกฐานข้อมูลโรงเรียนตามสังกัด (**สพม. / สพฐ., สพป., สอศ., สช., กทม.**) พร้อมปุ่ม `+ เพิ่มห้อง / กำหนดจำนวนห้อง` พิมพ์จำนวนห้องเพื่อสร้างห้องเรียนอัตโนมัติ (เช่น `ม.1/1–ม.1/10`) และแบ่งหน้าตารางรายชื่อผู้ใช้งาน (Pagination) รองรับนักเรียน 300+ คนโดยไม่ค้าง
- **โหมดครูที่ปรึกษา (เช็กชื่อเข้าแถว 07:30–08:30 น.) และครูเช็กชื่อแทนรายวัน**: แยกแท็บ **ตารางสอนของฉัน** และ **ตารางเรียนห้องที่ปรึกษา** ชัดเจน ในห้องที่ปรึกษาครูติ๊กเช็กชื่อเข้าแถวเองได้โดยไม่ต้องใช้ QR Code (เปิดทุกวันเวลา `07:30 – 08:30 น.`), กด **ส่งแจ้งเตือนเข้าไลน์กลุ่ม** เพื่อส่งสรุปการเข้าแถวเข้ากลุ่ม LINE ห้องที่ปรึกษาได้ทันที, ดูสรุปการเข้าเรียนรายคาบจากที่ครูประจำวิชาเช็กจริงตั้งแต่คาบแรกจนคาบสุดท้าย, ดูผลการเรียนทุกวิชาแบบอ่านอย่างเดียว (เห็นเกรดและรายวิชาที่ติด `0 / ร / มส / มผ.` โดยไม่มีแท็บการบ้านในห้องที่ปรึกษา), และมอบหมายครูท่านอื่นเช็กชื่อแทนรายวัน พร้อมแจ้งเตือนและเก็บสถิติให้แอดมินรีเซ็ตได้
- **ระบบตัดเกรด 8 ระดับ (4–0, ร, มส) และเลื่อนชั้นตามเกณฑ์การศึกษาไทย**: คำนวณคะแนนเก็บ/กลางภาค/ปลายภาค, GPA/GPAX และใบแสดงผลการเรียน (Transcript) พร้อมระบบล็อกเกรดโดยแอดมิน — ชั้นปกติเลื่อนชั้นตามระบบไม่มีซ้ำชั้นโดยแสดงวิชาที่ติดค้าง ส่วนชั้นจบช่วงชั้น (`ป.6, ม.3, ม.6, ปวช.3, ปวส.2`) หากติด `0 / ร / มส` จะถูกย้ายไปกลุ่ม **นักเรียนตกค้าง / ไม่จบหลักสูตรตามเกณฑ์** แยกออกจากนักเรียนรุ่นถัดไปเพื่อไม่ให้ปนในห้องที่ปรึกษาใหม่ จนกว่าจะแก้ไขครบและกด **อนุมัติจบหลักสูตร** แสดงแจ้งเตือนทั้งฝั่งแอดมิน ครูที่ปรึกษา และผู้ปกครอง
- **ระบบผู้ปกครองผ่านกลุ่ม LINE (Senior-Friendly · ไม่ต้องล็อกอิน · เปิดได้เฉพาะในแอป LINE)**: ครูผูกกลุ่ม LINE ประจำชั้นด้วยคำสั่ง `/ตั้งค่ากลุ่ม` หรือปุ่ม Quick Reply เพื่อสร้างลิงก์เฉพาะชั้นเรียน (`?groupId=...`) ผู้ปกครองและผู้สูงอายุใช้งานได้ทันทีด้วยตัวอักษรขนาดใหญ่ (18–22px+) ไม่ต้องจำรหัสผ่าน ดูการเข้าเรียนและผลการเรียนย้อนหลังทุกปีการศึกษา/ภาคเรียน พร้อมแจ้งเตือน `0 / ร / มส`
- **สำรองข้อมูลอัตโนมัติลง Google Drive (`.csv` / `.txt`) ก่อนรีเซ็ตทุกครั้ง**: ทุกครั้งที่แอดมินกดรีเซ็ตสถิติ ล้างตารางเรียน/ตารางสอน หรือรีเซ็ตโทเค็น ระบบจะแปลงข้อมูลเป็นไฟล์ `.csv` ขนาดเล็ก (UTF-8 เปิดใน Excel/Google Sheets ได้ทันที ประหยัดพื้นที่ Google Drive 15 GB) เก็บไว้ในโฟลเดอร์ `Backups` อัตโนมัติป้องกันการกดพลาด (หากยังไม่เชื่อม Drive จะดาวน์โหลดไฟล์สำรองลงเครื่องให้อัตโนมัติ)
- **สั่งการบ้าน ตรวจงาน และให้คะแนนสไตล์ Google Classroom**: อัปโหลดไฟล์จริง (PDF, Word, Excel, PowerPoint, รูปภาพ, ZIP สูงสุด 15 MB) พร้อมแนบลิงก์ Google Drive / YouTube ครูพิมพ์คะแนนและ **Feedback / ความเห็นถึงนักเรียน** ได้ทันทีแม้เด็กไม่ได้ส่งไฟล์ผ่านเว็บ (กรณีไม่มีโทรศัพท์หรือส่งงานกับครูโดยตรง) พร้อมระบบป้องกันการกรอกเกินคะแนนเต็ม รวมถึงนำเข้า/ส่งออกคะแนนผ่าน Excel
- **บอทกลุ่ม LINE แยกรายวิชา (Per-Class LINE Group Bot)** และ **ผู้ช่วยสอน AI ประจำ 4 ฝ่ายบริหารงาน** (ฝ่ายบริหารงานวิชาการ, งบประมาณ, บุคคล, ทั่วไป)
- **ระบบใบลาเรียนมาตรฐานราชการ (TH Sarabun PSK)**

---

## คู่มือการใช้งานระบบเบื้องต้น (User Guide)

### 1. สำหรับผู้ดูแลระบบสถานศึกษา (Admin)
- **ตั้งค่าระดับชั้นและจำนวนห้อง**: เข้าแท็บ **จัดการห้องเรียน & ครูที่ปรึกษา** หรือ **จัดการตารางเรียน** กดปุ่ม `+ เพิ่มห้อง / กำหนดจำนวนห้อง` แล้วพิมพ์จำนวนห้อง (เช่น `8`) ระบบจะสร้าง `ม.1/1` ถึง `ม.1/8` ให้อัตโนมัติ
- **จัดการเกรดและเลื่อนชั้น**: เข้าแท็บ **จัดการเกรด & เลื่อนชั้น** เพื่อล็อก/ปลดล็อกการส่งเกรด, ตรวจสอบรายชื่อนักเรียนที่ติด `0 / ร / มส`, ดำเนินการเลื่อนชั้น/จบช่วงชั้น และจัดการกลุ่ม **นักเรียนตกค้าง / ไม่จบหลักสูตรตามเกณฑ์** แยกต่างหากไม่ปนกับรุ่นถัดไป (พร้อมปุ่มอนุมัติจบหลักสูตรเมื่อแก้ครบแล้ว)
- **ติดตามและรีเซ็ตสถิติครูเช็กชื่อแทน**: ดูแจ้งเตือนด้านบนหน้าแผงควบคุมว่าครูท่านใดเช็กชื่อเข้าแถวแทนครูที่ปรึกษาท่านใด เมื่อกด **รีเซ็ตสถิติ** ระบบจะสำรองประวัติทั้งหมดเป็นไฟล์ `.csv` ลง Google Drive (`Backups/`) ให้ก่อนเสมอ
- **เชื่อมต่อพื้นที่เก็บข้อมูล Google Drive**: เข้าแท็บ **พื้นที่เก็บข้อมูล (Drive)** สร้างโฟลเดอร์ใน Google Drive ของโรงเรียน -> แชร์สิทธิ์ **ทุกคนที่มีลิงก์ (Anyone with the link) → ผู้แก้ไข (Editor)** -> นำลิงก์มาวาง แล้วกดทดสอบและบันทึก (เชื่อมต่อผ่าน Google Apps Script โดยไม่ต้องใช้ Service Account JSON)

### 2. สำหรับครูผู้สอนและครูที่ปรึกษา (Teacher)
- **ตารางสอนของฉัน vs ห้องที่ปรึกษา**: สลับแท็บด้านบนเพื่อดูเฉพาะห้องรายวิชาที่สอน หรือดูตารางเรียนและห้องที่ปรึกษาที่รับผิดชอบ
- **เช็กชื่อเข้าแถว (07:30–08:30 น.) และดูผลเรียนห้องที่ปรึกษา**: กดเข้าห้องที่ปรึกษาเพื่อติ๊กสถานะเข้าแถวเอง (ไม่มี QR Code), กด **ตั้งค่ากลุ่ม LINE ห้องที่ปรึกษา** แล้วกด **ส่งแจ้งเตือนเข้าไลน์กลุ่ม** เพื่อรายงานยอดมาเข้าแถว/สาย/ลา/ขาด, ดูตารางการเข้าเรียนรายคาบจากที่ครูประจำวิชาเช็กชื่อจริงในวันนั้น, มอบหมายครูท่านอื่นเช็กชื่อแทนเฉพาะวันนั้นได้ และสลับไปแท็บ **ดูผลการเรียน (0 / ร / มส / มผ.)** เพื่อติดตามรายวิชาที่นักเรียนติดค้างแบบอ่านอย่างเดียว
- **ตั้งค่ากลุ่ม LINE ผู้ปกครองประจำชั้น**: เชิญบอทเข้ากลุ่ม LINE ประจำชั้น หรือพิมพ์ `/ตั้งค่ากลุ่ม ม.1` (หรือแตะปุ่ม Quick Reply) บอทจะส่งลิงก์พอร์ทัลผู้ปกครองเฉพาะชั้นเรียนนั้นให้ทันที

### 3. สำหรับผู้ปกครอง (Parent via LINE)
- กดลิงก์ที่ครูส่งในกลุ่ม LINE ประจำชั้นเรียน (**เปิดได้เฉพาะในแอป LINE เท่านั้น** และ **ไม่ต้องล็อกอิน**)
- พิมพ์ชื่อจริงหรือนามสกุลบุตรหลานเพื่อเลือกบันทึกไว้ในเครื่อง (หากมีบุตรหลานหลายคนอยู่คนละชั้น สามารถกดลิงก์จากกลุ่ม LINE ของแต่ละชั้นเพื่อเพิ่มรายชื่อและสลับดูด้านบนได้ทันที)
- ดูสถานะการเข้าเรียน, ประวัติผลการเรียนทุกปีการศึกษาและทุกภาคเรียน (`ภาคเรียนที่ 1` และ `ภาคเรียนที่ 2`), GPA/GPAX และการแจ้งเตือนรายวิชาที่ติด `0 / ร / มส` ได้ตลอดเวลา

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
│   │       │   ├── admin-dashboard.tsx       # แผงควบคุมแอดมิน 9 แท็บ (รหัสเชิญ, สิทธิ์, ผู้ใช้, ตาราง, ห้องเรียนแยกครู, Excel, AI, Drive, เกรด & เลื่อนชั้น)
│   │       │   ├── teacher-home.tsx          # แดชบอร์ดครู แยกแท็บตารางสอน/ห้องที่ปรึกษา และแจ้งเตือนเด็กติด 0/ร/มส
│   │       │   ├── teacher-class.tsx         # หน้าจัดการรายวิชาและห้องที่ปรึกษา (QR/Kiosk สำหรับวิชาสอน, โฮมรูม & ดูผลเรียนสำหรับที่ปรึกษา)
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
│   │       │   ├── admin-schedule-manager.tsx    # จัดการตารางเรียนตามสังกัด (พร้อมปุ่มกำหนดจำนวนห้อง) และตารางสอนครูรายบุคคล
│   │       │   ├── school-ai-agents-manager.tsx  # จัดการ/แก้ไข/เพิ่มฝ่ายงาน AI แยกตามโรงเรียน
│   │       │   ├── risk-table.tsx            # ตารางวิเคราะห์นักเรียนกลุ่มเสี่ยง
│   │       │   ├── leave-request-modal.tsx   # แบบฟอร์มยื่นใบลาเรียน
│   │       │   ├── leave-document-modal.tsx  # พรีวิวและพิมพ์หนังสือใบลามาตรฐาน TH Sarabun PSK
│   │       │   ├── teacher-profile-modal.tsx # แก้ไขข้อมูลติดต่อครู ห้องที่ปรึกษา และกลุ่ม LINE ห้องที่ปรึกษา
│   │       │   ├── advisor-homeroom-panel.tsx    # เช็กชื่อเข้าแถว (07:30–08:30 น. ไม่มี QR), ส่งแจ้งเตือนไลน์กลุ่ม, สรุปรายคาบ และมอบหมายครูแทนรายวัน
│   │       │   ├── advisor-grades-overview-tab.tsx # ดูผลการเรียนห้องที่ปรึกษาแบบอ่านอย่างเดียว (ติดตาม 0 / ร / มส / มผ.)
│   │       │   ├── admin-substitute-alerts-card.tsx # แจ้งเตือน & สถิติครูเช็กชื่อแทน พร้อมปุ่มรีเซ็ตและสำรอง Drive
│   │       │   ├── admin-grades-promotion-tab.tsx # จัดการล็อกเกรดและเลื่อนชั้น/ค้างจบ (ป.6, ม.3, ม.6, ปวช.3, ปวส.2)
│   │       │   ├── course-gradebook-tab.tsx  # สมุดเกรดรายวิชา 8 ระดับ (4–0, ร, มส) และดึงคะแนนงานส่งอัตโนมัติ
│   │       │   ├── student-transcript-modal.tsx # ใบแสดงผลการเรียน (Transcript), GPA และ GPAX
│   │       │   ├── school-drive-settings-card.tsx # ตั้งค่าการเชื่อมต่อ Google Drive ผ่านลิงก์โฟลเดอร์ (Google Apps Script)
│   │       │   ├── create-student-dialog.tsx # เพิ่มบัญชีนักเรียนรายคน
│   │       │   ├── change-password-modal.tsx # เปลี่ยนรหัสผ่านนักเรียน/ผู้ใช้
│   │       │   └── ui/                       # Base UI Primitives (Radix UI + shadcn/ui)
│   │       │
│   │       ├── lib/                          # Business Logic, Firebase & Utilities
│   │       │   ├── firebase.ts               # เริ่มต้นเชื่อมต่อ Firebase App, Auth, Firestore, Storage
│   │       │   ├── firestore.ts              # ฟังก์ชันจัดการข้อมูล Firestore ทั้งหมด & Multi-School Isolation
│   │       │   ├── drive-backup.ts           # สำรองข้อมูลอัตโนมัติเป็น .csv/.txt ลง Google Drive (แยกโฟลเดอร์ย่อย)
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
│   │       └── routes/ (health.ts, line-webhook.ts, grades.ts, school-drive.ts)
│   │
│   └── mockup-sandbox/                       # Sandbox สำหรับทดสอบ UI Component แยกส่วน
│
├── lib/                                      # Shared Workspace Packages
│   ├── api-spec/                             # OpenAPI Specification & Orval Config
│   ├── api-client-react/                     # Generated React Query API Client
│   ├── api-zod/                              # Generated Zod Validation Schemas
│   └── db/                                   # Drizzle ORM Schema & Config (schools, courses, grades, line-groups)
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
| `student_grades` / `school_grade_locks` | ผลการเรียน 8 ระดับ (4–0, ร, มส) แยกปีการศึกษา/ภาคเรียน และสถานะล็อกเกรด | ผูก `schoolId`, `studentId`, `courseId` |
| `line_groups` | การผูกกลุ่ม LINE ประจำชั้นเรียน (`groupId` → `grade`, `classroom`) สำหรับผู้ปกครอง | ผูก `groupId` และ `schoolId` |
| `homeroom_substitutes` / `substitute_checkin_logs` | การมอบหมายครูเช็กชื่อเข้าแถวแทนรายวัน และประวัติสถิติแจ้งเตือนแอดมิน | ผูก `schoolId`, `date`, `homeroomClassId` |
| Storage: `classroom/**` | ไฟล์ใบงานครู (`assignments/`) และไฟล์ส่งการบ้านนักเรียน (`submissions/`) | จำกัดขนาดไม่เกิน 15 MB/ไฟล์ |
| Google Drive: `Backups/<หมวดหมู่>/` | ไฟล์สำรองอัตโนมัติ `.csv` (`สถิติเช็กชื่อแทน`, `ตารางสอนและตารางเรียน`, `โทเค็นผู้ปกครอง`) | แยกโฟลเดอร์ย่อยตามประเภทอัตโนมัติ |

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
- **Serverless API (`api/*` & `api-server`)**: `LINE_CHANNEL_ACCESS_TOKEN` (Token กลางกรณีใช้บอทโรงเรียน), `LINE_CHANNEL_SECRET`, `WEB_BASE_URL`, `DATABASE_URL`, `APPS_SCRIPT_DRIVE_URL`, `APPS_SCRIPT_DRIVE_SECRET`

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