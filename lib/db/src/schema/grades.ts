import { boolean, pgTable, real, text, timestamp, uniqueIndex } from "drizzle-orm/pg-core";
import { coursesTable } from "./courses";

export const courseGradeConfigsTable = pgTable(
  "course_grade_configs",
  {
    id: text("id").primaryKey(),
    courseId: text("course_id")
      .notNull()
      .references(() => coursesTable.id, { onDelete: "cascade" }),
    academicYear: text("academic_year").notNull(),
    semester: text("semester").notNull(),
    formativeWeight: real("formative_weight").default(70).notNull(),
    midtermWeight: real("midterm_weight").default(15).notNull(),
    finalWeight: real("final_weight").default(15).notNull(),
    isLocked: boolean("is_locked").default(false).notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("course_grade_configs_course_term_idx").on(
      table.courseId,
      table.academicYear,
      table.semester,
    ),
  ],
);

export const courseGradeConfigs = courseGradeConfigsTable;

export const studentGradesTable = pgTable(
  "student_grades",
  {
    id: text("id").primaryKey(),
    studentId: text("student_id").notNull(),
    courseId: text("course_id")
      .notNull()
      .references(() => coursesTable.id, { onDelete: "cascade" }),
    academicYear: text("academic_year").notNull(),
    semester: text("semester").notNull(),
    formativeScore: real("formative_score").default(0).notNull(),
    midtermScore: real("midterm_score").default(0).notNull(),
    finalScore: real("final_score").default(0).notNull(),
    totalScore: real("total_score").default(0).notNull(),
    grade: text("grade").default("0").notNull(),
    status: text("status").default("draft").notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("student_grades_student_course_term_idx").on(
      table.studentId,
      table.courseId,
      table.academicYear,
      table.semester,
    ),
  ],
);

export const studentGrades = studentGradesTable;

export type CourseGradeConfig = typeof courseGradeConfigsTable.$inferSelect;
export type InsertCourseGradeConfig = typeof courseGradeConfigsTable.$inferInsert;
export type StudentGrade = typeof studentGradesTable.$inferSelect;
export type InsertStudentGrade = typeof studentGradesTable.$inferInsert;
