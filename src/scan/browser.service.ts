import { chromium, Browser, Page } from 'playwright';

export interface IBrowserService {
  launch(): Promise<void>;
  close(): Promise<void>;
  newPage(url: string): Promise<Page>;
  takeElementScreenshot(page: Page, selector: string): Promise<Buffer | null>;
}

export class PlaywrightBrowserService implements IBrowserService {
  private browser: Browser | null = null;

  async launch(): Promise<void> {
    if (!this.browser) {
      this.browser = await chromium.launch({
        headless: true,
        args: ['--no-sandbox', '--disable-setuid-sandbox']
      });
    }
  }

  async close(): Promise<void> {
    if (this.browser) {
      await this.browser.close();
      this.browser = null;
    }
  }

  async newPage(url: string): Promise<Page> {
    await this.launch();
    if (!this.browser) {
      throw new Error('Browser failed to launch');
    }
    
    // Standard desktop viewport for accessibility audit
    const context = await this.browser.newContext({
      viewport: { width: 1280, height: 800 },
      deviceScaleFactor: 1,
    });
    
    const page = await context.newPage();
    
    console.log(`[Browser] Navigating to target: ${url}`);
    
    try {
      // First attempt: Wait until network is idle (optimal for SPAs)
      await page.goto(url, {
        waitUntil: 'networkidle',
        timeout: 20000,
      });
      console.log(`[Browser] Navigation completed successfully (networkidle).`);
    } catch (error: any) {
      console.warn(`[Browser] Initial navigation failed or timed out (${error.message || error}). Retrying with "load" state...`);
      
      // Second attempt: Fallback to standard load with retries
      try {
        await page.goto(url, {
          waitUntil: 'load',
          timeout: 20000,
        });
        console.log(`[Browser] Navigation fallback successful (load). Settle time delay applied...`);
        // Wait 3 seconds to let lazy rendering or scripts settle
        await page.waitForTimeout(3000).catch(() => {});
      } catch (retryError: any) {
        console.error(`[Browser] Navigation fallback also failed: ${retryError.message || retryError}`);
        throw retryError;
      }
    }
    
    return page;
  }

  async takeElementScreenshot(page: Page, selector: string): Promise<Buffer | null> {
    try {
      // Find element and wait for it to be visible
      const element = page.locator(selector).first();
      if (await element.count() > 0 && await element.isVisible()) {
        return await element.screenshot({
          type: 'png',
          timeout: 5000
        });
      }
      return null;
    } catch (error) {
      console.warn(`Could not capture screenshot for element selector: "${selector}":`, error);
      return null;
    }
  }
}
