// axiflow demo - uses the real library
// shows hybrid routing between local webgpu and cloud

// import from source - vite handles typescript
import { AxiFlow } from '../src/core/AxiFlow';

class DemoUI {
    constructor() {
        this.axiflow = null;
        this.isInitializing = false;
        this.hardwareProfile = null;

        // dom refs
        this.chatMessages = document.getElementById('chatMessages');
        this.chatInput = document.getElementById('chatInput');
        this.sendBtn = document.getElementById('sendBtn');
        this.statusDot = document.getElementById('statusDot');
        this.statusText = document.getElementById('statusText');

        // analytics refs
        this.savedCostEl = document.getElementById('savedCost');
        this.localCountEl = document.getElementById('localCount');
        this.cloudCountEl = document.getElementById('cloudCount');
        this.avgLocalLatencyEl = document.getElementById('avgLocalLatency');
        this.avgCloudLatencyEl = document.getElementById('avgCloudLatency');
        this.latencySavedEl = document.getElementById('latencySaved');

        // hardware refs
        this.webgpuStatusEl = document.getElementById('webgpuStatus');
        this.gpuNameEl = document.getElementById('gpuName');
        this.vramEl = document.getElementById('vramSize');
        this.scoreFillEl = document.getElementById('scoreFill');

        // routing log
        this.routingLog = document.getElementById('routingLog');

        // quick actions
        this.quickBtns = document.querySelectorAll('.quick-btn');

        this.init();
    }

    async init() {
        this.sendBtn.addEventListener('click', () => this.sendMessage());
        this.chatInput.addEventListener('keypress', (e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                this.sendMessage();
            }
        });

        this.quickBtns.forEach(btn => {
            btn.addEventListener('click', () => {
                const prompt = btn.dataset.prompt;
                if (prompt) {
                    this.chatInput.value = prompt;
                    this.sendMessage();
                }
            });
        });

