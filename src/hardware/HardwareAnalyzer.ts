// hardware detection and benchmarking
// figures out if this device can run local inference and how well

import type { HardwareProfile, GPUTier } from '../types';

export class HardwareAnalyzer {
    private cachedProfile: HardwareProfile | null = null;

    // run all the checks and return a profile
    async analyze(): Promise<HardwareProfile> {
        if (this.cachedProfile) return this.cachedProfile;

        const webgpuSupported = await this.checkWebGPU();
        const gpuInfo = await this.getGPUInfo();
        const cpuCores = this.getCPUCores();
        const systemMemoryGB = this.getSystemMemory();

        const deviceScore = this.calculateScore({
            webgpuSupported,
            vramMB: gpuInfo.vramMB,
            cpuCores,
            systemMemoryGB,
        });

        const gpuTier = this.determineGPUTier(gpuInfo.vramMB, deviceScore);

        this.cachedProfile = {
            webgpuSupported,
            gpuTier,
            gpuName: gpuInfo.name,
            vramMB: gpuInfo.vramMB,
            cpuCores,
            systemMemoryGB,
            deviceScore,
            canRunLocal: webgpuSupported && deviceScore >= 30,
        };

        return this.cachedProfile;
    }

    // check if webgpu is available
    private async checkWebGPU(): Promise<boolean> {
        if (typeof navigator === 'undefined') return false;
        if (!('gpu' in navigator)) return false;

        try {
            // @ts-expect-error webgpu types may not be available
            const gpu = navigator.gpu as GPU;
            const adapter = await gpu.requestAdapter();
            return adapter !== null;
        } catch {
            return false;
        }
    }

    // get gpu name and estimate vram
    private async getGPUInfo(): Promise<{ name: string; vramMB: number }> {
        if (typeof navigator === 'undefined' || !('gpu' in navigator)) {
            return { name: 'unknown', vramMB: 0 };
        }

        try {
            // @ts-expect-error webgpu types may not be available
            const gpu = navigator.gpu as GPU;
            const adapter = await gpu.requestAdapter();
            if (!adapter) return { name: 'unknown', vramMB: 0 };

            // try to get adapter info
            const info = await adapter.requestAdapterInfo?.();
            const name = info?.device || info?.description || 'unknown gpu';

            // estimate vram from limits - not perfect but good enough
            // maxBufferSize gives us a hint about available memory
            const limits = adapter.limits;
            const maxBuffer = limits.maxBufferSize || 0;

            // rough estimate: maxBufferSize is usually ~1/4 of vram
            let vramMB = Math.round((maxBuffer * 4) / (1024 * 1024));

            // clamp to reasonable values
            vramMB = Math.max(512, Math.min(vramMB, 24576));

            // if we got garbage, make educated guess based on gpu name
            if (vramMB < 1000) {
                vramMB = this.guessVRAMFromName(name);
            }

            return { name, vramMB };
        } catch {
            return { name: 'unknown', vramMB: 2048 };
        }
    }

    // fallback vram guess based on gpu name
    private guessVRAMFromName(name: string): number {
        const lower = name.toLowerCase();

        // nvidia cards
        if (lower.includes('4090')) return 24576;
        if (lower.includes('4080')) return 16384;
        if (lower.includes('4070')) return 12288;
        if (lower.includes('4060')) return 8192;
        if (lower.includes('3090')) return 24576;
        if (lower.includes('3080')) return 10240;
        if (lower.includes('3070')) return 8192;
        if (lower.includes('3060')) return 12288;

        // amd cards
        if (lower.includes('7900')) return 24576;
        if (lower.includes('7800')) return 16384;
        if (lower.includes('6800')) return 16384;
        if (lower.includes('6700')) return 12288;

        // apple silicon
        if (lower.includes('m3 max')) return 40960;
        if (lower.includes('m3 pro')) return 18432;
        if (lower.includes('m2 max')) return 32768;
        if (lower.includes('m2 pro')) return 16384;
        if (lower.includes('m1 max')) return 32768;
        if (lower.includes('m1 pro')) return 16384;

        // integrated gpus - usually share system ram
        if (lower.includes('intel') || lower.includes('integrated')) return 2048;

        // default fallback
        return 4096;
    }

    private getCPUCores(): number {
        if (typeof navigator === 'undefined') return 4;
        return navigator.hardwareConcurrency || 4;
    }

    private getSystemMemory(): number {
        if (typeof navigator === 'undefined') return 8;

        // deviceMemory is in GB, but only gives rough values like 4, 8
        // @ts-expect-error deviceMemory not in all browsers
        const mem = navigator.deviceMemory;
        return mem || 8;
    }

    // calculate overall device score 0-100
    private calculateScore(params: {
        webgpuSupported: boolean;
        vramMB: number;
        cpuCores: number;
        systemMemoryGB: number;
    }): number {
        if (!params.webgpuSupported) return 0;

        let score = 0;

        // vram is most important for llm inference (max 50 points)
        if (params.vramMB >= 16384) score += 50;
        else if (params.vramMB >= 8192) score += 40;
        else if (params.vramMB >= 4096) score += 30;
        else if (params.vramMB >= 2048) score += 20;
        else score += 10;

        // cpu cores matter for tokenization and stuff (max 25 points)
        if (params.cpuCores >= 16) score += 25;
        else if (params.cpuCores >= 8) score += 20;
        else if (params.cpuCores >= 4) score += 15;
        else score += 10;

        // system memory (max 25 points)
        if (params.systemMemoryGB >= 32) score += 25;
        else if (params.systemMemoryGB >= 16) score += 20;
        else if (params.systemMemoryGB >= 8) score += 15;
        else score += 10;

        return Math.min(100, score);
    }

    private determineGPUTier(vramMB: number, score: number): GPUTier {
        if (score >= 80 && vramMB >= 12288) return 'ultra';
        if (score >= 60 && vramMB >= 8192) return 'high';
        if (score >= 40 && vramMB >= 4096) return 'medium';
        return 'low';
    }

    // quick check without full analysis
    async canRunLocal(): Promise<boolean> {
        const profile = await this.analyze();
        return profile.canRunLocal;
    }

    // clear cached profile to force re-analysis
    clearCache(): void {
        this.cachedProfile = null;
    }
}

// singleton for convenience
export const hardwareAnalyzer = new HardwareAnalyzer();
