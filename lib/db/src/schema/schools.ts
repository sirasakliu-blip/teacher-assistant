import { pgTable, text, timestamp } from "drizzle-orm/pg-core";

export const schoolsTable = pgTable("schools", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  driveCredentials: text("drive_credentials"),
  driveRootFolderId: text("drive_root_folder_id"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export type School = typeof schoolsTable.$inferSelect;
export type InsertSchool = typeof schoolsTable.$inferInsert;
