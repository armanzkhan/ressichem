import { getAuthHeaders, getAuthToken } from "@/lib/auth";
import { getBackendUrl } from "@/lib/getBackendUrl";
import { jwtDecode } from "jwt-decode";

export type ChatContact = {
  userId: string;
  mongoId?: string | null;
  email: string;
  name: string;
  role?: string;
  department?: string;
  phone?: string;
  avatarUrl?: string;
  isAiBot?: boolean;
};

export type ChatConversation = {
  _id: string;
  type: "direct" | "group" | "ai_bot";
  name: string;
  description?: string;
  participants: {
    userId: string;
    mongoId?: string | null;
    name?: string;
    email?: string;
    role?: string;
    membership?: "admin" | "member";
  }[];
  participantUserIds: string[];
  externalContacts?: { phone: string; name: string }[];
  lastMessage?: {
    text?: string;
    senderUserId?: string;
    senderName?: string;
    at?: string;
  } | null;
  createdBy?: string;
  removed?: boolean;
  unreadCount?: number;
  updatedAt?: string;
  createdAt?: string;
};

export type ChatAttachment = {
  url: string;
  name?: string;
  mimeType?: string;
  size?: number;
  kind?: "image" | "video" | "audio" | "document" | string;
};

export type ChatMessage = {
  _id: string;
  conversationId: string;
  senderUserId: string;
  senderName: string;
  senderEmail?: string;
  text: string;
  messageType?: "text" | "system" | "ai" | "image" | "video" | "audio" | "document";
  attachment?: ChatAttachment | null;
  replyTo?: string | null;
  replyQuote?: {
    _id: string;
    senderUserId: string;
    senderName: string;
    text: string;
  } | null;
  mentions?: { userId: string; name: string }[];
  deliveredTo?: { userId: string; deliveredAt?: string }[];
  readBy?: { userId: string; readAt?: string }[];
  receiptStatus?: "sent" | "delivered" | "read" | null;
  whatsappStatus?: "" | "sent" | "failed" | "received" | string;
  whatsappError?: string;
  createdAt: string;
};

export function getChatViewerIds(): string[] {
  if (typeof window === "undefined") return [];
  const ids = new Set<string>();
  const stored = localStorage.getItem("userId");
  if (stored) ids.add(stored);
  const token = getAuthToken();
  if (token) {
    try {
      const decoded = jwtDecode<{ user_id?: string; _id?: string }>(token);
      if (decoded.user_id) ids.add(String(decoded.user_id));
      if (decoded._id) ids.add(String(decoded._id));
    } catch {
      /* ignore */
    }
  }
  return [...ids];
}

