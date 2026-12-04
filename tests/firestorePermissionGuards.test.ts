import { describe, it, expect } from 'vitest';
import {
  isValidFirestoreDocId,
  makeSafeFirestoreId,
  isFirebaseAdminUser,
  canWriteUserDocToFirestore,
  canWriteProductToFirestore,
  canWriteChatToFirestore,
  canWriteNotificationToFirestore,
} from '../src/lib/firebase';

const mockUser = (overrides: Partial<{ uid: string; email: string; emailVerified: boolean }> = {}) =>
  ({
    uid: 'uid_user_1',
    email: 'buyer@example.com',
    emailVerified: true,
    ...overrides,
  } as any);

const mockAdmin = (overrides: Partial<{ uid: string; email: string; emailVerified: boolean }> = {}) =>
  ({
    uid: 'uid_admin_1',
    email: 'GraphicsDesign23@gmail.com',
    emailVerified: true,
    ...overrides,
  } as any);

describe('Firestore Security Rule Alignment Guards', () => {
  it('validates and normalizes Firestore document IDs strictly matching ^[a-zA-Z0-9_-]+$', () => {
    expect(isValidFirestoreDocId('prod-1795800000')).toBe(true);
    expect(isValidFirestoreDocId('notif_live_prod_1')).toBe(true);
    expect(isValidFirestoreDocId('')).toBe(false);
    expect(isValidFirestoreDocId('bad.id')).toBe(false);
    expect(isValidFirestoreDocId('bad/id')).toBe(false);
    expect(isValidFirestoreDocId('a'.repeat(129))).toBe(false);

    const safe = makeSafeFirestoreId('thread-prod.1-user@mail.com', 'thread');
    expect(isValidFirestoreDocId(safe)).toBe(true);
    expect(safe).toBe('thread-prod_1-user_mail_com');
  });

  it('requires verified admin email (case-insensitive) for Firebase Admin writes', () => {
    expect(isFirebaseAdminUser(null)).toBe(false);
    expect(isFirebaseAdminUser(mockUser())).toBe(false);
    expect(isFirebaseAdminUser(mockAdmin({ emailVerified: false }))).toBe(false);
    expect(isFirebaseAdminUser(mockAdmin())).toBe(true);
    expect(isFirebaseAdminUser(mockAdmin({ email: 'official.marketbd@gmail.com' }))).toBe(true);
  });

  it('guards /users/{userId} writes to matching Firebase UID or verified Firebase Admin', () => {
    expect(canWriteUserDocToFirestore('uid_user_1', null)).toBe(false);
    expect(canWriteUserDocToFirestore('admin-master', mockUser())).toBe(false);
    expect(canWriteUserDocToFirestore('uid_user_1', mockUser())).toBe(true);
    expect(canWriteUserDocToFirestore('uid_other', mockUser())).toBe(false);
    expect(canWriteUserDocToFirestore('uid_other', mockAdmin())).toBe(true);
  });

  it('guards /products/{productId} writes to seller owner or verified Firebase Admin', () => {
    expect(canWriteProductToFirestore('prod-1', 'uid_user_1', 'uid_user_1', null)).toBe(false);
    expect(canWriteProductToFirestore('prod-1', 'uid_other', 'uid_other', mockUser())).toBe(false);
    expect(canWriteProductToFirestore('prod-1', 'uid_user_1', undefined, mockUser())).toBe(true);
    expect(canWriteProductToFirestore('prod-1', undefined, 'uid_user_1', mockUser())).toBe(true);
    expect(canWriteProductToFirestore('prod-1', 'uid_other', 'uid_other', mockAdmin())).toBe(true);
  });

  it('guards /chats/{chatId} writes to thread participants or verified Firebase Admin', () => {
    expect(canWriteChatToFirestore('thread-1', 'uid_user_1', 'uid_seller', null)).toBe(false);
    expect(canWriteChatToFirestore('thread-1', 'uid_other', 'uid_seller', mockUser())).toBe(false);
    expect(canWriteChatToFirestore('thread-1', 'uid_user_1', 'uid_seller', mockUser())).toBe(true);
    expect(canWriteChatToFirestore('thread-1', 'uid_buyer', 'uid_user_1', mockUser())).toBe(true);
    expect(canWriteChatToFirestore('thread-1', 'uid_buyer', 'uid_seller', mockAdmin())).toBe(true);
  });

  it('guards /user_notifications/{id} writes matching self, direct message sender, or verified Firebase Admin', () => {
    expect(canWriteNotificationToFirestore('notif_1', 'uid_user_1', 'system', null, null)).toBe(false);
    expect(canWriteNotificationToFirestore('notif_1', 'uid_other', 'approval', null, mockUser())).toBe(false);
    expect(canWriteNotificationToFirestore('notif_1', 'all', 'system', null, mockUser())).toBe(false);
    expect(canWriteNotificationToFirestore('notif_1', 'uid_user_1', 'approval', null, mockUser())).toBe(true);
    expect(canWriteNotificationToFirestore('notif_msg_1', 'uid_other', 'message', 'uid_user_1', mockUser())).toBe(true);
    expect(canWriteNotificationToFirestore('ann_1', 'all', 'admin_announcement', null, mockAdmin())).toBe(true);
  });
});
