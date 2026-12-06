import React, { createContext, useContext, useEffect, useRef, useState, useCallback } from 'react';
import { ChatThread, Product } from '../types';
import { useMarket } from './MarketContext';
import { isEffectiveLoggedIn, isEffectiveAdmin } from '../utils/authOwnership';
import { isPhoneVisibleToBuyers, validateBangladeshiPhone } from '../utils/phoneUtils';

export type AudioCallStatus =
  | 'idle'
  | 'acquiring_mic'
  | 'dialing'
  | 'ringing'
  | 'incoming'
  | 'connecting'
  | 'connected'
  | 'offline'
  | 'declined'
  | 'error'
  | 'ended';

export interface ActiveCallSessionUI {
  callId: string;
  direction: 'outgoing' | 'incoming';
  status: AudioCallStatus;
  peerName: string;
  peerUserId?: string;
  peerEmail?: string;
  peerPhone?: string;
  productId?: string;
  productTitle?: string;
  productImage?: string;
  threadId?: string;
  telLink?: string;
  waLink?: string;
  displayPhone?: string;
  errorMessage?: string;
  durationSeconds: number;
  isMuted: boolean;
  isSpeakerOn: boolean;
  callbackSent?: boolean;
}

export interface StartAudioCallParams {
  thread?: ChatThread;
  product?: Product;
  targetUserId?: string;
  targetEmail?: string;
  targetPhone?: string;
  targetName?: string;
  productTitle?: string;
  productImage?: string;
  telLink?: string;
  waLink?: string;
  displayPhone?: string;
}

interface AudioCallContextValue {
  callSession: ActiveCallSessionUI | null;
  wsConnected: boolean;
  startAudioCall: (params: StartAudioCallParams) => Promise<void>;
  answerIncomingCall: () => Promise<void>;
  declineIncomingCall: () => void;
  hangupCall: () => void;
  toggleMute: () => void;
  toggleSpeaker: () => void;
  sendCallbackMessage: () => void;
  dismissCallOverlay: () => void;
}

const AudioCallContext = createContext<AudioCallContextValue | undefined>(undefined);

const RTC_CONFIG: RTCConfiguration = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun2.l.google.com:19302' },
  ],
};

function normalizeTelAndWa(rawPhone: string, productTitle: string, language: 'bn' | 'en') {
  const trimmed = String(rawPhone || '').trim();
  if (!trimmed) return { telLink: '', waLink: '', displayPhone: '' };
  const parsed = validateBangladeshiPhone(trimmed, language);
  if (parsed.isValid) {
    const waText = encodeURIComponent(
      language === 'bn'
        ? `আসসালামু আলাইকুম, MarketBD.Net-এ "${productTitle || 'বিজ্ঞাপন'}" নিয়ে কথা বলতে চাচ্ছি।`
        : `Hi, calling regarding "${productTitle || 'listing'}" on MarketBD.Net.`
    );
    return {
      telLink: parsed.telLink,
      waLink: `https://wa.me/88${parsed.normalized}?text=${waText}`,
      displayPhone: parsed.formatted,
    };
  }
  const cleanDigits = trimmed.replace(/[^\d+]/g, '');
  return cleanDigits.length >= 8
    ? { telLink: `tel:${cleanDigits}`, waLink: '', displayPhone: trimmed }
    : { telLink: '', waLink: '', displayPhone: '' };
}