export function isOwnChatMessage(message: ChatMessage): boolean {
  const ids = getChatViewerIds();
  return ids.includes(message.senderUserId);
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const apiBase = getBackendUrl();
  const res = await fetch(`${apiBase}${path}`, {
    ...options,
    headers: {
      ...getAuthHeaders(),
      "x-company-id":
        (typeof window !== "undefined" && localStorage.getItem("company_id")) || "RESSICHEM",
      ...(options.headers || {}),
    },
    cache: "no-store",
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((json as { message?: string })?.message || `Request failed (${res.status})`);
  }
  return json as T;
}

export const chatApi = {
  listContacts: (search?: string) => {
    const q = search ? `?search=${encodeURIComponent(search)}` : "";
    return request<{ success: boolean; data: ChatContact[] }>(`/api/chat/contacts${q}`);
  },
  listConversations: () =>
    request<{ success: boolean; data: ChatConversation[] }>("/api/chat/conversations"),
  openDirect: (userId: string) =>
    request<{ success: boolean; data: ChatConversation }>("/api/chat/conversations/direct", {
      method: "POST",
      body: JSON.stringify({ userId }),
    }),
  openWhatsApp: (phone: string, name?: string) =>
    request<{ success: boolean; data: ChatConversation }>("/api/chat/conversations/direct", {
      method: "POST",
      body: JSON.stringify({ phone, name: name || "" }),
    }),
  createGroup: (body: { name: string; userIds: string[]; phones?: string[]; description?: string }) =>
    request<{ success: boolean; data: ChatConversation }>("/api/chat/conversations/group", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  listMessages: (conversationId: string) =>
    request<{ success: boolean; data: ChatMessage[]; conversation: ChatConversation }>(
      `/api/chat/conversations/${conversationId}/messages`
    ),
  sendMessage: (
    conversationId: string,
    text: string,
    options?: { replyTo?: string; file?: File | Blob; fileName?: string }
  ) => {
    if (options?.file) {
      const apiBase = getBackendUrl();
      const form = new FormData();
      const blob = options.file;
      const name =
        options.fileName ||
        (blob instanceof File ? blob.name : `voice-${Date.now()}.webm`);
      const mime = (blob.type || "").toLowerCase();
      const autoCaption = mime.startsWith("image/")
        ? "📷 Photo"
        : mime.startsWith("video/")
          ? "🎥 Video"
          : mime.startsWith("audio/")
            ? "🎵 Audio"
            : `📄 ${name}`;
      // Always send text so older backends / proxies that drop multipart still get a body field
      form.append("text", text.trim() || autoCaption);
      if (options.replyTo) form.append("replyTo", options.replyTo);
      form.append("file", blob, name);
      const headers = getAuthHeaders();
      delete headers["Content-Type"]; // let browser set multipart boundary
      return fetch(`${apiBase}/api/chat/conversations/${conversationId}/messages`, {
        method: "POST",
        headers: {
          ...headers,
          "x-company-id":
            (typeof window !== "undefined" && localStorage.getItem("company_id")) || "RESSICHEM",
        },
        body: form,
        cache: "no-store",
      }).then(async (res) => {
        const json = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error((json as { message?: string })?.message || `Request failed (${res.status})`);
        }
        return json as { success: boolean; data: ChatMessage };
      });
    }
    return request<{ success: boolean; data: ChatMessage }>(
      `/api/chat/conversations/${conversationId}/messages`,
      { method: "POST", body: JSON.stringify({ text, replyTo: options?.replyTo || null }) }
    );
  },
  markDelivered: (conversationId: string, messageId: string, options?: { read?: boolean }) =>
    request<{ success: boolean; data: ChatMessage }>(
      `/api/chat/conversations/${conversationId}/messages/${messageId}/delivered`,
      { method: "POST", body: JSON.stringify({ read: !!options?.read }) }
    ),
  markRead: (conversationId: string) =>
    request<{ success: boolean; data: ChatConversation }>(
      `/api/chat/conversations/${conversationId}/read`,
      { method: "POST", body: JSON.stringify({}) }
    ),
  updateGroup: (conversationId: string, body: { name?: string; description?: string }) =>
    request<{ success: boolean; data: ChatConversation }>(`/api/chat/conversations/${conversationId}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
  addMembers: (conversationId: string, userIds: string[], phones: string[] = []) =>
    request<{ success: boolean; data: ChatConversation }>(`/api/chat/conversations/${conversationId}/members`, {
      method: "POST",
      body: JSON.stringify({ userIds, phones }),
    }),
  removeMember: (conversationId: string, userId: string) =>
    request<{ success: boolean; data: ChatConversation }>(
      `/api/chat/conversations/${conversationId}/members/${encodeURIComponent(userId)}`,
      { method: "DELETE" }
    ),
  setGroupAdmin: (conversationId: string, userId: string, membership: "admin" | "member") =>
    request<{ success: boolean; data: ChatConversation }>(`/api/chat/conversations/${conversationId}/admins`, {
      method: "POST",
      body: JSON.stringify({ userId, membership }),
    }),
  leaveGroup: (conversationId: string) =>
    request<{ success: boolean }>(`/api/chat/conversations/${conversationId}/leave`, {
      method: "POST",
      body: JSON.stringify({}),
    }),
  deleteConversation: (conversationId: string) =>
    request<{ success: boolean }>(`/api/chat/conversations/${conversationId}`, {
      method: "DELETE",
    }),
  whatsappSession: () =>
    request<{ success: boolean; data: { linked: boolean; status: string; qr: string; phone: string } }>(
      "/api/whatsapp/session"
    ),
};
