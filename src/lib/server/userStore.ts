import { ROLES, type Role } from "@/lib/security/permissions";

export interface DemoStaffUser {
  id: string;
  email: string;
  name: string;
  passwordHash: string;
  role: Role;
  createdAt: string;
  updatedAt: string;
}

/**
 * Initial pre-seeded demo staff accounts.
 *
 * Each `passwordHash` is `hashPassword()` of the account's published demo
 * password, derived once and written down. scrypt is slow on purpose and these
 * passwords are constants, so deriving them at runtime bought nothing — and the
 * cost landed in every test file, whose first reset hashed all five. The
 * passwords themselves are not kept here: they are published, and refused for
 * real accounts, in `src/lib/security/publishedPasswords.ts`.
 * `tests/unit/demoSeedPasswordHashes.test.ts` holds which one each account has,
 * and fails if a hash and its password ever disagree.
 *
 * They are who can sign in when there is no database (`src/lib/server/auth.ts`), never in production.
 *
 * Frozen, because that store is rebuilt from it on every test reset: a change made
 * through this export would otherwise outlive the reset meant to undo it.
 */
export const INITIAL_STAFF_USERS: ReadonlyArray<Readonly<DemoStaffUser>> =
  Object.freeze([
    {
      id: "usr-admin-01",
      email: "admin@hopeforstrays.org",
      name: "Dr. Sarah Tan",
      role: ROLES.SUPER_ADMIN,
      passwordHash:
        "91b3ad750575b1795c5ba360c349afac:04a5997160b1a6edc9f9b6f04f379b7676670a685a545bda0e6211fd800f04d442d759a7ec172826ecae6f2f2a8e07e2815a061109b7226d4a2d444689c0ce56",
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
    },
    {
      id: "usr-coord-01",
      email: "coordinator@hopeforstrays.org",
      name: "Priya Devi",
      role: ROLES.VOLUNTEER_COORDINATOR,
      passwordHash:
        "797b92cb058c6a23cff13c567a886e63:d5fedf6158f81e40f9941b5d10817f2c67730afbb93ec17669e06481a03c494267914c0b0a84e44788f499a8a5249b6d9bb04d3b57168a58e91a9ba4f0ce8930",
      createdAt: "2026-01-02T00:00:00.000Z",
      updatedAt: "2026-01-02T00:00:00.000Z",
    },
    {
      id: "usr-animal-01",
      email: "animals@hopeforstrays.org",
      name: "Ahmad Razak",
      role: ROLES.ANIMAL_MANAGER,
      passwordHash:
        "b4fd1b7efba5519cdccb7e6f3a5e048e:04ad4c94d7817ef0a4bb9416ff68200bbad64517f307800c2f5cff21ebe5a57deaf2274f513e24d5c10487692debdcfab8663abde94c89852355de067ee8df5f",
      createdAt: "2026-01-03T00:00:00.000Z",
      updatedAt: "2026-01-03T00:00:00.000Z",
    },
    {
      id: "usr-editor-01",
      email: "content@hopeforstrays.org",
      name: "Mei Ling",
      role: ROLES.CONTENT_EDITOR,
      passwordHash:
        "5c770a0256e4bc8e151d4d549b35e856:7b150159130e73fb33dce700e10029f6315580983db106c59811f815b11438ef431d371f6badd1d3f0822caed08ed965dd7a54de9ba263503e471c8fe85be8f0",
      createdAt: "2026-01-04T00:00:00.000Z",
      updatedAt: "2026-01-04T00:00:00.000Z",
    },
    {
      id: "usr-staff-01",
      email: "staff@hopeforstrays.org",
      name: "Nurul Aina",
      role: ROLES.STAFF,
      passwordHash:
        "9d4b455ee9bc94087c448f7d61b1925e:ce0d57b9302ff00f64eb709adbceaea731f0f1ea76ed225b84b7be263e209c39d26b11e3e62423de1e341545d57b9e78851040590dc970cd2658020cd4950f21",
      createdAt: "2026-01-05T00:00:00.000Z",
      updatedAt: "2026-01-05T00:00:00.000Z",
    },
  ].map((seed) => Object.freeze(seed)));
