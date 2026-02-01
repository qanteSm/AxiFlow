// model loader - downloads models from huggingface
// handles chunked downloads and progress tracking

import type { ProgressEvent, Quantization, LocalRuntime } from '../types';
import { ModelCache } from '../cache/ModelCache';

interface ModelConfig {
    modelId: string;
    files: string[]; // list of files to download
    quantization: Quantization;
    runtime: LocalRuntime;
    baseUrl?: string;
}

// known model configs for quick setup
export const KNOWN_MODELS: Record<string, Partial<ModelConfig>> = {
    'phi-3-mini': {
        modelId: 'microsoft/Phi-3-mini-4k-instruct',
        quantization: '4bit',
        runtime: 'webllm',
    },
    'llama-3.2-1b': {
        modelId: 'meta-llama/Llama-3.2-1B-Instruct',
        quantization: '4bit',
        runtime: 'webllm',
    },
    'gemma-2b': {
        modelId: 'google/gemma-2b-it',
        quantization: '4bit',
        runtime: 'webllm',
    },
    'qwen-1.5b': {
        modelId: 'Qwen/Qwen2.5-1.5B-Instruct',
        quantization: '4bit',
        runtime: 'webllm',
    },
};

export class ModelLoader {
    private cache: ModelCache;
    private abortController: AbortController | null = null;

    constructor(cache: ModelCache) {
        this.cache = cache;
    }

    // load a model, downloading if not cached
    async load(
        modelName: string,
        onProgress?: (event: ProgressEvent) => void
    ): Promise<string[]> {
        // check cache first
        const cached = await this.cache.get(modelName);
        if (cached) {
            onProgress?.({
                phase: 'ready',
                progress: 100,
                message: 'loaded from cache',
            });
            return cached.shards;
        }

        // get model config
        const config = this.resolveConfig(modelName);
        if (!config) {
            throw new Error(`unknown model: ${modelName}`);
        }

        // download the model
        onProgress?.({
            phase: 'downloading',
            progress: 0,
            message: 'starting download...',
        });

        const blobs = await this.downloadModel(config, onProgress);

        // cache it
        onProgress?.({
            phase: 'loading',
            progress: 90,
            message: 'saving to cache...',
        });

        await this.cache.put(
            modelName,
            config.modelId,
            blobs,
            config.quantization,
            config.runtime
        );

        onProgress?.({
            phase: 'ready',
            progress: 100,
            message: 'model ready',
        });

        // return blob urls
        return blobs.map((b) => URL.createObjectURL(b));
    }

    // figure out the full config for a model
    private resolveConfig(modelName: string): ModelConfig | null {
        const known = KNOWN_MODELS[modelName];
        if (known) {
            return {
                modelId: known.modelId || modelName,
                files: known.files || this.getDefaultFiles(known.runtime || 'webllm'),
                quantization: known.quantization || '4bit',
                runtime: known.runtime || 'webllm',
            };
        }

        // assume its a huggingface model id
        if (modelName.includes('/')) {
            return {
                modelId: modelName,
                files: this.getDefaultFiles('webllm'),
                quantization: '4bit',
                runtime: 'webllm',
            };
        }

        return null;
    }

    private getDefaultFiles(runtime: LocalRuntime): string[] {
        // these are the typical files needed
        if (runtime === 'webllm') {
            return [
                'mlc-chat-config.json',
                'ndarray-cache.json',
                'params_shard_0.bin',
                // more shards added dynamically based on model
            ];
        }
        return ['model.safetensors', 'config.json', 'tokenizer.json'];
    }

    // download all model files
    private async downloadModel(
        config: ModelConfig,
        onProgress?: (event: ProgressEvent) => void
    ): Promise<Blob[]> {
        this.abortController = new AbortController();
        const blobs: Blob[] = [];

        // for now just download the main model file
        // real implementation would handle shards properly
        const baseUrl = config.baseUrl ||
            `https://huggingface.co/${config.modelId}/resolve/main`;

        let totalDownloaded = 0;
        let totalSize = 0; // we dont know total size upfront usually

        for (let i = 0; i < config.files.length; i++) {
            const file = config.files[i];
            const url = `${baseUrl}/${file}`;

            try {
                const response = await fetch(url, {
                    signal: this.abortController.signal,
                });

                if (!response.ok) {
                    // file might not exist, skip it
                    continue;
                }

                const contentLength = response.headers.get('content-length');
                const fileSize = contentLength ? parseInt(contentLength, 10) : 0;
                totalSize += fileSize;

                // read the response as chunks for progress
                const reader = response.body?.getReader();
                if (!reader) {
                    const blob = await response.blob();
                    blobs.push(blob);
                    continue;
                }

                const chunks: Uint8Array[] = [];

                while (true) {
                    const { done, value } = await reader.read();
                    if (done) break;

                    chunks.push(value);
                    totalDownloaded += value.length;

                    const progress = totalSize > 0
                        ? Math.round((totalDownloaded / totalSize) * 80)
                        : Math.round((i / config.files.length) * 80);

                    onProgress?.({
                        phase: 'downloading',
                        progress,
                        message: `downloading ${file}...`,
                        bytesLoaded: totalDownloaded,
                        bytesTotal: totalSize || undefined,
                    });
                }

                // merge chunks into single blob
                const blob = new Blob(chunks as BlobPart[]);
                blobs.push(blob);
            } catch (err) {
                if ((err as Error).name === 'AbortError') {
                    throw new Error('download cancelled');
                }
                // skip failed files for now
                console.warn(`failed to download ${file}:`, err);
            }
        }

        return blobs;
    }

    // cancel ongoing download
    cancel(): void {
        if (this.abortController) {
            this.abortController.abort();
            this.abortController = null;
        }
    }

    // check if a model is cached
    async isCached(modelName: string): Promise<boolean> {
        return this.cache.has(modelName);
    }
}
