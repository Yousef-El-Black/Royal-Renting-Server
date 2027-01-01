import { desc } from "drizzle-orm";
import { Request, Response } from "express";
import { z } from "zod";
import { count, find, pageOf, update } from "../db/queries";
import NotificationsTable from "../models/notifications.model";
import { objectId } from "../utils/objectId";

const PAGE_SIZE = 20;

export const getMyNotificationsQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
});

// Get My Notifications Controller
export const getMyNotificationsController = async (
  req: Request,
  res: Response,
) => {
  const { page } = getMyNotificationsQuery.parse(req.query);
  const mine = { guestId: req.guest!._id, inApp: true };
  const [unread, total, notifications] = await Promise.all([
    count(NotificationsTable, { ...mine, readAt: null }),
    count(NotificationsTable, mine),
    find(NotificationsTable, mine, {
      orderBy: [desc(NotificationsTable._id)],
      ...pageOf(page, PAGE_SIZE),
    }),
  ]);
  res.json({
    unread,
    total,
    page,
    pages: Math.ceil(total / PAGE_SIZE),
    notifications: notifications.map((item) => ({
      _id: item._id,
      key: item.key,
      title: item.title,
      body: item.body,
      opens: { screen: item.opens.screen, id: item.opens.id ?? null },
      read: Boolean(item.readAt),
      createdAt: item.createdAt,
    })),
  });
};

export const readNotificationsBody = z.object({
  ids: z.array(objectId).max(100).optional(),
});

// Mark Notifications as Read Controller (all of them, or the ones in "ids")
export const readNotificationsController = async (
  req: Request,
  res: Response,
) => {
  const { ids } = readNotificationsBody.parse(req.body ?? {});
  await update(
    NotificationsTable,
    { guestId: req.guest!._id, readAt: null, ...(ids && { _id: ids }) },
    { readAt: new Date() },
  );
  res.json({ message: "Marked as read" });
};
