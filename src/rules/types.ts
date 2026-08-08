import { Page } from 'playwright';

export interface RuleViolation {
  ruleId: string;
  wcagLevel: 'A' | 'AA' | 'AAA';
  severity: 'critical' | 'serious' | 'moderate' | 'minor';
  elementSelector: string;
  currentCode: string;
  helpUrl?: string;
  description: string;
}

export interface IRulesEngine {
  run(page: Page): Promise<RuleViolation[]>;
}
