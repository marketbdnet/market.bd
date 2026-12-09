import React from 'react';
import { GameAdPlacement, GameSlug } from '../types';
import { useGameZone } from '../context/GameContext';

interface GameAdSlotProps {
  placement: GameAdPlacement;
  gameSlug: GameSlug;
  isActivelyPlaying: boolean;
}

/**
 * Policy-compliant ad mount point.
 * Condition 9: Live advertising is disabled by default in Phase 2/3, with zero
 * fabricated impressions, clicks, or revenue. Renders nothing while disabled.
 */
export const GameAdSlot: React.FC<GameAdSlotProps> = ({
  placement,
  gameSlug,
  isActivelyPlaying,
}) => {
  const { adConfig } = useGameZone();

  if (isActivelyPlaying || !adConfig.masterEnabled) {
    return null;
  }

  // Future approved AdSense H5 / AdMob bridge renders strictly at natural transitions
  void placement;
  void gameSlug;
  return null;
};
