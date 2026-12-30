import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  auth,
  db,
  handleFirestoreError,
  OperationType,
} from './firebase';
import type { CitySnapshot, KingdomStage, PlacedBuilding } from '../game/types';

export interface LeaderboardEntry {
  id: string;
  ownerId: string;
  ownerName: string;
  name: string;
  stage: KingdomStage;
  population: number;
  happiness: number;
  score: number;
  buildingCount: number;
}

export async function syncUserAccount(displayName?: string, accentColor = '#D4A24C', bestPop = 0, bestScore = 0) {
  const user = auth.currentUser;
  if (!user) return;
  const uid = user.uid;
  const email = (user.email || 'ruler@universalking.local').slice(0, 254);
  const safeName = (displayName || user.displayName || 'Ruler').trim().slice(0, 60) || 'Ruler';

  const userRef = doc(db, 'users', uid);
  try {
    const snap = await getDoc(userRef);
    if (!snap.exists()) {
      await setDoc(userRef, {
        uid,
        email,
        displayName: safeName,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(userRef, {
        email,
        displayName: safeName,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${uid}`);
  }

  const profileRef = doc(db, 'publicProfiles', uid);
  try {
    const pSnap = await getDoc(profileRef);
    if (!pSnap.exists()) {
      await setDoc(profileRef, {
        uid,
        displayName: safeName,
        title: 'Founding Ruler',
        accentColor: /^#[0-9a-fA-F]{6}$/.test(accentColor) ? accentColor : '#D4A24C',
        bestPopulation: Math.max(0, Math.round(bestPop)),
        bestScore: Math.max(0, Math.round(bestScore)),
        updatedAt: serverTimestamp(),
      });
    } else {
      const existing = pSnap.data();
      await updateDoc(profileRef, {
        displayName: safeName,
        title: existing.title || 'Founding Ruler',
        accentColor: /^#[0-9a-fA-F]{6}$/.test(accentColor) ? accentColor : existing.accentColor || '#D4A24C',
        bestPopulation: Math.max(Number(existing.bestPopulation || 0), Math.round(bestPop)),
        bestScore: Math.max(Number(existing.bestScore || 0), Math.round(bestScore)),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `publicProfiles/${uid}`);
  }
}

export async function saveCityToCloud(city: CitySnapshot): Promise<CitySnapshot> {
  const user = auth.currentUser;
  if (!user) throw new Error('Sign in to save your kingdom to the cloud.');
  const safeId = city.id.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120) || `city_${user.uid.slice(0, 12)}_${city.slotIndex}`;
  const docRef = doc(db, 'cities', safeId);

  const boundedBuildings = city.buildings.slice(0, 450).map((b: PlacedBuilding) => ({
    id: String(b.id).slice(0, 48),
    type: b.type,
    x: Math.round(b.x),
    z: Math.round(b.z),
    rot: Math.max(0, Math.min(3, Math.round(b.rot))),
    level: Math.max(1, Math.min(3, Math.round(b.level))),
    progress: Math.max(0, Math.min(1, Number(b.progress.toFixed(2)))),
    variant: Math.max(0, Math.min(3, Math.round(b.variant))),
  }));

  const payloadBase = {
    ownerId: user.uid,
    ownerName: (user.displayName || city.ownerName || 'Ruler').trim().slice(0, 60) || 'Ruler',
    name: city.name.trim().slice(0, 48) || 'New Aurelia',
    slotIndex: Math.max(1, Math.min(5, Math.round(city.slotIndex))),
    stage: city.stage,
    money: Math.max(-1000000, Math.min(1000000000, Math.round(city.money))),
    population: Math.max(0, Math.min(10000000, Math.round(city.population))),
    happiness: Math.max(0, Math.min(100, Math.round(city.happiness))),
    score: Math.max(0, Math.min(1000000000, Math.round(city.score))),
    taxRate: Math.max(1, Math.min(25, Math.round(city.taxRate))),
    dayCount: Math.max(0, Math.min(1000000, Math.round(city.dayCount))),
    timeOfDay: Math.max(0, Math.min(24, Number(city.timeOfDay.toFixed(2)))),
    isPublic: Boolean(city.isPublic),
    loanDebt: Math.max(0, Math.min(100000000, Math.round(city.loanDebt))),
    unlockedSectors: city.unlockedSectors.slice(0, 25),
    researchIds: city.researchIds.slice(0, 20),
    achievementIds: city.achievementIds.slice(0, 30),
    buildings: boundedBuildings,
  };

  try {
    const existing = await getDoc(docRef);
    if (!existing.exists()) {
      await setDoc(docRef, {
        ...payloadBase,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(docRef, {
        ...payloadBase,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `cities/${safeId}`);
  }

  // Keep public ruler profile rankings fresh
  try {
    await updateDoc(doc(db, 'publicProfiles', user.uid), {
      title: city.stage,
      bestPopulation: Math.round(city.population),
      bestScore: Math.round(city.score),
      updatedAt: serverTimestamp(),
    });
  } catch {
    // Non-fatal if profile doc isn't created yet
  }

  return {
    ...city,
    id: safeId,
    ownerId: user.uid,
    ownerName: payloadBase.ownerName,
    updatedAtMs: Date.now(),
  };
}

export async function listUserCities(): Promise<CitySnapshot[]> {
  const user = auth.currentUser;
  if (!user) return [];
  try {
    const q = query(
      collection(db, 'cities'),
      where('ownerId', '==', user.uid),
      limit(10),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => mapDocToCity(d.id, d.data()));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'cities');
  }
}

export async function deleteCloudCity(cityId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'cities', cityId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `cities/${cityId}`);
  }
}

export async function fetchLeaderboard(): Promise<LeaderboardEntry[]> {
  try {
    const q = query(
      collection(db, 'cities'),
      where('isPublic', '==', true),
      orderBy('score', 'desc'),
      limit(20),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        ownerId: String(data.ownerId || ''),
        ownerName: String(data.ownerName || 'Ruler'),
        name: String(data.name || 'Unnamed City'),
        stage: (data.stage as KingdomStage) || 'Small Settlement',
        population: Number(data.population || 0),
        happiness: Number(data.happiness || 0),
        score: Number(data.score || 0),
        buildingCount: Array.isArray(data.buildings) ? data.buildings.length : 0,
      };
    });
  } catch (error) {
    console.warn('Leaderboard query unavailable:', error);
    return [];
  }
}

export async function fetchPublicCity(cityId: string): Promise<CitySnapshot | null> {
  try {
    const snap = await getDoc(doc(db, 'cities', cityId));
    if (!snap.exists()) return null;
    return mapDocToCity(snap.id, snap.data());
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `cities/${cityId}`);
  }
}

function mapDocToCity(id: string, data: Record<string, unknown>): CitySnapshot {
  const updated = data.updatedAt as { toMillis?: () => number } | undefined;
  return {
    id,
    ownerId: String(data.ownerId || ''),
    ownerName: String(data.ownerName || 'Ruler'),
    name: String(data.name || 'New Aurelia'),
    slotIndex: Number(data.slotIndex || 1),
    stage: (data.stage as KingdomStage) || 'Small Settlement',
    money: Number(data.money || 18000),
    population: Number(data.population || 0),
    happiness: Number(data.happiness || 75),
    score: Number(data.score || 0),
    taxRate: Number(data.taxRate || 9),
    dayCount: Number(data.dayCount || 1),
    timeOfDay: Number(data.timeOfDay ?? 10.5),
    isPublic: Boolean(data.isPublic),
    loanDebt: Number(data.loanDebt || 0),
    unlockedSectors: Array.isArray(data.unlockedSectors) ? data.unlockedSectors.map(String) : [],
    researchIds: Array.isArray(data.researchIds) ? data.researchIds.map(String) : [],
    achievementIds: Array.isArray(data.achievementIds) ? data.achievementIds.map(String) : [],
    buildings: Array.isArray(data.buildings) ? (data.buildings as PlacedBuilding[]) : [],
    updatedAtMs: updated?.toMillis ? updated.toMillis() : Date.now(),
  };
}
