import { z } from 'zod';
import { CourseSchema } from './lesson.js';
import { LocaleSchema } from './locale.js';
import { MAX_STUDENTS_PER_CLASS } from './roster.js';
import { GradeThresholdsSchema } from './results.js';
import { SchoolLicenseSchema } from './license.js';

/** HTTP API contracts (`/api/…`). The server validates requests with these schemas; the web client uses the types. */

const id = z.string().min(1);

// ---------- common

export const HealthResponseSchema = z.strictObject({ status: z.literal('ok') });
export type HealthResponse = z.infer<typeof HealthResponseSchema>;

export const ApiErrorSchema = z.strictObject({
  /** Machine-readable code: `unauthorized`, `not_found`, `validation`, `internal`. */
  error: z.string(),
  message: z.string(),
  issues: z.array(z.strictObject({ path: z.string(), message: z.string() })).optional(),
  /** Extra machine-readable data, e.g. `attemptsLeft`, `retryAfterSec` for student login. */
  details: z.record(z.string(), z.union([z.number(), z.string(), z.boolean()])).optional(),
});
export type ApiError = z.infer<typeof ApiErrorSchema>;

// ---------- teacher auth

export const TeacherLoginSchema = z.strictObject({
  email: z.email(),
  password: z.string().min(1),
});
export type TeacherLogin = z.infer<typeof TeacherLoginSchema>;

/** Registration on the public site (ADR-009). The password rule is deliberately simple for teachers. */
export const TeacherRegisterSchema = z.strictObject({
  email: z.email(),
  password: z.string().min(8, 'Пароль не короче 8 символов').max(200),
  fullName: z.string().trim().min(2).max(120),
  locale: LocaleSchema.optional(),
});
export type TeacherRegister = z.infer<typeof TeacherRegisterSchema>;

// ---------- a forgotten password (PLAN.md 2.1; stage 5, A7)

/** "Forgot the password": a letter with a link goes to this address, if it is ours. */
export const ForgotPasswordSchema = z.strictObject({ email: z.email() });
export type ForgotPassword = z.infer<typeof ForgotPasswordSchema>;

/** A new password by the link; the same rule as at registration. */
export const ResetPasswordSchema = z.strictObject({
  token: z.string().min(20).max(100),
  password: TeacherRegisterSchema.shape.password,
});
export type ResetPassword = z.infer<typeof ResetPasswordSchema>;

/** A link an administrator gives a teacher by hand (Telegram, in person). */
export const ResetLinkResponseSchema = z.strictObject({
  url: z.string().min(1),
  expiresAt: z.string().min(1),
});
export type ResetLinkResponse = z.infer<typeof ResetLinkResponseSchema>;

export const SuperadminResetLinkSchema = z.strictObject({ email: z.email() });

export const TeacherSchema = z.strictObject({
  id,
  email: z.email(),
  fullName: z.string().min(1),
  locale: LocaleSchema,
});
export type Teacher = z.infer<typeof TeacherSchema>;

export const ClassSettingsSchema = z.strictObject({
  /** Convert stars to a 2–5 grade in results and journal. Off for the 1st grade. */
  starsToGrade: z.boolean(),
  /** PICS keys used for picture codes of this class (6 pictures). */
  codePics: z.array(z.string().min(1)).length(6),
  /**
   * Where 5, 4 and 3 begin, in per cent of the lesson's stars (S1.13). Optional, so classes made
   * before it keep reading; missing means `DEFAULT_GRADE_THRESHOLDS`.
   */
  gradeThresholds: GradeThresholdsSchema.optional(),
});
export type ClassSettings = z.infer<typeof ClassSettingsSchema>;

