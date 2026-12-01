import crypto from "node:crypto";
import { Readable } from "node:stream";
import { eq } from "drizzle-orm";
import { google, type drive_v3 } from "googleapis";
import { db, schoolsTable } from "@workspace/db";

const DRIVE_SCOPE = "https://www.googleapis.com/auth/drive";

interface ServiceAccountCredentials {
  client_email: string;
  private_key: string;
  [key: string]: unknown;
}

function getEncryptionKeyBuffer(): Buffer {
  const rawKey = process.env.DRIVE_ENCRYPTION_KEY;
  if (!rawKey) {
    throw new Error("DRIVE_ENCRYPTION_KEY environment variable is not set");
  }
  if (/^[0-9a-fA-F]{64}$/.test(rawKey)) {
    return Buffer.from(rawKey, "hex");
  }
  return crypto.createHash("sha256").update(rawKey, "utf8").digest();
}

export function encryptDriveCredentials(plainJson: string): string {
  const key = getEncryptionKeyBuffer();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([cipher.update(plainJson, "utf8"), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return `${iv.toString("hex")}:${authTag.toString("hex")}:${encrypted.toString("hex")}`;
}

export function decryptDriveCredentials(encryptedPayload: string): ServiceAccountCredentials {
  const key = getEncryptionKeyBuffer();
  const parts = encryptedPayload.split(":");

  let decrypted: string;
  if (parts.length === 3) {
    const [ivHex, authTagHex, cipherHex] = parts;
    const decipher = crypto.createDecipheriv("aes-256-gcm", key, Buffer.from(ivHex, "hex"));
    decipher.setAuthTag(Buffer.from(authTagHex, "hex"));
    decrypted = Buffer.concat([
      decipher.update(Buffer.from(cipherHex, "hex")),
      decipher.final(),
    ]).toString("utf8");
  } else if (parts.length === 2) {
    const [ivHex, cipherHex] = parts;
    const decipher = crypto.createDecipheriv("aes-256-cbc", key, Buffer.from(ivHex, "hex"));
    decrypted = Buffer.concat([
      decipher.update(Buffer.from(cipherHex, "hex")),
      decipher.final(),
    ]).toString("utf8");
  } else {
    throw new Error("Invalid encrypted Google Drive credentials format");
  }

  const parsed = JSON.parse(decrypted) as ServiceAccountCredentials;
  if (!parsed.client_email || !parsed.private_key) {
    throw new Error("Decrypted Google Drive credentials are missing client_email or private_key");
  }
  return parsed;
}

export async function getDriveClient(schoolId: string): Promise<drive_v3.Drive> {
  const [school] = await db
    .select({
      id: schoolsTable.id,
      driveCredentials: schoolsTable.driveCredentials,
    })
    .from(schoolsTable)
    .where(eq(schoolsTable.id, schoolId))
    .limit(1);

  if (!school) {
    throw new Error(`School not found: ${schoolId}`);
  }
  if (!school.driveCredentials) {
    throw new Error(`Google Drive is not configured for school: ${schoolId}`);
  }

  const credentials = decryptDriveCredentials(school.driveCredentials);
  const auth = new google.auth.GoogleAuth({
    credentials,
    scopes: [DRIVE_SCOPE],
  });

  return google.drive({ version: "v3", auth });
}

export async function createFolder(
  schoolId: string,
  name: string,
  parentFolderId?: string,
): Promise<string> {
  const drive = await getDriveClient(schoolId);
  const response = await drive.files.create({
    requestBody: {
      name,
      mimeType: "application/vnd.google-apps.folder",
      ...(parentFolderId ? { parents: [parentFolderId] } : {}),
    },
    fields: "id",
    supportsAllDrives: true,
  });

  const folderId = response.data.id;
  if (!folderId) {
    throw new Error("Google Drive did not return a folder ID");
  }
  return folderId;
}

export async function uploadFile(
  schoolId: string,
  buffer: Buffer,
  fileName: string,
  mimeType: string,
  folderId?: string,
): Promise<{ fileId: string; webViewLink: string }> {
  const drive = await getDriveClient(schoolId);
  const uploadResponse = await drive.files.create({
    requestBody: {
      name: fileName,
      ...(folderId ? { parents: [folderId] } : {}),
    },
    media: {
      mimeType,
      body: Readable.from(buffer),
    },
    fields: "id, webViewLink",
    supportsAllDrives: true,
  });

  const fileId = uploadResponse.data.id;
  if (!fileId) {
    throw new Error("Google Drive did not return a file ID");
  }

  try {
    await drive.permissions.create({
      fileId,
      requestBody: {
        type: "anyone",
        role: "reader",
      },
      supportsAllDrives: true,
    });
  } catch (permErr) {
    // Some Google Workspace domains restrict public "anyone" sharing; keep the uploaded file usable internally.
    console.warn(`Could not set public reader permission on Drive file ${fileId}:`, permErr);
  }

  const webViewLink =
    uploadResponse.data.webViewLink || `https://drive.google.com/file/d/${fileId}/view`;

  return { fileId, webViewLink };
}

export async function trashFolder(schoolId: string, folderId: string): Promise<void> {
  const drive = await getDriveClient(schoolId);
  try {
    await drive.files.update({
      fileId: folderId,
      requestBody: { trashed: true },
      supportsAllDrives: true,
    });
  } catch (err: unknown) {
    const status =
      (err as { code?: number; status?: number; response?: { status?: number } })?.code ??
      (err as { status?: number })?.status ??
      (err as { response?: { status?: number } })?.response?.status;
    if (status === 404) {
      return;
    }
    throw err;
  }
}
