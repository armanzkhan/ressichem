"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  MessageCircle,
  Plus,
  Search,
  Send,
  Users,
  X,
  ArrowLeft,
  Bot,
  CornerUpLeft,
  Check,
  CheckCheck,
  Paperclip,
  Image as ImageIcon,
  FileText,
  Camera,
  Mic,
  Phone,
  MoreVertical,
  Trash2,
  LogOut,
  Smile,
  Square,
  Download,
} from "lucide-react";
import {
  chatApi,
  getChatViewerIds,
  isOwnChatMessage,
  type ChatContact,
  type ChatConversation,
  type ChatMessage,
} from "@/lib/chatApi";
import { getAuthToken } from "@/lib/auth";
import { isJwtValid } from "@/lib/portalSession";
import { getBackendUrl } from "@/lib/getBackendUrl";
import { assistantConfig } from "@/lib/ressichemAssistantConfig";
import realtimeNotificationService from "@/services/realtimeNotificationService";
import { VoiceCallHost, type VoiceCallHandle } from "@/components/chat/VoiceCall";

type View = "list" | "chat" | "new" | "group" | "info" | "addMembers";

const QUICK_EMOJIS = ["😀", "😂", "😍", "👍", "🙏", "✅", "🔥", "🎉", "❤️", "👏", "😅", "🤝"];

type PendingAttach = {
  file: File;
  previewUrl?: string;
  kind: "image" | "video" | "audio" | "document";
};

const GUEST_AI_ID = "guest_ai";
const GUEST_USER_ID = "guest";

const guestAiConversation = (): ChatConversation => ({
  _id: GUEST_AI_ID,
  type: "ai_bot",
  name: "Ressichem AI",
  description: "Ask about Ressichem — sign in to message people",
  participants: [],
  participantUserIds: [GUEST_USER_ID, "ressichem_ai_bot"],
  lastMessage: null,
  unreadCount: 0,
});

function phoneDigits(value: string) {
  let digits = value.replace(/\D/g, "");
  if (digits.startsWith("00")) digits = digits.slice(2);
  if (digits.length === 11 && digits.startsWith("0")) digits = `92${digits.slice(1)}`;
  if (digits.length === 10 && digits.startsWith("3")) digits = `92${digits}`;
  return digits.length >= 10 && digits.length <= 15 ? digits : "";
}

function guestWelcomeMessage(): ChatMessage {
  return {
    _id: `welcome_${Date.now()}`,
    conversationId: GUEST_AI_ID,
    senderUserId: "ressichem_ai_bot",
    senderName: "Ressichem AI",
    senderEmail: "ai@ressichem.local",
    text: assistantConfig("guest").welcomeMessage,
    messageType: "ai",
    createdAt: new Date().toISOString(),
  };
}

function formatTime(value?: string) {
  if (!value) return "";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "";
  const now = new Date();
  const sameDay = d.toDateString() === now.toDateString();
  if (sameDay) return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  return d.toLocaleDateString([], { day: "2-digit", month: "short" });
}

function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || "")
    .join("") || "?";
}

function MessageReceipt({ status }: { status?: ChatMessage["receiptStatus"] }) {
  if (!status) return null;
  const label = status === "read" ? "Read" : status === "delivered" ? "Delivered" : "Sent";
  const color =
    status === "read"
      ? "text-sky-400"
      : status === "delivered"
        ? "text-slate-300/90"
        : "text-slate-400/80";
  return (
    <span className={`inline-flex items-center ml-1 align-middle ${color}`} title={label}>
      {status === "sent" ? (
        <Check className="h-3 w-3" strokeWidth={2.5} />
      ) : (
        <CheckCheck className="h-3.5 w-3.5" strokeWidth={2.5} />
      )}
    </span>
  );
}

function mediaUrl(path?: string) {
  if (!path) return "";
  if (path.startsWith("http://") || path.startsWith("https://") || path.startsWith("blob:")) return path;
  const base = getBackendUrl().replace(/\/$/, "");
  return `${base}${path.startsWith("/") ? path : `/${path}`}`;
}

type FilePreview = {
  url: string;
  name: string;
  mime: string;
  kind: string;
};

function previewMode(file: FilePreview): "image" | "pdf" | "file" {
  const mime = file.mime.toLowerCase();
  const name = file.name.toLowerCase();
  if (file.kind === "image" || mime.startsWith("image/") || /\.(png|jpe?g|gif|webp|bmp)$/.test(name)) {
    return "image";
  }
  if (mime === "application/pdf" || name.endsWith(".pdf")) return "pdf";
  return "file";
}

async function saveAttachment(url: string, name: string) {
  const res = await fetch(url);
  if (!res.ok) throw new Error("Could not open this file");
  const blob = await res.blob();
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = objectUrl;
  link.download = name || "file";
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
}

function classifyFile(file: File): PendingAttach["kind"] {
  const mime = (file.type || "").toLowerCase();
  if (mime.startsWith("image/")) return "image";
  if (mime.startsWith("video/")) return "video";
  if (mime.startsWith("audio/")) return "audio";
  return "document";
}

