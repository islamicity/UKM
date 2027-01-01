import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { auth, db, googleProvider, handleFirestoreError, OperationType } from '../firebase';
import {
  SCHEMA_LIMITS,
  type AttendanceMode,
  type BackupRecord,
  type CommunityEvent,
  type EventRegistration,
  type JamaahMember,
  type JamaahPrivateContact,
  type LedgerTransaction,
  type ProductItem,
  type QrisStorefrontCategory,
  type RecurringDonationStatus,
  type RecurringInfaqPlan,
  type RegistrationStatus,
  type SdgGoal,
  type StoreQrisProfile,
  type UserProfile,
  type UserRole,
} from '../types/islamicity';
import { TAMANKULINER_OFFICIAL_QRIS } from '../utils/qrisEmv';

const BOOTSTRAP_ADMIN_EMAIL = 'tamankuliner.islamicity@gmail.com';

interface FirebaseContextValue {
  user: User | null;
  authReady: boolean;
  userProfile: UserProfile | null;
  isAdmin: boolean;
  isStaffOrManager: boolean;
  products: ProductItem[];
  transactions: LedgerTransaction[];
  jamaahList: JamaahMember[];
  events: CommunityEvent[];
  backups: BackupRecord[];
  recurringPlans: RecurringInfaqPlan[];
  qrisProfiles: StoreQrisProfile[];
  teamUsers: UserProfile[];
  dataLoading: boolean;
  authError: string | null;
  loginWithGoogle: () => Promise<void>;
  logout: () => Promise<void>;
  seedEcosystemData: () => Promise<void>;
  createProduct: (input: Omit<ProductItem, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>) => Promise<void>;
  adjustProductStock: (productId: string, newStock: number) => Promise<void>;
  deleteProduct: (productId: string) => Promise<void>;
  createTransaction: (input: Omit<LedgerTransaction, 'id' | 'createdBy' | 'createdAt'>) => Promise<void>;
  verifyTransactionStatus: (txId: string) => Promise<void>;
  createJamaah: (
    member: Omit<JamaahMember, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>,
    privateContact: JamaahPrivateContact,
  ) => Promise<void>;
  fetchJamaahPrivateContact: (memberId: string) => Promise<JamaahPrivateContact | null>;
  createEvent: (input: Omit<CommunityEvent, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>) => Promise<void>;
  updateEvent: (
    eventId: string,
    input: Partial<Omit<CommunityEvent, 'id' | 'ownerId' | 'createdAt' | 'updatedAt' | 'registeredCount'>>,
  ) => Promise<void>;
  deleteEvent: (eventId: string) => Promise<void>;
  toggleEventReminder: (eventId: string, enabled: boolean) => Promise<void>;
  registerForEvent: (input: {
    eventId: string;
    jamaahId?: string;
    attendeeName: string;
    masjidZone: string;
    attendanceMode: AttendanceMode;
    notes?: string;
    currentRegisteredCount: number;
    isSelfRegistration?: boolean;
  }) => Promise<void>;
  updateRegistrationStatus: (
    eventId: string,
    registrationId: string,
    nextStatus: RegistrationStatus,
    previousStatus: RegistrationStatus,
    currentRegisteredCount: number,
  ) => Promise<void>;
  updateUserRole: (targetUid: string, role: UserRole, status: 'active' | 'inactive') => Promise<void>;
  createBackupRecord: (input: Omit<BackupRecord, 'id' | 'createdBy' | 'createdAt'>) => Promise<void>;
  createRecurringPlan: (input: {
    donorName: string;
    programTitle: string;
    akad: 'ziswaf' | 'wakalah';
    sdgGoal: SdgGoal;
    amountIdr: number;
    debitDay: number;
    paymentChannel: string;
  }) => Promise<void>;
  updateRecurringPlan: (
    planId: string,
    patch: Partial<{
      donorName: string;
      programTitle: string;
      sdgGoal: SdgGoal;
      amountIdr: number;
      debitDay: number;
      paymentChannel: string;
      status: RecurringDonationStatus;
      nextBillingDate: string;
    }>,
  ) => Promise<void>;
  recordRecurringExecution: (input: {
    plan: RecurringInfaqPlan;
    prevHash: string;
    blockHash: string;
    currency: LedgerTransaction['currency'];
  }) => Promise<void>;
  deleteRecurringPlan: (planId: string) => Promise<void>;
  createQrisProfile: (input: {
    storefrontName: string;
    merchantName: string;
    nmid: string;
    city: string;
    bankAcquirer: string;
    category: QrisStorefrontCategory;
    qrisPayload: string;
    isDefault: boolean;
  }) => Promise<void>;
  updateQrisProfile: (
    qrisId: string,
    patch: Partial<{
      storefrontName: string;
      merchantName: string;
      nmid: string;
      city: string;
      bankAcquirer: string;
      category: QrisStorefrontCategory;
      qrisPayload: string;
      isDefault: boolean;
      status: 'active' | 'inactive';
    }>,
  ) => Promise<void>;
  setDefaultQrisProfile: (qrisId: string) => Promise<void>;
  deleteQrisProfile: (qrisId: string) => Promise<void>;
}

const FirebaseContext = createContext<FirebaseContextValue | null>(null);

function sanitizeId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, SCHEMA_LIMITS.ID_MAX);
  return cleaned || `id_${Date.now()}`;
}

function clampString(value: string, max: number): string {
  return value.trim().slice(0, max);
}

function computeNextBillingDate(debitDay: number, forceNextMonth = false): string {
  const safeDay = Math.max(1, Math.min(28, Math.floor(debitDay) || 1));
  const now = new Date();
  let year = now.getFullYear();
  let month = now.getMonth();
  if (forceNextMonth || now.getDate() >= safeDay) {
    month += 1;
    if (month > 11) {
      month = 0;
      year += 1;
    }
  }
  const mStr = String(month + 1).padStart(2, '0');
  const dStr = String(safeDay).padStart(2, '0');
  return `${year}-${mStr}-${dStr}`;
}