export const ClassSummarySchema = z.strictObject({
  id,
  name: z.string().min(1),
  grade: z.number().int().min(1).max(11),
  academicYear: z.string().min(1),
  studentCount: z.number().int().nonnegative(),
  settings: ClassSettingsSchema,
  /** Null for a teacher's personal class (ADR-009). */
  schoolId: id.nullable(),
  schoolName: z.string().min(1).nullable(),
  /** Six digits on the cards for "Мои работы" at home (H12); null until the platform gives one. */
  homeCode: z.string().nullable().default(null),
});

/** Creating a class (S2.2). `schoolId` is only needed when the teacher belongs to several schools. */
export const CreateClassSchema = z.strictObject({
  name: z.string().trim().min(1).max(20),
  grade: z.number().int().min(1).max(11),
  /** "2025/2026"; the server fills in the current one when it is missing. */
  academicYear: z
    .string()
    .trim()
    .regex(/^\d{4}\/\d{4}$/)
    .optional(),
  schoolId: id.optional(),
});
export type CreateClass = z.infer<typeof CreateClassSchema>;
export type ClassSummary = z.infer<typeof ClassSummarySchema>;

export const SchoolRoleSchema = z.enum(['admin', 'teacher']);
export type SchoolRole = z.infer<typeof SchoolRoleSchema>;

/** A school as the teacher sees it from outside: enough to find their own and ask to join (S2.3). */
export const SchoolBriefSchema = z.strictObject({
  id,
  name: z.string().min(1),
  city: z.string().min(1).nullable(),
});
export type SchoolBrief = z.infer<typeof SchoolBriefSchema>;

export const SchoolListResponseSchema = z.strictObject({ schools: z.array(SchoolBriefSchema) });
export type SchoolListResponse = z.infer<typeof SchoolListResponseSchema>;

export const MySchoolSchema = SchoolBriefSchema.extend({ role: SchoolRoleSchema });
export type MySchool = z.infer<typeof MySchoolSchema>;

export const MeResponseSchema = z.strictObject({
  teacher: TeacherSchema,
  classes: z.array(ClassSummarySchema),
  /** Schools the teacher belongs to (S2.3). */
  schools: z.array(MySchoolSchema),
  /** The school they asked to join and are waiting for, if any. */
  pendingSchool: SchoolBriefSchema.nullable(),
  /** Only we see the superadmin area. */
  isSuperadmin: z.boolean(),
  /** This server is the classroom's teacher computer (ADR-014): the seating lives here (H8). */
  classroom: z.boolean(),
});
export type MeResponse = z.infer<typeof MeResponseSchema>;

// ---------- schools (S2.3)

export const SchoolMemberSchema = z.strictObject({
  userId: id,
  fullName: z.string().min(1),
  /** Only the administrator sees the addresses of their colleagues. */
  email: z.email().nullable(),
  role: SchoolRoleSchema,
});
export type SchoolMember = z.infer<typeof SchoolMemberSchema>;

export const SchoolClassSchema = z.strictObject({
  id,
  name: z.string().min(1),
  grade: z.number().int().min(1).max(11),
  studentCount: z.number().int().nonnegative(),
  teachers: z.array(z.string().min(1)),
  /** The same teachers by id, in the same order: the administrator assigns them (stage 5, A5). */
  teacherIds: z.array(id),
});
export type SchoolClass = z.infer<typeof SchoolClassSchema>;

/** Who teaches a class of the school, set by its administrator (stage 5, A5). */
export const SetClassTeachersSchema = z.strictObject({ userIds: z.array(id).max(10) });
export type SetClassTeachers = z.infer<typeof SetClassTeachersSchema>;

export const SchoolJoinRequestSchema = z.strictObject({
  userId: id,
  fullName: z.string().min(1),
  email: z.email(),
  createdAt: z.string().min(1),
});
export type SchoolJoinRequest = z.infer<typeof SchoolJoinRequestSchema>;