        await this.initAxiFlow();
    }

    async initAxiFlow() {
        this.isInitializing = true;
        this.setStatus('checking', 'checking hardware...');

        try {
            // create axiflow with local-first config
            this.axiflow = new AxiFlow({
                localModel: 'phi-3-mini',
                localRuntime: 'webllm',
                enableLocal: true,
                routingStrategy: 'local-first',
                complexityThreshold: 70,
            });

            // event listeners
            this.axiflow.on('routing', (decision) => {
                this.addRoutingEntry(decision);
            });

            this.axiflow.on('progress', (progress) => {
                this.setStatus('loading', `${progress.message}`);
            });

            this.axiflow.on('analytics', (stats) => {
                this.updateAnalytics(stats);
            });

            // init - this loads the model
            this.setStatus('loading', 'initializing webgpu...');
            this.hardwareProfile = await this.axiflow.init();
            this.updateHardwarePanel(this.hardwareProfile);

            if (this.hardwareProfile.canRunLocal) {
                this.setStatus('ready', 'local ai ready');
                this.showSystemMessage(`✅ ready! your ${this.hardwareProfile.gpuName || 'gpu'} can run local ai. simple queries run on device (free & private).`);
            } else {
                this.setStatus('limited', 'local unavailable');
                this.showSystemMessage(`⚠️ webgpu not available. using mock engine for demo.`);
            }

        } catch (err) {
            console.error('init failed:', err);
            this.setStatus('error', 'init failed');
            this.showSystemMessage(`❌ failed: ${err.message}`);
        }

        this.isInitializing = false;
    }

    setStatus(state, text) {
        const colors = {
            checking: '#facc15',
            loading: '#60a5fa',
            ready: '#4ade80',
            limited: '#fb923c',
            error: '#f87171',
        };
        this.statusDot.style.background = colors[state] || '#888';
        this.statusText.textContent = text;
    }

    showSystemMessage(text) {
        this.addMessage('system', text, null);
    }

    addMessage(role, text, source) {
        const msg = document.createElement('div');
        msg.className = `message message-${role === 'user' ? 'user' : 'assistant'}`;

        let meta = '';
        if (source) {
            const cls = source === 'local' ? 'source-local' : 'source-cloud';
            meta = `<div class="message-meta"><span class="source-badge ${cls}">${source}</span></div>`;
        }

        msg.innerHTML = `<div class="message-content">${text}${meta}</div>`;
        this.chatMessages.appendChild(msg);
        this.chatMessages.scrollTop = this.chatMessages.scrollHeight;
    }

    async sendMessage() {
        const text = this.chatInput.value.trim();
        if (!text || this.isInitializing) return;

        this.addMessage('user', text, null);
        this.chatInput.value = '';

        this.chatInput.disabled = true;
        this.sendBtn.disabled = true;
        this.setStatus('loading', 'generating...');

        try {
            if (this.axiflow?.isLocalAvailable()) {
                // real inference
                const result = await this.axiflow.generate(text, {
                    systemPrompt: 'you are a helpful flight booking assistant. be concise.',
                    maxTokens: 256,
                });

                this.addMessage('assistant', result.text, result.source);
                this.updateAnalytics(this.axiflow.getAnalytics());
            } else {
                // fallback mock
                await this.mockResponse(text);
            }

            this.setStatus('ready', 'ready');
        } catch (err) {
            console.error('generate failed:', err);
            this.addMessage('assistant', `error: ${err.message}`, 'error');
            this.setStatus('error', 'error');
        }

        this.chatInput.disabled = false;
        this.sendBtn.disabled = false;
        this.chatInput.focus();
    }

    async mockResponse(prompt) {
        await new Promise(r => setTimeout(r, 800));

        const lower = prompt.toLowerCase();
        let response;

        if (lower.includes('london')) {
            response = '✈️ flight time to london is around 3-4 hours from major european cities.';
        } else if (lower.includes('europe') || lower.includes('trip')) {
            response = '🌍 for europe: recommend starting in london/paris, then rail passes. budget €100-150/day.';
        } else if (lower.includes('cheap') || lower.includes('budget')) {
            response = '💰 for cheap flights: book tue/wed, 2-3 weeks ahead, flexible dates.';
        } else {
            response = 'i can help with flight info! ask about destinations, times, or trip planning.';
        }

        this.addMessage('assistant', response, 'mock');
    }

    updateHardwarePanel(profile) {
        this.webgpuStatusEl.textContent = profile.webgpuSupported ? '✅ supported' : '❌ not available';
        this.gpuNameEl.textContent = profile.gpuName || 'unknown';
        this.vramEl.textContent = profile.vramMB ? `${profile.vramMB} MB` : 'n/a';
        this.scoreFillEl.style.width = `${profile.deviceScore || 0}%`;
    }

    updateAnalytics(stats) {
        this.savedCostEl.textContent = `$${stats.totalSavedUsd.toFixed(4)}`;
        this.localCountEl.textContent = stats.localRequests;
        this.cloudCountEl.textContent = stats.cloudRequests;
        this.avgLocalLatencyEl.textContent = `${Math.round(stats.averageLocalLatencyMs)}ms`;
        this.avgCloudLatencyEl.textContent = `${Math.round(stats.averageCloudLatencyMs)}ms`;
        this.latencySavedEl.textContent = `${Math.round(stats.totalLatencySavedMs)}ms`;
    }

    addRoutingEntry(decision) {
        const entry = document.createElement('div');
        entry.className = 'routing-entry';

        const targetClass = decision.target === 'local' ? 'local' : 'cloud';
        const now = new Date().toLocaleTimeString();

        entry.innerHTML = `
            <div class="routing-entry-header">
                <span class="routing-target ${targetClass}">→ ${decision.target.toUpperCase()}</span>
                <span>${now}</span>
            </div>
            <div class="routing-reason">${decision.reason}</div>
        `;

        // prepend
        this.routingLog.insertBefore(entry, this.routingLog.firstChild);

        // keep max 10
        while (this.routingLog.children.length > 10) {
            this.routingLog.removeChild(this.routingLog.lastChild);
        }
    }
}

// start
document.addEventListener('DOMContentLoaded', () => {
    new DemoUI();
});
