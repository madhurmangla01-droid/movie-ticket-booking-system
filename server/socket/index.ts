import { Server as HttpServer } from 'node:http';
import { Server as SocketIOServer } from 'socket.io';
import { chatMessages, screenings, seatHolds } from '../models/store.ts';
import { Booking, ChatMessage } from '../types/index.ts';

let ioInstance: SocketIOServer | null = null;
const connectedSockets = new Set<string>();

export function getIO(): SocketIOServer | null {
  return ioInstance;
}

export function getOnlineUsersCount(): number {
  return Math.max(1, connectedSockets.size);
}

export function getScreeningSeatSnapshot(screeningId: string) {
  const screening = screenings.find((s) => s.id === screeningId);
  if (!screening) return null;

  const now = Date.now();
  const heldSeats: Record<string, { userId: string; expiresAt: number }> = {};
  for (const [holdId, hold] of seatHolds.entries()) {
    if (hold.expiresAt <= now) {
      seatHolds.delete(holdId);
      continue;
    }
    if (hold.screeningId === screeningId) {
      for (const seatId of hold.seats) {
        heldSeats[seatId] = { userId: hold.userId, expiresAt: hold.expiresAt };
      }
    }
  }

  const totalBookable = screening.seatLayout.length - screening.unavailableSeats.length;
  const occupiedCount =
    screening.bookedSeats.length + Object.keys(heldSeats).length;
  const availableCount = Math.max(0, totalBookable - occupiedCount);

  return {
    screeningId,
    bookedSeats: screening.bookedSeats,
    unavailableSeats: screening.unavailableSeats,
    heldSeats,
    availableCount,
    totalSeats: totalBookable,
  };
}

export function broadcastSeatUpdate(screeningId: string) {
  if (!ioInstance) return;
  const snapshot = getScreeningSeatSnapshot(screeningId);
  if (!snapshot) return;
  ioInstance.to(`screening:${screeningId}`).emit('seat:updated', snapshot);
  ioInstance.to('admin:control').emit('admin:seat_monitor', snapshot);
  if (snapshot.availableCount > 0 && snapshot.availableCount <= 10) {
    ioInstance.to(`screening:${screeningId}`).emit('seats:low_alert', {
      screeningId,
      availableCount: snapshot.availableCount,
    });
  }
}

export function broadcastAdminBookingEvent(booking: Booking, eventType: 'confirmed' | 'cancelled' | 'rescheduled' | 'refunded') {
  if (!ioInstance) return;
  ioInstance.to('admin:control').emit('admin:booking_feed', {
    eventType,
    booking,
    timestamp: new Date().toISOString(),
  });
}

export function initSocketIO(httpServer: HttpServer): SocketIOServer {
  const io = new SocketIOServer(httpServer, {
    cors: {
      origin: true,
      credentials: true,
    },
  });

  ioInstance = io;

  const roomUsers = new Map<string, Set<string>>(); // chatRoom -> Set<socket.id>

  io.on('connection', (socket) => {
    connectedSockets.add(socket.id);
    io.to('admin:control').emit('platform:online_count', { count: connectedSockets.size });

    socket.on('user:identify', (userId: string) => {
      if (typeof userId === 'string' && userId.length > 0 && userId.length <= 128) {
        socket.join(`user:${userId}`);
      }
    });

    socket.on('admin:join', () => {
      socket.join('admin:control');
      socket.emit('platform:online_count', { count: connectedSockets.size });
    });

    socket.on('screening:join', (screeningId: string) => {
      if (typeof screeningId !== 'string') return;
      socket.join(`screening:${screeningId}`);
      const snapshot = getScreeningSeatSnapshot(screeningId);
      if (snapshot) {
        socket.emit('seat:updated', snapshot);
      }
    });

    socket.on('screening:leave', (screeningId: string) => {
      if (typeof screeningId !== 'string') return;
      socket.leave(`screening:${screeningId}`);
    });

    socket.on('chat:join', (payload: { screeningId: string; userName?: string }) => {
      const screeningId = payload?.screeningId;
      if (typeof screeningId !== 'string') return;
      const room = `chat:${screeningId}`;
      socket.join(room);
      if (!roomUsers.has(room)) roomUsers.set(room, new Set());
      roomUsers.get(room)!.add(socket.id);

      const history = chatMessages.get(screeningId) || [];
      socket.emit('chat:history', history.slice(-60));
      io.to(room).emit('chat:presence', {
        screeningId,
        onlineCount: roomUsers.get(room)!.size,
      });
    });

    socket.on('chat:leave', (screeningId: string) => {
      if (typeof screeningId !== 'string') return;
      const room = `chat:${screeningId}`;
      socket.leave(room);
      const set = roomUsers.get(room);
      if (set) {
        set.delete(socket.id);
        io.to(room).emit('chat:presence', {
          screeningId,
          onlineCount: set.size,
        });
      }
    });

    socket.on(
      'chat:message',
      (payload: {
        screeningId: string;
        userId: string;
        userName: string;
        text: string;
        isAdmin?: boolean;
      }) => {
        if (!payload?.screeningId || !payload?.text?.trim()) return;
        const msg: ChatMessage = {
          id: `msg-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          screeningId: payload.screeningId,
          userId: payload.userId || 'guest',
          userName: (payload.userName || 'Movie Fan').slice(0, 50),
          text: payload.text.trim().slice(0, 500),
          isAdmin: Boolean(payload.isAdmin),
          createdAt: new Date().toISOString(),
        };
        const list = chatMessages.get(payload.screeningId) || [];
        list.push(msg);
        if (list.length > 200) list.shift();
        chatMessages.set(payload.screeningId, list);
        io.to(`chat:${payload.screeningId}`).emit('chat:message', msg);
      }
    );

    socket.on(
      'chat:typing',
      (payload: { screeningId: string; userName: string; isTyping: boolean }) => {
        if (!payload?.screeningId || !payload?.userName) return;
        socket.to(`chat:${payload.screeningId}`).emit('chat:typing', {
          userName: payload.userName.slice(0, 50),
          isTyping: Boolean(payload.isTyping),
        });
      }
    );

    socket.on('disconnect', () => {
      connectedSockets.delete(socket.id);
      io.to('admin:control').emit('platform:online_count', { count: connectedSockets.size });
      for (const [room, set] of roomUsers.entries()) {
        if (set.has(socket.id)) {
          set.delete(socket.id);
          const screeningId = room.replace('chat:', '');
          io.to(room).emit('chat:presence', {
            screeningId,
            onlineCount: set.size,
          });
        }
      }
    });
  });

  return io;
}
