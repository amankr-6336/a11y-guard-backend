import Anthropic from '@anthropic-ai/sdk';
import { IAiAnalyzer, AiAnalysisResult } from './types';
import { z } from 'zod';

const analysisResponseSchema = z.object({
  suggestedFix: z.string().nullable(),
  confidence: z.enum(['low', 'medium', 'high']),
  explanation: z.string()
});

export class ClaudeAiAnalyzer implements IAiAnalyzer {
  private anthropic: Anthropic | null = null;
  private modelName = 'claude-3-5-sonnet-20240620';

  constructor() {
    const apiKey = process.env.ANTHROPIC_API_KEY;
    const model = process.env.ANTHROPIC_MODEL || 'claude-sonnet-4-20250514';
    this.modelName = model;

    console.log(`[Claude AI] Initializing client...`);
    console.log(`[Claude AI] Model configured: "${this.modelName}"`);

    if (apiKey && apiKey.trim() !== '') {
      const maskedKey = `${apiKey.slice(0, 8)}...${apiKey.slice(-4)}`;
      console.log(`[Claude AI] API Key found: ${maskedKey} (length: ${apiKey.length} characters)`);
      this.anthropic = new Anthropic({ apiKey });
    } else {
      console.warn(
        'Warning: ANTHROPIC_API_KEY is not set or empty. A11yGuard AI will run in SIMULATED MOCK MODE.'
      );
    }
  }

  async analyzeImageAndContext(
    imageInput: Buffer | string | null,
    elementHtml: string,
    surroundingContext: string,
    ruleId: string,
    forceMock?: boolean
  ): Promise<AiAnalysisResult> {
    // 1. Convert image input to base64 if it's a buffer and not null
    let base64Image = '';
    if (imageInput) {
      if (Buffer.isBuffer(imageInput)) {
        base64Image = imageInput.toString('base64');
      } else if (typeof imageInput === 'string') {
        // Strip data:image/png;base64, header if present
        base64Image = imageInput.replace(/^data:image\/[a-z]+;base64,/, '');
      }
    }

    // 2. Handle Mock Mode if forced or if Anthropic client is not initialized
    if (forceMock || !this.anthropic) {
      return this.runMockAnalysis(elementHtml, surroundingContext, ruleId);
    }

    const imageWarning = base64Image ? '' : '\n(Note: No visual screenshot is available for this element, please rely on HTML structure and DOM context)';

    // 3. Construct the prompt
    const prompt = `You are a Senior Web Accessibility Expert. Analyze the provided screenshot crop of an element, its HTML representation, its surrounding DOM context, and the axe-core rule violation details:
Rule Violated: "${ruleId}"
Element HTML: \`${elementHtml}\`
Surrounding Context:
\`\`\`html
${surroundingContext}
\`\`\`
${imageWarning}

Based on these details, propose a fix that conforms to WCAG 2.1/2.2 AA standards.
Your output must be a valid JSON object matching this schema:
{
  "suggestedFix": "the corrected outer HTML string (or just the attributes to add/modify like alt=\\\"description\\\" or aria-label=\\\"description\\\")",
  "confidence": "high" | "medium" | "low",
  "explanation": "concise explanation of why this fix is recommended"
}

Provide ONLY the raw JSON object. Do not wrap it in markdown code blocks or add any other text.`;

    try {
      console.log(`[Claude AI] Querying model "${this.modelName}" for rule "${ruleId}"...`);
      const messageContent: any[] = [
        {
          type: 'text',
          text: prompt
        }
      ];

      if (base64Image) {
        messageContent.push({
          type: 'image',
          source: {
            type: 'base64',
            media_type: 'image/png',
            data: base64Image
          }
        });
      }

      const response = await this.anthropic.messages.create({
        model: this.modelName,
        max_tokens: 1024,
        messages: [
          {
            role: 'user',
            content: messageContent
          }
        ]
      });

      const textResponse = response.content
        .filter(c => c.type === 'text')
        .map(c => c.text)
        .join('');

      console.log(`[Claude AI] Received response text: "${textResponse.trim()}"`);
      // Clean up text response just in case markdown blocks are returned
      const cleanJsonStr = textResponse.replace(/^```json/, '').replace(/```$/, '').trim();
      const parsed = JSON.parse(cleanJsonStr);
      return analysisResponseSchema.parse(parsed);

    } catch (error: any) {
      console.error('[Claude AI] API call failed:', error);
      if (error.status) console.error(`[Claude AI] HTTP status code: ${error.status}`);
      if (error.message) console.error(`[Claude AI] Error message: ${error.message}`);
      if (error.error) console.error(`[Claude AI] API response payload: ${JSON.stringify(error.error)}`);
      return this.runMockAnalysis(elementHtml, surroundingContext, ruleId);
    }
  }

