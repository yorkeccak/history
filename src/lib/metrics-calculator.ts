export interface MessageMetrics {
  sourcesAnalyzed: number;
  wordsProcessed: number;
  timeSavedMinutes: number;
  moneySaved: number;
  processingTimeMs: number; // Total AI processing time in milliseconds
  breakdown: {
    sourceReadingMinutes: number;
    sourceFindingMinutes: number;
    writingMinutes: number;
    csvCreationMinutes: number;
    chartCreationMinutes: number;
    analysisMinutes: number;
    dataProcessingMinutes: number;
  };
}

const HOURLY_RATE = 200; // $200/hour

// Time estimation constants (in minutes)
const TIME_ESTIMATES = {
  SOURCE_FINDING_BASE: 15,
  SOURCE_FINDING_PER_SOURCE: 8,
  SOURCE_READING_BASE: 37.5, // 25% increase (was 30)
  SOURCE_READING_PER_SOURCE: 25, // 25% increase (was 20)
  WRITING_PER_WORD: 0.51, // 0.85x reduction (was 0.6)
  CSV_BASE: 67.5, // 1.5x increase (was 45)
  CSV_PER_ROW: 0.75, // 1.5x increase (was 0.5)
  CHART_PER_CHART: 120,
  ANALYSIS_PER_BLOCK: 28.8, // 1.2x increase (was 24)
  DATA_PROCESSING_PER_EXECUTION: 180,
};

export function calculateMessageMetrics(messageParts: any[]): MessageMetrics {
  let sourcesAnalyzed = 0;
  let wordsProcessed = 0;
  let breakdown = {
    sourceReadingMinutes: 0,
    sourceFindingMinutes: 0,
    writingMinutes: 0,
    csvCreationMinutes: 0,
    chartCreationMinutes: 0,
    analysisMinutes: 0,
    dataProcessingMinutes: 0,
  };

  for (const part of messageParts) {
    // Handle tool parts - the type is like 'tool-clinicalTrialsSearch', 'tool-webSearch', etc.
    if (part.type?.startsWith('tool-')) {
      // Extract tool name from type (e.g., 'tool-clinicalTrialsSearch' -> 'clinicalTrialsSearch')
      const toolName = part.type.replace('tool-', '');

      // The part structure is: { type, input, state, output, toolCallId, callProviderMetadata }
      // The actual result is in 'output'
      let result = part.output || part.result || part.args || part;

      // Parse result if it's a string
      if (typeof result === 'string') {
        try {
          result = JSON.parse(result);
        } catch (e) {
          // If not JSON, treat as plain text
        }
      }

      // Search tools: web search, clinical trials, drug info, biomedical literature
      if (
        toolName === 'webSearch' ||
        toolName === 'search' ||
        toolName === 'clinicalTrialsSearch' ||
        toolName === 'drugInformationSearch' ||
        toolName === 'biomedicalLiteratureSearch' ||
        toolName === 'researchSearch'
      ) {
        // The result is structured as: { type, query, resultCount, results: [...] }
        const resultsArray = result?.results || [];
        const sources = resultsArray.length;

        if (sources > 0) {
          sourcesAnalyzed += sources;

          // Time to find sources
          breakdown.sourceFindingMinutes +=
            TIME_ESTIMATES.SOURCE_FINDING_BASE +
            (TIME_ESTIMATES.SOURCE_FINDING_PER_SOURCE * sources);

          // Time to read sources
          breakdown.sourceReadingMinutes +=
            TIME_ESTIMATES.SOURCE_READING_BASE +
            (TIME_ESTIMATES.SOURCE_READING_PER_SOURCE * sources);

          // Count words using the 'length' field from Valyu (word count) or fallback to counting
          resultsArray.forEach((item: any) => {
            // Valyu provides 'length' field which is the word count
            if (item.length && typeof item.length === 'number') {
              wordsProcessed += item.length;
            } else if (item.content) {
              // Fallback: count words manually
              const words = item.content.split(/\s+/).filter((w: string) => w.length > 0).length;
              wordsProcessed += words;
            }
          });
        }
      }

      // Chart creation
      if (toolName === 'createChart' || toolName === 'generateChart') {
        breakdown.chartCreationMinutes += TIME_ESTIMATES.CHART_PER_CHART;
      }

      // CSV/spreadsheet creation
      if (toolName === 'createCSV' || toolName === 'generateSpreadsheet') {
        const rows = result?.rows?.length ||
                    result?.data?.length ||
                    (Array.isArray(result) ? result.length : 10);

        breakdown.csvCreationMinutes +=
          TIME_ESTIMATES.CSV_BASE +
          (TIME_ESTIMATES.CSV_PER_ROW * rows);
      }

      // Code execution / data analysis
      if (
        toolName === 'executeCode' ||
        toolName === 'codeExecution' ||
        toolName === 'analyzeData' ||
        toolName === 'runAnalysis'
      ) {
        breakdown.dataProcessingMinutes += TIME_ESTIMATES.DATA_PROCESSING_PER_EXECUTION;
      }
    } // End of tool handling

    // Text content: writing time (but DON'T count as "words processed" - that's for sources read!)
    if (part.type === 'text' && part.text) {
      const words = part.text.split(/\s+/).length;
      // DO NOT ADD TO wordsProcessed - that's only for words READ from sources!

      // Only count substantial text as "writing"
      if (words > 50) {
        breakdown.writingMinutes += TIME_ESTIMATES.WRITING_PER_WORD * words;
      }

      // Detect reasoning blocks (long analytical text)
      if (words > 150) {
        breakdown.analysisMinutes += TIME_ESTIMATES.ANALYSIS_PER_BLOCK;
      }
    }

    // Reasoning parts
    if (part.type === 'reasoning' && part.text) {
      const words = part.text.split(/\s+/).length;
      if (words > 50) {
        breakdown.analysisMinutes += TIME_ESTIMATES.ANALYSIS_PER_BLOCK;
      }
    }
  }

  // Calculate totals
  const timeSavedMinutes = Object.values(breakdown).reduce((a, b) => a + b, 0);
  const moneySaved = (timeSavedMinutes / 60) * HOURLY_RATE;

  return {
    sourcesAnalyzed,
    wordsProcessed,
    timeSavedMinutes,
    moneySaved,
    processingTimeMs: 0, // Will be added separately from message metadata
    breakdown,
  };
}

