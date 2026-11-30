"use client";

import React, { forwardRef, useEffect, useImperativeHandle, useRef, useState } from "react";
import { Mic, MicOff, Phone, PhoneOff } from "lucide-react";
import { chatApi, getChatViewerIds, type ChatConversation, type ChatMessage } from "@/lib/chatApi";
import { getBackendUrl } from "@/lib/getBackendUrl";
import realtimeNotificationService from "@/services/realtimeNotificationService";

const ICE_SERVERS: RTCIceServer[] = [{ urls: "stun:stun.l.google.com:19302" }];
const AI_ID = "ressichem_ai_bot";

type CallKind = "invite" | "accept" | "reject" | "cancel" | "hangup" | "offer" | "answer" | "ice" | "busy";

type CallSignal = {
  kind: CallKind;
  callId: string;
  conversationId: string;
  fromUserId: string;
  fromName: string;
  fromTabId: string;
  toTabId: string;
  toUserIds: string[];
  sdp?: RTCSessionDescriptionInit | null;
  candidate?: RTCIceCandidateInit | null;
};

type Phase = "idle" | "outgoing" | "incoming" | "active" | "ai";

type Session = {
  callId: string;
  conversationId: string;
  name: string;
  phase: Phase;
  ai: boolean;
  muted: boolean;
  status: string;
  startedAt: number | null;
};

export type VoiceCallHandle = {
  start: (conversation: ChatConversation) => void;
};

function myName() {
  if (typeof window === "undefined") return "Teammate";
  const email = localStorage.getItem("userEmail") || "";
  const local = email.split("@")[0]?.replace(/[._]/g, " ").trim();
  return local || "Teammate";
}

function tabId() {
  const key = "ressichem-call-tab";
  const existing = sessionStorage.getItem(key);
  if (existing) return existing;
  const next = Math.random().toString(36).slice(2);
  sessionStorage.setItem(key, next);
  return next;
}

function otherIds(conversation: ChatConversation) {
  const mine = new Set(getChatViewerIds());
  const ids = new Set<string>();
  for (const person of conversation.participants || []) {
    for (const id of [person.userId, person.mongoId]) {
      const value = String(id || "");
      if (!value || value === AI_ID || mine.has(value)) continue;
      ids.add(value);
    }
  }
  for (const id of conversation.participantUserIds || []) {
    const value = String(id || "");
    if (!value || value === AI_ID || mine.has(value)) continue;
    ids.add(value);
  }
  return [...ids];
}

function isAiChat(conversation: ChatConversation) {
  return conversation.type === "ai_bot" || conversation._id === "guest_ai";
}

function formatDuration(startedAt: number | null) {
  if (!startedAt) return "00:00";
  const seconds = Math.max(0, Math.floor((Date.now() - startedAt) / 1000));
  const min = String(Math.floor(seconds / 60)).padStart(2, "0");
  const sec = String(seconds % 60).padStart(2, "0");
  return `${min}:${sec}`;
}

function unlockPlayback() {
  const audio = document.createElement("audio");
  audio.autoplay = true;
  audio.muted = true;
  audio.setAttribute("playsinline", "true");
  document.body.appendChild(audio);
  void audio.play().finally(() => audio.remove());
}

