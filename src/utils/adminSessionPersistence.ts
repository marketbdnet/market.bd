import { UserProfile } from '../types';
import { ADMIN_SUPPORT_PHONE, isAuthorizedAdminEmail, isFirebaseAdminUser } from '../lib/firebase';
import { isEffectiveAdmin, normalizePhoneDigits } from './authOwnership';
import { parseAppRoute } from './appRouteResolver';

export interface FirebaseUserLike {
  uid: string;
  email?: string | null;
  phoneNumber?: string | null;
  emailVerified?: boolean;
}

export function isVerifiedStoredAdminProfile(
  profile: UserProfile | null | undefined,
  adminSessionToken?: string | null
): boolean {
  if (!profile || typeof profile !== 'object' || !profile.id) return false;
  if (profile.isBlocked === true || profile.status === 'blocked') return false;
  if (profile.id === 'admin-master' && profile.role === 'admin') return true;
  if (profile.role !== 'admin') return false;
  if (isAuthorizedAdminEmail(profile.email)) return true;
  if (
    Boolean(adminSessionToken) &&
    normalizePhoneDigits(profile.phone) === normalizePhoneDigits(ADMIN_SUPPORT_PHONE)
  ) {
    return true;
  }
  return false;
}

export function shouldPreserveStoredAdminOverFirebase(
  storedProfile: UserProfile | null | undefined,
  adminSessionToken: string | null | undefined,
  fbUser: FirebaseUserLike | null | undefined
): boolean {
  if (!storedProfile || !isVerifiedStoredAdminProfile(storedProfile, adminSessionToken)) {
    return false;
  }
  if (!fbUser) return true;
  if (isFirebaseAdminUser(fbUser as any)) {
    return false;
  }
  if (storedProfile.id === 'admin-master') {
    return true;
  }
  const sameAccountByEmail =
    Boolean(fbUser.email) &&
    Boolean(storedProfile.email) &&
    fbUser.email!.trim().toLowerCase() === storedProfile.email!.trim().toLowerCase();
  if (!sameAccountByEmail && !isAuthorizedAdminEmail(fbUser.email)) {
    return true;
  }
  return false;
}

export function resolveFirebaseUserEffectiveRole(
  fbUser: FirebaseUserLike,
  firestoreData?: Partial<UserProfile> | null,
  storedProfile?: UserProfile | null,
  adminSessionToken?: string | null
): 'buyer' | 'seller' | 'admin' {
  if (isFirebaseAdminUser(fbUser as any)) {
    return 'admin';
  }

  const candidatePhone = firestoreData?.phone || fbUser.phoneNumber;
  const matchesAdminIdentity =
    isAuthorizedAdminEmail(fbUser.email) ||
    normalizePhoneDigits(candidatePhone) === normalizePhoneDigits(ADMIN_SUPPORT_PHONE);

  if (firestoreData?.role === 'admin' && matchesAdminIdentity) {
    return 'admin';
  }

  if (storedProfile && isVerifiedStoredAdminProfile(storedProfile, adminSessionToken)) {
    const sameUid = storedProfile.id === fbUser.uid;
    const sameEmail =
      Boolean(fbUser.email) &&
      Boolean(storedProfile.email) &&
      fbUser.email!.trim().toLowerCase() === storedProfile.email!.trim().toLowerCase();
    if (sameUid || sameEmail || isAuthorizedAdminEmail(fbUser.email)) {
      return 'admin';
    }
  }

  if (isAuthorizedAdminEmail(fbUser.email)) {
    return 'admin';
  }

  return firestoreData?.role === 'buyer' || firestoreData?.role === 'seller'
    ? firestoreData.role
    : 'seller';
}

export function resolveInitialActiveTab(
  initialStoredUser: UserProfile | null,
  savedTab: string | null | undefined,
  pathname: string = '',
  hash: string = '',
  search: string = ''
): string {
  const parsed = parseAppRoute(pathname, search, hash);
  if (parsed.tab === 'admin') {
    return 'admin';
  }
  if (parsed.tab !== 'home' && parsed.tab !== 'product-details') {
    return parsed.tab;
  }
  if (
    parsed.tab === 'home' &&
    savedTab === 'admin' &&
    isEffectiveAdmin(Boolean(initialStoredUser), initialStoredUser, initialStoredUser?.role)
  ) {
    return 'admin';
  }
  return 'home';
}
