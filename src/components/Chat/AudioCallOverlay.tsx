import React, { useEffect, useRef } from 'react';
import { useAudioCall } from '../../context/AudioCallContext';
import { useMarket } from '../../context/MarketContext';
import {
  Phone,
  PhoneCall,
  PhoneOff,
  PhoneIncoming,
  Mic,
  MicOff,
  Volume2,
  Volume1,
  Video,
  VideoOff,
  SwitchCamera,
  MessageSquare,
  X,
  WifiOff,
  CheckCircle2,
  Sparkles,
  Settings,
  RotateCcw,
} from 'lucide-react';

function formatCallDuration(seconds: number): string {
  const m = String(Math.floor(seconds / 60)).padStart(2, '0');
  const s = String(seconds % 60).padStart(2, '0');
  return `${m}:${s}`;
}

export const AudioCallOverlay: React.FC = () => {
  const { language } = useMarket();
  const {
    callSession,
    localStream,
    remoteStream,
    isAndroidApp,
    retryLastCall,
    openNativeMediaSettings,
    answerIncomingCall,
    declineIncomingCall,
    hangupCall,
    toggleMute,
    toggleSpeaker,
    toggleCamera,
    flipCamera,
    sendCallbackMessage,
    dismissCallOverlay,
  } = useAudioCall();

  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    if (localVideoRef.current) {
      localVideoRef.current.srcObject = localStream || null;
    }
  }, [localStream, callSession?.callId, callSession?.status]);

  useEffect(() => {
    if (remoteVideoRef.current) {
      remoteVideoRef.current.srcObject = remoteStream || null;
    }
  }, [remoteStream, callSession?.callId, callSession?.status]);

  if (!callSession || callSession.status === 'idle') return null;

  const isBn = language === 'bn';
  const status = callSession.status;
  const isVideoCall = callSession.callType === 'video';

  const getStatusLabel = () => {
    switch (status) {
      case 'acquiring_mic':
        return isBn
          ? isVideoCall
            ? 'ক্যামেরা ও মাইক্রোফোন প্রস্তুত হচ্ছে...'
            : 'মাইক্রোফোন প্রস্তুত হচ্ছে...'
          : isVideoCall
          ? 'Preparing camera & mic...'
          : 'Preparing microphone...';
      case 'dialing':
        return isBn ? 'সংযোগ করা হচ্ছে...' : 'Connecting call...';
      case 'ringing':
        return isBn ? 'রিং হচ্ছে...' : 'Ringing...';
      case 'incoming':
        return isBn
          ? isVideoCall
            ? 'ইনকামিং HD ভিডিও কল'
            : 'ইনকামিং অডিও কল'
          : isVideoCall
          ? 'Incoming HD Video Call'
          : 'Incoming Audio Call';
      case 'connecting':
        return isBn
          ? isVideoCall
            ? 'ভিডিও লাইন যুক্ত হচ্ছে...'
            : 'অডিও লাইন যুক্ত হচ্ছে...'
          : isVideoCall
          ? 'Establishing video link...'
          : 'Establishing voice link...';
      case 'connected':
        return formatCallDuration(callSession.durationSeconds);
      case 'offline':
        return isBn ? 'গ্রাহক/বিক্রেতা এই মুহূর্তে অফলাইন' : 'User is currently offline';
      case 'declined':
        return isBn ? 'কলটি রিসিভ করা হয়নি / কেটে দেওয়া হয়েছে' : 'Call declined';
      case 'error':
        return isBn ? 'কল সংযোগ সমস্যা' : 'Call connection issue';
      case 'ended':
        return isBn ? 'কল সমাপ্ত হয়েছে' : 'Call ended';
      default:
        return '';
    }
  };

  const isTerminalNotice =
    status === 'offline' || status === 'declined' || status === 'error' || status === 'ended';

  const hasRemoteVideoTrack = Boolean(remoteStream && remoteStream.getVideoTracks().length > 0);
  const hasLocalVideoTrack = Boolean(
    localStream && localStream.getVideoTracks().length > 0 && !callSession.isCameraOff
  );
  const showVideoStage = isVideoCall && !isTerminalNotice;

  return (
    <div className="fixed inset-0 z-[120] flex items-center justify-center p-3 sm:p-4 bg-slate-950/75 backdrop-blur-xl animate-in fade-in duration-200">
      <div
        className={`relative w-full ${
          showVideoStage ? 'max-w-lg' : 'max-w-sm'
        } rounded-3xl overflow-hidden border border-white/25 bg-gradient-to-b from-slate-900/95 via-slate-950/95 to-black/95 text-white shadow-[0_28px_90px_rgba(0,0,0,0.72)] transition-all duration-300`}
      >
        {/* Top colorful glossy shimmer accent */}
        <div
          className={`h-1.5 w-full ${
            isVideoCall
              ? 'bg-gradient-to-r from-fuchsia-500 via-violet-500 to-cyan-400'
              : 'bg-gradient-to-r from-emerald-400 via-teal-400 to-cyan-400'
          }`}
        />

        {/* Ambient backdrop glow */}
        <div
          className={`pointer-events-none absolute -top-24 left-1/2 -translate-x-1/2 w-72 h-44 rounded-full blur-3xl ${
            isVideoCall ? 'bg-violet-500/25' : 'bg-emerald-500/25'
          }`}
        />

        <button
          type="button"
          onClick={dismissCallOverlay}
          aria-label={isBn ? 'বন্ধ করুন' : 'Close'}
          className="absolute top-4 right-4 z-30 w-9 h-9 rounded-full bg-black/45 hover:bg-white/20 border border-white/20 flex items-center justify-center text-white/85 hover:text-white transition cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>

        {showVideoStage ? (
          /* ===================== HD VIDEO CALL STAGE ===================== */
          <div className="flex flex-col">
            <div className="relative w-full aspect-[4/5] sm:aspect-[16/11] bg-slate-950 overflow-hidden">
              {/* Remote Video */}
              {hasRemoteVideoTrack ? (
                <video
                  ref={remoteVideoRef}
                  autoPlay
                  playsInline
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full flex flex-col items-center justify-center gap-3 p-6 text-center bg-gradient-to-br from-indigo-950/90 via-slate-950 to-fuchsia-950/70">
                  <div className="relative">
                    {(status === 'ringing' || status === 'incoming' || status === 'dialing') && (
                      <span className="absolute -inset-2.5 rounded-full border-2 border-cyan-400/55 animate-ping" />
                    )}
                    <div className="w-24 h-24 rounded-full overflow-hidden border-2 border-cyan-400/60 bg-slate-800 shadow-xl flex items-center justify-center">
                      {callSession.productImage ? (
                        <img
                          src={callSession.productImage}
                          alt={callSession.peerName}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <Video className="w-10 h-10 text-cyan-300" />
                      )}
                    </div>
                  </div>
                  <div>
                    <h3 className="text-lg font-black text-white">{callSession.peerName}</h3>
                    {callSession.productTitle && (
                      <p className="text-xs text-slate-300 max-w-[260px] truncate mx-auto mt-0.5">
                        {callSession.productTitle}
                      </p>
                    )}
                  </div>
                </div>
              )}

              {/* Top Overlay Pill: Peer Name + Live Timer */}
              <div className="absolute top-3.5 left-3.5 right-14 z-20 flex items-center gap-2 pointer-events-none">
                <div className="px-3 py-1.5 rounded-full bg-black/55 backdrop-blur-md border border-white/15 flex items-center gap-2 max-w-full">
                  <span className="inline-flex items-center gap-1 text-[10px] font-black uppercase tracking-wider text-cyan-300 shrink-0">
                    <Sparkles className="w-3 h-3" />
                    HD
                  </span>
                  <span className="text-xs font-bold text-white truncate">{callSession.peerName}</span>
                  <span className="text-[11px] font-extrabold tabular-nums text-emerald-300 shrink-0">
                    {getStatusLabel()}
                  </span>
                </div>
              </div>

              {/* Local Video PiP Preview */}
              <div className="absolute bottom-3.5 right-3.5 z-20 w-24 h-32 sm:w-28 sm:h-36 rounded-2xl overflow-hidden border-2 border-white/35 bg-slate-900 shadow-2xl">
                {hasLocalVideoTrack ? (
                  <video
                    ref={localVideoRef}
                    autoPlay
                    muted
                    playsInline
                    className={`w-full h-full object-cover ${
                      callSession.cameraFacing === 'user' ? '-scale-x-100' : ''
                    }`}
                  />
                ) : (
                  <div className="w-full h-full flex flex-col items-center justify-center gap-1 bg-slate-900 text-slate-400">
                    <VideoOff className="w-5 h-5" />
                    <span className="text-[9px] font-bold">
                      {isBn ? 'ক্যামেরা বন্ধ' : 'Cam Off'}
                    </span>
                  </div>
                )}
              </div>
            </div>

            {/* Video Call Controls Bar */}
            <div className="p-4 sm:p-5 bg-slate-950/90 border-t border-white/10">
              {status === 'incoming' ? (
                <div className="flex items-center justify-center gap-8">
                  <button
                    type="button"
                    onClick={declineIncomingCall}
                    className="flex flex-col items-center gap-1.5 cursor-pointer group"
                  >
                    <span className="w-14 h-14 rounded-full bg-red-600 group-hover:bg-red-500 flex items-center justify-center shadow-lg transition">
                      <PhoneOff className="w-6 h-6 text-white" />
                    </span>
                    <span className="text-[11px] font-bold text-slate-300">
                      {isBn ? 'কেটে দিন' : 'Decline'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={answerIncomingCall}
                    className="flex flex-col items-center gap-1.5 cursor-pointer group"
                  >
                    <span className="w-14 h-14 rounded-full bg-gradient-to-br from-emerald-500 to-cyan-500 group-hover:brightness-110 flex items-center justify-center shadow-lg animate-pulse transition">
                      <Video className="w-6 h-6 text-white" />
                    </span>
                    <span className="text-[11px] font-bold text-cyan-300">
                      {isBn ? 'ভিডিও রিসিভ' : 'Accept Video'}
                    </span>
                  </button>
                </div>
              ) : (
                <div className="flex items-center justify-around gap-2">
                  <button
                    type="button"
                    onClick={toggleMute}
                    className="flex flex-col items-center gap-1 cursor-pointer"
                  >
                    <span
                      className={`w-11 h-11 rounded-full flex items-center justify-center border transition ${
                        callSession.isMuted
                          ? 'bg-amber-500/25 border-amber-400 text-amber-300'
                          : 'bg-white/12 border-white/20 text-white hover:bg-white/20'
                      }`}
                    >
                      {callSession.isMuted ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
                    </span>
                    <span className="text-[10px] font-semibold text-slate-300">
                      {callSession.isMuted ? (isBn ? 'আনমিউট' : 'Unmute') : isBn ? 'মিউট' : 'Mute'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={toggleCamera}
                    className="flex flex-col items-center gap-1 cursor-pointer"
                  >
                    <span
                      className={`w-11 h-11 rounded-full flex items-center justify-center border transition ${
                        callSession.isCameraOff
                          ? 'bg-rose-500/25 border-rose-400 text-rose-300'
                          : 'bg-white/12 border-white/20 text-white hover:bg-white/20'
                      }`}
                    >
                      {callSession.isCameraOff ? (
                        <VideoOff className="w-5 h-5" />
                      ) : (
                        <Video className="w-5 h-5" />
                      )}
                    </span>
                    <span className="text-[10px] font-semibold text-slate-300">
                      {callSession.isCameraOff ? (isBn ? 'ক্যামেরা চালু' : 'Cam On') : isBn ? 'ক্যামেরা' : 'Camera'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={flipCamera}
                    className="flex flex-col items-center gap-1 cursor-pointer"
                  >
                    <span className="w-11 h-11 rounded-full flex items-center justify-center border bg-white/12 border-white/20 text-cyan-300 hover:bg-white/20 transition">
                      <SwitchCamera className="w-5 h-5" />
                    </span>
                    <span className="text-[10px] font-semibold text-slate-300">
                      {isBn ? 'ক্যামেরা ঘোরান' : 'Flip'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={hangupCall}
                    className="flex flex-col items-center gap-1 cursor-pointer group"
                  >
                    <span className="w-13 h-13 rounded-full bg-red-600 group-hover:bg-red-500 flex items-center justify-center shadow-lg transition">
                      <PhoneOff className="w-6 h-6 text-white" />
                    </span>
                    <span className="text-[10px] font-bold text-red-300">
                      {isBn ? 'কাটুন' : 'End'}
                    </span>
                  </button>
                </div>
              )}
            </div>
          </div>
        ) : (
          /* ===================== AUDIO CALL & TERMINAL FALLBACK STAGE ===================== */
          <div className="p-6 space-y-5">
            {/* Caller / Product Info */}
            <div className="relative flex flex-col items-center text-center pt-2 space-y-3">
              <div className="relative">
                {(status === 'ringing' || status === 'incoming' || status === 'dialing') && (
                  <>
                    <span className="absolute -inset-2 rounded-full border-2 border-emerald-400/50 animate-ping" />
                    <span className="absolute -inset-4 rounded-full border border-cyan-400/30 animate-pulse" />
                  </>
                )}
                <div className="w-22 h-22 rounded-full overflow-hidden border-2 border-emerald-400/70 bg-gradient-to-br from-emerald-900/60 to-slate-900 shadow-xl flex items-center justify-center">
                  {callSession.productImage ? (
                    <img
                      src={callSession.productImage}
                      alt={callSession.peerName}
                      className="w-full h-full object-cover"
                    />
                  ) : isVideoCall ? (
                    <Video className="w-9 h-9 text-violet-300" />
                  ) : (
                    <PhoneCall className="w-9 h-9 text-emerald-400" />
                  )}
                </div>
                {status === 'connected' && (
                  <span className="absolute -bottom-1 -right-1 w-6 h-6 rounded-full bg-emerald-500 border-2 border-slate-950 flex items-center justify-center">
                    <Mic className="w-3 h-3 text-white" />
                  </span>
                )}
              </div>

              <div className="space-y-1 max-w-full">
                <h3 className="text-lg font-black text-white truncate px-2">
                  {callSession.peerName}
                </h3>
                {callSession.productTitle && (
                  <p className="text-xs text-slate-300 truncate max-w-[280px] mx-auto">
                    {callSession.productTitle}
                  </p>
                )}
                <div className="pt-1 flex items-center justify-center gap-1.5">
                  {status === 'offline' && <WifiOff className="w-3.5 h-3.5 text-amber-400" />}
                  {status === 'incoming' && (
                    <PhoneIncoming className="w-3.5 h-3.5 text-emerald-400 animate-bounce" />
                  )}
                  <span
                    className={`text-xs font-extrabold tracking-wide tabular-nums px-3 py-1 rounded-full ${
                      status === 'connected'
                        ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/35'
                        : status === 'offline' || status === 'declined' || status === 'error'
                        ? 'bg-amber-500/20 text-amber-300 border border-amber-400/35'
                        : 'bg-white/10 text-sky-300 border border-white/15'
                    }`}
                  >
                    {getStatusLabel()}
                  </span>
                </div>
              </div>
            </div>

            {/* Helpful message & instant alternative call options when peer is offline / error / declined */}
            {isTerminalNotice && (
              <div className="rounded-2xl bg-white/8 border border-white/15 p-3.5 space-y-3 text-center">
                <p className="text-xs text-slate-200 leading-relaxed">
                  {callSession.errorMessage
                    ? callSession.errorMessage
                    : status === 'offline'
                    ? isBn
                      ? 'তিনি এখন অ্যাপে অ্যাক্টিভ নেই। চাইলে সরাসরি ফোন কল, WhatsApp কল অথবা কলব্যাক বার্তা পাঠাতে পারেন।'
                      : 'They are not currently active in-app. You can call directly by phone, WhatsApp, or send a callback note.'
                    : status === 'declined'
                    ? isBn
                      ? 'তিনি এই মুহূর্তে কল রিসিভ করেননি। চাইলে সরাসরি কল বা চ্যাট বার্তা দিতে পারেন।'
                      : 'They could not pick up right now. You can try calling directly or leaving a message.'
                    : isBn
                    ? 'কথা বলা শেষ হয়েছে।'
                    : 'Call completed.'}
                </p>

                <div className="flex flex-col gap-2">
                  {status === 'error' && callSession.direction === 'outgoing' && (
                    <button
                      type="button"
                      onClick={() => retryLastCall()}
                      className="w-full py-2.5 px-3 rounded-xl bg-gradient-to-r from-sky-500 to-indigo-500 hover:brightness-110 text-white font-extrabold text-xs flex items-center justify-center gap-2 transition shadow-md cursor-pointer"
                    >
                      <RotateCcw className="w-4 h-4" />
                      <span>{isBn ? 'পুনরায় কল চেষ্টা করুন' : 'Retry Call Now'}</span>
                    </button>
                  )}

                  {status === 'error' && callSession.permissionIssue === 'denied' && isAndroidApp && (
                    <button
                      type="button"
                      onClick={openNativeMediaSettings}
                      className="w-full py-2.5 px-3 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/45 text-amber-200 font-extrabold text-xs flex items-center justify-center gap-2 transition cursor-pointer"
                    >
                      <Settings className="w-4 h-4" />
                      <span>
                        {isBn
                          ? 'অ্যাপ সেটিংস খুলুন (মাইক/ক্যামেরা Allow)'
                          : 'Open App Settings (Allow Mic/Cam)'}
                      </span>
                    </button>
                  )}

                  {callSession.telLink && (
                    <a
                      href={callSession.telLink}
                      className="w-full py-2.5 px-3 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-500 hover:brightness-110 text-white font-extrabold text-xs flex items-center justify-center gap-2 transition shadow-md"
                    >
                      <Phone className="w-4 h-4" />
                      <span>
                        {isBn
                          ? `সরাসরি ফোন কল (${callSession.displayPhone || ''})`
                          : `Direct Phone Call (${callSession.displayPhone || ''})`}
                      </span>
                    </a>
                  )}

                  {callSession.waLink && (
                    <a
                      href={callSession.waLink}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="w-full py-2.5 px-3 rounded-xl bg-white/12 hover:bg-white/20 border border-emerald-400/40 text-emerald-300 font-bold text-xs flex items-center justify-center gap-2 transition"
                    >
                      <PhoneCall className="w-4 h-4" />
                      <span>{isBn ? 'WhatsApp অডিও কল করুন' : 'Voice Call via WhatsApp'}</span>
                    </a>
                  )}

                  {callSession.threadId && status !== 'ended' && (
                    <button
                      type="button"
                      disabled={callSession.callbackSent}
                      onClick={sendCallbackMessage}
                      className={`w-full py-2.5 px-3 rounded-xl font-bold text-xs flex items-center justify-center gap-2 transition cursor-pointer ${
                        callSession.callbackSent
                          ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/35'
                          : 'bg-sky-500/20 hover:bg-sky-500/30 text-sky-200 border border-sky-400/35'
                      }`}
                    >
                      {callSession.callbackSent ? (
                        <>
                          <CheckCircle2 className="w-4 h-4" />
                          <span>{isBn ? 'কলব্যাক বার্তা পাঠানো হয়েছে' : 'Callback Request Sent'}</span>
                        </>
                      ) : (
                        <>
                          <MessageSquare className="w-4 h-4" />
                          <span>{isBn ? 'চ্যাটে কলব্যাক বার্তা পাঠান' : 'Send Callback Message in Chat'}</span>
                        </>
                      )}
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* Active / Incoming Controls */}
            <div className="flex items-center justify-center gap-4 pt-1">
              {status === 'incoming' ? (
                <>
                  <button
                    type="button"
                    onClick={declineIncomingCall}
                    className="flex flex-col items-center gap-1.5 cursor-pointer group"
                  >
                    <span className="w-14 h-14 rounded-full bg-red-600 group-hover:bg-red-500 flex items-center justify-center shadow-lg transition">
                      <PhoneOff className="w-6 h-6 text-white" />
                    </span>
                    <span className="text-[11px] font-bold text-slate-300">
                      {isBn ? 'কেটে দিন' : 'Decline'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={answerIncomingCall}
                    className="flex flex-col items-center gap-1.5 cursor-pointer group"
                  >
                    <span className="w-14 h-14 rounded-full bg-gradient-to-br from-emerald-500 to-teal-500 group-hover:brightness-110 flex items-center justify-center shadow-lg animate-pulse transition">
                      <Phone className="w-6 h-6 text-white" />
                    </span>
                    <span className="text-[11px] font-bold text-emerald-300">
                      {isBn ? 'রিসিভ করুন' : 'Answer'}
                    </span>
                  </button>
                </>
              ) : isTerminalNotice ? (
                <button
                  type="button"
                  onClick={dismissCallOverlay}
                  className="w-full py-2.5 rounded-xl bg-white/12 hover:bg-white/20 text-white font-bold text-xs transition cursor-pointer"
                >
                  {isBn ? 'বন্ধ করুন' : 'Close'}
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={toggleMute}
                    className="flex flex-col items-center gap-1.5 cursor-pointer"
                  >
                    <span
                      className={`w-12 h-12 rounded-full flex items-center justify-center border transition ${
                        callSession.isMuted
                          ? 'bg-amber-500/25 border-amber-400 text-amber-300'
                          : 'bg-white/12 border-white/20 text-white hover:bg-white/20'
                      }`}
                    >
                      {callSession.isMuted ? (
                        <MicOff className="w-5 h-5" />
                      ) : (
                        <Mic className="w-5 h-5" />
                      )}
                    </span>
                    <span className="text-[10px] font-semibold text-slate-300">
                      {callSession.isMuted ? (isBn ? 'আনমিউট' : 'Unmute') : isBn ? 'মিউট' : 'Mute'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={hangupCall}
                    className="flex flex-col items-center gap-1.5 cursor-pointer group"
                  >
                    <span className="w-14 h-14 rounded-full bg-red-600 group-hover:bg-red-500 flex items-center justify-center shadow-lg transition">
                      <PhoneOff className="w-6 h-6 text-white" />
                    </span>
                    <span className="text-[10px] font-bold text-red-300">
                      {isBn ? 'কল কাটুন' : 'End Call'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={toggleSpeaker}
                    className="flex flex-col items-center gap-1.5 cursor-pointer"
                  >
                    <span
                      className={`w-12 h-12 rounded-full flex items-center justify-center border transition ${
                        callSession.isSpeakerOn
                          ? 'bg-emerald-500/25 border-emerald-400 text-emerald-300'
                          : 'bg-white/12 border-white/20 text-white hover:bg-white/20'
                      }`}
                    >
                      {callSession.isSpeakerOn ? (
                        <Volume2 className="w-5 h-5" />
                      ) : (
                        <Volume1 className="w-5 h-5" />
                      )}
                    </span>
                    <span className="text-[10px] font-semibold text-slate-300">
                      {isBn ? 'স্পিকার' : 'Speaker'}
                    </span>
                  </button>
                </>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
