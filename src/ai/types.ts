export interface AiAnalysisResult {
  suggestedFix: string | null;
  confidence: 'low' | 'medium' | 'high';
  explanation: string;
}

export interface IAiAnalyzer {
  analyzeImageAndContext(
    imageBuffer: Buffer | string | null, // Accept buffer, base64 data, or null if offscreen
    elementHtml: string,
    surroundingContext: string,
    ruleId: string
  ): Promise<AiAnalysisResult>;
}
