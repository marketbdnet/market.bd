import React from 'react';

declare global {
  interface Window {
    __marketbdNativeIntroElapsed?: number;
    __marketbdNativeIntroActive?: boolean;
  }
}

export const WelcomeIntroSplash: React.FC = () => {
  // Non-blocking: render website immediately on frame 1 without a full-screen welcome curtain
  return null;
};
