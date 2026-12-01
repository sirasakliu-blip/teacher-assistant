import { pgTable, text, timestamp } from "drizzle-orm/pg-core";

export const lineGroupsTable = pgTable("line_groups", {
  id: text("id").primaryKey(),
  groupId: text("group_id").notNull().unique(),
  schoolId: text("school_id").notNull(),
  grade: text("grade").notNull(),
  classroom: text("classroom"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export type LineGroup = typeof lineGroupsTable.$inferSelect;
export type InsertLineGroup = typeof lineGroupsTable.$inferInsert;
