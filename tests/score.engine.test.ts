import { MergeScoreEngine } from '../src/merge/score.engine';
import { RuleViolation } from '../src/rules/types';
import { AiAnalysisResult } from '../src/ai/types';

describe('MergeScoreEngine Tests', () => {
  let engine: MergeScoreEngine;

  beforeEach(() => {
    engine = new MergeScoreEngine();
  });

  it('should pass through raw axe-core findings if no AI analysis was performed', () => {
    const violations: RuleViolation[] = [
      {
        ruleId: 'color-contrast',
        wcagLevel: 'AA',
        severity: 'serious',
        elementSelector: 'button#submit',
        currentCode: '<button id="submit" style="color: #fff; background: #fff">Submit</button>',
        description: 'Ensures contrast meets WCAG threshold.'
      }
    ];

    const aiResults = new Map();
    const result = engine.merge(violations, aiResults);

    expect(result).toHaveLength(1);
    expect(result[0].source).toBe('axe');
    expect(result[0].suggestedFix).toBeNull();
    expect(result[0].confidence).toBeNull();
  });

  it('should merge AI suggestions for target elements when confidence is high/medium', () => {
    const violations: RuleViolation[] = [
      {
        ruleId: 'image-alt',
        wcagLevel: 'A',
        severity: 'critical',
        elementSelector: 'img.logo',
        currentCode: '<img class="logo" src="/logo.png">',
        description: 'Image missing alt attribute.'
      }
    ];

    const aiAnalysis: AiAnalysisResult = {
      suggestedFix: 'alt="Company Logo"',
      confidence: 'high',
      explanation: 'Verified this is a branding logo.'
    };

    const aiResults = new Map();
    aiResults.set('image-alt::img.logo', {
      result: aiAnalysis,
      screenshotUrl: 'data:image/png;base64,mockdata'
    });

    const result = engine.merge(violations, aiResults);

    expect(result).toHaveLength(1);
    expect(result[0].source).toBe('ai');
    expect(result[0].suggestedFix).toBe('alt="Company Logo"');
    expect(result[0].confidence).toBe('high');
    expect(result[0].screenshotUrl).toBe('data:image/png;base64,mockdata');
  });

  it('should quarantine/nullify suggestedFix if AI confidence is low', () => {
    const violations: RuleViolation[] = [
      {
        ruleId: 'button-name',
        wcagLevel: 'A',
        severity: 'critical',
        elementSelector: 'button.icon-btn',
        currentCode: '<button class="icon-btn"></button>',
        description: 'Button has no discernible text.'
      }
    ];

    const aiAnalysis: AiAnalysisResult = {
      suggestedFix: 'aria-label="Submit Form"',
      confidence: 'low',
      explanation: 'Unclear context for this button.'
    };

    const aiResults = new Map();
    aiResults.set('button-name::button.icon-btn', {
      result: aiAnalysis,
      screenshotUrl: 'data:image/png;base64,mockdata'
    });

    const result = engine.merge(violations, aiResults);

    expect(result).toHaveLength(1);
    expect(result[0].source).toBe('ai');
    expect(result[0].suggestedFix).toBeNull(); // Removed because confidence is low
    expect(result[0].confidence).toBe('low');
  });
});
