import { Response } from 'express';
import { Prisma } from '@prisma/client';
import { AuthRequest } from '../middleware/auth';
import { prisma } from '../app';

/** 修改紀錄（店長）：可依對象、人員、動作、日期、關鍵字篩選，分頁 */
export async function listAudit(req: AuthRequest, res: Response) {
  const q = req.query;
  const where: Prisma.AuditLogWhereInput = { storeId: req.userId! };
  if (q.entity) where.entity = String(q.entity);
  if (q.entityId) where.entityId = String(q.entityId);
  if (q.userId) where.userId = String(q.userId);
  if (q.action) where.action = String(q.action);
  if (q.from || q.to) where.createdAt = { gte: q.from ? new Date(String(q.from)) : undefined, lt: q.to ? new Date(String(q.to)) : undefined };
  if (q.q) where.OR = [{ label: { contains: String(q.q), mode: 'insensitive' } }, { userName: { contains: String(q.q) } }];
  const page = Math.max(1, Number(q.page) || 1);
  const size = Math.min(100, Math.max(10, Number(q.size) || 50));
  const [items, total] = await Promise.all([
    prisma.auditLog.findMany({ where, orderBy: { createdAt: 'desc' }, skip: (page - 1) * size, take: size }),
    prisma.auditLog.count({ where }),
  ]);
  res.json({ items, total, page, size });
}
