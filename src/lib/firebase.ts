import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider, type User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  getFirestore,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import type {
  DriverFavorites,
  FuelSettings,
  SavedPlace,
  TripHistoryItem,
  VehicleIconType,
} from '../types/navigation';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

let connectionTested = false;
export async function testConnection(): Promise<void> {
  if (connectionTested) return;
  connectionTested = true;
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Verifique a configuração do Firebase.');
    }
  }
}

export interface CloudDriverData {
  vehicleType?: VehicleIconType;
  fuelSettings?: FuelSettings;
  favorites: DriverFavorites;
  trips: TripHistoryItem[];
}

function clamp(val: number, min: number, max: number): number {
  if (!Number.isFinite(val)) return min;
  return Math.max(min, Math.min(max, val));
}

function clip(val: string | undefined | null, max: number): string {
  return (val ?? '').trim().slice(0, max);
}

function sanitizePhotoUrl(url: string | null | undefined): string {
  if (!url) return '';
  const trimmed = url.trim();
  return trimmed.startsWith('https://') ? trimmed.slice(0, 400) : '';
}

function sanitizeTripId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 100);
  return cleaned || `trip-${Date.now()}`;
}

export async function ensureAndLoadDriverCloudData(
  user: User,
  localDefaults: { vehicleType: VehicleIconType; fuelSettings: FuelSettings }
): Promise<CloudDriverData> {
  const uid = user.uid;
  const userPath = `users/${uid}`;
  const userRef = doc(db, 'users', uid);

  let vehicleType: VehicleIconType = localDefaults.vehicleType;
  let fuelSettings: FuelSettings = localDefaults.fuelSettings;

  try {
    const snap = await getDoc(userRef);
    if (!snap.exists()) {
      const displayName = clip(user.displayName || user.email?.split('@')[0] || 'Motorista', 100);
      const email = clip(user.email, 160);
      if (user.emailVerified && email) {
        await setDoc(userRef, {
          uid,
          displayName,
          email,
          photoURL: sanitizePhotoUrl(user.photoURL),
          vehicleType,
          kmPerLiter: clamp(fuelSettings.kmPerLiter, 1, 60),
          pricePerLiter: clamp(fuelSettings.pricePerLiter, 0.5, 25),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    } else {
      const d = snap.data();
      if (d.vehicleType === 'carro' || d.vehicleType === 'moto' || d.vehicleType === 'taxi' || d.vehicleType === 'suv') {
        vehicleType = d.vehicleType;
      }
      if (typeof d.kmPerLiter === 'number' && typeof d.pricePerLiter === 'number') {
        fuelSettings = {
          kmPerLiter: clamp(d.kmPerLiter, 1, 60),
          pricePerLiter: clamp(d.pricePerLiter, 0.5, 25),
        };
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, userPath);
  }

  const favorites: DriverFavorites = { casa: null, trabalho: null };
  const favPath = `users/${uid}/favorites`;
  try {
    const favSnap = await getDocs(
      query(collection(db, favPath), where('ownerId', '==', uid), limit(4))
    );
    favSnap.forEach((docSnap) => {
      const d = docSnap.data();
      const slot = d.slot === 'casa' ? 'casa' : d.slot === 'trabalho' ? 'trabalho' : null;
      if (slot) {
        favorites[slot] = {
          name: String(d.name ?? ''),
          subtitle: String(d.subtitle ?? ''),
          lat: Number(d.lat),
          lng: Number(d.lng),
          city: typeof d.city === 'string' && d.city ? d.city : undefined,
        };
      }
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, favPath);
  }

  const trips: TripHistoryItem[] = [];
  const tripsPath = `users/${uid}/trips`;
  try {
    const tripSnap = await getDocs(
      query(
        collection(db, tripsPath),
        where('ownerId', '==', uid),
        orderBy('createdAt', 'desc'),
        limit(30)
      )
    );
    tripSnap.forEach((docSnap) => {
      const d = docSnap.data();
      trips.push({
        id: docSnap.id,
        originLabel: String(d.originLabel ?? 'Origem'),
        destinationLabel: String(d.destinationLabel ?? 'Destino'),
        distanceM: Number(d.distanceM ?? 0),
        durationS: Number(d.durationS ?? 0),
        estimatedFuelCostBrl: Number(d.estimatedFuelCostBrl ?? 0),
        finishedAt: String(d.finishedAt ?? new Date().toISOString()),
        source: d.source === 'offline-graph' ? 'offline-graph' : 'osrm-online',
      });
    });
  } catch (error) {
    // Fallback without orderBy if index isn't ready yet
    try {
      const fallbackSnap = await getDocs(
        query(collection(db, tripsPath), where('ownerId', '==', uid), limit(30))
      );
      fallbackSnap.forEach((docSnap) => {
        const d = docSnap.data();
        trips.push({
          id: docSnap.id,
          originLabel: String(d.originLabel ?? 'Origem'),
          destinationLabel: String(d.destinationLabel ?? 'Destino'),
          distanceM: Number(d.distanceM ?? 0),
          durationS: Number(d.durationS ?? 0),
          estimatedFuelCostBrl: Number(d.estimatedFuelCostBrl ?? 0),
          finishedAt: String(d.finishedAt ?? new Date().toISOString()),
          source: d.source === 'offline-graph' ? 'offline-graph' : 'osrm-online',
        });
      });
      trips.sort((a, b) => (a.finishedAt < b.finishedAt ? 1 : -1));
    } catch (innerError) {
      handleFirestoreError(innerError, OperationType.LIST, tripsPath);
    }
  }

  return { vehicleType, fuelSettings, favorites, trips };
}

export async function syncDriverPreferencesCloud(
  user: User,
  vehicleType: VehicleIconType,
  fuelSettings: FuelSettings
): Promise<void> {
  if (!user.emailVerified) return;
  const userPath = `users/${user.uid}`;
  try {
    await updateDoc(doc(db, 'users', user.uid), {
      displayName: clip(user.displayName || user.email?.split('@')[0] || 'Motorista', 100),
      photoURL: sanitizePhotoUrl(user.photoURL),
      vehicleType,
      kmPerLiter: clamp(fuelSettings.kmPerLiter, 1, 60),
      pricePerLiter: clamp(fuelSettings.pricePerLiter, 0.5, 25),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, userPath);
  }
}

export async function saveFavoriteCloud(
  user: User,
  slot: 'casa' | 'trabalho',
  place: SavedPlace
): Promise<void> {
  if (!user.emailVerified) return;
  const path = `users/${user.uid}/favorites/${slot}`;
  const payload: Record<string, unknown> = {
    ownerId: user.uid,
    slot,
    name: clip(place.name, 120) || (slot === 'casa' ? 'Minha Casa' : 'Meu Trabalho'),
    subtitle: clip(place.subtitle, 200),
    lat: clamp(place.lat, -90, 90),
    lng: clamp(place.lng, -180, 180),
    updatedAt: serverTimestamp(),
  };
  if (place.city) {
    payload.city = clip(place.city, 100);
  }
  try {
    await setDoc(doc(db, 'users', user.uid, 'favorites', slot), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteFavoriteCloud(
  user: User,
  slot: 'casa' | 'trabalho'
): Promise<void> {
  if (!user.emailVerified) return;
  const path = `users/${user.uid}/favorites/${slot}`;
  try {
    await deleteDoc(doc(db, 'users', user.uid, 'favorites', slot));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function saveTripCloud(user: User, trip: TripHistoryItem): Promise<void> {
  if (!user.emailVerified) return;
  const safeId = sanitizeTripId(trip.id);
  const path = `users/${user.uid}/trips/${safeId}`;
  try {
    await setDoc(doc(db, 'users', user.uid, 'trips', safeId), {
      ownerId: user.uid,
      originLabel: clip(trip.originLabel, 160) || 'Origem',
      destinationLabel: clip(trip.destinationLabel, 160) || 'Destino',
      distanceM: clamp(trip.distanceM, 0, 10000000),
      durationS: clamp(trip.durationS, 0, 604800),
      estimatedFuelCostBrl: clamp(trip.estimatedFuelCostBrl, 0, 100000),
      source: trip.source === 'offline-graph' ? 'offline-graph' : 'osrm-online',
      finishedAt: clip(trip.finishedAt, 40) || new Date().toISOString(),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function clearTripsCloud(user: User, tripIds: string[]): Promise<void> {
  if (!user.emailVerified || tripIds.length === 0) return;
  const path = `users/${user.uid}/trips`;
  try {
    const batch = writeBatch(db);
    for (const rawId of tripIds.slice(0, 50)) {
      batch.delete(doc(db, 'users', user.uid, 'trips', sanitizeTripId(rawId)));
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