  /**
   * Generates intelligent simulated recommendations based on element structure and class names.
   */
  private runMockAnalysis(
    elementHtml: string,
    surroundingContext: string,
    ruleId: string
  ): AiAnalysisResult {
    const htmlLower = elementHtml.toLowerCase();

    // Default fallback
    let suggestedFix: string | null = null;
    let confidence: 'low' | 'medium' | 'high' = 'medium';
    let explanation = `Simulated suggestion for rule "${ruleId}" based on element patterns.`;

    if (ruleId === 'image-alt') {
      if (htmlLower.includes('logo')) {
        suggestedFix = 'alt="Company Logo"';
        confidence = 'high';
        explanation = 'Detected "logo" in image filename or class list. Suggested alt="Company Logo" to identify branding.';
      } else if (htmlLower.includes('avatar') || htmlLower.includes('profile') || htmlLower.includes('user')) {
        suggestedFix = 'alt="User profile picture"';
        confidence = 'high';
        explanation = 'Detected user avatar keywords. Suggested alt text to describe profile image.';
      } else if (htmlLower.includes('banner') || htmlLower.includes('hero')) {
        suggestedFix = 'alt="Featured promotional banner"';
        confidence = 'medium';
        explanation = 'Detected banner keywords. Suggested contextual description for promo image.';
      } else {
        suggestedFix = 'alt="Visual asset detailing the service"';
        confidence = 'medium';
        explanation = 'Could not determine specific image context. Suggested standard placeholder alt text; please review and customize.';
      }
    } else if (ruleId === 'button-name' || ruleId === 'link-name') {
      if (htmlLower.includes('close') || htmlLower.includes('x-mark') || htmlLower.includes('cross')) {
        suggestedFix = 'aria-label="Close"';
        confidence = 'high';
        explanation = 'Detected close/dismiss indicators in markup classes/context. Suggested aria-label="Close" to clarify action.';
      } else if (htmlLower.includes('search') || htmlLower.includes('magnify')) {
        suggestedFix = 'aria-label="Search"';
        confidence = 'high';
        explanation = 'Detected search indicators in classes. Suggested aria-label="Search" for screen-reader users.';
      } else if (htmlLower.includes('menu') || htmlLower.includes('hamburger')) {
        suggestedFix = 'aria-label="Toggle navigation menu"';
        confidence = 'high';
        explanation = 'Detected menu trigger keywords. Suggested aria-label for clarity on control function.';
      } else if (htmlLower.includes('cart') || htmlLower.includes('bag')) {
        suggestedFix = 'aria-label="Shopping Cart"';
        confidence = 'high';
        explanation = 'Detected shopping checkout indicators. Suggested shopping cart label.';
      } else {
        suggestedFix = 'aria-label="Interactive action control"';
        confidence = 'medium';
        explanation = 'Icon-only interactive control has no readable text. Suggested default action label.';
      }
    } else if (ruleId === 'color-contrast') {
      suggestedFix = 'style="color: #111827; background-color: #f9fafb;"';
      confidence = 'medium';
      explanation = 'Adjusted text contrast ratios to satisfy minimum WCAG 4.5:1 requirements.';
    } else if (ruleId === 'label') {
      suggestedFix = 'aria-label="Input field"';
      confidence = 'medium';
      explanation = 'Missing label element associated with control. Suggested aria-label describing form purpose.';
    } else if (ruleId === 'html-has-lang') {
      suggestedFix = 'lang="en"';
      confidence = 'high';
      explanation = 'Document lang attribute is missing. Added standard lang="en" to satisfy default layout parser.';
    } else if (ruleId === 'meta-viewport') {
      suggestedFix = 'content="width=device-width, initial-scale=1.0"';
      confidence = 'high';
      explanation = 'Removed restriction constraints (maximum-scale, user-scalable=no) to allow standard zoom accessibility.';
    } else if (ruleId === 'document-title') {
      suggestedFix = '<title>A11yGuard Audited Page</title>';
      confidence = 'high';
      explanation = 'Added missing title element to document head context.';
    } else {
      suggestedFix = 'aria-label="Accessible control element"';
      confidence = 'medium';
      explanation = `Suggested general fix for accessibility rule infraction: "${ruleId}".`;
    }

    // Return format matching schema
    return {
      suggestedFix,
      confidence,
      explanation
    };
  }
}
