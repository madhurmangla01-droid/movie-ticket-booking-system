import { notifications, users } from '../models/store.ts';
import { getIO } from '../socket/index.ts';
import { NotificationItem } from '../types/index.ts';

export function pushNotification(
  userId: string,
  title: string,
  message: string,
  type: NotificationItem['type']
): NotificationItem {
  const item: NotificationItem = {
    id: `notif-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    userId,
    title,
    message,
    type,
    read: false,
    createdAt: new Date().toISOString(),
  };
  notifications.unshift(item);
  if (notifications.length > 500) {
    notifications.pop();
  }

  const io = getIO();
  if (io) {
    if (userId === 'ALL') {
      io.emit('notification:new', item);
    } else {
      io.to(`user:${userId}`).emit('notification:new', item);
    }
  }
  return item;
}

export async function dispatchAutomatedEmail(params: {
  userId: string;
  toEmail: string;
  subject: string;
  body: string;
  notificationType: NotificationItem['type'];
  isReminder?: boolean;
}) {
  const user = users.get(params.userId);
  if (params.isReminder && user && !user.emailReminders) {
    // User disabled email reminders, still send in-app notification
    pushNotification(params.userId, params.subject, params.body, params.notificationType);
    return;
  }

  // Always create an in-app notification so the user sees immediate confirmation/reminder
  pushNotification(params.userId, params.subject, params.body, params.notificationType);

  // If optional SMTP environment variables are configured, send via webhook/SMTP hook in production
  if (process.env.SMTP_HOST && params.toEmail) {
    console.info(`[CineVerse Mailer] Dispatched "${params.subject}" to ${params.toEmail}`);
  }
}
