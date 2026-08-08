import { RuleViolation } from '../rules/types';
import { AiAnalysisResult } from '../ai/types';

export interface MergedFinding {
  source: 'axe' | 'ai';
  ruleId: string;
  wcagLevel: 'A' | 'AA' | 'AAA';
  severity: 'critical' | 'serious' | 'moderate' | 'minor';
  elementSelector: string;
  screenshotUrl: string | null;
  currentCode: string;
  suggestedFix: string | null;
  confidence: 'low' | 'medium' | 'high' | null;
  explanation: string | null;
}

export class MergeScoreEngine {
  /**
   * Merges the raw Axe rule violations with AI vision findings.
   * Maps AI recommendations to corresponding violations, filtering out low-confidence suggestions.
   */
  merge(
    violations: RuleViolation[],
    aiResults: Map<string, { result: AiAnalysisResult; screenshotUrl: string | null }>
  ): MergedFinding[] {
    const merged: MergedFinding[] = [];

    for (const violation of violations) {
      const key = `${violation.ruleId}::${violation.elementSelector}`;
      const aiInfo = aiResults.get(key);

      if (aiInfo) {
        const { result, screenshotUrl } = aiInfo;
        
        // Quarantining low confidence suggestions:
        // Surfacing them in findings, but setting the copy-pasteable suggestedFix to null
        const suggestedFix = result.confidence === 'low' ? null : result.suggestedFix;

        merged.push({
          source: 'ai',
          ruleId: violation.ruleId,
          wcagLevel: violation.wcagLevel,
          severity: violation.severity,
          elementSelector: violation.elementSelector,
          screenshotUrl,
          currentCode: violation.currentCode,
          suggestedFix,
          confidence: result.confidence,
          explanation: result.explanation
        });
      } else {
        // Plain axe violation with no AI overlay
        merged.push({
          source: 'axe',
          ruleId: violation.ruleId,
          wcagLevel: violation.wcagLevel,
          severity: violation.severity,
          elementSelector: violation.elementSelector,
          screenshotUrl: null,
          currentCode: violation.currentCode,
          suggestedFix: null,
          confidence: null,
          explanation: null
        });
      }
    }

    return merged;
  }
}
