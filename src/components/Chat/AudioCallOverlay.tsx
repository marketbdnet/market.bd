import React from 'react';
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
  MessageSquare,
  X,
  WifiOff,
  CheckCircle2,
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
    answerIncomingCall,
    declineIncomingCall,
    hangupCall,
    toggleMute,
    toggleSpeaker,
    sendCallbackMessage,
    dismissCallOverlay,
  } = useAudioCall();

  if (!callSession || callSession.status === 'idle') return null;

  const isBn = language === 'bn';
  const status = callSession.status;

  const getStatusLabel = () => {
    switch (status) {
      case 'acquiring_mic':
        return isBn ? 'মাইক্রোফোন প্রস্তুত হচ্ছে...' : 'Preparing microphone...';
      case 'dialing':
        return isBn ? 'সংযোগ করা হচ্ছে...' : 'Connecting call...';
      case 'ringing':
        return isBn ? 'রিং হচ্ছে...' : 'Ringing...';
      case 'incoming':
        return isBn ? 'ইনকামিং অডিও কল' : 'Incoming Audio Call';
      case 'connecting':
        return isBn ? 'অডিও লাইন যুক্ত হচ্ছে...' : 'Establishing voice link...';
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

  const isTerminalNotice = status === 'offline' || status === 'declined' || status === 'error' || status === 'ended';

  return (
    <div className="fixed inset-0 z-[120] flex items-center justify-center p-4 bg-slate-950/65 backdrop-blur-md animate-in fade-in duration-200">
      <div className="relative w-full max-w-sm rounded-3xl overflow-hidden border border-white/25 bg-gradient-to-b from-slate-900/95 via-slate-950/95 to-black/95 text-white shadow-[0_24px_80px_rgba(0,0,0,0.65)] p-6 space-y-5">
        {/* Decorative glossy top glow */}
        <div className="pointer-events-none absolute -top-20 left-1/2 -translate-x-1/2 w-64 h-40 rounded-full bg-emerald-500/20 blur-3xl" />

        <button
          type="button"
          onClick={dismissCallOverlay}
          aria-label={isBn ? 'বন্ধ করুন' : 'Close'}
          className="absolute top-3.5 right-3.5 w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-white/80 hover:text-white transition cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>

        {/* Caller / Product Info */}
        <div className="relative flex flex-col items-center text-center pt-2 space-y-3">
          <div className="relative">
            {(status === 'ringing' || status === 'incoming' || status === 'dialing') && (
              <span className="absolute -inset-2 rounded-full border-2 border-emerald-400/50 animate-ping" />
            )}
            <div className="w-20 h-20 rounded-full overflow-hidden border-2 border-emerald-400/60 bg-slate-800 shadow-lg flex items-center justify-center">
              {callSession.productImage ? (
                <img
                  src={callSession.productImage}
                  alt={callSession.peerName}
                  className="w-full h-full object-cover"
                />
              ) : (
                <PhoneCall className="w-8 h-8 text-emerald-400" />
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
              {status === 'incoming' && <PhoneIncoming className="w-3.5 h-3.5 text-emerald-400 animate-bounce" />}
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
                  ? 'তিনি এখন অ্যাপের চ্যাটে অ্যাক্টিভ নেই। চাইলে সরাসরি ফোন কল, WhatsApp অডিও কল অথবা কলব্যাক বার্তা পাঠাতে পারেন।'
                  : 'They are not currently active in-app. You can call directly by phone, WhatsApp voice, or send a callback note.'
                : status === 'declined'
                ? isBn
                  ? 'তিনি এই মুহূর্তে কল রিসিভ করেননি। চাইলে সরাসরি কল বা চ্যাট বার্তা দিতে পারেন।'
                  : 'They could not pick up right now. You can try calling directly or leaving a message.'
                : isBn
                ? 'কথা বলা শেষ হয়েছে।'
                : 'Audio call completed.'}
            </p>

            <div className="flex flex-col gap-2">
              {callSession.telLink && (
                <a
                  href={callSession.telLink}
                  className="w-full py-2.5 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-extrabold text-xs flex items-center justify-center gap-2 transition shadow-md"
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
                <span className="w-14 h-14 rounded-full bg-emerald-600 group-hover:bg-emerald-500 flex items-center justify-center shadow-lg animate-pulse transition">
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
                  {callSession.isMuted ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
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
                  {callSession.isSpeakerOn ? <Volume2 className="w-5 h-5" /> : <Volume1 className="w-5 h-5" />}
                </span>
                <span className="text-[10px] font-semibold text-slate-300">
                  {isBn ? 'স্পিকার' : 'Speaker'}
                </span>
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