export const SchoolDetailsResponseSchema = z.strictObject({
  school: SchoolBriefSchema,
  role: SchoolRoleSchema,
  members: z.array(SchoolMemberSchema),
  classes: z.array(SchoolClassSchema),
  /** Empty for a plain teacher: requests are the administrator's business. */
  requests: z.array(SchoolJoinRequestSchema),
  /** The school's license (stage 6, B2): what it pays for and until when. */
  license: SchoolLicenseSchema,
});
export type SchoolDetailsResponse = z.infer<typeof SchoolDetailsResponseSchema>;

export const CreateSchoolSchema = z.strictObject({
  name: z.string().trim().min(2).max(120),
  city: z.string().trim().min(2).max(60).optional(),
});
export type CreateSchool = z.infer<typeof CreateSchoolSchema>;

export const UpdateSchoolSchema = z
  .strictObject({
    name: z.string().trim().min(2).max(120).optional(),
    city: z.string().trim().max(60).nullable().optional(),
  })
  .refine((v) => v.name !== undefined || v.city !== undefined, 'Nothing to change');
export type UpdateSchool = z.infer<typeof UpdateSchoolSchema>;

export const SchoolDecisionSchema = z.strictObject({
  decision: z.enum(['approve', 'reject']),
});
export type SchoolDecision = z.infer<typeof SchoolDecisionSchema>;

export const SetSchoolRoleSchema = z.strictObject({ role: SchoolRoleSchema });
export type SetSchoolRole = z.infer<typeof SetSchoolRoleSchema>;

/** The superadmin list: the same brief plus how big the school already is. */
export const AdminSchoolSchema = SchoolBriefSchema.extend({
  teachers: z.number().int().nonnegative(),
  classes: z.number().int().nonnegative(),
  admins: z.array(z.string().min(1)),
  /** The school's license now (stage 6, B2). */
  license: SchoolLicenseSchema,
});
export type AdminSchool = z.infer<typeof AdminSchoolSchema>;

export const AdminSchoolListResponseSchema = z.strictObject({
  schools: z.array(AdminSchoolSchema),
});
export type AdminSchoolListResponse = z.infer<typeof AdminSchoolListResponseSchema>;

export const AssignSchoolAdminSchema = z.strictObject({ email: z.email() });
export type AssignSchoolAdmin = z.infer<typeof AssignSchoolAdminSchema>;

// ---------- school computers (S2.4)

export const DeviceRoleSchema = z.enum(['teacher', 'student']);
export type DeviceRole = z.infer<typeof DeviceRoleSchema>;

export const DeviceSchema = z.strictObject({
  id,
  name: z.string().min(1),
  room: z.string().min(1).nullable(),
  role: DeviceRoleSchema,
  /** Shown to the administrator until the machine pairs; null afterwards and for a plain teacher. */
  pairingCode: z.string().min(1).nullable(),
  pairingExpiresAt: z.string().min(1).nullable(),
  paired: z.boolean(),
  appVersion: z.string().min(1).nullable(),
  lastSeenAt: z.string().min(1).nullable(),
});
export type Device = z.infer<typeof DeviceSchema>;

export const DeviceListResponseSchema = z.strictObject({ devices: z.array(DeviceSchema) });
export type DeviceListResponse = z.infer<typeof DeviceListResponseSchema>;

export const CreateDeviceSchema = z.strictObject({
  name: z.string().trim().min(1).max(40),
  room: z.string().trim().max(40).optional(),
  role: DeviceRoleSchema.default('teacher'),
});
export type CreateDevice = z.infer<typeof CreateDeviceSchema>;

export const UpdateDeviceSchema = z
  .strictObject({
    name: z.string().trim().min(1).max(40).optional(),
    room: z.string().trim().max(40).nullable().optional(),
    role: DeviceRoleSchema.optional(),
  })
  .refine(
    (v) => v.name !== undefined || v.room !== undefined || v.role !== undefined,
    'Nothing to change',
  );
export type UpdateDevice = z.infer<typeof UpdateDeviceSchema>;

