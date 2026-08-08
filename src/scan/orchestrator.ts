import { IBrowserService } from './browser.service';
import { IRulesEngine } from '../rules/types';
import { IAiAnalyzer } from '../ai/types';
import { MergeScoreEngine } from '../merge/score.engine';
import prisma from '../db/prisma';
import pLimit from 'p-limit';

export class ScanOrchestrator {
  constructor(
    private browserService: IBrowserService,
    private rulesEngine: IRulesEngine,
    private aiAnalyzer: IAiAnalyzer,
    private mergeEngine: MergeScoreEngine
  ) { }

  /**
   * Orchestrates the entire auditing process:
   * 1. Navigates to target URL using Playwright.
   * 2. Runs the Axe deterministic checker.
   * 3. Selects visual/interactive violations.
   * 4. Screenshots and sends elements to AI analysis (throttled concurrency).
   * 5. Merges, scores, and stores results in the database.
   */
  async runScan(targetUrl: string, userId?: string, existingScanId?: string): Promise<string> {
    // Create or update scan record in database
    let scan;
    if (existingScanId) {
      scan = await prisma.scan.update({
        where: { id: existingScanId },
        data: { status: 'RUNNING' }
      });
    } else {
      scan = await prisma.scan.create({
        data: {
          targetUrl,
          userId,
          status: 'RUNNING'
        }
      });
    }

    let page: any = null;
    const startTime = Date.now();
    try {
      console.log(`[ScanOrchestrator] Starting scan ${scan.id} for target URL: "${targetUrl}"`);

      // Launch and load page
      page = await this.browserService.newPage(targetUrl);

      // Run Axe core checks
      console.log(`[ScanOrchestrator] [Axe Core] Launching deterministic rules checks...`);
      const violations = await this.rulesEngine.run(page);
      console.log(`[ScanOrchestrator] [Axe Core] Checked completed. Found ${violations.length} total violations.`);

      // Rules targeted for context-aware AI fixes (Expanded to all common WCAG infractions)
      const aiRules = [
        'image-alt', 'button-name', 'link-name', 'area-alt',
        'color-contrast', 'label', 'html-has-lang', 'meta-viewport', 'document-title'
      ];
      const aiViolations = violations.filter(v => aiRules.includes(v.ruleId));
      console.log(`[ScanOrchestrator] [AI Analysis] Filtered ${aiViolations.length} violations eligible for AI fix suggestions.`);

      const aiResults = new Map<string, { result: any; screenshotUrl: string | null }>();

      // Limit concurrency to avoid API exhaustion (max 3 concurrent calls)
      const limit = pLimit(3);

      const aiPromises = aiViolations.map(violation =>
        limit(async () => {
          try {
            console.log(`[ScanOrchestrator] [AI Request] Capturing visual context for component: "${violation.elementSelector.slice(0, 100)}..."`);
            // Capture image of the problematic element (may be null if element is hidden/offscreen)
            const screenshotBuffer = await this.browserService.takeElementScreenshot(
              page,
              violation.elementSelector
            );

            const base64Screenshot = screenshotBuffer
              ? `data:image/png;base64,${screenshotBuffer.toString('base64')}`
              : null;

            // Retrieve surrounding DOM markup context for extra LLM accuracy
            const surroundingContext = await page.evaluate((sel: string) => {
              const el = document.querySelector(sel);
              if (!el) return '';
              // Take outerHTML of the parent or current element (clipped to 1200 characters)
              const target = el.parentElement || el;
              return target.outerHTML.slice(0, 1200);
            }, violation.elementSelector).catch(() => '');

            console.log(`[ScanOrchestrator] [AI Request] Requesting AI fix for ruleId="${violation.ruleId}" (visual screenshot available: ${!!screenshotBuffer})`);
            // Run AI analysis
            const aiResult = await this.aiAnalyzer.analyzeImageAndContext(
              screenshotBuffer,
              violation.currentCode,
              surroundingContext,
              violation.ruleId
            );

            console.log(`[ScanOrchestrator] [AI Response] Received suggestion for rule "${violation.ruleId}". Confidence: ${aiResult.confidence}. Fix: "${aiResult.suggestedFix}"`);

            const key = `${violation.ruleId}::${violation.elementSelector}`;
            aiResults.set(key, {
              result: aiResult,
              screenshotUrl: base64Screenshot
            });
          } catch (err) {
            console.error(`[ScanOrchestrator] [AI Error] Analysis failed for selector: "${violation.elementSelector}"`, err);
          }
        })
      );

      // Wait for all AI operations to complete
      await Promise.all(aiPromises);

      // Merge and score findings
      console.log(`[ScanOrchestrator] Merging Axe and AI analysis findings...`);
      const mergedFindings = this.mergeEngine.merge(violations, aiResults);

      // Save findings to database
      if (mergedFindings.length > 0) {
        console.log(`[ScanOrchestrator] Saving ${mergedFindings.length} findings to the database...`);
        await prisma.finding.createMany({
          data: mergedFindings.map(f => ({
            scanId: scan.id,
            source: f.source,
            ruleId: f.ruleId,
            wcagLevel: f.wcagLevel,
            severity: f.severity,
            elementSelector: f.elementSelector,
            screenshotUrl: f.screenshotUrl,
            currentCode: f.currentCode,
            suggestedFix: f.suggestedFix,
            confidence: f.confidence,
            explanation: f.explanation,
            reviewStatus: 'pending'
          }))
        });
      }

      // Complete scan
      await prisma.scan.update({
        where: { id: scan.id },
        data: {
          status: 'COMPLETED',
          completedAt: new Date()
        }
      });

      const duration = Date.now() - startTime;
      console.log(`[ScanOrchestrator] Scan ${scan.id} completed successfully in ${duration}ms.`);

    } catch (error) {
      console.error(`[ScanOrchestrator] Scan execution failed for URL: ${targetUrl}`, error);
      await prisma.scan.update({
        where: { id: scan.id },
        data: {
          status: 'FAILED',
          completedAt: new Date()
        }
      });
      throw error;
    } finally {
      if (page) {
        try {
          await page.close();
        } catch (_) { }
      }
      try {
        await this.browserService.close();
      } catch (_) { }
    }

    return scan.id;
  }
}
