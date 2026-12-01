import { integer, pgTable, text, timestamp } from "drizzle-orm/pg-core";
import { assignmentsTable } from "./assignments";

export const submissionsTable = pgTable("submissions", {
  id: text("id").primaryKey(),
  assignmentId: text("assignment_id")
    .notNull()
    .references(() => assignmentsTable.id, { onDelete: "cascade" }),
  studentId: text("student_id").notNull(),
  content: text("content"),
  driveFileId: text("drive_file_id"),
  driveFileUrl: text("drive_file_url"),
  score: integer("score"),
  submittedAt: timestamp("submitted_at").defaultNow().notNull(),
  gradedAt: timestamp("graded_at"),
});

export type Submission = typeof submissionsTable.$inferSelect;
export type InsertSubmission = typeof submissionsTable.$inferInsert;