/** What the app sends when it trades a pairing code for its own token. */
export const PairDeviceSchema = z.strictObject({
  code: z.string().trim().min(4).max(16),
  appVersion: z.string().trim().min(1).max(40).optional(),
  platform: z.string().trim().min(1).max(60).optional(),
});
export type PairDevice = z.infer<typeof PairDeviceSchema>;

export const PairDeviceResponseSchema = z.strictObject({
  deviceId: id,
  /** Kept by the app; the server stores only its hash. */
  deviceToken: z.string().min(1),
  name: z.string().min(1),
  room: z.string().min(1).nullable(),
  role: DeviceRoleSchema,
  school: z.strictObject({ id, name: z.string().min(1) }),
});
export type PairDeviceResponse = z.infer<typeof PairDeviceResponseSchema>;

export const DeviceHeartbeatSchema = z.strictObject({
  appVersion: z.string().trim().min(1).max(40).optional(),
});
export type DeviceHeartbeat = z.infer<typeof DeviceHeartbeatSchema>;

/** The answer to a heartbeat: the app shows the school and the machine name in its window. */
export const DeviceStateResponseSchema = z.strictObject({
  deviceId: id,
  name: z.string().min(1),
  room: z.string().min(1).nullable(),
  role: DeviceRoleSchema,
  school: z.strictObject({ id, name: z.string().min(1) }),
  serverNow: z.string().min(1),
});
export type DeviceStateResponse = z.infer<typeof DeviceStateResponseSchema>;

// ---------- lesson material for a school computer (S2.5)

export const ContentManifestFileSchema = z.strictObject({
  /** `<course>/lessons/g10.json`, always with forward slashes. */
  path: z.string().min(1),
  sha256: z.string().length(64),
  size: z.number().int().nonnegative(),
});
export type ContentManifestFile = z.infer<typeof ContentManifestFileSchema>;

export const ContentManifestCourseSchema = z.strictObject({
  id,
  /** Changes whenever any file of the course changes. */
  version: z.string().min(1),
  files: z.array(ContentManifestFileSchema),
});
export type ContentManifestCourse = z.infer<typeof ContentManifestCourseSchema>;

export const ContentManifestSchema = z.strictObject({
  courses: z.array(ContentManifestCourseSchema),
  totalBytes: z.number().int().nonnegative(),
});
export type ContentManifest = z.infer<typeof ContentManifestSchema>;

// ---------- content

export const CourseListResponseSchema = z.strictObject({ courses: z.array(CourseSchema) });
export type CourseListResponse = z.infer<typeof CourseListResponseSchema>;

// ---------- demo

export const DemoResetResponseSchema = z.strictObject({
  ok: z.literal(true),
  students: z.number().int().nonnegative(),
});
export type DemoResetResponse = z.infer<typeof DemoResetResponseSchema>;

// ---------- sessions (teacher) and joining (public)

export const CreateSessionSchema = z.strictObject({
  classId: id,
  lessonId: id,
  /** 1 = real time; 10 = demo speed, one lesson minute in six seconds (STAGE1 S1.8). */
  demoSpeed: z.number().int().positive().max(60).optional(),
  /** Start in the waiting room (stage 9, L7); absent — the lesson goes at once. */
  lobby: z.boolean().optional(),
});
export type CreateSession = z.infer<typeof CreateSessionSchema>;

export const SessionStatusSchema = z.enum(['active', 'postponed', 'ended']);
export type SessionStatus = z.infer<typeof SessionStatusSchema>;

export const SessionSummarySchema = z.strictObject({
  id,
  classId: id,
  lessonId: id,
  lessonTitle: z.string().min(1),
  joinCode: z.string().regex(/^\d{4}$/),
  /** `postponed` (stage 9, L1): put aside by the teacher, to go on from the same place later. */
  status: SessionStatusSchema,
  startedAt: z.string().min(1),
  endedAt: z.string().nullable(),
});
export type SessionSummary = z.infer<typeof SessionSummarySchema>;

