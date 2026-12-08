import type { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import { db } from '../firebase';
import { handleFirestoreError, OperationType } from '../lib/firestoreErrors';
import {
  DATE_REGEX,
  isValidCategoryForType,
  isValidLedgerProfile,
  isValidPaymentMethod,
  isValidTransactionType,
  MONTH_KEY_REGEX,
  normalizeStoredCategory,
  sanitizeAmount,
  sanitizeCustomCategory,
  sanitizeOnlineAccount,
  sanitizeOnlineAccountsList,
} from '../lib/formatters';
import type {
  ExpenseRecord,
  MonthlyBudgetRecord,
  PaymentMethod,
  TransactionCategory,
  TransactionType,
  UserPreferences,
} from '../types/expense';

export async function ensureUserProfile(user: User): Promise<UserPreferences> {
  const profilePath = `users/${user.uid}`;
  const profileRef = doc(db, 'users', user.uid);

  const safeDisplayName = (
    user.displayName?.trim() ||
    user.email?.split('@')[0] ||
    'Ledger Member'
  ).slice(0, 100);
  const safeEmail = (user.email?.trim() || 'member@personalledger.app').slice(
    0,
    200,
  );

  let snap;
  try {
    snap = await getDoc(profileRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, profilePath);
  }

  if (!snap.exists()) {
    try {
      await setDoc(profileRef, {
        uid: user.uid,
        displayName: safeDisplayName,
        email: safeEmail,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, profilePath);
    }
    return {};
  }

  const existingData = snap.data();
  if (
    existingData?.displayName !== safeDisplayName ||
    existingData?.email !== safeEmail
  ) {
    try {
      await updateDoc(profileRef, {
        displayName: safeDisplayName,
        email: safeEmail,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, profilePath);
    }
  }

  const prefs: UserPreferences = {};
  if (existingData?.theme === 'light' || existingData?.theme === 'dark') {
    prefs.theme = existingData.theme;
  }
  if (typeof existingData?.deviceAlertsEnabled === 'boolean') {
    prefs.deviceAlertsEnabled = existingData.deviceAlertsEnabled;
  }
  if (
    typeof existingData?.lastSelectedMonth === 'string' &&
    MONTH_KEY_REGEX.test(existingData.lastSelectedMonth)
  ) {
    prefs.lastSelectedMonth = existingData.lastSelectedMonth;
  }
  if (
    typeof existingData?.ledgerProfile === 'string' &&
    isValidLedgerProfile(existingData.ledgerProfile)
  ) {
    prefs.ledgerProfile = existingData.ledgerProfile;
  }
  if (typeof existingData?.usesMultipleOnlineAccounts === 'boolean') {
    prefs.usesMultipleOnlineAccounts = existingData.usesMultipleOnlineAccounts;
  }
  if (Array.isArray(existingData?.onlineAccounts)) {
    prefs.onlineAccounts = sanitizeOnlineAccountsList(
      existingData.onlineAccounts,
    );
  }
  return prefs;
}

export async function updateUserPreferences(
  userId: string,
  prefs: UserPreferences,
): Promise<void> {
  const patch: Record<string, unknown> = {};
  if (prefs.theme === 'light' || prefs.theme === 'dark') {
    patch.theme = prefs.theme;
  }
  if (typeof prefs.deviceAlertsEnabled === 'boolean') {
    patch.deviceAlertsEnabled = prefs.deviceAlertsEnabled;
  }
  if (
    typeof prefs.lastSelectedMonth === 'string' &&
    MONTH_KEY_REGEX.test(prefs.lastSelectedMonth)
  ) {
    patch.lastSelectedMonth = prefs.lastSelectedMonth;
  }
  if (
    typeof prefs.ledgerProfile === 'string' &&
    isValidLedgerProfile(prefs.ledgerProfile)
  ) {
    patch.ledgerProfile = prefs.ledgerProfile;
  }
  if (typeof prefs.usesMultipleOnlineAccounts === 'boolean') {
    patch.usesMultipleOnlineAccounts = prefs.usesMultipleOnlineAccounts;
  }
  if (Array.isArray(prefs.onlineAccounts)) {
    patch.onlineAccounts = sanitizeOnlineAccountsList(prefs.onlineAccounts);
  }

  if (Object.keys(patch).length === 0) return;

  patch.updatedAt = serverTimestamp();
  const profilePath = `users/${userId}`;
  const profileRef = doc(db, 'users', userId);

  try {
    await updateDoc(profileRef, patch);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, profilePath);
  }
}

export function subscribeUserExpenses(
  userId: string,
  onData: (expenses: ExpenseRecord[]) => void,
  onError: (err: Error) => void,
): Unsubscribe {
  const expensesPath = `users/${userId}/expenses`;
  const q = query(
    collection(db, 'users', userId, 'expenses'),
    where('userId', '==', userId),
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const list: ExpenseRecord[] = snapshot.docs.map((d) => {
        const data = d.data();
        const rawType = String(data.type ?? 'expense');
        const txType: TransactionType = isValidTransactionType(rawType)
          ? rawType
          : 'expense';

        const rawMethod = String(data.paymentMethod ?? '');
        const paymentMethod: PaymentMethod | null = isValidPaymentMethod(rawMethod)
          ? rawMethod
          : null;

        const onlineAccount =
          paymentMethod === 'Online' &&
          typeof data.onlineAccount === 'string' &&
          data.onlineAccount.trim()
            ? data.onlineAccount.trim()
            : undefined;

        const category = normalizeStoredCategory(
          txType,
          String(data.category ?? ''),
        );
        const customCategory =
          typeof data.customCategory === 'string' && data.customCategory.trim()
            ? data.customCategory.trim()
            : undefined;

        return {
          id: d.id,
          userId: String(data.userId ?? userId),
          type: txType,
          paymentMethod,
          onlineAccount,
          date: String(data.date ?? ''),
          monthKey: String(data.monthKey ?? ''),
          category,
          customCategory,
          amount: Number(data.amount ?? 0),
          createdAt: data.createdAt ?? null,
          updatedAt: data.updatedAt ?? null,
        };
      });
      onData(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, expensesPath);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    },
  );
}

export interface TransactionInput {
  type: TransactionType;
  paymentMethod: PaymentMethod;
  onlineAccount?: string;
  date: string;
  category: TransactionCategory;
  customCategory?: string;
  amount: number;
}

export async function addExpense(
  userId: string,
  input: TransactionInput,
): Promise<void> {
  if (!isValidTransactionType(input.type)) {
    throw new Error('Please choose Expense or Income.');
  }
  if (!isValidPaymentMethod(input.paymentMethod)) {
    throw new Error('Please choose Cash or Online.');
  }
  if (!DATE_REGEX.test(input.date)) {
    throw new Error('Please choose a valid date.');
  }
  if (!isValidCategoryForType(input.type, input.category)) {
    throw new Error('Please select a valid category.');
  }
  const cleanAmount = sanitizeAmount(input.amount);
  if (cleanAmount === null) {
    throw new Error('Amount must be between ₹0.01 and ₹1,00,00,000.');
  }

  const monthKey = input.date.slice(0, 7);
  if (!MONTH_KEY_REGEX.test(monthKey)) {
    throw new Error('Invalid month derived from date.');
  }

  const cleanCustom = sanitizeCustomCategory(
    input.category,
    input.customCategory,
  );
  const cleanOnlineAccount = sanitizeOnlineAccount(
    input.paymentMethod,
    input.onlineAccount,
  );

  const colRef = collection(db, 'users', userId, 'expenses');
  const newDocRef = doc(colRef);
  const path = `users/${userId}/expenses/${newDocRef.id}`;

  const payload: Record<string, unknown> = {
    userId,
    type: input.type,
    paymentMethod: input.paymentMethod,
    date: input.date,
    monthKey,
    category: input.category,
    amount: cleanAmount,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  if (cleanCustom) {
    payload.customCategory = cleanCustom;
  }
  if (cleanOnlineAccount) {
    payload.onlineAccount = cleanOnlineAccount;
  }

  try {
    await setDoc(newDocRef, payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function batchImportExpenses(
  userId: string,
  inputs: TransactionInput[],
): Promise<number> {
  const validatedPayloads: Record<string, unknown>[] = [];

  for (const input of inputs) {
    if (!isValidTransactionType(input.type)) continue;
    if (!isValidPaymentMethod(input.paymentMethod)) continue;
    if (!DATE_REGEX.test(input.date)) continue;
    if (!isValidCategoryForType(input.type, input.category)) continue;

    const cleanAmount = sanitizeAmount(input.amount);
    if (cleanAmount === null) continue;

    const monthKey = input.date.slice(0, 7);
    if (!MONTH_KEY_REGEX.test(monthKey)) continue;

    const cleanCustom = sanitizeCustomCategory(
      input.category,
      input.customCategory,
    );
    const cleanOnlineAccount = sanitizeOnlineAccount(
      input.paymentMethod,
      input.onlineAccount,
    );

    const payload: Record<string, unknown> = {
      userId,
      type: input.type,
      paymentMethod: input.paymentMethod,
      date: input.date,
      monthKey,
      category: input.category,
      amount: cleanAmount,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    if (cleanCustom) {
      payload.customCategory = cleanCustom;
    }
    if (cleanOnlineAccount) {
      payload.onlineAccount = cleanOnlineAccount;
    }

    validatedPayloads.push(payload);
  }

  if (validatedPayloads.length === 0) {
    throw new Error('No valid transactions were found to import.');
  }

  const colRef = collection(db, 'users', userId, 'expenses');
  const collectionPath = `users/${userId}/expenses`;
  const CHUNK_SIZE = 400;

  try {
    for (let i = 0; i < validatedPayloads.length; i += CHUNK_SIZE) {
      const chunk = validatedPayloads.slice(i, i + CHUNK_SIZE);
      const batch = writeBatch(db);
      for (const payload of chunk) {
        const docRef = doc(colRef);
        batch.set(docRef, payload);
      }
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, collectionPath);
  }

  return validatedPayloads.length;
}

export async function updateExpense(
  userId: string,
  expenseId: string,
  input: TransactionInput,
): Promise<void> {
  if (!isValidTransactionType(input.type)) {
    throw new Error('Please choose Expense or Income.');
  }
  if (!isValidPaymentMethod(input.paymentMethod)) {
    throw new Error('Please choose Cash or Online.');
  }
  if (!DATE_REGEX.test(input.date)) {
    throw new Error('Please choose a valid date.');
  }
  if (!isValidCategoryForType(input.type, input.category)) {
    throw new Error('Please select a valid category.');
  }
  const cleanAmount = sanitizeAmount(input.amount);
  if (cleanAmount === null) {
    throw new Error('Amount must be between ₹0.01 and ₹1,00,00,000.');
  }

  const monthKey = input.date.slice(0, 7);
  const path = `users/${userId}/expenses/${expenseId}`;
  const docRef = doc(db, 'users', userId, 'expenses', expenseId);

  const cleanCustom = sanitizeCustomCategory(
    input.category,
    input.customCategory,
  );
  const cleanOnlineAccount = sanitizeOnlineAccount(
    input.paymentMethod,
    input.onlineAccount,
  );

  try {
    await updateDoc(docRef, {
      type: input.type,
      paymentMethod: input.paymentMethod,
      onlineAccount: cleanOnlineAccount ? cleanOnlineAccount : deleteField(),
      date: input.date,
      monthKey,
      category: input.category,
      customCategory: cleanCustom ? cleanCustom : deleteField(),
      amount: cleanAmount,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteExpense(
  userId: string,
  expenseId: string,
): Promise<void> {
  const path = `users/${userId}/expenses/${expenseId}`;
  const docRef = doc(db, 'users', userId, 'expenses', expenseId);

  try {
    await deleteDoc(docRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function subscribeMonthlyBudget(
  userId: string,
  monthKey: string,
  onData: (budget: MonthlyBudgetRecord | null) => void,
  onError: (err: Error) => void,
): Unsubscribe {
  const path = `users/${userId}/budgets/${monthKey}`;
  const budgetRef = doc(db, 'users', userId, 'budgets', monthKey);

  return onSnapshot(
    budgetRef,
    (snapshot) => {
      if (!snapshot.exists()) {
        onData(null);
        return;
      }
      const data = snapshot.data();
      onData({
        userId: String(data.userId ?? userId),
        monthKey: String(data.monthKey ?? monthKey),
        amount: Number(data.amount ?? 0),
        alertThresholdPct:
          typeof data.alertThresholdPct === 'number' &&
          data.alertThresholdPct >= 50 &&
          data.alertThresholdPct <= 100
            ? data.alertThresholdPct
            : 80,
        createdAt: data.createdAt ?? null,
        updatedAt: data.updatedAt ?? null,
      });
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.GET, path);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    },
  );
}

export async function saveMonthlyBudget(
  userId: string,
  monthKey: string,
  amount: number | null,
  alertThresholdPct = 80,
): Promise<void> {
  if (!MONTH_KEY_REGEX.test(monthKey)) {
    throw new Error('Invalid month key.');
  }

  const safeThreshold = Math.min(
    100,
    Math.max(50, Math.round(alertThresholdPct)),
  );

  const path = `users/${userId}/budgets/${monthKey}`;
  const budgetRef = doc(db, 'users', userId, 'budgets', monthKey);

  if (amount === null || amount <= 0) {
    try {
      const snap = await getDoc(budgetRef);
      if (snap.exists()) {
        await deleteDoc(budgetRef);
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, path);
    }
    return;
  }

  const cleanAmount = sanitizeAmount(amount);
  if (cleanAmount === null) {
    throw new Error('Budget must be between ₹1 and ₹1,00,00,000.');
  }

  let snap;
  try {
    snap = await getDoc(budgetRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }

  if (!snap.exists()) {
    try {
      await setDoc(budgetRef, {
        userId,
        monthKey,
        amount: cleanAmount,
        alertThresholdPct: safeThreshold,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, path);
    }
  } else {
    try {
      await updateDoc(budgetRef, {
        amount: cleanAmount,
        alertThresholdPct: safeThreshold,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  }
}