export function formatTime(minutes: number): string {
  if (minutes < 1) return '< 1m';
  // Round once so 59.6 shows as "1h" and 119.6 as "2h", never "60m" or "1h 60m".
  const totalMinutes = Math.round(minutes);
  if (totalMinutes < 60) return `${totalMinutes}m`;

  const hours = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;

  if (mins === 0) return `${hours}h`;
  return `${hours}h ${mins}m`;
}

export function formatCost(cost: number): string {
  return '$' + cost.toLocaleString('en-US', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 0
  });
}

export function formatNumber(num: number): string {
  return num.toLocaleString('en-US');
}

export function formatProcessingTime(ms: number): string {
  if (ms < 1000) {
    return `${ms}ms`;
  } else if (ms < 60000) {
    return `${(ms / 1000).toFixed(1)}s`;
  } else {
    const minutes = Math.floor(ms / 60000);
    const seconds = Math.floor((ms % 60000) / 1000);
    return `${minutes}m ${seconds}s`;
  }
}

// DeepResearch-style metrics calculation
export interface AgentMetrics {
  sourcesRead: number;
  wordsRead: number;
  hoursActuallySaved: number;
  searches: number;
  breakdown: {
    readingTimeMinutes?: number;
    researchTimeMinutes?: number;
    analysisTimeMinutes?: number;
  };
}

function estimateWordCount(text: string): number {
  if (!text) return 0;
  return text
    .trim()
    .split(/\s+/)
    .filter((word) => word.length > 0).length;
}

export function calculateAgentMetrics(messages?: any[]): AgentMetrics {
  let totalSources = 0;
  let totalWords = 0;
  let toolCalls = 0;
  const processedSourceUrls = new Set<string>();

  // Only process messages - this is the source of truth for word counts
  if (messages && messages.length > 0) {
    messages.forEach((message) => {
      if (message.role === "tool" && Array.isArray(message.content)) {
        message.content.forEach((item: any) => {
          if (item.type === "tool-result" && item.output?.value?.sources) {
            const sources = item.output.value.sources;
            toolCalls++;

            sources.forEach((source: any) => {
              const url = source.url || source.id || "";

              // Count unique sources for source count metric
              if (url && !processedSourceUrls.has(url)) {
                processedSourceUrls.add(url);
                totalSources++;
              }

              // Always use word_count from messages when available (priority over snippets)
              // Sum word_count from every source item (even if URL is duplicate)
              if (
                typeof source.word_count === "number" &&
                source.word_count > 0
              ) {
                totalWords += source.word_count;
              } else {
                // Fall back to estimating from snippet/content only if word_count not available
                if (source.snippet) {
                  totalWords += estimateWordCount(source.snippet);
                }
                if (source.content) {
                  totalWords += estimateWordCount(source.content);
                }
              }
            });
          }

          // Also check contents tool results which may have word_count
          if (
            item.type === "tool-result" &&
            item.output?.value?.results &&
            Array.isArray(item.output.value.results)
          ) {
            item.output.value.results.forEach((result: any) => {
              if (
                typeof result.word_count === "number" &&
                result.word_count > 0
              ) {
                totalWords += result.word_count;
              }
            });
          }
        });
      }
    });
  }

  // Calculate time components using industry benchmarks
  const readingTimeMinutes = totalWords / 250; // Professional reading: 250 WPM
  const researchTimeMinutes = totalSources * 2; // 2 mins per source to find/evaluate
  const analysisTimeMinutes = toolCalls * 5; // 5 mins per search/analysis task

  const totalMinutes =
    readingTimeMinutes + researchTimeMinutes + analysisTimeMinutes;

  return {
    sourcesRead: totalSources,
    wordsRead: totalWords,
    hoursActuallySaved: totalMinutes / 60,
    searches: toolCalls,
    breakdown: {
      readingTimeMinutes:
        readingTimeMinutes > 0 ? Math.ceil(readingTimeMinutes) : undefined,
      researchTimeMinutes:
        researchTimeMinutes > 0 ? Math.ceil(researchTimeMinutes) : undefined,
      analysisTimeMinutes:
        analysisTimeMinutes > 0 ? Math.ceil(analysisTimeMinutes) : undefined,
    },
  };
}
