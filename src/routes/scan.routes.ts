import { Router, Request, Response } from 'express';
import { PlaywrightBrowserService } from '../scan/browser.service';
import { AxeRulesEngine } from '../rules/axe.engine';
import { ClaudeAiAnalyzer } from '../ai/claude.client';
import { MergeScoreEngine } from '../merge/score.engine';
import { ScanOrchestrator } from '../scan/orchestrator';
import { ReportGenerator } from '../report/report.generator';
import prisma from '../db/prisma';

const router = Router();

// Setup orchestrator dependencies (injecting abstractions)
const browserService = new PlaywrightBrowserService();
const rulesEngine = new AxeRulesEngine();
const aiAnalyzer = new ClaudeAiAnalyzer();
const mergeEngine = new MergeScoreEngine();
const orchestrator = new ScanOrchestrator(
  browserService,
  rulesEngine,
  aiAnalyzer,
  mergeEngine
);
const reportGenerator = new ReportGenerator();

/**
 * GET /api/scans - Get list of all scans
 */
router.get('/scans', async (req: Request, res: Response) => {
  try {
    const scans = await prisma.scan.findMany({
      orderBy: { createdAt: 'desc' },
      include: {
        _count: {
          select: { findings: true }
        }
      }
    });
    res.json(scans);
  } catch (error) {
    res.status(500).json({ error: 'Failed to retrieve scans' });
  }
});

/**
 * POST /api/scans - Trigger a new accessibility scan (non-blocking)
 */
router.post('/scans', async (req: Request, res: Response) => {
  const { url } = req.body;
  if (!url) {
    return res.status(400).json({ error: 'Target URL is required' });
  }

  try {
    // Create the scan record with QUEUED status
    const scan = await prisma.scan.create({
      data: {
        targetUrl: url,
        status: 'QUEUED'
      }
    });

    // Run the scan orchestrator in the background
    orchestrator.runScan(url, undefined, scan.id).catch((error) => {
      console.error(`Background scan ${scan.id} failed:`, error);
    });

    // Immediately return the queued scan details
    res.status(202).json(scan);
  } catch (error) {
    console.error('Failed to trigger scan:', error);
    res.status(500).json({ error: 'Failed to queue accessibility scan' });
  }
});

/**
 * GET /api/scans/:id - Retrieve status and summary of a scan
 */
router.get('/scans/:id', async (req: Request, res: Response) => {
  const { id } = req.params;
  try {
    const scan = await prisma.scan.findUnique({
      where: { id },
      include: {
        findings: {
          select: {
            id: true,
            severity: true,
            source: true,
            reviewStatus: true
          }
        }
      }
    });

    if (!scan) {
      return res.status(404).json({ error: 'Scan not found' });
    }

    // Count severities
    const summary = {
      critical: scan.findings.filter(f => f.severity === 'critical').length,
      serious: scan.findings.filter(f => f.severity === 'serious').length,
      moderate: scan.findings.filter(f => f.severity === 'moderate').length,
      minor: scan.findings.filter(f => f.severity === 'minor').length,
      total: scan.findings.length,
      approved: scan.findings.filter(f => f.reviewStatus === 'approved').length,
      pending: scan.findings.filter(f => f.reviewStatus === 'pending').length
    };

    res.json({ ...scan, summary });
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch scan details' });
  }
});

/**
 * GET /api/scans/:id/findings - Retrieve findings for a scan
 */
router.get('/scans/:id/findings', async (req: Request, res: Response) => {
  const { id } = req.params;
  try {
    const findings = await prisma.finding.findMany({
      where: { scanId: id },
      orderBy: [
        { severity: 'asc' }, // Let client order, or provide reasonable default
        { ruleId: 'asc' }
      ]
    });
    res.json(findings);
  } catch (error) {
    res.status(500).json({ error: 'Failed to retrieve scan findings' });
  }
});

/**
 * GET /api/scans/:id/report - Download report as JSON or HTML
 */
router.get('/scans/:id/report', async (req: Request, res: Response) => {
  const { id } = req.params;
  const format = (req.query.format as string || 'html').toLowerCase();

  try {
    const scan = await prisma.scan.findUnique({
      where: { id },
      include: { findings: true }
    });

    if (!scan) {
      return res.status(404).json({ error: 'Scan not found' });
    }

    if (format === 'json') {
      res.setHeader('Content-Type', 'application/json');
      res.setHeader('Content-Disposition', `attachment; filename="a11yguard-report-${id}.json"`);
      return res.send(reportGenerator.generateJson(scan.findings));
    } else {
      res.setHeader('Content-Type', 'text/html');
      return res.send(reportGenerator.generateHtml(scan.findings, scan.targetUrl));
    }
  } catch (error) {
    res.status(500).json({ error: 'Failed to generate report' });
  }
});

/**
 * POST /api/ci/check - CI scanning mode that compares results against baseline
 */
router.post('/ci/check', async (req: Request, res: Response) => {
  const { url, repoId } = req.body;
  if (!url || !repoId) {
    return res.status(400).json({ error: 'Both url and repoId are required' });
  }

  try {
    // Run the scan synchronously for CI pipeline checking
    const scanId = await orchestrator.runScan(url);
    const findings = await prisma.finding.findMany({
      where: { scanId }
    });

    // High severity findings: critical and serious
    const highSeverityFindings = findings.filter(
      f => f.severity === 'critical' || f.severity === 'serious'
    );

    // Retrieve baseline for repository
    const baseline = await prisma.scanBaseline.findUnique({
      where: { repoId }
    });

    if (!baseline) {
      // Create baseline if it doesn't exist yet
      await prisma.scanBaseline.create({
        data: {
          repoId,
          findingsSnapshot: JSON.stringify(findings.map(f => ({
            ruleId: f.ruleId,
            elementSelector: f.elementSelector,
            severity: f.severity
          })))
        }
      });

      return res.json({
        passed: true,
        message: 'No baseline scan found. Established this scan as the initial baseline.',
        scanId,
        findingsCount: findings.length
      });
    }

    // Compare findings with baseline
    const baselineFindings = JSON.parse(baseline.findingsSnapshot) as Array<{
      ruleId: string;
      elementSelector: string;
      severity: string;
    }>;

    // Check for NEW high severity violations (not in baseline)
    const newHighSeverityViolations = highSeverityFindings.filter(h => {
      const existsInBaseline = baselineFindings.some(
        b => b.ruleId === h.ruleId && b.elementSelector === h.elementSelector
      );
      return !existsInBaseline;
    });

    const passed = newHighSeverityViolations.length === 0;

    res.json({
      passed,
      scanId,
      newViolationsCount: newHighSeverityViolations.length,
      newViolations: newHighSeverityViolations,
      message: passed
        ? 'CI Check passed. No new critical/serious accessibility regressions detected.'
        : `CI Check failed. Detected ${newHighSeverityViolations.length} new critical or serious violations.`
    });

  } catch (error) {
    console.error('CI Check execution failed:', error);
    res.status(500).json({ error: 'CI Check execution failed' });
  }
});

export default router;