export function FirebaseProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [dataLoading, setDataLoading] = useState(false);

  const [products, setProducts] = useState<ProductItem[]>([]);
  const [transactions, setTransactions] = useState<LedgerTransaction[]>([]);
  const [jamaahList, setJamaahList] = useState<JamaahMember[]>([]);
  const [events, setEvents] = useState<CommunityEvent[]>([]);
  const [backups, setBackups] = useState<BackupRecord[]>([]);
  const [recurringPlans, setRecurringPlans] = useState<RecurringInfaqPlan[]>([]);
  const [qrisProfiles, setQrisProfiles] = useState<StoreQrisProfile[]>([]);
  const [teamUsers, setTeamUsers] = useState<UserProfile[]>([]);

  const isBootstrapAdmin =
    Boolean(user?.emailVerified) && user?.email?.toLowerCase() === BOOTSTRAP_ADMIN_EMAIL;
  const isAdmin = isBootstrapAdmin || userProfile?.role === 'super_admin';
  const isStaffOrManager =
    isAdmin ||
    ['super_admin', 'takmir', 'ukm_owner', 'staff'].includes(userProfile?.role ?? '');

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      setUser(firebaseUser);
      setAuthError(null);

      if (firebaseUser && firebaseUser.emailVerified) {
        try {
          const uid = firebaseUser.uid;
          const userRef = doc(db, 'users', uid);
          const snap = await getDoc(userRef);

          const isDesignatedAdmin =
            firebaseUser.email?.toLowerCase() === BOOTSTRAP_ADMIN_EMAIL;

          if (!snap.exists()) {
            const initialRole: UserRole = isDesignatedAdmin ? 'super_admin' : 'jamaah';
            await setDoc(userRef, {
              uid,
              displayName: clampString(
                firebaseUser.displayName || 'Anggota Islamicity',
                SCHEMA_LIMITS.DISPLAY_NAME_MAX,
              ),
              role: initialRole,
              department: isDesignatedAdmin ? 'Dewan Pengurus Pusat' : 'Komunitas Jamaah',
              status: 'active',
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });

            await setDoc(doc(db, 'users', uid, 'private', 'info'), {
              email: clampString(firebaseUser.email || 'user@islamicity.local', SCHEMA_LIMITS.EMAIL_MAX),
              phone: '',
              address: '',
              updatedAt: serverTimestamp(),
            });
          }

          if (isDesignatedAdmin) {
            const adminRef = doc(db, 'admins', uid);
            const adminSnap = await getDoc(adminRef);
            if (!adminSnap.exists()) {
              await setDoc(adminRef, {
                email: clampString(firebaseUser.email || BOOTSTRAP_ADMIN_EMAIL, SCHEMA_LIMITS.EMAIL_MAX),
                grantedAt: serverTimestamp(),
              });
            }
          }
        } catch (err) {
          console.error('Profile initialization error:', err);
        }
      } else {
        setUserProfile(null);
      }

      setAuthReady(true);
    });
    return unsubscribe;
  }, []);

  useEffect(() => {
    if (!authReady || !user) return;
    const uid = user.uid;

    const unsubProfile = onSnapshot(
      doc(db, 'users', uid),
      (snap) => {
        if (snap.exists()) {
          setUserProfile({ id: snap.id, ...(snap.data() as Omit<UserProfile, 'id'>) });
        }
      },
      (err) => handleFirestoreError(err, OperationType.GET, `users/${uid}`),
    );

    return unsubProfile;
  }, [authReady, user]);

  useEffect(() => {
    if (!authReady || !user || !userProfile) return;
    const uid = user.uid;
    setDataLoading(true);

    const unsubProducts = onSnapshot(
      query(collection(db, 'products'), orderBy('updatedAt', 'desc'), limit(50)),
      (snap) => {
        setProducts(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ProductItem, 'id'>) })),
        );
        setDataLoading(false);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'products'),
    );

    const txQuery = isStaffOrManager
      ? query(collection(db, 'transactions'), orderBy('createdAt', 'desc'), limit(50))
      : query(
          collection(db, 'transactions'),
          where('createdBy', '==', uid),
          orderBy('createdAt', 'desc'),
          limit(50),
        );

    const unsubTransactions = onSnapshot(
      txQuery,
      (snap) => {
        setTransactions(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<LedgerTransaction, 'id'>) })),
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'transactions'),
    );

    const jamaahQuery = isStaffOrManager
      ? query(collection(db, 'jamaah'), orderBy('updatedAt', 'desc'), limit(50))
      : query(
          collection(db, 'jamaah'),
          where('ownerId', '==', uid),
          orderBy('updatedAt', 'desc'),
          limit(50),
        );

    const unsubJamaah = onSnapshot(
      jamaahQuery,
      (snap) => {
        setJamaahList(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<JamaahMember, 'id'>) })),
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'jamaah'),
    );

    const unsubEvents = onSnapshot(
      query(collection(db, 'events'), orderBy('updatedAt', 'desc'), limit(30)),
      (snap) => {
        setEvents(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<CommunityEvent, 'id'>) })),
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'events'),
    );

    const backupsQuery = isAdmin
      ? query(collection(db, 'backups'), orderBy('createdAt', 'desc'), limit(20))
      : query(
          collection(db, 'backups'),
          where('createdBy', '==', uid),
          orderBy('createdAt', 'desc'),
          limit(20),
        );

    const unsubBackups = onSnapshot(
      backupsQuery,
      (snap) => {
        setBackups(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<BackupRecord, 'id'>) })),
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'backups'),
    );

    const usersQuery = isAdmin
      ? query(collection(db, 'users'), limit(50))
      : query(collection(db, 'users'), where('uid', '==', uid), limit(10));

    const unsubUsers = onSnapshot(
      usersQuery,
      (snap) => {
        setTeamUsers(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<UserProfile, 'id'>) })),
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'users'),
    );

    const recurringQuery = isStaffOrManager
      ? query(collection(db, 'recurringDonations'), orderBy('updatedAt', 'desc'), limit(30))
      : query(
          collection(db, 'recurringDonations'),
          where('ownerId', '==', uid),
          orderBy('updatedAt', 'desc'),
          limit(30),
        );

    const unsubRecurring = onSnapshot(
      recurringQuery,
      (snap) => {
        setRecurringPlans(
          snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<RecurringInfaqPlan, 'id'>),
          })),
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'recurringDonations'),
    );

    const qrisQuery = isStaffOrManager
      ? query(collection(db, 'qrisProfiles'), orderBy('updatedAt', 'desc'), limit(30))
      : query(collection(db, 'qrisProfiles'), where('status', '==', 'active'), limit(30));

    const unsubQris = onSnapshot(
      qrisQuery,
      (snap) => {
        setQrisProfiles(
          snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<StoreQrisProfile, 'id'>),
          })),
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'qrisProfiles'),
    );

    return () => {
      unsubProducts();
      unsubTransactions();
      unsubJamaah();
      unsubEvents();
      unsubBackups();
      unsubUsers();
      unsubRecurring();
      unsubQris();
    };
  }, [authReady, user, userProfile?.role, isAdmin, isStaffOrManager]);

  const loginWithGoogle = useCallback(async () => {
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal masuk dengan Google.';
      setAuthError(msg);
    }
  }, []);

  const logout = useCallback(async () => {
    await signOut(auth);
  }, []);

  const createProduct = useCallback(
    async (input: Omit<ProductItem, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>) => {
      if (!user) return;
      const id = sanitizeId(`prod_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`);
      const skuClean = input.sku
        .toUpperCase()
        .replace(/[^A-Z0-9_-]/g, '')
        .slice(0, SCHEMA_LIMITS.SKU_MAX);
      try {
        await setDoc(doc(db, 'products', id), {
          name: clampString(input.name, SCHEMA_LIMITS.PRODUCT_NAME_MAX),
          sku: skuClean.length >= 2 ? skuClean : `SKU_${Date.now()}`,
          category: input.category,
          priceIdr: Math.max(0, Math.min(10000000000, Number(input.priceIdr) || 0)),
          stock: Math.max(0, Math.min(1000000, Math.floor(Number(input.stock) || 0))),
          minStock: Math.max(0, Math.min(100000, Math.floor(Number(input.minStock) || 0))),
          halalCertNo: clampString(input.halalCertNo || 'ID-HALAL-MUI', SCHEMA_LIMITS.HALAL_CERT_MAX),
          syncChannels: input.syncChannels.slice(0, SCHEMA_LIMITS.SYNC_CHANNELS_MAX).map((c) => clampString(c, 40)),
          ownerId: user.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `products/${id}`);
      }
    },
    [user],
  );

  const adjustProductStock = useCallback(async (productId: string, newStock: number) => {
    const safeStock = Math.max(0, Math.min(1000000, Math.floor(newStock)));
    try {
      await updateDoc(doc(db, 'products', productId), {
        stock: safeStock,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `products/${productId}`);
    }
  }, []);

  const deleteProduct = useCallback(async (productId: string) => {
    try {
      await deleteDoc(doc(db, 'products', productId));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `products/${productId}`);
    }
  }, []);

  const createTransaction = useCallback(
    async (input: Omit<LedgerTransaction, 'id' | 'createdBy' | 'createdAt'>) => {
      if (!user) return;
      const id = sanitizeId(`tx_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`);
      try {
        await setDoc(doc(db, 'transactions', id), {
          type: input.type,
          akad: input.akad,
          title: clampString(input.title, SCHEMA_LIMITS.TX_TITLE_MAX),
          amountIdr: Math.max(1, Math.min(50000000000, Number(input.amountIdr) || 1)),
          currency: input.currency,
          paymentMethod: clampString(input.paymentMethod, SCHEMA_LIMITS.PAYMENT_METHOD_MAX),
          sdgGoal: input.sdgGoal,
          prevHash: SCHEMA_LIMITS.HASH_REGEX.test(input.prevHash) ? input.prevHash : '0'.repeat(64),
          blockHash: SCHEMA_LIMITS.HASH_REGEX.test(input.blockHash) ? input.blockHash : 'a'.repeat(64),
          status: input.status,
          encryptedMemo: clampString(input.encryptedMemo || '', SCHEMA_LIMITS.ENCRYPTED_MEMO_MAX),
          createdBy: user.uid,
          createdAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `transactions/${id}`);
      }
    },
    [user],
  );

  const verifyTransactionStatus = useCallback(async (txId: string) => {
    try {
      await updateDoc(doc(db, 'transactions', txId), {
        status: 'verified',
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `transactions/${txId}`);
    }
  }, []);

  const createJamaah = useCallback(
    async (
      member: Omit<JamaahMember, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>,
      privateContact: JamaahPrivateContact,
    ) => {
      if (!user) return;
      const id = sanitizeId(`jm_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`);
      try {
        await setDoc(doc(db, 'jamaah', id), {
          fullName: clampString(member.fullName, SCHEMA_LIMITS.JAMAAH_NAME_MAX),
          segment: member.segment,
          masjidZone: clampString(member.masjidZone, SCHEMA_LIMITS.ZONE_MAX),
          totalContributionIdr: Math.max(0, Math.min(50000000000, Number(member.totalContributionIdr) || 0)),
          ownerId: user.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        await setDoc(doc(db, 'jamaah', id, 'private', 'contact'), {
          phone: clampString(privateContact.phone || '', SCHEMA_LIMITS.PHONE_MAX),
          email: clampString(privateContact.email || '', SCHEMA_LIMITS.EMAIL_MAX),
          address: clampString(privateContact.address || '', SCHEMA_LIMITS.ADDRESS_MAX),
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `jamaah/${id}`);
      }
    },
    [user],
  );

  const fetchJamaahPrivateContact = useCallback(async (memberId: string): Promise<JamaahPrivateContact | null> => {
    try {
      const snap = await getDoc(doc(db, 'jamaah', memberId, 'private', 'contact'));
      if (!snap.exists()) return null;
      return snap.data() as JamaahPrivateContact;
    } catch (err) {
      handleFirestoreError(err, OperationType.GET, `jamaah/${memberId}/private/contact`);
    }
  }, []);

  const createEvent = useCallback(
    async (input: Omit<CommunityEvent, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>) => {
      if (!user) return;
      const id = sanitizeId(`ev_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`);
      try {
        await setDoc(doc(db, 'events', id), {
          title: clampString(input.title, SCHEMA_LIMITS.EVENT_TITLE_MAX),
          category: input.category,
          scheduledAt: clampString(input.scheduledAt, SCHEMA_LIMITS.EVENT_SCHEDULE_MAX),
          location: clampString(input.location, SCHEMA_LIMITS.EVENT_LOCATION_MAX),
          speaker: clampString(input.speaker, SCHEMA_LIMITS.EVENT_SPEAKER_MAX),
          reminderEnabled: Boolean(input.reminderEnabled),
          recurrence: input.recurrence || 'mingguan',
          capacity: Math.max(1, Math.min(10000, Math.floor(Number(input.capacity) || 100))),
          registeredCount: 0,
          description: clampString(input.description || '', SCHEMA_LIMITS.EVENT_DESC_MAX),
          ownerId: user.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `events/${id}`);
      }
    },
    [user],
  );

  const updateEvent = useCallback(
    async (
      eventId: string,
      input: Partial<Omit<CommunityEvent, 'id' | 'ownerId' | 'createdAt' | 'updatedAt' | 'registeredCount'>>,
    ) => {
      try {
        const patch: Record<string, unknown> = {
          updatedAt: serverTimestamp(),
        };
        if (input.title !== undefined) patch.title = clampString(input.title, SCHEMA_LIMITS.EVENT_TITLE_MAX);
        if (input.category !== undefined) patch.category = input.category;
        if (input.scheduledAt !== undefined) patch.scheduledAt = clampString(input.scheduledAt, SCHEMA_LIMITS.EVENT_SCHEDULE_MAX);
        if (input.location !== undefined) patch.location = clampString(input.location, SCHEMA_LIMITS.EVENT_LOCATION_MAX);
        if (input.speaker !== undefined) patch.speaker = clampString(input.speaker, SCHEMA_LIMITS.EVENT_SPEAKER_MAX);
        if (input.reminderEnabled !== undefined) patch.reminderEnabled = Boolean(input.reminderEnabled);
        if (input.recurrence !== undefined) patch.recurrence = input.recurrence;
        if (input.capacity !== undefined) {
          patch.capacity = Math.max(1, Math.min(10000, Math.floor(Number(input.capacity) || 100)));
        }
        if (input.description !== undefined) {
          patch.description = clampString(input.description, SCHEMA_LIMITS.EVENT_DESC_MAX);
        }
        await updateDoc(doc(db, 'events', eventId), patch);
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `events/${eventId}`);
      }
    },
    [],
  );

  const deleteEvent = useCallback(async (eventId: string) => {
    try {
      await deleteDoc(doc(db, 'events', eventId));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `events/${eventId}`);
    }
  }, []);

  const toggleEventReminder = useCallback(async (eventId: string, enabled: boolean) => {
    try {
      await updateDoc(doc(db, 'events', eventId), {
        reminderEnabled: enabled,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `events/${eventId}`);
    }
  }, []);

  const registerForEvent = useCallback(
    async (input: {
      eventId: string;
      jamaahId?: string;
      attendeeName: string;
      masjidZone: string;
      attendanceMode: AttendanceMode;
      notes?: string;
      currentRegisteredCount: number;
      isSelfRegistration?: boolean;
    }) => {
      if (!user) return;
      const isSelf = input.isSelfRegistration ?? !input.jamaahId;
      const regId = isSelf
        ? user.uid
        : sanitizeId(input.jamaahId || `reg_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`);
      const regRef = doc(db, 'events', input.eventId, 'registrations', regId);
      const eventRef = doc(db, 'events', input.eventId);

      try {
        const existingSnap = await getDoc(regRef);
        const batch = writeBatch(db);
        const safeName = clampString(input.attendeeName, SCHEMA_LIMITS.JAMAAH_NAME_MAX) || 'Jamaah Islamicity';
        const safeZone = clampString(input.masjidZone, SCHEMA_LIMITS.ZONE_MAX) || 'Masjid Utama';
        const safeNotes = clampString(input.notes || '', SCHEMA_LIMITS.REG_NOTES_MAX);

        if (existingSnap.exists()) {
          const prev = existingSnap.data() as Omit<EventRegistration, 'id'>;
          const wasCancelled = prev.status === 'cancelled';
          batch.update(regRef, {
            attendeeName: safeName,
            masjidZone: safeZone,
            attendanceMode: input.attendanceMode,
            notes: safeNotes,
            status: 'registered',
            updatedAt: serverTimestamp(),
          });
          if (wasCancelled) {
            batch.update(eventRef, {
              registeredCount: Math.max(0, input.currentRegisteredCount) + 1,
              updatedAt: serverTimestamp(),
            });
          }
        } else {
          const payload: Record<string, unknown> = {
            eventId: input.eventId,
            userId: isSelf ? user.uid : regId,
            attendeeName: safeName,
            masjidZone: safeZone,
            attendanceMode: input.attendanceMode,
            notes: safeNotes,
            status: 'registered',
            registeredBy: user.uid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          };
          if (input.jamaahId) {
            payload.jamaahId = clampString(input.jamaahId, SCHEMA_LIMITS.ID_MAX);
          }
          batch.set(regRef, payload);
          batch.update(eventRef, {
            registeredCount: Math.max(0, input.currentRegisteredCount) + 1,
            updatedAt: serverTimestamp(),
          });
        }

        await batch.commit();
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `events/${input.eventId}/registrations/${regId}`);
      }
    },
    [user],
  );

  const updateRegistrationStatus = useCallback(
    async (
      eventId: string,
      registrationId: string,
      nextStatus: RegistrationStatus,
      previousStatus: RegistrationStatus,
      currentRegisteredCount: number,
    ) => {
      if (nextStatus === previousStatus) return;
      const regRef = doc(db, 'events', eventId, 'registrations', registrationId);
      const eventRef = doc(db, 'events', eventId);

      try {
        const batch = writeBatch(db);
        batch.update(regRef, {
          status: nextStatus,
          updatedAt: serverTimestamp(),
        });

        const wasActive = previousStatus === 'registered' || previousStatus === 'attended';
        const willBeActive = nextStatus === 'registered' || nextStatus === 'attended';

        if (wasActive && !willBeActive) {
          batch.update(eventRef, {
            registeredCount: Math.max(0, currentRegisteredCount - 1),
            updatedAt: serverTimestamp(),
          });
        } else if (!wasActive && willBeActive) {
          batch.update(eventRef, {
            registeredCount: Math.max(0, currentRegisteredCount) + 1,
            updatedAt: serverTimestamp(),
          });
        }

        await batch.commit();
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `events/${eventId}/registrations/${registrationId}`);
      }
    },
    [],
  );

  const updateUserRole = useCallback(
    async (targetUid: string, role: UserRole, status: 'active' | 'inactive') => {
      try {
        await updateDoc(doc(db, 'users', targetUid), {
          role,
          status,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `users/${targetUid}`);
      }
    },
    [],
  );

  const createBackupRecord = useCallback(
    async (input: Omit<BackupRecord, 'id' | 'createdBy' | 'createdAt'>) => {
      if (!user) return;
      const id = sanitizeId(`bk_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`);
      try {
        await setDoc(doc(db, 'backups', id), {
          label: clampString(input.label, SCHEMA_LIMITS.BACKUP_LABEL_MAX),
          recordCount: Math.max(0, Math.floor(input.recordCount)),
          checksumSha256: SCHEMA_LIMITS.HASH_REGEX.test(input.checksumSha256)
            ? input.checksumSha256
            : '0'.repeat(64),
          encrypted: Boolean(input.encrypted),
          createdBy: user.uid,
          createdAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `backups/${id}`);
      }
    },
    [user],
  );

  const createRecurringPlan = useCallback(
    async (input: {
      donorName: string;
      programTitle: string;
      akad: 'ziswaf' | 'wakalah';
      sdgGoal: SdgGoal;
      amountIdr: number;
      debitDay: number;
      paymentChannel: string;
    }) => {
      if (!user) return;
      const id = sanitizeId(`rec_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`);
      const safeDay = Math.max(1, Math.min(28, Math.floor(Number(input.debitDay) || 1)));
      const safeAmount = Math.max(10000, Math.min(500000000, Math.round(Number(input.amountIdr) || 10000)));
      try {
        await setDoc(doc(db, 'recurringDonations', id), {
          ownerId: user.uid,
          donorName: clampString(input.donorName || user.displayName || 'Hamba Allah', SCHEMA_LIMITS.RECURRING_DONOR_MAX),
          programTitle: clampString(input.programTitle, SCHEMA_LIMITS.RECURRING_PROGRAM_MAX),
          akad: input.akad,
          sdgGoal: input.sdgGoal,
          amountIdr: safeAmount,
          debitDay: safeDay,
          paymentChannel: clampString(input.paymentChannel, SCHEMA_LIMITS.RECURRING_CHANNEL_MAX),
          status: 'active',
          nextBillingDate: computeNextBillingDate(safeDay, false),
          lastExecutedAt: '',
          executionCount: 0,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `recurringDonations/${id}`);
      }
    },
    [user],
  );

  const updateRecurringPlan = useCallback(
    async (
      planId: string,
      patch: Partial<{
        donorName: string;
        programTitle: string;
        sdgGoal: SdgGoal;
        amountIdr: number;
        debitDay: number;
        paymentChannel: string;
        status: RecurringDonationStatus;
        nextBillingDate: string;
      }>,
    ) => {
      const safePatch: Record<string, unknown> = {
        updatedAt: serverTimestamp(),
      };
      if (patch.donorName !== undefined) {
        safePatch.donorName = clampString(patch.donorName, SCHEMA_LIMITS.RECURRING_DONOR_MAX);
      }
      if (patch.programTitle !== undefined) {
        safePatch.programTitle = clampString(patch.programTitle, SCHEMA_LIMITS.RECURRING_PROGRAM_MAX);
      }
      if (patch.sdgGoal !== undefined) safePatch.sdgGoal = patch.sdgGoal;
      if (patch.amountIdr !== undefined) {
        safePatch.amountIdr = Math.max(10000, Math.min(500000000, Math.round(Number(patch.amountIdr) || 10000)));
      }
      if (patch.debitDay !== undefined) {
        const safeDay = Math.max(1, Math.min(28, Math.floor(Number(patch.debitDay) || 1)));
        safePatch.debitDay = safeDay;
        if (patch.nextBillingDate === undefined) {
          safePatch.nextBillingDate = computeNextBillingDate(safeDay, false);
        }
      }
      if (patch.paymentChannel !== undefined) {
        safePatch.paymentChannel = clampString(patch.paymentChannel, SCHEMA_LIMITS.RECURRING_CHANNEL_MAX);
      }
      if (patch.status !== undefined) safePatch.status = patch.status;
      if (patch.nextBillingDate !== undefined && SCHEMA_LIMITS.RECURRING_DATE_REGEX.test(patch.nextBillingDate)) {
        safePatch.nextBillingDate = patch.nextBillingDate;
      }

      try {
        await updateDoc(doc(db, 'recurringDonations', planId), safePatch);
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `recurringDonations/${planId}`);
      }
    },
    [],
  );

  const recordRecurringExecution = useCallback(
    async (input: {
      plan: RecurringInfaqPlan;
      prevHash: string;
      blockHash: string;
      currency: LedgerTransaction['currency'];
    }) => {
      if (!user) return;
      const txId = sanitizeId(`tx_autodebit_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`);
      const today = new Date().toISOString().slice(0, 10);
      const nextDate = computeNextBillingDate(input.plan.debitDay, true);

      try {
        const batch = writeBatch(db);
        batch.set(doc(db, 'transactions', txId), {
          type: 'donation',
          akad: input.plan.akad,
          title: clampString(
            `Autodebit Bulanan: ${input.plan.programTitle} (${input.plan.donorName})`,
            SCHEMA_LIMITS.TX_TITLE_MAX,
          ),
          amountIdr: Math.max(10000, Math.min(500000000, Math.round(input.plan.amountIdr))),
          currency: input.currency,
          paymentMethod: clampString(input.plan.paymentChannel, SCHEMA_LIMITS.PAYMENT_METHOD_MAX),
          sdgGoal: input.plan.sdgGoal,
          prevHash: SCHEMA_LIMITS.HASH_REGEX.test(input.prevHash) ? input.prevHash : '0'.repeat(64),
          blockHash: SCHEMA_LIMITS.HASH_REGEX.test(input.blockHash) ? input.blockHash : 'a'.repeat(64),
          status: 'verified',
          encryptedMemo: '',
          createdBy: user.uid,
          createdAt: serverTimestamp(),
        });

        batch.update(doc(db, 'recurringDonations', input.plan.id), {
          executionCount: Math.min(10000, (input.plan.executionCount || 0) + 1),
          lastExecutedAt: today,
          nextBillingDate: nextDate,
          updatedAt: serverTimestamp(),
        });

        await batch.commit();
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `recurringDonations/${input.plan.id}`);
      }
    },
    [user],
  );

  const deleteRecurringPlan = useCallback(async (planId: string) => {
    try {
      await deleteDoc(doc(db, 'recurringDonations', planId));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `recurringDonations/${planId}`);
    }
  }, []);

  const createQrisProfile = useCallback(
    async (input: {
      storefrontName: string;
      merchantName: string;
      nmid: string;
      city: string;
      bankAcquirer: string;
      category: QrisStorefrontCategory;
      qrisPayload: string;
      isDefault: boolean;
    }) => {
      if (!user) return;
      const id = sanitizeId(`qris_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`);
      const cleanNmid =
        input.nmid.replace(/[^A-Za-z0-9._-]/g, '').slice(0, SCHEMA_LIMITS.QRIS_NMID_MAX) ||
        `ID${Date.now()}`;
      const cleanPayload = clampString(input.qrisPayload, SCHEMA_LIMITS.QRIS_PAYLOAD_MAX);
      if (cleanPayload.length < SCHEMA_LIMITS.QRIS_PAYLOAD_MIN) {
        throw new Error('Payload QRIS minimal 20 karakter EMVCo.');
      }

      try {
        const batch = writeBatch(db);
        if (input.isDefault) {
          for (const existingItem of qrisProfiles) {
            if (
              existingItem.isDefault &&
              (isAdmin || isStaffOrManager || existingItem.ownerId === user.uid)
            ) {
              batch.update(doc(db, 'qrisProfiles', existingItem.id), {
                isDefault: false,
                updatedAt: serverTimestamp(),
              });
            }
          }
        }
        batch.set(doc(db, 'qrisProfiles', id), {
          storefrontName: clampString(input.storefrontName, SCHEMA_LIMITS.QRIS_STOREFRONT_MAX) || 'Etalase UMKM Halal',
          merchantName: clampString(input.merchantName, SCHEMA_LIMITS.QRIS_MERCHANT_MAX) || 'UKM HALAL 4B',
          nmid: cleanNmid,
          city: clampString(input.city, SCHEMA_LIMITS.QRIS_CITY_MAX) || 'JAKARTA',
          bankAcquirer: clampString(input.bankAcquirer, SCHEMA_LIMITS.QRIS_BANK_MAX) || 'QRIS Nasional BI',
          category: input.category,
          qrisPayload: cleanPayload,
          isDefault: Boolean(input.isDefault),
          status: 'active',
          ownerId: user.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        await batch.commit();
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `qrisProfiles/${id}`);
      }
    },
    [user, qrisProfiles, isAdmin, isStaffOrManager],
  );

  const updateQrisProfile = useCallback(
    async (
      qrisId: string,
      patch: Partial<{
        storefrontName: string;
        merchantName: string;
        nmid: string;
        city: string;
        bankAcquirer: string;
        category: QrisStorefrontCategory;
        qrisPayload: string;
        isDefault: boolean;
        status: 'active' | 'inactive';
      }>,
    ) => {
      const safePatch: Record<string, unknown> = {
        updatedAt: serverTimestamp(),
      };
      if (patch.storefrontName !== undefined) {
        safePatch.storefrontName = clampString(patch.storefrontName, SCHEMA_LIMITS.QRIS_STOREFRONT_MAX);
      }
      if (patch.merchantName !== undefined) {
        safePatch.merchantName = clampString(patch.merchantName, SCHEMA_LIMITS.QRIS_MERCHANT_MAX);
      }
      if (patch.nmid !== undefined) {
        safePatch.nmid =
          patch.nmid.replace(/[^A-Za-z0-9._-]/g, '').slice(0, SCHEMA_LIMITS.QRIS_NMID_MAX) ||
          'ID1020031345678';
      }
      if (patch.city !== undefined) {
        safePatch.city = clampString(patch.city, SCHEMA_LIMITS.QRIS_CITY_MAX);
      }
      if (patch.bankAcquirer !== undefined) {
        safePatch.bankAcquirer = clampString(patch.bankAcquirer, SCHEMA_LIMITS.QRIS_BANK_MAX);
      }
      if (patch.category !== undefined) {
        safePatch.category = patch.category;
      }
      if (patch.qrisPayload !== undefined) {
        const cleanPayload = clampString(patch.qrisPayload, SCHEMA_LIMITS.QRIS_PAYLOAD_MAX);
        if (cleanPayload.length >= SCHEMA_LIMITS.QRIS_PAYLOAD_MIN) {
          safePatch.qrisPayload = cleanPayload;
        }
      }
      if (patch.isDefault !== undefined) {
        safePatch.isDefault = Boolean(patch.isDefault);
      }
      if (patch.status !== undefined) {
        safePatch.status = patch.status;
      }

      try {
        await updateDoc(doc(db, 'qrisProfiles', qrisId), safePatch);
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `qrisProfiles/${qrisId}`);
      }
    },
    [],
  );

  const setDefaultQrisProfile = useCallback(
    async (qrisId: string) => {
      if (!user) return;
      try {
        const batch = writeBatch(db);
        for (const item of qrisProfiles) {
          if (item.id === qrisId) {
            batch.update(doc(db, 'qrisProfiles', item.id), {
              isDefault: true,
              status: 'active',
              updatedAt: serverTimestamp(),
            });
          } else if (
            item.isDefault &&
            (isAdmin || isStaffOrManager || item.ownerId === user.uid)
          ) {
            batch.update(doc(db, 'qrisProfiles', item.id), {
              isDefault: false,
              updatedAt: serverTimestamp(),
            });
          }
        }
        await batch.commit();
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `qrisProfiles/${qrisId}`);
      }
    },
    [user, qrisProfiles, isAdmin, isStaffOrManager],
  );

  const deleteQrisProfile = useCallback(async (qrisId: string) => {
    try {
      await deleteDoc(doc(db, 'qrisProfiles', qrisId));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `qrisProfiles/${qrisId}`);
    }
  }, []);

  const seedEcosystemData = useCallback(async () => {
    if (!user) return;
    const uid = user.uid;
    const batch = writeBatch(db);

    const p1 = doc(db, 'products', 'seed_dirham_10');
    batch.set(p1, {
      name: 'Koin 10 Dirham Perak Murni (29.75 gr)',
      sku: 'ISL-DRH-010',
      category: 'dirham',
      priceIdr: 950000,
      stock: 42,
      minStock: 10,
      halalCertNo: 'DSN-MUI-SYARIAH-2975',
      syncChannels: ['HalalMart IBO', 'Tokopedia Halal'],
      ownerId: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    const p2 = doc(db, 'products', 'seed_kopi_kurma');
    batch.set(p2, {
      name: 'Paket Hamper Kopi Rempah & Kurma Medjool',
      sku: 'UKM-KLM-021',
      category: 'kuliner',
      priceIdr: 185000,
      stock: 7,
      minStock: 12,
      halalCertNo: 'ID3111000294812022',
      syncChannels: ['HalalMart IBO', 'Shopee Barokah', 'Tokopedia Halal'],
      ownerId: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    const p3 = doc(db, 'products', 'seed_busana_linen');
    batch.set(p3, {
      name: 'Kemeja Koko Linen Tenun Organik UKM',
      sku: 'UKM-BSN-008',
      category: 'busana',
      priceIdr: 275000,
      stock: 28,
      minStock: 8,
      halalCertNo: 'ID3111000849101123',
      syncChannels: ['HalalMart IBO', 'Shopee Barokah'],
      ownerId: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    const genesisHash = '0'.repeat(64);
    const hash1 = '4f8c9a12e4b0193d7c6a5e8f12b4c9d0e1a2b3c4d5e6f7a8b9c0d1e2f3a4b5c6';
    const hash2 = '9a7b6c5d4e3f2a1b0c9d8e7f6a5b4c3d2e1f0a9b8c7d6e5f4a3b2c1d0e9f8a7b';
    const hash3 = 'c3d4e5f6a7b8c9d0e1f2a3b4c5d6e7f8a9b0c1d2e3f4a5b6c7d8e9f0a1b2c3d4';

    batch.set(doc(db, 'transactions', 'seed_tx_01'), {
      type: 'zakat',
      akad: 'ziswaf',
      title: 'Penghimpunan Zakat Mal & Infaq Masjid Al-Ikhlas',
      amountIdr: 18500000,
      currency: 'IDR',
      paymentMethod: 'BSI Virtual Account',
      sdgGoal: 'SDG1',
      prevHash: genesisHash,
      blockHash: hash1,
      status: 'verified',
      encryptedMemo: '',
      createdBy: uid,
      createdAt: serverTimestamp(),
    });

    batch.set(doc(db, 'transactions', 'seed_tx_02'), {
      type: 'sale',
      akad: 'murabahah',
      title: 'Penjualan Grosir Paket HalalMart & Voucher Haji',
      amountIdr: 12450000,
      currency: 'IDR',
      paymentMethod: 'QRIS Syariah',
      sdgGoal: 'SDG8',
      prevHash: hash1,
      blockHash: hash2,
      status: 'verified',
      encryptedMemo: '',
      createdBy: uid,
      createdAt: serverTimestamp(),
    });

    batch.set(doc(db, 'transactions', 'seed_tx_03'), {
      type: 'pembiayaan',
      akad: 'rahn_amanah',
      title: 'Pembiayaan Modal UKM Pegadaian Syariah Amanah (VH 500rb)',
      amountIdr: 25000000,
      currency: 'IDR',
      paymentMethod: 'Bank Muamalat',
      sdgGoal: 'SDG10',
      prevHash: hash2,
      blockHash: hash3,
      status: 'verified',
      encryptedMemo: '',
      createdBy: uid,
      createdAt: serverTimestamp(),
    });

    batch.set(doc(db, 'jamaah', 'seed_jm_01'), {
      fullName: 'H. Ahmad Fauzi',
      segment: 'muzakki',
      masjidZone: 'Blok A · Masjid Agung Islamicity',
      totalContributionIdr: 12500000,
      ownerId: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    batch.set(doc(db, 'jamaah', 'seed_jm_02'), {
      fullName: 'Siti Rahmawati',
      segment: 'pelanggan_ukm',
      masjidZone: 'Zona Kuliner Halal Stand 212',
      totalContributionIdr: 4850000,
      ownerId: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    batch.set(doc(db, 'events', 'seed_ev_01'), {
      title: 'Kajian Ekonomi Syariah & Muamalah Digital 4B',
      category: 'kajian',
      scheduledAt: 'Setiap Jumat, 18:30 WIB',
      location: 'Aula Utama Masjid Islamicity',
      speaker: 'Ust. Dr. Hendrawan Syafi’i',
      reminderEnabled: true,
      recurrence: 'mingguan',
      capacity: 150,
      registeredCount: 0,
      description: 'Kajian rutin pekanan fiqih muamalah kontemporer, etika bisnis halal, dan konsultasi akad syariah.',
      ownerId: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    batch.set(doc(db, 'events', 'seed_ev_02'), {
      title: 'Bakti Sosial & Santunan Dhuafa Berkah + Pelatihan UKM',
      category: 'sosial',
      scheduledAt: 'Setiap Sabtu, 09:00 WIB',
      location: 'Menara UKM SMESCO · Stand 212',
      speaker: 'Tim Sosial & Pembina UKM Islamicity',
      reminderEnabled: true,
      recurrence: 'bulanan',
      capacity: 120,
      registeredCount: 0,
      description: 'Penyaluran paket sembako mustahik, pemeriksaan kesehatan gratis jamaah, dan pendampingan modal usaha.',
      ownerId: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    batch.set(doc(db, 'qrisProfiles', TAMANKULINER_OFFICIAL_QRIS.id), {
      storefrontName: TAMANKULINER_OFFICIAL_QRIS.storefrontName,
      merchantName: TAMANKULINER_OFFICIAL_QRIS.merchantName,
      nmid: TAMANKULINER_OFFICIAL_QRIS.nmid,
      city: TAMANKULINER_OFFICIAL_QRIS.city,
      bankAcquirer: TAMANKULINER_OFFICIAL_QRIS.bankAcquirer,
      category: TAMANKULINER_OFFICIAL_QRIS.category,
      qrisPayload: TAMANKULINER_OFFICIAL_QRIS.qrisPayload,
      isDefault: true,
      status: 'active',
      ownerId: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    try {
      await batch.commit();
      await setDoc(doc(db, 'jamaah', 'seed_jm_01', 'private', 'contact'), {
        phone: '+62 812-1974-8296',
        email: 'ahmad.fauzi@komunitas.id',
        address: 'Jl. Gatot Subroto Kav. 212, Jakarta',
        updatedAt: serverTimestamp(),
      });
      await setDoc(doc(db, 'jamaah', 'seed_jm_02', 'private', 'contact'), {
        phone: '+62 878-8747-5217',
        email: 'siti.rahma@ukmhalal.id',
        address: 'Taman Kuliner Islamicity Stand 14',
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'seedEcosystemData');
    }
  }, [user]);

  return (
    <FirebaseContext.Provider
      value={{
        user,
        authReady,
        userProfile,
        isAdmin,
        isStaffOrManager,
        products,
        transactions,
        jamaahList,
        events,
        backups,
        recurringPlans,
        qrisProfiles,
        teamUsers,
        dataLoading,
        authError,
        loginWithGoogle,
        logout,
        seedEcosystemData,
        createProduct,
        adjustProductStock,
        deleteProduct,
        createTransaction,
        verifyTransactionStatus,
        createJamaah,
        fetchJamaahPrivateContact,
        createEvent,
        updateEvent,
        deleteEvent,
        toggleEventReminder,
        registerForEvent,
        updateRegistrationStatus,
        updateUserRole,
        createBackupRecord,
        createRecurringPlan,
        updateRecurringPlan,
        recordRecurringExecution,
        deleteRecurringPlan,
        createQrisProfile,
        updateQrisProfile,
        setDefaultQrisProfile,
        deleteQrisProfile,
      }}
    >
      {children}
    </FirebaseContext.Provider>
  );
}

export function useFirebase(): FirebaseContextValue {
  const ctx = useContext(FirebaseContext);
  if (!ctx) throw new Error('useFirebase must be used inside FirebaseProvider');
  return ctx;
}