export const SessionResponseSchema = z.strictObject({ session: SessionSummarySchema });
export type SessionResponse = z.infer<typeof SessionResponseSchema>;

/** Classes a student can pick on /join, each with its running lesson if any. */
export const JoinClassSchema = z.strictObject({
  id,
  name: z.string().min(1),
  grade: z.number().int().min(1).max(11),
  activeSession: z.strictObject({ id, lessonId: id, lessonTitle: z.string().min(1) }).nullable(),
});
export type JoinClass = z.infer<typeof JoinClassSchema>;

export const JoinClassesResponseSchema = z.strictObject({ classes: z.array(JoinClassSchema) });
export type JoinClassesResponse = z.infer<typeof JoinClassesResponseSchema>;

export const JoinSessionResponseSchema = z.strictObject({
  id,
  lessonId: id,
  status: SessionStatusSchema,
  /** Lesson code, so a student without a token can be sent back to /join. */
  joinCode: z.string(),
  /**
   * The class's year, 1–11 (STAGE10 S8): how hard the warm-up of the waiting room is. Null when
   * the answer comes from a server that does not tell it.
   */
  grade: z.number().int().min(1).max(11).nullable().default(null),
});
export type JoinSessionResponse = z.infer<typeof JoinSessionResponseSchema>;

// ---------- class and student codes (teacher)

export const StudentSchema = z.strictObject({
  id,
  firstName: z.string().min(1),
  lastName: z.string().min(1),
  sortOrder: z.number().int().positive(),
  isActive: z.boolean(),
  codeKind: z.enum(['pics', 'digits']),
  /** Public code: PICS keys in order for `pics`, single digits for `digits`. Stage 1 only (ADR-004). */
  code: z.array(z.string().min(1)).min(1),
});
export type Student = z.infer<typeof StudentSchema>;

export const ClassDetailsResponseSchema = z.strictObject({
  class: ClassSummarySchema,
  students: z.array(StudentSchema),
  /**
   * May this teacher change the class settings here (S1.13)? Only a teacher of the class, and not on
   * a school computer, where the settings come down from the platform and would be overwritten.
   */
  canEditSettings: z.boolean(),
});
export type ClassDetailsResponse = z.infer<typeof ClassDetailsResponseSchema>;

export const StudentCodeResponseSchema = z.strictObject({ student: StudentSchema });
export type StudentCodeResponse = z.infer<typeof StudentCodeResponseSchema>;

const studentName = z.string().trim().min(1).max(60);

/** Adding a pasted roster (S2.2); the text itself is read by `parseRoster` before this. */
export const AddStudentsSchema = z.strictObject({
  students: z
    .array(z.strictObject({ lastName: studentName, firstName: studentName }))
    .min(1)
    .max(MAX_STUDENTS_PER_CLASS),
});
export type AddStudents = z.infer<typeof AddStudentsSchema>;

export const UpdateStudentSchema = z
  .strictObject({ lastName: studentName.optional(), firstName: studentName.optional() })
  .refine((v) => v.lastName !== undefined || v.firstName !== undefined, 'Nothing to change');
export type UpdateStudent = z.infer<typeof UpdateStudentSchema>;

/** Moves a child to another class of the same school (STAGE7 R3). */
export const MoveStudentSchema = z.strictObject({ classId: id });
export type MoveStudent = z.infer<typeof MoveStudentSchema>;
/** The class the child left, and whether they got a new code there (a new card to print). */
export const MoveStudentResponseSchema = ClassDetailsResponseSchema.extend({
  codeChanged: z.boolean(),
});
export type MoveStudentResponse = z.infer<typeof MoveStudentResponseSchema>;

/** Class details plus what the paste did: names already in the class are skipped, not duplicated. */
export const AddStudentsResponseSchema = ClassDetailsResponseSchema.extend({
  added: z.number().int().nonnegative(),
  skipped: z.array(z.string().min(1)),
});
export type AddStudentsResponse = z.infer<typeof AddStudentsResponseSchema>;

