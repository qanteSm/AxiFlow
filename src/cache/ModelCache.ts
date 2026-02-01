// model cache using indexeddb
// stores downloaded model weights so we dont have to redownload every time

import { openDB, type IDBPDatabase } from 'idb';
import type { CachedModel, LocalRuntime, Quantization } from '../types';

const DB_NAME = 'axiflow-cache';
const DB_VERSION = 1;
const MODELS_STORE = 'models';
const BLOBS_STORE = 'blobs';

interface ModelMeta {
    id: string;
    name: string;
    sizeBytes: number;
    shardKeys: string[];
    lastUsed: number;
    quantization: Quantization;
    runtime: LocalRuntime;
    createdAt: number;
}

export class ModelCache {
    private db: IDBPDatabase | null = null;
    private maxSizeBytes: number;

    constructor(maxSizeMB: number = 4096) {
        this.maxSizeBytes = maxSizeMB * 1024 * 1024;
    }

    // init the database
    private async getDB(): Promise<IDBPDatabase> {
        if (this.db) return this.db;

        this.db = await openDB(DB_NAME, DB_VERSION, {
            upgrade(db) {
                // store for model metadata
                if (!db.objectStoreNames.contains(MODELS_STORE)) {
                    db.createObjectStore(MODELS_STORE, { keyPath: 'id' });
                }
                // store for actual blob data
                if (!db.objectStoreNames.contains(BLOBS_STORE)) {
                    db.createObjectStore(BLOBS_STORE);
                }
            },
        });

        return this.db;
    }

    // check if model exists in cache
    async has(modelId: string): Promise<boolean> {
        const db = await this.getDB();
        const meta = await db.get(MODELS_STORE, modelId);
        return meta !== undefined;
    }

    // get model from cache
    async get(modelId: string): Promise<CachedModel | null> {
        const db = await this.getDB();
        const meta: ModelMeta | undefined = await db.get(MODELS_STORE, modelId);

        if (!meta) return null;

        // update last used time
        meta.lastUsed = Date.now();
        await db.put(MODELS_STORE, meta);

        // load all shards
        const shards: string[] = [];
        for (const key of meta.shardKeys) {
            const blob = await db.get(BLOBS_STORE, key);
            if (blob) {
                shards.push(URL.createObjectURL(blob));
            }
        }

        return {
            id: meta.id,
            name: meta.name,
            sizeBytes: meta.sizeBytes,
            shards,
            lastUsed: meta.lastUsed,
            quantization: meta.quantization,
            runtime: meta.runtime,
        };
    }

    // store model in cache
    async put(
        modelId: string,
        name: string,
        blobs: Blob[],
        quantization: Quantization,
        runtime: LocalRuntime
    ): Promise<void> {
        const db = await this.getDB();

        // calculate total size
        const sizeBytes = blobs.reduce((sum, b) => sum + b.size, 0);

        // check if we need to evict old models
        await this.ensureSpace(sizeBytes);

        // store each blob with unique key
        const shardKeys: string[] = [];
        for (let i = 0; i < blobs.length; i++) {
            const key = `${modelId}_shard_${i}`;
            await db.put(BLOBS_STORE, blobs[i], key);
            shardKeys.push(key);
        }

        // store metadata
        const meta: ModelMeta = {
            id: modelId,
            name,
            sizeBytes,
            shardKeys,
            lastUsed: Date.now(),
            quantization,
            runtime,
            createdAt: Date.now(),
        };

        await db.put(MODELS_STORE, meta);
    }

    // remove model from cache
    async delete(modelId: string): Promise<void> {
        const db = await this.getDB();
        const meta: ModelMeta | undefined = await db.get(MODELS_STORE, modelId);

        if (!meta) return;

        // delete all shards
        for (const key of meta.shardKeys) {
            await db.delete(BLOBS_STORE, key);
        }

        // delete metadata
        await db.delete(MODELS_STORE, modelId);
    }

    // get total cache size in bytes
    async getSize(): Promise<number> {
        const db = await this.getDB();
        const allMeta = await db.getAll(MODELS_STORE);
        return allMeta.reduce((sum, m: ModelMeta) => sum + m.sizeBytes, 0);
    }

    // list all cached models
    async list(): Promise<CachedModel[]> {
        const db = await this.getDB();
        const allMeta: ModelMeta[] = await db.getAll(MODELS_STORE);

        return allMeta.map((m) => ({
            id: m.id,
            name: m.name,
            sizeBytes: m.sizeBytes,
            shards: m.shardKeys, // just return keys, not actual blobs
            lastUsed: m.lastUsed,
            quantization: m.quantization,
            runtime: m.runtime,
        }));
    }

    // evict old models to make space using lru
    private async ensureSpace(neededBytes: number): Promise<void> {
        const currentSize = await this.getSize();
        let toFree = (currentSize + neededBytes) - this.maxSizeBytes;

        if (toFree <= 0) return;

        const db = await this.getDB();
        const allMeta: ModelMeta[] = await db.getAll(MODELS_STORE);

        // sort by last used, oldest first
        allMeta.sort((a, b) => a.lastUsed - b.lastUsed);

        // delete until we have enough space
        for (const meta of allMeta) {
            if (toFree <= 0) break;

            await this.delete(meta.id);
            toFree -= meta.sizeBytes;
        }
    }

    // clear entire cache
    async clear(): Promise<void> {
        const db = await this.getDB();
        await db.clear(MODELS_STORE);
        await db.clear(BLOBS_STORE);
    }

    // close db connection
    close(): void {
        if (this.db) {
            this.db.close();
            this.db = null;
        }
    }
}
