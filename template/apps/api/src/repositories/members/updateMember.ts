import type { MemberDTO, UpdateMemberRequestBodyDTO } from '@starter/shared/contracts'
import { and, eq, ne, sql, type SQL } from 'drizzle-orm'
import type { Database } from '../../db/client'
import {
  actorUserIdOf,
  throwIfConflictConstraint,
  writeAuditLog,
  type DbExecutor,
} from '../../db/repository-helpers'
import { runAsOwner, withRlsContext, type RlsPrincipal } from '../../db/rls'
import { memberships, users, type CreateUserRowDTO } from '../../db/schema'
import { buildAvatarFields, memberSnapshot, type AuditActor } from '../../db/types'
import { isConstraintError, RepositoryError } from '../../http/errors'
import { hasFullAuthSchema } from './createMember'

export async function assertAnotherOwnerRemains({
  executor,
  organizationId,
  membershipId,
}: {
  executor: DbExecutor
  organizationId: string
  membershipId: string
}): Promise<void> {
  const otherOwner = await executor.query.memberships.findFirst({
    where: and(
      eq(memberships.organizationId, organizationId),
      eq(memberships.role, 'owner'),
      ne(memberships.id, membershipId),
    ),
    columns: { id: true },
  })
  if (!otherOwner) {
    throw new RepositoryError('conflict', 'Organisasi harus tetap punya owner')
  }
}

/** PRIVILEGED OWNER STEP: email uniqueness must see every account, not only org peers. */
async function assertEmailAvailable({
  executor,
  email,
  userId,
}: {
  executor: DbExecutor
  email: string
  userId: string
}): Promise<void> {
  await runAsOwner(executor, async () => {
    const duplicatePublic = await executor.query.users.findFirst({
      where: and(sql`lower(btrim(${users.email})) = ${email}`, ne(users.id, userId)),
      columns: { id: true },
    })
    if (duplicatePublic) {
      throw new RepositoryError('conflict', 'Email sudah terdaftar')
    }

    const duplicateAuthRowList = await executor.execute(sql`
      SELECT id
      FROM auth.users
      WHERE lower(btrim(email)) = ${email}
        AND id <> ${userId}::uuid
      LIMIT 1
    `)
    if (duplicateAuthRowList[0]) {
      throw new RepositoryError('conflict', 'Email sudah terdaftar')
    }
  })
}

const authFullNameMetadataSql = (fullName: string) =>
  sql`raw_user_meta_data = COALESCE(raw_user_meta_data, '{}'::jsonb) || jsonb_build_object('full_name', ${fullName}::text)`

type AuthUserSyncInput = {
  executor: DbExecutor
  userId: string
  email: string | undefined
  password: string | undefined
  fullName: string | undefined
}

/** Full Supabase auth schema: updates users, identities, and revokes sessions on password change. */
async function syncFullAuthSchema({
  executor,
  userId,
  email,
  password,
  fullName,
}: AuthUserSyncInput): Promise<void> {
  const authSetList: SQL[] = [sql`updated_at = now()`]
  if (email !== undefined) {
    authSetList.push(
      sql`email = ${email}, email_confirmed_at = COALESCE(email_confirmed_at, now())`,
    )
  }
  if (password !== undefined) {
    authSetList.push(
      sql`encrypted_password = extensions.crypt(${password}, extensions.gen_salt('bf'))`,
    )
  }
  if (fullName !== undefined) authSetList.push(authFullNameMetadataSql(fullName))
  await executor.execute(
    sql`UPDATE auth.users SET ${sql.join(authSetList, sql`, `)} WHERE id = ${userId}::uuid`,
  )

  if (email !== undefined) {
    await executor.execute(sql`
      UPDATE auth.identities
      SET identity_data = identity_data || jsonb_build_object('email', ${email}::text),
          updated_at = now()
      WHERE user_id = ${userId}::uuid
        AND provider = 'email'
    `)
  }

  if (password !== undefined) {
    const sessionCheckRowList = await executor.execute(sql`
      SELECT to_regclass('auth.sessions') IS NOT NULL AS has_sessions
    `)
    const hasSessions = Boolean(
      (sessionCheckRowList[0] as { has_sessions?: boolean } | undefined)?.has_sessions,
    )
    if (hasSessions) {
      await executor.execute(sql`DELETE FROM auth.sessions WHERE user_id = ${userId}::uuid`)
    }
  }
}

/** Minimal auth schema: only email and metadata columns are available. */
async function syncMinimalAuthSchema({
  executor,
  userId,
  email,
  fullName,
}: AuthUserSyncInput): Promise<void> {
  const authSetList: SQL[] = []
  if (email !== undefined) authSetList.push(sql`email = ${email}`)
  if (fullName !== undefined) authSetList.push(authFullNameMetadataSql(fullName))
  if (authSetList.length > 0) {
    await executor.execute(
      sql`UPDATE auth.users SET ${sql.join(authSetList, sql`, `)} WHERE id = ${userId}::uuid`,
    )
  }
}