// ---------- student login (S1.7)

export const JoinLookupRequestSchema = z.strictObject({ code: z.string().regex(/^\d{4}$/) });
export type JoinLookupRequest = z.infer<typeof JoinLookupRequestSchema>;

export const JoinStudentSchema = z.strictObject({
  id,
  firstName: z.string().min(1),
  lastName: z.string().min(1),
  sortOrder: z.number().int().positive(),
});
export type JoinStudent = z.infer<typeof JoinStudentSchema>;

/** What a student sees after entering the lesson code: the class list and how codes look. */
export const JoinLookupResponseSchema = z.strictObject({
  session: z.strictObject({ id, lessonId: id, lessonTitle: z.string().min(1) }),
  class: z.strictObject({ id, name: z.string().min(1), grade: z.number().int() }),
  codeKind: z.enum(['pics', 'digits']),
  /** The six pictures of the class (PICS keys) for picture codes. */
  codePics: z.array(z.string().min(1)),
  students: z.array(JoinStudentSchema),
});
export type JoinLookupResponse = z.infer<typeof JoinLookupResponseSchema>;

/** What the school calls a classroom computer, "ПК-05" (ADR-014). */
export const PcNameSchema = z.string().trim().min(1).max(20);

/**
 * A student computer in the classroom asks the teacher's computer which lesson to open (stage 3, H2).
 * No lesson code: the room has one lesson at a time. `seatedStudentId` is who sat here last time.
 */
export const JoinRoomResponseSchema = z.strictObject({
  lesson: JoinLookupResponseSchema.extend({ seatedStudentId: id.nullable() }).nullable(),
});
export type JoinRoomResponse = z.infer<typeof JoinRoomResponseSchema>;

/** A screenshot is at most 400 KB of JPEG (CLAUDE.md §3.1); in base64 that is about 546 000 characters. */
export const MAX_SCREENSHOT_BASE64 = 560_000;

/** A classroom computer uploads a photograph of its screen (stage 3, H5). */
export const ScreenshotUploadSchema = z.strictObject({
  jpeg: z.string().min(1).max(MAX_SCREENSHOT_BASE64),
  width: z.number().int().min(1).max(4096),
  height: z.number().int().min(1).max(4096),
  /** `done` — the child's own "Я закончил" in a browser (S1.14); the rest are asked for. */
  reason: z.enum(['manual', 'before_end', 'stage_end', 'done']),
});
export type ScreenshotUpload = z.infer<typeof ScreenshotUploadSchema>;
export const ScreenshotUploadResponseSchema = z.strictObject({ id });
export type ScreenshotUploadResponse = z.infer<typeof ScreenshotUploadResponseSchema>;

export const JoinRequestSchema = z.strictObject({
  sessionId: id,
  studentId: id,
  /** Picture keys in order, or digits. */
  code: z.array(z.string().min(1)).min(1).max(6),
  /** The classroom computer the child logs in at: their seat is remembered (H2). */
  pc: PcNameSchema.optional(),
});
export type JoinRequest = z.infer<typeof JoinRequestSchema>;

export const JoinResponseSchema = z.strictObject({
  /** Secret for the WebSocket; kept in sessionStorage. */
  token: z.string().min(1),
  participantId: id,
  student: JoinStudentSchema,
  session: z.strictObject({ id, lessonId: id }),
});
export type JoinResponse = z.infer<typeof JoinResponseSchema>;

/**
 * The simulator (stage 10, S2): the teacher of the class lets a child of it into their own lesson
 * on a pretend classroom computer, without the child's code — the teacher sees the codes anyway.
 */
export const SimJoinSchema = z.strictObject({
  studentId: id,
  pc: z.string().trim().min(1).max(20),
});
export type SimJoin = z.infer<typeof SimJoinSchema>;
