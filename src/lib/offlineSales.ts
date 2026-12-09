export type CachedProduct = { id: string; name: string; sku: string | null; barcode: string | null; sale_price_xof: number; on_hand: number };
export type OfflineSaleItem = { product_id: string; quantity: number; unit_price_xof: number; product_name_snapshot: string };
export type PendingSale = {
  tenant_id: string;
  store_id: string;
  terminal_id: string;
  operation_id: string;
  actor_id: string;
  items: OfflineSaleItem[];
  payment_method: "cash" | "card" | "orange_money" | "mobile_money";
  cash_received_xof: number | null;
  total_xof: number;
  created_at: string;
  state: "queued" | "review";
  issue: string | null;
};
export type CachedOfflineProfile = {
  uid: string; email: string | null; displayName: string | null; role: "owner" | "admin" | "manager" | "pharmacist" | "cashier" | "viewer" | null;
  tenantId: string | null; tenantName: string | null; brandColor: string | null; secondaryColor: string | null; logoPath: string | null; pharmacyPhotoPath: string | null;
  lojaId: string | null; lojaNome: string | null; isPlatformAdmin: boolean; mfaRequired: boolean; savedAt: number;
};

const databaseName = "farmabis-offline-v1";
let opening: Promise<IDBDatabase> | null = null;

function database() {
  if (opening) return opening;
  opening = new Promise((resolve, reject) => {
    if (!("indexedDB" in window)) { reject(new Error("Offline storage is not available in this browser")); return; }
    const request = indexedDB.open(databaseName, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      db.createObjectStore("products", { keyPath: "scope" });
      const sales = db.createObjectStore("pendingSales", { keyPath: "operation_id" });
      sales.createIndex("scope", "scope", { unique: false });
      db.createObjectStore("profiles", { keyPath: "uid" });
    };
    request.onsuccess = () => { request.result.onversionchange = () => request.result.close(); resolve(request.result); };
    request.onerror = () => { opening = null; reject(request.error ?? new Error("Could not open offline storage")); };
    request.onblocked = () => { opening = null; reject(new Error("Close other Farmabis tabs to update offline storage")); };
  });
  return opening;
}

function requestValue<T>(request: IDBRequest<T>) {
  return new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Offline storage request failed"));
  });
}

async function getValue<T>(store: string, key: IDBValidKey) {
  const db = await database();
  return requestValue(db.transaction(store, "readonly").objectStore(store).get(key)) as Promise<T | undefined>;
}

async function putValue(store: string, value: unknown) {
  const db = await database();
  const tx = db.transaction(store, "readwrite");
  tx.objectStore(store).put(value);
  return new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error("Offline storage write failed"));
    tx.onabort = () => reject(tx.error ?? new Error("Offline storage write was aborted"));
  });
}

export async function saveCachedProducts(scope: string, products: CachedProduct[]) {
  await putValue("products", { scope, products, savedAt: Date.now() });
}

export async function readCachedProducts(scope: string) {
  const stored = await getValue<{ scope: string; products: CachedProduct[]; savedAt: number }>("products", scope);
  if (!stored || Date.now() - stored.savedAt > 7 * 24 * 60 * 60 * 1000) return null;
  return stored.products;
}

export async function listPendingSales(scope: string) {
  const db = await database();
  const rows = await requestValue(db.transaction("pendingSales", "readonly").objectStore("pendingSales").index("scope").getAll(scope)) as Array<PendingSale & { scope: string }>;
  return rows.sort((a, b) => a.created_at.localeCompare(b.created_at));
}

export async function savePendingSale(sale: PendingSale) {
  await putValue("pendingSales", { ...sale, scope: `${sale.tenant_id}:${sale.store_id}` });
}

export async function removePendingSale(operationId: string) {
  const db = await database();
  const tx = db.transaction("pendingSales", "readwrite");
  tx.objectStore("pendingSales").delete(operationId);
  return new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error("Could not remove synchronized sale"));
  });
}

export async function cacheOfflineProfile(profile: CachedOfflineProfile) {
  await putValue("profiles", profile);
}

export async function readOfflineProfile(uid: string) {
  const profile = await getValue<CachedOfflineProfile>("profiles", uid);
  if (!profile || Date.now() - profile.savedAt > 12 * 60 * 60 * 1000) return null;
  return profile;
}

export function applyPendingToStock(products: CachedProduct[], sales: PendingSale[]) {
  const reserved = new Map<string, number>();
  for (const sale of sales) for (const item of sale.items) reserved.set(item.product_id, (reserved.get(item.product_id) ?? 0) + item.quantity);
  return products.map((product) => ({ ...product, on_hand: Math.max(0, product.on_hand - (reserved.get(product.id) ?? 0)) }));
}
