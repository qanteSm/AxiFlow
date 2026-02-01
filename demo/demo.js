// axiflow demo script
// shows the hybrid routing in action with flight booking scenario

// for now we simulate axiflow since we're in demo mode without build
// in production you'd import from the built package

class DemoAxiFlow {
    constructor() {
        this.analytics = {
            localRequests: 0,
            cloudRequests: 0,
            totalSavedUsd: 0,
            totalLatencySavedMs: 0,
            averageLocalLatencyMs: 0,
            averageCloudLatencyMs: 0,
        };
        this.localLatencies = [];
        this.cloudLatencies = [];
    }

    async getHardwareProfile() {
        // simulate hardware detection
        const hasWebGPU = 'gpu' in navigator;

        return {
            webgpuSupported: hasWebGPU,
            gpuTier: hasWebGPU ? 'high' : 'low',
            gpuName: hasWebGPU ? 'WebGPU Compatible Device' : 'No WebGPU',
            vramMB: 8192,
            cpuCores: navigator.hardwareConcurrency || 4,
            deviceScore: hasWebGPU ? 75 : 30,
            canRunLocal: hasWebGPU,
        };
    }

    analyzeComplexity(prompt) {
        // simple complexity analysis
        const lower = prompt.toLowerCase();
        let score = 30; // base

        // complex indicators
        if (/plan|schedule|itinerary|detailed|comprehensive/.test(lower)) score += 30;
        if (/compare|pros.and.cons|options|alternatives/.test(lower)) score += 25;
        if (/week|month|trip|vacation|journey/.test(lower)) score += 20;
        if (/budget|cost.breakdown|expenses/.test(lower)) score += 15;
        if (prompt.length > 100) score += 10;

        // simple indicators  
        if (/^(what|how long|which|when) /.test(lower)) score -= 15;
        if (/flight.time|duration|distance/.test(lower)) score -= 10;
        if (prompt.length < 50) score -= 10;

        return Math.max(0, Math.min(100, score));
    }

    async generate(prompt) {
        const startTime = performance.now();
        const complexity = this.analyzeComplexity(prompt);
        const isLocal = complexity < 50;

        const routing = {
            target: isLocal ? 'local' : 'cloud',
            reason: isLocal
                ? `complexity ${complexity} - simple enough for local`
                : `complexity ${complexity} - needs cloud power`,
            complexityScore: complexity,
            estimatedCostUsd: isLocal ? 0 : 0.002 + (prompt.length / 1000) * 0.001,
            estimatedLatencyMs: isLocal ? 200 : 1500,
        };

        // simulate inference time
        const delay = isLocal ? 150 + Math.random() * 200 : 800 + Math.random() * 1000;
        await new Promise(r => setTimeout(r, delay));

        const text = this.generateResponse(prompt, isLocal);
        const latencyMs = performance.now() - startTime;

        // update analytics
        if (isLocal) {
            this.analytics.localRequests++;
            this.localLatencies.push(latencyMs);
            this.analytics.averageLocalLatencyMs =
                this.localLatencies.reduce((a, b) => a + b, 0) / this.localLatencies.length;
            this.analytics.totalSavedUsd += routing.estimatedCostUsd || 0.002;
            this.analytics.totalLatencySavedMs += Math.max(0, 1200 - latencyMs);
        } else {
            this.analytics.cloudRequests++;
            this.cloudLatencies.push(latencyMs);
            this.analytics.averageCloudLatencyMs =
                this.cloudLatencies.reduce((a, b) => a + b, 0) / this.cloudLatencies.length;
        }

        return {
            text,
            source: isLocal ? 'local' : 'cloud',
            latencyMs: Math.round(latencyMs),
            routing,
        };
    }

