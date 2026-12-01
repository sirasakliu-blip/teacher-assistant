import { pgTable, real, text, timestamp } from "drizzle-orm/pg-core";
import { schoolsTable } from "./schools";

export const coursesTable = pgTable("courses", {
  id: text("id").primaryKey(),
  schoolId: text("school_id")
    .notNull()
    .references(() => schoolsTable.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  gradeLevel: text("grade_level"),
  credits: real("credits").default(1.0).notNull(),
  teacherId: text("teacher_id"),
  driveFolderId: text("drive_folder_id"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export type Course = typeof coursesTable.$inferSelect;
export type InsertCourse = typeof coursesTable.$inferInsert;
