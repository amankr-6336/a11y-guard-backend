import { GoogleGenerativeAI } from '@google/generative-ai';
import { IAiAnalyzer, AiAnalysisResult } from './types';
import { z } from 'zod';

const analysisResponseSchema = z.object({
  suggestedFix: z.string().nullable(),
  confidence: z.enum(['low', 'medium', 'high']),
  explanation: z.string()
});

export class GeminiAiAnalyzer implements IAiAnalyzer {
  private genAI: GoogleGenerativeAI | null = null;
  private modelName = process.env.GEMINI_MODEL || 'gemini-1.5-flash';


  constructor() {
    const apiKey = process.env.GEMINI_API_KEY;

    if (apiKey && apiKey.trim() !== '') {
      this.genAI = new GoogleGenerativeAI(apiKey);
    } else {
      console.warn(
        'Warning: GEMINI_API_KEY is not set. A11yGuard AI will run in SIMULATED MOCK MODE.'
      );
    }
  }

  async analyzeImageAndContext(
    imageInput: Buffer | string | null,
    elementHtml: string,
    surroundingContext: string,
    ruleId: string
  ): Promise<AiAnalysisResult> {
    let base64Image = '';
    if (imageInput) {
      if (Buffer.isBuffer(imageInput)) {
        base64Image = imageInput.toString('base64');
      } else if (typeof imageInput === 'string') {
        base64Image = imageInput.replace(/^data:image\/[a-z]+;base64,/, '');
      }
    }

    // Run Mock Mode if Gemini client is not initialized
    if (!this.genAI) {
      return this.runMockAnalysis(elementHtml, surroundingContext, ruleId);
    }

    const imageWarning = base64Image ? '' : '\n(Note: No visual screenshot is available for this element, please rely on HTML structure and DOM context)';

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
      console.log(`[Gemini AI] Querying model "${this.modelName}" for rule "${ruleId}"...`);
      const model = this.genAI.getGenerativeModel({
        model: this.modelName,
        generationConfig: {
          responseMimeType: 'application/json'
        }
      });

      const contents: any[] = [prompt];
      if (base64Image) {
        contents.push({
          inlineData: {
            data: base64Image,
            mimeType: 'image/png'
          }
        });
      }

      const result = await model.generateContent(contents);
      const textResponse = result.response.text();
      console.log(`[Gemini AI] Received response text: "${textResponse.trim()}"`);
      const cleanJsonStr = textResponse.replace(/^```json/, '').replace(/```$/, '').trim();
      const parsed = JSON.parse(cleanJsonStr);
      return analysisResponseSchema.parse(parsed);

    } catch (error) {
      console.error('Gemini API call failed, falling back to mock mode:', error);
      return this.runMockAnalysis(elementHtml, surroundingContext, ruleId);
    }
  }

  /**
   * Generates simulated suggestions matching standard accessibility requirements.
   */
  private runMockAnalysis(
    elementHtml: string,
    surroundingContext: string,
    ruleId: string
  ): AiAnalysisResult {
    const htmlLower = elementHtml.toLowerCase();

    let suggestedFix: string | null = null;
    let confidence: 'low' | 'medium' | 'high' = 'medium';
    let explanation = `Simulated suggestion for rule "${ruleId}" based on element patterns (Gemini Mock).`;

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

    return {
      suggestedFix,
      confidence,
      explanation
    };
  }
}
