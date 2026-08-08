import { Finding } from '@prisma/client';

export interface IReportGenerator {
  generateJson(findings: Finding[]): string;
  generateHtml(findings: Finding[], targetUrl: string): string;
}

export class ReportGenerator implements IReportGenerator {
  /**
   * Generates a standard machine-readable JSON report.
   */
  generateJson(findings: Finding[]): string {
    return JSON.stringify({
      generatedAt: new Date().toISOString(),
      findingsCount: findings.length,
      findings: findings.map(f => ({
        id: f.id,
        source: f.source,
        ruleId: f.ruleId,
        wcagLevel: f.wcagLevel,
        severity: f.severity,
        elementSelector: f.elementSelector,
        currentCode: f.currentCode,
        suggestedFix: f.suggestedFix,
        confidence: f.confidence,
        explanation: f.explanation,
        reviewStatus: f.reviewStatus
      }))
    }, null, 2);
  }

  /**
   * Generates an interactive, side-by-side visual HTML report.
   */
  generateHtml(findings: Finding[], targetUrl: string): string {
    const findingsRows = findings.map(f => {
      const fixDisplay = f.suggestedFix 
        ? `<pre class="bg-gray-950 text-emerald-400 p-3 rounded-md text-xs font-mono border border-emerald-950 overflow-x-auto whitespace-pre-wrap">${this.escapeHtml(f.suggestedFix)}</pre>`
        : `<div class="bg-gray-950 text-gray-500 p-3 rounded-md text-xs italic border border-gray-800">No recommended auto-fix available (Low AI confidence)</div>`;
      
      const badgeColor = f.severity === 'critical' ? 'bg-rose-950/50 text-rose-300 border border-rose-900/50'
        : f.severity === 'serious' ? 'bg-amber-950/50 text-amber-300 border border-amber-900/50'
        : f.severity === 'moderate' ? 'bg-yellow-950/40 text-yellow-200 border border-yellow-800/40'
        : 'bg-emerald-950/40 text-emerald-300 border border-emerald-900/40';

      const sourceBadge = f.source === 'ai'
        ? '<span class="px-2 py-0.5 text-[10px] font-semibold tracking-wider rounded bg-indigo-950 text-indigo-300 border border-indigo-900/50">AI ENRICHED</span>'
        : '<span class="px-2 py-0.5 text-[10px] font-semibold tracking-wider rounded bg-slate-800 text-slate-400 border border-slate-700">AXE CORE</span>';

      return `
        <tr class="border-b border-slate-800 hover:bg-slate-900/40 transition-colors">
          <td class="px-6 py-5 whitespace-nowrap text-sm text-slate-200 font-mono font-bold">${f.ruleId}</td>
          <td class="px-6 py-5 whitespace-nowrap text-sm">
            <div class="flex flex-col gap-1.5 items-start">
              <span class="px-2.5 py-0.5 inline-flex text-xs leading-5 font-semibold rounded-full bg-slate-800 text-slate-300 border border-slate-700">${f.wcagLevel}</span>
              ${sourceBadge}
            </div>
          </td>
          <td class="px-6 py-5 whitespace-nowrap text-sm">
            <span class="px-2.5 py-0.5 inline-flex text-xs leading-5 font-semibold rounded-full ${badgeColor}">${f.severity}</span>
          </td>
          <td class="px-6 py-5 text-sm text-slate-400">
            <div class="max-w-[240px] truncate font-mono text-xs bg-slate-950/60 p-2 rounded border border-slate-800/50" title="${this.escapeHtml(f.elementSelector)}">${this.escapeHtml(f.elementSelector)}</div>
          </td>
          <td class="px-6 py-5 text-sm">
            <div class="grid grid-cols-1 xl:grid-cols-2 gap-4">
              <div>
                <span class="text-xs text-slate-400 font-medium block mb-1">Before:</span>
                <pre class="bg-gray-950 text-rose-400 p-3 rounded-md text-xs font-mono border border-rose-950 overflow-x-auto whitespace-pre-wrap">${this.escapeHtml(f.currentCode)}</pre>
              </div>
              <div>
                <span class="text-xs text-slate-400 font-medium block mb-1">Proposed Fix:</span>
                ${fixDisplay}
              </div>
            </div>
            ${f.explanation ? `<p class="text-xs text-slate-400 mt-3 bg-slate-950/40 p-3 rounded border border-slate-800/50"><strong class="text-slate-300 font-semibold">Accessibility Guidance:</strong> ${this.escapeHtml(f.explanation)}</p>` : ''}
          </td>
        </tr>
      `;
    }).join('');

    return `
      <!DOCTYPE html>
      <html lang="en" class="h-full">
      <head>
        <meta charset="UTF-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
        <title>A11yGuard AI Audit Report - ${this.escapeHtml(targetUrl)}</title>
        <script src="https://cdn.tailwindcss.com"></script>
        <style>
          @import url('https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700;800&family=JetBrains+Mono:wght@400;500;600&display=swap');
          body {
            font-family: 'Plus Jakarta Sans', sans-serif;
          }
          pre, code {
            font-family: 'JetBrains Mono', monospace;
          }
        </style>
      </head>
      <body class="bg-slate-950 text-slate-100 min-h-screen flex flex-col">
        <div class="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-8">
          <header class="mb-10 border-b border-slate-800 pb-6 flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
            <div>
              <div class="flex items-center gap-3">
                <div class="h-10 w-10 rounded-xl bg-gradient-to-tr from-indigo-500 to-purple-600 flex items-center justify-center font-bold text-white shadow-lg shadow-indigo-500/20">🛡️</div>
                <h1 class="text-3xl font-extrabold tracking-tight bg-gradient-to-r from-indigo-400 via-purple-400 to-pink-400 bg-clip-text text-transparent">A11yGuard AI Audit</h1>
              </div>
              <p class="text-slate-400 mt-2 text-sm">Target URL: <a href="${targetUrl}" target="_blank" class="text-indigo-400 hover:underline inline-flex items-center gap-1">${this.escapeHtml(targetUrl)} <span class="text-xs">↗</span></a></p>
            </div>
            <div class="flex items-center gap-6 bg-slate-900/60 border border-slate-800 p-4 rounded-2xl backdrop-blur-md">
              <div class="text-right">
                <span class="text-xs text-slate-400 block font-medium uppercase tracking-wider">Audit Result</span>
                <span class="text-2xl font-bold text-indigo-400">${findings.length} Violations</span>
              </div>
            </div>
          </header>
          
          <main>
            <div class="overflow-x-auto bg-slate-900/40 rounded-2xl border border-slate-800 shadow-xl overflow-hidden">
              <table class="min-w-full divide-y divide-slate-800">
                <thead class="bg-slate-900/80">
                  <tr>
                    <th scope="col" class="px-6 py-4 text-left text-xs font-semibold text-slate-400 uppercase tracking-wider">Rule ID</th>
                    <th scope="col" class="px-6 py-4 text-left text-xs font-semibold text-slate-400 uppercase tracking-wider">Standard</th>
                    <th scope="col" class="px-6 py-4 text-left text-xs font-semibold text-slate-400 uppercase tracking-wider">Severity</th>
                    <th scope="col" class="px-6 py-4 text-left text-xs font-semibold text-slate-400 uppercase tracking-wider">Selector</th>
                    <th scope="col" class="px-6 py-4 text-left text-xs font-semibold text-slate-400 uppercase tracking-wider">Fix Comparison</th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-slate-800 bg-transparent">
                  ${findingsRows.length > 0 ? findingsRows : `
                    <tr>
                      <td colspan="5" class="px-6 py-12 text-center text-slate-400 italic">
                        <div class="flex flex-col items-center justify-center gap-2">
                          <span class="text-4xl">🎉</span>
                          <span class="font-bold text-slate-200 mt-2">No accessibility violations found!</span>
                          <span class="text-xs text-slate-500">Your site satisfies deterministic axe-core auditing rules.</span>
                        </div>
                      </td>
                    </tr>
                  `}
                </tbody>
              </table>
            </div>
          </main>
        </div>
        <footer class="border-t border-slate-900 bg-slate-950/40 py-6 text-center text-xs text-slate-500">
          Generated by A11yGuard AI Auditor at ${new Date().toLocaleString()}
        </footer>
      </body>
      </html>
    `;
  }

  private escapeHtml(str: string): string {
    return str
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }
}
