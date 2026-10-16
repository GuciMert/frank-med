import { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import { db, schema } from '../db/index.js';
import { eq, sql } from 'drizzle-orm';
import { lockedForMinutes, recordFailure, clearFailures } from '../lib/login-throttle.js';
import bcrypt from 'bcryptjs';
import { nanoid } from 'nanoid';
import { loginSchema, registerSchema } from '@frank-med/shared';

export async function authRoutes(fastify: FastifyInstance) {
  // Login
  fastify.post('/login', async (request: FastifyRequest, reply: FastifyReply) => {
    const body = loginSchema.parse(request.body);
    const ip = request.ip;

    const waitMinutes = lockedForMinutes(ip, body.email);
    if (waitMinutes > 0) {
      return reply.status(429).send({
        error: 'Too many attempts',
        message: `Too many wrong passwords. Please wait ${waitMinutes} minute${waitMinutes === 1 ? '' : 's'} and try again.`,
      });
    }

    // Emails are stored as typed by older versions, so compare case-insensitively
    const users = await db
      .select()
      .from(schema.users)
      .where(sql`lower(${schema.users.email}) = ${body.email}`);
    const user = users[0];

    const validPassword = user ? await bcrypt.compare(body.password, user.passwordHash) : false;
    if (!user || !validPassword) {
      recordFailure(ip, body.email);
      return reply.status(401).send({
        error: 'Invalid credentials',
        message: "That email and password don't match. Please check them and try again.",
      });
    }

    if (!user.isActive) {
      return reply.status(401).send({
        error: 'Account is disabled',
        message: 'This account has been switched off. Please contact your doctor or the clinic.',
      });
    }

    clearFailures(ip, body.email);

    // Get user roles
    const userRoles = await db
      .select({ roleName: schema.roles.name })
      .from(schema.userRoles)
      .innerJoin(schema.roles, eq(schema.userRoles.roleId, schema.roles.id))
      .where(eq(schema.userRoles.userId, user.id));

    const roles = userRoles.map((r) => r.roleName);

    // Generate JWT
    const token = fastify.jwt.sign(
      {
        id: user.id,
        email: user.email,
        fullName: user.fullName,
        roles,
      },
      { expiresIn: '24h' }
    );

    return {
      token,
      expiresIn: 86400,
      user: {
        id: user.id,
        email: user.email,
        fullName: user.fullName,
        phone: user.phone,
        roles,
      },
    };
  });

  // Register (for caregivers self-registration)
  fastify.post('/register', async (request: FastifyRequest, reply: FastifyReply) => {
    const body = registerSchema.parse(request.body);

    // Check if email exists
    const existingUsers = await db
      .select()
      .from(schema.users)
      .where(sql`lower(${schema.users.email}) = ${body.email}`);

    if (existingUsers.length > 0) {
      return reply.status(400).send({ error: 'There is already an account with this email address.' });
    }

    // Hash password
    const passwordHash = await bcrypt.hash(body.password, 10);
    const now = new Date().toISOString();
    const userId = nanoid();

    // Create user
    await db.insert(schema.users).values({
      id: userId,
      email: body.email,
      passwordHash,
      fullName: body.fullName,
      phone: body.phone,
      isActive: true,
      createdAt: now,
      updatedAt: now,
    });

    // Assign caregiver role by default
    const caregiverRoles = await db
      .select()
      .from(schema.roles)
      .where(eq(schema.roles.name, 'caregiver'));
    const caregiverRole = caregiverRoles[0];

    if (caregiverRole) {
      await db.insert(schema.userRoles).values({
        userId,
        roleId: caregiverRole.id,
      });
    }

    // Create notification preferences
    await db.insert(schema.notificationPreferences).values({
      id: nanoid(),
      userId,
      enableWebPush: true,
      enableEmail: true,
      enableSms: false,
      updatedAt: now,
    });

    return reply.status(201).send({
      success: true,
      message: 'Account created successfully',
    });
  });

  // Get current user
  fastify.get('/me', {
    onRequest: [(fastify as any).authenticate],
  }, async (request: FastifyRequest, reply: FastifyReply) => {
    const tokenUser = (request as any).user;

    // Read fresh from the database: the token still holds the old name after a profile edit
    const [dbUser] = await db.select().from(schema.users).where(eq(schema.users.id, tokenUser.id));
    if (!dbUser || !dbUser.isActive) {
      return reply.status(401).send({ error: 'Unauthorized', message: 'Please sign in again.' });
    }

    const [patient] = await db
      .select()
      .from(schema.patients)
      .where(eq(schema.patients.userId, tokenUser.id));

    return {
      id: dbUser.id,
      email: dbUser.email,
      fullName: dbUser.fullName,
      phone: dbUser.phone,
      roles: (request as any).user.roles,
      patientId: patient?.id ?? null,
    };
  });

  // Update current user's profile
  fastify.patch('/me', {
    onRequest: [(fastify as any).authenticate],
  }, async (request: FastifyRequest<{
    Body: {
      fullName?: string;
      phone?: string;
      currentPassword?: string;
      newPassword?: string;
    };
  }>, reply: FastifyReply) => {
    const user = (request as any).user;
    const { fullName, phone, currentPassword, newPassword } = request.body;

    const now = new Date().toISOString();
    const updates: any = { updatedAt: now };

    if (fullName !== undefined) {
      if (typeof fullName !== 'string' || fullName.trim().length < 2) {
        return reply.status(400).send({ error: 'Please enter a name with at least 2 letters.' });
      }
      updates.fullName = fullName.trim();
    }
    // An empty string clears the phone number
    if (phone !== undefined) updates.phone = typeof phone === 'string' && phone.trim() ? phone.trim() : null;

    // Password change
    if (newPassword) {
      if (newPassword.length < 8) {
        return reply.status(400).send({ error: 'New password must be at least 8 characters', message: 'Your new password needs at least 8 characters.' });
      }
      if (!currentPassword) {
        return reply.status(400).send({ error: 'Current password required to change password', message: 'Please enter your current password too.' });
      }

      // Verify current password
      const users = await db.select().from(schema.users).where(eq(schema.users.id, user.id));
      const dbUser = users[0];
      if (!dbUser) {
        return reply.status(404).send({ error: 'User not found', message: "We couldn't find your account. Please sign in again." });
      }

      const validPassword = await bcrypt.compare(currentPassword, dbUser.passwordHash);
      if (!validPassword) {
        // 400, not 401: a wrong old password shouldn't sign the person out
        return reply.status(400).send({ error: 'Your current password is not right. Please try again.' });
      }

      updates.passwordHash = await bcrypt.hash(newPassword, 10);
    }

    await db.update(schema.users).set(updates).where(eq(schema.users.id, user.id));

    return { success: true, message: 'Profile updated' };
  });

  // Logout (client-side token removal, but we can track it)
  fastify.post('/logout', {
    onRequest: [(fastify as any).authenticate],
  }, async () => {
    return { success: true, message: 'Logged out successfully' };
  });
}