function plainSpeech(text: string) {
  return text
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/[*_#>`[\]]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export const VoiceCallHost = forwardRef<VoiceCallHandle, { authed: boolean }>(function VoiceCallHost({ authed }, ref) {
  const [session, setSession] = useState<Session | null>(null);
  const [tick, setTick] = useState(0);
  const [caption, setCaption] = useState("");
  const sessionRef = useRef<Session | null>(null);
  const pcs = useRef<Map<string, RTCPeerConnection>>(new Map());
  const localStream = useRef<MediaStream | null>(null);
  const remoteAudio = useRef<Map<string, HTMLAudioElement>>(new Map());
  const iceQueue = useRef<Map<string, RTCIceCandidateInit[]>>(new Map());
  const accepted = useRef<Set<string>>(new Set());
  const declined = useRef<Set<string>>(new Set());
  const peerTabs = useRef<Map<string, string>>(new Map());
  const targets = useRef<string[]>([]);
  const aiWait = useRef<((text: string) => void) | null>(null);
  const caller = useRef(false);
  const stopRing = useRef<(() => void) | null>(null);
  const ringTimer = useRef<number | null>(null);
  const recognition = useRef<any>(null);
  const speaking = useRef(false);
  const meTab = useRef("");

  useEffect(() => {
    meTab.current = tabId();
  }, []);

  useEffect(() => {
    sessionRef.current = session;
  }, [session]);

  useEffect(() => {
    if (!session || (session.phase !== "active" && session.phase !== "ai")) return;
    const timer = window.setInterval(() => setTick((n) => n + 1), 1000);
    return () => window.clearInterval(timer);
  }, [session?.phase, session?.callId]);

  const endLocal = (status = "") => {
    stopRing.current?.();
    stopRing.current = null;
    if (ringTimer.current) window.clearTimeout(ringTimer.current);
    ringTimer.current = null;
    localStream.current?.getTracks().forEach((track) => track.stop());
    localStream.current = null;
    sessionRef.current = null;
    pcs.current.forEach((pc) => pc.close());
    pcs.current.clear();
    remoteAudio.current.forEach((audio) => {
      audio.srcObject = null;
      audio.remove();
    });
    remoteAudio.current.clear();
    iceQueue.current.clear();
    accepted.current.clear();
    declined.current.clear();
    peerTabs.current.clear();
    targets.current = [];
    aiWait.current = null;
    caller.current = false;
    try {
      recognition.current?.stop();
    } catch {
      /* already stopped */
    }
    recognition.current = null;
    window.speechSynthesis?.cancel();
    speaking.current = false;
    if (status) {
      setSession((current) => (current ? { ...current, phase: "idle", callId: "", status } : current));
      window.setTimeout(() => setSession(null), 4500);
      setCaption("");
      return;
    }
    setSession(null);
    setCaption("");
  };

  const signal = (body: Omit<CallSignal, "fromUserId" | "fromTabId" | "fromName"> & { toUserIds: string[] }) => {
    realtimeNotificationService.sendCallSignal({
      ...body,
      fromName: myName(),
      fromTabId: meTab.current,
    });
  };

  const beginRing = () => {
    stopRing.current?.();
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    void ctx.resume().catch(() => null);
    let stopped = false;
    const beep = () => {
      if (stopped) return;
      const tones = [440, 480];
      tones.forEach((frequency, index) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.frequency.value = frequency;
        gain.gain.value = 0.05;
        osc.connect(gain);
        gain.connect(ctx.destination);
        const start = ctx.currentTime + index * 0.18;
        osc.start(start);
        osc.stop(start + 0.16);
      });
    };
    beep();
    const timer = window.setInterval(beep, 1600);
    stopRing.current = () => {
      stopped = true;
      window.clearInterval(timer);
      ctx.close().catch(() => null);
    };
  };

  const attachRemote = (userId: string, stream: MediaStream) => {
    let audio = remoteAudio.current.get(userId);
    if (!audio) {
      audio = document.createElement("audio");
      audio.autoplay = true;
      audio.setAttribute("playsinline", "true");
      document.body.appendChild(audio);
      remoteAudio.current.set(userId, audio);
    }
    audio.srcObject = stream;
    void audio.play().catch(() => null);
    setSession((current) =>
      current && current.phase !== "ai"
        ? { ...current, phase: "active", status: "Connected", startedAt: current.startedAt || Date.now() }
        : current
    );
    stopRing.current?.();
    stopRing.current = null;
    if (ringTimer.current) window.clearTimeout(ringTimer.current);
  };

  const ensureMic = async () => {
    if (localStream.current) return localStream.current;
    const secure =
      window.isSecureContext || window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1";
    if (!secure || !navigator.mediaDevices?.getUserMedia) {
      throw new Error("The browser blocks the microphone on this address. Open the app on localhost or HTTPS to place a voice call.");
    }
    const stream = await new Promise<MediaStream>((resolve, reject) => {
      const timer = window.setTimeout(() => {
        reject(new Error("No microphone responded. Connect a mic, allow it for this site, and try again."));
      }, 8000);
      navigator.mediaDevices.getUserMedia({ audio: true, video: false }).then(
        (value) => {
          window.clearTimeout(timer);
          resolve(value);
        },
        (err: DOMException) => {
          window.clearTimeout(timer);
          const name = err?.name || "";
          if (name === "NotFoundError" || name === "DevicesNotFoundError") {
            reject(new Error("No microphone was found. Connect a mic and try the call again."));
            return;
          }
          if (name === "NotAllowedError" || name === "SecurityError") {
            reject(new Error("Microphone permission is blocked. Allow the mic for this site and try again."));
            return;
          }
          reject(err instanceof Error ? err : new Error("Microphone permission is required for a voice call"));
        }
      );
    });
    localStream.current = stream;
    return stream;
  };

  const makePeer = (remoteUserId: string, callId: string) => {
    const existing = pcs.current.get(remoteUserId);
    if (existing) return existing;
    const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });
    pcs.current.set(remoteUserId, pc);
    localStream.current?.getTracks().forEach((track) => pc.addTrack(track, localStream.current as MediaStream));
    pc.onicecandidate = (event) => {
      if (!event.candidate || !sessionRef.current) return;
      signal({
        kind: "ice",
        callId,
        conversationId: sessionRef.current.conversationId,
        toUserIds: [remoteUserId],
        toTabId: peerTabs.current.get(remoteUserId) || "",
        candidate: event.candidate.toJSON(),
      });
    };
    pc.ontrack = (event) => {
      const [stream] = event.streams;
      if (stream) attachRemote(remoteUserId, stream);
    };
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === "failed") {
        setSession((current) => (current ? { ...current, status: "Connection failed" } : current));
      }
    };
    return pc;
  };

  const sendOffer = async (remoteUserId: string) => {
    const current = sessionRef.current;
    if (!current) return;
    const pc = makePeer(remoteUserId, current.callId);
    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    signal({
      kind: "offer",
      callId: current.callId,
      conversationId: current.conversationId,
      toUserIds: [remoteUserId],
      toTabId: peerTabs.current.get(remoteUserId) || "",
      sdp: pc.localDescription,
    });
  };

  useImperativeHandle(ref, () => ({
    start(conversation) {
      if (sessionRef.current && sessionRef.current.phase !== "idle") {
        setSession((current) => (current ? { ...current, status: "Already on a call" } : current));
        return;
      }
      if (isAiChat(conversation)) {
        const next: Session = {
          callId: `ai_${Date.now()}`,
          conversationId: conversation._id,
          name: conversation.name || "Ressichem AI",
          phase: "ai",
          ai: true,
          muted: false,
          status: "Starting microphone…",
          startedAt: Date.now(),
        };
        setSession(next);
        sessionRef.current = next;
        void startAi(conversation, next);
        return;
      }
      const ids = otherIds(conversation);
      if (!ids.length) {
        setSession({
          callId: "",
          conversationId: conversation._id,
          name: conversation.name,
          phase: "idle",
          ai: false,
          muted: false,
          status: "Nobody else is in this chat to call",
          startedAt: null,
        });
        window.setTimeout(() => setSession(null), 1800);
        return;
      }
      const callId = `call_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      const next: Session = {
        callId,
        conversationId: conversation._id,
        name: conversation.name,
        phase: "outgoing",
        ai: false,
        muted: false,
        status: "Starting microphone…",
        startedAt: null,
      };
      targets.current = ids;
      accepted.current = new Set();
      declined.current = new Set();
      peerTabs.current = new Map();
      caller.current = true;
      setSession(next);
      sessionRef.current = next;
      void startPeople(conversation, ids, next);
    },
  }));

  const startPeople = async (conversation: ChatConversation, ids: string[], next: Session) => {
    try {
      unlockPlayback();
      await ensureMic();
      beginRing();
      const ringing: Session = { ...next, status: "Ringing…" };
      setSession(ringing);
      sessionRef.current = ringing;
      signal({
        kind: "invite",
        callId: next.callId,
        conversationId: conversation._id,
        toUserIds: ids,
        toTabId: "",
      });
      ringTimer.current = window.setTimeout(() => {
        if (
          sessionRef.current?.callId === next.callId &&
          sessionRef.current.phase === "outgoing" &&
          accepted.current.size === 0
        ) {
          signal({ kind: "cancel", callId: next.callId, conversationId: conversation._id, toUserIds: ids, toTabId: "" });
          endLocal("No answer");
        }
      }, 45000);
    } catch (err) {
      endLocal(err instanceof Error ? err.message : "Microphone permission is required for a voice call");
    }
  };

  const acceptIncoming = async () => {
    const current = sessionRef.current;
    if (!current || current.phase !== "incoming") return;
    try {
      await ensureMic();
      stopRing.current?.();
      if (ringTimer.current) window.clearTimeout(ringTimer.current);
      ringTimer.current = null;
      unlockPlayback();
      setSession({ ...current, phase: "outgoing", status: "Connecting…" });
      signal({
        kind: "accept",
        callId: current.callId,
        conversationId: current.conversationId,
        toUserIds: targets.current,
        toTabId: "",
      });
    } catch (err) {
      signal({
        kind: "reject",
        callId: current.callId,
        conversationId: current.conversationId,
        toUserIds: targets.current,
        toTabId: "",
      });
      endLocal(err instanceof Error ? err.message : "Microphone permission is required");
    }
  };

  const decline = () => {
    const current = sessionRef.current;
    if (!current) return;
    const kind: CallKind =
      current.phase === "incoming" ? "reject" : caller.current && accepted.current.size === 0 ? "cancel" : "hangup";
    if (current.callId && targets.current.length) {
      try {
        signal({
          kind,
          callId: current.callId,
          conversationId: current.conversationId,
          toUserIds: targets.current,
          toTabId: "",
        });
      } catch {
        /* already offline */
      }
    }
    endLocal(kind === "reject" ? "" : "Call ended");
  };

  const toggleMute = () => {
    const track = localStream.current?.getAudioTracks()[0];
    const enabled = track ? !track.enabled : Boolean(sessionRef.current?.muted);
    localStream.current?.getAudioTracks().forEach((item) => {
      item.enabled = enabled;
    });
    if (sessionRef.current) sessionRef.current = { ...sessionRef.current, muted: !enabled };
    setSession((current) => (current ? { ...current, muted: !enabled } : current));
    const live = sessionRef.current;
    if (live?.phase === "ai") {
      if (enabled) {
        try {
          recognition.current?.start();
        } catch {
          /* already running */
        }
      } else {
        try {
          recognition.current?.stop();
        } catch {
          /* already stopped */
        }
      }
    }
  };

  const startAi = async (conversation: ChatConversation, next: Session) => {
    const SpeechRecognitionCtor =
      (window as unknown as { SpeechRecognition?: new () => any; webkitSpeechRecognition?: new () => any }).SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: new () => any }).webkitSpeechRecognition;
    if (!SpeechRecognitionCtor) {
      endLocal("This browser cannot place a voice call. Use Chrome.");
      return;
    }
    try {
      await ensureMic();
      localStream.current?.getTracks().forEach((track) => track.stop());
      localStream.current = null;
    } catch (err) {
      endLocal(err instanceof Error ? err.message : "Microphone permission is required");
      return;
    }
    const listening: Session = { ...next, status: "Listening…" };
    setSession(listening);
    sessionRef.current = listening;
    const rec = new SpeechRecognitionCtor();
    rec.continuous = true;
    rec.interimResults = true;
    rec.lang = "en-US";
    recognition.current = rec;
    const ask = async (heard: string) => {
      if (!sessionRef.current || sessionRef.current.phase !== "ai" || speaking.current) return;
      setCaption(heard);
      setSession((current) => (current ? { ...current, status: "Thinking…" } : current));
      speaking.current = true;
      try {
        rec.stop();
      } catch {
        /* restart after the reply */
      }
      let reply = "";
      try {
        if (authed && conversation._id !== "guest_ai") {
          const heardReply = new Promise<string>((resolve) => {
            const timer = window.setTimeout(() => resolve(""), 8000);
            aiWait.current = (text) => {
              window.clearTimeout(timer);
              resolve(text);
            };
          });
          await chatApi.sendMessage(conversation._id, heard);
          reply = await heardReply;
          aiWait.current = null;
          if (!reply) reply = "I could not hear a reply.";
        } else {
          const res = await fetch(`${getBackendUrl()}/api/ai/public/chat`, {
            method: "POST",
            headers: { "Content-Type": "application/json", "x-company-id": "RESSICHEM" },
            body: JSON.stringify({ message: heard, context: "guest" }),
          });
          const data = await res.json().catch(() => ({}));
          if (!res.ok) throw new Error(data?.message || "The assistant could not answer");
          reply = data?.data?.reply || "I could not hear a reply.";
        }
      } catch (err) {
        aiWait.current = null;
        reply = err instanceof Error ? err.message : "The assistant could not answer";
      }
      speaking.current = false;
      speakAi(reply);
    };
    rec.onresult = (event: any) => {
      let finalText = "";
      let interim = "";
      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        const piece = event.results[i][0]?.transcript || "";
        if (event.results[i].isFinal) finalText += piece;
        else interim += piece;
      }
      if (interim) setCaption(interim);
      if (finalText.trim()) void ask(finalText.trim());
    };
    rec.onend = () => {
      const live = sessionRef.current;
      if (live?.phase === "ai" && !speaking.current && !live.muted) {
        try {
          rec.start();
        } catch {
          /* start can throw if it is already running */
        }
      }
    };
    rec.start();
    speakAi("Hello. I'm listening.");
  };

  const speakAi = (text: string) => {
    const spoken = plainSpeech(text);
    if (!spoken || !window.speechSynthesis) {
      speaking.current = false;
      const live = sessionRef.current;
      if (live?.phase === "ai" && !live.muted) {
        try {
          recognition.current?.start();
        } catch {
          /* already running */
        }
      }
      return;
    }
    speaking.current = true;
    try {
      recognition.current?.stop();
    } catch {
      /* already stopped */
    }
    setSession((current) => (current && current.phase === "ai" ? { ...current, status: "Speaking…" } : current));
    setCaption(spoken);
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(spoken);
    utterance.lang = "en-US";
    utterance.onend = () => {
      speaking.current = false;
      const live = sessionRef.current;
      setSession((current) => (current && current.phase === "ai" ? { ...current, status: "Listening…" } : current));
      if (live?.phase === "ai" && !live.muted) {
        try {
          recognition.current?.start();
        } catch {
          /* already started */
        }
      }
    };
    window.speechSynthesis.speak(utterance);
  };

  useEffect(() => {
    const onChat = (payload: { type?: string; message?: ChatMessage }) => {
      const current = sessionRef.current;
      if (!current || current.phase !== "ai" || payload?.type !== "chat_message" || !payload.message) return;
      const message = payload.message;
      if (String(message.conversationId) !== String(current.conversationId)) return;
      if (message.senderUserId !== AI_ID) return;
      if (aiWait.current) {
        const deliver = aiWait.current;
        aiWait.current = null;
        deliver(message.text);
        return;
      }
      speakAi(message.text);
    };
    realtimeNotificationService.addChatListener(onChat);
    return () => realtimeNotificationService.removeChatListener(onChat);
  }, []);

  useEffect(() => {
    const onSignal = async (incoming: CallSignal) => {
      if (!incoming?.callId || !incoming.kind) return;
      if (incoming.toTabId && incoming.toTabId !== meTab.current) return;
      const mine = new Set(getChatViewerIds());
      if (incoming.fromUserId && mine.has(String(incoming.fromUserId))) return;
      const current = sessionRef.current;

      if (incoming.kind === "invite") {
        if (current && current.phase !== "idle") {
          try {
            signal({
              kind: "busy",
              callId: incoming.callId,
              conversationId: incoming.conversationId,
              toUserIds: [incoming.fromUserId],
              toTabId: incoming.fromTabId,
            });
          } catch {
            /* ignore */
          }
          return;
        }
        targets.current = [incoming.fromUserId];
        caller.current = false;
        if (incoming.fromTabId) peerTabs.current.set(incoming.fromUserId, incoming.fromTabId);
        const next: Session = {
          callId: incoming.callId,
          conversationId: incoming.conversationId,
          name: incoming.fromName || "Incoming call",
          phase: "incoming",
          ai: false,
          muted: false,
          status: "Incoming voice call",
          startedAt: null,
        };
        setSession(next);
        sessionRef.current = next;
        beginRing();
        ringTimer.current = window.setTimeout(() => {
          if (sessionRef.current?.callId === incoming.callId && sessionRef.current.phase === "incoming") {
            try {
              signal({
                kind: "reject",
                callId: incoming.callId,
                conversationId: incoming.conversationId,
                toUserIds: [incoming.fromUserId],
                toTabId: "",
              });
            } catch {
              /* ignore */
            }
            endLocal("Missed call");
          }
        }, 45000);
        return;
      }

      if (!current || current.phase === "idle" || current.callId !== incoming.callId) return;

      if (incoming.kind === "busy" || incoming.kind === "reject") {
        if (targets.current.length > 1) {
          declined.current.add(incoming.fromUserId);
          const stillWaiting = targets.current.some(
            (id) => !accepted.current.has(id) && !declined.current.has(id)
          );
          if (!stillWaiting && accepted.current.size === 0) {
            endLocal(incoming.kind === "busy" ? "Everyone is busy" : "Call declined");
          }
          return;
        }
        endLocal(
          incoming.kind === "busy" ? `${incoming.fromName || "They"} is on another call` : "Call declined"
        );
        return;
      }
      if (incoming.kind === "cancel") {
        endLocal("Call ended");
        return;
      }
      if (incoming.kind === "hangup") {
        const pc = pcs.current.get(incoming.fromUserId);
        pc?.close();
        pcs.current.delete(incoming.fromUserId);
        const audio = remoteAudio.current.get(incoming.fromUserId);
        if (audio) {
          audio.srcObject = null;
          audio.remove();
          remoteAudio.current.delete(incoming.fromUserId);
        }
        accepted.current.delete(incoming.fromUserId);
        const stillWaiting = targets.current.some(
          (id) => !accepted.current.has(id) && !declined.current.has(id)
        );
        if (pcs.current.size === 0 && !stillWaiting) endLocal("Call ended");
        return;
      }
      if (incoming.kind === "accept") {
        if (accepted.current.has(incoming.fromUserId)) return;
        accepted.current.add(incoming.fromUserId);
        if (incoming.fromTabId) peerTabs.current.set(incoming.fromUserId, incoming.fromTabId);
        stopRing.current?.();
        setSession((row) => (row ? { ...row, status: "Connecting…", phase: "outgoing" } : row));
        try {
          await sendOffer(incoming.fromUserId);
        } catch (err) {
          endLocal(err instanceof Error ? err.message : "Could not start the call");
        }
        return;
      }
      if (incoming.kind === "offer" && incoming.sdp) {
        try {
          await ensureMic();
          const pc = makePeer(incoming.fromUserId, current.callId);
          await pc.setRemoteDescription(incoming.sdp);
          const queued = iceQueue.current.get(incoming.fromUserId) || [];
          iceQueue.current.delete(incoming.fromUserId);
          for (const candidate of queued) {
            await pc.addIceCandidate(candidate).catch(() => null);
          }
          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);
          signal({
            kind: "answer",
            callId: current.callId,
            conversationId: current.conversationId,
            toUserIds: [incoming.fromUserId],
            toTabId: incoming.fromTabId,
            sdp: pc.localDescription,
          });
        } catch (err) {
          endLocal(err instanceof Error ? err.message : "Could not answer the call");
        }
        return;
      }
      if (incoming.kind === "answer" && incoming.sdp) {
        const pc = pcs.current.get(incoming.fromUserId);
        if (pc && !pc.currentRemoteDescription) {
          await pc.setRemoteDescription(incoming.sdp).catch(() => null);
          const queued = iceQueue.current.get(incoming.fromUserId) || [];
          iceQueue.current.delete(incoming.fromUserId);
          for (const candidate of queued) {
            await pc.addIceCandidate(candidate).catch(() => null);
          }
        }
        return;
      }
      if (incoming.kind === "ice" && incoming.candidate) {
        const pc = pcs.current.get(incoming.fromUserId);
        if (!pc || !pc.remoteDescription) {
          const list = iceQueue.current.get(incoming.fromUserId) || [];
          list.push(incoming.candidate);
          iceQueue.current.set(incoming.fromUserId, list);
          return;
        }
        await pc.addIceCandidate(incoming.candidate).catch(() => null);
      }
    };
    realtimeNotificationService.addCallListener(onSignal);
    return () => realtimeNotificationService.removeCallListener(onSignal);
  }, []);

  if (!session) return null;

  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/70 p-4">
      <div className="w-full max-w-sm rounded-3xl bg-[#111b21] px-6 py-8 text-center text-white shadow-2xl">
        <div className="mx-auto mb-4 flex h-20 w-20 items-center justify-center rounded-full bg-[#25D366] text-2xl font-semibold text-[#111]">
          <Phone className="h-8 w-8" />
        </div>
        <p className="text-lg font-semibold">{session.name}</p>
        <p className="mt-1 text-sm text-slate-300">
          {session.phase === "active" || session.phase === "ai"
            ? `${session.status} · ${formatDuration(session.startedAt)}`
            : session.status}
          <span className="hidden">{tick}</span>
        </p>
        {caption ? <p className="mt-3 text-sm text-slate-200">{caption}</p> : null}
        <div className="mt-8 flex items-center justify-center gap-4">
          {session.phase === "incoming" ? (
            <>
              <button
                type="button"
                onClick={decline}
                className="flex h-14 w-14 items-center justify-center rounded-full bg-red-600"
                aria-label="Decline call"
              >
                <PhoneOff className="h-6 w-6" />
              </button>
              <button
                type="button"
                onClick={() => void acceptIncoming()}
                className="flex h-14 w-14 items-center justify-center rounded-full bg-[#25D366] text-[#111]"
                aria-label="Accept call"
              >
                <Phone className="h-6 w-6" />
              </button>
            </>
          ) : session.phase === "idle" ? null : (
            <>
              <button
                type="button"
                onClick={toggleMute}
                className="flex h-14 w-14 items-center justify-center rounded-full bg-[#202c33]"
                aria-label={session.muted ? "Unmute" : "Mute"}
              >
                {session.muted ? <MicOff className="h-6 w-6" /> : <Mic className="h-6 w-6" />}
              </button>
              <button
                type="button"
                onClick={decline}
                className="flex h-14 w-14 items-center justify-center rounded-full bg-red-600"
                aria-label="End call"
              >
                <PhoneOff className="h-6 w-6" />
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
});