function formatBytes(n?: number) {
  const size = Number(n) || 0;
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`;
  return `${(size / (1024 * 1024)).toFixed(1)} MB`;
}

function renderMessageBody(text: string, mentions: ChatMessage["mentions"] = []) {
  if (!mentions?.length) return text;
  const names = [...mentions]
    .map((m) => m.name)
    .filter(Boolean)
    .sort((a, b) => b.length - a.length);
  if (!names.length) return text;
  const pattern = names.map((n) => `@${n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`).join("|");
  const rx = new RegExp(`(${pattern})`, "gi");
  const parts = text.split(rx);
  return parts.map((part, i) => {
    if (names.some((n) => part.toLowerCase() === `@${n.toLowerCase()}`)) {
      return (
        <span key={i} className="font-semibold text-sky-300">
          {part}
        </span>
      );
    }
    return <span key={i}>{part}</span>;
  });
}

export default function WhatsAppMessenger() {
  const [open, setOpen] = useState(false);
  const [waSession, setWaSession] = useState<{ linked: boolean; status: string; qr: string; phone: string } | null>(null);
  const [view, setView] = useState<View>("list");
  const [conversations, setConversations] = useState<ChatConversation[]>([]);
  const [contacts, setContacts] = useState<ChatContact[]>([]);
  const [active, setActive] = useState<ChatConversation | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [text, setText] = useState("");
  const [search, setSearch] = useState("");
  const [groupName, setGroupName] = useState("");
  const [groupAbout, setGroupAbout] = useState("");
  const [selectedMembers, setSelectedMembers] = useState<string[]>([]);
  const [selectedPhones, setSelectedPhones] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [authed, setAuthed] = useState(false);
  const [replyTarget, setReplyTarget] = useState<ChatMessage | null>(null);
  const [mentionQuery, setMentionQuery] = useState<string | null>(null);
  const [attachMenuOpen, setAttachMenuOpen] = useState(false);
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [chatMenu, setChatMenu] = useState(false);
  const [pendingAttach, setPendingAttach] = useState<PendingAttach | null>(null);
  const [recording, setRecording] = useState(false);
  const [preview, setPreview] = useState<FilePreview | null>(null);
  const [previewError, setPreviewError] = useState("");
  const [downloadState, setDownloadState] = useState<Record<string, "saving" | "saved" | "failed">>({});
  const downloadFile = useCallback(async (url: string, name: string) => {
    if (!url) return;
    setDownloadState((current) => ({ ...current, [url]: "saving" }));
    try {
      await saveAttachment(url, name);
      setDownloadState((current) => ({ ...current, [url]: "saved" }));
    } catch {
      setDownloadState((current) => ({ ...current, [url]: "failed" }));
    }
  }, []);
  useEffect(() => {
    if (!preview?.url) return;
    let cancel = false;
    setPreviewError("");
    fetch(preview.url, { method: "HEAD" })
      .then((res) => {
        if (cancel || res.ok) return;
        setPreviewError("This file is no longer on the server, so it cannot be opened.");
      })
      .catch(() => {
        if (!cancel) setPreviewError("This file could not be opened.");
      });
    return () => {
      cancel = true;
    };
  }, [preview]);
  const bottomRef = useRef<HTMLDivElement>(null);
  const callRef = useRef<VoiceCallHandle>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const photoInputRef = useRef<HTMLInputElement>(null);
  const docInputRef = useRef<HTMLInputElement>(null);
  const audioInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordChunksRef = useRef<Blob[]>([]);

  const triggerFileInput = (ref: React.RefObject<HTMLInputElement | null>) => {
    // Must stay in the same user-gesture turn — do not await/setState before click()
    const el = ref.current;
    if (!el) return;
    el.value = "";
    el.click();
  };

  const mentionCandidates = useMemo(() => {
    if (!active || active.type !== "group") return [];
    return (active.participants || [])
      .filter((p) => p.userId && (p.name || p.email))
      .map((p) => ({ userId: p.userId, name: p.name || p.email || p.userId }));
  }, [active]);

  const filteredMentions = useMemo(() => {
    if (mentionQuery === null) return [];
    const q = mentionQuery.trim().toLowerCase();
    return mentionCandidates.filter((p) => !q || p.name.toLowerCase().includes(q)).slice(0, 6);
  }, [mentionCandidates, mentionQuery]);

  const amGroupAdmin = useMemo(() => {
    if (!active || active.type !== "group") return false;
    const mine = new Set(getChatViewerIds());
    return (active.participants || []).some(
      (person) =>
        person.membership === "admin" &&
        (mine.has(person.userId) || (person.mongoId ? mine.has(String(person.mongoId)) : false))
    );
  }, [active]);

  const totalUnread = useMemo(
    () => (authed ? conversations.reduce((sum, c) => sum + (c.unreadCount || 0), 0) : 0),
    [conversations, authed]
  );

  const rejectedChatToken = useRef("");

  const chatToken = useCallback(() => {
    const token = getAuthToken();
    if (!isJwtValid(token)) return "";
    if (rejectedChatToken.current && rejectedChatToken.current === token) return "";
    return token || "";
  }, []);

  const noteChatAuthFailure = useCallback((err: unknown) => {
    const message = err instanceof Error ? err.message : "";
    if (!/invalid or expired token|no token provided|invalid authorization header/i.test(message)) {
      return false;
    }
    rejectedChatToken.current = getAuthToken() || "rejected";
    setAuthed(false);
    setConversations([]);
    return true;
  }, []);

  const openGuestAi = useCallback(() => {
    setError("");
    setActive(guestAiConversation());
    setMessages([guestWelcomeMessage()]);
    setView("chat");
  }, []);

  useEffect(() => {
    const sync = () => setAuthed(!!chatToken());
    sync();
    const onStorage = () => sync();
    window.addEventListener("storage", onStorage);
    const timer = window.setInterval(sync, 4000);
    return () => {
      window.removeEventListener("storage", onStorage);
      window.clearInterval(timer);
    };
  }, [chatToken]);

  useEffect(() => {
    if (!open || !authed) return;
    let stop = false;
    const pull = async () => {
      try {
        const res = await chatApi.whatsappSession();
        if (!stop) setWaSession(res.data);
      } catch {
        /* session status is optional until login is ready */
      }
    };
    void pull();
    const timer = window.setInterval(pull, 4000);
    return () => {
      stop = true;
      window.clearInterval(timer);
    };
  }, [open, authed]);

  const loadConversations = useCallback(async () => {
    if (!chatToken()) return;
    try {
      const res = await chatApi.listConversations();
      setConversations(res.data || []);
    } catch (err) {
      if (!noteChatAuthFailure(err)) console.error(err);
    }
  }, [chatToken, noteChatAuthFailure]);

  const loadContacts = useCallback(async (q = "") => {
    if (!chatToken()) return;
    try {
      const res = await chatApi.listContacts(q);
      setContacts(res.data || []);
    } catch (err) {
      if (!noteChatAuthFailure(err)) console.error(err);
    }
  }, [chatToken, noteChatAuthFailure]);

  const openConversation = useCallback(async (conv: ChatConversation) => {
    setLoading(true);
    setError("");
    setActive(conv);
    setView("chat");
    try {
      const res = await chatApi.listMessages(conv._id);
      setMessages(res.data || []);
      if (res.conversation) setActive(res.conversation);
      await chatApi.markRead(conv._id).catch(() => null);
      setConversations((prev) =>
        prev.map((c) => (c._id === conv._id ? { ...c, unreadCount: 0 } : c))
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load messages");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!authed) {
      setConversations([]);
      return;
    }
    void loadConversations();
    const onFocus = () => void loadConversations();
    window.addEventListener("focus", onFocus);
    const timer = window.setInterval(() => void loadConversations(), 20000);
    return () => {
      window.removeEventListener("focus", onFocus);
      window.clearInterval(timer);
    };
  }, [authed, loadConversations]);

  useEffect(() => {
    if (!open || !authed) return;
    if (view === "new" || view === "group" || view === "addMembers" || (view === "list" && search.trim())) {
      void loadContacts(search);
    }
  }, [open, authed, view, search, loadContacts]);

  useEffect(() => {
    const openFromNotify = async (ev: Event) => {
      const detail = (ev as CustomEvent).detail || {};
      setOpen(true);
      setView("list");
      try {
        const res = await chatApi.listConversations();
        const rows = res.data || [];
        setConversations(rows);
        const convId = detail.conversationId;
        if (!convId) return;
        const found = rows.find((c) => c._id === convId);
        if (found) await openConversation(found);
      } catch (err) {
        if (!noteChatAuthFailure(err)) console.error(err);
      }
    };
    window.addEventListener("open-whatsapp-messenger", openFromNotify as EventListener);
    return () => window.removeEventListener("open-whatsapp-messenger", openFromNotify as EventListener);
  }, [openConversation, noteChatAuthFailure]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, open, view]);

  useEffect(() => {
    if (!authed) return;
    const onChatEvent = (payload: any) => {
      if (payload?.type === "chat_message_status" && payload.message) {
        const msg = payload.message as ChatMessage;
        setMessages((prev) =>
          prev.map((m) => (m._id === msg._id ? { ...m, ...msg } : m))
        );
        return;
      }
      if (payload?.type === "chat_message" && payload.message) {
        const msg = payload.message as ChatMessage;
        if (!isOwnChatMessage(msg)) {
          const inActiveChat =
            active &&
            String(active._id) === String(msg.conversationId) &&
            view === "chat";
          void chatApi
            .markDelivered(msg.conversationId, msg._id, { read: !!inActiveChat })
            .catch(() => null);
        }
        setMessages((prev) => {
          if (!active || String(active._id) !== String(msg.conversationId)) return prev;
          if (prev.some((m) => m._id === msg._id)) return prev;
          return [...prev, msg];
        });
        setConversations((prev) => {
          const idx = prev.findIndex((c) => c._id === msg.conversationId);
          if (idx < 0) {
            void loadConversations();
            return prev;
          }
          const next = [...prev];
          const current = next[idx];
          const isActiveChat = active && active._id === msg.conversationId;
          next[idx] = {
            ...current,
            lastMessage: {
              text: msg.text,
              senderUserId: msg.senderUserId,
              senderName: msg.senderName,
              at: msg.createdAt,
            },
            unreadCount: isActiveChat || isOwnChatMessage(msg) ? 0 : (current.unreadCount || 0) + 1,
          };
          next.sort(
            (a, b) =>
              new Date(b.lastMessage?.at || b.updatedAt || 0).getTime() -
              new Date(a.lastMessage?.at || a.updatedAt || 0).getTime()
          );
          return next;
        });
      }
      if (payload?.type === "chat_conversation_updated" && payload.conversation) {
        const conv = payload.conversation as ChatConversation;
        if (conv.removed) {
          setConversations((prev) => prev.filter((c) => c._id !== conv._id));
          if (active && active._id === conv._id) {
            setActive(null);
            setMessages([]);
            setView("list");
          }
          return;
        }
        setConversations((prev) => {
          const others = prev.filter((c) => c._id !== conv._id);
          return [conv, ...others];
        });
        if (active && active._id === conv._id) setActive(conv);
      }
    };
    realtimeNotificationService.addChatListener(onChatEvent);
    return () => realtimeNotificationService.removeChatListener(onChatEvent);
  }, [authed, active, loadConversations, view]);

  const sendGuestAi = async (pending: string) => {
    const userMsg: ChatMessage = {
      _id: `g_${Date.now()}`,
      conversationId: GUEST_AI_ID,
      senderUserId: GUEST_USER_ID,
      senderName: "You",
      text: pending,
      messageType: "text",
      createdAt: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, userMsg]);
    const apiBase = getBackendUrl();
    const res = await fetch(`${apiBase}/api/ai/public/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-company-id": "RESSICHEM" },
      body: JSON.stringify({ message: pending, context: "guest" }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data?.message || "AI failed to respond");
    const reply = data?.data?.reply || "No response.";
    setMessages((prev) => [
      ...prev,
      {
        _id: `ai_${Date.now()}`,
        conversationId: GUEST_AI_ID,
        senderUserId: "ressichem_ai_bot",
        senderName: "Ressichem AI",
        senderEmail: "ai@ressichem.local",
        text: reply,
        messageType: "ai",
        createdAt: new Date().toISOString(),
      },
    ]);
  };

  const handleTextChange = (value: string) => {
    setText(value);
    if (active?.type !== "group") {
      setMentionQuery(null);
      return;
    }
    const match = value.match(/@([\w\s.]*)$/);
    setMentionQuery(match ? match[1].toLowerCase() : null);
  };

  const insertMention = (name: string) => {
    setText((prev) => prev.replace(/@[\w\s.]*$/, `@${name} `));
    setMentionQuery(null);
    textareaRef.current?.focus();
  };

  const clearPendingAttach = () => {
    if (pendingAttach?.previewUrl) URL.revokeObjectURL(pendingAttach.previewUrl);
    setPendingAttach(null);
  };

  const pickFile = (file: File | null | undefined) => {
    if (!file) return;
    if (file.size > 25 * 1024 * 1024) {
      setError("File too large (max 25 MB)");
      return;
    }
    clearPendingAttach();
    const kind = classifyFile(file);
    const previewUrl =
      kind === "image" || kind === "video" ? URL.createObjectURL(file) : undefined;
    setPendingAttach({ file, kind, previewUrl });
    setAttachMenuOpen(false);
    setEmojiOpen(false);
  };

  const canUseLiveMic = () => {
    if (typeof window === "undefined") return false;
    // Browsers only allow getUserMedia on HTTPS or localhost — not on http://192.168.x.x
    const secure =
      window.isSecureContext ||
      window.location.hostname === "localhost" ||
      window.location.hostname === "127.0.0.1";
    return Boolean(
      secure &&
        typeof navigator.mediaDevices?.getUserMedia === "function" &&
        typeof MediaRecorder !== "undefined"
    );
  };

  const startVoiceNote = async () => {
    if (!authed || active?._id === GUEST_AI_ID) {
      setError("Sign in to send voice notes");
      return;
    }
    setAttachMenuOpen(false);
    setError("");

    // Browsers block live mic on plain HTTP LAN — need https://… or localhost
    if (!canUseLiveMic()) {
      const host = typeof window !== "undefined" ? window.location.hostname : "localhost";
      const port = typeof window !== "undefined" ? window.location.port || "3000" : "3000";
      setError(
        `Live mic needs HTTPS. Open https://${host}:${port} (accept the cert warning once), or use http://localhost:${port}.`
      );
      triggerFileInput(audioInputRef);
      return;
    }

    try {
      // Some Realtek setups reject advanced constraints — try simple first
      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      } catch (firstErr) {
        const firstName = firstErr instanceof DOMException ? firstErr.name : "";
        if (firstName === "NotFoundError" || firstName === "DevicesNotFoundError") throw firstErr;
        stream = await navigator.mediaDevices.getUserMedia({
          audio: { echoCancellation: true, noiseSuppression: true },
        });
      }

      const mime = MediaRecorder.isTypeSupported("audio/webm;codecs=opus")
        ? "audio/webm;codecs=opus"
        : MediaRecorder.isTypeSupported("audio/webm")
          ? "audio/webm"
          : MediaRecorder.isTypeSupported("audio/mp4")
            ? "audio/mp4"
            : "";
      const recorder = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
      recordChunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) recordChunksRef.current.push(ev.data);
      };
      recorder.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(recordChunksRef.current, {
          type: recorder.mimeType || mime || "audio/webm",
        });
        setRecording(false);
        if (!blob.size) {
          setError("No audio captured — hold a moment longer, then tap stop");
          return;
        }
        const ext = (recorder.mimeType || mime).includes("mp4") ? "mp4" : "webm";
        const file = new File([blob], `voice-${Date.now()}.${ext}`, { type: blob.type || "audio/webm" });
        void sendVoiceFile(file);
      };
      mediaRecorderRef.current = recorder;
      recorder.start(250);
      setRecording(true);
      setError("");
    } catch (err) {
      const name = err instanceof DOMException ? err.name : "";
      if (name === "NotAllowedError" || name === "PermissionDeniedError") {
        setError("Allow microphone for this site in the browser address bar, then try again.");
      } else if (name === "NotFoundError" || name === "DevicesNotFoundError") {
        setError(
          "No microphone on this PC (Windows only shows Speakers). Enable a mic under Settings → System → Sound → Input, or plug in a headset, then retry."
        );
      } else if (name === "NotReadableError" || name === "TrackStartError") {
        setError("Microphone is busy in another app. Close it and try again.");
      } else {
        setError(
          err instanceof Error
            ? `Microphone error: ${err.message}`
            : "Could not start microphone. Attach an audio file instead."
        );
      }
    }
  };

  const stopVoiceNote = () => {
    const rec = mediaRecorderRef.current;
    if (!rec) return;
    if (rec.state === "recording" || rec.state === "paused") {
      try {
        rec.requestData?.();
      } catch {
        /* ignore */
      }
      rec.stop();
    }
    mediaRecorderRef.current = null;
  };

  const sendVoiceFile = async (file: File) => {
    if (!active || sending || !authed || active._id === GUEST_AI_ID) return;
    setSending(true);
    setError("");
    const replyId = replyTarget?._id;
    setReplyTarget(null);
    try {
      const res = await chatApi.sendMessage(active._id, "", {
        replyTo: replyId,
        file,
        fileName: file.name,
      });
      setMessages((prev) => (prev.some((m) => m._id === res.data._id) ? prev : [...prev, res.data]));
      setConversations((prev) => {
        const others = prev.filter((c) => c._id !== active._id);
        return [
          {
            ...active,
            lastMessage: {
              text: res.data.text,
              senderUserId: res.data.senderUserId,
              senderName: res.data.senderName,
              at: res.data.createdAt,
            },
            unreadCount: 0,
          },
          ...others,
        ];
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Voice note failed to send");
      pickFile(file);
    } finally {
      setSending(false);
    }
  };

  const send = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!active || sending) return;
    const pending = text.trim();
    const attach = pendingAttach;
    if (!pending && !attach) return;
    if ((!authed || active._id === GUEST_AI_ID) && attach) {
      setError("Sign in to send photos, files, or voice notes");
      return;
    }
    setSending(true);
    setError("");
    const replyId = replyTarget?._id;
    setText("");
    setReplyTarget(null);
    setMentionQuery(null);
    setAttachMenuOpen(false);
    setEmojiOpen(false);
    const attachSnapshot = attach;
    setPendingAttach(null);
    try {
      if (!authed || active._id === GUEST_AI_ID) {
        await sendGuestAi(pending);
        return;
      }
      const res = await chatApi.sendMessage(active._id, pending, {
        replyTo: replyId,
        file: attachSnapshot?.file,
        fileName: attachSnapshot?.file.name,
      });
      if (attachSnapshot?.previewUrl) URL.revokeObjectURL(attachSnapshot.previewUrl);
      setMessages((prev) => (prev.some((m) => m._id === res.data._id) ? prev : [...prev, res.data]));
      setConversations((prev) => {
        const others = prev.filter((c) => c._id !== active._id);
        return [
          {
            ...active,
            lastMessage: {
              text: res.data.text,
              senderUserId: res.data.senderUserId,
              senderName: res.data.senderName,
              at: res.data.createdAt,
            },
            unreadCount: 0,
          },
          ...others,
        ];
      });
    } catch (err) {
      setText(pending);
      if (attachSnapshot) setPendingAttach(attachSnapshot);
      setError(err instanceof Error ? err.message : "Send failed");
    } finally {
      setSending(false);
    }
  };

  const startDirect = async (contact: ChatContact) => {
    setLoading(true);
    setError("");
    try {
      const res = await chatApi.openDirect(contact.userId);
      await openConversation(res.data);
      await loadConversations();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not open chat");
    } finally {
      setLoading(false);
    }
  };

  const startWhatsApp = async (phone: string) => {
    setLoading(true);
    setError("");
    try {
      const res = await chatApi.openWhatsApp(phone);
      setSearch("");
      await openConversation(res.data);
      await loadConversations();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not open WhatsApp chat");
    } finally {
      setLoading(false);
    }
  };

  const togglePhone = (phone: string) => {
    setSelectedPhones((prev) => (prev.includes(phone) ? prev.filter((item) => item !== phone) : [...prev, phone]));
  };

  const createGroup = async () => {
    if (!groupName.trim() || (selectedMembers.length === 0 && selectedPhones.length === 0)) {
      setError("Enter a group name and select members");
      return;
    }
    setLoading(true);
    setError("");
    try {
      const res = await chatApi.createGroup({
        name: groupName.trim(),
        userIds: selectedMembers,
        phones: selectedPhones,
      });
      setGroupName("");
      setSelectedMembers([]);
      setSelectedPhones([]);
      await openConversation(res.data);
      await loadConversations();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create group");
    } finally {
      setLoading(false);
    }
  };

  const rememberGroup = (conv: ChatConversation) => {
    setActive(conv);
    setGroupName(conv.name);
    setGroupAbout(conv.description || "");
    setConversations((prev) => {
      const others = prev.filter((c) => c._id !== conv._id);
      return [conv, ...others];
    });
  };

  const saveGroupDetails = async () => {
    if (!active) return;
    setLoading(true);
    setError("");
    try {
      const res = await chatApi.updateGroup(active._id, {
        name: groupName.trim(),
        description: groupAbout.trim(),
      });
      rememberGroup(res.data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update the group");
    } finally {
      setLoading(false);
    }
  };

  const addMembersToGroup = async () => {
    if (!active || (selectedMembers.length === 0 && selectedPhones.length === 0)) {
      setError("Select at least one person");
      return;
    }
    setLoading(true);
    setError("");
    try {
      const res = await chatApi.addMembers(active._id, selectedMembers, selectedPhones);
      setSelectedMembers([]);
      setSelectedPhones([]);
      setSearch("");
      rememberGroup(res.data);
      setView("info");
      const messagesRes = await chatApi.listMessages(res.data._id);
      setMessages(messagesRes.data || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not add members");
    } finally {
      setLoading(false);
    }
  };

  const removeGroupMember = async (userId: string, name: string) => {
    if (!active) return;
    if (!window.confirm(`Remove ${name} from this group?`)) return;
    setLoading(true);
    setError("");
    try {
      const res = await chatApi.removeMember(active._id, userId);
      rememberGroup(res.data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not remove that member");
    } finally {
      setLoading(false);
    }
  };

  const changeGroupAdmin = async (userId: string, membership: "admin" | "member") => {
    if (!active) return;
    setLoading(true);
    setError("");
    try {
      const res = await chatApi.setGroupAdmin(active._id, userId, membership);
      rememberGroup(res.data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update the admin");
    } finally {
      setLoading(false);
    }
  };

  const deleteCurrentChat = async (conversationId?: string) => {
    const id = conversationId || active?._id;
    if (!id) return;
    if (!window.confirm("Delete this chat from your list? The other person still has it.")) return;
    setChatMenu(false);
    setLoading(true);
    setError("");
    try {
      await chatApi.deleteConversation(id);
      setConversations((prev) => prev.filter((c) => c._id !== id));
      if (active?._id === id) {
        setActive(null);
        setMessages([]);
        setView("list");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not delete the chat");
    } finally {
      setLoading(false);
    }
  };

  const leaveCurrentGroup = async (conversationId?: string) => {
    const id = conversationId || active?._id;
    if (!id) return;
    if (!window.confirm("Exit this group?")) return;
    setChatMenu(false);
    setLoading(true);
    setError("");
    try {
      await chatApi.leaveGroup(id);
      setConversations((prev) => prev.filter((c) => c._id !== id));
      if (!active || active._id === id) {
        setActive(null);
        setMessages([]);
        setView("list");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not leave the group");
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      <VoiceCallHost ref={callRef} authed={authed} />
      <button
        type="button"
        onClick={() => {
          setOpen(true);
          if (!authed) {
            openGuestAi();
            return;
          }
          setView("list");
          void loadConversations();
        }}
        className="fixed bottom-6 right-24 z-[70] flex h-14 w-14 items-center justify-center rounded-full bg-[#25D366] text-white shadow-lg transition hover:scale-105 hover:bg-[#1ebe57] focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
        aria-label="Open messages"
        title={authed ? "Messages" : "Chat with Ressichem AI"}
      >
        <MessageCircle className="h-6 w-6" />
        {totalUnread > 0 ? (
          <span className="absolute -top-1 -right-1 min-w-[1.25rem] h-5 px-1 rounded-full bg-red-600 text-[11px] font-bold flex items-center justify-center">
            {totalUnread > 99 ? "99+" : totalUnread}
          </span>
        ) : null}
      </button>

      {open ? (
        <div className="fixed bottom-24 right-6 z-[70] w-[min(100vw-1.5rem,26rem)] h-[min(36rem,calc(100vh-11.5rem))] rounded-2xl overflow-hidden shadow-2xl border border-emerald-900/20 bg-[#0b141a] text-slate-100 flex flex-col min-w-0">
          <header className="bg-[#202c33] px-3 py-3 flex items-center gap-2 shrink-0 min-w-0">
            {view !== "list" && authed ? (
              <button
                type="button"
                className="p-1.5 rounded-full hover:bg-white/10"
                onClick={() => {
                  if (view === "addMembers") {
                    setView("info");
                    setSearch("");
                    setSelectedMembers([]);
                    setError("");
                    return;
                  }
                  if (view === "info") {
                    setView("chat");
                    setError("");
                    return;
                  }
                  setView("list");
                  setActive(null);
                  setMessages([]);
                  setError("");
                }}
                aria-label="Back"
              >
                <ArrowLeft className="h-5 w-5" />
              </button>
            ) : null}
            <div className="flex-1 min-w-0">
              {view === "chat" && active?.type === "group" ? (
                <button
                  type="button"
                  className="min-w-0 text-left"
                  onClick={() => {
                    setGroupName(active.name);
                    setGroupAbout(active.description || "");
                    setError("");
                    setView("info");
                  }}
                >
                  <p className="font-semibold truncate">{active.name}</p>
                  <p className="text-[11px] text-slate-400 truncate">
                    {(active.participants || []).length} members · group info
                  </p>
                </button>
              ) : (
                <p className="font-semibold truncate">
                  {view === "list"
                    ? "Messages"
                    : view === "new"
                      ? "New chat"
                      : view === "group"
                        ? "New group"
                        : view === "info"
                          ? "Group info"
                          : view === "addMembers"
                            ? "Add members"
                            : active?.name || "Chat"}
                </p>
              )}
              {!authed ? (
                <p className="text-[11px] text-amber-300/90 truncate">
                  Guest mode — sign in for team chat & notifications
                </p>
              ) : null}
            </div>
            {view === "list" && authed ? (
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  title="New chat"
                  className="p-2 rounded-full hover:bg-white/10"
                  onClick={() => {
                    setView("new");
                    setSearch("");
                    void loadContacts();
                  }}
                >
                  <Plus className="h-5 w-5" />
                </button>
                <button
                  type="button"
                  title="New group"
                  className="p-2 rounded-full hover:bg-white/10"
                  onClick={() => {
                    setView("group");
                    setSearch("");
                    setSelectedMembers([]);
                    setGroupName("");
                    void loadContacts();
                  }}
                >
                  <Users className="h-5 w-5" />
                </button>
              </div>
            ) : null}
            {view === "chat" && active ? (
              <button
                type="button"
                title="Voice call"
                className="p-2 rounded-full hover:bg-white/10"
                onClick={() => callRef.current?.start(active)}
                aria-label="Voice call"
              >
                <Phone className="h-5 w-5" />
              </button>
            ) : null}
            {view === "chat" && active && authed ? (
              <div className="relative">
                <button
                  type="button"
                  title="Chat options"
                  className="p-2 rounded-full hover:bg-white/10"
                  onClick={() => setChatMenu((openMenu) => !openMenu)}
                  aria-label="Chat options"
                >
                  <MoreVertical className="h-5 w-5" />
                </button>
                {chatMenu ? (
                  <div className="absolute right-0 top-11 z-20 w-44 overflow-hidden rounded-lg bg-[#233138] py-1 text-sm shadow-xl">
                    {active.type === "group" ? (
                      <button
                        type="button"
                        className="flex w-full items-center gap-2 px-3 py-2 text-left hover:bg-white/10"
                        onClick={() => void leaveCurrentGroup(active._id)}
                      >
                        <LogOut className="h-4 w-4" />
                        Exit group
                      </button>
                    ) : null}
                    <button
                      type="button"
                      className="flex w-full items-center gap-2 px-3 py-2 text-left text-red-300 hover:bg-white/10"
                      onClick={() => void deleteCurrentChat(active._id)}
                    >
                      <Trash2 className="h-4 w-4" />
                      Delete chat
                    </button>
                  </div>
                ) : null}
              </div>
            ) : null}
            <button
              type="button"
              className="p-2 rounded-full hover:bg-white/10"
              onClick={() => setOpen(false)}
              aria-label="Close"
            >
              <X className="h-5 w-5" />
            </button>
          </header>

          {error ? (
            <div className="px-3 py-2 text-xs bg-red-950/60 text-red-200 border-b border-red-900">{error}</div>
          ) : null}

          {view === "list" ? (
            <div className="flex-1 overflow-y-auto overflow-x-hidden bg-[#111b21] min-w-0">
              {authed && waSession && !waSession.linked ? (
                <div className="border-b border-white/10 bg-[#202c33] px-3 py-3 text-center">
                  <p className="text-sm font-medium">Connect WhatsApp</p>
                  <p className="mt-1 text-xs text-slate-400">
                    Scan this with the company WhatsApp (Linked devices). Then any number you add can send and receive here.
                  </p>
                  {waSession.qr ? (
                    <img src={waSession.qr} alt="WhatsApp QR code" className="mx-auto mt-2 h-40 w-40 rounded bg-white p-1" />
                  ) : (
                    <p className="mt-2 text-xs text-slate-400">Waiting for the QR code…</p>
                  )}
                </div>
              ) : null}
              {authed && waSession?.linked ? (
                <p className="bg-[#202c33] px-3 py-1 text-center text-[11px] text-[#25D366]">
                  WhatsApp connected{waSession.phone ? ` · ${waSession.phone}` : ""}
                </p>
              ) : null}
              {authed ? (
                <div className="sticky top-0 z-10 flex items-center gap-2 bg-[#202c33] px-3 py-2">
                  <Search className="h-4 w-4 text-slate-400" />
                  <input
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search name or phone"
                    className="flex-1 bg-transparent text-sm outline-none"
                  />
                </div>
              ) : null}
              {search.trim() && authed
                ? contacts
                    .filter((c) => !c.isAiBot || /ai|ressichem|assistant/i.test(search))
                    .map((c) => (
                      <button
                        key={c.userId}
                        type="button"
                        onClick={() => void startDirect(c)}
                        className="flex w-full items-center gap-3 border-b border-white/5 px-3 py-3 text-left hover:bg-[#202c33]"
                      >
                        <span
                          className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-sm font-semibold ${
                            c.isAiBot ? "bg-violet-600" : "bg-sky-700"
                          }`}
                        >
                          {c.isAiBot ? <Bot className="h-5 w-5" /> : initials(c.name)}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-medium">{c.name}</span>
                          <span className="block truncate text-xs text-slate-400">
                            {[c.phone, c.role, c.department].filter(Boolean).join(" · ")}
                          </span>
                        </span>
                      </button>
                    ))
                : null}
              {phoneDigits(search) && !contacts.some((c) => phoneDigits(c.phone || "") === phoneDigits(search)) ? (
                <button
                  type="button"
                  onClick={() => void startWhatsApp(phoneDigits(search))}
                  className="flex w-full items-center gap-3 border-b border-white/5 px-3 py-3 text-left hover:bg-[#202c33]"
                >
                  <span className="flex h-11 w-11 items-center justify-center rounded-full bg-[#25D366] text-sm font-semibold text-[#111]">WA</span>
                  <span>
                    <span className="block font-medium">Message +{phoneDigits(search)} on WhatsApp</span>
                    <span className="block text-xs text-slate-400">No staff account. Replies come back in this chat.</span>
                  </span>
                </button>
              ) : null}
              {search.trim() && authed && contacts.filter((c) => !c.isAiBot || /ai|ressichem|assistant/i.test(search)).length === 0 && !phoneDigits(search) ? (
                <p className="p-6 text-center text-sm text-slate-400">No one matches that name or number.</p>
              ) : null}
              {!search.trim() && conversations.length === 0 ? (
                <p className="p-6 text-sm text-slate-400 text-center">
                  No chats yet. Tap + to message someone or create a group.
                </p>
              ) : null}
              {!search.trim()
                ? conversations.map((c) => (
                  <div
                    key={c._id}
                    className="flex w-full items-center gap-1 border-b border-white/5 hover:bg-[#202c33]"
                  >
                  <button
                    type="button"
                    onClick={() => {
                      setChatMenu(false);
                      void openConversation(c);
                    }}
                    className="flex min-w-0 flex-1 items-center gap-3 px-3 py-3 text-left"
                  >
                    <span
                      className={`h-11 w-11 rounded-full flex items-center justify-center text-sm font-semibold shrink-0 ${
                        c.type === "ai_bot"
                          ? "bg-violet-600"
                          : c.type === "group"
                            ? "bg-emerald-700"
                            : "bg-sky-700"
                      }`}
                    >
                      {c.type === "ai_bot" ? <Bot className="h-5 w-5" /> : initials(c.name)}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center justify-between gap-2">
                        <span className="font-medium truncate">{c.name}</span>
                        <span className="text-[10px] text-slate-400 shrink-0">
                          {formatTime(c.lastMessage?.at || c.updatedAt)}
                        </span>
                      </span>
                      <span className="flex items-center justify-between gap-2 mt-0.5">
                        <span className="text-xs text-slate-400 truncate">
                          {c.lastMessage?.text || "No messages yet"}
                        </span>
                        {(c.unreadCount || 0) > 0 ? (
                          <span className="min-w-[1.15rem] h-5 px-1 rounded-full bg-[#25D366] text-[10px] font-bold text-[#111] flex items-center justify-center">
                            {c.unreadCount}
                          </span>
                        ) : null}
                      </span>
                    </span>
                  </button>
                  <button
                    type="button"
                    title={c.type === "group" ? "Exit group" : "Delete chat"}
                    aria-label={c.type === "group" ? "Exit group" : "Delete chat"}
                    className="mr-2 rounded-full p-2 text-slate-400 hover:bg-white/10 hover:text-red-300"
                    onClick={() => void (c.type === "group" ? leaveCurrentGroup(c._id) : deleteCurrentChat(c._id))}
                  >
                    {c.type === "group" ? <LogOut className="h-4 w-4" /> : <Trash2 className="h-4 w-4" />}
                  </button>
                  </div>
                ))
                : null}
            </div>
          ) : null}

          {(view === "new" || view === "group") && (
            <div className="flex-1 overflow-y-auto overflow-x-hidden bg-[#111b21] flex flex-col min-w-0">
              {view === "group" ? (
                <div className="p-3 border-b border-white/5 space-y-2">
                  <input
                    value={groupName}
                    onChange={(e) => setGroupName(e.target.value)}
                    placeholder="Group name"
                    className="w-full rounded-lg bg-[#202c33] px-3 py-2 text-sm outline-none focus:ring-1 focus:ring-emerald-500"
                  />
                  <p className="text-[11px] text-slate-400">
                    You will be the group admin. After it is created, open group info to add people or make more admins.
                  </p>
                  <button
                    type="button"
                    disabled={loading}
                    onClick={() => void createGroup()}
                    className="w-full rounded-lg bg-[#25D366] text-[#111] font-semibold py-2 text-sm disabled:opacity-50"
                  >
                    Create group
                  </button>
                </div>
              ) : null}
              <div className="px-3 py-2 flex items-center gap-2 bg-[#202c33]">
                <Search className="h-4 w-4 text-slate-400" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search name or WhatsApp number"
                  className="flex-1 bg-transparent text-sm outline-none"
                />
              </div>
              {phoneDigits(search) ? (
                <button
                  type="button"
                  onClick={() => (view === "new" ? void startWhatsApp(phoneDigits(search)) : togglePhone(phoneDigits(search)))}
                  className="flex w-full items-center gap-3 border-b border-white/5 px-3 py-3 text-left hover:bg-[#202c33]"
                >
                  <span className="flex h-10 w-10 items-center justify-center rounded-full bg-[#25D366] text-xs font-semibold text-[#111]">WA</span>
                  <span className="min-w-0 flex-1">
                    <span className="block font-medium">
                      {view === "group" && selectedPhones.includes(phoneDigits(search))
                        ? `Added +${phoneDigits(search)}`
                        : view === "group"
                          ? `Add +${phoneDigits(search)} on WhatsApp`
                          : `Message +${phoneDigits(search)} on WhatsApp`}
                    </span>
                    <span className="block text-xs text-slate-400">No login. They use their own WhatsApp.</span>
                  </span>
                </button>
              ) : null}
              <div className="flex-1 overflow-y-auto">
                {contacts.map((c) => {
                  const selected = selectedMembers.includes(c.userId);
                  return (
                    <button
                      key={c.userId}
                      type="button"
                      onClick={() => {
                        if (view === "new") {
                          void startDirect(c);
                          return;
                        }
                        setSelectedMembers((prev) =>
                          selected ? prev.filter((id) => id !== c.userId) : [...prev, c.userId]
                        );
                      }}
                      className="w-full flex items-center gap-3 px-3 py-3 hover:bg-[#202c33] border-b border-white/5 text-left"
                    >
                      <span
                        className={`h-10 w-10 rounded-full flex items-center justify-center text-sm font-semibold ${
                          c.isAiBot ? "bg-violet-600" : "bg-sky-700"
                        }`}
                      >
                        {c.isAiBot ? <Bot className="h-5 w-5" /> : initials(c.name)}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block font-medium truncate">{c.name}</span>
                        <span className="block text-xs text-slate-400 truncate">
                          {[c.phone, c.role, c.department].filter(Boolean).join(" · ") || c.email}
                        </span>
                      </span>
                      {view === "group" && !c.isAiBot ? (
                        <span
                          className={`h-5 w-5 rounded border ${
                            selected ? "bg-[#25D366] border-[#25D366]" : "border-slate-500"
                          }`}
                        />
                      ) : null}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {(view === "info" || view === "addMembers") && active?.type === "group" ? (
            <div className="flex-1 overflow-y-auto bg-[#111b21] min-w-0">
              {view === "info" ? (
                <div className="p-3 space-y-4">
                  <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-emerald-700 text-xl font-semibold">
                    {initials(active.name)}
                  </div>
                  {amGroupAdmin ? (
                    <div className="space-y-2">
                      <input
                        value={groupName}
                        onChange={(e) => setGroupName(e.target.value)}
                        placeholder="Group name"
                        className="w-full rounded-lg bg-[#202c33] px-3 py-2 text-sm outline-none focus:ring-1 focus:ring-emerald-500"
                      />
                      <textarea
                        value={groupAbout}
                        onChange={(e) => setGroupAbout(e.target.value)}
                        placeholder="Group description"
                        rows={2}
                        className="w-full rounded-lg bg-[#202c33] px-3 py-2 text-sm outline-none focus:ring-1 focus:ring-emerald-500"
                      />
                      <button
                        type="button"
                        disabled={loading || !groupName.trim()}
                        onClick={() => void saveGroupDetails()}
                        className="w-full rounded-lg bg-[#25D366] py-2 text-sm font-semibold text-[#111] disabled:opacity-50"
                      >
                        Save group details
                      </button>
                    </div>
                  ) : (
                    <div className="text-center">
                      <p className="font-semibold">{active.name}</p>
                      {active.description ? <p className="mt-1 text-sm text-slate-400">{active.description}</p> : null}
                    </div>
                  )}
                  <div className="flex items-center justify-between">
                    <p className="text-sm text-slate-300">{(active.participants || []).length + (active.externalContacts || []).length} members</p>
                    {amGroupAdmin ? (
                      <button
                        type="button"
                        className="text-sm font-medium text-[#25D366]"
                        onClick={() => {
                          setSelectedMembers([]);
                          setSelectedPhones([]);
                          setSearch("");
                          setError("");
                          setView("addMembers");
                        }}
                      >
                        Add members
                      </button>
                    ) : null}
                  </div>
                  <div className="divide-y divide-white/5 overflow-hidden rounded-xl bg-[#202c33]">
                    {[...(active.participants || [])]
                      .sort((a, b) => Number(b.membership === "admin") - Number(a.membership === "admin"))
                      .map((person) => {
                        const mine = new Set(getChatViewerIds());
                        const isMe = mine.has(person.userId) || (person.mongoId ? mine.has(String(person.mongoId)) : false);
                        return (
                          <div key={person.userId} className="flex items-center gap-3 px-3 py-3">
                            <span className="flex h-10 w-10 items-center justify-center rounded-full bg-sky-700 text-sm font-semibold">
                              {initials(person.name || person.email || "?")}
                            </span>
                            <span className="min-w-0 flex-1">
                              <span className="flex items-center gap-2">
                                <span className="truncate font-medium">{isMe ? "You" : person.name || person.email}</span>
                                {person.membership === "admin" ? (
                                  <span className="rounded bg-[#25D366]/20 px-1.5 py-0.5 text-[10px] font-semibold text-[#25D366]">
                                    Admin
                                  </span>
                                ) : null}
                              </span>
                              <span className="block truncate text-xs text-slate-400">{person.role || person.email}</span>
                              {amGroupAdmin && !isMe ? (
                                <span className="mt-1 flex gap-3 text-[11px]">
                                  <button
                                    type="button"
                                    className="text-sky-300"
                                    onClick={() =>
                                      void changeGroupAdmin(
                                        person.userId,
                                        person.membership === "admin" ? "member" : "admin"
                                      )
                                    }
                                  >
                                    {person.membership === "admin" ? "Dismiss admin" : "Make admin"}
                                  </button>
                                  <button
                                    type="button"
                                    className="text-red-300"
                                    onClick={() => void removeGroupMember(person.userId, person.name || "this member")}
                                  >
                                    Remove
                                  </button>
                                </span>
                              ) : null}
                            </span>
                          </div>
                        );
                      })}
                    {(active.externalContacts || []).map((contact) => (
                      <div key={contact.phone} className="flex items-center gap-3 px-3 py-3">
                        <span className="flex h-10 w-10 items-center justify-center rounded-full bg-[#25D366] text-xs font-semibold text-[#111]">WA</span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-medium">{contact.name}</span>
                          <span className="block truncate text-xs text-slate-400">WhatsApp +{contact.phone}</span>
                          {amGroupAdmin ? (
                            <button
                              type="button"
                              className="mt-1 text-[11px] text-red-300"
                              onClick={() => void removeGroupMember(`wa:${contact.phone}`, contact.name || `+${contact.phone}`)}
                            >
                              Remove
                            </button>
                          ) : null}
                        </span>
                      </div>
                    ))}
                  </div>
                  <button
                    type="button"
                    disabled={loading}
                    onClick={() => void leaveCurrentGroup()}
                    className="w-full rounded-lg border border-red-500/40 py-2 text-sm font-semibold text-red-300 disabled:opacity-50"
                  >
                    Exit group
                  </button>
                </div>
              ) : (
                <div className="flex min-h-full flex-col">
                  <div className="flex items-center gap-2 bg-[#202c33] px-3 py-2">
                    <Search className="h-4 w-4 text-slate-400" />
                    <input
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      placeholder="Search name or WhatsApp number"
                      className="flex-1 bg-transparent text-sm outline-none"
                    />
                  </div>
                  {phoneDigits(search) && !(active.externalContacts || []).some((contact) => contact.phone === phoneDigits(search)) ? (
                    <button
                      type="button"
                      onClick={() => togglePhone(phoneDigits(search))}
                      className="flex w-full items-center gap-3 border-b border-white/5 px-3 py-3 text-left hover:bg-[#202c33]"
                    >
                      <span className="flex h-10 w-10 items-center justify-center rounded-full bg-[#25D366] text-xs font-semibold text-[#111]">WA</span>
                      <span className="font-medium">
                        {selectedPhones.includes(phoneDigits(search)) ? `Added +${phoneDigits(search)}` : `Add +${phoneDigits(search)} on WhatsApp`}
                      </span>
                    </button>
                  ) : null}
                  <div className="flex-1">
                    {contacts
                      .filter((c) => {
                        if (c.isAiBot) return false;
                        const ids = new Set(
                          (active.participants || []).flatMap((p) =>
                            [p.userId, p.mongoId].filter(Boolean).map(String)
                          )
                        );
                        return !ids.has(c.userId) && !(c.mongoId && ids.has(String(c.mongoId)));
                      })
                      .map((c) => {
                        const selected = selectedMembers.includes(c.userId);
                        return (
                          <button
                            key={c.userId}
                            type="button"
                            onClick={() =>
                              setSelectedMembers((prev) =>
                                selected ? prev.filter((id) => id !== c.userId) : [...prev, c.userId]
                              )
                            }
                            className="flex w-full items-center gap-3 border-b border-white/5 px-3 py-3 text-left hover:bg-[#202c33]"
                          >
                            <span className="flex h-10 w-10 items-center justify-center rounded-full bg-sky-700 text-sm font-semibold">
                              {initials(c.name)}
                            </span>
                            <span className="min-w-0 flex-1">
                              <span className="block truncate font-medium">{c.name}</span>
                              <span className="block truncate text-xs text-slate-400">
                                {[c.phone, c.role, c.department].filter(Boolean).join(" · ")}
                              </span>
                            </span>
                            <span
                              className={`h-5 w-5 rounded border ${
                                selected ? "bg-[#25D366] border-[#25D366]" : "border-slate-500"
                              }`}
                            />
                          </button>
                        );
                      })}
                  </div>
                  <div className="p-3">
                    <button
                      type="button"
                      disabled={loading || (selectedMembers.length === 0 && selectedPhones.length === 0)}
                      onClick={() => void addMembersToGroup()}
                      className="w-full rounded-lg bg-[#25D366] py-2 text-sm font-semibold text-[#111] disabled:opacity-50"
                    >
                      Add {selectedMembers.length + selectedPhones.length || ""} {selectedMembers.length + selectedPhones.length === 1 ? "member" : "members"}
                    </button>
                  </div>
                </div>
              )}
            </div>
          ) : null}

          {view === "chat" && active ? (
            <>
              <div className="flex-1 overflow-y-auto overflow-x-hidden px-3 py-3 space-y-2 min-w-0 bg-[url('data:image/svg+xml;base64,PHN2ZyB3aWR0aD0iNjAiIGhlaWdodD0iNjAiIHZpZXdCb3g9IjAgMCA2MCA2MCIgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIj48ZyBmaWxsPSJub25lIiBmaWxsLXJ1bGU9ImV2ZW5vZGQiPjxnIGZpbGw9IiNmZmYiIGZpbGwtb3BhY2l0eT0iMC4wMyI+PHBhdGggZD0iTTM2IDM0djItaDJ2LTJoLTJ6bTAtNHYyaDJ2LTJoLTJ6bTAtNHYyaDJ2LTJoLTJ6bTAtNHYyaDJ2LTJoLTJ6bTAtNHYyaDJ2LTJoLTJ6Ii8+PC9nPjwvZz48L3N2Zz4=')] bg-[#0b141a]">
                {loading ? <p className="text-center text-sm text-slate-400 py-8">Loading…</p> : null}
                {!loading && messages.length === 0 ? (
                  <p className="text-center text-sm text-slate-400 py-8">Say hello 👋</p>
                ) : null}
                {messages.map((m) => {
                  const mine =
                    !authed || active?._id === GUEST_AI_ID
                      ? m.senderUserId === GUEST_USER_ID
                      : isOwnChatMessage(m);
                  const system = m.messageType === "system";
                  if (system) {
                    return (
                      <div key={m._id} className="flex justify-center">
                        <span className="text-[11px] bg-[#182229] text-slate-300 px-3 py-1 rounded-full max-w-[90%] text-center">
                          {m.text}
                        </span>
                      </div>
                    );
                  }
                  return (
                    <div key={m._id} className={`group flex w-full min-w-0 ${mine ? "justify-end" : "justify-start"}`}>
                      <div className="relative max-w-[82%] min-w-0">
                        <div
                          className={`relative rounded-lg px-3 py-2 shadow ${
                            mine ? "bg-[#005c4b]" : m.messageType === "ai" ? "bg-[#2a2540]" : "bg-[#202c33]"
                          }`}
                        >
                          {authed && active?._id !== GUEST_AI_ID ? (
                            <button
                              type="button"
                              title="Reply"
                              onClick={() => setReplyTarget(m)}
                              className={`absolute top-1 opacity-0 group-hover:opacity-100 p-0.5 rounded-full hover:bg-black/20 text-slate-300 transition-opacity ${
                                mine ? "left-1" : "right-1"
                              }`}
                            >
                              <CornerUpLeft className="h-3.5 w-3.5" />
                            </button>
                          ) : null}
                          {!mine ? (
                            <p className="text-[11px] font-semibold text-emerald-300 mb-0.5 pr-6">{m.senderName}</p>
                          ) : null}
                          {m.replyQuote ? (
                            <div className="mb-2 border-l-2 border-emerald-400/80 pl-2 text-[11px] text-slate-300/90 min-w-0">
                              <p className="font-semibold text-emerald-300 truncate">{m.replyQuote.senderName}</p>
                              <p className="truncate opacity-90">{m.replyQuote.text}</p>
                            </div>
                          ) : null}
                          {m.attachment?.url && (m.attachment.kind === "image" || m.messageType === "image") ? (
                            <div className="relative mb-1">
                              <button
                                type="button"
                                className="block overflow-hidden rounded-md max-w-full"
                                onClick={() => {
                                  setPreviewError("");
                                  setPreview({
                                    url: mediaUrl(m.attachment?.url),
                                    name: m.attachment?.name || "Photo",
                                    mime: m.attachment?.mimeType || "image/*",
                                    kind: "image",
                                  });
                                }}
                              >
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img
                                  src={mediaUrl(m.attachment.url)}
                                  alt={m.attachment.name || "Photo"}
                                  className="max-h-56 w-full object-cover rounded-md"
                                />
                              </button>
                              <button
                                type="button"
                                title="Download"
                                aria-label={`Download ${m.attachment.name || "photo"}`}
                                disabled={downloadState[mediaUrl(m.attachment.url)] === "saving"}
                                onClick={() =>
                                  void downloadFile(mediaUrl(m.attachment?.url), m.attachment?.name || "photo")
                                }
                                className="absolute bottom-2 right-2 flex h-8 w-8 items-center justify-center rounded-full bg-black/60 text-white hover:bg-black/80"
                              >
                                {downloadState[mediaUrl(m.attachment.url)] === "saved" ? (
                                  <Check className="h-4 w-4" />
                                ) : (
                                  <Download className="h-4 w-4" />
                                )}
                              </button>
                            </div>
                          ) : null}
                          {m.attachment?.url && (m.attachment.kind === "video" || m.messageType === "video") ? (
                            <video
                              src={mediaUrl(m.attachment.url)}
                              controls
                              className="mb-1 max-h-56 w-full rounded-md bg-black"
                            />
                          ) : null}
                          {m.attachment?.url && (m.attachment.kind === "audio" || m.messageType === "audio") ? (
                            <audio src={mediaUrl(m.attachment.url)} controls className="mb-1 w-full max-w-[240px]" />
                          ) : null}
                          {m.attachment?.url &&
                          (m.attachment.kind === "document" || m.messageType === "document") ? (
                            <div className="mb-1 flex items-center gap-2 rounded-md bg-black/20 px-2 py-2 text-sm">
                              <button
                                type="button"
                                onClick={() => {
                                  setPreviewError("");
                                  setPreview({
                                    url: mediaUrl(m.attachment?.url),
                                    name: m.attachment?.name || "Document",
                                    mime: m.attachment?.mimeType || "",
                                    kind: "document",
                                  });
                                }}
                                className="flex min-w-0 flex-1 items-center gap-2 text-left"
                              >
                                <FileText className="h-5 w-5 shrink-0 text-emerald-300" />
                                <span className="min-w-0 flex-1">
                                  <span className="block truncate font-medium">{m.attachment.name || "Document"}</span>
                                  <span className="text-[10px] text-slate-300">
                                    {downloadState[mediaUrl(m.attachment.url)] === "saving"
                                      ? "Downloading…"
                                      : downloadState[mediaUrl(m.attachment.url)] === "saved"
                                        ? "Downloaded"
                                        : downloadState[mediaUrl(m.attachment.url)] === "failed"
                                          ? "Download failed"
                                          : formatBytes(m.attachment.size)}
                                  </span>
                                </span>
                              </button>
                              <button
                                type="button"
                                title="Download"
                                aria-label={`Download ${m.attachment.name || "file"}`}
                                disabled={downloadState[mediaUrl(m.attachment.url)] === "saving"}
                                onClick={() =>
                                  void downloadFile(mediaUrl(m.attachment?.url), m.attachment?.name || "file")
                                }
                                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-black/30 hover:bg-black/50"
                              >
                                {downloadState[mediaUrl(m.attachment.url)] === "saved" ? (
                                  <Check className="h-4 w-4" />
                                ) : (
                                  <Download className="h-4 w-4" />
                                )}
                              </button>
                            </div>
                          ) : null}
                          {(() => {
                            const hideAutoCaption =
                              !!m.attachment?.url &&
                              (!m.text || /^(📷 Photo|🎥 Video|🎵 Audio|📄 )/.test(m.text));
                            if (hideAutoCaption || !m.text) return null;
                            return (
                              <p className="text-sm whitespace-pre-wrap break-words [overflow-wrap:anywhere]">
                                {renderMessageBody(m.text, m.mentions)}
                                {m.whatsappStatus === "failed" && m.whatsappError ? (
                                  <p className="mt-1 text-[10px] text-amber-200">{m.whatsappError}</p>
                                ) : null}
                              </p>
                            );
                          })()}
                          <p className="text-[10px] text-slate-300/80 text-right mt-1 flex items-center justify-end gap-0.5 flex-wrap">
                            {formatTime(m.createdAt)}
                            {mine ? <MessageReceipt status={m.receiptStatus} /> : null}
                          </p>
                        </div>
                      </div>
                    </div>
                  );
                })}
                <div ref={bottomRef} />
              </div>
              <form
                onSubmit={send}
                className="bg-[#202c33] p-2 flex flex-col gap-2 shrink-0 min-w-0 overflow-visible relative"
              >
                {/* opacity/size trick — display:none often blocks programmatic .click() */}
                <input
                  ref={photoInputRef}
                  type="file"
                  className="pointer-events-none absolute h-px w-px opacity-0"
                  accept="image/*,video/*"
                  onChange={(e) => {
                    pickFile(e.target.files?.[0]);
                    e.target.value = "";
                  }}
                />
                <input
                  ref={docInputRef}
                  type="file"
                  className="pointer-events-none absolute h-px w-px opacity-0"
                  accept=".pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.txt,.zip,application/pdf,application/msword,application/vnd.ms-powerpoint,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.openxmlformats-officedocument.presentationml.presentation"
                  onChange={(e) => {
                    pickFile(e.target.files?.[0]);
                    e.target.value = "";
                  }}
                />
                <input
                  ref={audioInputRef}
                  type="file"
                  className="pointer-events-none absolute h-px w-px opacity-0"
                  accept="audio/*,.mp3,.wav,.m4a,.ogg,.webm"
                  onChange={(e) => {
                    pickFile(e.target.files?.[0]);
                    e.target.value = "";
                  }}
                />
                <input
                  ref={cameraInputRef}
                  type="file"
                  className="pointer-events-none absolute h-px w-px opacity-0"
                  accept="image/*,video/*"
                  capture="environment"
                  onChange={(e) => {
                    pickFile(e.target.files?.[0]);
                    e.target.value = "";
                  }}
                />
                {replyTarget ? (
                  <div className="flex items-start gap-2 rounded-lg bg-[#182229] px-3 py-2 border-l-4 border-emerald-500">
                    <div className="flex-1 min-w-0">
                      <p className="text-[11px] font-semibold text-emerald-400">
                        Replying to {replyTarget.senderName}
                      </p>
                      <p className="text-xs text-slate-400 truncate">{replyTarget.text}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setReplyTarget(null)}
                      className="p-1 rounded-full hover:bg-white/10 text-slate-400"
                      aria-label="Cancel reply"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                ) : null}
                {pendingAttach ? (
                  <div className="flex items-center gap-2 rounded-lg bg-[#182229] px-3 py-2">
                    {pendingAttach.kind === "image" && pendingAttach.previewUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={pendingAttach.previewUrl}
                        alt="Preview"
                        className="h-14 w-14 rounded object-cover"
                      />
                    ) : pendingAttach.kind === "video" && pendingAttach.previewUrl ? (
                      <video src={pendingAttach.previewUrl} className="h-14 w-14 rounded object-cover" />
                    ) : (
                      <FileText className="h-8 w-8 text-emerald-300" />
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-medium truncate">{pendingAttach.file.name}</p>
                      <p className="text-[10px] text-slate-400">
                        {pendingAttach.kind} · {formatBytes(pendingAttach.file.size)}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={clearPendingAttach}
                      className="p-1 rounded-full hover:bg-white/10 text-slate-400"
                      aria-label="Remove attachment"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                ) : null}
                {filteredMentions.length > 0 ? (
                  <div className="rounded-lg bg-[#182229] border border-white/10 overflow-hidden max-h-36 overflow-y-auto">
                    {filteredMentions.map((p) => (
                      <button
                        key={p.userId}
                        type="button"
                        onClick={() => insertMention(p.name)}
                        className="w-full px-3 py-2 text-left text-sm hover:bg-[#202c33] flex items-center gap-2"
                      >
                        <span className="text-emerald-400">@</span>
                        <span>{p.name}</span>
                      </button>
                    ))}
                  </div>
                ) : null}
                {emojiOpen ? (
                  <div className="flex flex-wrap gap-1 rounded-lg bg-[#182229] px-2 py-2">
                    {QUICK_EMOJIS.map((em) => (
                      <button
                        key={em}
                        type="button"
                        className="text-xl leading-none p-1 hover:bg-white/10 rounded"
                        onClick={() => {
                          setText((prev) => `${prev}${em}`);
                          textareaRef.current?.focus();
                        }}
                      >
                        {em}
                      </button>
                    ))}
                  </div>
                ) : null}
                {attachMenuOpen ? (
                  <div className="absolute bottom-full left-2 z-20 mb-2 w-52 rounded-xl bg-[#233138] shadow-xl border border-white/10 overflow-hidden">
                    <button
                      type="button"
                      className="w-full flex items-center gap-3 px-3 py-2.5 text-sm hover:bg-white/5"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => {
                        triggerFileInput(photoInputRef);
                        setAttachMenuOpen(false);
                      }}
                    >
                      <ImageIcon className="h-4 w-4 text-purple-400" /> Photos &amp; videos
                    </button>
                    <button
                      type="button"
                      className="w-full flex items-center gap-3 px-3 py-2.5 text-sm hover:bg-white/5"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => {
                        triggerFileInput(cameraInputRef);
                        setAttachMenuOpen(false);
                      }}
                    >
                      <Camera className="h-4 w-4 text-pink-400" /> Camera
                    </button>
                    <button
                      type="button"
                      className="w-full flex items-center gap-3 px-3 py-2.5 text-sm hover:bg-white/5"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => {
                        triggerFileInput(docInputRef);
                        setAttachMenuOpen(false);
                      }}
                    >
                      <FileText className="h-4 w-4 text-sky-400" /> Document
                    </button>
                    <button
                      type="button"
                      className="w-full flex items-center gap-3 px-3 py-2.5 text-sm hover:bg-white/5"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => {
                        triggerFileInput(audioInputRef);
                        setAttachMenuOpen(false);
                      }}
                    >
                      <Mic className="h-4 w-4 text-amber-400" /> Audio file
                    </button>
                    <button
                      type="button"
                      className="w-full flex items-center gap-3 px-3 py-2.5 text-sm hover:bg-white/5"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => void startVoiceNote()}
                    >
                      <Mic className="h-4 w-4 text-orange-400" />{" "}
                      {canUseLiveMic() ? "Record voice" : "Voice / audio file"}
                    </button>
                  </div>
                ) : null}
                <div className="flex items-end gap-1.5 min-w-0">
                  {authed && active._id !== GUEST_AI_ID ? (
                    <button
                      type="button"
                      title="Attach"
                      onClick={() => {
                        setEmojiOpen(false);
                        setAttachMenuOpen((v) => !v);
                      }}
                      className="h-11 w-10 rounded-full flex items-center justify-center text-slate-300 hover:bg-white/10"
                    >
                      <Paperclip className="h-5 w-5" />
                    </button>
                  ) : null}
                  <button
                    type="button"
                    title="Emoji"
                    onClick={() => {
                      setAttachMenuOpen(false);
                      setEmojiOpen((v) => !v);
                    }}
                    className="h-11 w-10 rounded-full flex items-center justify-center text-slate-300 hover:bg-white/10"
                  >
                    <Smile className="h-5 w-5" />
                  </button>
                  <textarea
                    ref={textareaRef}
                    value={text}
                    onChange={(e) => handleTextChange(e.target.value)}
                    rows={1}
                    placeholder={
                      active?.type === "group" ? "Type a message — use @ to mention" : "Type a message"
                    }
                    className="flex-1 min-w-0 resize-none rounded-xl bg-[#2a3942] px-3 py-2.5 text-sm outline-none max-h-28"
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && !e.shiftKey) {
                        e.preventDefault();
                        void send();
                      }
                    }}
                  />
                  {recording ? (
                    <button
                      type="button"
                      onClick={stopVoiceNote}
                      className="h-11 w-11 rounded-full bg-red-600 text-white flex items-center justify-center animate-pulse"
                      aria-label="Stop recording"
                    >
                      <Square className="h-4 w-4 fill-current" />
                    </button>
                  ) : text.trim() || pendingAttach ? (
                    <button
                      type="submit"
                      disabled={sending}
                      className="h-11 w-11 rounded-full bg-[#25D366] text-[#111] flex items-center justify-center disabled:opacity-40"
                      aria-label="Send"
                    >
                      <Send className="h-5 w-5" />
                    </button>
                  ) : authed && active._id !== GUEST_AI_ID ? (
                    <button
                      type="button"
                      onClick={() => void startVoiceNote()}
                      className="h-11 w-11 rounded-full bg-[#25D366] text-[#111] flex items-center justify-center"
                      title={
                        canUseLiveMic()
                          ? "Record voice note"
                          : "Attach audio (live mic needs HTTPS or localhost)"
                      }
                      aria-label={canUseLiveMic() ? "Record voice note" : "Attach audio file"}
                    >
                      <Mic className="h-5 w-5" />
                    </button>
                  ) : (
                    <button
                      type="submit"
                      disabled
                      className="h-11 w-11 rounded-full bg-[#25D366] text-[#111] flex items-center justify-center opacity-40"
                      aria-label="Send"
                    >
                      <Send className="h-5 w-5" />
                    </button>
                  )}
                </div>
              </form>
            </>
          ) : null}
        </div>
      ) : null}

      {preview ? (
        <div
          className="fixed inset-0 z-[100] bg-black/90 flex items-center justify-center p-4"
          onClick={() => setPreview(null)}
        >
          <div
            className="relative flex h-[min(90vh,52rem)] w-[min(100%,64rem)] flex-col overflow-hidden rounded-xl bg-[#111b21]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-3 border-b border-white/10 px-4 py-3">
              <p className="min-w-0 flex-1 truncate text-sm font-medium text-white">{preview.name}</p>
              <a
                href={preview.url}
                target="_blank"
                rel="noreferrer"
                className="rounded-full px-3 py-1.5 text-xs font-medium text-emerald-300 hover:bg-white/10"
              >
                Open
              </a>
              <button
                type="button"
                className="rounded-full px-3 py-1.5 text-xs font-medium text-white hover:bg-white/10"
                disabled={downloadState[preview.url] === "saving"}
                onClick={() => void downloadFile(preview.url, preview.name)}
              >
                {downloadState[preview.url] === "saving"
                  ? "Downloading…"
                  : downloadState[preview.url] === "saved"
                    ? "Downloaded"
                    : downloadState[preview.url] === "failed"
                      ? "Download failed"
                      : "Download"}
              </button>
              <button
                type="button"
                className="p-2 rounded-full bg-white/10 text-white"
                onClick={() => setPreview(null)}
                aria-label="Close"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            {previewError ? <p className="px-4 py-2 text-sm text-red-300">{previewError}</p> : null}
            <div className="min-h-0 flex-1 bg-black">
              {previewError ? null : previewMode(preview) === "image" ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={preview.url}
                  alt={preview.name}
                  className="h-full w-full object-contain"
                  onError={() => setPreviewError("This file is no longer on the server, so it cannot be opened.")}
                />
              ) : previewMode(preview) === "pdf" ? (
                <iframe title={preview.name} src={preview.url} className="h-full w-full bg-white" />
              ) : (
                <div className="flex h-full flex-col items-center justify-center gap-4 px-6 text-center text-slate-200">
                  <FileText className="h-14 w-14 text-emerald-300" />
                  <p className="max-w-md text-sm">
                    Word, PowerPoint, and Excel files open in the app on this computer. Download the file, or use Open.
                  </p>
                  <a
                    href={preview.url}
                    target="_blank"
                    rel="noreferrer"
                    className="rounded-full bg-[#25D366] px-5 py-2 text-sm font-semibold text-[#111]"
                  >
                    Open {preview.name}
                  </a>
                </div>
              )}
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
