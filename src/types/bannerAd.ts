export type BannerMediaType = 'image' | 'video';

export type BannerPlacement = 'homepage_above_welcome';

export type BannerComputedStatus = 'active' | 'scheduled' | 'paused' | 'expired' | 'draft';

export interface BannerAdItem {
  id: string;
  title: string;
  subtitle?: string;
  mediaType: BannerMediaType;
  mediaUrl: string;
  posterUrl?: string;
  mobileMediaUrl?: string;
  linkUrl?: string;
  openInNewTab?: boolean;
  ctaLabelBn?: string;
  ctaLabelEn?: string;
  badgeTextBn?: string;
  badgeTextEn?: string;
  backgroundColor?: string;
  placement: BannerPlacement;
  isActive: boolean;
  priorityOrder: number;
  startAt?: string;
  endAt?: string;
  autoplay?: boolean;
  muted?: boolean;
  loop?: boolean;
  durationSeconds?: number;
  createdAt: string;
  updatedAt: string;
  createdBy?: string;
}

export interface BannerRotationSettings {
  rotationIntervalSec: number;
  pauseOnHover: boolean;
  showSponsoredLabel: boolean;
  showArrows: boolean;
  showDots: boolean;
  updatedAt?: string;
}

export interface BannerDailyStat {
  id: string;
  bannerId: string;
  date: string; // YYYY-MM-DD in Asia/Dhaka
  views: number;
  uniqueViews: number;
  clicks: number;
  webViews: number;
  androidViews: number;
  updatedAt: string;
}

export interface BannerAdsCloudBundle {
  banners: BannerAdItem[];
  rotationSettings: BannerRotationSettings;
  updatedAt: string;
}

export const DEFAULT_BANNER_ROTATION_SETTINGS: BannerRotationSettings = {
  rotationIntervalSec: 6,
  pauseOnHover: true,
  showSponsoredLabel: true,
  showArrows: true,
  showDots: true,
};