    generateResponse(prompt, isLocal) {
        const lower = prompt.toLowerCase();

        // flight time questions
        if (/flight.time|how.long.*fly|duration/.test(lower)) {
            if (/london/.test(lower)) return "direct flights from istanbul to london take about 4 hours. turkish airlines and british airways have the most options.";
            if (/tokyo/.test(lower)) return "istanbul to tokyo is around 11-12 hours direct. there are also connecting flights through dubai or doha if you want more options.";
            if (/paris/.test(lower)) return "paris is just 3.5 hours from istanbul. lots of daily flights available.";
            if (/new.york|nyc/.test(lower)) return "nyc is about 10-11 hours nonstop from istanbul. turkish airlines has direct flights.";
            return "flight times vary - can you tell me which cities you're flying between?";
        }

        // airline questions
        if (/airline|carrier|which.*fly/.test(lower)) {
            if (/tokyo|japan/.test(lower)) return "to tokyo you can fly with turkish airlines (direct), ana, jal, or connect through middle east with emirates/qatar.";
            if (/europe/.test(lower)) return "for europe - turkish airlines, lufthansa, air france, klm all have great connections. pegasus for budget options.";
            return "depends on your destination - most major routes have 3-5 airline options.";
        }

        // complex trip planning
        if (/plan.*trip|itinerary|vacation|journey/.test(lower)) {
            return `here's a comprehensive trip plan based on your request:

**week 1: western europe**
- days 1-3: paris, france
  - flights: direct from your city (~$400-600 roundtrip region)
  - stay: le marais or saint-germain area ($150-200/night)
  - must do: eiffel tower, louvre, seine river cruise
  
- days 4-5: amsterdam, netherlands  
  - train from paris (3.5hrs, ~$80)
  - canal district hotels ($120-180/night)
  - anne frank house, van gogh museum, bike tours

- days 6-7: brussels + bruges day trip
  - quick train from amsterdam
  - chocolate tour, grand place, bruges day trip

**week 2: central/southern europe**
- days 8-10: munich + neuschwanstein
  - flight from brussels (~$100)
  - castle day trip is a must
  
- days 11-14: italian highlights
  - train to venice (overnight sleeper available)
  - venice 2 days, florence 2 days
  - fly home from florence

**estimated budget for 4 people:**
- flights: $2,400-3,200
- hotels: $2,800-4,000
- food/activities: $2,000-3,000
- trains: $400-600
- **total: $7,600-10,800**

want me to break down any specific part?`;
        }

        // comparison questions
        if (/compare|vs|difference|pros.and.cons/.test(lower)) {
            return `here's a detailed comparison:

**business class options nyc → dubai:**

| Airline | Price | Seat Type | Lounge | Meal |
|---------|-------|-----------|--------|------|
| Emirates | $6,500 | lie-flat suite | excellent | gourmet |
| Etihad | $5,800 | apartment seat | great | very good |
| Qatar | $5,200 | Qsuite (best) | excellent | excellent |

**pros/cons:**

**emirates:**
✅ iconic a380 experience, shower spa, bar
✅ best entertainment system
❌ most expensive option
❌ older hard product on some routes

**qatar qsuite:**
✅ best business class seat in the sky
✅ privacy doors, can create double bed
✅ excellent value
❌ doha connection adds time

**etihad:**
✅ most affordable premium option  
✅ great lounge in abu dhabi
❌ smaller network
❌ not as consistent

**recommendation:** qatar qsuite if value matters, emirates if you want the full experience.`;
        }

        // default responses
        if (isLocal) {
            return "i can help with that! let me know more details about what you're looking for.";
        }

        return "that's a great question - let me give you a detailed answer. what specific aspects would you like me to focus on?";
    }

    getAnalytics() {
        return { ...this.analytics };
    }
}

// UI controller
class DemoUI {
    constructor() {
        this.axiflow = new DemoAxiFlow();
        this.elements = {
            chatMessages: document.getElementById('chatMessages'),
            chatInput: document.getElementById('chatInput'),
            sendBtn: document.getElementById('sendBtn'),
            statusDot: document.getElementById('statusDot'),
            statusText: document.getElementById('statusText'),
            savedCost: document.getElementById('savedCost'),
            localCount: document.getElementById('localCount'),
            cloudCount: document.getElementById('cloudCount'),
            avgLocalLatency: document.getElementById('avgLocalLatency'),
            avgCloudLatency: document.getElementById('avgCloudLatency'),
            latencySaved: document.getElementById('latencySaved'),
            webgpuStatus: document.getElementById('webgpuStatus'),
            gpuName: document.getElementById('gpuName'),
            vramSize: document.getElementById('vramSize'),
            scoreFill: document.getElementById('scoreFill'),
            routingLog: document.getElementById('routingLog'),
        };

        this.init();
    }

