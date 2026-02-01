// task analyzer - figures out how complex a prompt is
// used by router to decide local vs cloud

export interface TaskAnalysis {
    complexity: number; // 0-100
    taskType: TaskType;
    estimatedTokens: number;
    patterns: string[];
    suggestedTarget: 'local' | 'cloud';
}

export type TaskType =
    | 'simple-qa'      // basic question answering
    | 'summarization'  // summarize text
    | 'translation'    // translate between languages
    | 'coding'         // write or explain code
    | 'creative'       // creative writing, stories
    | 'analysis'       // deep analysis, reasoning
    | 'planning'       // multi-step planning
    | 'chat'           // casual conversation
    | 'unknown';

// patterns that indicate complex tasks
const COMPLEX_PATTERNS = [
    /write.*(code|function|class|program)/i,
    /create.*(plan|strategy|roadmap)/i,
    /analyze.*(deeply|thoroughly|in detail)/i,
    /step.by.step/i,
    /multi.?step/i,
    /comprehensive/i,
    /detailed.*(explanation|analysis|report)/i,
    /compare.*(multiple|several|different)/i,
    /pros?.and.cons/i,
    /advantages?.and.disadvantages/i,
];

// patterns that indicate simple tasks
const SIMPLE_PATTERNS = [
    /^(what|who|when|where|why|how) is/i,
    /^define /i,
    /^explain briefly/i,
    /^translate /i,
    /^summarize /i,
    /in (one|1|a few) (word|sentence|line)/i,
    /^yes or no/i,
    /^true or false/i,
];

export class TaskAnalyzer {
    // analyze a prompt and return complexity info
    analyze(prompt: string): TaskAnalysis {
        const estimatedTokens = this.estimateTokens(prompt);
        const patterns = this.findPatterns(prompt);
        const taskType = this.detectTaskType(prompt);
        const complexity = this.calculateComplexity(prompt, taskType, estimatedTokens, patterns);

        return {
            complexity,
            taskType,
            estimatedTokens,
            patterns,
            suggestedTarget: complexity > 60 ? 'cloud' : 'local',
        };
    }

    // rough token estimation (not accurate but good enough)
    private estimateTokens(text: string): number {
        // roughly 4 chars per token for english
        // this is a simplification, real tokenizers are more complex
        return Math.ceil(text.length / 4);
    }

    // find which patterns match
    private findPatterns(prompt: string): string[] {
        const found: string[] = [];

        for (const pattern of COMPLEX_PATTERNS) {
            if (pattern.test(prompt)) {
                found.push(`complex: ${pattern.source}`);
            }
        }

        for (const pattern of SIMPLE_PATTERNS) {
            if (pattern.test(prompt)) {
                found.push(`simple: ${pattern.source}`);
            }
        }

        return found;
    }

    // figure out what kind of task this is
    private detectTaskType(prompt: string): TaskType {
        const lower = prompt.toLowerCase();

        if (/summarize|summary|tldr|shorten/i.test(lower)) {
            return 'summarization';
        }

        if (/translate|translation|in (english|spanish|french|german|turkish)/i.test(lower)) {
            return 'translation';
        }

        if (/code|function|class|program|script|algorithm/i.test(lower)) {
            return 'coding';
        }

        if (/story|poem|creative|imagine|fiction/i.test(lower)) {
            return 'creative';
        }

        if (/analyze|analysis|examine|evaluate/i.test(lower)) {
            return 'analysis';
        }

        if (/plan|strategy|roadmap|steps|schedule/i.test(lower)) {
            return 'planning';
        }

        if (/^(hi|hello|hey|whats up|how are you)/i.test(lower)) {
            return 'chat';
        }

        if (/^(what|who|when|where|why|how|is|are|do|does|can|will)/i.test(lower)) {
            return 'simple-qa';
        }

        return 'unknown';
    }

    // calculate overall complexity score
    private calculateComplexity(
        prompt: string,
        taskType: TaskType,
        tokens: number,
        patterns: string[]
    ): number {
        let score = 0;

        // base score from task type
        const taskScores: Record<TaskType, number> = {
            'simple-qa': 20,
            'summarization': 30,
            'translation': 35,
            'chat': 25,
            'coding': 70,
            'creative': 60,
            'analysis': 65,
            'planning': 75,
            'unknown': 40,
        };
        score += taskScores[taskType];

        // adjust for prompt length
        if (tokens > 500) score += 15;
        else if (tokens > 200) score += 10;
        else if (tokens > 100) score += 5;

        // adjust for patterns found
        const complexCount = patterns.filter(p => p.startsWith('complex')).length;
        const simpleCount = patterns.filter(p => p.startsWith('simple')).length;

        score += complexCount * 10;
        score -= simpleCount * 10;

        // check for multi-turn indicators
        if (/previous|earlier|before|we discussed|as i said/i.test(prompt)) {
            score += 10; // context needed
        }

        // check for output length hints
        if (/detailed|comprehensive|thorough|extensive/i.test(prompt)) {
            score += 15;
        }
        if (/brief|short|quick|simple/i.test(prompt)) {
            score -= 10;
        }

        // clamp to 0-100
        return Math.max(0, Math.min(100, score));
    }
}
