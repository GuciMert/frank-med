import { FastifyInstance } from 'fastify';
import { db, schema } from '../db/index.js';
import { eq, desc, and, gte } from 'drizzle-orm';
import { nanoid } from 'nanoid';

export async function logAuditEvent(
  userId: string | null,
  action: string,
  entityType: string,
  entityId: string | null,
  oldValue: any | null,
  newValue: any | null,
  request?: any
) {
  try {
    await db.insert(schema.auditLogs).values({
      id: nanoid(),
      userId,
      action,
      entityType,
      entityId,
      oldValue: oldValue ? JSON.stringify(oldValue) : null,
      newValue: newValue ? JSON.stringify(newValue) : null,
      ipAddress: request?.ip || null,
      userAgent: request?.headers?.['user-agent'] || null,
      createdAt: new Date().toISOString(),
    });
  } catch (error) {
    console.error('Failed to log audit event:', error);
  }
}

export default async function auditRoutes(fastify: FastifyInstance) {
  // Get audit logs (admin/doctor only)
  fastify.get<{
    Querystring: {
      entityType?: string;
      entityId?: string;
      userId?: string;
      action?: string;
      days?: string;
      limit?: string;
    };
  }>('/audit-logs', {
    onRequest: [fastify.authenticate],
  }, async (request, reply) => {
    const user = request.user;

    // Check if user has permission
    if (!user.roles.includes('doctor') && !user.roles.includes('pharmacist')) {
      return reply.status(403).send({ error: 'Insufficient permissions', message: "You don't have access to this." });
    }

    const { entityType, entityId, userId, action, days = '30', limit = '100' } = request.query;
    const daysNum = parseInt(days, 10);
    const limitNum = parseInt(limit, 10);

    const startDate = new Date();
    startDate.setDate(startDate.getDate() - daysNum);

    let query = db.select({
      id: schema.auditLogs.id,
      action: schema.auditLogs.action,
      entityType: schema.auditLogs.entityType,
      entityId: schema.auditLogs.entityId,
      oldValue: schema.auditLogs.oldValue,
      newValue: schema.auditLogs.newValue,
      createdAt: schema.auditLogs.createdAt,
      userName: schema.users.fullName,
      userEmail: schema.users.email,
    })
      .from(schema.auditLogs)
      .leftJoin(schema.users, eq(schema.auditLogs.userId, schema.users.id))
      .where(gte(schema.auditLogs.createdAt, startDate.toISOString()))
      .orderBy(desc(schema.auditLogs.createdAt))
      .limit(limitNum);

    const logs = await query;

    // Filter in memory for additional filters
    let filtered = logs;
    if (entityType) {
      filtered = filtered.filter(l => l.entityType === entityType);
    }
    if (entityId) {
      filtered = filtered.filter(l => l.entityId === entityId);
    }
    if (action) {
      filtered = filtered.filter(l => l.action === action);
    }

    // Parse JSON values
    const formatted = filtered.map(log => ({
      ...log,
      oldValue: log.oldValue ? JSON.parse(log.oldValue) : null,
      newValue: log.newValue ? JSON.parse(log.newValue) : null,
    }));

    return {
      logs: formatted,
      total: formatted.length,
    };
  });

  // Get audit logs for a specific entity
  fastify.get<{
    Params: { entityType: string; entityId: string };
  }>('/audit-logs/:entityType/:entityId', {
    onRequest: [fastify.authenticate],
  }, async (request, reply) => {
    const { entityType, entityId } = request.params;

    if (!request.user.roles.includes('doctor') && !request.user.roles.includes('pharmacist')) {
      return reply.status(403).send({ error: 'Insufficient permissions', message: "You don't have access to this." });
    }

    const logs = await db.select({
      id: schema.auditLogs.id,
      action: schema.auditLogs.action,
      oldValue: schema.auditLogs.oldValue,
      newValue: schema.auditLogs.newValue,
      createdAt: schema.auditLogs.createdAt,
      userName: schema.users.fullName,
    })
      .from(schema.auditLogs)
      .leftJoin(schema.users, eq(schema.auditLogs.userId, schema.users.id))
      .where(
        and(
          eq(schema.auditLogs.entityType, entityType),
          eq(schema.auditLogs.entityId, entityId)
        )
      )
      .orderBy(desc(schema.auditLogs.createdAt));

    const formatted = logs.map(log => ({
      ...log,
      oldValue: log.oldValue ? JSON.parse(log.oldValue) : null,
      newValue: log.newValue ? JSON.parse(log.newValue) : null,
    }));

    return { logs: formatted };
  });
}
