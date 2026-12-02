import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import {
  GoogleAuthProvider,
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendEmailVerification,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  updatePassword,
  type User as FirebaseUser,
} from "firebase/auth";
import { collection, doc, getDoc, getDocs, query, runTransaction, serverTimestamp, setDoc, where } from "firebase/firestore";
import { auth, db, isFirebaseConfigured } from "@/lib/firebase";
import {
  buildSchoolId,
  checkAdminWhitelist,
  checkTeacherNameDuplicate,
  createUserProfile,
  ensureSchoolRecord,
  generateParentViewToken,
  getUserProfile,
  normalizeThaiName,
} from "@/lib/firestore";
import type { User, UserRole, SchoolLocationInfo } from "@/types";

interface AuthContextValue {
  firebaseUser: FirebaseUser | null;
  profile: User | null;
  loading: boolean;
  register: (
    email: string,
    password: string,
    displayName: string,
    role: UserRole,
    inviteCodeOrExtra?: string | { inviteCode?: string; studentId?: string },
  ) => Promise<void>;
  registerAdmin: (
    email: string,
    password: string,
    displayName: string,
    securityKey?: string,
    schoolInfo?: SchoolLocationInfo,
  ) => Promise<void>;
  registerAdminWithGoogle: (
    user: FirebaseUser,
    displayName: string,
    securityKey: string,
    schoolInfo?: SchoolLocationInfo,
    password?: string,
  ) => Promise<void>;
  resendVerificationEmail: () => Promise<void>;
  reloadUser: () => Promise<FirebaseUser | null>;
  login: (email: string, password: string) => Promise<void>;
  provisionPreImportedStudentAuth: (email: string, password: string, displayName: string) => Promise<void>;
  loginWithGoogle: () => Promise<void>;
  selectGoogleAccount: () => Promise<FirebaseUser>;
  registerTeacherWithEmail: (
    email: string,
    password: string,
    displayName: string,
    inviteCode: string,
    schoolInfo?: SchoolLocationInfo,
  ) => Promise<void>;
  registerTeacherWithGoogle: (
    user: FirebaseUser,
    displayName: string,
    inviteCode: string,
    schoolInfo?: SchoolLocationInfo,
    password?: string,
  ) => Promise<void>;
  logout: () => Promise<void>;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [profile, setProfile] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!isFirebaseConfigured || !auth) {
      setLoading(false);
      return;
    }
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      if (user) {
        const userProfile = await getUserProfile(user.uid, user.email || undefined);
        setProfile(userProfile);
      } else {
        setProfile(null);
      }
      setLoading(false);
    });
    return unsubscribe;
  }, []);

  async function register(
    email: string,
    password: string,
    displayName: string,
    role: UserRole,
    inviteCodeOrExtra?: string | { inviteCode?: string; studentId?: string },
  ) {
    if (!auth || !db) throw new Error("Firebase is not configured.");

    const inviteCode =
      typeof inviteCodeOrExtra === "string"
        ? inviteCodeOrExtra
        : inviteCodeOrExtra?.inviteCode;
    const studentId =
      typeof inviteCodeOrExtra === "object"
        ? inviteCodeOrExtra?.studentId
        : undefined;

    // 1. Flow for Student role (with Student ID)
    if (role === "student") {
      const cleanStudentId = studentId?.trim();
      if (!cleanStudentId) {
        throw new Error("กรุณากรอกรหัสนักเรียน");
      }

      const syntheticEmail = `${cleanStudentId}@student.school.local`;
      const syntheticPassword = `STD_PASS_${cleanStudentId}`;

      let credential;
      try {
        credential = await createUserWithEmailAndPassword(auth, syntheticEmail, syntheticPassword);
      } catch (authError: any) {
        if (authError?.code === "auth/email-already-in-use") {
          throw new Error("รหัสนักเรียนนี้ถูกลงทะเบียนไปแล้ว กรุณาเข้าสู่ระบบด้วยรหัสนักเรียนนี้");
        }
        throw authError;
      }

      await updateProfile(credential.user, { displayName });

      const parentViewToken = generateParentViewToken();

      // Create document in parent_view_tokens collection
      await setDoc(doc(db, "parent_view_tokens", parentViewToken), {
        token: parentViewToken,
        studentUid: credential.user.uid,
        studentId: cleanStudentId,
        studentName: displayName,
        isActive: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      const userProfile = await createUserProfile(
        credential.user.uid,
        syntheticEmail,
        displayName,
        "student",
        {
          studentId: cleanStudentId,
          parentViewToken,
        },
      );

      setFirebaseUser(credential.user);
      setProfile(userProfile);
      return;
    }

    // 2. Validation & Transaction for Teacher role
    if (role === "teacher") {
      if (!inviteCode || !inviteCode.trim()) {
        throw new Error("กรุณากรอกรหัสลงทะเบียนบุคลากร");
      }
      const cleanCode = inviteCode.trim().toUpperCase();

      // Pre-flight check in Firestore
      const inviteRef = doc(db, "teacher_invites", cleanCode);
      const inviteSnap = await getDoc(inviteRef);
      if (!inviteSnap.exists() || inviteSnap.data()?.isUsed === true) {
        throw new Error("ไม่พบรหัสลงทะเบียนบุคลากร หรือรหัสนี้ถูกใช้งานไปแล้ว");
      }

      const inviteData = inviteSnap.data() || {};
      const resolvedSchoolId =
        (inviteData.schoolId as string) ||
        buildSchoolId(
          inviteData.schoolName as string,
          inviteData.province as string,
          inviteData.district as string,
          inviteData.subDistrict as string,
        );

      if (resolvedSchoolId) {
        const dupCheck = await checkTeacherNameDuplicate(displayName, resolvedSchoolId);
        if (dupCheck.isDuplicate) {
          throw new Error(
            `ในโรงเรียนนี้มีบุคลากรชื่อ "${dupCheck.existingName}" ลงทะเบียนไว้แล้ว ไม่สามารถใช้ชื่อซ้ำกันได้`
          );
        }
      }

      // Create Firebase Auth Account
      const credential = await createUserWithEmailAndPassword(auth, email, password);
      await updateProfile(credential.user, { displayName });
      const normalizedName = normalizeThaiName(displayName);

      // Run Transaction to atomically create user profile and consume invite code
      const database = db!;
      try {
        await runTransaction(database, async (transaction) => {
          const freshInviteSnap = await transaction.get(inviteRef);
          if (!freshInviteSnap.exists() || freshInviteSnap.data()?.isUsed === true) {
            throw new Error("ไม่พบรหัสลงทะเบียนบุคลากร หรือรหัสนี้ถูกใช้งานไปแล้ว");
          }

          const userRef = doc(database, "users", credential.user.uid);
          transaction.set(userRef, {
            uid: credential.user.uid,
            email,
            displayName,
            fullName: displayName,
            searchName: normalizedName.searchName,
            normalizedFullName: normalizedName.normalizedFullName,
            role: "teacher",
            inviteCodeUsed: cleanCode,
            schoolId: resolvedSchoolId || "",
            schoolName: inviteData.schoolName || "",
            affiliation: inviteData.affiliation || "",
            secArea: inviteData.secArea || "",
            province: inviteData.province || "",
            district: inviteData.district || "",
            subDistrict: inviteData.subDistrict || "",
            postalCode: inviteData.postalCode || "",
            linkedStudentIds: [],
            photoURL: null,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });

          transaction.update(inviteRef, {
            isUsed: true,
            usedByUid: credential.user.uid,
            usedByName: displayName,
            usedAt: serverTimestamp(),
          });
        });

        const userProfile = await getUserProfile(credential.user.uid);
        setFirebaseUser(credential.user);
        setProfile(userProfile);
      } catch (txError) {
        // Rollback Firebase Auth user if transaction fails
        try {
          await credential.user.delete();
        } catch (delError) {
          console.error("Failed to rollback auth account:", delError);
        }
        throw txError;
      }
      return;
    }

    // 3. Default flow for Parent role
    const credential = await createUserWithEmailAndPassword(auth, email, password);
    await updateProfile(credential.user, { displayName });
    const userProfile = await createUserProfile(
      credential.user.uid,
      email,
      displayName,
      role,
    );
    setFirebaseUser(credential.user);
    setProfile(userProfile);
  }

  async function registerAdmin(
    email: string,
    password: string,
    displayName: string,
    securityKey?: string,
    schoolInfo?: SchoolLocationInfo,
  ) {
    if (!auth || !db) throw new Error("Firebase is not configured.");
    const cleanEmail = email.trim().toLowerCase();
    const cleanKey = (securityKey || "").trim().toUpperCase();

    // Check prefix isolation: Teachers cannot register here with TCH-
    if (cleanKey.startsWith("TCH-")) {
      throw new Error("รหัสนี้เป็นรหัสลงทะเบียนสำหรับครู ไม่สามารถใช้ลงทะเบียนผู้ดูแลระบบได้ กรุณาติดต่อผู้ดูแลระบบ");
    }

    let authorized = false;
    let inviteRefToConsume: ReturnType<typeof doc> | null = null;

    const isWhitelisted = await checkAdminWhitelist(cleanEmail);
    if (isWhitelisted) authorized = true;

    if (!authorized && cleanKey) {
      const inviteRef = doc(db, "admin_invites", cleanKey);
      const inviteSnap = await getDoc(inviteRef);
      if (inviteSnap.exists() && inviteSnap.data()?.isUsed !== true) {
        authorized = true;
        inviteRefToConsume = inviteRef;
      }
    }

    if (!authorized) {
      throw new Error("รหัสสมัครผู้ดูแลระบบ (ADM-...) ไม่ถูกต้องหรือถูกใช้งานแล้ว กรุณาขอรหัสจากผู้พัฒนา (Dev)");
    }

    if (!schoolInfo?.schoolName?.trim() || !schoolInfo?.province?.trim() || !schoolInfo?.district?.trim() || !schoolInfo?.subDistrict?.trim()) {
      throw new Error("กรุณากรอกชื่อโรงเรียน จังหวัด อำเภอ/เขต และตำบล/แขวง ให้ครบถ้วนเพื่อแยกสถานศึกษา");
    }

    const schoolId = await ensureSchoolRecord(schoolInfo);

    // Strictly enforce 1 Admin per school
    const existingAdminSnap = await getDocs(
      query(
        collection(db, "users"),
        where("schoolId", "==", schoolId),
        where("role", "==", "admin"),
      ),
    );
    if (!existingAdminSnap.empty) {
      throw new Error(
        `สถานศึกษา "${schoolInfo.schoolName.trim()}" มีบัญชีผู้ดูแลระบบ (Admin) ครบ 1 บัญชีแล้ว (จำกัดโรงเรียนละ 1 แอดมินเท่านั้น) กรุณาติดต่อผู้พัฒนา (Dev) หากต้องการเปลี่ยนผู้ดูแลระบบ`,
      );
    }

    const dupCheck = await checkTeacherNameDuplicate(displayName, schoolId);
    if (dupCheck.isDuplicate) {
      throw new Error(
        `ในโรงเรียน ${schoolInfo.schoolName.trim()} (ต.${schoolInfo.subDistrict.trim()} อ.${schoolInfo.district.trim()} จ.${schoolInfo.province.trim()}) มีบุคลากรชื่อ "${dupCheck.existingName}" ลงทะเบียนไว้แล้ว ไม่สามารถใช้ชื่อซ้ำกันได้`
      );
    }

    const credential = await createUserWithEmailAndPassword(auth, cleanEmail, password);
    await updateProfile(credential.user, { displayName });
    if (inviteRefToConsume) {
      await setDoc(
        inviteRefToConsume,
        { isUsed: true, usedByUid: credential.user.uid, usedByName: displayName, usedAt: serverTimestamp() },
        { merge: true },
      );
    }
    if (!credential.user.emailVerified) {
      sendEmailVerification(credential.user).catch((err) =>
        console.warn("Could not send admin verification email:", err),
      );
    }
    const normalizedName = normalizeThaiName(displayName);

    const userRef = doc(db, "users", credential.user.uid);
    await setDoc(userRef, {
      uid: credential.user.uid,
      email: cleanEmail,
      displayName,
      fullName: displayName,
      searchName: normalizedName.searchName,
      normalizedFullName: normalizedName.normalizedFullName,
      role: "admin",
      schoolId,
      schoolName: schoolInfo?.schoolName?.trim() || "",
      affiliation: schoolInfo?.affiliation || "",
      secArea: schoolInfo?.secArea || "",
      address: schoolInfo?.address || "",
      moo: schoolInfo?.moo || "",
      postalCode: schoolInfo?.postalCode || "",
      province: schoolInfo?.province || "",
      district: schoolInfo?.district || "",
      subDistrict: schoolInfo?.subDistrict || "",
      linkedStudentIds: [],
      photoURL: null,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    const userProfile = await getUserProfile(credential.user.uid);
    setFirebaseUser(credential.user);
    setProfile(userProfile);
  }

  async function registerAdminWithGoogle(
    user: FirebaseUser,
    displayName: string,
    securityKey: string,
    schoolInfo?: SchoolLocationInfo,
    password?: string,
  ) {
    if (!auth || !db) throw new Error("Firebase is not configured.");

    const cleanKey = (securityKey || "").trim().toUpperCase();
    const cleanEmail = (user.email || "").trim().toLowerCase();

    // Check prefix isolation: Teachers cannot register here with TCH-
    if (cleanKey.startsWith("TCH-")) {
      throw new Error("รหัสนี้เป็นรหัสลงทะเบียนสำหรับครู ไม่สามารถใช้ลงทะเบียนผู้ดูแลระบบได้ กรุณาติดต่อผู้ดูแลระบบ");
    }

    // Check valid whitelisted email or ADM- invite code issued by Dev
    let authorized = false;
    let inviteRefToConsume: ReturnType<typeof doc> | null = null;

    const isWhitelisted = await checkAdminWhitelist(cleanEmail);
    if (isWhitelisted) authorized = true;

    if (!authorized && cleanKey) {
      const inviteRef = doc(db, "admin_invites", cleanKey);
      const inviteSnap = await getDoc(inviteRef);
      if (inviteSnap.exists() && inviteSnap.data()?.isUsed !== true) {
        authorized = true;
        inviteRefToConsume = inviteRef;
      }
    }

    if (!authorized) {
      throw new Error("รหัสสมัครผู้ดูแลระบบ (ADM-...) ไม่ถูกต้องหรือถูกใช้งานแล้ว กรุณาขอรหัสจากผู้พัฒนา (Dev)");
    }

    if (!schoolInfo?.schoolName?.trim() || !schoolInfo?.province?.trim() || !schoolInfo?.district?.trim() || !schoolInfo?.subDistrict?.trim()) {
      throw new Error("กรุณากรอกชื่อโรงเรียน จังหวัด อำเภอ/เขต และตำบล/แขวง ให้ครบถ้วนเพื่อแยกสถานศึกษา");
    }

    const schoolId = await ensureSchoolRecord(schoolInfo, user.uid);

    // Strictly enforce 1 Admin per school
    const existingAdminSnap = await getDocs(
      query(
        collection(db, "users"),
        where("schoolId", "==", schoolId),
        where("role", "==", "admin"),
      ),
    );
    const otherAdminExists = existingAdminSnap.docs.some((d) => d.id !== user.uid);
    if (otherAdminExists) {
      throw new Error(
        `สถานศึกษา "${schoolInfo.schoolName.trim()}" มีบัญชีผู้ดูแลระบบ (Admin) ครบ 1 บัญชีแล้ว (จำกัดโรงเรียนละ 1 แอดมินเท่านั้น) กรุณาติดต่อผู้พัฒนา (Dev) หากต้องการเปลี่ยนผู้ดูแลระบบ`,
      );
    }

    const dupCheck = await checkTeacherNameDuplicate(displayName, schoolId);
    if (dupCheck.isDuplicate) {
      throw new Error(
        `ในโรงเรียน ${schoolInfo.schoolName.trim()} (ต.${schoolInfo.subDistrict.trim()} อ.${schoolInfo.district.trim()} จ.${schoolInfo.province.trim()}) มีบุคลากรชื่อ "${dupCheck.existingName}" ลงทะเบียนไว้แล้ว ไม่สามารถใช้ชื่อซ้ำกันได้`
      );
    }

    if (inviteRefToConsume) {
      await setDoc(
        inviteRefToConsume,
        { isUsed: true, usedByUid: user.uid, usedByName: displayName, usedAt: serverTimestamp() },
        { merge: true },
      );
    }

    await updateProfile(user, { displayName });
    const normalizedName = normalizeThaiName(displayName);

    if (password && password.length >= 6) {
      try {
        await updatePassword(user, password);
      } catch (pwErr) {
        console.warn("Could not set password on Google Admin account:", pwErr);
      }
    }

    const userRef = doc(db, "users", user.uid);
    await setDoc(userRef, {
      uid: user.uid,
      email: cleanEmail,
      displayName,
      fullName: displayName,
      searchName: normalizedName.searchName,
      normalizedFullName: normalizedName.normalizedFullName,
      role: "admin",
      schoolId,
      schoolName: schoolInfo?.schoolName?.trim() || "",
      affiliation: schoolInfo?.affiliation || "",
      secArea: schoolInfo?.secArea || "",
      address: schoolInfo?.address || "",
      moo: schoolInfo?.moo || "",
      postalCode: schoolInfo?.postalCode || "",
      province: schoolInfo?.province || "",
      district: schoolInfo?.district || "",
      subDistrict: schoolInfo?.subDistrict || "",
      linkedStudentIds: [],
      photoURL: user.photoURL || null,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    const userProfile = await getUserProfile(user.uid);
    setFirebaseUser(user);
    setProfile(userProfile);
  }

  async function resendVerificationEmail() {
    if (!auth?.currentUser) throw new Error("ไม่มีผู้ใช้ที่เข้าสู่ระบบ");
    await sendEmailVerification(auth.currentUser);
  }

  async function reloadUser(): Promise<FirebaseUser | null> {
    if (!auth?.currentUser) return null;
    await auth.currentUser.reload();
    setFirebaseUser(auth.currentUser);
    return auth.currentUser;
  }

  async function login(email: string, password: string) {
    if (!auth) throw new Error("Firebase Auth is not configured.");
    const WHITELIST_REGISTER_MSG =
      "อีเมลของท่านอยู่ในรายชื่อที่ได้รับสิทธิ์เข้าใช้งาน (Whitelist) แล้ว ทั้งนี้ ขอให้ท่านดำเนินการลงทะเบียนสมัครสมาชิกก่อนเข้าใช้งาน โดยระบุที่อยู่อีเมลเดียวกับที่ได้รับแจ้งเตือนฉบับนี้";

    let credential;
    try {
      credential = await signInWithEmailAndPassword(auth, email, password);
    } catch (err) {
      const isWhitelisted = email
        ? await checkAdminWhitelist(email).catch(() => false)
        : false;
      if (isWhitelisted) {
        throw new Error(WHITELIST_REGISTER_MSG);
      }
      throw err;
    }
    const userProfile = await getUserProfile(credential.user.uid, credential.user.email || email);
    if (!userProfile) {
      const resolvedEmail = credential.user.email || email;
      const isWhitelisted = resolvedEmail
        ? await checkAdminWhitelist(resolvedEmail).catch(() => false)
        : false;
      await signOut(auth);
      setFirebaseUser(null);
      setProfile(null);
      if (isWhitelisted) {
        throw new Error(WHITELIST_REGISTER_MSG);
      }
      throw new Error("ยังไม่พบบัญชีผู้ใช้งานในระบบ กรุณาลงทะเบียนก่อนเข้าสู่ระบบ (กด 'สมัครสมาชิก' ด้านล่าง)");
    }
    setFirebaseUser(credential.user);
    setProfile(userProfile);
  }

  async function provisionPreImportedStudentAuth(email: string, password: string, displayName: string) {
    if (!auth) throw new Error("Firebase Auth is not configured.");
    const authPassword = password.length >= 6 ? password : `STD_PASS_${password}`;
    const credential = await createUserWithEmailAndPassword(auth, email, authPassword);
    await updateProfile(credential.user, { displayName });
    const userProfile = await getUserProfile(credential.user.uid, email);
    if (!userProfile) {
      await signOut(auth);
      throw new Error("ไม่พบข้อมูลนักเรียนในระบบ");
    }
    setFirebaseUser(credential.user);
    setProfile(userProfile);
  }

  async function loginWithGoogle() {
    if (!auth || !db) throw new Error("Firebase Auth is not configured.");
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: "select_account" });
    const credential = await signInWithPopup(auth, provider);
    const user = credential.user;

    // Strict Check: User MUST register first with invite code or admin key
    const userProfile = await getUserProfile(user.uid);
    if (!userProfile) {
      const candidateEmail = (user.email || user.providerData?.[0]?.email || "").trim().toLowerCase();
      const isWhitelisted = candidateEmail
        ? await checkAdminWhitelist(candidateEmail).catch(() => false)
        : false;
      // Sign out immediately so Firebase Auth does not maintain a session for an unregistered user
      await signOut(auth);
      setFirebaseUser(null);
      setProfile(null);
      if (isWhitelisted) {
        throw new Error(
          "อีเมลของท่านอยู่ในรายชื่อที่ได้รับสิทธิ์เข้าใช้งาน (Whitelist) แล้ว ทั้งนี้ ขอให้ท่านดำเนินการลงทะเบียนสมัครสมาชิกก่อนเข้าใช้งาน โดยระบุที่อยู่อีเมลเดียวกับที่ได้รับแจ้งเตือนฉบับนี้",
        );
      }
      throw new Error("ยังไม่พบบัญชีผู้ใช้งานในระบบ กรุณาสมัครสมาชิก / ลงทะเบียนก่อนเข้าสู่ระบบ (กด 'สมัครสมาชิก' ด้านล่าง)");
    }

    setFirebaseUser(user);
    setProfile(userProfile);
  }

  async function selectGoogleAccount(): Promise<FirebaseUser> {
    if (!auth) throw new Error("Firebase Auth is not configured.");
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: "select_account" });
    const credential = await signInWithPopup(auth, provider);
    return credential.user;
  }

  async function registerTeacherWithEmail(
    email: string,
    password: string,
    displayName: string,
    inviteCode: string,
    schoolInfo?: SchoolLocationInfo,
  ) {
    if (!auth || !db) throw new Error("Firebase is not configured.");

    const cleanEmail = (email || "").trim().toLowerCase();
    const cleanCode = (inviteCode || "").trim().toUpperCase();

    if (!cleanEmail) throw new Error("กรุณากรอกอีเมล");
    if (!password || password.length < 6) throw new Error("รหัสผ่านต้องมีความยาวอย่างน้อย 6 ตัวอักษร");
    if (!cleanCode) throw new Error("กรุณากรอกรหัสลงทะเบียนบุคลากร");

    // Check prefix isolation: Admins cannot register here with ADM-
    if (cleanCode.startsWith("ADM-")) {
      throw new Error("รหัสนี้เป็นรหัสความปลอดภัยสำหรับผู้ดูแลระบบ ไม่สามารถใช้ลงทะเบียนครูได้");
    }

    const inviteRef = doc(db, "teacher_invites", cleanCode);
    const inviteSnap = await getDoc(inviteRef);
    if (!inviteSnap.exists() || inviteSnap.data()?.isUsed === true) {
      throw new Error("ไม่พบรหัสลงทะเบียนบุคลากร หรือรหัสนี้ถูกใช้งานไปแล้ว");
    }

    const inviteData = inviteSnap.data() || {};
    if (
      inviteData.schoolId &&
      schoolInfo?.schoolName?.trim() &&
      schoolInfo?.province?.trim() &&
      schoolInfo?.district?.trim() &&
      schoolInfo?.subDistrict?.trim()
    ) {
      const typedSchoolId = buildSchoolId(
        schoolInfo.schoolName,
        schoolInfo.province,
        schoolInfo.district,
        schoolInfo.subDistrict,
      );
      if (typedSchoolId && typedSchoolId !== inviteData.schoolId) {
        throw new Error(
          `รหัสเชิญนี้ผูกอยู่กับ "${inviteData.schoolName || "สถานศึกษาอื่น"}" (ต.${inviteData.subDistrict || "-"} อ.${inviteData.district || "-"} จ.${inviteData.province || "-"}) ไม่ตรงกับสถานศึกษาและพื้นที่ที่คุณกรอก`
        );
      }
    }

    const resolvedSchoolInfo: SchoolLocationInfo = {
      schoolId: inviteData.schoolId || schoolInfo?.schoolId,
      schoolName: inviteData.schoolName || schoolInfo?.schoolName || "",
      affiliation: inviteData.affiliation || schoolInfo?.affiliation || "",
      secArea: inviteData.secArea || schoolInfo?.secArea || "",
      address: schoolInfo?.address || "",
      moo: schoolInfo?.moo || "",
      postalCode: inviteData.postalCode || schoolInfo?.postalCode || "",
      province: inviteData.province || schoolInfo?.province || "",
      district: inviteData.district || schoolInfo?.district || "",
      subDistrict: inviteData.subDistrict || schoolInfo?.subDistrict || "",
    };

    if (
      !resolvedSchoolInfo.schoolId &&
      (!resolvedSchoolInfo.schoolName?.trim() ||
        !resolvedSchoolInfo.province?.trim() ||
        !resolvedSchoolInfo.district?.trim() ||
        !resolvedSchoolInfo.subDistrict?.trim())
    ) {
      throw new Error("กรุณากรอกชื่อโรงเรียน จังหวัด อำเภอ/เขต และตำบล/แขวง ให้ครบถ้วนเพื่อแยกสถานศึกษา");
    }

    const resolvedSchoolId =
      resolvedSchoolInfo.schoolId ||
      (await ensureSchoolRecord(resolvedSchoolInfo)) ||
      buildSchoolId(
        resolvedSchoolInfo.schoolName,
        resolvedSchoolInfo.province,
        resolvedSchoolInfo.district,
        resolvedSchoolInfo.subDistrict,
      );

    const dupCheck = await checkTeacherNameDuplicate(displayName, resolvedSchoolId);
    if (dupCheck.isDuplicate) {
      throw new Error(
        `ในโรงเรียน ${resolvedSchoolInfo.schoolName} (ต.${resolvedSchoolInfo.subDistrict || "-"} อ.${resolvedSchoolInfo.district || "-"} จ.${resolvedSchoolInfo.province || "-"}) มีบุคลากรชื่อ "${dupCheck.existingName}" ลงทะเบียนไว้แล้ว ไม่สามารถใช้ชื่อซ้ำกันได้`
      );
    }

    const cred = await createUserWithEmailAndPassword(auth, cleanEmail, password);
    const user = cred.user;
    const normalizedName = normalizeThaiName(displayName);

    await updateProfile(user, { displayName });

    const database = db!;
    await runTransaction(database, async (transaction) => {
      const freshInviteSnap = await transaction.get(inviteRef);
      if (!freshInviteSnap.exists() || freshInviteSnap.data()?.isUsed === true) {
        throw new Error("ไม่พบรหัสลงทะเบียนบุคลากร หรือรหัสนี้ถูกใช้งานไปแล้ว");
      }

      const userRef = doc(database, "users", user.uid);
      transaction.set(userRef, {
        uid: user.uid,
        email: cleanEmail,
        displayName,
        fullName: displayName,
        searchName: normalizedName.searchName,
        normalizedFullName: normalizedName.normalizedFullName,
        role: "teacher",
        inviteCodeUsed: cleanCode,
        schoolId: resolvedSchoolId,
        schoolName: resolvedSchoolInfo.schoolName || "",
        affiliation: resolvedSchoolInfo.affiliation || "",
        secArea: resolvedSchoolInfo.secArea || "",
        address: resolvedSchoolInfo.address || "",
        moo: resolvedSchoolInfo.moo || "",
        postalCode: resolvedSchoolInfo.postalCode || "",
        province: resolvedSchoolInfo.province || "",
        district: resolvedSchoolInfo.district || "",
        subDistrict: resolvedSchoolInfo.subDistrict || "",
        linkedStudentIds: [],
        photoURL: null,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      transaction.update(inviteRef, {
        isUsed: true,
        usedByUid: user.uid,
        usedByName: displayName,
        usedAt: serverTimestamp(),
      });
    });

    const userProfile = await getUserProfile(user.uid);
    setFirebaseUser(user);
    setProfile(userProfile);
  }

  async function registerTeacherWithGoogle(
    user: FirebaseUser,
    displayName: string,
    inviteCode: string,
    schoolInfo?: SchoolLocationInfo,
    password?: string,
  ) {
    if (!auth || !db) throw new Error("Firebase is not configured.");

    const cleanCode = (inviteCode || "").trim().toUpperCase();
    if (!cleanCode) {
      throw new Error("กรุณากรอกรหัสลงทะเบียนบุคลากร");
    }

    // Check prefix isolation: Admins cannot register here with ADM-
    if (cleanCode.startsWith("ADM-")) {
      throw new Error("รหัสนี้เป็นรหัสความปลอดภัยสำหรับผู้ดูแลระบบ ไม่สามารถใช้ลงทะเบียนครูได้");
    }

    const inviteRef = doc(db, "teacher_invites", cleanCode);
    const inviteSnap = await getDoc(inviteRef);
    if (!inviteSnap.exists() || inviteSnap.data()?.isUsed === true) {
      throw new Error("ไม่พบรหัสลงทะเบียนบุคลากร หรือรหัสนี้ถูกใช้งานไปแล้ว");
    }

    const inviteData = inviteSnap.data() || {};
    if (
      inviteData.schoolId &&
      schoolInfo?.schoolName?.trim() &&
      schoolInfo?.province?.trim() &&
      schoolInfo?.district?.trim() &&
      schoolInfo?.subDistrict?.trim()
    ) {
      const typedSchoolId = buildSchoolId(
        schoolInfo.schoolName,
        schoolInfo.province,
        schoolInfo.district,
        schoolInfo.subDistrict,
      );
      if (typedSchoolId && typedSchoolId !== inviteData.schoolId) {
        throw new Error(
          `รหัสเชิญนี้ผูกอยู่กับ "${inviteData.schoolName || "สถานศึกษาอื่น"}" (ต.${inviteData.subDistrict || "-"} อ.${inviteData.district || "-"} จ.${inviteData.province || "-"}) ไม่ตรงกับสถานศึกษาและพื้นที่ที่คุณกรอก`
        );
      }
    }

    const resolvedSchoolInfo: SchoolLocationInfo = {
      schoolId: inviteData.schoolId || schoolInfo?.schoolId,
      schoolName: inviteData.schoolName || schoolInfo?.schoolName || "",
      affiliation: inviteData.affiliation || schoolInfo?.affiliation || "",
      secArea: inviteData.secArea || schoolInfo?.secArea || "",
      address: schoolInfo?.address || "",
      moo: schoolInfo?.moo || "",
      postalCode: inviteData.postalCode || schoolInfo?.postalCode || "",
      province: inviteData.province || schoolInfo?.province || "",
      district: inviteData.district || schoolInfo?.district || "",
      subDistrict: inviteData.subDistrict || schoolInfo?.subDistrict || "",
    };

    if (
      !resolvedSchoolInfo.schoolId &&
      (!resolvedSchoolInfo.schoolName?.trim() ||
        !resolvedSchoolInfo.province?.trim() ||
        !resolvedSchoolInfo.district?.trim() ||
        !resolvedSchoolInfo.subDistrict?.trim())
    ) {
      throw new Error("กรุณากรอกชื่อโรงเรียน จังหวัด อำเภอ/เขต และตำบล/แขวง ให้ครบถ้วนเพื่อแยกสถานศึกษา");
    }

    const resolvedSchoolId =
      resolvedSchoolInfo.schoolId ||
      (await ensureSchoolRecord(resolvedSchoolInfo, user.uid)) ||
      buildSchoolId(
        resolvedSchoolInfo.schoolName,
        resolvedSchoolInfo.province,
        resolvedSchoolInfo.district,
        resolvedSchoolInfo.subDistrict,
      );

    const dupCheck = await checkTeacherNameDuplicate(displayName, resolvedSchoolId);
    if (dupCheck.isDuplicate) {
      throw new Error(
        `ในโรงเรียน ${resolvedSchoolInfo.schoolName} (ต.${resolvedSchoolInfo.subDistrict || "-"} อ.${resolvedSchoolInfo.district || "-"} จ.${resolvedSchoolInfo.province || "-"}) มีบุคลากรชื่อ "${dupCheck.existingName}" ลงทะเบียนไว้แล้ว ไม่สามารถใช้ชื่อซ้ำกันได้`
      );
    }

    await updateProfile(user, { displayName });
    const normalizedName = normalizeThaiName(displayName);

    if (password && password.length >= 6) {
      try {
        await updatePassword(user, password);
      } catch (pwErr) {
        console.warn("Could not set password for Google account:", pwErr);
      }
    }

    // Atomically create user profile and consume invite code
    const database = db!;
    await runTransaction(database, async (transaction) => {
      const freshInviteSnap = await transaction.get(inviteRef);
      if (!freshInviteSnap.exists() || freshInviteSnap.data()?.isUsed === true) {
        throw new Error("ไม่พบรหัสลงทะเบียนบุคลากร หรือรหัสนี้ถูกใช้งานไปแล้ว");
      }

      const userRef = doc(database, "users", user.uid);
      transaction.set(userRef, {
        uid: user.uid,
        email: user.email || "",
        displayName,
        fullName: displayName,
        searchName: normalizedName.searchName,
        normalizedFullName: normalizedName.normalizedFullName,
        role: "teacher",
        inviteCodeUsed: cleanCode,
        schoolId: resolvedSchoolId,
        schoolName: resolvedSchoolInfo.schoolName || "",
        affiliation: resolvedSchoolInfo.affiliation || "",
        secArea: resolvedSchoolInfo.secArea || "",
        address: resolvedSchoolInfo.address || "",
        moo: resolvedSchoolInfo.moo || "",
        postalCode: resolvedSchoolInfo.postalCode || "",
        province: resolvedSchoolInfo.province || "",
        district: resolvedSchoolInfo.district || "",
        subDistrict: resolvedSchoolInfo.subDistrict || "",
        linkedStudentIds: [],
        photoURL: user.photoURL || null,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      transaction.update(inviteRef, {
        isUsed: true,
        usedByUid: user.uid,
        usedByName: displayName,
        usedAt: serverTimestamp(),
      });
    });

    const userProfile = await getUserProfile(user.uid);
    setFirebaseUser(user);
    setProfile(userProfile);
  }

  async function logout() {
    if (!auth) return;
    await signOut(auth);
    setFirebaseUser(null);
    setProfile(null);
  }

  async function refreshProfile() {
    if (auth?.currentUser) {
      const userProfile = await getUserProfile(auth.currentUser.uid);
      setProfile(userProfile);
    }
  }

  return (
    <AuthContext.Provider
      value={{
        firebaseUser,
        profile,
        loading,
        register,
        registerAdmin,
        registerAdminWithGoogle,
        resendVerificationEmail,
        reloadUser,
        login,
        provisionPreImportedStudentAuth,
        loginWithGoogle,
        selectGoogleAccount,
        registerTeacherWithEmail,
        registerTeacherWithGoogle,
        logout,
        refreshProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within an AuthProvider");
  return ctx;
}