export const AudioCallProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const {
    currentUser,
    isLoggedIn,
    userRole,
    language,
    products,
    openAuthModal,
    sendMessage,
    openChatForProduct,
  } = useMarket();

  const [callSession, setCallSession] = useState<ActiveCallSessionUI | null>(null);
  const [wsConnected, setWsConnected] = useState(false);

  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimerRef = useRef<number | null>(null);
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const remoteAudioRef = useRef<HTMLAudioElement | null>(null);
  const pendingIceRef = useRef<RTCIceCandidateInit[]>([]);
  const incomingOfferRef = useRef<RTCSessionDescriptionInit | null>(null);
  const ringTimeoutRef = useRef<number | null>(null);
  const callTimerRef = useRef<number | null>(null);
  const toneIntervalRef = useRef<number | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const callSessionRef = useRef<ActiveCallSessionUI | null>(null);

  useEffect(() => {
    callSessionRef.current = callSession;
  }, [callSession]);

  const stopTones = useCallback(() => {
    if (toneIntervalRef.current !== null) {
      window.clearInterval(toneIntervalRef.current);
      toneIntervalRef.current = null;
    }
  }, []);

  const playSingleBeep = useCallback((freqA: number, freqB: number, durationMs: number, gainLevel = 0.06) => {
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      if (!audioCtxRef.current || audioCtxRef.current.state === 'closed') {
        audioCtxRef.current = new AudioCtx();
      }
      const ctx = audioCtxRef.current;
      if (ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }
      const now = ctx.currentTime;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.exponentialRampToValueAtTime(gainLevel, now + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + durationMs / 1000);
      gain.connect(ctx.destination);

      const osc1 = ctx.createOscillator();
      osc1.type = 'sine';
      osc1.frequency.setValueAtTime(freqA, now);
      osc1.connect(gain);
      osc1.start(now);
      osc1.stop(now + durationMs / 1000);

      if (freqB > 0) {
        const osc2 = ctx.createOscillator();
        osc2.type = 'sine';
        osc2.frequency.setValueAtTime(freqB, now);
        osc2.connect(gain);
        osc2.start(now);
        osc2.stop(now + durationMs / 1000);
      }
    } catch {
      // Ignore Web Audio restriction if blocked
    }
  }, []);

  const startTone = useCallback(
    (kind: 'ringback' | 'incoming') => {
      stopTones();
      const triggerPulse = () => {
        if (kind === 'ringback') {
          playSingleBeep(440, 480, 750, 0.045);
        } else {
          playSingleBeep(587.33, 880, 320, 0.07);
          window.setTimeout(() => {
            if (callSessionRef.current?.status === 'incoming') {
              playSingleBeep(659.25, 987.77, 360, 0.07);
            }
          }, 360);
        }
      };
      triggerPulse();
      toneIntervalRef.current = window.setInterval(triggerPulse, kind === 'ringback' ? 2800 : 2200);
    },
    [playSingleBeep, stopTones]
  );

  const cleanupMediaAndPeer = useCallback(() => {
    stopTones();
    if (ringTimeoutRef.current !== null) {
      window.clearTimeout(ringTimeoutRef.current);
      ringTimeoutRef.current = null;
    }
    if (callTimerRef.current !== null) {
      window.clearInterval(callTimerRef.current);
      callTimerRef.current = null;
    }
    if (pcRef.current) {
      try {
        pcRef.current.ontrack = null;
        pcRef.current.onicecandidate = null;
        pcRef.current.onconnectionstatechange = null;
        pcRef.current.close();
      } catch {}
      pcRef.current = null;
    }
    if (localStreamRef.current) {
      try {
        localStreamRef.current.getTracks().forEach(t => t.stop());
      } catch {}
      localStreamRef.current = null;
    }
    if (remoteAudioRef.current) {
      try {
        remoteAudioRef.current.srcObject = null;
      } catch {}
    }
    pendingIceRef.current = [];
    incomingOfferRef.current = null;
  }, [stopTones]);

  const sendWs = useCallback((payload: Record<string, any>): boolean => {
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) return false;
    try {
      ws.send(JSON.stringify(payload));
      return true;
    } catch {
      return false;
    }
  }, []);

  const registerCurrentIdentity = useCallback(
    (ws?: WebSocket | null) => {
      const targetWs = ws || wsRef.current;
      if (!targetWs || targetWs.readyState !== WebSocket.OPEN) return;
      if (!isEffectiveLoggedIn(isLoggedIn, currentUser)) return;
      const isAdminViewer = isEffectiveAdmin(isLoggedIn, currentUser, userRole);
      try {
        targetWs.send(
          JSON.stringify({
            type: 'call:register',
            userId: currentUser?.id || '',
            name: currentUser?.name || '',
            email: currentUser?.email || '',
            phone: currentUser?.phone || '',
            role: isAdminViewer ? 'admin' : currentUser?.role || 'buyer',
          })
        );
      } catch {}
    },
    [currentUser, isLoggedIn, userRole]
  );

  const createConfiguredPeerConnection = useCallback(
    (callId: string) => {
      const pc = new RTCPeerConnection(RTC_CONFIG);

      pc.onicecandidate = (evt) => {
        if (evt.candidate) {
          sendWs({
            type: 'call:ice',
            callId,
            candidate: evt.candidate.toJSON(),
          });
        }
      };

      pc.ontrack = (evt) => {
        const remoteStream = evt.streams?.[0];
        if (remoteAudioRef.current && remoteStream) {
          remoteAudioRef.current.srcObject = remoteStream;
          remoteAudioRef.current.play().catch(() => {});
        }
      };

      pc.onconnectionstatechange = () => {
        const st = pc.connectionState;
        if (st === 'connected') {
          stopTones();
          if (ringTimeoutRef.current !== null) {
            window.clearTimeout(ringTimeoutRef.current);
            ringTimeoutRef.current = null;
          }
          playSingleBeep(523.25, 659.25, 160, 0.05);
          setCallSession(prev => {
            if (!prev || prev.callId !== callId) return prev;
            if (prev.status === 'connected') return prev;
            return { ...prev, status: 'connected' };
          });
          if (callTimerRef.current === null) {
            callTimerRef.current = window.setInterval(() => {
              setCallSession(prev =>
                prev && prev.status === 'connected'
                  ? { ...prev, durationSeconds: prev.durationSeconds + 1 }
                  : prev
              );
            }, 1000);
          }
        } else if (st === 'failed' || st === 'disconnected' || st === 'closed') {
          const cur = callSessionRef.current;
          if (cur && cur.callId === callId && cur.status === 'connected') {
            cleanupMediaAndPeer();
            setCallSession(prev => (prev && prev.callId === callId ? { ...prev, status: 'ended' } : prev));
          }
        }
      };

      pcRef.current = pc;
      return pc;
    },
    [cleanupMediaAndPeer, playSingleBeep, sendWs, stopTones]
  );

  // Connect WebSocket signaling when logged in
  useEffect(() => {
    const logged = isEffectiveLoggedIn(isLoggedIn, currentUser);
    if (!logged) {
      if (reconnectTimerRef.current !== null) {
        window.clearTimeout(reconnectTimerRef.current);
        reconnectTimerRef.current = null;
      }
      if (wsRef.current) {
        try {
          wsRef.current.close();
        } catch {}
        wsRef.current = null;
      }
      setWsConnected(false);
      return;
    }

    let cancelled = false;
    let attempt = 0;

    const connect = () => {
      if (cancelled || typeof window === 'undefined') return;
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const url = `${proto}//${window.location.host}/ws/call`;
      let ws: WebSocket;
      try {
        ws = new WebSocket(url);
      } catch {
        scheduleReconnect();
        return;
      }

      wsRef.current = ws;

      ws.onopen = () => {
        if (cancelled) {
          ws.close();
          return;
        }
        attempt = 0;
        setWsConnected(true);
        registerCurrentIdentity(ws);
      };

      ws.onmessage = async (event) => {
        let msg: any = null;
        try {
          msg = JSON.parse(String(event.data || ''));
        } catch {
          return;
        }
        if (!msg || typeof msg !== 'object') return;
        const type = String(msg.type || '');
        const current = callSessionRef.current;

        if (type === 'call:ringing' && current && current.callId === msg.callId) {
          setCallSession(prev => (prev && prev.callId === msg.callId ? { ...prev, status: 'ringing' } : prev));
          return;
        }

        if (type === 'call:callee-offline' && current && current.callId === msg.callId) {
          cleanupMediaAndPeer();
          setCallSession(prev => (prev && prev.callId === msg.callId ? { ...prev, status: 'offline' } : prev));
          return;
        }

        if (type === 'call:incoming') {
          if (current && current.status !== 'idle' && current.status !== 'ended' && current.status !== 'offline' && current.status !== 'declined' && current.status !== 'error') {
            // Already on another active call -> auto busy decline
            sendWs({ type: 'call:reject', callId: msg.callId, reason: 'busy' });
            return;
          }
          incomingOfferRef.current = msg.sdp || null;
          pendingIceRef.current = [];
          const { telLink, waLink, displayPhone } = normalizeTelAndWa(msg.from?.phone || '', msg.productTitle || '', language);
          setCallSession({
            callId: msg.callId,
            direction: 'incoming',
            status: 'incoming',
            peerName: msg.from?.name || (language === 'bn' ? 'ক্রেতা / বিক্রেতা' : 'MarketBD Caller'),
            peerUserId: msg.from?.userId || '',
            peerEmail: msg.from?.email || '',
            peerPhone: msg.from?.phone || '',
            productId: msg.productId,
            productTitle: msg.productTitle,
            productImage: msg.productImage,
            threadId: msg.threadId,
            telLink,
            waLink,
            displayPhone,
            durationSeconds: 0,
            isMuted: false,
            isSpeakerOn: false,
          });
          startTone('incoming');
          return;
        }

        if (type === 'call:answered' && current && current.callId === msg.callId && pcRef.current) {
          try {
            stopTones();
            setCallSession(prev => (prev && prev.callId === msg.callId ? { ...prev, status: 'connecting' } : prev));
            await pcRef.current.setRemoteDescription(new RTCSessionDescription(msg.sdp));
            for (const ice of pendingIceRef.current) {
              await pcRef.current.addIceCandidate(new RTCIceCandidate(ice)).catch(() => {});
            }
            pendingIceRef.current = [];
          } catch (err) {
            console.error('Error setting remote answer SDP:', err);
          }
          return;
        }

        if (type === 'call:ice' && current && current.callId === msg.callId && msg.candidate) {
          if (pcRef.current && pcRef.current.remoteDescription) {
            await pcRef.current.addIceCandidate(new RTCIceCandidate(msg.candidate)).catch(() => {});
          } else {
            pendingIceRef.current.push(msg.candidate);
          }
          return;
        }

        if (type === 'call:rejected' && current && current.callId === msg.callId) {
          cleanupMediaAndPeer();
          setCallSession(prev => (prev && prev.callId === msg.callId ? { ...prev, status: 'declined' } : prev));
          return;
        }

        if ((type === 'call:ended' || type === 'call:handled-elsewhere') && current && current.callId === msg.callId) {
          const hadConnected = current.status === 'connected' && current.durationSeconds > 0;
          const dur = current.durationSeconds;
          const tid = current.threadId;
          cleanupMediaAndPeer();
          setCallSession(prev => (prev && prev.callId === msg.callId ? { ...prev, status: 'ended' } : prev));
          if (hadConnected && tid) {
            const mins = String(Math.floor(dur / 60)).padStart(2, '0');
            const secs = String(dur % 60).padStart(2, '0');
            sendMessage(
              tid,
              language === 'bn' ? `📞 অডিও কল সম্পন্ন হয়েছে (${mins}:${secs})` : `📞 Audio call ended (${mins}:${secs})`
            );
          }
        }
      };

      ws.onclose = () => {
        if (cancelled) return;
        setWsConnected(false);
        scheduleReconnect();
      };

      ws.onerror = () => {
        setWsConnected(false);
      };
    };

    const scheduleReconnect = () => {
      if (cancelled) return;
      if (reconnectTimerRef.current !== null) window.clearTimeout(reconnectTimerRef.current);
      const delay = Math.min(10000, 1500 * Math.pow(1.6, attempt));
      attempt++;
      reconnectTimerRef.current = window.setTimeout(connect, delay);
    };

    connect();

    return () => {
      cancelled = true;
      if (reconnectTimerRef.current !== null) {
        window.clearTimeout(reconnectTimerRef.current);
        reconnectTimerRef.current = null;
      }
      if (wsRef.current) {
        try {
          wsRef.current.close();
        } catch {}
        wsRef.current = null;
      }
      setWsConnected(false);
    };
  }, [isLoggedIn, currentUser?.id, language, registerCurrentIdentity, cleanupMediaAndPeer, sendWs, startTone, stopTones, sendMessage]);

  // Re-register if profile details update
  useEffect(() => {
    registerCurrentIdentity();
  }, [registerCurrentIdentity]);

  const startAudioCall = useCallback(
    async (params: StartAudioCallParams) => {
      if (!isEffectiveLoggedIn(isLoggedIn, currentUser)) {
        openAuthModal('chat');
        return;
      }

      let activeThread = params.thread;
      let resolvedProduct = params.product;

      if (!activeThread && resolvedProduct) {
        const tid = openChatForProduct(resolvedProduct);
        activeThread = {
          id: tid || `thread-${resolvedProduct.id}-${currentUser.id}`,
          productId: resolvedProduct.id,
          productTitle: language === 'bn' && resolvedProduct.titleBn ? resolvedProduct.titleBn : resolvedProduct.title,
          productImage: resolvedProduct.images?.[0] || '/logo.jpg',
          productPrice: resolvedProduct.price || 0,
          seller: resolvedProduct.seller,
          buyerId: currentUser.id,
          buyerName: currentUser.name,
          buyerPhone: currentUser.phone,
          buyerEmail: currentUser.email,
          lastMessage: '',
          lastMessageTime: new Date().toISOString(),
          unreadCount: 0,
          messages: [],
        };
      }

      const isAdminViewer = isEffectiveAdmin(isLoggedIn, currentUser, userRole);
      const viewerIsSeller = activeThread
        ? Boolean(currentUser?.id && activeThread.seller?.id === currentUser.id) ||
          Boolean(isAdminViewer && (activeThread.isCustomerCare || activeThread.seller?.id === 'admin-master')) ||
          Boolean(
            currentUser?.phone &&
              activeThread.seller?.phone &&
              currentUser.phone.replace(/\D/g, '') === activeThread.seller.phone.replace(/\D/g, '')
          )
        : false;

      if (!resolvedProduct && activeThread?.productId) {
        resolvedProduct = products.find(p => p.id === activeThread!.productId);
      }

      const peerName =
        params.targetName ||
        (activeThread
          ? viewerIsSeller
            ? activeThread.buyerName || activeThread.buyerPhone || (language === 'bn' ? 'ক্রেতা' : 'Buyer')
            : activeThread.seller?.name || (language === 'bn' ? 'বিক্রেতা' : 'Seller')
          : resolvedProduct?.seller?.name || (language === 'bn' ? 'বিক্রেতা' : 'Seller'));

      const peerUserId =
        params.targetUserId ||
        (activeThread ? (viewerIsSeller ? activeThread.buyerId : activeThread.seller?.id) : resolvedProduct?.seller?.id) ||
        '';
      const peerEmail =
        params.targetEmail ||
        (activeThread ? (viewerIsSeller ? activeThread.buyerEmail : activeThread.seller?.email) : resolvedProduct?.seller?.email) ||
        '';
      const rawCounterpartPhone =
        params.targetPhone ||
        (activeThread ? (viewerIsSeller ? activeThread.buyerPhone : activeThread.seller?.phone) : resolvedProduct?.seller?.phone) ||
        '';

      const phoneAllowed = viewerIsSeller || isPhoneVisibleToBuyers(resolvedProduct || activeThread?.seller);
      const visiblePhone = phoneAllowed ? rawCounterpartPhone : '';
      const fallbackPhoneMeta = normalizeTelAndWa(
        visiblePhone,
        params.productTitle || activeThread?.productTitle || resolvedProduct?.title || '',
        language
      );

      const callId = `call-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

      cleanupMediaAndPeer();

      setCallSession({
        callId,
        direction: 'outgoing',
        status: 'acquiring_mic',
        peerName,
        peerUserId,
        peerEmail,
        peerPhone: visiblePhone,
        productId: activeThread?.productId || resolvedProduct?.id,
        productTitle: params.productTitle || activeThread?.productTitle || resolvedProduct?.title,
        productImage: params.productImage || activeThread?.productImage || resolvedProduct?.images?.[0],
        threadId: activeThread?.id,
        telLink: params.telLink || fallbackPhoneMeta.telLink,
        waLink: params.waLink || fallbackPhoneMeta.waLink,
        displayPhone: params.displayPhone || fallbackPhoneMeta.displayPhone,
        durationSeconds: 0,
        isMuted: false,
        isSpeakerOn: false,
      });

      // Play initial ringback immediately on click
      startTone('ringback');

      // 1. Acquire microphone
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        cleanupMediaAndPeer();
        setCallSession(prev =>
          prev && prev.callId === callId
            ? {
                ...prev,
                status: 'error',
                errorMessage:
                  language === 'bn'
                    ? 'এই ব্রাউজারে মাইক্রোফোন সাপোর্ট করছে না। অনুগ্রহ করে সরাসরি ফোন কল বা কলব্যাক অপশন ব্যবহার করুন।'
                    : 'Microphone is unavailable in this browser. Use direct phone call or callback request below.',
              }
            : prev
        );
        return;
      }

      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
        });
      } catch {
        cleanupMediaAndPeer();
        setCallSession(prev =>
          prev && prev.callId === callId
            ? {
                ...prev,
                status: 'error',
                errorMessage:
                  language === 'bn'
                    ? 'মাইক্রোফোন অনুমতি দেওয়া হয়নি। অডিও কল করতে ব্রাউজারের মাইক্রোফোন অ্যাক্সেস Allow করুন।'
                    : 'Microphone permission denied. Please allow microphone access to make an audio call.',
              }
            : prev
        );
        return;
      }

      if (!callSessionRef.current || callSessionRef.current.callId !== callId) {
        stream.getTracks().forEach(t => t.stop());
        return;
      }

      localStreamRef.current = stream;
      setCallSession(prev => (prev && prev.callId === callId ? { ...prev, status: 'dialing' } : prev));

      try {
        const pc = createConfiguredPeerConnection(callId);
        stream.getTracks().forEach(track => pc.addTrack(track, stream));

        const offer = await pc.createOffer({ offerToReceiveAudio: true });
        await pc.setLocalDescription(offer);

        // Wait briefly for WebSocket open if currently connecting
        let waitAttempts = 0;
        while ((!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) && waitAttempts < 12) {
          await new Promise(r => setTimeout(r, 250));
          waitAttempts++;
        }

        const sent = sendWs({
          type: 'call:offer',
          callId,
          targetUserId: peerUserId,
          targetEmail: peerEmail,
          targetPhone: rawCounterpartPhone,
          threadId: activeThread?.id,
          productId: activeThread?.productId || resolvedProduct?.id,
          productTitle: params.productTitle || activeThread?.productTitle || resolvedProduct?.title,
          productImage: params.productImage || activeThread?.productImage || resolvedProduct?.images?.[0],
          fromUserId: currentUser.id,
          fromName: currentUser.name,
          fromEmail: currentUser.email,
          fromPhone: currentUser.phone,
          sdp: offer,
        });

        if (!sent) {
          cleanupMediaAndPeer();
          setCallSession(prev =>
            prev && prev.callId === callId ? { ...prev, status: 'offline' } : prev
          );
          return;
        }

        ringTimeoutRef.current = window.setTimeout(() => {
          const cur = callSessionRef.current;
          if (cur && cur.callId === callId && (cur.status === 'dialing' || cur.status === 'ringing')) {
            sendWs({ type: 'call:hangup', callId, reason: 'no_answer' });
            cleanupMediaAndPeer();
            setCallSession(prev =>
              prev && prev.callId === callId ? { ...prev, status: 'offline' } : prev
            );
          }
        }, 32000);
      } catch (err) {
        console.error('WebRTC offer error:', err);
        cleanupMediaAndPeer();
        setCallSession(prev =>
          prev && prev.callId === callId
            ? {
                ...prev,
                status: 'error',
                errorMessage:
                  language === 'bn'
                    ? 'কল সংযোগ স্থাপন করা যায়নি। আবার চেষ্টা করুন।'
                    : 'Could not start audio call. Please try again.',
              }
            : prev
        );
      }
    },
    [
      cleanupMediaAndPeer,
      createConfiguredPeerConnection,
      currentUser,
      isLoggedIn,
      language,
      openAuthModal,
      openChatForProduct,
      products,
      sendWs,
      startTone,
      userRole,
    ]
  );

  const answerIncomingCall = useCallback(async () => {
    const current = callSessionRef.current;
    const offer = incomingOfferRef.current;
    if (!current || current.status !== 'incoming' || !offer) return;

    stopTones();
    setCallSession(prev => (prev ? { ...prev, status: 'connecting' } : prev));

    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
    } catch {
      sendWs({ type: 'call:reject', callId: current.callId, reason: 'mic_denied' });
      cleanupMediaAndPeer();
      setCallSession(prev =>
        prev
          ? {
              ...prev,
              status: 'error',
              errorMessage:
                language === 'bn'
                  ? 'মাইক্রোফোন অনুমতি না থাকায় কল রিসিভ করা যায়নি।'
                  : 'Microphone permission required to answer audio call.',
            }
          : prev
      );
      return;
    }

    localStreamRef.current = stream;

    try {
      const pc = createConfiguredPeerConnection(current.callId);
      stream.getTracks().forEach(track => pc.addTrack(track, stream));

      await pc.setRemoteDescription(new RTCSessionDescription(offer));
      for (const ice of pendingIceRef.current) {
        await pc.addIceCandidate(new RTCIceCandidate(ice)).catch(() => {});
      }
      pendingIceRef.current = [];

      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);

      sendWs({
        type: 'call:answer',
        callId: current.callId,
        sdp: answer,
      });
    } catch (err) {
      console.error('Error answering incoming call:', err);
      sendWs({ type: 'call:reject', callId: current.callId, reason: 'error' });
      cleanupMediaAndPeer();
      setCallSession(prev => (prev ? { ...prev, status: 'error' } : prev));
    }
  }, [cleanupMediaAndPeer, createConfiguredPeerConnection, language, sendWs, stopTones]);

  const declineIncomingCall = useCallback(() => {
    const current = callSessionRef.current;
    if (!current) return;
    sendWs({ type: 'call:reject', callId: current.callId, reason: 'declined' });
    cleanupMediaAndPeer();
    setCallSession(null);
  }, [cleanupMediaAndPeer, sendWs]);

  const hangupCall = useCallback(() => {
    const current = callSessionRef.current;
    if (!current) return;
    const hadConnected = current.status === 'connected' && current.durationSeconds > 0;
    const dur = current.durationSeconds;
    const tid = current.threadId;
    sendWs({ type: 'call:hangup', callId: current.callId, reason: 'hangup' });
    cleanupMediaAndPeer();
    if (hadConnected && tid) {
      const mins = String(Math.floor(dur / 60)).padStart(2, '0');
      const secs = String(dur % 60).padStart(2, '0');
      sendMessage(
        tid,
        language === 'bn' ? `📞 অডিও কল সম্পন্ন হয়েছে (${mins}:${secs})` : `📞 Audio call ended (${mins}:${secs})`
      );
    }
    setCallSession(null);
  }, [cleanupMediaAndPeer, language, sendMessage, sendWs]);

  const toggleMute = useCallback(() => {
    setCallSession(prev => {
      if (!prev) return prev;
      const nextMuted = !prev.isMuted;
      if (localStreamRef.current) {
        localStreamRef.current.getAudioTracks().forEach(t => {
          t.enabled = !nextMuted;
        });
      }
      return { ...prev, isMuted: nextMuted };
    });
  }, []);

  const toggleSpeaker = useCallback(() => {
    setCallSession(prev => {
      if (!prev) return prev;
      const nextSpeaker = !prev.isSpeakerOn;
      if (remoteAudioRef.current) {
        remoteAudioRef.current.volume = nextSpeaker ? 1.0 : 0.8;
      }
      return { ...prev, isSpeakerOn: nextSpeaker };
    });
  }, []);

  const sendCallbackMessage = useCallback(() => {
    const current = callSessionRef.current;
    if (!current || !current.threadId || current.callbackSent) return;
    const msgText =
      language === 'bn'
        ? `📞 অডিও কল মিসড / অনুরোধ: "${current.productTitle || 'এই পণ্য'}" সম্পর্কে আপনার সাথে কথা বলতে চেয়েছিলাম। অনলাইন হলে অনুগ্রহ করে কল বা মেসেজ দিবেন।`
        : `📞 Missed Audio Call / Callback Request: I tried calling about "${current.productTitle || 'this item'}". Please call or message back when available.`;
    sendMessage(current.threadId, msgText);
    setCallSession(prev => (prev ? { ...prev, callbackSent: true } : prev));
  }, [language, sendMessage]);

  const dismissCallOverlay = useCallback(() => {
    const current = callSessionRef.current;
    if (current && (current.status === 'connected' || current.status === 'ringing' || current.status === 'dialing' || current.status === 'connecting')) {
      hangupCall();
      return;
    }
    cleanupMediaAndPeer();
    setCallSession(null);
  }, [cleanupMediaAndPeer, hangupCall]);

  useEffect(() => {
    return () => {
      cleanupMediaAndPeer();
    };
  }, [cleanupMediaAndPeer]);

  return (
    <AudioCallContext.Provider
      value={{
        callSession,
        wsConnected,
        startAudioCall,
        answerIncomingCall,
        declineIncomingCall,
        hangupCall,
        toggleMute,
        toggleSpeaker,
        sendCallbackMessage,
        dismissCallOverlay,
      }}
    >
      {children}
      {/* Persistent audio element for remote WebRTC voice stream */}
      <audio ref={remoteAudioRef} autoPlay playsInline className="hidden" />
    </AudioCallContext.Provider>
  );
};

export function useAudioCall() {
  const ctx = useContext(AudioCallContext);
  if (!ctx) {
    throw new Error('useAudioCall must be used within AudioCallProvider');
  }
  return ctx;
}