    async init() {
        // setup event listeners
        this.elements.sendBtn.addEventListener('click', () => this.sendMessage());
        this.elements.chatInput.addEventListener('keypress', (e) => {
            if (e.key === 'Enter') this.sendMessage();
        });

        // quick action buttons
        document.querySelectorAll('.quick-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                this.elements.chatInput.value = btn.dataset.prompt;
                this.sendMessage();
            });
        });

        // check hardware
        await this.checkHardware();

        // update status
        this.elements.statusText.textContent = 'ready';
        this.elements.statusDot.style.background = '#4ade80';
    }

    async checkHardware() {
        const hw = await this.axiflow.getHardwareProfile();

        this.elements.webgpuStatus.textContent = hw.webgpuSupported ? '✓ supported' : '✗ not available';
        this.elements.webgpuStatus.style.color = hw.webgpuSupported ? '#4ade80' : '#f87171';
        this.elements.gpuName.textContent = hw.gpuName;
        this.elements.vramSize.textContent = `~${Math.round(hw.vramMB / 1024)}GB`;
        this.elements.scoreFill.style.width = `${hw.deviceScore}%`;
    }

    async sendMessage() {
        const text = this.elements.chatInput.value.trim();
        if (!text) return;

        // clear input
        this.elements.chatInput.value = '';

        // add user message
        this.addMessage(text, 'user');

        // disable input while processing
        this.elements.sendBtn.disabled = true;
        this.elements.statusText.textContent = 'thinking...';

        try {
            const result = await this.axiflow.generate(text);

            // add assistant message
            this.addMessage(result.text, 'assistant', result);

            // add routing log entry
            this.addRoutingEntry(result.routing);

            // update analytics
            this.updateAnalytics();
        } catch (err) {
            console.error(err);
            this.addMessage('oops something went wrong. try again?', 'assistant');
        }

        this.elements.sendBtn.disabled = false;
        this.elements.statusText.textContent = 'ready';
    }

    addMessage(text, role, result = null) {
        const div = document.createElement('div');
        div.className = `message message-${role}`;

        let meta = '';
        if (result) {
            const sourceClass = result.source === 'local' ? 'source-local' : 'source-cloud';
            meta = `
        <div class="message-meta">
          <span class="source-badge ${sourceClass}">${result.source}</span>
          <span>${result.latencyMs}ms</span>
          ${result.source === 'local' ? '<span>• free & private ✨</span>' : `<span>• ~$${result.routing.estimatedCostUsd.toFixed(4)}</span>`}
        </div>
      `;
        }

        div.innerHTML = `
      <div class="message-content">
        ${this.formatText(text)}
        ${meta}
      </div>
    `;

        this.elements.chatMessages.appendChild(div);
        this.elements.chatMessages.scrollTop = this.elements.chatMessages.scrollHeight;
    }

    formatText(text) {
        // simple markdown-ish formatting
        return text
            .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')
            .replace(/\n/g, '<br>');
    }

    addRoutingEntry(routing) {
        const div = document.createElement('div');
        div.className = 'routing-entry';

        const targetClass = routing.target === 'local' ? 'local' : 'cloud';

        div.innerHTML = `
      <div class="routing-entry-header">
        <span class="routing-target ${targetClass}">→ ${routing.target.toUpperCase()}</span>
        <span>now</span>
      </div>
      <div class="routing-reason">${routing.reason}</div>
    `;

        // insert at top
        this.elements.routingLog.insertBefore(div, this.elements.routingLog.firstChild);

        // keep only last 10
        while (this.elements.routingLog.children.length > 10) {
            this.elements.routingLog.removeChild(this.elements.routingLog.lastChild);
        }
    }

    updateAnalytics() {
        const a = this.axiflow.getAnalytics();

        this.elements.savedCost.textContent = `$${a.totalSavedUsd.toFixed(2)}`;
        this.elements.localCount.textContent = a.localRequests;
        this.elements.cloudCount.textContent = a.cloudRequests;
        this.elements.avgLocalLatency.textContent = `${Math.round(a.averageLocalLatencyMs)}ms`;
        this.elements.avgCloudLatency.textContent = `${Math.round(a.averageCloudLatencyMs)}ms`;
        this.elements.latencySaved.textContent = `${Math.round(a.totalLatencySavedMs)}ms`;
    }
}

// start demo
new DemoUI();
