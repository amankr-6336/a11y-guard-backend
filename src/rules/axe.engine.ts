import { Page } from 'playwright';
import { AxeBuilder } from '@axe-core/playwright';
import { IRulesEngine, RuleViolation } from './types';

export class AxeRulesEngine implements IRulesEngine {
  async run(page: Page): Promise<RuleViolation[]> {
    const builder = new AxeBuilder({ page });
    const results = await builder.analyze();
    
    const violations: RuleViolation[] = [];
    for (const result of results.violations) {
      // Determine WCAG level based on tags
      let wcagLevel: 'A' | 'AA' | 'AAA' = 'AA';
      if (
        result.tags.includes('wcag2a') || 
        result.tags.includes('wcag21a') || 
        result.tags.includes('wcag22a')
      ) {
        wcagLevel = 'A';
      } else if (
        result.tags.includes('wcag2aa') || 
        result.tags.includes('wcag21aa') || 
        result.tags.includes('wcag22aa')
      ) {
        wcagLevel = 'AA';
      } else if (
        result.tags.includes('wcag2aaa') || 
        result.tags.includes('wcag21aaa') || 
        result.tags.includes('wcag22aaa')
      ) {
        wcagLevel = 'AAA';
      }
      
      // Determine severity
      let severity: 'critical' | 'serious' | 'moderate' | 'minor' = 'moderate';
      if (result.impact === 'critical') severity = 'critical';
      else if (result.impact === 'serious') severity = 'serious';
      else if (result.impact === 'moderate') severity = 'moderate';
      else if (result.impact === 'minor') severity = 'minor';

      for (const node of result.nodes) {
        violations.push({
          ruleId: result.id,
          wcagLevel,
          severity,
          elementSelector: node.target.join(', '),
          currentCode: node.html,
          helpUrl: result.helpUrl,
          description: result.help,
        });
      }
    }
    
    return violations;
  }
}
