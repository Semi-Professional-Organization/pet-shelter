import { describe, expect, it, vi } from "vitest";
import { Children, isValidElement, type ReactElement, type ReactNode } from "react";
import AdminPetsPage from "@/app/admin/pets/page";
import { PetDataTable } from "@/components/admin/PetDataTable";
import { ROLES, type Role } from "@/lib/security/permissions";
import { findMemberRow, signInAs } from "../setup/authSession";

/**
 * The member lookup `getVerifiedSession` makes on every guarded call, answered with the row of
 * the identity the test signed in as. Everything else is the real offline client.
 */
const memberLookup = vi.hoisted(() => ({
  findUnique: vi.fn((args?: { where?: { id?: string } }) => findMemberRow(args)),
}));

vi.mock("@/lib/server/prisma", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/server/prisma")>();
  const prisma = new Proxy(actual.prisma, {
    get: (target, key) => (key === "user" ? memberLookup : Reflect.get(target, key)),
  });
  return { ...actual, prisma, default: prisma };
});

/** The first `PetDataTable` element in what the page returned. */
function findTable(node: ReactNode): ReactElement<{ canEmailSponsors: boolean }> | undefined {
  for (const child of Children.toArray(node)) {
    if (!isValidElement<{ children?: ReactNode; canEmailSponsors: boolean }>(child)) continue;
    if (child.type === PetDataTable) return child;
    const nested = findTable(child.props.children);
    if (nested) return nested;
  }
}

describe("the pets page tells the form who may email sponsors (#274)", () => {
  it.each<[Role, boolean]>([
    [ROLES.SUPER_ADMIN, true],
    [ROLES.ANIMAL_MANAGER, false],
  ])("for %s: %s", async (role, expected) => {
    await signInAs(role);

    expect(findTable(await AdminPetsPage())?.props.canEmailSponsors).toBe(expected);
  });
});