/** PRIVILEGED OWNER STEP: sync credentials and metadata into auth.users only. */
async function syncAuthUser(input: AuthUserSyncInput): Promise<void> {
  if (input.email === undefined && input.password === undefined && input.fullName === undefined) {
    return
  }
  await runAsOwner(input.executor, async () => {
    if (await hasFullAuthSchema(input.executor)) {
      await syncFullAuthSchema(input)
    } else {
      await syncMinimalAuthSchema(input)
    }
  })
}

type CurrentMember = {
  id: string
  role: MemberDTO['role']
  userId: string
  user: { email: string; fullName: string | null }
}

type UpdatedProfileRow = {
  email: string
  fullName: string | null
  avatarPreset: string | null
  avatarObjectKey: string | null
}

function buildUpdatedMember({
  current,
  organizationId,
  updatedRole,
  profile,
  normalizedEmail,
  trimmedFullName,
}: {
  current: CurrentMember
  organizationId: string
  updatedRole: MemberDTO['role']
  profile: UpdatedProfileRow | undefined
  normalizedEmail: string | undefined
  trimmedFullName: string | undefined
}): MemberDTO {
  return {
    id: current.id,
    organizationId,
    userId: current.userId,
    role: updatedRole,
    email: profile?.email ?? normalizedEmail ?? current.user.email,
    fullName:
      profile?.fullName !== undefined
        ? profile.fullName
        : (trimmedFullName ?? current.user.fullName),
    ...buildAvatarFields({
      avatarPreset: profile?.avatarPreset,
      avatarObjectKey: profile?.avatarObjectKey,
      organizationId,
      userId: current.userId,
    }),
  }
}

/** Updates a member's role, profile, and auth credentials while preserving at least one owner. */
export async function updateMember({
  db,
  principal,
  organizationId,
  memberId,
  input,
  actor,
}: {
  db: Database
  principal: RlsPrincipal
  organizationId: string
  memberId: string
  input: UpdateMemberRequestBodyDTO
  actor?: AuditActor | undefined
}): Promise<MemberDTO | null> {
  const actorUserId = actorUserIdOf({ actor, fallbackUserId: principal.userId })
  return withRlsContext(db, principal, async (tx) => {
    const current = await tx.query.memberships.findFirst({
      where: and(eq(memberships.organizationId, organizationId), eq(memberships.id, memberId)),
      columns: {
        id: true,
        role: true,
        userId: true,
      },
      with: {
        user: {
          columns: {
            email: true,
            fullName: true,
          },
        },
      },
    })
    if (!current?.user) return null

    if (current.role === 'owner' && input.role !== undefined && input.role !== 'owner') {
      await assertAnotherOwnerRemains({
        executor: tx,
        organizationId,
        membershipId: current.id,
      })
    }

    const normalizedEmail = input.email?.trim().toLowerCase()
    const trimmedFullName = input.fullName?.trim()

    if (normalizedEmail !== undefined) {
      await assertEmailAvailable({ executor: tx, email: normalizedEmail, userId: current.userId })
    }

    try {
      let updatedRole = current.role
      const updatedMembershipList = await tx
        .update(memberships)
        .set({
          ...(input.role !== undefined && input.role !== current.role ? { role: input.role } : {}),
          updatedBy: actorUserId,
        })
        .where(and(eq(memberships.organizationId, organizationId), eq(memberships.id, memberId)))
        .returning({ role: memberships.role })
      if (updatedMembershipList[0]) updatedRole = updatedMembershipList[0].role

      const userUpdatePayload: Partial<CreateUserRowDTO> = {
        updatedBy: actorUserId,
      }
      if (trimmedFullName !== undefined) userUpdatePayload.fullName = trimmedFullName
      if (normalizedEmail !== undefined) userUpdatePayload.email = normalizedEmail

      await tx.update(users).set(userUpdatePayload).where(eq(users.id, current.userId))

      // PRIVILEGED OWNER STEP: sync credentials and metadata into auth.users only.
      await syncAuthUser({
        executor: tx,
        userId: current.userId,
        email: normalizedEmail,
        password: input.password,
        fullName: trimmedFullName,
      })

      const profile = await tx.query.users.findFirst({
        where: eq(users.id, current.userId),
        columns: {
          email: true,
          fullName: true,
          avatarPreset: true,
          avatarObjectKey: true,
        },
      })

      const updated = buildUpdatedMember({
        current,
        organizationId,
        updatedRole,
        profile,
        normalizedEmail,
        trimmedFullName,
      })

      await writeAuditLog({
        executor: tx,
        organizationId,
        actor,
        action: 'update',
        entityType: 'member',
        entityId: current.id,
        beforeData: memberSnapshot({
          id: current.id,
          organizationId,
          userId: current.userId,
          email: current.user.email,
          fullName: current.user.fullName,
          role: current.role,
        }),
        afterData: memberSnapshot(updated),
        metadata: input.password !== undefined ? { passwordChanged: true } : null,
      })

      return updated
    } catch (error) {
      if (isConstraintError(error, '23505')) {
        throw new RepositoryError('conflict', 'Email sudah terdaftar')
      }
      return throwIfConflictConstraint({ error, message: 'Pengguna gagal diperbarui' })
    }
  })
}
